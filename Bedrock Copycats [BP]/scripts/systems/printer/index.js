// index.js - multiblock 3D printer tick loop, player interactions, and container I/O.
import { world, system, ItemStack, EquipmentSlot } from "@minecraft/server";
import {
  MLB_PER_INGOT,
  NOZZLE_TIERS,
  SMELTER_BUFFER_MLB,
  formatMlb,
  getCopperValue,
  getFuelInfo,
  getMeltTicks,
  getPrintTicks,
  getShapeCost,
} from "./logic.js";
import {
  BOOSTER_ID,
  INPUT_CONTAINER_IDS,
  PRINTER_ID,
  SMELTER_ID,
  STORAGE_IDS,
  TANK_ID,
  consumeMoltenFromNetwork,
  deleteMachineState,
  getActiveNodes,
  getAdjacentBlocks,
  getNetworkMoltenStats,
  getOrCreatePrinterState,
  getOrCreateSmelterState,
  getOrCreateTankState,
  pushMoltenToNetwork,
  registerActiveNode,
  scanNetwork,
  setMachineState,
  unregisterActiveNode,
} from "./state.js";
import {
  clearFlowStream,
  clearPrintHead,
  ensureFlowStream,
  ensurePrintHead,
  playChestOutputAnimation,
  playSmelterParticles,
} from "./animations.js";
import { openPrinterUI } from "./ui.js";

const TICK_STEP = 4; // run every 4 ticks (0.2s) for smooth visuals & low overhead

function consumeHeldItem(player, item, amount = 1, replacementItemId = null) {
  try {
    if (player.getGameMode?.() === "creative" && !replacementItemId) return;
  } catch {}
  const equip = player.getComponent("minecraft:equippable");
  if (!equip) return;
  if (item.amount <= amount) {
    equip.setEquipment(EquipmentSlot.Mainhand, replacementItemId ? new ItemStack(replacementItemId, 1) : undefined);
  } else {
    const next = item.clone();
    next.amount -= amount;
    equip.setEquipment(EquipmentSlot.Mainhand, next);
    if (replacementItemId) {
      const inv = player.getComponent("minecraft:inventory")?.container;
      if (inv) inv.addItem(new ItemStack(replacementItemId, 1));
    }
  }
}

function tryInsertIntoChests(chests, stack) {
  for (const chest of chests) {
    try {
      const inv = chest.getComponent("minecraft:inventory")?.container;
      if (!inv) continue;
      const leftover = inv.addItem(stack);
      if (!leftover) return chest;
    } catch {}
  }
  return null;
}

function pullSmelterInputsFromContainers(dimension, loc, state) {
  if (state.copperQueue >= 81 && state.burnTicks > 200) return false;
  const containers = getAdjacentBlocks(dimension, loc, INPUT_CONTAINER_IDS);
  let changed = false;

  for (const c of containers) {
    try {
      const inv = c.getComponent("minecraft:inventory")?.container;
      if (!inv) continue;
      for (let i = 0; i < inv.size; i++) {
        const slotItem = inv.getItem(i);
        if (!slotItem) continue;

        const copperVal = getCopperValue(slotItem.typeId);
        if (copperVal > 0 && state.copperQueue < 324) {
          state.copperQueue += copperVal;
          if (slotItem.amount <= 1) inv.setItem(i, undefined);
          else {
            const copy = slotItem.clone();
            copy.amount -= 1;
            inv.setItem(i, copy);
          }
          changed = true;
          break;
        }

        const fuel = getFuelInfo(slotItem.typeId);
        if (fuel && state.burnTicks <= 40) {
          state.burnTicks += fuel.burnTicks;
          state.fuelSpeed = fuel.speed;
          if (fuel.returnItem) inv.setItem(i, new ItemStack(fuel.returnItem, 1));
          else if (slotItem.amount <= 1) inv.setItem(i, undefined);
          else {
            const copy = slotItem.clone();
            copy.amount -= 1;
            inv.setItem(i, copy);
          }
          changed = true;
          break;
        }
      }
    } catch {}
  }
  return changed;
}

function updateTankFillStates(dimension, network) {
  const perCap = network.tankGroup.mlbPerBlock;
  for (const t of network.tanks) {
    try {
      const block = dimension.getBlock(t);
      if (!block || block.typeId !== TANK_ID) continue;
      const st = getOrCreateTankState(dimension.id, t);
      const ratio = perCap > 0 ? st.mlb / perCap : 0;
      const level = st.mlb <= 0 ? 0 : Math.min(4, Math.max(1, Math.ceil(ratio * 4)));
      if (block.permutation.getState("cc:fill_level") !== level) {
        block.setPermutation(block.permutation.withState("cc:fill_level", level));
      }
    } catch {}
  }
}

function tickSmelter(dimension, loc) {
  let block;
  try {
    block = dimension.getBlock(loc);
  } catch {
    return;
  }
  if (!block || block.typeId !== SMELTER_ID) {
    unregisterActiveNode(dimension.id, loc);
    clearFlowStream(dimension, loc);
    return;
  }

  const state = getOrCreateSmelterState(dimension.id, loc);
  pullSmelterInputsFromContainers(dimension, loc, state);

  const network = scanNetwork(dimension, loc);
  let active = false;

  if (state.burnTicks > 0) {
    state.burnTicks = Math.max(0, state.burnTicks - TICK_STEP);
    active = true;
  }

  if (state.copperQueue > 0 && state.burnTicks > 0 && state.mlb < SMELTER_BUFFER_MLB) {
    const meltTicks = getMeltTicks(state.fuelSpeed);
    state.meltProgress += TICK_STEP;
    if (state.meltProgress >= meltTicks) {
      state.meltProgress = 0;
      const batch = Math.min(MLB_PER_INGOT, state.copperQueue, SMELTER_BUFFER_MLB - state.mlb);
      state.copperQueue -= batch;
      state.mlb += batch;
    }
    active = true;
  } else if (state.copperQueue === 0) {
    state.meltProgress = 0;
  }

  if (state.mlb > 0 && network.tanks.length > 0) {
    const pushed = pushMoltenToNetwork(dimension, network, state.mlb);
    if (pushed > 0) {
      state.mlb -= pushed;
      updateTankFillStates(dimension, network);
    }
  }

  const isLit = state.burnTicks > 0;
  try {
    if (block.permutation.getState("cc:lit") !== isLit) {
      block.setPermutation(block.permutation.withState("cc:lit", isLit));
    }
  } catch {}

  if (isLit) {
    playSmelterParticles(dimension, loc);
    const target = network.tanks[0] || network.printers[0];
    if (target && (Math.abs(target.x - loc.x) + Math.abs(target.y - loc.y) + Math.abs(target.z - loc.z) === 1)) {
      ensureFlowStream(dimension, loc, target);
    } else {
      clearFlowStream(dimension, loc);
    }
  } else {
    clearFlowStream(dimension, loc);
  }

  setMachineState(dimension.id, loc, state);
  if (!active && state.copperQueue === 0) {
    unregisterActiveNode(dimension.id, loc);
  }
}

function tickPrinter(dimension, loc) {
  let block;
  try {
    block = dimension.getBlock(loc);
  } catch {
    return;
  }
  if (!block || block.typeId !== PRINTER_ID) {
    unregisterActiveNode(dimension.id, loc);
    clearPrintHead(dimension, loc);
    return;
  }

  const state = getOrCreatePrinterState(dimension.id, loc);
  const network = scanNetwork(dimension, loc);
  const coils = getAdjacentBlocks(dimension, loc, new Set([BOOSTER_ID])).length;
  const chests = getAdjacentBlocks(dimension, loc, STORAGE_IDS);
  const cost = getShapeCost(state.selectedShape);
  const { stored } = getNetworkMoltenStats(dimension, network);

  if (!state.printing && state.autoPrint && chests.length > 0 && stored >= cost) {
    state.printing = true;
    state.printProgress = 0;
  }

  if (state.printing) {
    if (chests.length === 0 || stored < cost) {
      state.printing = false;
      state.printProgress = 0;
      clearPrintHead(dimension, loc);
    } else {
      state.printTotal = getPrintTicks(state.nozzle, coils);
      state.printProgress += TICK_STEP;
      const ratio = Math.min(1, state.printProgress / state.printTotal);
      ensurePrintHead(dimension, loc, ratio);

      if (state.printProgress >= state.printTotal) {
        const targetChest = tryInsertIntoChests(chests, new ItemStack(state.selectedShape, 1));
        if (targetChest && consumeMoltenFromNetwork(dimension, network, cost)) {
          state.printProgress = 0;
          state.printing = state.autoPrint;
          updateTankFillStates(dimension, network);
          playChestOutputAnimation(dimension, loc, targetChest.location);
          try {
            dimension.playSound("block.anvil.use", { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 }, { volume: 0.35, pitch: 1.5 });
          } catch {}
        } else {
          state.printing = false;
          state.printProgress = 0;
        }
        if (!state.printing) clearPrintHead(dimension, loc);
      }
    }
  } else {
    clearPrintHead(dimension, loc);
  }

  try {
    if (block.permutation.getState("cc:printing") !== state.printing) {
      block.setPermutation(block.permutation.withState("cc:printing", state.printing));
    }
  } catch {}

  setMachineState(dimension.id, loc, state);
  if (!state.printing && !state.autoPrint) {
    unregisterActiveNode(dimension.id, loc);
  }
}

export function initPrinterSystem() {
  system.runInterval(() => {
    const nodes = getActiveNodes();
    for (const node of nodes) {
      let dim;
      try {
        dim = world.getDimension(node.dim);
      } catch {
        continue;
      }
      if (node.type === SMELTER_ID) tickSmelter(dim, node);
      else if (node.type === PRINTER_ID) tickPrinter(dim, node);
    }
  }, TICK_STEP);

  world.afterEvents.playerPlaceBlock.subscribe(({ block, player }) => {
    if (block.typeId === TANK_ID) {
      const net = scanNetwork(block.dimension, block.location);
      if (net.rejectedTanks.length > 0) {
        player?.onScreenDisplay?.setActionBar(
          `§eTank size limit reached (${net.tankGroup.tier === "2x2" ? "2x2 max 5" : "3x3 max 15"}). Extra tank not linked.`
        );
      } else {
        player?.onScreenDisplay?.setActionBar(
          `§aMolten Tank (${net.tankGroup.tier}) Capacity: ${formatMlb(net.tankGroup.capacityMlb)}`
        );
      }
    }
  });

  world.afterEvents.playerBreakBlock.subscribe(({ block, brokenBlockPermutation, dimension }) => {
    const id = brokenBlockPermutation.type.id;
    if (id === PRINTER_ID) {
      const st = getOrCreatePrinterState(dimension.id, block.location);
      const nozzleItem = NOZZLE_TIERS[st.nozzle]?.item;
      if (nozzleItem) {
        try {
          dimension.spawnItem(new ItemStack(nozzleItem, 1), {
            x: block.location.x + 0.5,
            y: block.location.y + 0.5,
            z: block.location.z + 0.5,
          });
        } catch {}
      }
      clearPrintHead(dimension, block.location);
      deleteMachineState(dimension.id, block.location);
    } else if (id === SMELTER_ID) {
      clearFlowStream(dimension, block.location);
      deleteMachineState(dimension.id, block.location);
    } else if (id === TANK_ID) {
      deleteMachineState(dimension.id, block.location);
    }
  });

  world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    const { block, player, itemStack } = event;
    if (!block || !player) return;

    if (block.typeId === SMELTER_ID) {
      event.cancel = true;
      system.run(() => {
        const dim = block.dimension;
        const loc = block.location;
        const state = getOrCreateSmelterState(dim.id, loc);

        if (itemStack) {
          const copperVal = getCopperValue(itemStack.typeId);
          if (copperVal > 0) {
            const count = player.isSneaking ? Math.min(itemStack.amount, Math.floor((324 - state.copperQueue) / copperVal)) : 1;
            if (count <= 0) {
              player.onScreenDisplay.setActionBar("§eSmelter copper queue is full");
              return;
            }
            state.copperQueue += copperVal * count;
            consumeHeldItem(player, itemStack, count);
            setMachineState(dim.id, loc, state);
            registerActiveNode(dim.id, loc, SMELTER_ID);
            player.onScreenDisplay.setActionBar(`§6Added ${copperVal * count} mlb copper (Queued: ${state.copperQueue} mlb)`);
            return;
          }

          const fuel = getFuelInfo(itemStack.typeId);
          if (fuel) {
            state.burnTicks += fuel.burnTicks;
            state.fuelSpeed = fuel.speed;
            consumeHeldItem(player, itemStack, 1, fuel.returnItem || null);
            setMachineState(dim.id, loc, state);
            registerActiveNode(dim.id, loc, SMELTER_ID);
            player.onScreenDisplay.setActionBar(`§eLoaded ${fuel.label}`);
            return;
          }
        }

        player.onScreenDisplay.setActionBar(
          `§6Smelter§r | Buffer: ${state.mlb}/${SMELTER_BUFFER_MLB} mlb | Queue: ${state.copperQueue} mlb | Burn: ${Math.ceil(state.burnTicks / 20)}s (${state.fuelSpeed}x)`
        );
      });
    } else if (block.typeId === TANK_ID) {
      event.cancel = true;
      system.run(() => {
        const net = scanNetwork(block.dimension, block.location);
        const { stored, capacity } = getNetworkMoltenStats(block.dimension, net);
        block.dimension.getBlock(block.location);
        player.onScreenDisplay.setActionBar(
          `§6Molten Tank (${net.tankGroup.tier})§r: ${formatMlb(stored)} / ${formatMlb(capacity)}`
        );
      });
    } else if (block.typeId === PRINTER_ID) {
      event.cancel = true;
      system.run(() => {
        if (itemStack && NOZZLE_TIERS[itemStack.typeId]) {
          const dim = block.dimension;
          const loc = block.location;
          const state = getOrCreatePrinterState(dim.id, loc);
          const oldItem = NOZZLE_TIERS[state.nozzle]?.item;
          state.nozzle = itemStack.typeId;
          setMachineState(dim.id, loc, state);
          consumeHeldItem(player, itemStack, 1);
          if (oldItem) {
            try {
              dim.spawnItem(new ItemStack(oldItem, 1), { x: loc.x + 0.5, y: loc.y + 1.0, z: loc.z + 0.5 });
            } catch {}
          }
          player.onScreenDisplay.setActionBar(`§aInstalled ${NOZZLE_TIERS[itemStack.typeId].label}`);
          return;
        }
        openPrinterUI(player, block);
      });
    }
  });
}

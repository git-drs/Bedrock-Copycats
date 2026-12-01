// ui.js - @minecraft/server-ui Copycat Catalog & Printer Control UI.
import { ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import {
  NOZZLE_TIERS,
  SHAPE_COSTS,
  SHAPE_LABELS,
  formatMlb,
  getPrintTicks,
  getShapeCost,
} from "./logic.js";
import {
  BOOSTER_ID,
  STORAGE_IDS,
  getAdjacentBlocks,
  getNetworkMoltenStats,
  getOrCreatePrinterState,
  registerActiveNode,
  scanNetwork,
  setMachineState,
} from "./state.js";

const SHAPE_IDS = Object.keys(SHAPE_COSTS);

export async function openPrinterUI(player, block) {
  const dim = block.dimension;
  const loc = block.location;
  const state = getOrCreatePrinterState(dim.id, loc);
  const network = scanNetwork(dim, loc);
  const { stored, capacity } = getNetworkMoltenStats(dim, network);
  const coils = getAdjacentBlocks(dim, loc, new Set([BOOSTER_ID])).length;
  const chests = getAdjacentBlocks(dim, loc, STORAGE_IDS).length;
  const nozzle = NOZZLE_TIERS[state.nozzle] || NOZZLE_TIERS.default;
  const ticks = getPrintTicks(state.nozzle, coils);
  const cost = getShapeCost(state.selectedShape);
  const selectedLabel = SHAPE_LABELS[state.selectedShape] || state.selectedShape;

  const form = new ActionFormData()
    .title("Copycat 3D Printer")
    .body(
      `Selected: §b${selectedLabel}§r (${cost} mlb)\n` +
        `Molten Copper: §6${formatMlb(stored)}§r / ${formatMlb(capacity)}\n` +
        `Nozzle: §e${nozzle.label}§r | Coils: §a${coils}/4§r (${(ticks / 20).toFixed(2)}s)\n` +
        `Adjacent Chests: ${chests > 0 ? `§a${chests} connected` : "§cNone (place a chest next to printer)"}`
    )
    .button(state.printing ? "§ePrinting..." : "§aPrint 1 Block")
    .button(`Auto-Print: ${state.autoPrint ? "§aON" : "§cOFF"}`)
    .button("Select Copycat Block")
    .button("Remove Installed Nozzle");

  const res = await form.show(player);
  if (res.canceled) return;

  if (res.selection === 0) {
    if (chests === 0) {
      player.onScreenDisplay.setActionBar("§cPlace a Chest or Barrel next to the Printer!");
      return;
    }
    if (stored < cost) {
      player.onScreenDisplay.setActionBar(`§cNeed ${cost} mlb molten copper (have ${stored} mlb)`);
      return;
    }
    state.printing = true;
    state.printTotal = ticks;
    setMachineState(dim.id, loc, state);
    registerActiveNode(dim.id, loc, block.typeId);
    player.onScreenDisplay.setActionBar(`§aPrinting ${selectedLabel}...`);
  } else if (res.selection === 1) {
    state.autoPrint = !state.autoPrint;
    if (state.autoPrint) {
      state.printTotal = ticks;
      registerActiveNode(dim.id, loc, block.typeId);
    }
    setMachineState(dim.id, loc, state);
    player.onScreenDisplay.setActionBar(`Auto-Print: ${state.autoPrint ? "§aON" : "§cOFF"}`);
  } else if (res.selection === 2) {
    await openShapeCatalogUI(player, block);
  } else if (res.selection === 3) {
    const oldItem = NOZZLE_TIERS[state.nozzle]?.item;
    if (!oldItem) {
      player.onScreenDisplay.setActionBar("§7Default Copper Nozzle cannot be removed");
      return;
    }
    state.nozzle = "default";
    setMachineState(dim.id, loc, state);
    try {
      dim.spawnItem(new ItemStack(oldItem, 1), { x: loc.x + 0.5, y: loc.y + 1.0, z: loc.z + 0.5 });
    } catch {}
    player.onScreenDisplay.setActionBar("§eRemoved Nozzle upgrade");
  }
}

async function openShapeCatalogUI(player, block) {
  const dim = block.dimension;
  const loc = block.location;
  const state = getOrCreatePrinterState(dim.id, loc);

  const form = new ActionFormData()
    .title("Select Copycat Shape")
    .body("Choose which Copycat block to print:");

  for (const id of SHAPE_IDS) {
    const label = SHAPE_LABELS[id] || id;
    const cost = getShapeCost(id);
    const mark = id === state.selectedShape ? "§a► " : "";
    form.button(`${mark}${label} (${cost} mlb)`);
  }

  const res = await form.show(player);
  if (res.canceled) return;

  const chosen = SHAPE_IDS[res.selection];
  if (!chosen) return;
  state.selectedShape = chosen;
  setMachineState(dim.id, loc, state);
  player.onScreenDisplay.setActionBar(`§bSelected: ${SHAPE_LABELS[chosen]} (${getShapeCost(chosen)} mlb)`);
}

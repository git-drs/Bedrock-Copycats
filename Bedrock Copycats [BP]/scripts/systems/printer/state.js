// state.js - dynamic property persistence and BFS multiblock network scanning.
import { world } from "@minecraft/server";
import { SMELTER_BUFFER_MLB, computeTankGroup } from "./logic.js";

export const SMELTER_ID = "cc:copycat_smelter";
export const TANK_ID = "cc:molten_tank";
export const PRINTER_ID = "cc:copycat_printer";
export const BOOSTER_ID = "cc:printer_booster";

export const STORAGE_IDS = new Set([
  "minecraft:chest",
  "minecraft:trapped_chest",
  "minecraft:barrel",
]);

export const INPUT_CONTAINER_IDS = new Set([
  "minecraft:hopper",
  "minecraft:chest",
  "minecraft:trapped_chest",
  "minecraft:barrel",
]);

const DIRS = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
];

const ACTIVE_LIST_KEY = "cc:printer_active_nodes";
const NETWORK_NODE_IDS = new Set([SMELTER_ID, TANK_ID, PRINTER_ID]);

export function posKey(dimId, loc) {
  return `${dimId}:${loc.x},${loc.y},${loc.z}`;
}

export function getMachineState(dimId, loc) {
  try {
    const raw = world.getDynamicProperty(`cc:pm:${posKey(dimId, loc)}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setMachineState(dimId, loc, state) {
  try {
    world.setDynamicProperty(`cc:pm:${posKey(dimId, loc)}`, JSON.stringify(state));
  } catch (e) {
    console.warn(`[copycat] failed to save machine state: ${e}`);
  }
}

export function deleteMachineState(dimId, loc) {
  try {
    world.setDynamicProperty(`cc:pm:${posKey(dimId, loc)}`, undefined);
    unregisterActiveNode(dimId, loc);
  } catch {}
}

export function getActiveNodes() {
  try {
    const raw = world.getDynamicProperty(ACTIVE_LIST_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function registerActiveNode(dimId, loc, typeId) {
  const nodes = getActiveNodes();
  const key = posKey(dimId, loc);
  if (nodes.some((n) => posKey(n.dim, n) === key)) return;
  nodes.push({ dim: dimId, x: loc.x, y: loc.y, z: loc.z, type: typeId });
  world.setDynamicProperty(ACTIVE_LIST_KEY, JSON.stringify(nodes));
}

export function unregisterActiveNode(dimId, loc) {
  const key = posKey(dimId, loc);
  const nodes = getActiveNodes().filter((n) => posKey(n.dim, n) !== key);
  world.setDynamicProperty(ACTIVE_LIST_KEY, JSON.stringify(nodes));
}

export function getOrCreateSmelterState(dimId, loc) {
  return (
    getMachineState(dimId, loc) || {
      type: SMELTER_ID,
      mlb: 0,
      copperQueue: 0,
      burnTicks: 0,
      fuelSpeed: 1.0,
      meltProgress: 0,
    }
  );
}

export function getOrCreatePrinterState(dimId, loc) {
  return (
    getMachineState(dimId, loc) || {
      type: PRINTER_ID,
      selectedShape: "cc:copycat_block",
      nozzle: "default",
      autoPrint: false,
      printing: false,
      printProgress: 0,
      printTotal: 100,
    }
  );
}

export function getOrCreateTankState(dimId, loc) {
  return (
    getMachineState(dimId, loc) || {
      type: TANK_ID,
      mlb: 0,
    }
  );
}

/** BFS across connected Smelters, Tanks, and Printers (max 256 blocks). */
export function scanNetwork(dimension, startLoc) {
  const visited = new Set();
  const queue = [{ x: startLoc.x, y: startLoc.y, z: startLoc.z }];
  const smelters = [];
  const tanks = [];
  const printers = [];

  while (queue.length > 0 && visited.size < 256) {
    const cur = queue.shift();
    const key = `${cur.x},${cur.y},${cur.z}`;
    if (visited.has(key)) continue;
    visited.add(key);

    let block;
    try {
      block = dimension.getBlock(cur);
    } catch {
      continue;
    }
    if (!block || !NETWORK_NODE_IDS.has(block.typeId)) continue;

    if (block.typeId === SMELTER_ID) smelters.push(cur);
    else if (block.typeId === TANK_ID) tanks.push(cur);
    else if (block.typeId === PRINTER_ID) printers.push(cur);

    for (const d of DIRS) {
      const next = { x: cur.x + d.x, y: cur.y + d.y, z: cur.z + d.z };
      const nKey = `${next.x},${next.y},${next.z}`;
      if (!visited.has(nKey)) queue.push(next);
    }
  }

  const tankGroup = computeTankGroup(tanks);
  return { smelters, tanks: tankGroup.valid, rejectedTanks: tankGroup.rejected, tankGroup, printers };
}

export function getAdjacentBlocks(dimension, loc, allowedSet) {
  const found = [];
  for (const d of DIRS) {
    const pos = { x: loc.x + d.x, y: loc.y + d.y, z: loc.z + d.z };
    try {
      const b = dimension.getBlock(pos);
      if (b && allowedSet.has(b.typeId)) found.push(b);
    } catch {}
  }
  return found;
}

export function getNetworkMoltenStats(dimension, network) {
  const dimId = dimension.id;
  let stored = 0;
  let capacity = network.tankGroup.capacityMlb;

  for (const t of network.tanks) {
    const st = getOrCreateTankState(dimId, t);
    stored += st.mlb;
  }
  for (const s of network.smelters) {
    const st = getOrCreateSmelterState(dimId, s);
    stored += st.mlb;
    capacity += SMELTER_BUFFER_MLB;
  }
  return { stored, capacity };
}

export function pushMoltenToNetwork(dimension, network, amountMlb) {
  const dimId = dimension.id;
  let remaining = amountMlb;
  const perTankCap = network.tankGroup.mlbPerBlock;

  for (const t of network.tanks) {
    if (remaining <= 0) break;
    const st = getOrCreateTankState(dimId, t);
    const space = Math.max(0, perTankCap - st.mlb);
    if (space > 0) {
      const add = Math.min(space, remaining);
      st.mlb += add;
      remaining -= add;
      setMachineState(dimId, t, st);
    }
  }
  return amountMlb - remaining;
}

export function consumeMoltenFromNetwork(dimension, network, amountMlb) {
  const dimId = dimension.id;
  const { stored } = getNetworkMoltenStats(dimension, network);
  if (stored < amountMlb) return false;

  let needed = amountMlb;
  for (const t of network.tanks) {
    if (needed <= 0) break;
    const st = getOrCreateTankState(dimId, t);
    if (st.mlb > 0) {
      const take = Math.min(st.mlb, needed);
      st.mlb -= take;
      needed -= take;
      setMachineState(dimId, t, st);
    }
  }
  for (const s of network.smelters) {
    if (needed <= 0) break;
    const st = getOrCreateSmelterState(dimId, s);
    if (st.mlb > 0) {
      const take = Math.min(st.mlb, needed);
      st.mlb -= take;
      needed -= take;
      setMachineState(dimId, s, st);
    }
  }
  return true;
}

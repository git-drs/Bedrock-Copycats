// systems/connections.js - generic neighbour connection & network hub for all blocks.
// Directional cc:<dir>_connected rules live in config.js or registerConnectionRule();
// custom neighbour behaviours register via registerNeighborHandler() so no per-block
// logic needs to be hardcoded in the core loop.
import { world, system } from "@minecraft/server";
import { CONNECTION_RULES } from "../config.js";
import { getShapeId, getConnectionInfo } from "../core/registry.js";

export const DIRECTIONS = {
  north: { x: 0, y: 0, z: -1 }, south: { x: 0, y: 0, z: 1 },
  east: { x: 1, y: 0, z: 0 }, west: { x: -1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 }, down: { x: 0, y: -1, z: 0 },
};
export const DIRECTIONS_OPPOSITE = { north: "south", south: "north", east: "west", west: "east", up: "down", down: "up" };
export const CLOCKWISE = { north: "east", east: "south", south: "west", west: "north" };

const rules = new Map(Object.entries(CONNECTION_RULES));
const neighborHandlers = [];

/** Register/replace a directional connection rule at runtime (keyed by base shape id). */
export function registerConnectionRule(shapeId, rule) { rules.set(shapeId, rule); }

/**
 * Register a neighbour-update handler for any block/shape.
 * @param {string|string[]|((block: import("@minecraft/server").Block, shapeId: string|null) => boolean)} matcher
 * @param {(block: import("@minecraft/server").Block, ctx: object) => void} handler
 */
export function registerNeighborHandler(matcher, handler) {
  let matchFn;
  if (typeof matcher === "function") {
    matchFn = matcher;
  } else if (Array.isArray(matcher)) {
    const set = new Set(matcher);
    matchFn = (block, shapeId) => set.has(shapeId) || set.has(block.typeId);
  } else {
    matchFn = (block, shapeId) => shapeId === matcher || block.typeId === matcher;
  }
  neighborHandlers.push({ matchFn, handler });
}

function connectionConfig(typeId) {
  const shapeId = getShapeId(typeId);
  const info = shapeId && getConnectionInfo(shapeId);
  if (!info) return null;
  return { shapeId, ...info, ...(rules.get(shapeId) ?? { rule: "self" }) };
}

function shouldConnect(neighbor, cfg, block, dir) {
  if (!neighbor || neighbor.typeId === "minecraft:air") return false;
  const neighborShape = getShapeId(neighbor.typeId);
  if (cfg.connectToSelf !== false && neighborShape === cfg.shapeId) return true;
  if (cfg.connectToCopycatBlock !== false && neighborShape === "cc:copycat_block") return true;
  switch (cfg.rule) {
    case "self": return neighborShape === cfg.shapeId;
    case "tag": return safeHasTag(neighbor, cfg.tag);
    case "whitelist": return (cfg.allowList ?? []).some((id) => id === neighbor.typeId || id === neighborShape);
    case "blacklist": {
      if (cfg.tag && safeHasTag(neighbor, cfg.tag)) return true;
      const name = (neighborShape ?? neighbor.typeId).toLowerCase(); // match against the BASE id, not the variant suffix
      if ((cfg.denyList ?? []).some((w) => name.includes(w.toLowerCase()))) return false;
      return isSturdy(neighbor);
    }
    case "custom": return typeof cfg.canConnect === "function" ? Boolean(cfg.canConnect(neighbor, block, dir)) : false;
    default: return false;
  }
}

/** Solid, non-liquid neighbour. If the API cannot tell, fall back to the old behaviour (connect). */
export function isSturdy(b) {
  try {
    if (b.isLiquid) return false;
    return b.isSolid ?? true;
  } catch { return true; }
}

export const safeHasTag = (b, tag) => { try { return b.hasTag(tag); } catch { return false; } };

/** Safely fetch the block at a direction name ("north".."down") or {x,y,z} offset from `block`. */
export function neighborAt(block, dirOrOff) {
  const off = typeof dirOrOff === "string" ? DIRECTIONS[dirOrOff] : dirOrOff;
  if (!off) return undefined;
  try {
    return block.dimension.getBlock({ x: block.location.x + off.x, y: block.location.y + off.y, z: block.location.z + off.z });
  } catch {
    return undefined;
  }
}

/** Iterate over all 6 neighbours of `block`: fn(dir, neighborBlock). */
export function forEachNeighbor(block, fn) {
  for (const [dir, off] of Object.entries(DIRECTIONS)) {
    const nb = neighborAt(block, off);
    if (nb) fn(dir, nb);
  }
}

/**
 * BFS flood-fill over 6-way connected blocks matching `isMember(block, shapeId)`.
 * Useful for multiblock tanks, pipes, and machine networks.
 */
export function findConnectedNetwork(dimension, startLoc, isMember, maxNodes = 256) {
  const key = (l) => `${l.x},${l.y},${l.z}`;
  const visited = new Set([key(startLoc)]);
  const queue = [{ x: startLoc.x, y: startLoc.y, z: startLoc.z }];
  const found = [];

  while (queue.length > 0 && found.length < maxNodes) {
    const loc = queue.shift();
    let blk;
    try { blk = dimension.getBlock(loc); } catch { continue; }
    if (!blk || !isMember(blk, getShapeId(blk.typeId))) continue;
    found.push(blk);

    for (const off of Object.values(DIRECTIONS)) {
      const next = { x: loc.x + off.x, y: loc.y + off.y, z: loc.z + off.z };
      const k = key(next);
      if (visited.has(k)) continue;
      visited.add(k);
      queue.push(next);
    }
  }
  return found;
}

function updateConnections(block) {
  const cfg = connectionConfig(block.typeId);
  if (!cfg) return;
  let perm = block.permutation, changed = false;
  const current = perm.getAllStates();
  const connectedMap = {};
  for (const dir of cfg.directions) {
    const stateName = `${cfg.prefix}${dir}_connected`;
    const want = shouldConnect(neighborAt(block, DIRECTIONS[dir]), cfg, block, dir);
    connectedMap[dir] = want;
    if (current[stateName] !== undefined && current[stateName] !== want) { perm = perm.withState(stateName, want); changed = true; }
  }
  if (current["cc:wall_post"] !== undefined) {
    const n = connectedMap.north ?? perm.getState("cc:north_connected");
    const s = connectedMap.south ?? perm.getState("cc:south_connected");
    const e = connectedMap.east ?? perm.getState("cc:east_connected");
    const w = connectedMap.west ?? perm.getState("cc:west_connected");
    const isStraightLine = (n && s && !e && !w) || (e && w && !n && !s);
    const above = neighborAt(block, DIRECTIONS.up);
    const hasAbove = above && above.typeId !== "minecraft:air";
    const wantPost = !isStraightLine || hasAbove;
    if (current["cc:wall_post"] !== wantPost) {
      perm = perm.withState("cc:wall_post", wantPost);
      changed = true;
    }
  }
  if (changed) { try { block.setPermutation(perm); } catch (e) { console.warn(`[copycat] connection update failed: ${e}`); } }
}

// --- Stair Corner Shape Connection ---
const WEIRDO_TO_CARDINAL = ["west", "east", "north", "south"];

export function isAnyStair(block) {
  if (!block?.typeId) return false;
  return getShapeId(block.typeId) === "cc:copycat_stair" || block.typeId.includes("stair");
}

export function isCopycatStair(typeId) {
  return getShapeId(typeId) === "cc:copycat_stair";
}

function getStairFacing(block) {
  if (!block?.permutation) return "north";
  try {
    const card = block.permutation.getState("minecraft:cardinal_direction");
    if (card) return card;
  } catch (_) {}
  try {
    const weirdo = block.permutation.getState("weirdo_direction");
    if (weirdo !== undefined && weirdo >= 0 && weirdo < WEIRDO_TO_CARDINAL.length) {
      return WEIRDO_TO_CARDINAL[weirdo];
    }
  } catch (_) {}
  return "north";
}

function getStairHalf(block) {
  if (!block?.permutation) return "bottom";
  try {
    const half = block.permutation.getState("minecraft:vertical_half");
    if (half) return half;
  } catch (_) {}
  try {
    const upsideDown = block.permutation.getState("upside_down_bit");
    if (upsideDown !== undefined) return upsideDown ? "top" : "bottom";
  } catch (_) {}
  return "bottom";
}

function isPerpendicular(dirA, dirB) {
  return dirA !== dirB && dirA !== DIRECTIONS_OPPOSITE[dirB];
}

function canTakeShape(dimension, loc, facing, half, checkDir) {
  const off = DIRECTIONS[checkDir];
  if (!off) return true;
  try {
    const adjBlock = dimension.getBlock({ x: loc.x + off.x, y: loc.y + off.y, z: loc.z + off.z });
    if (!adjBlock || !isAnyStair(adjBlock)) return true;
    const adjFacing = getStairFacing(adjBlock);
    const adjHalf = getStairHalf(adjBlock);
    return adjFacing !== facing || adjHalf !== half;
  } catch (_) {
    return true;
  }
}

export function calculateStairShape(block) {
  if (!block || !isAnyStair(block)) return "straight";
  const facing = getStairFacing(block);
  const half = getStairHalf(block);
  const dimension = block.dimension;
  const loc = block.location;

  try {
    const frontOffset = DIRECTIONS[facing];
    const frontBlock = dimension.getBlock({ x: loc.x + frontOffset.x, y: loc.y + frontOffset.y, z: loc.z + frontOffset.z });
    if (frontBlock && isAnyStair(frontBlock) && getStairHalf(frontBlock) === half) {
      const frontFacing = getStairFacing(frontBlock);
      if (isPerpendicular(frontFacing, facing) && canTakeShape(dimension, loc, facing, half, DIRECTIONS_OPPOSITE[frontFacing])) {
        const isClockwise = frontFacing === CLOCKWISE[facing];
        const isLeft = half === "top" ? !isClockwise : isClockwise;
        return isLeft ? "outer_left" : "outer_right";
      }
    }
  } catch (_) {}

  try {
    const oppDir = DIRECTIONS_OPPOSITE[facing];
    const oppOffset = DIRECTIONS[oppDir];
    const backBlock = dimension.getBlock({ x: loc.x + oppOffset.x, y: loc.y + oppOffset.y, z: loc.z + oppOffset.z });
    if (backBlock && isAnyStair(backBlock) && getStairHalf(backBlock) === half) {
      const backFacing = getStairFacing(backBlock);
      if (isPerpendicular(backFacing, facing) && canTakeShape(dimension, loc, facing, half, backFacing)) {
        const isClockwise = backFacing === CLOCKWISE[facing];
        const isLeft = half === "top" ? !isClockwise : isClockwise;
        return isLeft ? "inner_left" : "inner_right";
      }
    }
  } catch (_) {}

  return "straight";
}

export function updateStairConnections(block) {
  if (!block || !isCopycatStair(block.typeId)) return;
  const targetShape = calculateStairShape(block);
  try {
    const currentShape = block.permutation.getState("cc:stair_shape");
    if (currentShape !== targetShape) {
      block.setPermutation(block.permutation.withState("cc:stair_shape", targetShape));
    }
  } catch (e) {
    console.warn(`[copycat] stair connection update failed: ${e}`);
  }
}

registerNeighborHandler("cc:copycat_stair", updateStairConnections);

function breakWithLoot(block) {
  const { x, y, z } = block.location;
  const dim = block.dimension;
  dim.runCommand(`setblock ${x} ${y} ${z} air destroy`);
  system.run(() => refreshAround(dim, { x, y, z }));
}

function hasSupport(block, dir, allowHangables = false) {
  const sup = neighborAt(block, dir);
  if (!sup || sup.isAir || sup.isLiquid) return false;
  if (isSturdy(sup)) return true;
  return allowHangables && (safeHasTag(sup, "fences") || safeHasTag(sup, "walls") || sup.typeId.includes("chain"));
}

registerNeighborHandler("cc:copycat_ladder", (block) => {
  const face = block.permutation.getState("minecraft:block_face");
  const supportDir = face ? DIRECTIONS_OPPOSITE[face] : block.permutation.getState("minecraft:cardinal_direction");
  if (supportDir && !hasSupport(block, supportDir)) breakWithLoot(block);
});

registerNeighborHandler("cc:copycat_button", (block) => {
  const facing = block.permutation.getState("cc:facing");
  const supportDir = facing?.startsWith("up_") ? "down" : facing?.startsWith("down_") ? "up" : DIRECTIONS_OPPOSITE[facing];
  if (supportDir && !hasSupport(block, supportDir)) breakWithLoot(block);
});

registerNeighborHandler("cc:copycat_lantern", (block) => {
  const hanging = Boolean(block.permutation.getState("cc:hanging"));
  if (!hasSupport(block, hanging ? "up" : "down", hanging)) breakWithLoot(block);
});

registerNeighborHandler("cc:copycat_pressure_plate", (block) => {
  if (!hasSupport(block, "down")) breakWithLoot(block);
});

registerNeighborHandler("cc:copycat_door", (block) => {
  const half = block.permutation.getState("cc:half");
  if (half === "upper") {
    const below = neighborAt(block, "down");
    if (!below || getShapeId(below.typeId) !== "cc:copycat_door" || below.permutation.getState("cc:half") !== "lower") {
      block.setType("minecraft:air");
    }
    return;
  }
  const above = neighborAt(block, "up");
  const hasUpper = above && getShapeId(above.typeId) === "cc:copycat_door" && above.permutation.getState("cc:half") === "upper";
  if (!hasSupport(block, "down") || !hasUpper) breakWithLoot(block);
});

const handlerContext = { DIRECTIONS, DIRECTIONS_OPPOSITE, CLOCKWISE, neighborAt, isSturdy, safeHasTag };

function updateOne(block) {
  if (!block?.typeId) return;
  if (connectionConfig(block.typeId)) updateConnections(block);
  const shapeId = getShapeId(block.typeId);
  for (const { matchFn, handler } of neighborHandlers) {
    try {
      if (matchFn(block, shapeId)) handler(block, handlerContext);
    } catch (e) {
      console.warn(`[copycat] neighbor handler failed: ${e}`);
    }
  }
}

/** Refresh the block at `loc` and its six neighbours. Safe on unloaded chunks. */
export function refreshAround(dimension, loc) {
  for (const off of [{ x: 0, y: 0, z: 0 }, ...Object.values(DIRECTIONS)]) {
    try { updateOne(dimension.getBlock({ x: loc.x + off.x, y: loc.y + off.y, z: loc.z + off.z })); } catch { /* unloaded chunk */ }
  }
}

export function updateWithNeighbors(block) {
  refreshAround(block.dimension, block.location);
}

world.afterEvents.playerPlaceBlock.subscribe(({ block }) => system.run(() => updateWithNeighbors(block)));
world.afterEvents.playerBreakBlock.subscribe(({ block, dimension }) => {
  const loc = { ...block.location };
  system.run(() => refreshAround(dimension, loc));
});

// Changes that do not come from a player: explosions and pistons.
world.afterEvents.blockExplode?.subscribe(({ block, dimension }) => {
  const loc = { ...block.location };
  system.run(() => refreshAround(dimension, loc));
});
world.afterEvents.pistonActivate?.subscribe(({ piston, dimension, block }) => {
  try {
    const locs = [{ ...block.location }, ...(piston.getAttachedBlocksLocations?.() ?? []).map((l) => ({ x: l.x, y: l.y, z: l.z }))];
    system.runTimeout(() => locs.forEach((l) => refreshAround(dimension, l)), 4); // after the push/pull animation
  } catch (e) { console.warn(`[copycat] piston refresh failed: ${e}`); }
});

// logic.js - pure molten copper economy, fuel tiers, speed math, and tank multiblock calculations.

export const MLB_PER_INGOT = 9;
export const BASE_MELT_TICKS = 80;   // 4.0s per ingot (9 mlb) at 1.0x fuel speed
export const BASE_PRINT_TICKS = 100; // 5.0s per block at 1.0x printer speed
export const SMELTER_BUFFER_MLB = 36; // 4 buckets
export const MAX_COILS = 4;

export const COPPER_VALUES = {
  "cc:copper_nugget": 1,
  "minecraft:copper_nugget": 1,
  "minecraft:copper_ingot": 9,
  "minecraft:copper_block": 81,
};

export const FUEL_TIERS = {
  "minecraft:lava_bucket": { speed: 3.0, burnTicks: 20000, returnItem: "minecraft:bucket", label: "Lava Bucket (3.0x)" },
  "minecraft:coal_block": { speed: 2.0, burnTicks: 16000, label: "Coal Block (2.0x)" },
  "minecraft:blaze_rod": { speed: 2.0, burnTicks: 2400, label: "Blaze Rod (2.0x)" },
  "minecraft:coal": { speed: 1.5, burnTicks: 1600, label: "Coal (1.5x)" },
  "minecraft:charcoal": { speed: 1.5, burnTicks: 1600, label: "Charcoal (1.5x)" },
  "minecraft:stick": { speed: 1.0, burnTicks: 100, label: "Stick (1.0x)" },
};

export const NOZZLE_TIERS = {
  default: { speed: 1.0, label: "Copper Nozzle (1.0x)", item: null },
  "cc:nozzle_iron": { speed: 1.5, label: "Iron Nozzle (1.5x)", item: "cc:nozzle_iron" },
  "cc:nozzle_gold": { speed: 2.0, label: "Gold Nozzle (2.0x)", item: "cc:nozzle_gold" },
  "cc:nozzle_diamond": { speed: 3.0, label: "Diamond Nozzle (3.0x)", item: "cc:nozzle_diamond" },
  "cc:nozzle_netherite": { speed: 4.0, label: "Netherite Nozzle (4.0x)", item: "cc:nozzle_netherite" },
};

export const SHAPE_COSTS = {
  "cc:copycat_button": 2,
  "cc:copycat_pressure_plate": 2,
  "cc:copycat_layer": 2,
  "cc:copycat_chain": 3,
  "cc:copycat_lantern": 3,
  "cc:copycat_bars": 3,
  "cc:copycat_ladder": 4,
  "cc:copycat_board": 4,
  "cc:copycat_pannel": 4,
  "cc:copycat_horizontal_pannel": 4,
  "cc:copycat_step": 4,
  "cc:copycat_slab": 5,
  "cc:copycat_vertical_slab": 5,
  "cc:copycat_trapdoor": 5,
  "cc:copycat_beam": 6,
  "cc:copycat_corner_beam": 6,
  "cc:copycat_horizontal_corner_beam": 6,
  "cc:copycat_slope": 6,
  "cc:copycat_fence": 6,
  "cc:copycat_fence_gate": 6,
  "cc:copycat_wall": 7,
  "cc:copycat_stair": 7,
  "cc:copycat_block": 9,
  "cc:copycat_door": 9,
  "cc:copycat_table": 9,
};

export const SHAPE_LABELS = {
  "cc:copycat_block": "Copycat Block",
  "cc:copycat_slab": "Copycat Slab",
  "cc:copycat_vertical_slab": "Copycat Vertical Slab",
  "cc:copycat_stair": "Copycat Stair",
  "cc:copycat_wall": "Copycat Wall",
  "cc:copycat_fence": "Copycat Fence",
  "cc:copycat_fence_gate": "Copycat Fence Gate",
  "cc:copycat_door": "Copycat Door",
  "cc:copycat_trapdoor": "Copycat Trapdoor",
  "cc:copycat_button": "Copycat Button",
  "cc:copycat_pressure_plate": "Copycat Pressure Plate",
  "cc:copycat_bars": "Copycat Bars",
  "cc:copycat_chain": "Copycat Chain",
  "cc:copycat_lantern": "Copycat Lantern",
  "cc:copycat_ladder": "Copycat Ladder",
  "cc:copycat_layer": "Copycat Layer",
  "cc:copycat_board": "Copycat Board",
  "cc:copycat_pannel": "Copycat Pannel",
  "cc:copycat_horizontal_pannel": "Copycat Horizontal Pannel",
  "cc:copycat_step": "Copycat Step",
  "cc:copycat_beam": "Copycat Beam",
  "cc:copycat_corner_beam": "Copycat Beam Corner",
  "cc:copycat_horizontal_corner_beam": "Copycat Horizontal Corner",
  "cc:copycat_slope": "Copycat Slope",
  "cc:copycat_table": "Copycat Table",
};

export function getCopperValue(itemId) {
  return COPPER_VALUES[itemId] || 0;
}

export function getFuelInfo(itemId) {
  if (!itemId) return null;
  if (FUEL_TIERS[itemId]) return FUEL_TIERS[itemId];
  if (
    itemId.endsWith("_planks") ||
    itemId.endsWith("_log") ||
    itemId.endsWith("_wood") ||
    itemId.endsWith("_stem") ||
    itemId.endsWith("_hyphae") ||
    itemId.endsWith("_fence") ||
    itemId.endsWith("_slab") ||
    itemId.endsWith("_stairs")
  ) {
    return { speed: 1.0, burnTicks: 300, label: "Wood (1.0x)" };
  }
  return null;
}

export function getMeltTicks(fuelSpeed = 1.0) {
  const speed = Math.max(1.0, Number(fuelSpeed) || 1.0);
  return Math.max(10, Math.round(BASE_MELT_TICKS / speed));
}

export function getPrintTicks(nozzleId = "default", coilCount = 0) {
  const nozzle = NOZZLE_TIERS[nozzleId] || NOZZLE_TIERS.default;
  const clampedCoils = Math.max(0, Math.min(MAX_COILS, Number(coilCount) || 0));
  const coilMultiplier = 1 + clampedCoils * 0.25;
  return Math.max(10, Math.round(BASE_PRINT_TICKS / (nozzle.speed * coilMultiplier)));
}

export function getShapeCost(shapeId) {
  return SHAPE_COSTS[shapeId] ?? MLB_PER_INGOT;
}

export function formatMlb(mlb) {
  const buckets = Math.floor(mlb / MLB_PER_INGOT);
  const rem = mlb % MLB_PER_INGOT;
  if (buckets === 0) return `${rem} mlb`;
  if (rem === 0) return `${buckets}B (${mlb} mlb)`;
  return `${buckets}B ${rem} mlb (${mlb} mlb)`;
}

/**
 * Evaluate a connected cluster of cc:molten_tank coordinates.
 * - 3x3 cross-section (max length 15 horizontal/vertical): 36 mlb/block (4 buckets/block)
 * - 2x2 cross-section (max length 5 horizontal/vertical): 18 mlb/block (2 buckets/block)
 * - 1x1 / irregular: 9 mlb/block (1 bucket/block)
 */
export function computeTankGroup(coords) {
  if (!coords || coords.length === 0) {
    return { tier: "1x1", mlbPerBlock: 9, capacityMlb: 0, valid: [], rejected: [] };
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const c of coords) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.z < minZ) minZ = c.z;
    if (c.x > maxX) maxX = c.x;
    if (c.y > maxY) maxY = c.y;
    if (c.z > maxZ) maxZ = c.z;
  }

  const dims = [
    { axis: "x", min: minX, size: maxX - minX + 1 },
    { axis: "y", min: minY, size: maxY - minY + 1 },
    { axis: "z", min: minZ, size: maxZ - minZ + 1 },
  ].sort((a, b) => a.size - b.size);

  const [d0, d1, d2] = dims;

  if (d0.size >= 3 && d1.size >= 3) {
    return filterPrism(coords, dims, 3, 15, "3x3", 36);
  }
  if (d0.size >= 2 && d1.size >= 2) {
    return filterPrism(coords, dims, 2, 5, "2x2", 18);
  }

  return {
    tier: "1x1",
    mlbPerBlock: 9,
    capacityMlb: coords.length * 9,
    valid: coords.slice(),
    rejected: [],
  };
}

function filterPrism(coords, sortedDims, crossSize, maxLen, tier, mlbPerBlock) {
  const [a0, a1, a2] = sortedDims;
  const valid = [];
  const rejected = [];

  for (const c of coords) {
    const inCross =
      c[a0.axis] >= a0.min && c[a0.axis] < a0.min + crossSize &&
      c[a1.axis] >= a1.min && c[a1.axis] < a1.min + crossSize;
    const inLen = c[a2.axis] >= a2.min && c[a2.axis] < a2.min + maxLen;
    if (inCross && inLen) valid.push(c);
    else rejected.push(c);
  }

  return {
    tier,
    mlbPerBlock,
    capacityMlb: valid.length * mlbPerBlock,
    valid,
    rejected,
  };
}

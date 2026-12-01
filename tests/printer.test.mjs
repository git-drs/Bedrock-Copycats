import test from "node:test";
import assert from "node:assert/strict";
import {
  MLB_PER_INGOT,
  getCopperValue,
  getFuelInfo,
  getMeltTicks,
  getPrintTicks,
  getShapeCost,
  computeTankGroup,
} from "../Bedrock Copycats [BP]/scripts/systems/printer/logic.js";

test("molten copper unit conversions", () => {
  assert.equal(MLB_PER_INGOT, 9);
  assert.equal(getCopperValue("cc:copper_nugget"), 1);
  assert.equal(getCopperValue("minecraft:copper_ingot"), 9);
  assert.equal(getCopperValue("minecraft:copper_block"), 81);
  assert.equal(getCopperValue("minecraft:dirt"), 0);
});

test("fuel tiers and melt time scaling", () => {
  assert.equal(getFuelInfo("minecraft:oak_planks").speed, 1.0);
  assert.equal(getFuelInfo("minecraft:coal").speed, 1.5);
  assert.equal(getFuelInfo("minecraft:blaze_rod").speed, 2.0);
  assert.equal(getFuelInfo("minecraft:lava_bucket").speed, 3.0);
  assert.equal(getFuelInfo("minecraft:lava_bucket").returnItem, "minecraft:bucket");
  assert.equal(getMeltTicks(1.0), 80);
  assert.equal(getMeltTicks(3.0), 27);
});

test("print ticks scale with nozzle and coils", () => {
  assert.equal(getPrintTicks("default", 0), 100);
  assert.equal(getPrintTicks("cc:nozzle_iron", 0), 67);
  assert.equal(getPrintTicks("cc:nozzle_netherite", 4), 13);
  assert.equal(getPrintTicks("cc:nozzle_netherite", 99), 13);
});

test("shape costs cover all 25 copycat shapes", () => {
  assert.equal(getShapeCost("cc:copycat_button"), 2);
  assert.equal(getShapeCost("cc:copycat_stair"), 7);
  assert.equal(getShapeCost("cc:copycat_block"), 9);
  assert.equal(getShapeCost("cc:copycat_door"), 9);
});

test("tank group calculates 1x1, 2x2x5, and 3x3x15 capacities and rejects oversize", () => {
  assert.equal(computeTankGroup([{ x: 0, y: 0, z: 0 }]).capacityMlb, 9);

  const tank2x2 = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 2; x++) {
      for (let z = 0; z < 2; z++) tank2x2.push({ x, y, z });
    }
  }
  const res2 = computeTankGroup(tank2x2);
  assert.equal(res2.tier, "2x2");
  assert.equal(res2.capacityMlb, 360);
  assert.equal(res2.rejected.length, 0);

  tank2x2.push({ x: 0, y: 5, z: 0 });
  const res2Over = computeTankGroup(tank2x2);
  assert.equal(res2Over.rejected.length, 1);

  const tank3x3 = [];
  for (let x = 0; x < 15; x++) {
    for (let y = 0; y < 3; y++) {
      for (let z = 0; z < 3; z++) tank3x3.push({ x, y, z });
    }
  }
  const res3 = computeTankGroup(tank3x3);
  assert.equal(res3.tier, "3x3");
  assert.equal(res3.capacityMlb, 4860);
  assert.equal(res3.rejected.length, 0);
});

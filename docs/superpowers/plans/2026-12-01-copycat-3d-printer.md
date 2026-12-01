# Copycat 3D Printer Multiblock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a survival-obtainable, tileable 3D Printer multiblock (`cc:copycat_smelter`, `cc:molten_tank`, `cc:copycat_printer`, `cc:printer_booster`) with molten copper (`mlb`) economy, fuel-speed smelting, nozzle/coil upgrades, animated visual entities, chest output, and crafting recipes.

**Architecture:** Pure domain logic (molten copper math, fuel tiers, block `mlb` costs, tank prism validation, speed formulas) lives in `scripts/systems/printer/logic.js` and is unit-tested with `node --test`. World state persists in `world.setDynamicProperty`, while lightweight Bedrock entities (`cc:printer_flow`, `cc:printer_head`, `cc:printer_orb`) provide animations only while machines are active. Machine blocks live under `Bedrock Copycats [BP]/blocks/printer/` so `datagen` continues to manage `blocks/copycat/base/` cleanly.

**Tech Stack:** Minecraft Bedrock Edition (`min_engine_version` 1.21.130), `@minecraft/server` 1.18.0, `@minecraft/server-ui` 1.3.0, Node.js >= 18 (`node --test`).

**Spec:** [2026-12-01-copycat-3d-printer-design.md](../specs/2026-12-01-copycat-3d-printer-design.md)

## Global Constraints
- `1 copper nugget = 1 mlb`, `1 copper ingot = 1 bucket = 9 mlb`, `1 copper block = 81 mlb`.
- Base melt time: `80 ticks (4.0s)` per ingot (`9 mlb`), divided by fuel speed multiplier.
- Base print time: `100 ticks (5.0s)` for all Copycat shapes, divided by `nozzleMultiplier * coilMultiplier` (clamped `>= 10` ticks).
- Tank capacity: `1x1` = `9 mlb/block`; `2x2` (max length `5` horizontal or vertical) = `18 mlb/block`; `3x3` (max length `15` horizontal or vertical) = `36 mlb/block`.
- Generated files (`Bedrock Copycats [BP]/blocks/copycat/generated/`, `Bedrock Copycats [BP]/scripts/generated/`) must remain gitignored.

## Review Focus
- **Tank over-extension:** Placing a tank block that would push a `2x2` tank past `5` blocks or a `3x3` tank past `15` blocks must reject joining that tank group and notify the player instead of silently inflating capacity.
- **Lava bucket return:** Consuming `minecraft:lava_bucket` as smelter fuel must return `minecraft:bucket` to the player (or drop it / place in adjacent chest) without losing the bucket.
- **Full or missing output chest:** Printing must pause/wait without consuming `mlb` if no adjacent chest/barrel exists or if all adjacent chests are full.
- **Chunk unload / block break cleanup:** Breaking an active Printer or Smelter must despawn its visual animation entities (`cc:printer_flow`, `cc:printer_head`, `cc:printer_orb`) and refund any installed Nozzle upgrade.
- **Non-blocking tick loop:** Idle machines must not spawn visual entities or run heavy scans every tick.

---

### Task 1: Pure Printer Logic & Tank Multiblock Math

**Files:**
- Create: `Bedrock Copycats [BP]/scripts/systems/printer/logic.js`
- Create: `tests/printer.test.mjs`

**Interfaces:**
- Produces: `MLB_PER_INGOT`, `COPPER_VALUES`, `FUEL_TIERS`, `NOZZLE_TIERS`, `SHAPE_COSTS`, `getFuelInfo(itemId)`, `getPrintTicks(nozzleId, coilCount)`, `getMeltTicks(fuelSpeed)`, `computeTankGroup(coords)`

- [ ] **Step 1: Write the failing unit tests in `tests/printer.test.mjs`**

```js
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
  assert.equal(getPrintTicks("cc:nozzle_netherite", 99), 13); // capped at 4 coils
});

test("shape costs cover all 25 copycat shapes", () => {
  assert.equal(getShapeCost("cc:copycat_button"), 2);
  assert.equal(getShapeCost("cc:copycat_stair"), 7);
  assert.equal(getShapeCost("cc:copycat_block"), 9);
  assert.equal(getShapeCost("cc:copycat_door"), 9);
});

test("tank group calculates 1x1, 2x2x5, and 3x3x15 capacities and rejects oversize", () => {
  assert.equal(computeTankGroup([{ x: 0, y: 0, z: 0 }]).capacityMlb, 9);

  // 2x2x5 vertical = 20 blocks * 18 mlb = 360 mlb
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

  // Adding a 6th layer to 2x2 rejects the extra blocks
  tank2x2.push({ x: 0, y: 5, z: 0 });
  const res2Over = computeTankGroup(tank2x2);
  assert.equal(res2Over.rejected.length, 1);

  // 3x3x15 horizontal = 135 blocks * 36 mlb = 4860 mlb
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/printer.test.mjs`
Expected: FAIL (`ERR_MODULE_NOT_FOUND`)

- [ ] **Step 3: Implement `Bedrock Copycats [BP]/scripts/systems/printer/logic.js`**
Implement all constants, lookups, speed calculations, and `computeTankGroup(coords)` with bounding-box/cross-section detection (`1x1` = `9 mlb/block`, `2x2` up to `5` = `18 mlb/block`, `3x3` up to `15` = `36 mlb/block`).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/printer.test.mjs`
Expected: PASS (5/5 tests)

- [ ] **Step 5: Commit**

```bash
git add "Bedrock Copycats [BP]/scripts/systems/printer/logic.js" tests/printer.test.mjs
git commit -m "feat(printer): add molten copper economy, fuel, speed, and tank math"
```

---

### Task 2: Manifest, Items, Machine Blocks, Textures & Lang

**Files:**
- Modify: `Bedrock Copycats [BP]/manifest.json` (add `@minecraft/server-ui` 1.3.0)
- Create: `Bedrock Copycats [BP]/items/copper_nugget.item.json`, `nozzle_iron.item.json`, `nozzle_gold.item.json`, `nozzle_diamond.item.json`, `nozzle_netherite.item.json`
- Create: `Bedrock Copycats [BP]/blocks/printer/copycat_smelter.block.json`, `molten_tank.block.json`, `copycat_printer.block.json`, `printer_booster.block.json`
- Create: `Bedrock Copycats [BP]/loot_tables/blocks/copycat_smelter.json`, `molten_tank.json`, `copycat_printer.json`, `printer_booster.json`
- Create: `Bedrock Copycats [RP]/models/blocks/copycat_smelter.geo.json`, `molten_tank.geo.json`, `copycat_printer.geo.json`, `printer_booster.geo.json`
- Create: Pixel-art PNG textures in `Bedrock Copycats [RP]/textures/blocks/printer/` and `Bedrock Copycats [RP]/textures/items/`
- Modify: `Bedrock Copycats [RP]/blocks.json`, `Bedrock Copycats [RP]/textures/terrain_texture.json`, `Bedrock Copycats [RP]/textures/item_texture.json`, `Bedrock Copycats [RP]/texts/en_US.lang`

- [ ] **Step 1: Add `@minecraft/server-ui` to `Bedrock Copycats [BP]/manifest.json`**
- [ ] **Step 2: Create the 5 item JSONs (`cc:copper_nugget` + 4 nozzle upgrades) and generate clean 16x16 PNG item textures + register in `item_texture.json`**
- [ ] **Step 3: Create the 4 machine block JSONs (`cc:copycat_smelter`, `cc:molten_tank`, `cc:copycat_printer`, `cc:printer_booster`), loot tables, `.geo.json` models, 16x16 block PNG textures, and register in `blocks.json`, `terrain_texture.json`, and `en_US.lang`**
- [ ] **Step 4: Validate all new/modified JSON files with Python `json.load`**
- [ ] **Step 5: Commit**

```bash
git add "Bedrock Copycats [BP]/manifest.json" "Bedrock Copycats [BP]/items/" "Bedrock Copycats [BP]/blocks/printer/" "Bedrock Copycats [BP]/loot_tables/blocks/" "Bedrock Copycats [RP]/"
git commit -m "feat(printer): add machine blocks, nozzle items, models, textures, and lang"
```

---

### Task 3: Survival Crafting Recipes

**Files:**
- Create: `Bedrock Copycats [BP]/recipes/copper_nugget_from_ingot.json`, `copper_ingot_from_nuggets.json`, `wrench.json`, `copycat_smelter.json`, `molten_tank.json`, `copycat_printer.json`, `printer_booster.json`, `nozzle_iron.json`, `nozzle_gold.json`, `nozzle_diamond.json`, `nozzle_netherite.json`

- [ ] **Step 1: Create all 11 recipe JSONs using `format_version: "1.20.10"` (`minecraft:recipe_shaped` / `minecraft:recipe_shapeless`)**
- [ ] **Step 2: Validate all recipe JSONs with Python `json.load`**
- [ ] **Step 3: Commit**

```bash
git add "Bedrock Copycats [BP]/recipes/"
git commit -m "feat(printer): add survival crafting recipes for printer multiblock and upgrades"
```

---

### Task 4: Visual Animation Entities (`cc:printer_flow`, `cc:printer_head`, `cc:printer_orb`)

**Files:**
- Create: `Bedrock Copycats [BP]/entities/printer_flow.json`, `printer_head.json`, `printer_orb.json`
- Create: `Bedrock Copycats [RP]/entity/printer_flow.entity.json`, `printer_head.entity.json`, `printer_orb.entity.json`
- Create: `Bedrock Copycats [RP]/models/entity/printer_flow.geo.json`, `printer_head.geo.json`, `printer_orb.geo.json`
- Create: `Bedrock Copycats [RP]/animations/printer.animation.json`
- Create: `Bedrock Copycats [RP]/render_controllers/printer.render_controllers.json`
- Create: `Bedrock Copycats [RP]/textures/entity/printer_effects.png`

- [ ] **Step 1: Create BP entity behavior files (invulnerable, no gravity, no collision, despawnable/managed by script)**
- [ ] **Step 2: Create RP entity client files, geometries, animations (flowing molten pulse, X/Z/Y nozzle scan + rising preview, chest arc orb), render controllers, and texture**
- [ ] **Step 3: Validate all entity/animation/render_controller JSONs with Python `json.load`**
- [ ] **Step 4: Commit**

```bash
git add "Bedrock Copycats [BP]/entities/" "Bedrock Copycats [RP]/entity/" "Bedrock Copycats [RP]/models/entity/" "Bedrock Copycats [RP]/animations/" "Bedrock Copycats [RP]/render_controllers/" "Bedrock Copycats [RP]/textures/entity/"
git commit -m "feat(printer): add animated flow, nozzle head, and chest orb visual entities"
```

---

### Task 5: Multiblock Network, State Persistence, Tick Loop, UI & Animations

**Files:**
- Create: `Bedrock Copycats [BP]/scripts/systems/printer/state.js`
- Create: `Bedrock Copycats [BP]/scripts/systems/printer/animations.js`
- Create: `Bedrock Copycats [BP]/scripts/systems/printer/ui.js`
- Create: `Bedrock Copycats [BP]/scripts/systems/printer/index.js`
- Modify: `Bedrock Copycats [BP]/scripts/main.js`

- [ ] **Step 1: Implement `state.js`** — Dynamic property persistence (`getMachineState`, `setMachineState`, `deleteMachineState`), active machine index, and BFS `scanNetwork(dimension, startLoc)` that collects connected `cc:copycat_smelter`, `cc:molten_tank` (validated via `computeTankGroup`), `cc:copycat_printer`, adjacent `cc:printer_booster`, and adjacent chests/barrels/hoppers.
- [ ] **Step 2: Implement `animations.js`** — Manage `cc:printer_flow` along Smelter↔Tank↔Printer connections, `cc:printer_head` on active Printers with molten spark particles & sounds, and `cc:printer_orb` arcing to the target chest on completion.
- [ ] **Step 3: Implement `ui.js`** — `@minecraft/server-ui` Copycat Catalog form on `cc:copycat_printer` (shape picker with `mlb` cost, Auto-Print toggle, Print Once, Nozzle swapper, network `mlb` & speed readout).
- [ ] **Step 4: Implement `index.js` and wire `initPrinterSystem()` in `main.js`** — Placement/break/interact handlers, hopper/chest input pulling for Smelters, lava bucket return, smelting & printing tick loop, tank `cc:fill_level` & smelter `cc:lit` & printer `cc:printing` block state updates.
- [ ] **Step 5: Run `node --test tests/printer.test.mjs` and syntax-check all JS files (`node --check`)**
- [ ] **Step 6: Commit**

```bash
git add "Bedrock Copycats [BP]/scripts/systems/printer/" "Bedrock Copycats [BP]/scripts/main.js"
git commit -m "feat(printer): implement multiblock network, tick loop, UI, and animation controller"
```

---

### Task 6: Final Verification & Deploy

- [ ] **Step 1: Run `node --test tests/printer.test.mjs`**
- [ ] **Step 2: Run `npm run datagen` to verify copycat generation & deploy updated BP/RP to `games/com.mojang`**
- [ ] **Step 3: Verify `git status` is clean of generated files**

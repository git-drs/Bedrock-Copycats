# Copycat 3D Printer Multiblock — Design Spec

**Date:** 2026-12-01  
**Project:** Bedrock Copycats (Minecraft Bedrock Edition 1.21.130+ / `@minecraft/server` 1.18.0 + `@minecraft/server-ui`)

## 1. Overview
Add a survival-obtainable, tileable **3D Printer multiblock system** that melts copper into molten copper (`mlb`) and prints any Copycat block shape into adjacent chests with custom entity animations, particles, and sounds.

### Molten Copper Units
- `1 copper nugget = 1 mlb` (adds `cc:copper_nugget`; 1 ingot ↔ 9 nuggets)
- `1 copper ingot = 1 bucket = 9 mlb`
- `1 copper block = 9 buckets = 81 mlb`

---

## 2. Multiblock Components & Auto-Detection
All four machine blocks auto-detect adjacent machine blocks and vanilla storage containers (`minecraft:chest`, `minecraft:trapped_chest`, `minecraft:barrel`) on placement, removal, and active ticks via a BFS network scan:

1. **`cc:copycat_smelter` (Smelter)**
   - Accepts copper (`cc:copper_nugget`, `minecraft:copper_ingot`, `minecraft:copper_block`) and fuel via direct right-click or an adjacent input hopper/chest.
   - Internal buffer: `36 mlb` (`4` buckets). Pushes molten copper into the connected Tank/Printer network.
   - Block state `cc:lit` (`false | true`) drives emissive furnace glow & flame/lava particles.

2. **`cc:molten_tank` (Molten Copper Tank)**
   - Expandable rectangular multiblock storage that scales capacity by cross-section and length:
     - **1×1 / non-rectangular**: `1 bucket (9 mlb)` per block.
     - **2×2 cross-section** (stackable up to **5 blocks** horizontally or vertically): `2 buckets (18 mlb)` per block (max `2×2×5 = 20` blocks → `40 buckets = 360 mlb`).
     - **3×3 cross-section** (stackable up to **15 blocks** horizontally or vertically): `4 buckets (36 mlb)` per block (max `3×3×15 = 135` blocks → `540 buckets = 4,860 mlb`).
   - Blocks placed beyond the `5`-block (`2×2`) or `15`-block (`3×3`) axis limit do not join that tank group and notify the player via actionbar.
   - Block state `cc:fill_level` (`0..4`) visually shows molten copper fill level.

3. **`cc:copycat_printer` (3D Printer)**
   - Connects to any adjacent Smelter or Tank network to draw molten copper (`mlb`) and deposits finished Copycat blocks into any adjacent Chest/Barrel.
   - Right-click opens the **Copycat Catalog UI** (`@minecraft/server-ui` `ActionFormData` / `ModalFormData`) to:
     - Browse & select any of the 25 Copycat block shapes (showing `mlb` cost).
     - Toggle **Auto-Print** (continuously prints while `mlb` and chest space are available) or **Print Once**.
     - Install/swap **Nozzle Upgrades** and inspect network `mlb` / speed stats.

4. **`cc:printer_booster` (Overclocker Coil)**
   - Optional speed-up block attached directly adjacent to `cc:copycat_printer` (up to 4 sides).
   - Each adjacent Coil adds `+25%` print speed (up to `+100%` / `2.0x` total).

---

## 3. Smelting, Fuel & Printing Math

### Fuel Tiers (Burn Duration & Smelt Speed)
Base melt time for `1 copper ingot (9 mlb)` is **`80 ticks (4.0s)`**, divided by the fuel's speed multiplier:

| Fuel | Speed Multiplier | Time / Ingot | Burn Duration |
|---|---|---|---|
| Sticks / Saplings | `1.0x` | `4.00s` (80t) | `5s`–`15s` |
| Planks / Logs / Wood | `1.0x` | `4.00s` (80t) | `15s`–`30s` |
| Coal / Charcoal | `1.5x` | `2.67s` (53t) | `80s` |
| Blaze Rod | `2.0x` | `2.00s` (40t) | `120s` |
| Coal Block | `2.0x` | `2.00s` (40t) | `800s` |
| Lava Bucket | `3.0x` | `1.33s` (27t) | `1000s` (returns `minecraft:bucket`) |

### Copycat Block Costs (`mlb`)
Every Copycat block has the **same base print time (`100 ticks / 5.0s`)**, while material cost scales by shape volume:

- **`2 mlb`**: `copycat_button`, `copycat_pressure_plate`, `copycat_layer`
- **`3 mlb`**: `copycat_chain`, `copycat_lantern`, `copycat_bars`
- **`4 mlb`**: `copycat_ladder`, `copycat_board`, `copycat_pannel`, `copycat_horizontal_pannel`, `copycat_step`
- **`5 mlb`**: `copycat_slab`, `copycat_vertical_slab`, `copycat_trapdoor`
- **`6 mlb`**: `copycat_beam`, `copycat_corner_beam`, `copycat_horizontal_corner_beam`, `copycat_slope`, `copycat_fence`, `copycat_fence_gate`
- **`7 mlb`**: `copycat_wall`, `copycat_stair`
- **`9 mlb`**: `copycat_block`, `copycat_door`, `copycat_table`

### Printer Speed Upgrades
Effective print ticks = `max(10, round(100 / (nozzleMultiplier * coilMultiplier)))`:
- **Nozzle Tiers** (`nozzleMultiplier`):
  - Copper Nozzle (default): `1.0x` (`5.00s`)
  - Iron Nozzle (`cc:nozzle_iron`): `1.5x` (`3.33s`)
  - Gold Nozzle (`cc:nozzle_gold`): `2.0x` (`2.50s`)
  - Diamond Nozzle (`cc:nozzle_diamond`): `3.0x` (`1.67s`)
  - Netherite Nozzle (`cc:nozzle_netherite`): `4.0x` (`1.25s`)
- **Adjacent Coils** (`coilMultiplier`): `1 + 0.25 * min(4, adjacentCoils)` (up to `2.0x`).

---

## 4. Animations, Particles & Audio
Three lightweight visual-only Bedrock entities (spawned only while active, despawned when idle/broken):
1. **`cc:printer_flow`**: Animated glowing molten copper stream bridging active Smelters → Tanks → Printers.
2. **`cc:printer_head`**: Animated 3D gantry/nozzle moving in X/Z/Y layers above the Printer bed with a rising preview of the selected Copycat shape, molten spark particles, and piston/anvil/fizzle sounds.
3. **`cc:printer_orb`**: Animated printed block orb arcing from the Printer into the target Chest upon completion with a deposit pop sound.

---

## 5. Persistence & Survival Crafting
- **State Persistence**: Machine & tank network state is stored in `world.setDynamicProperty` keyed by dimension and coordinates, surviving chunk unloads and world restarts without idle entity overhead.
- **Dependencies**: Add `@minecraft/server-ui` (`1.3.0`) to `Bedrock Copycats [BP]/manifest.json`.
- **Survival Recipes** (`Bedrock Copycats [BP]/recipes/`):
  - `cc:copper_nugget` (1 copper ingot ↔ 9 nuggets)
  - `cc:wrench`
  - `cc:copycat_smelter`, `cc:molten_tank`, `cc:copycat_printer`, `cc:printer_booster`
  - `cc:nozzle_iron`, `cc:nozzle_gold`, `cc:nozzle_diamond`, `cc:nozzle_netherite`

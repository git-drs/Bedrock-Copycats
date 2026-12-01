// systems/support.js - vanilla-style "needs support" rules for attached copycats (buttons, ladders, lanterns,
// pressure plates, doors). Placement is refused without support, and a block whose support goes away pops off
// and drops itself (plus the applied material), like vanilla.
import { ItemStack } from "@minecraft/server";
import { getShapeId, isVariant, getMaterialItem, getSounds, MATERIAL_STATE } from "../core/registry.js";
import { playSound } from "../core/sound.js";
import { registerNeighborHandler, refreshAround, DIRECTIONS, DIRECTIONS_OPPOSITE } from "./connections.js";

/** Button facing -> direction of the block it is attached to. */
const BUTTON_SUPPORT = { up_ns: "down", up_ew: "down", down_ns: "up", down_ew: "up", north: "south", south: "north", east: "west", west: "east" };
/** Ladder block_face (face that was clicked) -> direction of the wall it hangs on. */
export const LADDER_SUPPORT = { north: "south", south: "north", east: "west", west: "east" };

/**
 * shape -> { dir(states) => support direction | null (no support needed) | undefined (invalid), kind }
 *   kind "full":   the touching face must be a full sturdy face (ladders, buttons, doors)
 *   kind "center": a sturdy face OR a thin centre post such as a fence, wall, chain or bars (lanterns, plates)
 */
const RULES = {
  "cc:copycat_button": { kind: "full", dir: (s) => BUTTON_SUPPORT[s["cc:facing"]] },
  "cc:copycat_ladder": { kind: "full", dir: (s) => LADDER_SUPPORT[s["minecraft:block_face"]] },
  "cc:copycat_lantern": { kind: "center", dir: (s) => (s["cc:hanging"] ? "up" : "down") },
  "cc:copycat_pressure_plate": { kind: "center", dir: () => "down" },
  "cc:copycat_door": { kind: "door", dir: () => "down" },
};

export const needsSupport = (shapeId) => shapeId in RULES;

// Vanilla blocks that are solid but do not offer a full face. Centre-post blocks are listed in CENTER_POSTS.
const NOT_STURDY = /(^|[_:])(fence|gate|wall|bars|chain|slab|stairs|pane|carpet|torch|sign|banner|door|trapdoor|button|pressure_plate|lever|rail|sapling|flower|tulip|orchid|allium|daisy|poppy|dandelion|bluet|lily|rose|fern|grass|bush|vine|vines|ladder|lantern|candle|cake|bed|chest|scaffolding|snow_layer|redstone_wire|repeater|comparator|campfire|anvil|cactus|bamboo|kelp|seagrass|coral|mushroom|portal|fire|web|head|skull|pot|end_rod|lightning_rod|frame|pointed_dripstone|amethyst_bud|amethyst_cluster|chorus|sea_pickle|turtle_egg|bell|grindstone|stonecutter_block|enchanting_table|brewing_stand|cauldron|hopper|daylight_detector|lectern|azalea|dripleaf|spore_blossom|hanging_roots|glow_lichen|sculk_vein|sculk_sensor|sculk_shrieker|calibrated|decorated_pot|conduit|structure_void)($|_)/;
// Full blocks whose names contain one of the words above (grass_block, sea_lantern, bamboo_planks, coral blocks...).
const FULL_NAMES = /(_block$|_planks$|_leaves$|_mosaic$|_bricks?$|_wood$|_log$|_stem$|_hyphae$|^minecraft:sea_lantern$|^minecraft:bedrock$)/;
const CENTER_POSTS =/(fence|_wall$|^minecraft:wall$|chain|iron_bars|_bars$|glass_pane|pane$)/;
const COPYCAT_CENTER = new Set(["cc:copycat_fence", "cc:copycat_wall", "cc:copycat_bars", "cc:copycat_chain", "cc:copycat_beam", "cc:copycat_fence_gate"]);

const stateOf = (block) => { try { return block.permutation.getAllStates(); } catch { return {}; } };

/** Does `nb` offer support on its `face` (the face touching the supported block)? */
function copycatFace(nb, shape, face, kind) {
  const s = stateOf(nb);
  const half = s["minecraft:vertical_half"];
  switch (shape) {
    case "cc:copycat_block": return true;
    case "cc:copycat_slab":
    case "cc:copycat_stair": return (face === "up" && half === "top") || (face === "down" && half !== "top");
    case "cc:copycat_layer": return face === "down" || (face === "up" && s["cc:height"] === 8);
    case "cc:copycat_table": return face === "up";
    case "cc:copycat_door": return kind === "door" && face === "up" && s["cc:half"] === "lower";
    default:
      if (kind === "center" && (face === "up" || face === "down") && COPYCAT_CENTER.has(shape)) {
        if (shape === "cc:copycat_chain") return s["cc:axis"] === "y";
        if (shape === "cc:copycat_beam") return s["cc:axis"] === "y" && s["cc:off_a"] === "mid" && s["cc:off_b"] === "mid"; // only an upright, centred beam is a centre post
        return true;
      }
      return false;
  }
}

export function faceSupports(nb, face, kind) {
  if (!nb?.typeId) return false;
  try { if (nb.isAir || nb.isLiquid) return false; } catch { /* older API */ }
  const id = nb.typeId;
  if (id === "minecraft:air") return false;
  const shape = getShapeId(id);
  if (shape) return copycatFace(nb, shape, face, kind);
  if (kind === "door") kind = "full";
  if (kind === "center" && (face === "up" || face === "down") && CENTER_POSTS.test(id)) return true;
  if (/double_slab/.test(id)) return true;
  if (/_slab$/.test(id) || /(^|_)slab$/.test(id)) {
    const top = stateOf(nb)["minecraft:vertical_half"] === "top" || stateOf(nb)["top_slot_bit"] === true;
    return (face === "up" && top) || (face === "down" && !top);
  }
  if (FULL_NAMES.test(id)) return true;
  if (NOT_STURDY.test(id)) return false;
  try { return nb.isSolid ?? true; } catch { return true; }
}

/** Direction the support lies in for `shapeId` with `states`; null = needs none, undefined = can never survive. */
export function supportDirection(shapeId, states) {
  const rule = RULES[shapeId];
  if (!rule) return null;
  if (shapeId === "cc:copycat_door" && states["cc:half"] === "upper") return "down"; // upper half rests on the lower half
  return rule.dir(states);
}

/** Can a block of `shapeId` with `states` survive at `location`? */
export function canSurvive(dimension, location, shapeId, states) {
  const rule = RULES[shapeId];
  if (!rule) return true;
  const dir = supportDirection(shapeId, states);
  if (dir === null) return true;
  if (dir === undefined) return false;
  const off = DIRECTIONS[dir];
  let nb;
  try { nb = dimension.getBlock({ x: location.x + off.x, y: location.y + off.y, z: location.z + off.z }); } catch { return true; } // unloaded: leave it
  if (!nb) return true;
  if (shapeId === "cc:copycat_door" && states["cc:half"] === "upper") return getShapeId(nb.typeId) === "cc:copycat_door";
  return faceSupports(nb, DIRECTIONS_OPPOSITE[dir], rule.kind);
}

/** For beforeOnPlayerPlace: cancel the event when the block would have nothing to hang on. Returns true if allowed. */
export function checkPlacement(event) {
  const perm = event.permutationToPlace;
  const shapeId = getShapeId(perm.type.id);
  if (canSurvive(event.dimension, event.block.location, shapeId, perm.getAllStates())) return true;
  event.cancel = true;
  return false;
}

/** Break `block` like vanilla does when it loses support: drop the copycat (and its material) with the break sound. */
export function popOff(block) {
  const { dimension } = block;
  const location = { ...block.location };
  const typeId = block.typeId;
  const shapeId = getShapeId(typeId);
  const states = stateOf(block);
  const at = { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 };
  try {
    dimension.setBlockType(location, "minecraft:air");
    const isUpperDoor = shapeId === "cc:copycat_door" && states["cc:half"] === "upper";
    if (!isUpperDoor) dimension.spawnItem(new ItemStack(shapeId, 1), at);
    if (isVariant(typeId) && !isUpperDoor) {
      const mat = getMaterialItem(typeId, states[MATERIAL_STATE]);
      if (mat) dimension.spawnItem(new ItemStack(mat, 1), at);
    }
    playSound(dimension, location, getSounds(typeId).break ?? { sound: "random.break", volume: 0.5 });
  } catch (e) {
    console.warn(`[copycat] pop-off failed: ${e}`);
  }
  refreshAround(dimension, location); // a popped door lower half takes the upper half with it, etc.
}

registerNeighborHandler((_block, shapeId) => needsSupport(shapeId), (block) => {
  if (!canSurvive(block.dimension, block.location, getShapeId(block.typeId), stateOf(block))) popOff(block);
});


// config.js - the ONLY hand-edited tunables for the scripts.
// Shapes, materials, groups and sounds are NOT listed here: they come from generated/registry.js,
// which `node datagen/run.mjs` rebuilds from the base blocks and vanilla Minecraft data.

export const WRENCH_ID = "cc:wrench";
export const TOGGLE_COMPONENT = "cc:toggleable"; // custom component on the trapdoor shape

/** Allow applying a different material to a block that is already textured. Default false: copycats cannot be retextured once textured (must be reset with a wrench first). */
export const ALLOW_RETEXTURE = false;

// Beam placement reads where you aimed from the click's faceLocation. On an axis where the clicked block's world coordinate is
// negative the game reports that fraction mirrored (1 - the real one), so placement came out right in one part of the world and
// wrong in another. true undoes that per axis, using the block's own coordinate.
export const FIX_NEGATIVE_FACE_LOCATION = true;
// Panels (and beam offsets) across the x axis come out mirrored in game: placed against an east face they were drawn on the
// far side of the cell, not against the face (the saved state was the intended one). true mirrors the x offset when the new
// block hugs the face you aimed at. If east / west panels ever land on the far side again, set this back to false.
export const FLIP_PANEL_X = true;
// Show what the last placement saw on the action bar (face, where you aimed, what it chose). For reporting problems.
export const DEBUG_PLACEMENT = true;

/** Cooldowns in ticks (stops the double-fire of interact events). */
export const COOLDOWN_TICKS = { texture: 20, wrench: 10, transform: 10 };

/** Warn in the console when the game has vanilla blocks the registry does not know (run datagen). */
export const VERSION_CHECK = true;

/** Feedback sounds (vanilla sound event names). Material sounds come from the registry. */
export const SOUNDS = {
  textureAdd: { sound: "block.itemframe.add_item" },
  reset: { sound: "block.itemframe.remove_item", volume: 0.8, pitch: 0.8 },
  rotate: { sound: "block.itemframe.rotate_item", volume: 0.7, pitch: 1.2 },
  move: { sound: "block.itemframe.place" },
  pickupPop: { sound: "random.pop", volume: 0.5, pitch: 1.2 },
  pickupPlace: { sound: "place.copper" },
};

/**
 * Neighbour-connection rules, keyed by BASE shape id. Which blocks have connection states
 * (cc:north_connected, ...) is detected from the block files; only the *rule* lives here.
 *   self      connect to the same shape (textured variants count as the same shape)
 *   tag       connect to blocks having `tag`
 *   whitelist connect to the shapes/blocks in allowList
 *   blacklist never connect to blocks whose shape/type id contains a word of denyList; otherwise connect to blocks
 *             having `tag` or whose id contains a word of allowList; any other neighbour must be solid and not a
 *             liquid (so fences ignore water, flowers, carpets, rails...)
 * Shapes with connection states but no rule here default to "self".
 */
export const CONNECTION_RULES = {
  "cc:copycat_fence": {
    rule: "blacklist",
    tag: "fences",
    allowList: ["fence"], // vanilla fences and fence gates (not solid, so they need naming)
    denyList: ["slab", "stair", "trapdoor", "pannel", "board", "beam", "lantern", "torch", "layer", "pane", "bars", "sign", "banner", "button", "ladder"],
  },
  "cc:copycat_bars": {
    rule: "blacklist",
    tag: "bars",
    allowList: ["iron_bars", "_bars", "glass_pane", "_wall"],
    denyList: ["slab", "stair", "trapdoor", "pannel", "board", "beam", "lantern", "torch", "layer", "fence", "sign", "banner", "button", "ladder"],
  },
  "cc:copycat_wall": {
    rule: "blacklist",
    tag: "walls",
    allowList: ["_wall", "fence_gate", "iron_bars", "_bars", "glass_pane"],
    denyList: ["slab", "stair", "trapdoor", "pannel", "board", "beam", "lantern", "torch", "layer", "sign", "banner", "button", "ladder"],
  },
};

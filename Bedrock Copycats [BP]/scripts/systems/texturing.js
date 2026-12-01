// systems/texturing.js - use a vanilla block item on a copycat to give it that block's texture.
import { system, ItemStack } from "@minecraft/server";
import { ALLOW_RETEXTURE, COOLDOWN_TICKS, SOUNDS } from "../config.js";
import { MATERIAL_STATE, getShapeId, isBaseShape, isVariant, resolveTexture, getMaterialItem } from "../core/registry.js";
import { permutationFrom, getState } from "../core/blockStates.js";
import { tryCooldown, blockKey } from "../core/cooldown.js";
import { playSound } from "../core/sound.js";
import { giveOrDrop, consumeHeldItem, isCreative } from "../core/compat.js";
import { updateWithNeighbors } from "./connections.js";
import { getDoorSibling } from "./door.js";

/** @returns {boolean} true if the interaction was handled */
export function handleTexturing({ player, block, item, cancel }) {
  // Sneak-click lets the player place blocks against a copycat instead of texturing it.
  if (player.isSneaking) return false;

  // If the block is already textured, do not texture it again
  if (!isBaseShape(block.typeId) || isVariant(block.typeId)) {
    if (!ALLOW_RETEXTURE) return false;
  }

  const shapeId = getShapeId(block.typeId);
  const target = shapeId && resolveTexture(item.typeId, shapeId);
  if (!target) return false;

  const { dimension, location } = block;
  const already = block.typeId === target.typeId && getState(block.permutation, MATERIAL_STATE) === target.stateValue;
  cancel();
  if (already || !tryCooldown(`tex|${blockKey(block)}`, COOLDOWN_TICKS.texture)) return true;

  system.runTimeout(() => {
    try {
      const current = dimension.getBlock(location);
      if (!current || getShapeId(current.typeId) !== shapeId) return;

      // Abort if block is already textured and retexturing is disabled
      if ((!isBaseShape(current.typeId) || isVariant(current.typeId)) && !ALLOW_RETEXTURE) return;

      // If retexturing an existing textured block in Survival, refund the previous material item
      if (isVariant(current.typeId)) {
        if (!isCreative(player)) {
          const oldState = getState(current.permutation, MATERIAL_STATE);
          const oldItem = getMaterialItem(current.typeId, oldState);
          if (oldItem) giveOrDrop(player, dimension, location, new ItemStack(oldItem, 1));
        }
      }

      current.setPermutation(permutationFrom(current.permutation, target.typeId, { [MATERIAL_STATE]: target.stateValue }));
      if (shapeId === "cc:copycat_door") {
        const sibling = getDoorSibling(current);
        if (sibling) {
          sibling.setPermutation(permutationFrom(sibling.permutation, target.typeId, { [MATERIAL_STATE]: target.stateValue }));
        }
      }
      consumeHeldItem(player, item.typeId);
      playSound(dimension, location, SOUNDS.textureAdd);
      playSound(dimension, location, target.sound?.place);
      updateWithNeighbors(current);
    } catch (e) {
      console.error(`[copycat] texturing ${shapeId} with ${item.typeId} failed: ${e}`);
    }
  }, 1);
  return true;
}

// core/compat.js - the one place that knows about @minecraft/server API differences between versions.
// Everything else uses the normalized shapes returned here, so an API bump only touches this file.
import { world, system } from "@minecraft/server";

/**
 * Subscribe to "player used/interacted with a block". Works with both the older
 * world.beforeEvents.itemUseOn and the newer world.beforeEvents.playerInteractWithBlock.
 * handler receives { player, block, face, faceLocation, item, cancel() }.
 */
export function onBlockInteract(handler) {
  const evt = world.beforeEvents.playerInteractWithBlock ?? world.beforeEvents.itemUseOn;
  if (!evt) { console.error("[copycat] No block-interact event available in this @minecraft/server version"); return; }
  evt.subscribe((e) => {
    handler({
      player: e.player ?? e.source,
      block: e.block,
      face: e.blockFace,
      faceLocation: e.faceLocation, // where on that face the player clicked (0..1 within the block)
      item: e.itemStack,
      cancel: () => { e.cancel = true; },
    });
  });
}

/** Subscribe to the one-time startup event where custom components must be registered. */
export function onStartup(handler) {
  const evt = system.beforeEvents?.startup ?? world.beforeEvents?.worldInitialize;
  if (!evt) { console.error("[copycat] No startup event available in this @minecraft/server version"); return; }
  evt.subscribe(handler);
}

/** True if the player is in Creative mode (tolerant of API differences). */
export function isCreative(player) {
  try { return String(player?.getGameMode?.()).toLowerCase() === "creative"; } catch { return false; }
}

/** Type id of the item in the player's main hand, or undefined. */
export function mainhandId(player) {
  try { return player?.getComponent("minecraft:equippable")?.getEquipment("Mainhand")?.typeId; } catch { return undefined; }
}

/** Remove one item of `typeId` from the player's selected slot (no-op in Creative). */
export function consumeHeldItem(player, typeId) {
  if (isCreative(player)) return;
  try {
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) return;
    const slot = player.selectedSlotIndex;
    const held = container.getItem(slot);
    if (!held || held.typeId !== typeId) return;
    if (held.amount > 1) { held.amount -= 1; container.setItem(slot, held); } else container.setItem(slot, undefined);
  } catch (e) {
    console.warn(`[copycat] could not consume item: ${e}`);
  }
}

/** Give an item stack directly to the player inventory, or spawn it at the block location if full. */
export function giveOrDrop(player, dimension, location, stack) {
  if (!stack) return;
  try {
    const inv = player?.getComponent("minecraft:inventory") ?? player?.getComponent("inventory");
    const container = inv?.container;
    if (container) {
      const leftover = container.addItem(stack);
      if (!leftover) return;
      if (dimension && location) {
        dimension.spawnItem(leftover, { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 });
      }
      return;
    }
  } catch (e) {
    console.warn(`[copycat] container addItem error: ${e}`);
  }

  try {
    if (dimension && location) {
      dimension.spawnItem(stack, { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 });
    }
  } catch (_) {}
}

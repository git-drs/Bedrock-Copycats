// systems/transform.js - wrench on an untextured, transformable copycat: rotate (top/bottom face) or flip half (sides).
// Beams and panels have their own sub-block orientation rules (systems/orient.js).
import { system } from "@minecraft/server";
import { COOLDOWN_TICKS, SOUNDS } from "../config.js";
import { canChangePosition, canRotate, getOrient, isTransformable } from "../core/registry.js";
import { nextRotation, getState, permutationFrom, toggledPosition } from "../core/blockStates.js";
import { tryCooldown, blockKey } from "../core/cooldown.js";
import { playSound } from "../core/sound.js";
import { updateWithNeighbors } from "./connections.js";
import { wrenchOrient } from "./orient.js";

export function handleTransform({ player, block, face, cancel }) {
  if (!tryCooldown(`xf|${player.id}|${blockKey(block)}`, COOLDOWN_TICKS.transform)) return;
  cancel();
  const { dimension, location } = block;
  const typeId = block.typeId;

  system.runTimeout(() => {
    try {
      const target = dimension.getBlock(location);
      if (!target || target.typeId !== typeId || !isTransformable(typeId)) return;
      if (getOrient(typeId)) return wrenchOrient(player, target, String(face).toLowerCase());
      const perm = target.permutation;

      if (perm.getState("cc:axis") !== undefined) {
        const curr = perm.getState("cc:axis");
        const next = curr === "y" ? "x" : curr === "x" ? "z" : "y";
        target.setPermutation(target.permutation.withState("cc:axis", next));
        playSound(dimension, location, SOUNDS.rotate);
        return;
      }

      if (((face === "Up" || face === "Down") || !canChangePosition(typeId)) && canRotate(typeId)) {
        const next = nextRotation(getState(perm, "minecraft:cardinal_direction"));
        target.setPermutation(permutationFrom(perm, typeId, { "minecraft:cardinal_direction": next }));
        playSound(dimension, location, SOUNDS.rotate);
        updateWithNeighbors(target);
      } else if (["North", "South", "East", "West"].includes(face) && canChangePosition(typeId)) {
        const next = toggledPosition(perm);
        if (!next) return;
        target.setPermutation(permutationFrom(perm, typeId, next));
        playSound(dimension, location, SOUNDS.move);
        updateWithNeighbors(target);
      }
    } catch (e) {
      console.error(`[copycat] transform error: ${e}`);
    }
  }, 1);
}

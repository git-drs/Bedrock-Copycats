// systems/transform.js - wrench on an untextured, transformable copycat: rotate (top/bottom face) or flip half (sides).
import { system } from "@minecraft/server";
import { onStartup } from "../core/compat.js";
import { COOLDOWN_TICKS, SOUNDS } from "../config.js";
import { canChangePosition, canRotate, isTransformable } from "../core/registry.js";
import { nextRotation, getState, permutationFrom, toggledPosition } from "../core/blockStates.js";
import { tryCooldown, blockKey } from "../core/cooldown.js";
import { playSound } from "../core/sound.js";
import { updateWithNeighbors } from "./connections.js";

export function handleTransform({ player, block, face, cancel }) {
  if (!tryCooldown(`xf|${player.id}|${blockKey(block)}`, COOLDOWN_TICKS.transform)) return;
  cancel();
  const { dimension, location } = block;
  const typeId = block.typeId;

  system.runTimeout(() => {
    try {
      const target = dimension.getBlock(location);
      if (!target || target.typeId !== typeId || !isTransformable(typeId)) return;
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

const OPPOSITE_FACE = { North: "south", South: "north", East: "west", West: "east" };

function stepEdgeFromPlacement(face, faceLocation) {
  if (face in OPPOSITE_FACE) return OPPOSITE_FACE[face];
  if (faceLocation) {
    const dx = faceLocation.x - 0.5;
    const dz = faceLocation.z - 0.5;
    if (Math.abs(dx) >= Math.abs(dz)) return dx >= 0 ? "east" : "west";
    return dz >= 0 ? "south" : "north";
  }
  return null;
}

onStartup((e) => {
  e.blockComponentRegistry.registerCustomComponent("cc:step", {
    beforeOnPlayerPlace(event) {
      try {
        const edge = stepEdgeFromPlacement(event.face, event.faceLocation);
        if (edge) event.permutationToPlace = event.permutationToPlace.withState("minecraft:cardinal_direction", edge);
        if (event.face === "Up") {
          event.permutationToPlace = event.permutationToPlace.withState("minecraft:vertical_half", "bottom");
        } else if (event.face === "Down") {
          event.permutationToPlace = event.permutationToPlace.withState("minecraft:vertical_half", "top");
        } else if (event.faceLocation) {
          event.permutationToPlace = event.permutationToPlace.withState(
            "minecraft:vertical_half",
            event.faceLocation.y >= 0.5 ? "top" : "bottom"
          );
        }
      } catch (err) {
        console.warn(`[copycat] step placement failed: ${err}`);
      }
    },
  });
});

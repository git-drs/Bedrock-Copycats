// systems/step.js - copycat step placement. A step is a quarter block lying along one edge of its cell;
// minecraft:cardinal_direction names that edge (the wrench rotates it, see transform.js).
//   placed against the side of a block -> hugs the edge touching that block
//   placed on a floor / ceiling        -> sits on the far edge, like a stair's back (where the player looks)
import { onStartup } from "../core/compat.js";

const OPPOSITE = { north: "south", south: "north", east: "west", west: "east" };

/** Horizontal direction the player is looking toward. Bedrock yaw: 0 = south, 90 = west, 180 = north, -90 = east. */
export function lookDirection(yaw) {
  const a = ((yaw % 360) + 360) % 360;
  return a >= 315 || a < 45 ? "south" : a < 135 ? "west" : a < 225 ? "north" : "east";
}

const StepComponent = {
  beforeOnPlayerPlace(event) {
    try {
      const face = String(event.face).toLowerCase();
      const edge = OPPOSITE[face] ?? lookDirection(event.player?.getRotation().y ?? 0);
      event.permutationToPlace = event.permutationToPlace.withState("minecraft:cardinal_direction", edge);
    } catch (e) {
      console.warn(`[copycat] step placement failed: ${e}`);
    }
  },
};

onStartup((e) => e.blockComponentRegistry.registerCustomComponent("cc:step", StepComponent));

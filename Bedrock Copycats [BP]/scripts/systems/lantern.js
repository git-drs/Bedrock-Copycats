// systems/lantern.js - copycat lantern placement, vanilla rules: hangs when placed under a block, stands otherwise,
// falls back to the other mode when its preferred support is missing, and is refused when it has neither.
import { onStartup } from "../core/compat.js";
import { getShapeId } from "../core/registry.js";
import { canSurvive } from "./support.js";

const LanternComponent = {
  beforeOnPlayerPlace(event) {
    try {
      const { dimension, block } = event;
      const shapeId = getShapeId(event.permutationToPlace.type.id);
      const preferHanging = String(event.face).toLowerCase() === "down";
      for (const hanging of preferHanging ? [true, false] : [false, true]) {
        const perm = event.permutationToPlace.withState("cc:hanging", hanging);
        if (canSurvive(dimension, block.location, shapeId, perm.getAllStates())) {
          event.permutationToPlace = perm;
          return;
        }
      }
      event.cancel = true;
    } catch (e) {
      console.warn(`[copycat] lantern placement failed: ${e}`);
    }
  },
};

onStartup((e) => e.blockComponentRegistry.registerCustomComponent("cc:lantern", LanternComponent));

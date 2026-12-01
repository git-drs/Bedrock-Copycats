// systems/button.js - copycat button: placement facing, support, press. Redstone power comes from the
// minecraft:redstone_producer on the powered permutations; the 30-tick (1.5 s) release is a one-shot
// minecraft:tick on those permutations, so it survives a world reload.
import { onStartup } from "../core/compat.js";
import { playSound } from "../core/sound.js";
import { checkPlacement } from "./support.js";
import { lookDirection } from "./step.js";

/** cc:facing from the clicked face; floor and ceiling buttons also follow where the player looks. */
function facingFor(face, yaw) {
  const side = String(face).toLowerCase();
  if (side !== "up" && side !== "down") return side;
  const look = lookDirection(yaw);
  return `${side}_${look === "east" || look === "west" ? "ew" : "ns"}`;
}

const ButtonComponent = {
  beforeOnPlayerPlace(event) {
    try {
      const yaw = event.player?.getRotation().y ?? 0;
      event.permutationToPlace = event.permutationToPlace.withState("cc:facing", facingFor(event.face, yaw));
    } catch (e) {
      console.warn(`[copycat] button placement failed: ${e}`);
    }
    checkPlacement(event);
  },

  onPlayerInteract({ block, dimension }) {
    try {
      if (block.permutation.getState("cc:powered")) return;
      block.setPermutation(block.permutation.withState("cc:powered", true));
      playSound(dimension, block.location, { sound: "random.click", volume: 0.3, pitch: 0.6 });
    } catch (e) {
      console.warn(`[copycat] button press failed: ${e}`);
    }
  },
};

const ButtonTickComponent = {
  onTick({ block, dimension }) {
    try {
      if (!block.permutation.getState("cc:powered")) return;
      block.setPermutation(block.permutation.withState("cc:powered", false));
      playSound(dimension, block.location, { sound: "random.click", volume: 0.3, pitch: 0.5 });
    } catch (e) {
      console.warn(`[copycat] button release failed: ${e}`);
    }
  },
};

onStartup((e) => {
  e.blockComponentRegistry.registerCustomComponent("cc:button", ButtonComponent);
  e.blockComponentRegistry.registerCustomComponent("cc:button_tick", ButtonTickComponent);
});

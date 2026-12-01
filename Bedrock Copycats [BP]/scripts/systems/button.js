// systems/button.js - placement facing + press for copycat button (30-tick release via minecraft:tick)
import { onStartup } from "../core/compat.js";
import { playSound } from "../core/sound.js";

/** Pick cc:facing from the clicked face; floor and ceiling buttons also follow where the player looks. */
function facingFor(face, yaw) {
  const side = String(face).toLowerCase();
  if (side !== "up" && side !== "down") return side;
  const turned = Math.abs(yaw) > 45 && Math.abs(yaw) < 135; // looking east or west
  return `${side}_${turned ? "ew" : "ns"}`;
}

const ButtonComponent = {
  beforeOnPlayerPlace(event) {
    try {
      const yaw = event.player?.getRotation().y ?? 0;
      event.permutationToPlace = event.permutationToPlace.withState("cc:facing", facingFor(event.face, yaw));
    } catch (e) {
      console.warn(`[copycat] button placement failed: ${e}`);
    }
  },

  onPlayerInteract({ block, dimension }) {
    try {
      if (block.permutation.getState("cc:powered")) return;
      block.setPermutation(block.permutation.withState("cc:powered", true));
      playSound(dimension, block.location, { sound: "power.on", volume: 0.8, pitch: 0.6 });
      // The 30-tick (1.5 s) release is a one-shot `minecraft:tick` on the powered permutations, so it
      // survives a world reload (a runTimeout would be lost and leave the button stuck pressed).
    } catch (e) {
      console.warn(`[copycat] button onPlayerInteract failed: ${e}`);
    }
  },

  onTick({ block, dimension }) {
    try {
      if (!block.permutation.getState("cc:powered")) return;
      block.setPermutation(block.permutation.withState("cc:powered", false));
      playSound(dimension, block.location, { sound: "power.off", volume: 0.7, pitch: 0.5 });
    } catch (e) {
      console.warn(`[copycat] button onTick failed: ${e}`);
    }
  },
};

onStartup((e) => {
  e.blockComponentRegistry.registerCustomComponent("cc:button", ButtonComponent);
});

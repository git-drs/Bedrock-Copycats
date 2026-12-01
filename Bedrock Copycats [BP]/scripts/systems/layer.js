// systems/layer.js - stacking interaction for copycat layer
import { onStartup, mainhandId, consumeHeldItem } from "../core/compat.js";
import { playSound } from "../core/sound.js";
import { SOUNDS } from "../config.js";

const LayerComponent = {
  onPlayerInteract({ block, dimension, player }) {
    try {
      if (mainhandId(player) === "cc:copycat_layer") {
        const height = block.permutation.getState("cc:height") || 1;
        if (height < 8) {
          block.setPermutation(block.permutation.withState("cc:height", height + 1));
          consumeHeldItem(player, "cc:copycat_layer");
          playSound(dimension, block.location, SOUNDS.pickupPlace);
        }
      }
    } catch (e) {
      console.warn(`[copycat] layer stacking failed: ${e}`);
    }
  }
};

onStartup((e) => {
  e.blockComponentRegistry.registerCustomComponent("cc:layer", LayerComponent);
});

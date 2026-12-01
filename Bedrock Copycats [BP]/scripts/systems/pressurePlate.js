// systems/pressurePlate.js - entity step detection and release for copycat pressure plate.
// Release is driven by the block's own `minecraft:tick` (present only while cc:powered is true, see the base
// block's permutations), so a plate that was pressed when the world closed still releases after a reload.
import { onStartup } from "../core/compat.js";
import { playSound } from "../core/sound.js";

const PressurePlateComponent = {
  onStepOn({ block, dimension }) {
    try {
      if (!block.permutation.getState("cc:powered")) {
        block.setPermutation(block.permutation.withState("cc:powered", true));
        playSound(dimension, block.location, { sound: "power.on", volume: 0.8, pitch: 0.6 });
      }
    } catch (e) {
      console.warn(`[copycat] plate onStepOn failed: ${e}`);
    }
  },

  onTick({ block, dimension }) {
    try {
      if (!block.permutation.getState("cc:powered")) return;
      const loc = block.location;
      const entities = dimension.getEntities({
        location: { x: loc.x + 0.1, y: loc.y, z: loc.z + 0.1 },
        volume: { x: 0.8, y: 0.5, z: 0.8 },
      });
      if (entities.length === 0) {
        block.setPermutation(block.permutation.withState("cc:powered", false));
        playSound(dimension, loc, { sound: "power.off", volume: 0.7, pitch: 0.5 });
      }
    } catch (e) {
      console.warn(`[copycat] plate onTick failed: ${e}`);
    }
  },
};

onStartup((e) => {
  e.blockComponentRegistry.registerCustomComponent("cc:pressure_plate", PressurePlateComponent);
});

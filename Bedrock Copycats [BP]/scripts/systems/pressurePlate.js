// systems/pressurePlate.js - copycat pressure plate (wooden-plate rules: any entity presses it).
// Redstone power comes from minecraft:redstone_producer on the powered permutation. A looping minecraft:tick
// polls for entities on the plate (pressing it when occupied and releasing it once clear), surviving reloads.
import { onStartup } from "../core/compat.js";
import { playSound } from "../core/sound.js";
import { checkPlacement } from "./support.js";

function entitiesOn(block) {
  const { x, y, z } = block.location;
  const cx = x + 0.5;
  const cz = z + 0.5;
  try {
    for (const entity of block.dimension.getEntities({ location: { x: cx, y, z: cz }, maxDistance: 1.5 })) {
      const p = entity.location;
      if (Math.abs(p.x - cx) <= 0.7 && Math.abs(p.z - cz) <= 0.7 && p.y >= y - 0.1 && p.y <= y + 0.35) {
        return true;
      }
    }
    return false;
  } catch (e) {
    console.warn(`[copycat] plate entity query failed: ${e}`);
    return false;
  }
}

function setPowered(block, powered) {
  block.setPermutation(block.permutation.withState("cc:powered", powered));
  playSound(block.dimension, block.location, { sound: "random.click", volume: 0.3, pitch: powered ? 0.8 : 0.7 });
}

const PressurePlateComponent = {
  beforeOnPlayerPlace(event) {
    checkPlacement(event);
  },

  onTick({ block }) {
    try {
      const powered = block.permutation.getState("cc:powered");
      const occupied = entitiesOn(block);
      if (!powered && occupied) setPowered(block, true);
      else if (powered && !occupied) setPowered(block, false);
    } catch (e) {
      console.warn(`[copycat] plate tick failed: ${e}`);
    }
  },
};

onStartup((e) => e.blockComponentRegistry.registerCustomComponent("cc:pressure_plate", PressurePlateComponent));

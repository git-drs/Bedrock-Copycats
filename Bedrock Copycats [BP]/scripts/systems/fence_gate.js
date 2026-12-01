// systems/fence_gate.js - interactive fence gate open/close and wall-lowering sync
import { onStartup, mainhandId } from "../core/compat.js";
import { playSound } from "../core/sound.js";
import { getShapeId } from "../core/registry.js";
import { WRENCH_ID } from "../config.js";
import { registerNeighborHandler } from "./connections.js";

export function checkInWall(block) {
  try {
    const dim = block.dimension;
    const loc = block.location;
    const cardinal = block.permutation.getState("minecraft:cardinal_direction") || "north";
    // Check perpendicular neighbors
    const isNorthSouth = cardinal === "north" || cardinal === "south";
    const sideA = dim.getBlock({ x: loc.x + (isNorthSouth ? 1 : 0), y: loc.y, z: loc.z + (isNorthSouth ? 0 : 1) });
    const sideB = dim.getBlock({ x: loc.x - (isNorthSouth ? 1 : 0), y: loc.y, z: loc.z - (isNorthSouth ? 0 : 1) });
    const isWall = (b) => b && (b.hasTag("walls") || getShapeId(b.typeId) === "cc:copycat_wall");
    return isWall(sideA) || isWall(sideB);
  } catch {
    return false;
  }
}

const FenceGateComponent = {
  onPlayerInteract({ block, dimension, player }) {
    if (mainhandId(player) === WRENCH_ID) return; // the wrench rotates instead of toggling

    const perm = block.permutation;
    const currentlyOpen = perm.getState("cc:open");
    const open = !currentlyOpen;

    let newPerm = perm.withState("cc:open", open);

    // Swing away from the player. The open model swings toward +z when facing north (rotation 0),
    // so "north"/"west" swing south/east and "south"/"east" swing north/west.
    if (open && player) {
      const p = player.location, b = block.location;
      const cardinal = perm.getState("minecraft:cardinal_direction");
      const alongZ = cardinal === "north" || cardinal === "south";
      const facing = alongZ ? (p.z < b.z + 0.5 ? "north" : "south") : (p.x < b.x + 0.5 ? "west" : "east");
      newPerm = newPerm.withState("minecraft:cardinal_direction", facing);
    }

    // Check in_wall state
    const inWall = checkInWall(block);
    newPerm = newPerm.withState("cc:in_wall", inWall);

    block.setPermutation(newPerm);

    playSound(dimension, block.location, {
      sound: open ? "open.wooden_fence_gate" : "close.wooden_fence_gate",
      volume: 0.8,
      pitch: open ? 1.0 : 0.9
    });
  }
};

onStartup((e) => {
  e.blockComponentRegistry.registerCustomComponent("cc:fence_gate", FenceGateComponent);
});

registerNeighborHandler("cc:copycat_fence_gate", (block) => {
  try {
    const want = checkInWall(block);
    if (block.permutation.getState("cc:in_wall") !== want) {
      block.setPermutation(block.permutation.withState("cc:in_wall", want));
    }
  } catch (e) {
    console.warn(`[copycat] gate update failed: ${e}`);
  }
});

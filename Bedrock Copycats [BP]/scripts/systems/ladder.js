// systems/ladder.js - simulated climbable mechanics for copycat ladder
import { world, system } from "@minecraft/server";
import { getShapeId } from "../core/registry.js";

function isInLadder(player) {
  const loc = player.location;
  const x = Math.floor(loc.x);
  const z = Math.floor(loc.z);
  const feetY = Math.floor(loc.y);
  const bodyY = Math.floor(loc.y + 1);
  for (const y of feetY === bodyY ? [feetY] : [feetY, bodyY]) {
    const block = player.dimension.getBlock({ x, y, z });
    if (block && getShapeId(block.typeId) === "cc:copycat_ladder") return true;
  }
  return false;
}

export function initLadderSystem() {
  system.runInterval(() => {
    try {
      for (const player of world.getAllPlayers()) {
        if (!isInLadder(player)) continue;

        const vel = player.getVelocity();
        const view = player.getViewDirection();
        const horizLen = Math.hypot(view.x, view.z);
        const forwardDot = horizLen > 0.01 ? (vel.x * view.x + vel.z * view.z) / horizLen : 0;

        if (player.isSneaking) {
          if (vel.y < 0) player.applyKnockback(0, 0, 0, 0.08);
        } else if (player.isJumping || forwardDot > 0.02) {
          player.applyKnockback(0, 0, 0, 0.18);
        } else if (vel.y < -0.15) {
          player.applyKnockback(0, 0, 0, -0.05);
        }
      }
    } catch {
      // ignore transient world access errors during chunk loads
    }
  }, 1);
}

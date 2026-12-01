// systems/ladder.js - copycat ladder: vanilla-style placement (side faces only, needs a wall) and climbing.
//
// Custom blocks have no "climbable" component, so climbing is emulated with effects the client simulates
// itself (smooth, no velocity spikes like knockback impulses):
//   pushing into the ladder (W toward the wall) or jumping -> Levitation II  (~2 blocks/s up, vanilla ~2.35)
//   otherwise while inside the ladder                       -> Slow Falling (slow slide down, no fall damage)
import { world, system } from "@minecraft/server";
import { onStartup } from "../core/compat.js";
import { getShapeId } from "../core/registry.js";
import { checkPlacement, LADDER_SUPPORT } from "./support.js";
import { DIRECTIONS } from "./connections.js";

const LADDER = "cc:copycat_ladder";
const CLIMB_AMPLIFIER = 1;  // Levitation II: terminal speed 0.1 block/tick
const EFFECT_TICKS = 6;     // short, refreshed while on the ladder, so it ends right after leaving it
const REFRESH_EVERY = 3;    // ticks between effect refreshes
const EFFECT_OPTS = (amplifier) => ({ amplifier, showParticles: false });

const LadderComponent = {
  beforeOnPlayerPlace(event) {
    const face = String(event.face).toLowerCase();
    if (!(face in LADDER_SUPPORT)) { event.cancel = true; return; } // ladders go on walls, not floors/ceilings
    checkPlacement(event);
  },
};

onStartup((e) => e.blockComponentRegistry.registerCustomComponent("cc:ladder", LadderComponent));

/** The copycat ladder the player is standing in, as the direction of its wall, or undefined. */
function ladderWall(player) {
  try {
    const { x, y, z } = player.location;
    const block = player.dimension.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
    if (!block || getShapeId(block.typeId) !== LADDER) return undefined;
    return LADDER_SUPPORT[block.permutation.getState("minecraft:block_face")] ?? "north";
  } catch {
    return undefined; // unloaded chunk / player leaving
  }
}

/** Vanilla climbs while the player pushes into the ladder; jumping also works. */
function wantsToClimb(player, wall) {
  if (player.isJumping) return true;
  let move;
  try { move = player.inputInfo?.getMovementVector?.(); } catch { move = undefined; }
  if (!move || Math.abs(move.y) < 0.1) return false;
  const yaw = (player.getRotation().y * Math.PI) / 180; // 0 = south (+z), 90 = west (-x)
  const fx = -Math.sin(yaw) * move.y, fz = Math.cos(yaw) * move.y;
  const w = DIRECTIONS[wall];
  return fx * w.x + fz * w.z > 0.35;
}

const mode = new Map(); // player.id -> "climb" | "slide"

function setMode(player, next, tick) {
  const prev = mode.get(player.id);
  try {
    if (prev === "climb" && next !== "climb") player.removeEffect("levitation");
    if (next === "climb") {
      if (prev !== "climb" || tick % REFRESH_EVERY === 0) player.addEffect("levitation", EFFECT_TICKS, EFFECT_OPTS(CLIMB_AMPLIFIER));
    } else if (next === "slide") {
      if (prev !== "slide" || tick % REFRESH_EVERY === 0) player.addEffect("slow_falling", EFFECT_TICKS, EFFECT_OPTS(0));
    }
  } catch { /* player despawning */ }
  if (next) mode.set(player.id, next); else mode.delete(player.id);
}

export function initLadderSystem() {
  system.runInterval(() => {
    const tick = system.currentTick;
    for (const player of world.getAllPlayers()) {
      const wall = ladderWall(player);
      let flying = false;
      try { flying = player.isFlying || player.isGliding; } catch { /* older API */ }
      if (!wall || flying) {
        if (mode.has(player.id)) setMode(player, undefined, tick);
        continue;
      }
      setMode(player, !player.isSneaking && wantsToClimb(player, wall) ? "climb" : "slide", tick);
    }
  }, 1);

  world.afterEvents.playerLeave?.subscribe(({ playerId }) => mode.delete(playerId));
}

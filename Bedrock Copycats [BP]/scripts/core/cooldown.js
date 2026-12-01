// core/cooldown.js - tick-based cooldowns. Stores an expiry tick per key instead of scheduling a timeout per use.
import { system } from "@minecraft/server";

const expiry = new Map();

/** Returns true (and arms the cooldown) if `key` is free, false if still cooling down. */
export function tryCooldown(key, ticks) {
  const now = system.currentTick;
  const until = expiry.get(key);
  if (until !== undefined && until > now) return false;
  expiry.set(key, now + ticks);
  if (expiry.size > 256) for (const [k, t] of expiry) if (t <= now) expiry.delete(k); // occasional sweep
  return true;
}

export const blockKey = (block) => `${block.dimension.id}|${block.location.x}|${block.location.y}|${block.location.z}`;

// animations.js - spawns and cleans up printer visual entities, particles, and sounds.
import { system } from "@minecraft/server";

const FLOW_TAG = "cc_printer_flow";
const HEAD_TAG = "cc_printer_head";

function getTagForPos(prefix, loc) {
  return `${prefix}:${loc.x},${loc.y},${loc.z}`;
}

export function ensurePrintHead(dimension, loc, progressRatio) {
  const tag = getTagForPos(HEAD_TAG, loc);
  const existing = dimension.getEntities({ type: "cc:printer_head", tags: [tag] });
  if (existing.length === 0) {
    try {
      const ent = dimension.spawnEntity("cc:printer_head", {
        x: loc.x + 0.5,
        y: loc.y + 0.05,
        z: loc.z + 0.5,
      });
      ent.addTag(tag);
    } catch {}
  }

  // Molten spark & flame particles at the nozzle
  try {
    const angle = progressRatio * Math.PI * 4;
    const px = loc.x + 0.5 + Math.cos(angle) * 0.22;
    const pz = loc.z + 0.5 + Math.sin(angle) * 0.22;
    const py = loc.y + 0.25 + progressRatio * 0.45;
    dimension.spawnParticle("minecraft:lava_particle", { x: px, y: py, z: pz });
    dimension.spawnParticle("minecraft:basic_flame_particle", { x: px, y: py + 0.05, z: pz });
  } catch {}
}

export function clearPrintHead(dimension, loc) {
  const tag = getTagForPos(HEAD_TAG, loc);
  try {
    for (const ent of dimension.getEntities({ type: "cc:printer_head", tags: [tag] })) {
      ent.remove();
    }
  } catch {}
}

export function ensureFlowStream(dimension, fromLoc, toLoc) {
  const tag = getTagForPos(FLOW_TAG, fromLoc);
  const existing = dimension.getEntities({ type: "cc:printer_flow", tags: [tag] });
  if (existing.length === 0) {
    try {
      const midX = (fromLoc.x + toLoc.x) / 2 + 0.5;
      const midY = (fromLoc.y + toLoc.y) / 2 + 0.1;
      const midZ = (fromLoc.z + toLoc.z) / 2 + 0.5;
      const ent = dimension.spawnEntity("cc:printer_flow", { x: midX, y: midY, z: midZ });
      ent.addTag(tag);
      const dx = toLoc.x - fromLoc.x;
      const dz = toLoc.z - fromLoc.z;
      const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
      ent.setRotation({ x: 0, y: yaw });
    } catch {}
  }

  try {
    dimension.spawnParticle("minecraft:lava_drip_particle", {
      x: (fromLoc.x + toLoc.x) / 2 + 0.5,
      y: (fromLoc.y + toLoc.y) / 2 + 0.55,
      z: (fromLoc.z + toLoc.z) / 2 + 0.5,
    });
  } catch {}
}

export function clearFlowStream(dimension, loc) {
  const tag = getTagForPos(FLOW_TAG, loc);
  try {
    for (const ent of dimension.getEntities({ type: "cc:printer_flow", tags: [tag] })) {
      ent.remove();
    }
  } catch {}
}

export function playChestOutputAnimation(dimension, printerLoc, chestLoc) {
  try {
    const orb = dimension.spawnEntity("cc:printer_orb", {
      x: printerLoc.x + 0.5,
      y: printerLoc.y + 0.55,
      z: printerLoc.z + 0.5,
    });
    const steps = 8;
    let step = 0;
    const handle = system.runInterval(() => {
      step++;
      if (!orb.isValid()) {
        system.clearRun(handle);
        return;
      }
      const t = step / steps;
      const arcY = Math.sin(t * Math.PI) * 0.45;
      try {
        orb.teleport({
          x: printerLoc.x + 0.5 + (chestLoc.x - printerLoc.x) * t,
          y: printerLoc.y + 0.55 + (chestLoc.y - printerLoc.y) * t + arcY,
          z: printerLoc.z + 0.5 + (chestLoc.z - printerLoc.z) * t,
        });
      } catch {}
      if (step >= steps) {
        try {
          dimension.spawnParticle("minecraft:happy_villager", {
            x: chestLoc.x + 0.5,
            y: chestLoc.y + 0.9,
            z: chestLoc.z + 0.5,
          });
          dimension.playSound("random.pop", { x: chestLoc.x + 0.5, y: chestLoc.y + 0.5, z: chestLoc.z + 0.5 }, { volume: 0.7, pitch: 1.2 });
          orb.remove();
        } catch {}
        system.clearRun(handle);
      }
    }, 1);
  } catch {}
}

export function playSmelterParticles(dimension, loc) {
  try {
    dimension.spawnParticle("minecraft:lava_particle", {
      x: loc.x + 0.5,
      y: loc.y + 1.05,
      z: loc.z + 0.5,
    });
    dimension.spawnParticle("minecraft:smoke_particle", {
      x: loc.x + 0.5,
      y: loc.y + 1.15,
      z: loc.z + 0.5,
    });
  } catch {}
}

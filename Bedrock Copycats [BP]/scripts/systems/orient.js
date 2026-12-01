// systems/orient.js - sub-block orientation for the copycat beam and panel (rules live in core/orient.js).
//
//   PLACING   the beam / panel item picks its own orientation from where you click and from the blocks around it.
//   WRENCH    two modes, switched by right-clicking the wrench in the air:
//               Rotate   click a face -> turn the block 90 degrees about that face's axis
//               Position click a side -> slide it one step (low / middle / high) along that side's axis
//             The action bar shows the mode and what the block turned into.
import { world, system } from "@minecraft/server";
import { WRENCH_ID, SOUNDS, COOLDOWN_TICKS, FIX_NEGATIVE_FACE_LOCATION, FLIP_PANEL_X, DEBUG_PLACEMENT } from "../config.js";
import { onBlockInteract, onStartup } from "../core/compat.js";
import { getOrient, getShapeId } from "../core/registry.js";
import { permutationFrom } from "../core/blockStates.js";
import { tryCooldown } from "../core/cooldown.js";
import { playSound } from "../core/sound.js";
import {
  SIDE_NAMES, localFromFaceLocation, beamFromStates, panelFromStates, beamStates, panelStates, placeBeam, placePanel,
  wrenchBeam, wrenchPanel, describeBeam, describePanel,
} from "../core/orient.js";
import { DIRECTIONS, neighborAt, updateWithNeighbors } from "./connections.js";

// ---------------------------------------------------------------------------------------------- wrench mode

export const WRENCH_MODES = ["rotate", "position"];
const MODE_PROP = "cc:wrench_mode";
const MODE_TEXT = { rotate: "Rotate (click a face to turn it)", position: "Position (click a side to slide it)" };

export function getWrenchMode(player) {
  try {
    const m = player.getDynamicProperty(MODE_PROP);
    return WRENCH_MODES.includes(m) ? m : "rotate";
  } catch { return "rotate"; }
}

function cycleWrenchMode(player) {
  const next = WRENCH_MODES[(WRENCH_MODES.indexOf(getWrenchMode(player)) + 1) % WRENCH_MODES.length];
  try { player.setDynamicProperty(MODE_PROP, next); } catch { /* property storage unavailable: mode stays on rotate */ }
  playSound(player.dimension, player.location, SOUNDS.move);
  bar(player, `§eWrench mode: §f${MODE_TEXT[next]}`);
  return next;
}

const bar = (player, text) => { try { player.onScreenDisplay.setActionBar(text); } catch { /* not a player / no HUD */ } };

// ---------------------------------------------------------------------------------------------- click capture

/** player id -> the last block click made while holding a beam / panel: { tick, face, local, loc } */
const clicks = new Map();
/** player id -> tick of the last wrench-on-block click (so using it on a block does not flip the mode too) */
const wrenchOnBlock = new Map();

/** Click point inside the clicked block, 0..1, in the space the states use (see localFromFaceLocation for the game quirks undone). */
const localPoint = (faceLocation, loc) => localFromFaceLocation(faceLocation, loc, { fixNegative: FIX_NEGATIVE_FACE_LOCATION, mirrorX: FLIP_PANEL_X });

onBlockInteract((ctx) => {
  const id = ctx.player?.id;
  if (!id) return;
  const held = ctx.item?.typeId;
  if (held === WRENCH_ID) wrenchOnBlock.set(id, system.currentTick);
  if (!held || !getOrient(held)) return;
  clicks.set(id, { tick: system.currentTick, face: String(ctx.face).toLowerCase(), local: localPoint(ctx.faceLocation, ctx.block.location), loc: { ...ctx.block.location } });
  if (clicks.size > 64) for (const [k, c] of clicks) if (system.currentTick - c.tick > 40) clicks.delete(k);
});

/** The click that is placing a block right now (same tick), or undefined. */
function currentClick(player, face) {
  const c = clicks.get(player?.id);
  return c && c.face === face && system.currentTick - c.tick <= 2 ? c : undefined;
}

// ---------------------------------------------------------------------------------------------- reading neighbours

const statesOf = (block) => { try { return block.permutation.getAllStates(); } catch { return {}; } };

/** { kind: "beam", axis, a, b } | { kind: "panel", axis, layer } | null for any block. */
function describeBlock(block) {
  if (!block?.typeId) return null;
  const kind = getOrient(block.typeId);
  if (!kind) return null;
  const s = statesOf(block);
  return kind === "beam" ? { kind, ...beamFromStates(s) } : { kind, ...panelFromStates(s) };
}

// ---------------------------------------------------------------------------------------------- placing

const OrientComponent = {
  beforeOnPlayerPlace(event) {
    try {
      const perm = event.permutationToPlace;
      const kind = getOrient(perm.type.id);
      if (!kind) return;

      const face = String(event.face).toLowerCase();
      if (!(face in DIRECTIONS)) return;
      const placed = event.block;
      const click = currentClick(event.player, face);

      // the block that was clicked sits one step back from the cell being filled
      const back = DIRECTIONS[face];
      const clickedBlock = click?.loc && !(click.loc.x === placed.location.x && click.loc.y === placed.location.y && click.loc.z === placed.location.z)
        ? placed.dimension.getBlock(click.loc)
        : neighborAt(placed, { x: -back.x, y: -back.y, z: -back.z });
      const clicked = describeBlock(clickedBlock);

      let states;
      if (kind === "beam") {
        const beam = placeBeam({
          face,
          local: click?.local ?? { x: 0.5, y: 0.5, z: 0.5 },
          clicked,
          mirrorX: FLIP_PANEL_X,
          // a beam already sitting in line (the cell before / after, along the new beam's axis)
          lineNeighbour: (axis) => {
            for (const dir of SIDE_NAMES[axis]) {
              const d = describeBlock(neighborAt(placed, dir));
              if (d?.kind === "beam" && d.axis === axis) return d;
            }
            return null;
          },
        });
        states = beamStates(beam);
      } else {
        states = panelStates(placePanel({ face, clicked, mirrorX: FLIP_PANEL_X }));
      }

      if (DEBUG_PLACEMENT) {
        const l = click?.local;
        const aim = l ? `${l.x.toFixed(2)},${l.y.toFixed(2)},${l.z.toFixed(2)}` : "no click";
        const at = click?.loc ? `${click.loc.x},${click.loc.y},${click.loc.z}` : "?";
        const info = `§7[${kind}] face §f${face} §7at §f${at} §7aim §f${aim} §7-> §f${Object.values(states).join("/")}`;
        const player = event.player;
        system.run(() => bar(player, info)); // before-events are read-only, so show it next tick
      }

      let next = perm;
      for (const [k, v] of Object.entries(states)) next = next.withState(k, v);
      event.permutationToPlace = next;
    } catch (e) {
      console.warn(`[copycat] orientation on placement failed: ${e}`);
    }
  },
};

onStartup((e) => e.blockComponentRegistry.registerCustomComponent("cc:orient", OrientComponent));

// ---------------------------------------------------------------------------------------------- wrench

/** Wrench click on an untextured beam / panel. `face` is the face of THIS block that was clicked, lower-case. */
export function wrenchOrient(player, target, face) {
  const typeId = target.typeId;
  const kind = getOrient(typeId);
  if (!kind || !(face in DIRECTIONS)) return;
  const mode = getWrenchMode(player);
  const states = statesOf(target);

  let next, text;
  if (kind === "beam") {
    const n = wrenchBeam(beamFromStates(states), face, mode, FLIP_PANEL_X);
    next = beamStates(n);
    text = describeBeam(n, FLIP_PANEL_X);
  } else {
    const n = wrenchPanel(panelFromStates(states), face, mode, FLIP_PANEL_X);
    next = panelStates(n);
    text = describePanel(n, FLIP_PANEL_X);
  }

  target.setPermutation(permutationFrom(target.permutation, typeId, next));
  playSound(target.dimension, target.location, mode === "position" ? SOUNDS.move : SOUNDS.rotate);
  bar(player, `§a${text} §7(${mode})`);
  updateWithNeighbors(target);
}

// Right-click the wrench in the air to switch between Rotate and Position.
world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
  if (itemStack?.typeId !== WRENCH_ID || !source?.id) return;
  const player = source;
  system.runTimeout(() => {
    // using the wrench ON a block also raises itemUse on some versions - only a click in the air changes the mode
    if (system.currentTick - (wrenchOnBlock.get(player.id) ?? -99) <= 4) return;
    if (!tryCooldown(`mode|${player.id}`, COOLDOWN_TICKS.wrench)) return;
    cycleWrenchMode(player);
  }, 2);
});

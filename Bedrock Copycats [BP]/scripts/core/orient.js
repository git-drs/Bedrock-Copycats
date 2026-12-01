// core/orient.js - sub-block orientation for the copycat beam and panel. PURE maths: no @minecraft imports, so the
// rules can be unit-tested in plain Node (see datagen/test/orient.test.mjs).
//
// A beam is an 8x8x16 bar, a panel a 3px plate. Inside its cell each can sit at 3 positions per axis (low / middle / high):
//
//   beam   cc:axis (y|x|z) = the way it runs, cc:off_a / cc:off_b (neg|mid|pos) = where it sits in the two other axes
//            axis y -> a = x, b = z      axis x -> a = y, b = z      axis z -> a = x, b = y
//          3 axes x 3 x 3 = 27 placements: 1 middle, 4 edge and 4 corner positions per axis
//   panel  cc:axis (y|x|z) = the axis it is thin in (its normal), cc:layer (neg|mid|pos) = where it sits on that axis
//          3 x 3 = 9 placements: the 6 cell faces + 3 centred plates
//
// Offsets are -1 (neg = west / down / north), 0 (mid) and +1 (pos = east / up / south).

export const AXES = ["x", "y", "z"];
export const OFFSET_NAMES = { "-1": "neg", 0: "mid", 1: "pos" };
export const OFFSET_VALUES = { neg: -1, mid: 0, pos: 1 };

/** Axes a beam of the given running axis is positioned in, in (a, b) order. */
export const CROSS_AXES = { y: ["x", "z"], x: ["y", "z"], z: ["x", "y"] };

export const FACE_AXIS = { up: "y", down: "y", north: "z", south: "z", east: "x", west: "x" };
export const FACE_SIGN = { up: 1, east: 1, south: 1, down: -1, west: -1, north: -1 };
/** Direction names per axis: [negative side, positive side]. */
export const SIDE_NAMES = { x: ["west", "east"], y: ["down", "up"], z: ["north", "south"] };

/** Click-zone thresholds on a face: below LO = low side, above HI = high side, otherwise the middle. */
export const ZONE_LO = 0.3;
export const ZONE_HI = 0.7;
export const zone = (t) => (t < ZONE_LO ? -1 : t > ZONE_HI ? 1 : 0);

const vec = (x = 0, y = 0, z = 0) => ({ x, y, z });
const otherAxis = (p, q) => AXES.find((a) => a !== p && a !== q);

// ---------------------------------------------------------------------------------------------- state <-> vector

/** { axis, a, b } -> centre vector (the beam's own axis component is 0). */
export function beamToVec({ axis, a, b }) {
  const [ca, cb] = CROSS_AXES[axis];
  const v = vec();
  v[ca] = a;
  v[cb] = b;
  return v;
}
export function vecToBeam(axis, v) {
  const [ca, cb] = CROSS_AXES[axis];
  return { axis, a: v[ca] ?? 0, b: v[cb] ?? 0 };
}

/** Build a beam from per-world-axis offsets (the beam's own axis is ignored). */
export function beamFrom(axis, offsets) {
  return vecToBeam(axis, offsets);
}

export const panelToVec = ({ axis, layer }) => {
  const v = vec();
  v[axis] = layer;
  return v;
};

// ---------------------------------------------------------------------------------------------- 90 degree rotations

/** Right-handed 90 degree rotation of a vector about a world axis (dir = +1 or -1). */
export function rotateVec(v, axis, dir) {
  const { x, y, z } = v;
  const r = (() => {
    switch (axis) {
      case "x": return dir > 0 ? vec(x, -z, y) : vec(x, z, -y);
      case "y": return dir > 0 ? vec(z, y, -x) : vec(-z, y, x);
      default: return dir > 0 ? vec(-y, x, z) : vec(y, -x, z);
    }
  })();
  // avoid -0
  return vec(r.x || 0, r.y || 0, r.z || 0);
}

/** The axis a beam runs along after the same rotation. */
const rotateAxis = (runAxis, aboutAxis, dir) => {
  const unit = vec();
  unit[runAxis] = 1;
  const r = rotateVec(unit, aboutAxis, dir);
  return AXES.find((a) => r[a] !== 0);
};

export const sameBeam = (p, q) => p.axis === q.axis && p.a === q.a && p.b === q.b;
export const samePanel = (p, q) => p.axis === q.axis && p.layer === q.layer;

const wrap = (n) => (n > 1 ? -1 : n < -1 ? 1 : n);
const nextAxis = (axis) => ({ y: "x", x: "z", z: "y" })[axis];

// ---------------------------------------------------------------------------------------------- wrench: beam

/** Turn the whole beam 90 degrees about the world axis `about` (running axis AND position turn together). */
export function rotateBeam(beam, about, dir) {
  const axis = rotateAxis(beam.axis, about, dir);
  return vecToBeam(axis, rotateVec(beamToVec(beam), about, dir));
}

/** Slide the beam one step along world axis `along` (neg -> mid -> pos, wrapping). Null if the beam fills that axis. */
export function slideBeam(beam, along, dir) {
  if (along === beam.axis) return null;
  const v = beamToVec(beam);
  v[along] = wrap(v[along] + dir);
  return vecToBeam(beam.axis, v);
}

/** Make the beam run along the next axis (y -> x -> z), keeping its position where it can. */
export function cycleBeamAxis(beam) {
  const axis = nextAxis(beam.axis);
  return vecToBeam(axis, beamToVec(beam));
}

/**
 * Wrench action on a beam.
 *   mode "rotate":   click a face -> turn the beam 90 degrees about that face's axis (+ face turns one way, - face the other).
 *                    If that changes nothing (a centred beam turned about its own axis) it switches the running axis instead.
 *   mode "position": click a side -> slide the beam one step along that side's axis. An end cap has nothing to slide, so
 *                    it switches the running axis.
 */
function wrenchBeamPlain(beam, face, mode) {
  const about = FACE_AXIS[face], dir = FACE_SIGN[face];
  if (mode === "position") return slideBeam(beam, about, dir) ?? cycleBeamAxis(beam);
  const turned = rotateBeam(beam, about, dir);
  return sameBeam(turned, beam) ? cycleBeamAxis(beam) : turned;
}

// ---------------------------------------------------------------------------------------------- wrench: panel

export function rotatePanel(panel, about, dir) {
  const v = rotateVec(panelToVec(panel), about, dir);
  if (panel.layer !== 0) {
    const axis = AXES.find((a) => v[a] !== 0);
    return { axis, layer: v[axis] };
  }
  return { axis: rotateAxis(panel.axis, about, dir), layer: 0 };
}

export const slidePanel = (panel, dir) => ({ axis: panel.axis, layer: wrap(panel.layer + dir) });

/**
 *   mode "rotate":   click an edge -> turn the panel 90 degrees about that edge's axis (walks it round the cell's faces).
 *                    Clicking its broad face moves it one step through the cell instead (a turn about its own axis does nothing).
 *   mode "position": any click moves it one step through the cell (low -> middle -> high).
 */
function wrenchPanelPlain(panel, face, mode) {
  const about = FACE_AXIS[face], dir = FACE_SIGN[face];
  if (mode === "position" || about === panel.axis) return slidePanel(panel, dir);
  return rotatePanel(panel, about, dir);
}

// ---------------------------------------------------------------------------------------------- x mirror
// Shapes across the x axis are drawn mirrored in game (see FLIP_PANEL_X in config.js): a saved "neg" on x is seen on the EAST.
// The rules above think in what you SEE, so the wrench swaps x into that view, acts, and swaps back.

/** Beam state <-> what you see: the x offset changes sign (an involution, so it converts both ways). */
export function mirrorBeam(beam) {
  const v = beamToVec(beam);
  v.x = -v.x || 0;
  return vecToBeam(beam.axis, v);
}
/** Same for a panel: only panels across x are affected. */
export function mirrorPanel(panel) {
  return panel.axis === "x" ? { axis: "x", layer: -panel.layer || 0 } : panel;
}

/** Wrench on a beam; `mirrorX` = the game draws x mirrored, so act on what you see. */
export function wrenchBeam(beam, face, mode, mirrorX = false) {
  return mirrorX ? mirrorBeam(wrenchBeamPlain(mirrorBeam(beam), face, mode)) : wrenchBeamPlain(beam, face, mode);
}
/** Wrench on a panel (see wrenchBeam). */
export function wrenchPanel(panel, face, mode, mirrorX = false) {
  return mirrorX ? mirrorPanel(wrenchPanelPlain(mirrorPanel(panel), face, mode)) : wrenchPanelPlain(panel, face, mode);
}

// ---------------------------------------------------------------------------------------------- reading the click

/**
 * Where on the clicked block the player aimed, 0..1 per axis, in the SAME space the beam / panel states use.
 *
 * Two quirks of the game are undone here:
 *   - fixNegative: on an axis where the block's world coordinate is negative, the reported fraction comes back mirrored
 *     (1 - the real one). That is why placement used to be right in one part of the world and wrong in another.
 *   - mirrorX: shapes across x are drawn mirrored (a saved "neg" on x is seen on the east), so x is mirrored once more to
 *     match the states. This one does NOT depend on where you are.
 * If the game ever hands over world-space coordinates instead (outside 0..1), they are made block-relative and used as they are.
 */
export function localFromFaceLocation(faceLocation, blockLoc, { fixNegative = false, mirrorX = false } = {}) {
  if (!faceLocation) return { x: 0.5, y: 0.5, z: 0.5 };
  const { x, y, z } = faceLocation;
  const unit = [x, y, z].every((v) => v >= -1e-6 && v <= 1 + 1e-6);
  const clamp = (n) => (n < 0 ? 0 : n > 1 ? 1 : n);
  const fix = (v, b) => clamp(fixNegative && b < 0 ? 1 - v : v);
  const p = unit
    ? { x: fix(x, blockLoc.x), y: fix(y, blockLoc.y), z: fix(z, blockLoc.z) }
    : { x: clamp(x - blockLoc.x), y: clamp(y - blockLoc.y), z: clamp(z - blockLoc.z) };
  return mirrorX ? { ...p, x: 1 - p.x } : p;
}

// ---------------------------------------------------------------------------------------------- click normalisation

/** Panel thickness as a fraction of the cell (3px of 16), and where each layer sits on its axis. */
const PANEL_T = 3 / 16;
const PANEL_SPAN = { "-1": [0, PANEL_T], 0: [0.5 - PANEL_T / 2, 0.5 + PANEL_T / 2], 1: [1 - PANEL_T, 1] };
/** Beam span (half a cell) for each offset. */
const BEAM_SPAN = { "-1": [0, 0.5], 0: [0.25, 0.75], 1: [0.5, 1] };

/** Extent [lo, hi] of a clicked beam / panel along one world axis, as a fraction of its cell. */
export function extentOf(clicked, axis) {
  if (clicked?.kind === "beam") {
    if (axis === clicked.axis) return [0, 1];
    const [ca] = CROSS_AXES[clicked.axis];
    return BEAM_SPAN[axis === ca ? clicked.a : clicked.b];
  }
  if (clicked?.kind === "panel") return axis === clicked.axis ? PANEL_SPAN[clicked.layer] : [0, 1];
  return [0, 1];
}

const clamp01 = (n) => (n < 0 ? 0 : n > 1 ? 1 : n);

/**
 * The block you click is not always a full cube. The game reports the click point as a fraction of the CELL, but a beam's
 * visible face covers only half of it, so aiming at the corner of that face used to read as "middle". Re-express the click
 * as a fraction of the face that was actually hit (0 = one edge of it, 1 = the other), for the two axes lying in the face.
 */
export function normalizeLocal(local, face, clicked) {
  if (clicked?.kind !== "beam" && clicked?.kind !== "panel") return local;
  const fAxis = FACE_AXIS[face];
  const out = { ...local };
  for (const axis of AXES) {
    if (axis === fAxis) continue;
    const [lo, hi] = extentOf(clicked, axis);
    out[axis] = hi - lo >= 1 ? local[axis] : clamp01((local[axis] - lo) / (hi - lo));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- placement

/**
 * Where a new BEAM goes.
 *   face   face of the clicked block that was clicked ("up" ... "west")
 *   local  { x, y, z } click point on that block, 0..1 (only the two coordinates along the face are used)
 *   clicked  the clicked block: { kind: "beam", axis, a, b } | { kind: "panel", axis, layer } | null
 *   beamAt(dir, step)  the beam state { axis, a, b } at the placed cell + `step` along `dir`... see lineNeighbour below
 *
 * Rules, in order:
 *   1. Clicking the END of a beam continues it (same axis, same position).
 *   2. Clicking the EDGE of a panel runs the beam along that panel edge, flush with the panel's plane
 *      (a post beside a wall panel, a rim beam along a floor panel).
 *   3. Otherwise the click decides, so the beam lands where you pointed:
 *        top / bottom face  -> vertical beam at the clicked spot (corner / edge-middle / middle of the cell)
 *        side face (any of the 9 spots) -> horizontal beam pointing out of the wall, at that spot:
 *          centre = middle, edges = side-middle (up / down / left / right), corners = e.g. up + south
 *   4. A beam already in line with the result (the cell before or after it along its axis) pulls the new one into the same
 *      position, so lines of beams stay straight.
 */
export function placeBeam({ face, local: rawLocal, clicked, lineNeighbour, mirrorX = false }) {
  const fAxis = FACE_AXIS[face];
  // offset towards the clicked block along the face's own axis (x shapes can be drawn mirrored in game: see mirrorX in config.js)
  const hug = -FACE_SIGN[face] * (mirrorX && fAxis === "x" ? -1 : 1);
  // aim relative to the face you can actually SEE: a beam's face is only half a cell wide, so its corner must read as a corner
  const local = normalizeLocal(rawLocal, face, clicked);
  let beam = null;

  if (clicked?.kind === "beam" && clicked.axis === fAxis) {
    return { axis: clicked.axis, a: clicked.a, b: clicked.b };
  }

  if (clicked?.kind === "panel" && clicked.axis !== fAxis) {
    const runAxis = otherAxis(clicked.axis, fAxis);
    const v = vec();
    v[clicked.axis] = clicked.layer;
    v[fAxis] = hug;
    beam = vecToBeam(runAxis, v);
  } else if (fAxis === "y") {
    const v = vec(zone(local.x), 0, zone(local.z));
    beam = vecToBeam("y", v);
  } else {
    // A wall click gives a HORIZONTAL beam pointing out of the wall, sitting exactly where you aimed: the middle, one of the
    // four edge-middles, or one of the four corners (e.g. up + south). All nine horizontal positions are reachable this way.
    const along = fAxis === "z" ? "x" : "z"; // horizontal axis lying in the clicked wall
    const v = vec();
    v[along] = zone(local[along]);
    v.y = zone(local.y);
    beam = vecToBeam(fAxis, v);
  }

  const aligned = lineNeighbour?.(beam.axis);
  return aligned ? { axis: beam.axis, a: aligned.a, b: aligned.b } : beam;
}

/**
 * Where a new PANEL goes.
 *   1. Clicking the EDGE of a panel continues it (same plane, same layer): walls, floors and ceilings join up.
 *   2. Otherwise it lies flat against the face you clicked.
 */
export function placePanel({ face, clicked, mirrorX = false }) {
  const fAxis = FACE_AXIS[face];
  if (clicked?.kind === "panel" && clicked.axis !== fAxis) return { axis: clicked.axis, layer: clicked.layer };
  // lies against the clicked face; panels across x are drawn mirrored in game, so their layer is mirrored to land on that face
  return { axis: fAxis, layer: -FACE_SIGN[face] * (mirrorX && fAxis === "x" ? -1 : 1) };
}

// ---------------------------------------------------------------------------------------------- state strings + text

export const beamStates = (b) => ({ "cc:axis": b.axis, "cc:off_a": OFFSET_NAMES[b.a], "cc:off_b": OFFSET_NAMES[b.b] });
export const panelStates = (p) => ({ "cc:axis": p.axis, "cc:layer": OFFSET_NAMES[p.layer] });

export const beamFromStates = (s) => ({ axis: s["cc:axis"] ?? "y", a: OFFSET_VALUES[s["cc:off_a"] ?? "mid"] ?? 0, b: OFFSET_VALUES[s["cc:off_b"] ?? "mid"] ?? 0 });
export const panelFromStates = (s) => ({ axis: s["cc:axis"] ?? "y", layer: OFFSET_VALUES[s["cc:layer"] ?? "neg"] ?? -1 });

const sideWord = (axis, o) => (o === 0 ? null : SIDE_NAMES[axis][o > 0 ? 1 : 0]);

/** Human text for the action bar, e.g. "Beam: vertical · corner (north, east)". */
export function describeBeam(beam, mirrorX = false) {
  const v = beamToVec(mirrorX ? mirrorBeam(beam) : beam);
  const sides = AXES.map((a) => sideWord(a, v[a])).filter(Boolean);
  const spot = sides.length === 0 ? "middle" : sides.length === 1 ? "edge" : "corner";
  const run = beam.axis === "y" ? "vertical" : beam.axis === "x" ? "horizontal, east-west" : "horizontal, north-south";
  return `Beam: ${run} · ${spot}${sides.length ? ` (${sides.join(", ")})` : ""}`;
}

export function describePanel(panel, mirrorX = false) {
  const seen = mirrorX ? mirrorPanel(panel) : panel;
  const side = sideWord(seen.axis, seen.layer);
  const where = side ? `${side === "down" ? "bottom" : side === "up" ? "top" : side} side` : "centred";
  return `Panel: ${where}`;
}

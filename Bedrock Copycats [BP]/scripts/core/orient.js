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
export function wrenchBeam(beam, face, mode) {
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
export function wrenchPanel(panel, face, mode) {
  const about = FACE_AXIS[face], dir = FACE_SIGN[face];
  if (mode === "position" || about === panel.axis) return slidePanel(panel, dir);
  return rotatePanel(panel, about, dir);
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
 *        side face, centre  -> beam pointing out of the wall, in the middle
 *        side face, left or right edge -> vertical post on that edge, against the wall
 *        side face, top or bottom edge -> horizontal beam along that edge of the cube, against the wall
 *        side face, corner  -> vertical corner post against the wall
 *   4. A beam already in line with the result (the cell before or after it along its axis) pulls the new one into the same
 *      position, so lines of beams stay straight.
 */
export function placeBeam({ face, local, clicked, lineNeighbour }) {
  const fAxis = FACE_AXIS[face];
  const hug = -FACE_SIGN[face]; // offset towards the clicked block along the face's own axis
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
    const along = fAxis === "z" ? "x" : "z"; // horizontal axis lying in the clicked wall
    const hz = zone(local[along]);
    const vz = zone(local.y);
    const v = vec();
    if (hz === 0 && vz === 0) {
      beam = vecToBeam(fAxis, v); // pointing out of the wall, in the middle
    } else if (vz === 0 || (hz !== 0 && vz !== 0)) {
      v[along] = hz;
      v[fAxis] = hug;
      beam = vecToBeam("y", v); // vertical post on a wall edge, or a corner post
    } else {
      v.y = vz;
      v[fAxis] = hug;
      beam = vecToBeam(along, v); // horizontal beam along the top / bottom edge of the wall
    }
  }

  const aligned = lineNeighbour?.(beam.axis);
  return aligned ? { axis: beam.axis, a: aligned.a, b: aligned.b } : beam;
}

/**
 * Where a new PANEL goes.
 *   1. Clicking the EDGE of a panel continues it (same plane, same layer): walls, floors and ceilings join up.
 *   2. Otherwise it lies flat against the face you clicked.
 */
export function placePanel({ face, clicked }) {
  const fAxis = FACE_AXIS[face];
  if (clicked?.kind === "panel" && clicked.axis !== fAxis) return { axis: clicked.axis, layer: clicked.layer };
  return { axis: fAxis, layer: -FACE_SIGN[face] };
}

// ---------------------------------------------------------------------------------------------- state strings + text

export const beamStates = (b) => ({ "cc:axis": b.axis, "cc:off_a": OFFSET_NAMES[b.a], "cc:off_b": OFFSET_NAMES[b.b] });
export const panelStates = (p) => ({ "cc:axis": p.axis, "cc:layer": OFFSET_NAMES[p.layer] });

export const beamFromStates = (s) => ({ axis: s["cc:axis"] ?? "y", a: OFFSET_VALUES[s["cc:off_a"] ?? "mid"] ?? 0, b: OFFSET_VALUES[s["cc:off_b"] ?? "mid"] ?? 0 });
export const panelFromStates = (s) => ({ axis: s["cc:axis"] ?? "y", layer: OFFSET_VALUES[s["cc:layer"] ?? "neg"] ?? -1 });

const sideWord = (axis, o) => (o === 0 ? null : SIDE_NAMES[axis][o > 0 ? 1 : 0]);

/** Human text for the action bar, e.g. "Beam: vertical · corner (north, east)". */
export function describeBeam(beam) {
  const v = beamToVec(beam);
  const sides = AXES.map((a) => sideWord(a, v[a])).filter(Boolean);
  const spot = sides.length === 0 ? "middle" : sides.length === 1 ? "edge" : "corner";
  const run = beam.axis === "y" ? "vertical" : beam.axis === "x" ? "horizontal, east-west" : "horizontal, north-south";
  return `Beam: ${run} · ${spot}${sides.length ? ` (${sides.join(", ")})` : ""}`;
}

export function describePanel(panel) {
  const side = sideWord(panel.axis, panel.layer);
  const where = side ? `${side === "down" ? "bottom" : side === "up" ? "top" : side} side` : "centred";
  return `Panel: ${where}`;
}

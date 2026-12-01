// Unit tests for the beam / panel orientation rules. Run: node --test datagen/test
import test from "node:test";
import assert from "node:assert/strict";
import {
  rotateBeam, slideBeam, wrenchBeam, wrenchPanel, placeBeam, placePanel, mirrorBeam, mirrorPanel, localFromFaceLocation, beamToVec, beamStates, beamFromStates,
  panelStates, panelFromStates, sameBeam, describeBeam, describePanel, FACE_AXIS, FACE_SIGN,
} from "../../Bedrock Copycats [BP]/scripts/core/orient.js";

const BEAM_AXES = ["x", "y", "z"], OFFS = [-1, 0, 1];
const allBeams = () => BEAM_AXES.flatMap((axis) => OFFS.flatMap((a) => OFFS.map((b) => ({ axis, a, b }))));
const allPanels = () => BEAM_AXES.flatMap((axis) => OFFS.map((layer) => ({ axis, layer })));
const FACES = ["up", "down", "north", "south", "east", "west"];
const opposite = { up: "down", down: "up", north: "south", south: "north", east: "west", west: "east" };

test("27 beam and 9 panel placements, state names round-trip", () => {
  assert.equal(allBeams().length, 27);
  for (const b of allBeams()) assert.deepEqual(beamFromStates(beamStates(b)), b);
  for (const p of allPanels()) assert.deepEqual(panelFromStates(panelStates(p)), p);
});

test("rotating about a face and then the opposite face undoes it", () => {
  for (const b of allBeams()) for (const f of FACES) {
    const there = rotateBeam(b, FACE_AXIS[f], FACE_SIGN[f]);
    if (sameBeam(there, b)) continue; // a centred beam turned about its own axis: the wrench switches axis instead
    const back = rotateBeam(there, FACE_AXIS[opposite[f]], FACE_SIGN[opposite[f]]);
    assert.deepEqual(back, b, `${JSON.stringify(b)} via ${f}`);
  }
});

test("four turns about one axis return the beam to where it began", () => {
  for (const b of allBeams()) for (const about of BEAM_AXES) {
    let t = b;
    for (let i = 0; i < 4; i++) t = rotateBeam(t, about, 1);
    assert.deepEqual(t, b);
  }
});

test("a rotated beam keeps exactly one zero on its own running axis", () => {
  for (const b of allBeams()) for (const f of FACES) {
    const t = wrenchBeam(b, f, "rotate");
    assert.equal(beamToVec(t)[t.axis], 0);
  }
});

test("rotate mode never leaves the wrench doing nothing", () => {
  for (const b of allBeams()) for (const f of FACES) assert.ok(!sameBeam(wrenchBeam(b, f, "rotate"), b), `${JSON.stringify(b)} ${f}`);
  for (const p of allPanels()) for (const f of FACES) {
    const n = wrenchPanel(p, f, "rotate");
    assert.ok(n.axis !== p.axis || n.layer !== p.layer, `${JSON.stringify(p)} ${f}`);
  }
});

test("position mode reaches every spot on an axis and wraps", () => {
  let b = { axis: "y", a: -1, b: 0 };
  const seen = new Set();
  for (let i = 0; i < 3; i++) { seen.add(b.a); b = slideBeam(b, "x", 1); }
  assert.deepEqual([...seen].sort((p, q) => p - q), [-1, 0, 1]);
  assert.deepEqual(b, { axis: "y", a: -1, b: 0 }); // wrapped back
  assert.equal(slideBeam({ axis: "y", a: 0, b: 0 }, "y", 1), null);
});

test("every beam can be turned into every other beam with wrench clicks", () => {
  const key = (b) => `${b.axis}${b.a}${b.b}`;
  const start = { axis: "y", a: 0, b: 0 };
  const seen = new Set([key(start)]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift();
    for (const mode of ["rotate", "position"]) for (const f of FACES) {
      const n = wrenchBeam(cur, f, mode);
      if (!seen.has(key(n))) { seen.add(key(n)); queue.push(n); }
    }
  }
  assert.equal(seen.size, 27);
});

test("every panel can be reached from every other", () => {
  const key = (p) => `${p.axis}${p.layer}`;
  const seen = new Set([key({ axis: "y", layer: -1 })]);
  const queue = [{ axis: "y", layer: -1 }];
  while (queue.length) {
    const cur = queue.shift();
    for (const f of FACES) { const n = wrenchPanel(cur, f, "rotate"); if (!seen.has(key(n))) { seen.add(key(n)); queue.push(n); } }
  }
  assert.equal(seen.size, 9);
});

test("panel hugs the face it was placed against, on all six sides", () => {
  assert.deepEqual(placePanel({ face: "up", clicked: null }), { axis: "y", layer: -1 }); // lies on the floor
  assert.deepEqual(placePanel({ face: "down", clicked: null }), { axis: "y", layer: 1 }); // against the ceiling
  assert.deepEqual(placePanel({ face: "north", clicked: null }), { axis: "z", layer: 1 }); // touches the block to its south
  assert.deepEqual(placePanel({ face: "south", clicked: null }), { axis: "z", layer: -1 });
  assert.deepEqual(placePanel({ face: "east", clicked: null }), { axis: "x", layer: -1 });
  assert.deepEqual(placePanel({ face: "west", clicked: null }), { axis: "x", layer: 1 });
});

test("panel placed on the edge of a panel continues it", () => {
  const wall = { kind: "panel", axis: "z", layer: 1 };
  assert.deepEqual(placePanel({ face: "east", clicked: wall }), { axis: "z", layer: 1 });
  assert.deepEqual(placePanel({ face: "up", clicked: wall }), { axis: "z", layer: 1 });
  assert.deepEqual(placePanel({ face: "north", clicked: wall }), { axis: "z", layer: 1 }); // in front of its broad face: hugs it
  assert.deepEqual(placePanel({ face: "south", clicked: wall }), { axis: "z", layer: -1 });
});

const click = (x, y, z) => ({ x, y, z });
const noLine = () => null;

test("beam on a top face: corner, edge, middle by where you click", () => {
  const p = (x, z) => placeBeam({ face: "up", local: click(x, 1, z), clicked: null, lineNeighbour: noLine });
  assert.deepEqual(p(0.5, 0.5), { axis: "y", a: 0, b: 0 });
  assert.deepEqual(p(0.1, 0.1), { axis: "y", a: -1, b: -1 });
  assert.deepEqual(p(0.9, 0.1), { axis: "y", a: 1, b: -1 });
  assert.deepEqual(p(0.5, 0.9), { axis: "y", a: 0, b: 1 });
});

test("beam on a bottom face hangs down the same way", () => {
  assert.deepEqual(placeBeam({ face: "down", local: click(0.9, 0, 0.9), clicked: null, lineNeighbour: noLine }), { axis: "y", a: 1, b: 1 });
});

test("beam on a wall: always horizontal, pointing out, at the spot you aim (middle / side-middle / corner)", () => {
  // wall faces north (z-): the beam runs along z; offsets are a = x (west/east), b = y (down/up)
  const w = (x, y) => placeBeam({ face: "north", local: click(x, y, 0), clicked: null, lineNeighbour: noLine });
  assert.deepEqual(w(0.5, 0.5), { axis: "z", a: 0, b: 0 }); // middle
  assert.deepEqual(w(0.1, 0.5), { axis: "z", a: -1, b: 0 }); // side-middle: west
  assert.deepEqual(w(0.9, 0.5), { axis: "z", a: 1, b: 0 }); // side-middle: east
  assert.deepEqual(w(0.5, 0.9), { axis: "z", a: 0, b: 1 }); // side-middle: up
  assert.deepEqual(w(0.5, 0.1), { axis: "z", a: 0, b: -1 }); // side-middle: down
  assert.deepEqual(w(0.9, 0.9), { axis: "z", a: 1, b: 1 }); // corner: up + east
  assert.deepEqual(w(0.1, 0.9), { axis: "z", a: -1, b: 1 }); // corner: up + west
  assert.deepEqual(w(0.9, 0.1), { axis: "z", a: 1, b: -1 }); // corner: down + east
  assert.deepEqual(w(0.1, 0.1), { axis: "z", a: -1, b: -1 }); // corner: down + west
  // east-facing wall: the beam runs along x; a = y (down/up), b = z (north/south)
  const e = (z, y) => placeBeam({ face: "east", local: click(1, y, z), clicked: null, lineNeighbour: noLine });
  assert.deepEqual(e(0.9, 0.9), { axis: "x", a: 1, b: 1 }); // up + south ("us")
  assert.deepEqual(e(0.9, 0.1), { axis: "x", a: -1, b: 1 }); // down + south ("ds")
  assert.deepEqual(e(0.1, 0.9), { axis: "x", a: 1, b: -1 }); // up + north
  assert.deepEqual(e(0.1, 0.1), { axis: "x", a: -1, b: -1 }); // down + north
  assert.deepEqual(e(0.5, 0.5), { axis: "x", a: 0, b: 0 });
});

test("every one of the 27 placements can be reached by a click", () => {
  const seen = new Set();
  const spots = [0.1, 0.5, 0.9];
  for (const face of Object.keys(FACE_AXIS)) {
    for (const u of spots) for (const v of spots) {
      const local = FACE_AXIS[face] === "y" ? click(u, 1, v) : click(u, v, u); // side faces: u = along the wall, v = up
      const b = placeBeam({ face, local, clicked: null, lineNeighbour: noLine });
      seen.add(`${b.axis}${b.a}${b.b}`);
    }
  }
  assert.equal(seen.size, 27);
});

test("aiming at the corner of a beam's (half-cell) face reads as a corner, not the middle", () => {
  // post in the north-west corner of its cell: its east face spans z 0..0.5 (cell fraction), y 0..1
  const post = { kind: "beam", axis: "y", a: -1, b: -1 };
  const e = (z, y) => placeBeam({ face: "east", local: click(1, y, z), clicked: post, lineNeighbour: noLine });
  assert.deepEqual(e(0.02, 0.95), { axis: "x", a: 1, b: -1 }); // north edge of the face, high: up + north corner
  assert.deepEqual(e(0.48, 0.95), { axis: "x", a: 1, b: 1 }); // south edge of the face, high: up + south corner
  assert.deepEqual(e(0.25, 0.5), { axis: "x", a: 0, b: 0 }); // dead centre of the face: pokes out, middle
  // horizontal rail along x, upper-south position: its south face spans x 0..1 and y 0.5..1 (upper half of the cell)
  const rail = { kind: "beam", axis: "x", a: 1, b: 1 };
  const s = (x, y) => placeBeam({ face: "south", local: click(x, y, 1), clicked: rail, lineNeighbour: noLine });
  assert.deepEqual(s(0.05, 0.98), { axis: "z", a: -1, b: 1 }); // top-west corner of the rail's face -> up + west corner
  assert.deepEqual(s(0.95, 0.98), { axis: "z", a: 1, b: 1 });
  assert.deepEqual(s(0.5, 0.52), { axis: "z", a: 0, b: -1 }); // bottom edge of the rail's face -> down, side-middle
  assert.deepEqual(s(0.5, 0.75), { axis: "z", a: 0, b: 0 }); // middle of the rail's face -> pokes out
});

test("clicking the end of a beam continues it exactly", () => {
  const post = { kind: "beam", axis: "y", a: 1, b: -1 };
  assert.deepEqual(placeBeam({ face: "up", local: click(0.5, 1, 0.5), clicked: post, lineNeighbour: noLine }), { axis: "y", a: 1, b: -1 });
  const rail = { kind: "beam", axis: "x", a: -1, b: 1 };
  assert.deepEqual(placeBeam({ face: "east", local: click(1, 0.5, 0.5), clicked: rail, lineNeighbour: noLine }), { axis: "x", a: -1, b: 1 });
});

test("beam beside a panel runs along its edge, flush with the panel plane", () => {
  // wall panel (normal z) on the south side of its cell; click its east edge -> post, flush with the panel (z pos), hugging it (x neg)
  const wall = { kind: "panel", axis: "z", layer: 1 };
  assert.deepEqual(placeBeam({ face: "east", local: click(1, 0.5, 0.5), clicked: wall, lineNeighbour: noLine }), { axis: "y", a: -1, b: 1 });
  // click its top edge -> rim beam along x, upper side hugging, flush z
  assert.deepEqual(placeBeam({ face: "up", local: click(0.5, 1, 0.5), clicked: wall, lineNeighbour: noLine }), { axis: "x", a: -1, b: 1 });
  // floor panel (normal y), low layer, click its north edge -> beam along x at the floor, hugging the panel (z pos)
  const floor = { kind: "panel", axis: "y", layer: -1 };
  assert.deepEqual(placeBeam({ face: "north", local: click(0.5, 0.1, 0), clicked: floor, lineNeighbour: noLine }), { axis: "x", a: -1, b: 1 });
});

test("a beam in line pulls the new beam into the same position", () => {
  const line = (axis) => (axis === "y" ? { axis: "y", a: 1, b: 1 } : null);
  assert.deepEqual(placeBeam({ face: "up", local: click(0.5, 1, 0.5), clicked: null, lineNeighbour: line }), { axis: "y", a: 1, b: 1 });
});

test("descriptions", () => {
  assert.equal(describeBeam({ axis: "y", a: 0, b: 0 }), "Beam: vertical · middle");
  assert.equal(describeBeam({ axis: "x", a: 1, b: -1 }), "Beam: horizontal, east-west · corner (up, north)");
  assert.equal(describeBeam({ axis: "y", a: -1, b: 0 }), "Beam: vertical · edge (west)");
  assert.equal(describePanel({ axis: "y", layer: -1 }), "Panel: bottom side");
  assert.equal(describePanel({ axis: "z", layer: 0 }), "Panel: centred");
});

test("mirrorX puts x panels against the aimed face; other axes and panel continuation are untouched", () => {
  assert.deepEqual(placePanel({ face: "east", clicked: null }), { axis: "x", layer: -1 });
  assert.deepEqual(placePanel({ face: "east", clicked: null, mirrorX: true }), { axis: "x", layer: 1 });
  assert.deepEqual(placePanel({ face: "west", clicked: null, mirrorX: true }), { axis: "x", layer: -1 });
  assert.deepEqual(placePanel({ face: "north", clicked: null, mirrorX: true }), { axis: "z", layer: 1 });
  assert.deepEqual(placePanel({ face: "up", clicked: null, mirrorX: true }), { axis: "y", layer: -1 });
  // clicking the edge of an x panel from above continues it exactly, mirror or not
  const wall = { kind: "panel", axis: "x", layer: 1 };
  assert.deepEqual(placePanel({ face: "up", clicked: wall, mirrorX: true }), { axis: "x", layer: 1 });
});

test("wrench respects the x mirror: it moves what you SEE", () => {
  // state a = -1 on x is drawn on the east when x is mirrored
  const post = { axis: "y", a: -1, b: 0 };
  assert.equal(describeBeam(post, true), "Beam: vertical · edge (east)");
  assert.equal(describeBeam(post), "Beam: vertical · edge (west)");
  // position mode, click the east face: slide one step east. Seen: east edge -> wraps to west edge (= state +1)
  assert.deepEqual(wrenchBeam(post, "east", "position", true), { axis: "y", a: 1, b: 0 });
  // seen middle -> east edge (= state -1)
  assert.deepEqual(wrenchBeam({ axis: "y", a: 0, b: 0 }, "east", "position", true), { axis: "y", a: -1, b: 0 });
  // not mirrored: unchanged behaviour
  assert.deepEqual(wrenchBeam({ axis: "y", a: 0, b: 0 }, "east", "position"), { axis: "y", a: 1, b: 0 });
  // z / y offsets are never touched by the mirror
  assert.deepEqual(wrenchBeam({ axis: "y", a: 0, b: 0 }, "south", "position", true), { axis: "y", a: 0, b: 1 });
  assert.deepEqual(wrenchBeam({ axis: "x", a: 0, b: 0 }, "up", "position", true), { axis: "x", a: 1, b: 0 });
  // stepping through all three positions visits middle, edge, corner-side in turn
  let b = { axis: "y", a: 0, b: -1 };
  const seen = [];
  for (let i = 0; i < 3; i++) { b = wrenchBeam(b, "east", "position", true); seen.push(describeBeam(b, true)); }
  assert.deepEqual(seen, ["Beam: vertical · corner (east, north)", "Beam: vertical · corner (west, north)", "Beam: vertical · edge (north)"]);
  // turning is consistent: four quarter-turns about any face come back to where they started
  for (const face of ["up", "east", "south"]) {
    let r = { axis: "x", a: 1, b: -1 };
    for (let i = 0; i < 4; i++) r = wrenchBeam(r, face, "rotate", true);
    assert.deepEqual(r, { axis: "x", a: 1, b: -1 });
  }
  // panels: layer is mirrored only on x
  assert.equal(describePanel({ axis: "x", layer: -1 }, true), "Panel: east side");
  assert.deepEqual(wrenchPanel({ axis: "x", layer: -1 }, "east", "position", true), { axis: "x", layer: 1 });
  assert.deepEqual(wrenchPanel({ axis: "z", layer: -1 }, "south", "position", true), { axis: "z", layer: 0 });
  assert.deepEqual(mirrorBeam(mirrorBeam({ axis: "z", a: 1, b: -1 })), { axis: "z", a: 1, b: -1 });
  assert.deepEqual(mirrorPanel({ axis: "y", layer: 1 }), { axis: "y", layer: 1 });
});

test("click position is the same wherever you are in the world", () => {
  const opt = { fixNegative: true };
  const at = (x, y, z) => ({ x, y, z });
  // the same spot (0.2 across, 0.7 up, 0.9 along) aimed at in four quadrants: the game reports negative axes mirrored
  assert.deepEqual(localFromFaceLocation(at(0.2, 0.7, 0.9), at(5, 10, 5), opt), at(0.2, 0.7, 0.9));
  const near = (a, b) => ["x", "y", "z"].every((k) => Math.abs(a[k] - b[k]) < 1e-9);
  assert.ok(near(localFromFaceLocation(at(0.8, 0.7, 0.9), at(-5, 10, 5), opt), at(0.2, 0.7, 0.9))); // -x
  assert.ok(near(localFromFaceLocation(at(0.2, 0.7, 0.1), at(5, 10, -5), opt), at(0.2, 0.7, 0.9))); // -z
  assert.ok(near(localFromFaceLocation(at(0.8, 0.3, 0.1), at(-5, -60, -5), opt), at(0.2, 0.7, 0.9))); // -x -y -z
  // off: the raw value is used
  assert.deepEqual(localFromFaceLocation(at(0.8, 0.7, 0.9), at(-5, 10, 5), {}), at(0.8, 0.7, 0.9));
  // x drawn mirrored: x is mirrored once more, in every quadrant
  const m = { fixNegative: true, mirrorX: true };
  assert.ok(near(localFromFaceLocation(at(0.2, 0.7, 0.9), at(5, 10, 5), m), at(0.8, 0.7, 0.9)));
  assert.ok(near(localFromFaceLocation(at(0.8, 0.7, 0.9), at(-5, 10, 5), m), at(0.8, 0.7, 0.9)));
  // world-space coordinates are made block-relative
  assert.ok(near(localFromFaceLocation(at(-4.8, 70.7, 5.9), at(-5, 70, 5), opt), at(0.2, 0.7, 0.9)));
  assert.deepEqual(localFromFaceLocation(undefined, at(0, 0, 0), opt), at(0.5, 0.5, 0.5));
});

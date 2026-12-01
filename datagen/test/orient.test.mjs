// Unit tests for the beam / panel orientation rules. Run: node --test datagen/test
import test from "node:test";
import assert from "node:assert/strict";
import {
  rotateBeam, slideBeam, wrenchBeam, wrenchPanel, placeBeam, placePanel, beamToVec, beamStates, beamFromStates,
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

test("beam on a wall: middle pokes out, left/right edge = post, top/bottom edge = horizontal on the cube edge, corner = corner post", () => {
  // wall faces north: the new cell is north of the wall block, which touches its south side (z pos)
  const w = (x, y) => placeBeam({ face: "north", local: click(x, y, 0), clicked: null, lineNeighbour: noLine });
  assert.deepEqual(w(0.5, 0.5), { axis: "z", a: 0, b: 0 });
  assert.deepEqual(w(0.1, 0.5), { axis: "y", a: -1, b: 1 }); // post, west edge, hugging the wall
  assert.deepEqual(w(0.5, 0.9), { axis: "x", a: 1, b: 1 }); // horizontal, upper edge, hugging the wall
  assert.deepEqual(w(0.5, 0.1), { axis: "x", a: -1, b: 1 });
  assert.deepEqual(w(0.9, 0.9), { axis: "y", a: 1, b: 1 }); // corner post
  // east-facing wall: along-wall axis is z
  const e = (z, y) => placeBeam({ face: "east", local: click(1, y, z), clicked: null, lineNeighbour: noLine });
  assert.deepEqual(e(0.5, 0.9), { axis: "z", a: -1, b: 1 }); // horizontal along z; a = x (hug west, neg), b = y upper
  assert.deepEqual(e(0.9, 0.5), { axis: "y", a: -1, b: 1 });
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

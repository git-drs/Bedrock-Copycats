# Bedrock Copycats

Behavior pack `Bedrock Copycats [BP]` + resource pack `Bedrock Copycats [RP]`.

- Base blocks live in `blocks/copycat/base/`. Textured variants are **generated** by `datagen/` (see `datagen/README.md`).
- Use any vanilla full-cube block item on a copycat to texture it. Wrench: click = rotate/flip (untextured) or reset (textured), sneak-click = pick up.

### Beams and panels (sub-block placement)

The **beam** (8x8) runs along X, Y or Z and sits in the middle, on an edge or in a corner of its cell (27 placements). The **panel** (3px plate) lies on any of the 6 cell faces or centred in the cell (9 placements). Collision and selection boxes match the shape in every placement.

Placing a beam, where you click decides:

| you click | you get |
|---|---|
| top / bottom face (centre, edge, corner) | upright beam in the middle / on that edge / in that corner |
| wall face, centre | beam pointing out of the wall, in the middle |
| wall face, left/right edge or a corner | upright post on that edge / corner, against the wall |
| wall face, top/bottom edge | horizontal beam along that edge of the cube, against the wall |
| the end of a beam | the same beam continued (same axis and position) |
| the edge of a panel | a beam running along that panel edge, flush with the panel (wall post, floor rim) |

A beam already in line with the new one (the cell before or after it) pulls it into the same position so lines stay straight. A panel lies flat on the face you clicked; clicking the edge of a panel continues that panel's plane.

Wrench (untextured copycats). **Right-click the wrench in the air to switch mode** (shown on the action bar):

- **Rotate** - click a face to turn the block 90° about that face's axis (the + faces east/up/south turn it one way, the - faces the other). A centred beam turned about its own axis switches axis instead.
- **Position** - click a side to slide it one step (low → middle → high) along that side's axis. Panels step through the cell on any click.

Block states: beam `cc:axis` (y/x/z), `cc:off_a`, `cc:off_b` (neg/mid/pos); panel `cc:axis`, `cc:layer`. Regenerate the shapes with `node scratch/make_beam_panel.mjs`, then `npm run datagen`. Rules are unit-tested: `npm test`.

```
npm run datagen          # generate variants and auto-deploy to games/com.mojang
npm run deploy           # sync BP & RP to development folders without running full datagen
```

Scripts layout (`[BP]/scripts`): `main.js` (entry) · `config.js` (tunables) · `core/` (registry lookups, states, sound, cooldown, API compat) ·
`systems/` (texturing, wrench, transform, connections, trapdoor, version check) · `generated/registry.js` (generated) · `api.js` (public API).

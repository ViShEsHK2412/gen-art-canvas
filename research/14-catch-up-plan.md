# 14 — Catch-up plan: bringing plan Phases 1–5 back on track

*Written 2026-12-09, after an audit of the built app against [11 — Development Roadmap](11-development-roadmap.md) and the p5 additions in [13](13-creative-coding-parity.md).*

## Why

The build order was changed to put p5-style coding first. Our phases 0–5 cover the roadmap's p5 additions (sketch host, real p5, persistent canvas), most of plan Phase 1, a minimal plan Phase 6, part of plan Phase 8 and the code side of plan Phase 5. The node work (node parts 1–4) covers most of plan Phase 3. Three plan phases were never scheduled: **Phase 2** (drawing tools), the core of **Phase 4** (nodes written in code) and **Phase 7** (GPU and effects).

## How our phases map to the plan

| Built | Plan phase |
|---|---|
| Phase 0 foundation, Phase 2 save and timeline | Plan 1 (document, undo, save) and a minimal Plan 6 |
| Phase 1 sketch layers, Phase 4 libraries and runtimes | Plan 4 p5 additions (doc 13) |
| Phase 3 export, SVG in Phase 5 | Part of Plan 8 |
| Phase 5 geo toolkit and presets | Part of Plan 5 |
| Node parts 1–4 | Plan 3 |

## Chunks, in order

Each chunk follows the state workflow (state page → worst-case pass → fixes), gets tests, and is committed on its own.

### A. Code node (plan Phase 4) — done
- A Code node: JavaScript declaring `inputs`, `outputs` and `params`; params become sliders, wired inputs become ports. It runs in the graph with per-node errors; an endless loop is stopped by the layer's watchdog.
- Its code is edited in the Code tab with the existing editor.
- "Fork to code" turns a built-in node into an editable Code node.
- A console under the code panel shows `console.log` from layers and Code nodes.
- Completion in the editor for `geo`, `nodes`, p5 and the sketch arguments.
- **Pass:** write a generator node from scratch; its params appear as sliders; an endless loop is stopped without freezing the UI.

### B. Moving and masking layers (finishes M1b) — done
- Per-layer x, y, scale, rotation and anchor, keyframeable; move, scale and rotate handles on the artboard.
- A layer can mask the layer below it. Layer groups in the layer list.
- All exports follow these.
- **Done:** transforms are keyed like parameters (`@x`, `@y`, `@scale`, `@rotation` tracks); masks use red × alpha (white shows) in the viewport (Pixi masks), video and image export (`compose`), SVG (`<mask>`) and the web page (a canvas per masked layer). Groups hide, lock, fade and fold their layers; groups do not nest. Also fixed: a canvas layer's `export const size` was ignored (read after an indirect eval, where `const` is out of scope), so every canvas layer drew at 1080 × 1080.

### C. Vector layer and shape tools (plan Phase 2, part 1)
- A vector layer type; select, rectangle, ellipse, polygon, star and line tools.
- Transform handles, snapping (grid, shapes), fill and stroke in the inspector, booleans in the UI; exported to SVG as shapes.

### D. Pen, direct selection and images (plan Phase 2, part 2)
- Bézier paths with smooth and corner points; editing points; copy and paste of shapes.
- An image layer, its image stored in the project file.

### E. Text (plan Phases 2 and 5)
- A text tool (point and box text); Inter plus your own font files.
- Glyph outlines through a permissively licensed library; text nodes (text to shapes, split into letters, text on a path); SVG text as outlines.

### F. Node part 5 (finishes plan Phase 3)
- A Layer node reading another layer's shapes (plan acceptance: a grid repeater over a hand-drawn shape updates live).
- Repeat zones, groups that open as sub-graphs, copy and paste of nodes.
- Colour, list, trim, morph, particle, physics, boids and cellular-automata nodes.
- Editor speed at 200 nodes.

### G. Leftovers (plan Phases 1 and 5)
- File format versions and migrations; per-point values (colour, size); bake generated shapes into an editable vector layer; saving your own presets.

After E and F the roadmap's M1 milestone works end to end: text → particles along it → a code behaviour → animate → export.

## Not in this plan

Plan Phases 6–10 (curve editor, expressions, live inputs, audio, shader layers and effects, PDF and Lottie export, plugins, hardening). Deliberately dropped for a personal tool: the separate-domain sandbox, SES, QuickJS, CDN imports with SRI, plugin marketplace, telemetry.

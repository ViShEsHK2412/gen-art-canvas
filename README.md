# gen-art-canvas

A JavaScript-first 2D generative art environment: a vector editor, a node graph, first-class code (p5, canvas, WebGL, WebGPU, any 2D library) and a timeline, all editing one shared document.

Status: Phase 5 (geometry and procedural drawing) done. The node graph is four parts of five in: engine, node layers, the editor, groups, node inputs as layer sliders, previews, bypass, a Viewer node and Code nodes (nodes written in JavaScript, or forked from a built-in) work; the last part (layer references, repeat zones, sub-graphs, copy and paste) is still to come. An audit against the plan ([research/11](research/11-development-roadmap.md)) found parts of Phases 1–5 that were not built yet, chiefly the drawing tools (select, pen, shapes, text); moving, masking and grouping layers is now done. They are being brought back on track in the order of [research/14](research/14-catch-up-plan.md). See [What is not built yet](#what-is-not-built-yet). Stack p5, q5, Canvas 2D or PixiJS sketches as layers with blend modes; `export const params` becomes live sliders; key any parameter and scrub a timeline (exact, deterministic seeking); undo/redo everything; projects autosave and save to a folder; export MP4, WebM, GIF, a PNG or a PNG sequence, rendered frame by frame so the file matches the preview exactly, at up to 4× the sketch's resolution; an SVG of any frame (paths as shapes and text as SVG text, for print and plotters); or a standalone web page that plays the project offline. Each sketch layer can switch on add-on libraries (Matter.js, Planck.js, d3-delaunay, Clipper, chroma.js, Culori, p5.brush); pasted code that calls one gets it automatically. Eleven geometry presets (stipple, flow lines, Voronoi cells, offset rings, L-systems, subdivision, contours, dashed rings, sketchy shapes, boids, Game of Life) work with sliders alone.

## How sketches run

Each layer runs in its own worker on a fixed 60 fps clock with seeded randomness, so frame N is always the same picture: seeking, the preview and every export agree.

- **Runtimes.** p5 2.x, p5 1.x (most OpenProcessing sketches) or q5 (the p5 API rewritten for speed, about 3–4× faster; its `noise()` and a few details differ) on p5 layers; plain Canvas 2D (`export function draw({ ctx, t, width, height, params })`); PixiJS (`export function draw({ app, PIXI, t, width, height, params })`, rendered on the GPU).
- **GPU drawing.** 2D canvases draw on the GPU and are resolved after every frame, which keeps frames identical however playback is batched. On Chrome with Skia Graphite this is 10–25× faster than software for line-heavy sketches. A probe at startup falls back to software where the GPU path is slower, and sketches that read pixels back (`loadPixels`, `get`, `getImageData`) always use software.
- **Slow sketches.** A frame is never skipped, so a layer that needs more than 16 ms a frame slows playback; the status bar names it and its cost. Exports still get every frame. A frame that takes over 5 s means an endless loop: the layer stops and can be restarted.
- **Paused changes** show at once and are made exact in the background (the viewport shows Refining meanwhile).
- **SVG.** Exporting SVG runs each layer again with its 2D drawing recorded: paths (including p5 2.x's Path2D shapes), fills, strokes, dashes, opacity, blend modes and text become SVG elements, placed and blended as on the artboard. A clear or opaque fill over the whole canvas starts the drawing again, so a sketch that never clears exports everything it drew. Images, pixel edits, clipping and gradients cannot be vectors; the dialog lists any it met. PixiJS and WebGL layers have no shapes to record.

## geo, the geometry toolkit

Every sketch (p5, Canvas 2D or PixiJS, and exported web pages) has a global `geo`. Points are `[x, y]`, paths are arrays of points, and everything returns plain data that you draw with `geo.draw(ctx, shapes, { stroke, fill, width })`, `geo.trace(ctx, shapes)` (adds to the current path) or your own code. Source: [`src/geo/geo.js`](src/geo/geo.js), types in [`geo.d.ts`](src/geo/geo.d.ts).

| Group | Functions |
|---|---|
| Make | `circle`, `polygon`, `rect`, `grid` |
| Measure | `dist`, `length`, `area`, `centroid`, `bounds` |
| Transform | `map`, `translate`, `scale`, `rotate` |
| Reshape | `simplify` (Ramer-Douglas-Peucker), `smooth` (Chaikin), `resample`, `dash`, `inset` (convex), `rough` (hand-drawn), `hatch` |
| Booleans and offsets (turn on Clipper) | `union`, `difference`, `intersection`, `xor`, `offset` (any shape, holes included), `outline` (a stroke as a shape) |
| Distribute | `poisson` (Bridson), `subdivide`, `delaunay`, `voronoi`, `relax` (Lloyd); the last three need d3-delaunay |
| Fields and growth | `flowLines` (evenly spaced streamlines), `contours` (marching squares), `lsystem` and `turtle`, `noise` (3D simplex) |
| Randomness | `rand`, `withSeed(n, fn)` |

Randomness comes from the layer's seed. `noise` has its own generator, so calling it never shifts `Math.random`. Work done inside `geo.withSeed(n, fn)` depends only on `n`: cache expensive results by their params and they stay identical when you change a slider while paused, seek or export.

| Folder | What is in it |
|---|---|
| [`research/`](research/README.md) | Fourteen research documents and their evidence notes: product vision, repository and licence research, architecture, document and graph model, node engine, rendering and animation, export and code runtime, roadmap, creative-coding parity (p5 and canvas), and the catch-up plan |
| [`DESIGN.md`](DESIGN.md) | The interface specification: principles, foundations, components, patterns, accessibility, enforcement |
| [`design-system/`](design-system/) | Tokens, CSS, the Lucide icon sprite, the Inter font, checks and a live showcase |
| [`src/`](src/) | The app: React primitives (`design-system/`), shared types (`lib/`), app parts (`components/`), features (`features/`), the shell (`app/`) |

## Node layers

Add layer, Node graph builds a drawing from connected nodes instead of code. The Nodes tab (next to Code and Timeline) is the editor: drag from an output port to an input to connect, Delete removes the selection, double-click the canvas or press Add node to search the 39 node types (shapes, points, generators such as Voronoi, flow lines, L-systems and contours, modifiers such as offset, booleans, hatching and hand-drawn lines, repeaters, values such as Time and Math, and a Viewer). Selecting a node puts its inputs in the inspector. Port shapes say what flows: a diamond for shapes, a triangle for points, a square for numbers; a number output can drive any number input, so Time can animate anything.

The graph is saved in the layer's `graph` parameter, so undo, saving, exports and SVG work as for any layer. The engine ([`src/nodes/nodes.js`](src/nodes/nodes.js)) runs in the sketch worker on `geo`. It evaluates only what the Output node needs, caches every node's result, and reruns a node only when its inputs, its upstream results or (for nodes fed by Time) the frame change. A 200-node chain runs in about 12 ms the first time; an edit reruns only the nodes below it. A failing node shows its error and passes empty results on, so the rest of the graph keeps drawing; loops are refused when you connect and ignored if a file contains one. Nodes that need Voronoi (d3-delaunay) or offsets and booleans (Clipper) switch those libraries on for the layer.

Any input set by a slider, switch, colour, choice or text field can be shown as a layer slider: press the sliders button after it in the inspector. It then appears in the layer's Parameters section, where it can be keyframed on the timeline like any sketch parameter, and the node shows the slider's value. Select nodes (Ctrl+click for more) and press Ctrl+G, or the group button in the editor's corner, to put them in a named frame; drag the frame to move them together, rename it in the inspector, and delete the frame (or Ctrl+Shift+G) to ungroup. Frames are only for arranging: they never change what the graph draws.

Press P on selected nodes (or the Preview switch in the inspector) to show a thumbnail of each one's result inside the node, fitted to its own bounds and redrawn at most ten times a second while it changes. B bypasses the selected nodes: each passes its first input of the right type straight through, and a node with no such input gives nothing. A Viewer node (in Output) shows its input on the canvas in place of the Output while its On canvas switch is on, to check one step; a notice in the editor says so, so turn it off before exporting. Wires light up while the data along them changes: briefly after an edit, and steadily while playback drives them through Time.

A Code node (Add node, Code) is a node you write. Select it and the Code tab edits its JavaScript: `export const inputs = { shapes: 'shapes' }` declares wired ports (shapes, points or number), `export const params` declares sliders exactly as in a sketch, `export const outputs` names what it gives, and `export function run(inputs, { t, frame, width, height })` returns them. Like a layer, edits are a draft until Run (Ctrl+Enter); a draft that does not parse never runs, and the node keeps its last good code. Ports follow the declarations, and wires to ports that are gone or changed type are cut. `geo`, `shape`, `each`, `flat`, `allPoints`, `box`, `DEG`, `MATH`, `W` and `H` are in scope. A runtime error names its line and leaves the rest of the graph drawing; an endless loop is stopped by the layer's 5 s watchdog. Any built-in node can be turned into one with Fork to code in the inspector: it keeps its wires and values and does the same until you change it.

Under the code is a console: `console.log`, `info`, `warn` and `error` from the layer's sketch or its Code nodes (labelled with the node's name), with the frame each came from. It keeps the last 300 lines and drops lines past 200 a second, saying how many. The editor completes as you type: `geo.` lists the geometry toolkit with signatures, and p5 functions, the canvas `draw()` arguments or a Code node's helpers are offered by runtime.

## Moving, masking and grouping layers

Select a layer and its box appears on the artboard: drag inside to move it (Shift: along one axis), a corner to scale it around its anchor, the round handle to rotate it (Shift: 15° steps); with the box focused, arrow keys move it 1 pixel (Shift: 10). The inspector's Transform section has the same values (X and Y in artboard pixels, Scale in %, Rotation in degrees) with a diamond to keyframe each, an Anchor (centre, a corner or an edge) and Reset. Transforms animate on the timeline like parameters, and every export (video, images, SVG and the web page) places layers as the viewport does.

Set a layer's Mask to Mask and it is no longer drawn: it masks the layer directly below it in the same group. Where the mask is white the layer shows, where it is black or empty it is hidden; Inverted swaps that. A hidden mask masks nothing.

Ctrl+G in the layer list puts the focused layer in a new group; drag layers next to a group's layers to add them, and Alt+Left takes one out. A group's row folds it (click, or Left and Right), renames it (F2 or double-click), and hides, locks or ungroups all its layers; its opacity is in the inspector when one of its layers is selected. Groups are saved in the project; older projects open with none.

## What is not built yet

Measured against the roadmap ([research/11](research/11-development-roadmap.md) and the p5 additions in [research/13](research/13-creative-coding-parity.md)). The phases were reordered to put p5-style coding first, so our phase numbers differ from the plan's.

- **Drawing tools (plan Phase 2):** select and direct selection, the pen, rectangle, ellipse, polygon, star and text tools, images, snapping and guides. Groups do not nest.
- **Nodes (plan Phases 3 and 4):** nodes that read other layers; groups that open as sub-graphs; repeat zones; colour and list nodes; copy and paste of nodes.
- **Geometry (plan Phase 5):** text as shapes (glyph outlines, text on a path, and text as outlines in SVG export), trim and morph, values carried per point (colour, size), turning generated shapes into editable ones; physics, boids and cellular automata exist as code and presets but not as nodes.
- **Later phases (6 to 10):** curve editor, expressions, live inputs (mouse, mic, camera), audio; shader layers and image effects; PDF, Lottie and JPEG/WebP export, audio in video; saving your own presets.

## Run it

```sh
npm install
npx playwright install chromium   # once: the browser the tests run in
npm run dev          # http://localhost:5173/ (Space play/pause, Ctrl+Z/Ctrl+Shift+Z undo/redo, Ctrl+S save, Ctrl+O open, Ctrl+Shift+E export, Ctrl+V paste a sketch; in the Nodes tab Ctrl+G group, B bypass, P preview)
npm run check        # tokens, contrast, icons, design-system rules, TypeScript, Oxlint + outtrue, unit and browser tests
npm test             # unit tests (*.test.ts) and browser tests (*.browser.test.ts) with vitest
npm run gate         # check + build + Playwright e2e, pixel and speed tests (the end-of-step and phase gate)
npm run build        # production build in dist/
npm run showcase     # design-system showcase at http://localhost:4173/showcase/
```

Workbench pages (development only), one per stateful component, with every state, a Demo / Worst case data toggle and narrow widths:
- http://localhost:5173/?__page=states/layer-list
- http://localhost:5173/?__page=states/inspector
- http://localhost:5173/?__page=states/code-panel
- http://localhost:5173/?__page=states/viewport-layers
- http://localhost:5173/?__page=states/add-layer-dialog
- http://localhost:5173/?__page=states/layout
- http://localhost:5173/?__page=states/export-dialog
- http://localhost:5173/?__page=states/timeline
- http://localhost:5173/?__page=states/project-bar
- http://localhost:5173/?__page=states/keyframe-diamonds
- http://localhost:5173/?__page=states/sketch-viewport
- http://localhost:5173/?__page=states/libraries
- http://localhost:5173/?__page=states/libraries-paste
- http://localhost:5173/?__page=states/status-bar
- http://localhost:5173/?__page=states/node-editor
- http://localhost:5173/?__page=states/node-palette
- http://localhost:5173/?__page=states/node-code

p5 2.x and 1.x, q5, PixiJS (for Pixi layers; the app bundles its own copy for the viewport), and the add-on libraries listed in `src/lib/libraries.json`, are loaded unmodified from `public/vendor/<package>@<version>/` (copied from node_modules by `scripts/vendor.mjs`, each with its licence beside it), never bundled into the app. To add a library: install it pinned, add an entry with its classic (UMD) build to `libraries.json`, and run `npm run dev`.

Dark only, monochrome, Inter only, no corner radius. See [DESIGN.md](DESIGN.md).

## Author

Vishesh Kathuria.

Third-party assets: Inter (SIL Open Font License 1.1, `design-system/fonts/LICENSE-Inter-OFL.txt`), Lucide icons (ISC, `design-system/icons/LICENSE-Lucide-ISC.txt`). Guest libraries keep their own licences: p5 (LGPL-2.1), q5 (LGPL-3.0), PixiJS (MIT), Clipper (Boost Software License 1.0, in the file's header), React Flow (MIT), Matter.js, Planck.js, Culori and p5.brush (MIT), d3-delaunay (ISC), chroma.js (BSD-3-Clause and Apache-2.0).

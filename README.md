# gen-art-canvas

A JavaScript-first 2D generative art environment: a vector editor, a node graph, first-class code (p5, canvas, WebGL, WebGPU, any 2D library) and a timeline, all editing one shared document.

Status: Phase 4 (libraries and runtimes) done; Phase 5 (geometry and procedural drawing) next. Stack p5, q5, Canvas 2D or PixiJS sketches as layers with blend modes; `export const params` becomes live sliders; key any parameter and scrub a timeline (exact, deterministic seeking); undo/redo everything; projects autosave and save to a folder; export MP4, WebM, GIF, a PNG or a PNG sequence, rendered frame by frame so the file matches the preview exactly, at up to 4× the sketch's resolution, or a standalone web page that plays the project offline. Each sketch layer can switch on add-on libraries (Matter.js, Planck.js, d3-delaunay, chroma.js, Culori, p5.brush); pasted code that calls one gets it automatically.

## How sketches run

Each layer runs in its own worker on a fixed 60 fps clock with seeded randomness, so frame N is always the same picture: seeking, the preview and every export agree.

- **Runtimes.** p5 2.x, p5 1.x (most OpenProcessing sketches) or q5 (the p5 API rewritten for speed, about 3–4× faster; its `noise()` and a few details differ) on p5 layers; plain Canvas 2D (`export function draw({ ctx, t, width, height, params })`); PixiJS (`export function draw({ app, PIXI, t, width, height, params })`, rendered on the GPU).
- **GPU drawing.** 2D canvases draw on the GPU and are resolved after every frame, which keeps frames identical however playback is batched. On Chrome with Skia Graphite this is 10–25× faster than software for line-heavy sketches. A probe at startup falls back to software where the GPU path is slower, and sketches that read pixels back (`loadPixels`, `get`, `getImageData`) always use software.
- **Slow sketches.** A frame is never skipped, so a layer that needs more than 16 ms a frame slows playback; the status bar names it and its cost. Exports still get every frame. A frame that takes over 5 s means an endless loop: the layer stops and can be restarted.
- **Paused changes** show at once and are made exact in the background (the viewport shows Refining meanwhile).

| Folder | What is in it |
|---|---|
| [`research/`](research/README.md) | Thirteen research documents and their evidence notes: product vision, repository and licence research, architecture, document and graph model, node engine, rendering and animation, export and code runtime, roadmap, creative-coding parity (p5 and canvas) |
| [`DESIGN.md`](DESIGN.md) | The interface specification: principles, foundations, components, patterns, accessibility, enforcement |
| [`design-system/`](design-system/) | Tokens, CSS, the Lucide icon sprite, the Inter font, checks and a live showcase |
| [`src/`](src/) | The app: React primitives (`design-system/`), shared types (`lib/`), app parts (`components/`), features (`features/`), the shell (`app/`) |

## Run it

```sh
npm install
npm run dev          # http://localhost:5173/ (Space play/pause, Ctrl+Z/Ctrl+Shift+Z undo/redo, Ctrl+S save, Ctrl+O open, Ctrl+Shift+E export, Ctrl+V paste a sketch)
npm run check        # tokens, contrast, icons, design-system rules, TypeScript, Oxlint + outtrue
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

p5 2.x and 1.x, q5, PixiJS (for Pixi layers; the app bundles its own copy for the viewport), and the add-on libraries listed in `src/lib/libraries.json`, are loaded unmodified from `public/vendor/<package>@<version>/` (copied from node_modules by `scripts/vendor.mjs`, each with its licence beside it), never bundled into the app. To add a library: install it pinned, add an entry with its classic (UMD) build to `libraries.json`, and run `npm run dev`.

Dark only, monochrome, Inter only, no corner radius. See [DESIGN.md](DESIGN.md).

## Author

Vishesh Kathuria.

Third-party assets: Inter (SIL Open Font License 1.1, `design-system/fonts/LICENSE-Inter-OFL.txt`), Lucide icons (ISC, `design-system/icons/LICENSE-Lucide-ISC.txt`). Guest libraries keep their own licences: p5 (LGPL-2.1), q5 (LGPL-3.0), PixiJS (MIT), Matter.js, Planck.js, Culori and p5.brush (MIT), d3-delaunay (ISC), chroma.js (BSD-3-Clause and Apache-2.0).

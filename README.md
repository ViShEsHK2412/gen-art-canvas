# gen-art-canvas

A JavaScript-first 2D generative art environment: a vector editor, a node graph, first-class code (p5, canvas, WebGL, WebGPU, any 2D library) and a timeline, all editing one shared document.

Status: Phase 3 (export). Stack p5 or Canvas 2D sketches as layers with blend modes; `export const params` becomes live sliders; key any parameter and scrub a timeline (exact, deterministic seeking); undo/redo everything; projects autosave and save to a folder; export MP4, WebM, GIF, a PNG or a PNG sequence, rendered frame by frame so the file matches the preview exactly, at up to 4× the sketch's resolution.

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

p5 2.x and 1.x are loaded unmodified from `public/vendor/p5@<version>/` (copied from node_modules by `scripts/vendor.mjs`), never bundled into the app.

Dark only, monochrome, Inter only, no corner radius. See [DESIGN.md](DESIGN.md).

## Author

Vishesh Kathuria.

Third-party assets: Inter (SIL Open Font License 1.1, `design-system/fonts/LICENSE-Inter-OFL.txt`), Lucide icons (ISC, `design-system/icons/LICENSE-Lucide-ISC.txt`).

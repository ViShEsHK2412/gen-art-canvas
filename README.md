# gen-art-canvas

A JavaScript-first 2D generative art environment: a vector editor, a node graph, first-class code (p5, canvas, WebGL, WebGPU, any 2D library) and a timeline, all editing one shared document.

Status: Phase 0 (foundation). A real p5 sketch runs in a background worker and draws on a Pixi canvas, with the design system in React.

| Folder | What is in it |
|---|---|
| [`research/`](research/README.md) | Thirteen research documents and their evidence notes: product vision, repository and licence research, architecture, document and graph model, node engine, rendering and animation, export and code runtime, roadmap, creative-coding parity (p5 and canvas) |
| [`DESIGN.md`](DESIGN.md) | The interface specification: principles, foundations, components, patterns, accessibility, enforcement |
| [`design-system/`](design-system/) | Tokens, CSS, the Lucide icon sprite, the Inter font, checks and a live showcase |
| [`src/`](src/) | The app: React primitives (`design-system/`), shared types (`lib/`), app parts (`components/`), features (`features/`), the shell (`app/`) |

## Run it

```sh
npm install
npm run dev          # http://localhost:5173/ (Space plays and pauses)
npm run check        # tokens, contrast, icons, design-system rules, TypeScript, Oxlint + outtrue
npm run build        # production build in dist/
npm run showcase     # design-system showcase at http://localhost:4173/showcase/
```

Workbench pages (development only), one per stateful component, with every state, a Demo / Worst case data toggle and narrow widths:
- http://localhost:5173/?__page=states/sketch-viewport

p5 is loaded unmodified from `public/vendor/p5@<version>/` (copied from node_modules by `scripts/vendor.mjs`), never bundled into the app.

Dark only, monochrome, Inter only, no corner radius. See [DESIGN.md](DESIGN.md).

## Author

Vishesh Kathuria.

Third-party assets: Inter (SIL Open Font License 1.1, `design-system/fonts/LICENSE-Inter-OFL.txt`), Lucide icons (ISC, `design-system/icons/LICENSE-Lucide-ISC.txt`).

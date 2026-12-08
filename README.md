# gen-art-canvas

A JavaScript-first 2D generative art environment: a vector editor, a node graph, first-class code (p5, canvas, WebGL, WebGPU, any 2D library) and a timeline, all editing one shared document.

Status: research and design system. No application code yet.

| Folder | What is in it |
|---|---|
| [`research/`](research/README.md) | Thirteen research documents and their evidence notes: product vision, repository and licence research, architecture, document and graph model, node engine, rendering and animation, export and code runtime, roadmap, creative-coding parity (p5 and canvas) |
| [`DESIGN.md`](DESIGN.md) | The interface specification: principles, foundations, components, patterns, accessibility, enforcement |
| [`design-system/`](design-system/) | Tokens, CSS, the Lucide icon sprite, the Inter font, checks and a live showcase |

## Design system

```sh
npm install          # one dev dependency: lucide-static
npm run check        # tokens, contrast, icons and lint rules
npm run showcase     # http://localhost:4173/showcase/
```

Dark only, monochrome, Inter only, no corner radius. See [DESIGN.md](DESIGN.md).

## Author

Vishesh Kathuria.

Third-party assets: Inter (SIL Open Font License 1.1, `design-system/fonts/LICENSE-Inter-OFL.txt`), Lucide icons (ISC, `design-system/icons/LICENSE-Lucide-ISC.txt`).

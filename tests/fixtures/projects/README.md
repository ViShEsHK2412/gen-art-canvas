# Old-project fixtures

Saved projects that must keep looking the same. They are the gate for Phase 1, which rebuilds the
document, the evaluator and the export path underneath them. Every fixture is a v1 project file with
its code inline (except `folder-missing-code`), so a later change to a preset never changes a fixture.

## What is checked

For every fixture, against what the code rendered before Phase 1:

| What | Where | Golden |
| --- | --- | --- |
| PNG frames 0, 30, 60, 119 (half size, pixelmatch threshold 0, antialiased pixels counted) | `tests/golden/old-projects.browser.test.ts` | `golden/<name>.f<frame>.png` |
| GIF bytes (frames 0–15 at 10 fps) | same | `golden/exports.json` |
| MP4 and WebM decoded frames (frames 0–15 at 30 fps; the container carries a creation time, so its bytes are not compared) | same | `golden/exports.json` |
| SVG text of frame 0 (or the refusal message, for PixiJS) | same | `golden/exports.json` |
| Web page export, opened paused, screenshot (threshold 0, antialiased pixels counted) | `e2e/pixel/old-projects-html.spec.ts` | `golden/<name>.html.png` |

The page's bytes are not compared: step 1.11 changes the scripts it inlines on purpose.

Run them with `npm run test:golden` and `npx playwright test --project=pixel old-projects-html`.

## Adding goldens

`npm run fixtures:update` (vitest) and `GAC_UPDATE_GOLDENS=1 npx playwright test --project=pixel old-projects-html`
only **add** what is missing: a new fixture's file, a golden frame, an export hash or a page
screenshot. They never rewrite one that exists. A difference that is wanted goes in
`approved-differences.json` (`{ fixture, frame? | format?, reason, step }`), with the reason in the commit.

## The fixtures

| Fixture | Covers |
| --- | --- |
| `preset-flow-field`, `preset-orbits`, `preset-noise-grid`, `preset-blank-p5` | p5 2 sketches |
| `preset-pencil-study` | p5 with the p5-brush library |
| `preset-falling-bodies` | p5 with matter-js physics |
| `preset-voronoi-drift` | p5 with d3-delaunay |
| `preset-swinging-chains` | canvas with planck physics |
| `preset-colour-bands`, `preset-oklch-rings` | canvas with chroma-js and culori colour |
| `preset-canvas-waves`, `preset-blank-canvas` | plain canvas sketches |
| `preset-pixi-swarm`, `preset-blank-pixi` | PixiJS layers (SVG export refuses them) |
| `preset-geo-*` (11) | the `geo` helpers: stipple, flow lines, Voronoi cells, offset and union (Clipper), L-system, subdivision, contours, dashes, hand-drawn lines, boids, Life; `geo.noise` in several |
| `composite-groups` | a group with opacity and its layers |
| `composite-masks` | normal and inverted masks |
| `composite-blend-modes` | every blend mode, one layer each |
| `composite-keyframes` | a keyed parameter (`rings`) and `@rotation` |
| `composite-keyframes-xy` | keys on `@x`, `@y`, `@scale`, `@rotation` and a parameter, with linear, smooth and hold eases |
| `composite-node-layer` | a node layer: polygon, smooth, time, noise displace, repeat radial |
| `composite-node-clipper` | a node layer with the Clipper nodes: boolean (difference) and offset, with time turning the star |
| `composite-palette-more` | a palette parameter set to a palette from a lazily loaded library (Wada), a More parameter changed, screen blend and opacity |
| `composite-artboard-800` | a fixed 800 × 800 artboard |
| `legacy-missing-fields` | a file from before groups and add-on libraries: no `groups` (a layer names one anyway), no `libraries`, `transform`, `mask`, `blend`, `opacity`, `p5`, `visible`, `locked`, artboard or loop, and no seed on one layer |
| `folder-missing-code` | a folder save (`project.json` plus `sketches/`) whose second code file is missing. It must report exactly that problem; every other fixture reports none |

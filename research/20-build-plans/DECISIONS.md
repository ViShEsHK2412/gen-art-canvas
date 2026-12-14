# Open decisions from the phase plans

This file collects every "DECISION NEEDED" the phase planners raise. Each has a recommendation; the user approves or changes them. Once decided, a decision moves to the "Decided" table, and the phase file is updated to match.

## Open (raised after Phase 0, 2026-12-15)

| # | Question | Recommendation |
|---|---|---|
| 1-J | The first-load budget during Phase 1 (Phase 0 ended at 302 KB against an approved 332 KB, and Phase 1 adds startup code) | Keep the check at 332 KB through Phase 1, so Phase 1 absorbs its own additions; in 1.21 try to cut toward 250 KB (culori loaded with the Generate tab, acorn into the evaluator worker if it doesn't delay the first picture), and lower the budget to the result + 10%; never raise it without asking |

## All approved

**2026-12-12: the user approved every recommendation below as written.** Each phase file already follows these recommendations. If one turns out wrong while building, raise it with the user before changing it.

### Phase 0 (phase-0.md)
| # | Question | Recommendation |
|---|---|---|
| 0-1 | The lint layer rules block some of README §4's folders | `src/lib/perf.ts`, `src/lib/palettes/`, and rename `features/viewport` to `features/canvas` (README §4 updated to match) |
| 0-2 | How to get one GIF palette without holding every frame in memory | A short sample pass to build the palette, then the real render |
| 0-3 | What a palette setting stores | The full palette, not just its id, so old files never change if a palette list is updated |
| 0-4 | Where camera and view settings are saved | localStorage, by project name (projects have no stable id yet) |
| 0-5 | Where the slow Playwright tests run | A new `npm run gate`, not inside `npm run check` |
| 0-6 | If Pixi alone breaks the 250 KB first-load budget | Measure, try loading Pixi after the app shell, then ask the user |
| 0-7 | What R does in Present mode | Reseeds every layer that isn't locked |
| 0-8 | Preset thumbnails | Rendered in the app and cached; looping hover previews deferred |

### Phase 1 (phase-1.md)
| # | Question | Recommendation |
|---|---|---|
| 1-A | Old projects must render pixel-identical, but the plan swaps our noise for FastNoiseLite | Keep `geo.noise` byte-for-byte; FastNoiseLite powers only the evaluator, new generators and a new `geo.fnl()` |
| 1-B | Old sketches that call `ClipperLib` directly would break when clipper-lib is removed | Keep clipper-lib's file, unmodified, as an opt-in legacy library for those sketches only; any pixel differences from the Clipper2 swap go to the user for approval |
| 1-C | Where old node layers run | Keep them in their sketch worker until Phase 4 |
| 1-D | Where keyframes are stored | On each value; timeline tracks are derived from them |
| 1-E | WebGL context limit handling in Phase 1 | Only count, warn and recover for now |
| 1-F | Migrated groups | Stay pass-through |
| 1-G | Where test shapes come from | Only fixtures or a dev command |
| 1-H | Is folding a group in the layer panel undoable? | No |
| 1-I | Where values are resolved | One shared value resolver, which also runs on the main thread |

### Phase 2 (phase-2.md)
| # | Question | Recommendation |
|---|---|---|
| 2a | DESIGN.md says a feature never imports another feature, but tools need document, geometry, input and style | Treat document, geometry, style and input as a core layer below the other features (lint rule updated) |
| 2b | What `%` means in typed numbers | For X, Y, W and H: percent of the artboard; elsewhere: percent of the soft-range maximum |
| 2c | A rotated child inside a group that is stretched unevenly | tldraw's rule: no skew; the child's size is scaled along its own axes. Paths get the exact transform |
| 2d | Corner radius on polygons and stars | One radius and corner kind for all corners; per-corner values only on rectangles (as Figma) |
| 2e | Which 12 blend modes in Phase 2 | normal, multiply, screen, overlay, darken, lighten, color-dodge, color-burn, hard-light, soft-light, difference, exclusion; hue, saturation, color, luminosity and add in Phase 6 |
| 2f | Do paint items (each fill or stroke) count toward the 5-row limit? | No: they are content, like layers |
| 2g | Where the Undo History panel lives | A popover from the undo button and Ctrl+K, not a permanent panel |
| 2h | Sketch layers in SVG export | Recorded vectors become paths; otherwise an embedded PNG, with a note in the export report |
| 2i | DESIGN.md §6.25 (7 px handles, rotate stem) disagrees with 19 (8 px handles, rotate zones) | Follow 19; step 2.10 updates DESIGN.md |

### Phase 3 (phase-3.md)
| # | Question | Recommendation |
|---|---|---|
| 3a | Which curve fitter the keep-shape delete falls back to | Check at port time: Paper's tangent-constrained fit if it exists, otherwise port Penpot's ~60-line fit into the same MPL file |
| 3b | Pen "move the adjacent handle": Blender's Ctrl clashes with our Ctrl angle lock | A plain press on the visible handle drags it; Ctrl stays angle lock |
| 3c | Double-click point-type cycle order | corner → smooth → symmetric → auto; in Edit points, a plain double-click toggles corner ↔ smooth |
| 3d | Shortcut for "Connected only" (Blender's Alt+O is already used) | No shortcut: tool options and Ctrl+K only |
| 3e | Which per-point values render in Phase 3 | Width renders now; opacity and colour are stored and render from Phase 6; time is used in Phase 5 |
| 3f | linearRGB gradients (Canvas can't do them natively) | Add 8 in-between stops per segment computed in linear RGB; SVG keeps the native attribute |
| 3g | SVG import limits | Depth 32, 20,000 `<use>` copies, 200,000 elements, 16 MB |

### Phase 4 (phase-4.md)
| # | Question | Recommendation |
|---|---|---|
| 4a | Build a small curve widget now (for Affect curves) | Yes: build `CurveField` in Phase 4 |
| 4b | SVG export of copies | Expanded paths by default; `<use>` as an option |
| 4c | What Along path and Clip use before Phase 7 references exist | Shapes stored inside the modifier for now |
| 4d | Circle packing method | Our own grow-until-touch, using rbush |
| 4e | Next-step bar before Phases 5–6 exist | Keep the four labels (Repeat · Drive · Style · Boolean) |
| 4f | Where user presets are stored | idb-keyval, plus export to a file |
| 4g | Rebuild Phase 0 presets as documents | Only Joy-division lines for now |

### Phase 5 (phase-5.md)
| # | Question | Recommendation |
|---|---|---|
| 5a | Can a controller's own settings be animated? | Only fixed values or keys (no controllers on controllers) |
| 5b | What "Bounce" means | A periodic hop; spring and decay become keyframe eases |
| 5c | What the Steps extra does | Holds the value for every N frames |
| 5d | What formulas compile to | Closures, never `new Function` |
| 5e | Noise for GPU copies | Port simplex noise to GLSL ourselves |
| 5f | What draws the timeline lanes | Canvas 2D |
| 5g | What a reseed signal changes | The document seed, from that frame on |
| 5h | Where Mutate locks live | A side strip on the variations grid |
| 5i | Mesh gradient and Riso print presets need Phase 6 effects | Ship them now without blur and grain |

### Phase 6 (phase-6.md)
| # | Question | Recommendation |
|---|---|---|
| 6-1 | If the Blender curve_fit_nd fitter is needed: port it to TypeScript, or compile it to WASM? | TypeScript port |
| 6-2 | Stroke width for mouse strokes (no pressure) | Constant width |
| 6-3 | Form of live booleans | A Boolean group now; "Boolean with" (by reference) in Phase 7 |
| 6-4 | A generator or sketch used as a paint: who owns it? | Owned by the paint |
| 6-5 | Combining several masks on one layer | Intersect |
| 6-6 | Morphology (grow/shrink) kernel shape | Square, to match SVG exactly |
| 6-7 | How effects are edited | A linear stack, plus looks |
| 6-8 | Count Gaussian blur as SVG-exact? | Yes |
| 6-9 | Three of the 30 looks need Phase 9 effect blocks | Ship 29 looks now plus glare streaks; the rest in Phase 9 |
| 6-10 | A "Lines only" option for plotter SVG export | Yes |
| 6-11 | What the PNG stores | Settings, plus the full document if it is 1 MB or less |

### Phase 7 (phase-7.md)
| # | Question | Recommendation |
|---|---|---|
| 7a | Which dagre package | `@dagrejs/dagre`: the maintained continuation, with its own types |
| 7b | Save hand-moved node positions with the project? | Yes: undoable, and never counted as a "changed" value |
| 7c | Runaway user code (`while(true)`) | A 2 s watchdog restarts the evaluator worker and bypasses that step with "Stopped: took over 2 s" |
| 7d | Can a sketch's recorded vectors be referenced? | Yes: an opt-in "Record shapes" switch, capped at 20,000 elements per frame |

### Phase 8 (phase-8.md)
| # | Question | Recommendation |
|---|---|---|
| 8a | Which 10 built-in fonts | Inter (default), Space Grotesk, Bricolage Grotesque, Fraunces, Instrument Serif, Syne, JetBrains Mono, IBM Plex Mono, Recursive, Roboto Flex (about 6 MB, each loaded only when picked) |
| 8b | Commit the font files or fetch them at build time? | Commit them under `public/fonts/` (reproducible, works offline) |
| 8c | Where text shaping runs while typing | The worker only, ≤ 16 ms per key; a main-thread copy only if measurement fails |
| 8d | Local fonts inside saved projects | Embed the font file in the project, so it opens the same anywhere |
| 8e | Particle limits | Default 2,000, maximum 262,144; the cost warning applies above 20,000 |
| 8f | How big particle systems export | The same GPU program in the export worker; the CPU twin checks it in tests |

### Phase 9 (phase-9.md)
| # | Question | Recommendation |
|---|---|---|
| 9a | Which gesture picks a single copy | Double-click enters the copy set; Alt-click is a shortcut; Esc goes back out |
| 9b | Region finder for Shape builder | path-bool if it passes the maturity re-check, otherwise our own ~300-line face finder |
| 9c | Lottie import library | Our own reader for a defined subset (Lottie is plain JSON with a public schema) |
| 9d | How the vtracer wasm is built | Build once at a pinned commit and commit the file, so installs need no Rust |
| 9e | An audio-level controller | Yes: bands All/Low/Mid/High, precomputed per frame so it's exact on scrub and export |

### Across phases (from CONSISTENCY.md §5)
| # | Question | Recommendation |
|---|---|---|
| X-1 | Import layers: the core layer (2a) alone still blocks tools → canvas and canvas → evaluator | Add an "engine" layer (evaluator, canvas); worker entry files may import everything they register |
| X-2 | GPU copies drawn in a worker count against the ≤ 4 WebGL context limit | Share one worker context for copies and effects; count it in the context counter |
| X-3 | R is the Rectangle tool, but Blender uses R for rotate (9f) | G and S start a typed transform; R rotates only during a G/S transform, or from Ctrl+K |
| X-4 | Two names for paint mapping (`paintAlong` in 1.1, `paintMapping` in 6.1) | Use `paintMapping` from Phase 1 |
| X-5 | Undo merge window for nudges | 600 ms default (`mergeWindowMs`); confirm Penpot's value when building 2.9 |
| X-6 | 19's Phase 4 "Uses" lists vpype, roughjs and concaveman, which no Phase 4 step uses | Move them to Phase 6 in 19 |
| X-7 | Formula names allowed | Keep 19's list exactly (`t`, `frame`, `i`, `n`, `seed`, `value`, declared Params) |
| X-8 | Paper.js runs only in the worker (affects 3a) | Note it on 3a; a main-thread fallback needs a lazy load or the Penpot fit |
| X-9 | The playback clock (`transport.ts`) is needed by particles and audio | Move the clock into `canvas` (engine layer) at 5.17 |
| X-10 | The GPU lookup-texture helper is used by controllers and particles | Move it to `canvas/gpu/` |

## Decided
| # | Decision | Date |
|---|---|---|
| — | "Controller" is the name; "Drive with…" is the menu action | 2026-12-09 |
| — | dagre for node auto layout and Tidy (L), Phase 7 | 2026-12-09 |
| — | D1: one main controller + up to 3 extras | 2026-12-09 |
| — | Start with Phase 0 | 2026-12-09 |
| — | All 85 recommendations in this file | 2026-12-12 |

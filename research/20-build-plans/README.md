# 20. Build plans: every phase, step by step

These files turn [19 — Master plan](../19-master-plan.md) into exact build steps for every phase.

- **What each file holds.** The plan for one phase: its steps in order, the files each step touches, its tests, its "done when" checks and its commits.
- **Purpose.** Anyone, including Claude after the conversation is compacted, can pick up the work from these files alone.
- **Precedence.** 19 is the source of truth for *what* gets built; these files say *how* and in what order. If the two disagree, 19 wins and the phase file gets fixed.

**Nothing is built until the user says go.** Phases run one at a time, in order, each signed off before the next starts.

| Phase | File | Goal |
|---|---|---|
| 0 | [phase-0.md](phase-0.md) | Quick wins + test and speed harness |
| 1 | [phase-1.md](phase-1.md) | Foundations: Document v2, evaluator worker, geometry, display, input |
| 2 | [phase-2.md](phase-2.md) | Select and basic shapes |
| 3 | [phase-3.md](phase-3.md) | Pen and point editing, SVG import |
| 4 | [phase-4.md](phase-4.md) | Modifiers |
| 5 | [phase-5.md](phase-5.md) | Controllers |
| 6 | [phase-6.md](phase-6.md) | Pencil, shape operations, full style, effects |
| 7 | [phase-7.md](phase-7.md) | References, node graph, code |
| 8 | [phase-8.md](phase-8.md) | Text and particles |
| 9 | [phase-9.md](phase-9.md) | Copies and finishing |

Shared names, the handoffs between phases and coverage against 19 are in [CONSISTENCY](CONSISTENCY.md).

Code facts for Phase 0 (file:line) are in [notes/AE](../notes/AE-phase-0-code-map.md).

---

## 1. Standing rules (apply to every step)

- **Git:**
  - author Vishesh Kathuria <vishesh.kathuria2004@gmail.com>, **no Co-Authored-By lines ever**;
  - messages are `type: summary` (feat, fix, docs, test, perf, refactor, chore).
- **Design system:**
  - dark and monochrome, Inter only, zero radius, Lucide icons, tokens only (DESIGN.md);
  - interface parts use Base UI wrapped inside `src/design-system`;
  - no panel kits.
- **Reuse first:** take the pick named in 19 §2. Adding a package not listed in 19 needs the user's approval, and goes into notes/AA.
- **Don't run prettier.**
- **Personal-use tool:** no collaboration, accounts or telemetry.
- **Naming:**
  - "controller" for what sets a value, and "Drive with…" for the menu action; "driver" wording is renamed in Phase 5;
  - one plain word per idea, verb-first commands (AD §10).
- **Old projects must keep opening** in every phase. The `tests/fixtures/projects/` set is rendered and compared at every phase gate.

## 2. Step format

Each step in a phase file uses this shape:

```
### Step N.M — <name>
- **Goal:** one sentence.
- **Files:** new / changed paths (and what changes in each).
- **Uses:** packages or ported files (with licence notice duty).
- **Details:** the exact behaviour, numbers, edge cases.
- **State page:** states/<name> (which states it shows) — only for UI steps.
- **Tests:** unit (vitest) / browser (Playwright) / pixel / perf, with what each asserts.
- **Done when:** checkable list.
- **Commit:** `type: summary`
```

**The state workflow**, required for every new or changed piece of interface:
1. build the state-machine page in `src/states/`;
2. run the break-ui stress pass with worst-case data;
3. fix what broke;
4. then wire it into the app.

## 3. Phase gate (end of every phase)

1. All of the phase's step tests pass, plus `npm run check` (design system + typecheck + lint + `npm test` from Phase 0 on).
2. **Preview equals export:** the pixel test passes for PNG, video, GIF, SVG and the web page (SwiftShader in CI; fails if skipped).
3. Old projects render pixel-identical (or with an approved, listed difference).
4. **Speed:** the budgets in 19 §3.3 pass for what the phase touched. Perf tests fail on a breach or on a regression over 20% against the stored baseline.
5. **Complexity:** with nothing selected, at most 4 screen regions show, and no inspector section has more than 5 rows plus More unless rows were changed (19 §3.4).
6. **Break-ui pass on the whole app:**
   - 1×1 and 16384×16384 artboards;
   - 50 layers, and a layer 100,000 px away;
   - DPR 3;
   - a 320×200 panel;
   - huge counts, empty documents, long names.
7. A short **phase report** is appended to the phase file: what was built, any deviations, the measured budgets, and known issues.
8. **The user's hands-on sign-off**, then one final commit, and a push only if the user asks.

## 4. Where new code lives

The existing layout is kept: `src/app`, `src/components`, `src/design-system`, `src/features/*`, `src/lib`, `src/nodes`, `src/geo`, `src/states`. Exact file and type names are in [CONSISTENCY §1](CONSISTENCY.md).

**Import layers (pending your approval: DECISIONS 0-1, 2a and C-1).** Lint today allows `design-system ← lib ← components ← features ← app`, and no feature may import another. The plans assume this extension, added to `.oxlintrc.json` in step 2.0:

| Layer | Folders | May import |
|---|---|---|
| 1. design-system, lib, components | `src/design-system`, `src/lib`, `src/components` | as today |
| 2. **core** (2a) | `src/features/{document,geometry,style,input}` | layer 1, and each other |
| 3. **engine** (C-1) | `src/features/{evaluator,canvas}` | layers 1–2; canvas may import the evaluator's `client.ts` and `protocol.ts` |
| 4. features | every other `src/features/*` | layers 1–3, never each other |
| 5. composition roots | `src/app`, and every `*.worker.ts` | anything; they inject cross-feature parts (modifier, controller, effect, text and particle runners into the workers; thumbnails, cell renderers and menus into the app) |

Shared code that two features need goes down a layer (for example `src/lib/perf.ts`, `src/lib/palettes/`, `src/lib/curve.ts`, `src/features/geometry/falloff.ts`, `src/features/document/order.ts`).

| Folder | Holds | From phase |
|---|---|---|
| `src/lib/perf.ts` | Perf marks, frame stats, WebGL context counter (budget check in 1.22), owned-bitmap bytes (DN-1: not `features/perf/`) | 0 |
| `src/lib/palettes/` | Vendored palette data (chromotome, Wada, riso), `Palette`, `loadLibrary`, `defaults.ts` (DN-1) | 0 |
| `src/lib/presets.ts`, `geo-presets.ts` | The preset catalogue (category, tags, shows, next, shelf) | 0 |
| `src/lib/curve.ts` | The `Curve` type and its maths (falloff, Affect, curve editor) | 3 (type), 4 |
| `src/features/canvas/` | Renamed from `features/viewport` (0.8). Camera (d3-zoom), View menu, HUD, Present, snapshots; picture cache, three-layer display, overlay, crisp replay (1); `overlays/`, rulers, cursors (2); `gpu/` instanced meshes and the shader cache (4) | 0 (grows in 1, 2, 4) |
| `src/features/presets/` | Preset picker and thumbnail cache (0); Add menus and the asset catalog (4); preset documents, style presets and looks (4–6) | 0 |
| `src/features/document/` | **Core.** Document v2 types, schema, migration, session (selection), store, Immer history, ops, resolver, metadata; `order.ts` (references); later `exposed.ts` (4), `shared-assets.ts`, `signals.ts` (5) | 1 |
| `src/features/geometry/` | **Core.** Path model, flattener, packing, kernel (paper, clipper2-ts, bezier-js), `scene-index.ts` (rbush), noise; primitives and hit testing (2); path ops and `falloff.ts` (3); fitting (6) | 1 |
| `src/features/style/` | **Core.** Style compile step (1); paints and blend modes (2); full style (6) | 1 (skeleton), 2, 6 |
| `src/features/input/` | **Core.** Pointer, gesture machines, modifier keys, command registry, keymap (tinykeys), command search (cmdk) | 1 |
| `src/features/evaluator/` | **Engine.** Evaluator core and worker, demand set, stage versions, mailbox, settled art; `sim-clock.ts` (8) | 1 |
| `src/features/export/` | Export dialog and encoders (today); export worker (1) | — / 1 |
| `src/features/project-io/` | Files (today); v2 assets, worker autosave (1); zip (6) | — / 1 |
| `src/features/sketch-host/` | Sketch workers and the host pool (today); `transport.ts` playback (5) | — |
| `src/features/tools/` | Select, shapes, snap, arrange (2); pen, points (3); pencil (6); text (8); shape builder, region fill, G/R/S (9) | 2 |
| `src/features/svg/` | SVG document writer (2), import walker (3), filter mapping (6) | 2, 3 |
| `src/features/modifiers/` | Modifier registry, copy context, `library/` (one file per modifier) | 4 |
| `src/features/variations/` | The variations grid (seeds, Mutate) | 4 |
| `src/features/controllers/` | Controller registry, behaviours, extras, formula compiler, code controller, `gpu/` emitters | 5 |
| `src/features/timeline/` | Timeline lanes on one canvas, curve editor, signal track | 5 |
| `src/features/effects/` | Effect hosts, blocks, our shaders, looks | 6 |
| `src/features/node-graph/` | Document ↔ graph mapping, layout (`@dagrejs/dagre`, pending 7a) | 7 |
| `src/features/code-view/` | Document → AST → astring | 7 |
| `src/features/text/` | HarfBuzz, layout port, fonts | 8 |
| `src/features/particles/` | Godot-model particles, GPU runner, CPU twin | 8 |
| `src/features/images/` | Image objects, sampler | 9 |
| `src/features/import/` | PDF, Lottie and image-tracing import | 9 |

- **Ported code** goes in `src/vendor-ports/<source>/`. Each file carries the original licence header and a `// Ported from <repo>@<commit> <path>` line. MPL ports stay in their own files. Prebuilt wasm (vtracer, 9.15) goes in `vendor-wasm/`, because `public/vendor/` is git-ignored.
- **Tests:**
  - unit tests sit next to their code as `*.test.ts`;
  - Playwright tests in `e2e/`;
  - perf scenarios in `perf/`;
  - fixtures in `tests/fixtures/`: projects, svg, shapes, reference-docs S/M/L.
- **Licence page:** `public/licences.html`, generated from `src/lib/licences.json`. It is added in Phase 0 and appended whenever a package or port is added.

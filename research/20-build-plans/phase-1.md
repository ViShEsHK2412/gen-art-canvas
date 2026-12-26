# Phase 1 build plan: Foundations

Source of truth: [19 §4, Phase 1](../19-master-plan.md). Conventions: [README](README.md). If this file and 19 disagree, 19 wins and this file gets fixed.

## Goal

Give the app its new core: one document that every view shares, evaluated in a worker, drawn on a three-layer display and driven by one input layer. **Phase 1 adds nothing new to draw.** When it is done:
- every old project opens and renders pixel-identical;
- saving and opening use the v2 format;
- art is sharp at any zoom;
- commands can be searched with Ctrl+K and F3.

## Updated after Phase 0 (2026-12-15)

This plan was written before Phase 0 was built. Phase 0's gate and report ([phase-0.md](phase-0.md#phase-report)) changed these things, and the steps below are edited to match (each edit says "after Phase 0"):

- **Where the old-project goldens live.** They are a vitest browser test, `tests/golden/old-projects.browser.test.ts` (run by `npm run test:golden`), at half size (540 px on the long side), frames 0 and 60, in `tests/fixtures/projects/golden/`. There is no `e2e/pixel/old-projects.spec.ts`. Step 1.0 extends the vitest spec. The 13 preset goldens (`tests/golden/presets.browser.test.ts`, `tests/fixtures/presets/`) and the repeat check join the "pixel-identical" gate, because the rebuilt presets use `geo` booleans, offsets and noise.
- **New in the code since this plan:**
  - a `palette` Param type;
  - `more: true` on params;
  - `geo.seed`, `geo.pick`, `geo.cellular` and `geo.withSeed`;
  - the v1 actions `seeds` and `restoreSettings`, and `add` with a seed;
  - the camera and View options saved per project in localStorage, outside the document (DN-4);
  - the snapshot ring (0.14);
  - Pixi loaded lazily by the viewport (0.26);
  - the GIF single-palette path, which keeps frames as PNGs (0.24);
  - the lazy panels with idle prefetch (`src/app/lazy-panels.tsx`, 0.25);
  - the preset picker's thumbnail worker (0.20).

  Steps 1.1, 1.4, 1.7, 1.15 and 1.19 carry them over.
- **A Pixi lesson for the display (1.15).** Pixi 8's `render()` makes whatever it renders a render group, for good. Rendering the board alone, for a snapshot or a pixel read, turned it into one, and the camera was then applied twice (fixed at the Phase 0 gate with `ownPassDone()`). The three-layer display sets render groups on purpose, so every partial render must leave them as they were. `e2e/snapshots.spec.ts` checks it zoomed out.
- **Phase 0's open items are scheduled here:**
  - open a project in ≤ 1 s, measured 2.9–4.1 s (picture cache in 1.14, plus a **staggered sketch start**, new in 1.14);
  - the PixiJS layers of doc L that hit the 10 s setup watchdog when 50 layers boot together (the same staggered start);
  - pan/zoom display frames, measured only on SwiftShader (a real-GPU measurement, new in 1.15);
  - the first-load size (302 KB against an approved 332 KB; see DECISION 1.J);
  - the v1 reducer returning `undefined` for an unknown action (gone with `reduce` in 1.21).
- **Test scope (your call during Phase 0):**
  - each step runs its own tests, plus typecheck and lint, plus the fixture goldens when it touches rendering, saving or the document;
  - the full suites (`npm run gate`: check, goldens, size check, Playwright and perf) run at the phase gate on a clean clone;
  - each step is pushed to `origin main` when it is committed.
- **Speed checks:**
  - the regression floor is at least a tenth of a timing's budget;
  - pan/zoom long frames are measured as a share of display frames;
  - cold start varies about 2× on this machine (0.72–1.40 s for the same code), so a cold-start "regression" is rerun before it is believed.

## Entry conditions

- Phase 0 is signed off (2026-12-15). That means:
  - `npm run check` runs vitest;
  - Playwright, pixelmatch, fast-check and the perf harness (`src/lib/perf.ts` with the WebGL context counter, reference docs S/M/L in `tests/fixtures/reference-docs/`, the `perf/` LoAF specs, the HUD) is in (0.5, 0.12);
  - the d3-zoom camera, the View menu, Present, the lazy panels and the GIF palette fix exist in `src/features/canvas/`.
- `tests/fixtures/projects/` holds v1 projects (0.3), and each has **baseline renders captured by the pre-Phase-1 code** in `tests/fixtures/projects/golden/`. 0.3 stores PNG at frames 0 and 60, at half size, in the vitest spec `tests/golden/old-projects.browser.test.ts`. Step 1.0 adds frames 30 and 119, plus GIF, MP4 (decoded frames), SVG and HTML, and checks the set (after Phase 0).
- The user has said go.

## What exists today (the code this phase changes)

- **`src/lib/document.ts`:**
  - `DocumentState` is `{layers[], groups[], selectedId, artboard, tracks[], duration, loop}`.
  - A `reduce()` handles about 30 `Action` types.
  - Undo stores snapshots: `past`/`future` arrays, `MAX_HISTORY = 200`, and `mergeKey` merging within 600 ms (`MERGE_MS`).
  - `select`, `draft` and `restart` are kept out of history.
  - The whole editor subscribes through `useDocument`.
- **`src/lib/params.ts`:**
  - `analyzeSketch` reads `export const params` into `ParamSpec`: number, boolean, color, select or text, with min, max and step.
  - `mergeValues` and `clampNumber` keep values inside the spec.
- **`src/lib/animation.ts`:**
  - a `Track` is `{layerId, param, keys[]}`;
  - a `Key` is `{id, frame, value, ease: linear|smooth|hold}`;
  - `valueAt` snaps values to the step grid.
- **`src/lib/transform.ts`:** transform keys `@x`, `@y`, `@scale` and `@rotation` share the track table with params.
- **`src/features/project-io/project-file.ts`:**
  - format `gen-art-canvas`, `VERSION = 1`;
  - a `SavedLayer` has id, name, runtime, p5, libraries?, file? or code?, seed, visible, locked, opacity, blend, values, transform?, mask? and group?;
  - groups? and tracks are saved at the top level;
  - `fromProjectFile` repairs what it can.
- **`storage.ts`:**
  - autosave writes `autosave.gac.json` with inline code to OPFS, on the main thread, 800 ms after a change;
  - folder saves write `project.json` plus `sketches/<slug>-<id6>.js`;
  - single-file saves are a download link.
- **Node layers** are Canvas 2D sketches:
  - their code is `nodeLayerCode(graph)` (`NODE_MARKER`);
  - their graph is the JSON string `values.graph`;
  - `nodes.js` `runner()` keys its cache with a per-node signature: type, bypass and `JSON.stringify(n.values)` (plus the runnable code and ports for Code nodes).
- **`src/geo/geo.js`:**
  - `noise()` is our own seeded 3D simplex;
  - booleans and offsets call `globalThis.ClipperLib`, which is loaded through the `clipper` entry in `libraries.json`;
  - `GEO_SCRIPT` inlines `geo.js` and `nodes.js` into sketch workers and exported pages.
- **`src/features/export/encode.ts`:** `runExport` composes on the main thread, quantises GIF frames there, and calls mediabunny's `CanvasSource.add` there.
- **`sketch-viewport.tsx`:** Pixi sprites per layer, and **SVG transform handles**.
- **`sketch.worker.ts:716`:** density is clamped to at least 1.
- **Added by Phase 0** (after Phase 0):
  - `params.ts` has a `palette` type (`{palette: 'chromotome/…'}`, resolved through `src/lib/palettes/`) and reads `more: true`;
  - `geo` has `seed`, `pick`, `cellular` and `withSeed`;
  - `document.ts` has the `seeds` and `restoreSettings` actions, and `add` takes a seed;
  - the camera and View options (checkerboard, ground, outside, HUD) are saved per project in localStorage by `src/features/canvas/view-store.ts`, never in the document;
  - `sketch-viewport.tsx` loads `pixi.js` with `import()`, keeps a snapshot ring (`snapshots.ts`) and blends the layers in their own pass (`AlphaFilter` on `board`);
  - `encode.ts` writes GIFs in one pass, keeping frames as PNGs, with `paletteIndexer`;
  - the code, nodes, timeline and export panels load through `src/app/lazy-panels.tsx`;
  - thumbnails come from `renderFirstFrame` and `encode.worker.ts`, cached in idb-keyval;
  - `scripts/check-bundle.mjs` checks the first-load JS against `perf/bundle-budget.json` (332 KB).

---

## Steps

**The strangler rule.** The v2 document lands first, behind a legacy view (`toLegacy`) and a legacy action bridge. That way every existing panel keeps working while the new parts arrive one at a time. Step 1.21 removes the old paths. Every commit leaves the app working. It runs that step's tests, plus the fixture goldens when it touches rendering, saving or the document; the full suites run at the gate (after Phase 0).

### Step 1.0 — Baselines check
- **Goal:** prove the old-project gate has something to compare against before anything changes.
- **Files:**
  - `tests/fixtures/projects/README.md`, with a list of what each fixture covers;
  - add fixtures if any of these are missing:
    - a node layer using `offset` and `boolean`;
    - a sketch calling `geo.union` and `geo.offset`;
    - a sketch calling `geo.noise`;
    - keyed `@x`/`@rotation` plus keyed params;
    - groups with opacity, and masks (normal and inverted);
    - every blend mode;
    - add-on libraries;
    - a pre-groups/pre-libraries file with missing fields;
    - a folder save with a missing code file;
  - extend `tests/golden/old-projects.browser.test.ts` (0.3; no second spec; after Phase 0 it is a vitest browser test, not a Playwright one): it renders every fixture through the export path at frames 0, 30, 60 and 119 and in every format, and compares with pixelmatch (threshold 0, `includeAA: true`) against `tests/fixtures/projects/golden/`. Goldens stay at half size;
  - also covered (after Phase 0): a palette param, a `more` param, the 13 preset goldens, and the repeat check (`*.slow.browser.test.ts`); all four run in `npm run test:golden`;
  - the new goldens are written with `npm run fixtures:update` on the pre-Phase-1 code, with the reason in the commit.
- **Tests:** the spec passes on the current `main`.
- **Done when:** every fixture has stored baselines, and `npm run test:golden` is green.
- **Commit:** `test: fixture baselines for the phase 1 gate`

### Step 1.1 — Document v2 types and schema
- **Goal:** define Document v2 as types plus a zod schema. Nothing uses it yet.
- **Files (new):** `src/features/document/types.ts`, `meta.ts`, `schema.ts`, `ids.ts`, `paths.ts` (Param paths).
- **Uses:** `zod@^4.6.7` (≥ 4.6.6, imported as `zod/mini`).
- **Details (types):**

```ts
type Id = string;                        // objects keep v1 ids; new ones `o-<time36>-<seq36>`
type ParamValue = number | boolean | string | [number, number];   // point added for Phase 2

interface DocumentV2 {
  format: 'gen-art-canvas'; version: 2;
  name: string;
  artboard: 'auto' | { width: number; height: number };
  duration: number; loop: boolean;                  // frames at 60 fps, as v1
  root: Id[];                                       // top-level order, bottom → top
  objects: Record<Id, DocObject>;                   // flat map; groups list children
  assets: Record<string, AssetRef>;                 // key = sha256 hex
  markers: Marker[];                                // empty until Phase 5 (5.16 fills in `Marker`)
}

interface ObjectBase {
  id: Id; name: string; kind: ObjectKind;
  visible: boolean;           // eye: drawn
  computed: boolean;          // check: computed (UI in Phase 7; default true)
  locked: boolean;
  opacity: Param<number>; blend: BlendMode;
  transform: { x: Param<number>; y: Param<number>; scale: Param<number>; rotation: Param<number>;
               scaleX: Param<number>; scaleY: Param<number>; // default 1, multiplied with scale; negative = flip
                                                             // (added in consistency pass: Phase 2 resize, flip, 2c)
               anchorX: number; anchorY: number };           // anchor never animated (as v1); it is the pivot
  mask: 'off' | 'mask' | 'inverted';                         // v1 semantics: masks the object below
  seed: number;
  modifiers: Modifier[];                                     // [] until Phase 4
  ui?: { collapsed?: boolean };
}
type ObjectKind = 'sketch' | 'generator' | 'shape' | 'group';   // text, image added in their phases

interface SketchObject extends ObjectBase { kind: 'sketch';
  runtime: 'p5' | 'canvas' | 'pixi'; p5: '1' | '2' | 'q5'; libraries: string[];
  code: string; params: Record<string, Param> }
interface GeneratorObject extends ObjectBase { kind: 'generator';
  graph: GraphDef;            // structured, no longer a JSON string
  noise: 1 | 2;               // 1 = frozen geo.noise (migrated), 2 = FastNoiseLite (new)
  libraries: string[]; params: Record<string, Param> }       // exposed inputs
interface ShapeObject extends ObjectBase { kind: 'shape';
  source: { kind: 'path'; paths: PathData[] };               // primitives join in Phase 2
  style: StyleStack }
interface GroupObject extends ObjectBase { kind: 'group';
  children: Id[]; isolate: boolean }                         // migrated groups: false (pass-through)

interface Param<V extends ParamValue = ParamValue> {
  value: V;                     // the fixed value
  main: Controller;             // exactly one main controller
  keys?: Key<V>[];              // kept, switched off, when main is not 'keys' (keys never lost)
  extras: Extra[];              // ≤ 3, applied in order on top of main (D1)
}
type Controller = { kind: 'fixed' } | { kind: 'keys' }
  | { kind: 'link'; from: ParamPath; map?: { in: [number, number]; out: [number, number] };
      curve?: CurveRef; fallback?: number }   // minimal Link (from + map) in 4.17; curve, fallback in Phase 5 (map? added in consistency pass)
  | { kind: 'behaviour'; type: string; settings: Record<string, ParamValue> } // Phase 5 (5.2 widens settings to Param, fixed or keys only, D-5a)
  | { kind: 'formula'; source: string } | { kind: 'code'; source: string };   // Phase 5
type Extra = { id: string; kind: 'noise' | 'loop' | 'steps' | 'limit'; on: boolean;
               settings: Record<string, ParamValue> };
interface Key<V> { id: string; frame: number; value: V; ease: 'linear' | 'smooth' | 'hold' }

interface StyleStack {
  items: StyleItem[];                       // bottom → top
  fillRule: 'nonzero' | 'evenodd';
  opacity: Param<number>; blend: BlendMode; effects: [];     // effects in Phase 6
}
type StyleItem = FillItem | StrokeItem;
interface ItemBase { id: string; on: boolean; paint: Paint; opacity: Param<number>; blend: BlendMode;
  clip: 'none' | 'inside' | 'outside'; feather: Param<number>; offset: { x: Param<number>; y: Param<number> } }
interface FillItem extends ItemBase { type: 'fill' }
interface StrokeItem extends ItemBase { type: 'stroke'; width: Param<number>;
  cap: 'butt' | 'round' | 'square'; join: 'miter' | 'round' | 'bevel'; miterLimit: number;
  dash: { array: number[]; offset: Param<number>; alignToCorners: boolean } | null;
  profile: WidthProfile | null; align: 'center' | 'inside' | 'outside'; paintAlong: boolean }
type Paint = { kind: 'solid'; color: Param<string> }
  | { kind: 'linear' | 'radial' | 'conic'; stops: GradientStop[]; from: [number, number]; to: [number, number];
      spread: 'pad' | 'repeat' | 'reflect'; space: 'srgb' | 'oklab' };

type ObjectRef = { ref: Id };             // references: modifier inputs (Phase 4/7) store ids, never copies
interface Modifier { id: string; kind: string; on: boolean; params: Record<string, Param>;
                     inputs: Record<string, ObjectRef | null> }
type ParamPath = string;   // 'o1/params/count', 'o1/transform/x', 'o1/style/<itemId>/width'; 'exposed/<id>' from 4.17
// (consistency pass) CurveRef = Curve | { asset: Id }   (Curve type in src/lib/curve.ts, 4.4; shared assets 5.13)
// (consistency pass) WidthProfile = { t: number; left: number; right: number }[]   (filled in by 6.15)
interface AssetRef { hash: string; name: string; mime: string; bytes: number }
```

- **Tracks** are not stored separately: see DECISION 1.D. `selectTracks(doc)` derives the timeline's list from every Param that has keys.
- **Param metadata (`meta.ts`, D5).** Metadata is never saved. It comes from the source: the sketch's declared params, the node type, or the built-in kind registry.

```ts
interface ParamMeta {
  key: string; label: string; type: 'number' | 'boolean' | 'color' | 'select' | 'text' | 'point' | 'palette';  // palette: after Phase 0 (0.18), never keyed
  default: ParamValue;
  unit?: 'length' | 'angle' | 'count' | 'percent' | 'time';
  range?: [number, number];          // hard: typing clamps here
  softRange?: [number, number];      // slider span; typing can go past it, up to range
  step?: number; exponential?: boolean; options?: string[];
  group?: string; description?: string;
  varyPerCopy?: boolean;             // "vary per copy" allowed (Phase 5 uses it)
  tier: 'core' | 'more';             // 19 §3.4: ≤ 5 core rows per section
  visibleWhen?: { key: string; equals: ParamValue[] };
  animatable: boolean;
}
```

- **The schema (`schema.ts`):**
  - mirrors the types;
  - caps strings at 1 MB, names at 120 characters, `objects` at 200,000 entries and `extras` at 3;
  - rejects non-finite numbers.
- **Tests:**
  - a fast-check arbitrary of `DocumentV2` gives schema round-trip identity;
  - an oversized collection is rejected;
  - `extras.length > 3` is rejected.
- **Done when:** types and schema compile and the tests pass.
- **Commit:** `feat: document v2 types, param metadata and schema`

### Step 1.2 — Migration v1 → v2, and the legacy view
- **Goal:** open any v1 file as a v2 document, exactly, and project v2 back to the v1 `DocumentState` that today's panels use.
- **Files (new):**
  - `src/features/document/migrate.ts`: `migrateV1(raw, readCode): {doc, problems}`, keeping every repair rule of `fromProjectFile`;
  - `src/features/document/legacy-view.ts`: `toLegacy(doc, session): DocumentState`, memoised per object so unchanged objects keep identity;
  - `src/features/document/session.ts`: the non-document state, `{selectedId, drafts, runnable, specs, problems, runCounters}` per object.
- **Migration rules (exact):**
  1. **Version check.** A missing format raises the same error as today; `version > 2` raises "saved by a newer version".
  2. **Kind.** A layer whose code starts with `NODE_MARKER` becomes a **Generator**:
     - `graph = JSON.parse(values.graph)`; if that fails, the graph is `EMPTY_GRAPH` and a problem is recorded;
     - `noise: 1`;
     - `params` holds the exposed values, without `graph`.

     Every other layer becomes a **Sketch** with the same runtime, p5 and libraries (`normalizeLibraries`), and code inline or read from `file`.
  3. **Kept as they are:** id, name (≤ 120), seed (rounded, ≥ 0), visible, locked, blend (unknown → normal) and mask.
  4. **Opacity** becomes `Param{value: clamp01, main: fixed}`.
  5. **Transform:** `readTransform` (same clamps), with x, y, scale and rotation as Params and the anchor kept plain; `scaleX` and `scaleY` are fixed at 1 (added in consistency pass).
  6. **Values:**
     - `analyzeSketch(code)` builds the specs, which go into the session (not the document);
     - `mergeValues(specs, values)` sets `params[key].value`;
     - values with no spec are dropped, as today.
  7. **Tracks:**
     - a track `(layerId, '@x' | '@y' | '@scale' | '@rotation')` puts its keys on `transform.<k>`;
     - any other track puts them on `params[param]`;
     - key id, frame (rounded, ≥ 0), value and ease (unknown → smooth) are kept;
     - keys are sorted;
     - `main = {kind: 'keys'}` exactly when there are keys, which is v1's rule (`track.keys.length > 0` means animated);
     - tracks for unknown layers or params are dropped, as today.
  8. **Groups:**
     - each v1 group becomes a **Group** object with `isolate: false`, `children` in layer order, `opacity` as a Param, and `ui.collapsed`;
     - after `tidyLayers`, the group takes the root position of its topmost layer;
     - a layer naming an unknown group gets a group made, as today.
  9. **Document fields:** artboard, duration (1..36000) and loop are kept. `selectedId` goes to the session as the top object.
- **The legacy view:**
  - `toLegacy` rebuilds `layers[]`, `groups[]` and `tracks[]` in v1 order, so that `stackOf`, `editable`, the host pool, the export and every panel work unchanged;
  - `@`-keys come back from transform keys;
  - `values.graph` is re-serialised for Generators, and their code is `nodeLayerCode(graph)`.
- **Tests (vitest):**
  - for every fixture, `toLegacy(migrateV1(f))` deep-equals today's `fromProjectFile(f).doc`, apart from `run: 0` and the session fields;
  - a fast-check arbitrary of v1 `DocumentState` gives the same equality through `toProjectFile`;
  - a missing code file gives the same problem text as today.
- **Done when:** every fixture round-trips with zero differences.
- **Commit:** `feat: migrate v1 projects to document v2 with a legacy view`

### Step 1.3 — v2 store, Immer patches and history
- **Goal:** a store whose reducers are Immer recipes. Each change yields forward and inverse patches, and history is built on those patches.
- **Files (new):** `src/features/document/store.ts`, `history.ts`, `ops.ts` (recipes such as `setParamValue`, `setKey`, `moveObject` and the rest).
- **Uses:** `immer@^11.2.14`, with `enablePatches()` and `setAutoFreeze(import.meta.env.DEV)`.
- **Details:**
  - **The store API:**
    - `getState()`, `subscribe(fn)`;
    - `apply(recipe, {mergeKey?, history?: true | false})`;
    - `gesture(id)` → `{update(recipe), commit(), cancel()}`;
    - `undo()`, `redo()`, `onPatches(fn)`, `getHistory()`;
    - (added in consistency pass, for Phase 2's Undo History panel, 2.17) `apply` and `gesture` take an optional `label`, stored on the history entry; `getHistory()` returns `{entries: {label, at}[], index}`; `jumpTo(index)` undoes or redoes to that entry in one call.
  - **Patches are applied only from our own recipes and our own history. They never come from files** (file content is parsed by zod and loaded whole).
  - **Gestures (D8):**
    - `gesture.update` re-runs `produceWithPatches(base, recipe)` from the state when the gesture began, every frame;
    - `commit` stores one entry: `{forward, inverse}` from the base to the final state;
    - a commit with no net patches stores nothing;
    - `cancel` (Esc) restores the base and stores nothing.
  - **Merging (Godot MERGE_ENDS):**
    - a non-gesture change merges with the top entry when its `mergeKey` matches and less than 600 ms have passed (added in consistency pass: `apply` takes an optional `mergeWindowMs`, default 600, so Phase 2's nudge can use its own window);
    - the merged entry keeps the first inverse and the latest forward;
    - patch lists are compacted by path: forward keeps the last `replace` per path, inverse keeps the first.
  - **Merge keys** are carried over from v1's `mergeKey`, now by Param path:
    - `param:<path>`;
    - `set:<id>:<fields>`;
    - `transform:<id>:<fields>`;
    - `group:<id>:<fields>`;
    - `moveKey:<keyId>`;
    - `duration`;
    - `graph:<id>:<merge>`.
  - **Not in history:** the session (selection, drafts, restart), the camera (V9), hover, transport time and `ui.collapsed` (see DECISION 1.H).
  - **Caps:** 500 entries **or** 64 MB of estimated patch size (`JSON.stringify(patches).length × 2`, summed incrementally). The oldest entries drop.
  - **Undo:**
    - it keeps the current selection while that object exists;
    - `load` clears history;
    - `revision` is bumped as in v1, for the dirty flag.
  - **Patch feed:** every state change (apply, gesture frame, undo, redo, load) emits `{docVersion, patches}` to `onPatches` listeners. A load emits `{snapshot}`.
- **Tests:**
  - **gestures:** 100 updates then commit makes one entry, and undo restores the exact base; cancel leaves no entry; a zero-move gesture leaves no entry;
  - **merging:** two `param:` changes 500 ms apart make one entry, and 700 ms apart make two;
  - **caps:** 501 entries keep 500, and a 70 MB synthetic history drops the oldest;
  - **fast-check:** a random sequence of ops followed by undo-all returns the initial state, and redo-all returns the final state.
- **Done when:** the tests pass. Nothing is wired to the app yet.
- **Commit:** `feat: document store with immer patches and gesture history`

### Step 1.4 — The legacy action bridge, and switching the app to the v2 store
- **Goal:** the app runs on the v2 store, with unchanged panels.
- **Files:**
  - new `src/features/document/legacy-actions.ts`: maps every v1 `Action` to v2 recipes and their mergeKey, including Phase 0's `seeds` (one undo step per roll), `restoreSettings` (one step for every layer) and `add` with a seed (after Phase 0);
  - `src/app/app.tsx`:
    - creates the v2 store and the session;
    - `useDocument` now returns `toLegacy(...)`;
    - `dispatch` goes through the bridge;
    - `load` migrates;
  - `src/lib/document.ts`: keeps `reduce` only as the test oracle (marked `@deprecated`).
- **Details:**
  - `select`, `draft`, `run` and `restart` write to the session;
  - `run` also writes `code`, params and keys to the document, as one history entry, matching v1's track pruning;
  - `graph` writes the structured graph;
  - an exposure change regenerates the Generator's params from `nodeLayerCode`, as v1 does.
- **Tests:**
  - **fast-check oracle:** random v1 action sequences applied to `reduce` and to bridge + `toLegacy` give deep-equal states, and the same `canUndo` and `canRedo` after the same undo and redo calls;
  - the existing e2e tests pass;
  - the fixture pixel spec is green.
- **Done when:** the app behaves exactly as before, on the new store.
- **Commit:** `refactor: run the editor on the document v2 store`

### Step 1.5 — Slice subscriptions, one dispatch per frame, direct writes
- **Goal:** panels re-render only for their own slice, and per-frame values bypass React (AC §1).
- **Files:**
  - new `src/features/document/use-doc.ts`: `useDoc(store, selector, isEqual = Object.is)` on `useSyncExternalStoreWithSelector`;
  - new `src/features/document/frame-dispatch.ts`: an rAF coalescer, `schedule(key, recipe)`, so the latest recipe per key runs once per frame;
  - `app.tsx`: `Editor` stops subscribing to the whole document;
  - `layer-list.tsx`, `inspector.tsx`, `timeline.tsx`, `node-editor.tsx`, `status-bar.tsx`, `project-bar.tsx`: each selects its own slice;
  - `memo()` at the 5 hot boundaries: layer row, inspector section, inspector row, graph node and edge, and the timeline lane canvas.
- **Uses:** `use-sync-external-store@^1` (shim/with-selector entry).
- **Details:**
  - slider and number scrubs write the field text and the canvas through refs in the same frame, and dispatch once per rAF through `frame-dispatch`;
  - the playhead stays outside React, as today;
  - (added in consistency pass, 19 §3.2 "`yieldToMain` in long loops") `src/lib/idle.ts` (0.25) gains `yieldToMain()` (`scheduler.yield` when present, otherwise a `MessageChannel` post); long main-thread loops (migrating a large file, building layer rows, the legacy view on doc L) call it at least every 8 ms. Test: no task > 50 ms while opening doc L.
- **Tests:**
  - **React Profiler e2e:** scrubbing a param for 2 s renders only the row and the canvas host, never `Editor` or the layer list;
  - **perf:** param scrub at 60 fps on doc M, with ≤ 8 ms main-thread time per frame and 4× CPU slow-down on the interface rows;
  - selecting a layer updates every view in ≤ 100 ms.
- **Done when:** the budgets pass and the fixture spec is green.
- **Commit:** `perf: panels subscribe to their own document slice`

### Step 1.6 — Project files v2, open and save, assets as files
- **Goal:** save v2, open v1 or v2, use browser-fs-access for single files, and keep assets as hashed files.
- **Files:**
  - new `src/features/document/project-v2.ts`: `toProjectV2(doc, {inline})` and `fromProject(raw, readCode)`, which dispatches on `version`: 1 → `migrateV1`, 2 → `schema.parse`;
  - new `src/features/project-io/assets.ts`: `putAsset(blob) → hash` (SHA-256 via `crypto.subtle`), `getAsset(hash)`, folder/OPFS layout `assets/<hash>.<ext>`;
  - `storage.ts`: uses `project-v2`; single-file save and open use browser-fs-access `fileSave` and `fileOpen` (download/input fallback built in); folder saves stay on `showDirectoryPicker`;
  - `project-file.ts`: becomes the v1 *reader* only (its writer is removed in 1.21).
- **Uses:** `browser-fs-access@^0.39.0` (Apache-2.0: add NOTICE to `public/licences.html` via `src/lib/licences.json`).
- **The v2 folder layout:**
  - `project.json` (`version: 2`, pretty-printed, code by `file` path);
  - `sketches/<slug>-<id6>.js` for Sketch code;
  - `assets/<sha256>.<ext>`.

  A single-file save inlines code; assets are never base64 inside JSON. A single-file save with assets offers a folder instead, and a zip arrives in Phase 6.
- **Tests:**
  - every v1 fixture opens, saves as v2 and re-opens deep-equal;
  - v2 round-trips;
  - a v3 file is refused with the message;
  - zod rejects a 300,000-object file quickly (≤ 200 ms);
  - an asset hash is stable, and the same blob is stored once.
- **Done when:** Ctrl+S writes v2, every fixture opens, and the fixture spec is green.
- **Commit:** `feat: save and open document v2 with assets as files`

### Step 1.7 — Param metadata from code, and one shared resolver
- **Goal:**
  - Godot-style hints from sketch code;
  - one pure function resolves any Param at frame t, in the D1 order: time extras, then the main controller, then value extras, then the range clamp and step (consistency pass: matches phase-5's contract);
  - the host pool uses that function.
- **Files:**
  - `src/lib/params.ts`: `specFor` also reads `softMin`, `softMax`, `unit`, `exp`, `group`, `description`, `more` (tier) and `varyPerCopy`, and maps `ParamSpec → ParamMeta`;
  - new `src/features/document/resolve.ts`: `resolveParam(param, meta, ctx)`, where `ctx` is the 1.12 copy context `{frame, t, seed, i, n, copyId}` plus `objectId` (consistency pass); the controller dispatch table accepts registered entries, so Phases 4 and 5 add kinds without editing it;
  - new `src/features/document/meta-registry.ts`: metadata for transform, opacity and style fields (tier core/more);
  - `src/features/sketch-host/host-pool.ts` and `render-frames.ts`: use `resolveObjectParams` and `resolveTransform` instead of `paramsAt` and `transformAt`;
  - (checked against the code after Phase 0) also `render-svg.ts`, `features/export/html-page.ts` (it precomputes every frame's values and transforms into the exported page) and the inspector's key display (`inspector.tsx`, `app.tsx`); `host.ts` keeps its `paramsAt` option name, fed by the resolver.
- **Details:**
  - `keys` uses `valueAt` unchanged: same easing and step snapping, so pixels are identical;
  - main `fixed` returns `value`;
  - other controllers and extras exist only as the dispatch table, where unknown kinds return the fixed value and report "comes in Phase 5";
  - Param metadata marks core and More rows (19 §3.4);
  - min/max from code stay hard (`range`), so migrated clamps are unchanged;
  - the soft range defaults to the range.
- **Tests:**
  - for every fixture and frames 0..duration step 7, `resolve` equals `paramsAt` and `transformAt`;
  - `{value: 5, softMin: 0, softMax: 10, min: -100, max: 100}` parses;
  - `more: true` gives tier `more`;
  - (after Phase 0) a palette Param resolves to its palette object, is never keyed, and a saved palette from a lazy library survives (as `mergeValues` does today).
- **Done when:** the host pool runs only on `resolve.ts`, and the fixture spec is green.
- **Commit:** `feat: param metadata hints and one shared param resolver`

### Step 1.8 — The path model and the flattener
- **Goal:** the shape data every tool uses: permanent point ids, point modes and relative handles.
- **Files (new):** `src/features/geometry/path.ts`, `flatten.ts`, `pack.ts`, `geometry.d.ts` (local types for adaptive-bezier-curve).
- **Uses:** `adaptive-bezier-curve@1.0.3` (BSD-3 AGG notice to the licence page; if CJS gets in the way in the worker, vendor `function.js` into `src/vendor-ports/adaptive-bezier-curve/` with its notice).
- **Details:**

```ts
interface PathPoint { id: number; x: number; y: number;
  in: [number, number] | null; out: [number, number] | null;     // relative to the point
  mode: 'corner' | 'smooth' | 'symmetric' | 'auto' }
interface PathData { id: string; closed: boolean; nextId: number;
  chunks: PathPoint[][] }        // ≤ 256 points each, so one Immer edit copies one chunk (AC §5)
```

  - **Helpers:** `points(path)`, `insertAfter` (new id from `nextId`, existing ids untouched), `removePoint` (never renumbers) and `setMode`, which applies the mode rules:
    - smooth keeps the handles collinear;
    - symmetric mirrors them;
    - auto computes the handles from the neighbours (Catmull-Rom tangents / 3; consistency pass: use the same formula as 3.1's auto handles, `unit((lenPrev/lenNext)·vNext − vPrev)` with each handle 1/3 of its neighbour distance, so the two never disagree);
    - dragging a handle on an auto point turns it into smooth.
  - **Converters:**
    - to absolute cubic segments;
    - to Paper `SegmentValues` (relative handles);
    - to `Path2D`;
    - to SmoothGraphics commands;
    - to flattened polylines.
  - **Flattener:**
    - tolerance = `0.25 / (zoom × dpr)`, rounded **down to a power of two** (the zoom bucket);
    - export uses a fixed 0.1 px at the export scale.
  - **Packed geometry** (`pack.ts`) for worker transfer:
    - `{cmd: Uint8Array (0 move, 1 cubic, 2 close), xy: Float32Array, pathStart: Uint32Array, objectIndex: Uint32Array}`;
    - transferred, never cloned.
- **Tests:**
  - fast-check: insert then delete restores ids and coordinates;
  - ids are never reused;
  - a mode change keeps the point position;
  - the flattener error stays ≤ tolerance (sampled);
  - the zoom bucket is identical within a 2× zoom band;
  - a pack/unpack round trip is exact to float32.
- **Done when:** the tests pass.
- **Commit:** `feat: path model with permanent point ids and zoom-aware flattening`

### Step 1.9 — The geometry kernel wrapper and the awkward-shapes collection
- **Goal:** one `GeometryKernel` API over the picked libraries, with the S12 guard.
- **Files (new):**
  - `src/features/geometry/kernel.ts`, `kernel.test.ts`, `scene-index.ts` (rbush scene index; called `scene-index.ts` rather than `index.ts` since the consistency pass, so `index.ts` stays free for a barrel; step 2.5 extends it);
  - `tests/fixtures/shapes/awkward.ts`: overlapping circles, coincident edges, touching corners, a self-crossing star, a ring with a hole, a near-degenerate sliver, a glyph-like "B" outline and a jittery pencil stroke; about 20 cases, kept small (16 §8).
- **Uses:**
  - `paper@1.0.0-rc.1` (exact; `paper/boolean`, `paper/offset`, `paper/smoothing` only, plus Paper's curve fitter (`PathFitter` / `simplify` fit), which 3.2 and 6.3 use; added in consistency pass);
  - dev `paper-legacy: npm:paper@0.12.18`, for comparison only;
  - `clipper2-ts@3.0.0` (exact);
  - `bezier-js@^6.1.4`;
  - `rbush@^4.0.1`;
  - `earcut@^3` (already through Pixi; import directly).
- **The API:**

```ts
interface GeometryKernel {
  boolean(op: 'unite' | 'subtract' | 'intersect' | 'exclude', a: PathData[], b: PathData[],
          fillRule: FillRule): { paths: PathData[]; approximated: boolean };
  offset(paths: PathData[], d: number, o: { join; miterLimit }): KernelResult;
  outline(paths: PathData[], o: { width; cap; join; miterLimit; dash?; profile? }): KernelResult;
  simplify(paths: PathData[], tolerance: number): PathData[];
  polyBoolean(op, a: Float64Array[], b: Float64Array[], rule): Float64Array[];  // clipper2, generative work
  polyOffset(polys, d, join, end, miterLimit, arcTolerance): Float64Array[];
  area(paths): number; bounds(paths): Rect;
  nearest(path, pt): { t: number; seg: number; d: number };                  // bezier-js project()
  contains(paths, pt, rule): boolean;                                         // winding count over flattened segments
}
class SceneIndex { load(items); update(id, bbox); remove(id); search(rect): Id[] }   // rbush
```

- **The guard (S12):** after every Paper boolean, offset or outline:
  1. every number must be finite;
  2. the area must make sense against Clipper2 on flattened copies:
     - union ≥ max(operand), ≤ sum;
     - intersect ≤ min;
     - subtract ≤ a;
     - relative tolerance 1e-3.

  If the guard fails or Paper throws, Clipper2 runs on the flattened curves, `simplify` refits the result, and it is returned with `approximated: true`. PathKit is not added (16 §8 cut).
- **Tests:**
  - every awkward shape × every op passes the guard or is approximated, and none throws;
  - **rc.1 vs 0.12.18:** areas agree within 1e-3, and any disagreement is recorded in the test snapshot for review;
  - a fast-check of random rectangles and circles: union area = inclusion-exclusion within 1e-3;
  - `contains` agrees with `OffscreenCanvasRenderingContext2D.isPointInPath` on 10,000 random points (browser mode).
- **Done when:** the tests pass and the bundle report shows the kernel lands only in the worker chunk.
- **Commit:** `feat: geometry kernel over paper, clipper2 and bezier-js with a result guard`

### Step 1.10 — clipper-lib → clipper2-ts, behind a test gate
- **Goal:** `geo.union`, `difference`, `intersection`, `xor`, `offset` and `outline`, plus the `offset` and `boolean` nodes, run on Clipper2. clipper-lib is removed only after the gate passes.
- **Files:**
  - `scripts/vendor.mjs`: builds `public/vendor/clipper2-ts@3.0.0/clipper2.iife.js` (Vite `build()` library mode, `format: 'iife'`, `name: 'Clipper2'`). Sketch workers need a classic script;
  - `src/lib/libraries.json`: the `clipper` entry now points at that file (`global: "Clipper2"`, licence BSL-1.0), keeping id `clipper` so saved `libraries: ['clipper']` keep working;
  - `src/geo/geo.js`: a `clip` adapter that uses `globalThis.Clipper2` (`Union64`/`Difference64`/… on `Paths64` with the same ×1000 integer scale, `InflatePaths` with the same join/end mapping and `arcTolerance = 0.25 × 1000`), and falls back to `ClipperLib` while both exist;
  - `src/geo/geo.d.ts`: unchanged API.
- **Gate (before removal):**
  - `src/geo/clipper-parity.test.ts` runs both libraries on the awkward polygons, plus 500 fast-check polygon sets, for every op and join. Each result must match within 1e-6 relative on:
    - area;
    - ring count;
    - holes;
    - bounding box;
  - the fixture pixel spec passes at threshold 0. Any residual pixel difference goes to the approved-differences list for your sign-off (see DECISION 1.B);
  - (after Phase 0) the preset goldens and the repeat check pass too: Offset rings (`geo.offset`), Voronoi stained glass (`geo.inset`) and the boolean nodes use Clipper.
- **Then (second commit):**
  - remove `clipper-lib` from `dependencies`;
  - remove the `ClipperLib` branch in `geo.js`;
  - update `libraries.json`, the licence page and the `detect` regex;
  - follow DECISION 1.B for sketches that call `ClipperLib.` directly.
- **Done when:** parity and pixel gates pass, and no `ClipperLib` import is left in app code.
- **Commits:** `feat: geo booleans and offsets on clipper2-ts`, then `chore: remove clipper-lib`

### Step 1.11 — The noise swap
- **Goal:**
  - FastNoiseLite for the engine's noise, and simplex-noise 4D for looping noise;
  - old documents keep their exact pixels (DECISION 1.A).
- **Files:**
  - new `src/features/geometry/noise.ts`:
    - `createNoise(seed)` → `{noise2, noise3, fractal(opts), cellular, warp}` on FastNoiseLite;
    - `loopNoise(x, y, t, period)` = simplex 4D on the circle `(cos 2πt/period, sin 2πt/period)`;
    - the simplex seed comes from our mulberry32;
  - `src/geo/source.ts`: inlines `fastnoise-lite/FastNoiseLite.js?raw` (with `export default` stripped) into `GEO_SCRIPT`, so sketch workers and exported pages have it;
  - `src/nodes/nodes.js`: `createNodes(geo, {noise})`; the noise nodes (flow-lines, contours, noise-displace, noise-value) call `noise.noise3`; `noise` is `geo.noise` when the Generator's `noise === 1`, and the FastNoiseLite source when it is 2;
  - `geo.noise` stays byte-for-byte as it is (a public sketch API), and `geo.fnl(seed)` is added for sketches;
  - `package.json`: add `fastnoise-lite@1.1.1`; move `simplex-noise` to dependencies; add a local `.d.ts`.
- **Tests:**
  - noise v2 is deterministic per seed;
  - `loopNoise(t)` equals `loopNoise(t + period)` exactly;
  - migrated Generators render pixel-identical (fixture spec), and the preset goldens are unchanged (Flow lines, Contour map, Joy-division lines and Noise grid call `geo.noise`; after Phase 0);
  - a new Generator uses v2.
- **Done when:** the fixture spec is green.
- **Commit:** `feat: fastnoise-lite and looping simplex noise in the engine`

### Step 1.12 — The evaluator core (pure, testable without a worker)
- **Goal:** the engine that computes objects for frame t: demand, stage versions, copy context, cancellation and timings.
- **Files (new):** `src/features/evaluator/core.ts`, `replica.ts`, `versions.ts`, `demand.ts`, `checkpoint.ts`; `src/features/document/order.ts` (in the core document folder since the consistency pass, because `ops.ts` calls `canReference` and core may not import the evaluator). Changed: `src/nodes/nodes.js` `runner()`.
- **Details:**
  - **Replica.** It holds a `DocumentV2` and `applyPatches(patches)` (Immer `applyPatches`, our patches only). Every patch path bumps the **global version counter** for the stage it touches:
    - `source`, `modifiers`, `style`, `transform` or `meta` per object;
    - a Param's stage is the stage of its owner.
  - **Stages per object:** geometry (source → modifiers), styled (style compile) and placed (transform). Each stage result holds `{version, value, bounds}`.
    - A stage reruns only when an input version changes, or when it is **timeful** (a Param in it has `main ≠ fixed`) and the frame changes.
    - A recomputed result equal to the old one (same packed bytes) **keeps its version**, so downstream stays cached.
  - **runner().** It keeps its structure, but signatures use per-node `version` numbers instead of the `JSON.stringify(n.values)` signature (Code nodes keep their runnable code and ports in it). Cache semantics are unchanged; the 07 node tests and the fixture pixels prove it.
  - **Demand** (`demand(frame, view)`) is the union of:
    - drawn objects (eye on along the ancestors, opacity > 0) whose last bounds intersect the view expanded by 25%;
    - what they reference, transitively (`order.ts`);
    - open previews;
    - export, which demands every drawn object.

    Objects that are off-screen and timeful run **geometry only**, with no style, raster or effects. Hidden but referenced objects also run geometry only.
  - **References** (`order.ts`): a topological order over `ObjectRef` and `link` paths. `canReference(doc, from, to)` refuses cycles when connecting, and this is used by ops.
  - **Copy context:**
    - `ctx = {frame, t, seed, i, n, copyId}`;
    - Phase 1 always has `n = 1`;
    - `copySeed = hash32(docSeed, objectId, copyId, frame)`;
    - the identity scheme is fixed now: `copyId` is the stable id, falling back to the index.
  - **Cancellation:**
    - `ctx.checkpoint()` yields every 8 ms (`scheduler.yield` when present, otherwise a `MessageChannel` post);
    - if a newer `gen` has been noted, it throws `Superseded`;
    - completed stage results are kept.
  - **Timings:** a `ms` per object per stage, collected with `performance.now()`.
  - **Shuffle flag:** `evaluate({..., shuffle: seed})` permutes:
    - object order within each dependency level;
    - node order among independent nodes;
    - `Object.keys` iteration over params.

    Results must be identical.
- **Tests:**
  - changing a style Param reruns styled only, never geometry (asserted by run counters);
  - an equal recompute keeps the version;
  - an off-screen animated object runs geometry and skips style;
  - a cycle is refused;
  - `Superseded` after a newer gen keeps the finished stages;
  - **order-shuffle:** 20 seeds over every fixture and the S/M docs give byte-identical outputs.
- **Done when:** the tests pass.
- **Commit:** `feat: evaluator core with demand, stage versions and cancellation`

### Step 1.13 — Style compile skeleton
- **Goal:** turn strokes that renderers cannot draw identically into plain filled outlines, so preview equals export by construction (17 §3).
- **Files (new):** `src/features/style/compile.ts`, `compile.test.ts`.
- **Details:**
  - `compileStyle(geometry, style, ctx) → CompiledItem[]`, where each item is `{kind: 'fill' | 'stroke', paths: Packed, paint: ResolvedPaint, opacity, blend, fillRule}`;
  - a solid fill or a plain stroke passes through;
  - **a dashed stroke** becomes `kernel.outline` with `dash` as a **fill**;
  - **variable width** (`profile`) becomes `outline` with the profile as a fill;
  - **a gradient along the stroke** becomes 64 outline slices, each with its sampled colour;
  - clip, feather and offset are carried as fields (drawn in Phase 6);
  - items that are off are never pulled (AB §1).
- **Tests:**
  - a dashed circle compiles to fills whose area = dash coverage × perimeter × width (±1%);
  - a compiled stroke drawn by Canvas 2D matches the same stroke drawn by Pixi within pixelmatch 0.1 (browser mode).
- **Done when:** the tests pass.
- **Commit:** `feat: style compile step skeleton`

### Step 1.14 — Evaluator worker, mailbox and picture cache
- **Goal:** the evaluator runs in its worker, the main thread talks to it through a latest-wins mailbox, and settled vector art comes back as bitmaps.
- **Files (new):**
  - `src/features/evaluator/evaluator.worker.ts` (module worker);
  - `client.ts` (mailbox);
  - `protocol.ts`;
  - `settled.ts` (Canvas 2D rasteriser);
  - `src/features/canvas/picture-cache.ts`;
  - a dev-only command, "Add test shape" (DECISION 1.G);
  - (added in consistency pass; 0.5 says "Phase 1 regenerates them") `scripts/make-reference-docs.mjs` now writes `tests/fixtures/reference-docs/{s,m,l}.json` as v2 documents with AB's object counts (Shape objects alongside the Phase 0 sketch layers), and `perf/baselines.json` is re-recorded once with the reason in the commit.
- **Uses:** `comlink@^4.4.2` (Apache-2.0 NOTICE on the licence page).
- **The protocol** (comlink, one batched call per frame):

```ts
interface EvaluatorApi {
  open(snap: DocumentV2, o: { docVersion: number; shuffle?: number }): Promise<void>;
  patch(b: { docVersion: number; patches: Patch[] }[]): void;        // batched per frame
  supersede(gen: number): void;                                      // tiny note; makes checkpoints throw
  evaluate(r: EvalRequest): Promise<EvalResult>;
  // added later in this phase: autosave(), load()
}
interface EvalRequest { gen: number; docVersion: number; frame: number; quality: 'draft' | 'final';
  view: { rect: Rect; zoom: number; dpr: number; density: number };   // world rect on screen
  live: Id[];                     // hole-punched: excluded from settled art, geometry returned
  previews: Id[] }
interface EvalResult { gen: number; docVersion: number; frame: number; superseded?: true;
  runs: { key: string; below: Id; above: Id; rect: Rect; scale: number; bitmap: ImageBitmap }[];
  live: { id: Id; geometry: Packed; style: CompiledItem[] }[];
  bounds: Float32Array;           // [objIndex, x0, y0, x1, y1] × n
  timings: Record<Id, { geometry: number; style: number; raster: number }>;
  errors: Record<Id, string> }
```

  Bitmaps and typed arrays go in `Comlink.transfer`.
- **The mailbox (`client.ts`):**
  - one request in flight, plus one pending slot that newer requests overwrite;
  - when a newer request arrives while one is running, the client sends `supersede(gen)` at once;
  - answers with `gen` lower than the latest are dropped, and their bitmaps are closed;
  - **draft, then final:**
    - during a gesture or scrub, requests are `draft` (tolerance × 4, density 0.5);
    - one `final` request follows **150 ms** after the last change;
    - this is the same idle timer the crisp replay uses (1.16).
  - **Export is strict** (1.19): no drafts and no superseding.
- **Settled art (`settled.ts`):**
  - consecutive drawn vector objects, unbroken by a Sketch, a mask pair or a non-normal group blend boundary, form one **run**;
  - each run is drawn by Canvas 2D on an `OffscreenCanvas` covering **only the visible rect**, in one piece, capped at 16 MP;
  - the run is returned with `transferToImageBitmap()`;
  - pixel scale = zoom × dpr × density.
- **Picture cache:**
  - keyed by `run:<key>:<version>:<scaleBucket>` and `crisp:<id>:<frame>:<density>`;
  - LRU by bytes (w × h × 4), using `Map` insertion order;
  - default 256 MB, settable from 128 MB to 1 GB in the View menu;
  - pictures used by the frame on screen are pinned;
  - `close()` on eviction;
  - usage shows in the HUD's cache line (0.12 adds the line; this step feeds it the picture-cache bytes).
- **Patch feed:** the store's `onPatches` events are batched per rAF into one `patch()` call.
- **Staggered sketch start** (after Phase 0: open M took 2.9–4.1 s, and doc L's two PixiJS layers hit the 10 s setup watchdog when 50 layers booted at once):
  - `host-pool.ts` boots sketch hosts at most 4 at a time, layers on screen first and top to bottom, then the rest;
  - a host's setup watchdog counts from its own start, not from the queue;
  - layers still queued show the booting state, as today;
  - test: doc L boots with no watchdog stops, and the HUD shows no stopped layers.
- **Tests:**
  - **mailbox unit test:** 100 requests in 50 ms give at most 2 evaluations, and only the latest answer is applied;
  - **worker e2e:** S/M docs open in ≤ 1 s to the first picture (`open-project.m.first-picture`, a recorded breach since 0.5, must pass here);
  - a Shape fixture renders identically through the worker and through the core in node (pixelmatch 0);
  - the cache evicts at its cap and never exceeds 256 MB in the L-doc scenario;
  - timings are present for every demanded object.
- **Done when:** the HUD shows the evaluator's per-object time, and the cache stays within its cap.
- **Commit:** `feat: evaluator worker with latest-wins mailbox and picture cache`

### Step 1.15 — Three-layer display and the pixel-snapped overlay
- **Goal:**
  - the camera shows the settled layer, the live layer and the overlay;
  - the SVG transform handles become a Pixi overlay.
- **Files:**
  - new `src/features/canvas/display.ts`, `settled-layer.ts`, `live-layer.ts`, `overlay.ts`, `handles.ts`;
  - `src/features/canvas/sketch-viewport.tsx` (moved from `features/viewport` in 0.8): sketch sprites move into `settled-layer`, and the `<svg class="transform-handles">` block is deleted;
  - new state page `src/states/canvas-overlay/`.
- **Details:**
  - **The settled layer:**
    - sketch sprites (as today) and vector run sprites, interleaved in document order with their blend modes and masks;
    - the camera container is `isRenderGroup: true`.
  - **The live layer:**
    - when a gesture grabs an object, its id goes into `live`, so the worker leaves it out of the settled run (**no double draw**);
    - (added in consistency pass) the API is `display.setLive(ids)`: it puts the ids into the next request's `live` list and into the live layer; `display.setLive([])` settles them again. Tools from Phase 2 on call only this;
    - the live layer draws it with Pixi `SmoothGraphics` from the returned packed geometry;
    - `bezierSmoothness` follows the zoom;
    - the layer is rebuilt on each pointer frame, within the ≤ 4 ms rebuild budget;
    - a dragged Sketch is just its sprite, moved;
    - on release, the final request swaps the settled run in on the next frame, and the live copy is removed only after that swap (no flash).
  - **The overlay:**
    - a second render group, in screen space;
    - every line is snapped to device pixels (`round(v × dpr) / dpr + 0.5 / dpr` for odd widths);
    - `pixelLine: true`;
    - handles are 8 px, the rotate stem is 24 px, lines are 1 device px, and the hit margin is 4.5 px (consistency pass: the stem is temporary; step 2.10 replaces it with rotate zones, DECISIONS 2i).

    It redraws the move, scale and rotate handles and the anchor cross, with the same behaviour as the SVG version (Shift: 15° steps; arrows nudge 1, or 10 with Shift).
  - **The state page:** idle, hover, each handle being dragged, locked, a rotated layer, a layer 100,000 px away, DPR 1, 1.25, 1.5, 2 and 3, and zoom at 1%, 100% and 6400%. Run the break-ui pass and fix what breaks before wiring the overlay in.
  - **Carried over from Phase 0** (after Phase 0):
    - the checkerboard, Dim and Clip, sharp pixels from 400%, mipmaps and the layers' own blend pass;
    - Present (zero UI pixels), the snapshot ring and split compare, and the HUD's RGBA read;
    - all of these keep passing in their 0.10–0.14 tests;
    - every render of a part of the scene on its own (snapshot, RGBA, thumbnails of runs) restores the render-group flags it found, because Pixi's `render()` turns its target into a render group for good (the 0.14 bug found at the Phase 0 gate);
    - Pixi stays lazy-loaded (0.26), and the overlay waits for it like the scene does.
  - **Pan/zoom on a real GPU:** Phase 0 measured display frames only on SwiftShader (300–733 ms p95, a recorded breach). This step adds a local run of `perf/pan-zoom.spec.ts` in headed Chrome on the GPU at DPR 1.25, as README §3 asks. Its numbers are the ones judged against 16.7 ms; the SwiftShader numbers stay recorded only.
- **Tests:**
  - **V4:** read back the overlay at DPR 1, 1.25, 1.5 and 2; no edge pixel may sit between 35% and 65% grey;
  - **V5:** handle size 8 ± 0.5 px and 1-device-px lines at 5 zoom levels from 1% to 6400%;
  - **S2 / perf:** dragging a vector object on doc L follows the pointer in 1 frame, with ≤ 8 ms main-thread time per frame;
  - **no double draw:** a pixel probe under a dragged half-transparent shape never shows doubled alpha.
- **Done when:** V4 and V5 pass, the state page is signed off, and the fixture spec is green.
- **Commit:** `feat: three-layer display with a pixel-snapped overlay`

### Step 1.16 — Crisp replay and Draft quality
- **Goal:** art is sharp 150 ms after zooming stops, and Draft quality exists (X §3.3).
- **Files:**
  - `src/features/canvas/crisp.ts`;
  - `src/features/sketch-host/host-pool.ts`: `replayCrisp(layerId, frame, density)` on a **cold** worker (not a spare), because p5 reads the DPR when it loads;
  - `sketch.worker.ts:716`: the clamp becomes `Math.max(0.5, …)`;
  - the View menu gains a quality setting, Draft / Full (default Full); exports are unaffected.
- **Details:**
  - **When paused,** 150 ms after the last zoom step, if `k × dpr > 1.25`:
    - sketch layers replay at `d = clamp(ceil(k × dpr), 1, 4)`, lowered until w × h × d² ≤ 16 MP;
    - vector runs re-render through the mailbox at the new scale bucket;
    - the Refining badge shows while this runs;
    - results go into the picture cache.
  - **During playback,** density is 1, or 0.5 in Draft.
  - **Accumulating sketches** replay from frame 0 in the background, as the host pool already does.
- **Tests:**
  - **V3:** crisp starts ≤ 150 ms after the last wheel step and ends ≤ 1 s for a 1080² p5 layer, and the result equals a PNG export at the same density (pixelmatch 0);
  - **19 §3.3 "sharp again"** (consistency pass): for vector runs and the test-shape fixture, sharp starts at 150 ms and is done ≤ 400 ms. The 1 s figure above is X's V3 for a p5 replay on a cold worker; the 400 ms row is the gate's;
  - **sharpness:** the test-shape fixture keeps its edge transition ≤ 1.5 device px at 1%, 10%, 100%, 400%, 1600% and 6400%;
  - Draft halves the backing size.
- **Done when:** V3 and the sharpness test pass.
- **Commit:** `feat: crisp replay after zoom and a draft quality setting`

### Step 1.17 — The input layer
- **Goal:**
  - pointer capture, coalesced events and gesture state machines;
  - drags re-apply from their starting state every frame (D8);
  - one undo step per gesture.
- **Files (new):**
  - `src/features/input/pointer.ts`;
  - `gesture.ts`: `GestureMachine` (Idle → Pointing → Dragging → Done | Cancelled), the name every tool from Phase 2 on uses;
  - `modifiers-keys.ts`.

  Changed: `handles.ts` (from 1.15) drives transforms through the gesture machine.
- **Details:**
  - `setPointerCapture` on press;
  - `getCoalescedEvents()` where present (not on iOS); predicted events feed the preview only;
  - **S4:** a press becomes a drag after 4 screen px (6 on touch);
  - selection and double-click are decided on release;
  - **every rAF:** `gesture.update(recipe(start, pointer, keys))` through `store.gesture` (1.3), with the live layer updated in the same frame;
  - **S9:** pressing or releasing Shift, Alt or Ctrl re-runs the recipe at once;
  - Esc cancels;
  - nudge keys read the physical Shift key;
  - a held arrow key merges into one step through `mergeKey`.
- **Tests (Playwright):**
  - dragging a handle for 300 moves makes 1 undo entry, and undo restores the exact start;
  - a 3 px wobble makes no change and no entry;
  - Esc mid-drag restores and leaves no entry;
  - Shift mid-drag snaps the rotation within the same frame;
  - 20 held-arrow repeats make 1 entry;
  - undo/redo reaches the settled picture in ≤ 100 ms (doc M).
- **Done when:** the tests pass.
- **Commit:** `feat: pointer gestures that re-apply from their start, one undo per gesture`

### Step 1.18 — Shortcuts and command search
- **Goal:** one command registry, with tinykeys shortcuts and cmdk search on Ctrl+K and F3.
- **Files (new):**
  - `src/features/input/commands.ts` (`{id, label, keywords, keys?, when?, run}`);
  - `keymap.ts`;
  - `src/features/input/command-search.tsx`;
  - state page `src/states/command-search/`.

  Changed: `app.tsx`'s `onKey` handler moves into the registry, keeping Phase 0's Space tap/hold. After Phase 0, the canvas keys live in `src/features/canvas/use-canvas-keys.ts` (zoom, Fit, Space, Z, F, Shift+F5 and holding F5, Alt+H, Ctrl+\\); they register as commands too, and keep their timing rules (a Space tap is timed by the key events' own timestamps; F5 never reloads).
- **Uses:**
  - `tinykeys@^4.0.1`;
  - `cmdk@^1.1.1`: use only its `Command` primitive, inside the design-system `Dialog` (`src/design-system/components/dialog.tsx`, our own component today; Phase 0 wraps only Menu, Popover and Tooltip in Base UI), never `Command.Dialog`.
- **The commands at launch:**
  - Save, Save as, Open, Export;
  - Undo, Redo;
  - Add from preset;
  - Present, Focus mode;
  - Fit artboard, Zoom to 100%, View menu toggles, HUD;
  - Draft quality;
  - Restart layer, New seed.

  Each row shows its shortcut. Typing in fields never triggers shortcuts (the same `typing()` rule as today).
- **State page:** empty query, no results, 300 commands, an 80-character label, every row disabled. Then the break-ui pass and fixes.
- **Tests:**
  - Ctrl+K and F3 open search, Enter runs, and Esc restores focus;
  - every registered key works once (no double-firing against the old handler);
  - opening takes ≤ 150 ms after first load.
- **Done when:** the old keydown handler is gone, and the state page is signed off.
- **Commit:** `feat: command registry with tinykeys and cmdk command search`

### Step 1.19 — The export worker, with encoding off the main thread
- **Goal:** compositing, GIF quantising and video encoding run in an export worker, with no main-thread task over 50 ms.
- **Files:**
  - new `src/features/export/export.worker.ts`;
  - new `export-client.ts`;
  - `encode.ts`: split into `encode-core.ts` (worker side: compose, gifenc with Phase 0's single palette (0.24 keeps frames as PNGs, then quantises and maps them with `paletteIndexer`; that whole stage moves), mediabunny `CanvasSource` on an `OffscreenCanvas`, `StreamTarget` to the transferred `FileSystemWritableFileStream`, or `BufferTarget`) and a thin main-side `runExport`;
  - `src/lib/compose.ts`: runs in the worker unchanged.
- **Details:**
  - the main thread still steps the sketch hosts (`render-frames.ts`) and **transfers** each layer `ImageBitmap` to the export worker;
  - the export worker renders the vector runs itself at export scale, importing the evaluator core with tolerance 0.1 px, strict, with no superseding;
  - **at most 2 frames in flight:** the main thread waits on the worker's `await source.add()` acknowledgement;
  - PNG `convertToBlob` also moves to the worker;
  - cancel aborts both sides and removes the partial file, as today.
- **Tests:**
  - every export format is byte- or pixel-identical to the Phase 0 baselines, including the 0.24 GIF tests (one global table, no flicker, frame order);
  - the export panel still loads on demand (0.25), with the worker created on first export;
  - LoAF records 0 tasks over 50 ms during a 1080p60 export of doc M;
  - export speed ≥ 1× real time;
  - PNG 4K in ≤ 3 s.
- **Done when:** the export rows of 19 §3.3 pass, and the preview-equals-export spec is green.
- **Commit:** `perf: move compositing and encoding to an export worker`

### Step 1.20 — Autosave and loading in the worker
- **Goal:** autosave costs ≤ 5 ms of main-thread time, and opening parses and validates off the main thread.
- **Files:**
  - `evaluator.worker.ts`: adds `autosave(meta)` and `load(source)`;
  - new `src/features/project-io/autosave-worker.ts`;
  - `storage.ts` and `app.tsx`: the 800 ms main-thread timer is replaced by a client call.
- **Details:**
  - **Autosave:**
    - debounced 1 s, flushed at least every 10 s while editing continues;
    - the worker serialises its replica and writes `autosave/project.json` and `autosave/sketches/*.js` through OPFS `createSyncAccessHandle`;
    - assets are already stored by hash.
  - **Load:**
    - the main thread posts a `File` or a `FileSystemDirectoryHandle` (both structured-cloneable);
    - the worker reads, parses, migrates and validates, then returns the doc and problems;
    - the shell renders first, then the panels.
  - **Old autosave:**
    - if `autosave/project.json` is missing and `autosave.gac.json` exists, it is migrated, written as v2, and the old file is renamed `autosave.v1.bak.json`;
    - an autosave failure shows the same note as today.
- **Tests:**
  - perf: autosave main-thread time ≤ 5 ms on doc L;
  - the old autosave migrates once;
  - a kill-and-reload restores the last state within 10 s of editing;
  - opening doc M reaches the first picture in ≤ 1 s.
- **Done when:** the tests pass.
- **Commit:** `perf: autosave and load in the evaluator worker`

### Step 1.21 — Switch-over and clean-up
- **Goal:** remove the strangler scaffolding, so the v2 paths are the only ones.
- **Files:**
  - panels read v2 through `useDoc` selectors, with small view models (`layerRowView(id)`, `inspectorView(id)`, `sketchHostView(id)`);
  - delete `toLegacy`, `legacy-actions.ts`, `reduce` and the v1 `Action` union in `src/lib/document.ts`;
  - delete the v1 writer `toProjectFile`;
  - delete `paramsAt`'s call sites; `valueAt` stays in `animation.ts` and is used by `resolve.ts`;
  - `src/lib/document.ts` is reduced to re-exports, or removed;
  - **kept:** the v1 reader inside `migrate.ts`, and the fixture oracle tests, which now compare against the stored baselines.
  - **from 1.19:** the export reads v2, and the export worker draws vector runs itself at export scale (the evaluator core, tolerance 0.1 px, strict, no superseding), placed in the stack beside the sketch layers' pictures.
- **Tests:**
  - the full suite;
  - the fixture spec;
  - order-shuffle across all fixtures;
  - the leak test (open and close M 10 times: heap ≤ +10%, worker and texture counters back to baseline).
- **Done when:**
  - no import of `@/lib/document` reducers remains;
  - bundle first-load JS stays within `perf/bundle-budget.json` (`npm run check:bundle`), with paper, clipper2 and fastnoise in worker chunks only; see DECISION 1.J (after Phase 0: 250 KB became an approved 332 KB in Phase 0).
- **Commit:** `refactor: remove the legacy document paths`
- **Built in three parts** (decided while building: 27 files import `@/lib/document`, too much for one safe commit). Each part leaves the app working, is committed and pushed:
  - **a. The actions on v2.** `features/document/actions.ts`: every v1 action as a recipe written on the v2 draft (`recipeFor`), checked against v1's own reducer by a property test; the bridge dispatches these recipes instead of `reduce` + `fromLegacy` + `reconcile`. Commit `refactor: document actions written on v2 directly`.
  - **b. The panels on v2.** The panels and the app read v2 through selectors and view models and dispatch the v2 actions; `toLegacy`, `legacy-actions.ts`, `reduce` and the v1 `Action` union are deleted (v1's reducer survives only as the test oracle in `src/test/`). Commit `refactor: panels read the v2 document`.
  - **c. The export and the rest.** The export reads v2 and draws vector runs; `toProjectFile` and the `paramsAt` call sites go; the leak test and the order shuffle. Commit `refactor: remove the legacy document paths`.

### Step 1.22 — WebGL context budget and cost display
- **Goal:** keep live WebGL contexts at 4 or fewer, recover from a lost context, and show cost quietly.
- **Files:**
  - `src/lib/perf.ts` (the Phase 0 `contexts` counter, 0.5): adds the budget check;
  - `webglcontextlost` handlers in the main Pixi app and in every worker host, which rebuild from the document;
  - `layer-list.tsx`: a time badge only when an object costs over 8 ms (AD §9).
- **Details:** see DECISION 1.E.
- **Tests:**
  - forcing a context loss (`WEBGL_lose_context`) rebuilds the picture within 1 s;
  - the counter is ≤ 4 with doc M plus an export running;
  - a badge appears only above 8 ms.
- **Commit:** `feat: webgl context budget, context-loss recovery and cost badges`

---

## Phase 1 gate checklist

From README §3:
- [x] All step tests pass (508/510: two timing tests miss on this machine; accepted at sign-off, see Known issues), and `npm run check` is green (design system, typecheck, lint, vitest).
- [x] **Preview equals export:** the pixel test passes for PNG, video, GIF, SVG and the web page, on SwiftShader in CI, and fails if skipped.
- [x] **Old projects:** every fixture renders pixel-identical to its pre-Phase-1 baseline, or with an approved, listed difference (DECISIONS 1.A and 1.B). The preset goldens and the repeat check pass too (after Phase 0).
- [x] **Speed (19 §3.3), for what Phase 1 touched:** met, except drag on L and scrub interface work (accepted at sign-off, see Known issues)
  - ≤ 8 ms main thread per frame during drag, pan and zoom;
  - the dragged object follows in 1 frame;
  - no task over 50 ms;
  - scrubbing at 60 fps;
  - layer selection ≤ 100 ms;
  - undo ≤ 100 ms;
  - sharp again: starts at 150 ms, done ≤ 400 ms;
  - opening a panel ≤ 150 ms;
  - opening a project ≤ 1 s;
  - autosave ≤ 5 ms;
  - PNG 4K ≤ 3 s;
  - video ≥ real time with no long tasks;
  - picture cache ≤ 256 MB;
  - heap ≤ +10% after 10 cycles;
  - ≤ 4 WebGL contexts;
  - first-load JS within the agreed budget (DECISION 1.J);
  - pan/zoom display frames judged on the real-GPU run (1.15);
  - no regression over 20% against the stored baselines.
- [x] **Complexity:**
  - with nothing selected, at most 4 screen regions show;
  - no inspector section has more than 5 rows plus More (Param tiers are in the metadata).
- [x] **Break-ui pass on the whole app:**
  - 1×1 and 16384×16384 artboards;
  - 50 layers, and a layer 100,000 px away;
  - DPR 3;
  - a 320×200 panel;
  - huge counts, an empty document, long names.
- [x] A phase report is appended below: what was built, deviations, measured budgets and known issues.
- [x] The user's hands-on sign-off, then the final commit (every step is pushed to `origin main` as it is committed; never `production`; no Co-Authored-By lines).
  - Signed off by the user on 2026-12-26. The video export speed decision is still open.

From 19, Phase 1 "Done when":
- [x] Every saved project renders pixel-identical to before.
- [x] A test shape is sharp from 1% to 6,400%.
- [x] Canvas rules V3, V4 and V5 pass.
- [x] Undo is one step per gesture.
- [x] The awkward-shapes and order-shuffle tests pass.
- [x] "You can then" checked by hand:
  - open every old project unchanged;
  - save and open files properly;
  - see sharp art at any zoom;
  - search commands.

---

## Decisions this plan had to make (19 does not settle them)

- **DECISION NEEDED 1.A — Noise swap vs. pixel-identical old projects.** `geo.noise` is a public sketch API, and the node noise nodes use it, so swapping it changes old pictures.
  - **Recommendation:**
    - freeze `geo.noise` byte-for-byte;
    - FastNoiseLite powers the evaluator, new Generators (`noise: 2`) and a new `geo.fnl()`;
    - migrated Generators keep `noise: 1`.
- **DECISION NEEDED 1.B — Code that calls `ClipperLib` directly.** 19 removes clipper-lib, but a user sketch may call `ClipperLib.*` itself.
  - **Recommendation:**
    - keep clipper-lib's unmodified file only as an opt-in "Clipper 1 (legacy)" sketch library, switched on automatically at load when code matches `/\bClipperLib\./`;
    - geo, nodes and the app use Clipper2 only;
    - any pixel difference the swap leaves in the fixtures is listed for your approval.
- **DECISION NEEDED 1.C — Generators stay on the sketch host in Phase 1.**
  - **Recommendation:**
    - migrated node layers keep running their graph in a Canvas 2D sketch worker, as today; this guarantees identical pixels and keeps Code nodes' user code out of the shared evaluator;
    - the evaluator owns their Params and the structured graph;
    - the graph moves into the evaluator when nodes become modifiers (Phase 4) and the document graph arrives (Phase 7).
- **DECISION NEEDED 1.D — Where keys live.**
  - **Recommendation:**
    - keys are stored inline on the Param, so "keys kept, switched off" is natural and deletes need no clean-up;
    - the timeline's tracks are a derived index, not a separate table.
- **DECISION NEEDED 1.E — WebGL ≤ 4 with several Pixi sketch layers.** Each Pixi sketch layer owns a context today.
  - **Recommendation for Phase 1:**
    - count, warn in the HUD above 4, and rebuild on context loss;
    - the evaluator uses Canvas 2D (no context) until effects arrive in Phase 6;
    - build AB's shared-slot turn-taking only if a real document goes over the budget.
- **DECISION NEEDED 1.F — Group compositing.**
  - **Recommendation:** migrated groups are pass-through (`isolate: false`), so layer opacity × group opacity and per-layer blends composite exactly as in v1. An "Isolate" option is offered later.
- **DECISION NEEDED 1.G — Shape objects before Phase 2 tools.**
  - **Recommendation:** Shape objects exist in Phase 1 only through fixtures and a dev-build command, "Add test shape", which production builds hide. This is needed for the S3/sharpness gate.
- **DECISION NEEDED 1.H — Folding a group is not undoable.**
  - **Recommendation:** `ui.collapsed` moves out of history, as in Figma. In v1 it was an undo step through `setGroup`.
- **DECISION NEEDED 1.I — Param resolution on the main thread for sketches.**
  - **Recommendation:** `resolve.ts` is one pure module. The evaluator worker runs it, and the host pool runs it on the main thread too, so sketch stepping gains no async hop. This stays deterministic, because controllers are pure functions of (Param, frame, copy, seed).

- **DECISION NEEDED 1.J — The first-load budget in Phase 1** (after Phase 0). 19 §3.3 now says 332 KB for Phase 0 and "back toward 250 KB in Phase 1". Phase 1 adds startup code: immer, zod/mini, use-sync-external-store and the document store. cmdk and comlink can load on demand.
  - **Recommendation:**
    - the check keeps 332 KB through Phase 1, so Phase 1 must absorb its own additions;
    - 1.21 tries to cut toward 250 KB:
      - culori (~24 KB) loads with the palette Generate tab;
      - the evaluator and the kernel stay in workers;
      - acorn moves into the evaluator worker if `analyzeSketch` can run there without delaying the first picture;
    - if the result is lower, the budget drops to it + 10%. It is never raised without asking you.

## Risks and fallbacks

| Risk | Sign | Fallback |
|---|---|---|
| Paper 1.0 rc changes under us (112 commits since rc.1) | The rc.1 vs 0.12.18 test or the awkward shapes fail on a bump | Stay pinned to rc.1. The guard falls back to Clipper2 and marks results "approximated". 0.12.18 is the rollback |
| Clipper2 output differs from Clipper 1 in vertex order or arcs | Pixel spec diffs on fixtures with offsets | Parity on area, rings and bbox is the real gate. List the pixel diffs for approval. Keep both libraries behind the adapter until you approve |
| The Immer patch volume during long gestures | The history MB estimate climbs, or the gesture frame goes over 4 ms | Patches are computed from the base each frame, so only one group exists. Path chunks of 256 limit copying. Mutative is the measured fallback only |
| `toLegacy` costs per change on doc L | Main thread > 8 ms per frame in 1.4 | Per-object memoisation. If it is still slow, pull 1.5 (selectors) ahead of the switch for the hot panels |
| comlink round trips add latency to drags | Drafts > 50 ms | The live layer never waits for the worker (geometry from the start state plus the transform on the main thread). Only settled art is async |
| `scheduler.yield` is missing in workers | Checkpoints slower | `MessageChannel` fallback; checkpoints every 8 ms either way |
| Crisp replay of accumulating sketches is slow | V3 over 1 s on heavy sketches | Background replay keeps the stretched picture until it is done. V3 is measured on the 1080² repaint fixture, with heavy sketches listed as known issues |
| The OPFS sync access handle is unavailable | Autosave error | Fall back to the async `createWritable` in the worker (still off the main thread) |
| Moving the export to a worker changes colour (canvas colour space) | Pixel spec diff on video/GIF | Create the worker's OffscreenCanvas with the same `colorSpace: 'srgb'` and `willReadFrequently` settings as today, and compare against the Phase 0 baselines frame by frame |
| cmdk drags in Radix primitives | Bundle or styling clash | Use only the `Command` primitive inside our Base UI dialog. It loads lazily, with the palette |
| Too many steps for one sign-off | Long review | Each step is its own commit and keeps the app working. You can try any of them on its own |
| A partial Pixi render leaves a render-group flag behind (after Phase 0) | The live picture draws at zoom² or offset after a snapshot, export preview or pixel read | Restore the flags after every partial render (`ownPassDone`), and keep the zoomed-out snapshot test |
| A worker that fails to load answers nothing (after Phase 0) | Thumbnails, settled art or exports wait for good | Every worker client rejects its waiting requests on `error`, and the next request starts a fresh worker (as `thumbnails.ts` does since the gate) |

## Build log (filled in while building; the phase report is written from it)

- **1.0** done. 36 fixtures (31 from 0.3, 5 new), each with stored baselines from the pre-Phase-1 code; `tests/fixtures/projects/README.md` lists what each covers. Differences from the plan:
  - **New fixtures:** `composite-node-clipper` (boolean and offset nodes), `composite-keyframes-xy` (`@x`, `@y`, `@scale`, `@rotation` and a param, with all three eases), `composite-palette-more` (a Wada palette, a More param, screen blend), `legacy-missing-fields` (no groups, libraries, transform, mask, blend, opacity, p5, visible, locked, artboard, loop; one layer without a seed and one naming a group that is not saved) and `folder-missing-code` (a folder save whose second code file is missing). The spec expects exactly that one problem for it, and none for the rest. `geo.union`/`geo.offset`, `geo.noise`, groups, masks, blend modes and libraries were covered already.
  - **Update mode only adds.** `npm run fixtures:update` writes a fixture, golden frame or export hash only when it is missing, so the frozen 0.3 fixtures and goldens are never rewritten (regenerating them from presets was impossible anyway: several presets left the catalogue in 0.19).
  - **Frames 0, 30, 60, 119** as PNG, compared at threshold 0 with `includeAA: true`.
  - **Other formats are stored as hashes** (`golden/exports.json`), from short exports at the golden size (frames 0–15; GIF at 10 fps, video at 30 fps): the GIF's bytes, the SVG's text (or its refusal, for PixiJS), and for MP4 and WebM the decoded frames. A video file's bytes change on every run (its container records a creation time) while its packets and frames do not; this was checked twice per format before choosing.
  - **The web page export is a Playwright pixel spec**, `e2e/pixel/old-projects-html.spec.ts`: it opens each fixture, exports the page, opens it `#paused` and compares a `#stage` screenshot with `golden/<name>.html.png` (threshold 0). Its bytes are not compared, because 1.11 changes the scripts it inlines on purpose. `GAC_UPDATE_GOLDENS=1` adds a missing golden only. It runs in `playwright test` (in the gate).
  - Goldens folder: 16 MB (180 PNGs plus the hashes). The old-projects spec now takes about 12½ minutes on SwiftShader, so `test:golden` takes about 16 (it was about 7).
  - **Runs:** the old-projects spec passed twice in normal mode (37/37 each), and the web page spec passed in normal mode (37/37). In the full `test:golden`, the repeat check's `geo-boids` hit the 10 s "stopped responding" watchdog in 2 of 4 runs, and passed alone and in the other runs. No app code changed in this step, so this is the existing watchdog-under-load problem (about 3 GB of memory was free). 1.14's staggered start and per-host watchdog must clear it, and the gate run must show the repeat check green.
  - `tests/fixtures/**` is ignored by oxlint (the folder save's sketch files are fixtures, not app code).

- **1.1** done. `src/features/document/` holds `types.ts`, `meta.ts`, `schema.ts`, `ids.ts` and `paths.ts`; `src/test/document-arbitrary.ts` makes random valid documents (all four kinds, nested groups, keys, links, palettes) for this step's properties and 1.2's. zod 4.6.7 is now a direct dependency (pinned, with a licence entry). Nothing in the app imports these files yet, so the first load is unchanged. Differences from the plan:
  - **`ParamValue` includes `Palette`**, as v1's does: a palette Param holds the whole palette object, so a palette from a lazy library survives a save.
  - **Types the plan names without defining:** `PathData`/`PathPoint` are defined here, from 1.9's interface (1.9 imports them, not the other way round). `GradientStop` is `{offset, color}` (research 06). `Marker` is `never` until 5.16, so `markers` must be empty. The Link controller has `from`, `map` and `fallback`; `curve` waits for the Curve type (4.4/Phase 5).
  - **`document` is a shared feature** in the lint config (`no-cross-surface-imports`, `shared: ["document"]`): every feature will read the document. Other features still cannot import each other; this was checked with a test import.
  - **`meta.ts`** also holds `BUILT_IN_META`, the metadata of every object's own Params (opacity and transform), with v1's ranges so migrated values never clamp, and `canKey` (a palette is never keyed).
  - **`paths.ts`:** `getParam(doc, path)`, `paramsOf(object)` and `selectTracks(doc)` (decision 1-D: timeline rows derived from Params with keys, `on: false` for kept keys).
  - **The schema checks more than the plan lists.** Ids cannot contain `/` (it separates parts of a Param path). Every object is filed under its own id and reached exactly once from `root` (no dangling, doubled, orphaned or cyclic children). Style items, modifiers and a shape's paths need unique ids in their list: the path property found two style items sharing an id, which made the second unreachable. 1.2's migration must produce ids that pass these checks.
  - Two compile-time checks keep the zod schema and the types identical in both directions. The object-count cap is checked before the entries are parsed, so a 200,001-object document is refused in well under a second.

- **1.2** done. `migrate.ts` (`migrateV1`, `fromLegacy`), `legacy-view.ts` (`toLegacy`, memoised per object) and `session.ts` (per object: draft, runnable, specs, problem, run; plus the selection). All 36 fixtures give back v1's document through `toLegacy(migrateV1(f))`, with the same problems, and a valid v2 document; so do 150 random v1 documents saved by `toProjectFile`. Differences from the plan:
  - **`migrateV1` runs v1's own `fromProjectFile` and converts its result** (`fromLegacy`), instead of copying its repair rules: they are the same by construction. For that, the pure v1 file code moved to `src/lib/project-file.ts` (the shared document feature may not import `project-io`); `src/features/project-io/project-file.ts` re-exports it. `fromLegacy` is also what 1.4's bridge needs for the live state.
  - **A node layer's code is not kept.** The legacy view gives `nodeLayerCode(graph)`, as the plan says; this differs from v1 when v1 kept an older template (v1 rewrites the code only when the exposed inputs change, so `composite-node-clipper` holds the preset's original graph in its code). Nothing draws that copy: the saved graph value always wins. The graph comes from v1's merged value, so a file without one gets the graph v1 would have drawn.
  - **Tracks and groups come back in document order**, not the order they were made in (v2 keeps keys on Params and has no list to order). Nothing depends on that order except the timeline, whose rows for one layer now list transform first, then params in declared order.
  - **v1 kept tracks for params the code no longer declares**; v2 keeps them too (the Param's value is its first key, and the legacy view leaves it out of `values`, as v1 did). One whose name no parameter could have (empty, over 120 characters or with `/`) is dropped with a problem, since the name becomes part of a Param path.
  - **Ids v1 never checked:** a layer or group id that is empty, over 120 characters, contains `/` or is already taken gets a new id (layers keep theirs first, so a group whose id equals a layer's moves). Key ids may be any text (they are never in a path), so the schema now only checks them as text, and Param keys follow the id rule.
  - The project name is cut to 120 characters (v1 had no limit).
  - Plan rule 1's "`version > 2` raises" belongs to 1.7's `fromProject`, which sends version 2 to the schema; `migrateV1` keeps v1's messages.

- **1.3** done. `store.ts` (`createDocumentStore`: apply, gesture, undo, redo, jumpTo, load, onPatches, getHistory), `history.ts` (entries of forward and inverse patches, caps, merging and compaction) and `ops.ts` (setParamValue, setKey, removeKey, moveKey, setKeyEase, clearKeys, setObject, setCollapsed, addObject, removeObject, moveObject, setDocument, select). Immer 11.2.14 is a direct dependency (pinned, with a licence entry). Nothing in the app uses the store yet. Differences from the plan:
  - **The store holds `{doc, session}`.** Recipes may change both (adding an object selects it); only the document's patches are history and go to `onPatches` (with paths inside the document). A session-only change is no undo step and leaves `revision` alone.
  - **Selection on undo is v1's rule:** each entry stores the selection before and after it. Undo or redo keeps the current selection while that object exists, otherwise it takes the entry's. `jumpTo` does the same across several entries in one change.
  - **The merge window slides, as in v1:** it counts from the last merged change, and any other step in between starts a new entry.
  - **Compaction is done only where it is safe:** when every patch is a `replace` and no two paths contain one another (a slider drag). Otherwise the merged patch lists are kept whole, which is still exact.
  - **`revision`** is bumped by every document change, including `history: false` ones (folding a group is saved with the project, so it marks it changed; v1 bumped it too, through `setGroup`), and by undo, redo and jumpTo; a load leaves it, as in v1.
  - **Gestures:** another change, a redo or a jump during a gesture commits it first; undo during a gesture cancels it (Ctrl+Z while dragging puts things back, like Esc); a load drops it. Each frame's patch event is the change from the frame before (the last frame's inverse, then this frame's forward), so a listener's mirror stays exact.
  - Undo rebuilds the changed branch from patches, so the document comes back equal, not the same object; untouched objects keep their identity (tested).

- **1.4** done. The app runs on the v2 store. `legacy-actions.ts` (`createLegacyStore`) keeps v1's store interface for `app.tsx` and the panels: `getState` is `toLegacy` of the v2 document and session (rebuilt only when they change, memoised per object), `dispatch` runs the action and writes the result back as one store change, `load` migrates with `fromLegacy`. `src/lib/document.ts`'s `createDocumentStore` is marked deprecated (two tests still use it); `reduce` stays until 1.21. Differences from the plan:
  - **The bridge runs v1's own `reduce` instead of a recipe per action.** Each action is applied by `reduce` to the legacy view, the result goes through `fromLegacy`, and `reconcile` writes only what differs into the Immer draft (objects key by key, same-length arrays item by item). So the behaviour is v1's by construction (clamping, track pruning on Run, `nodeLayerCode` on an exposure change, `seeds` and `restoreSettings` as one step, `add` with a seed), and the patches are as small as a hand-written recipe's: renaming a layer is one `replace` of its name (tested), and other objects keep their identity. The per-action recipes come when the panels dispatch v2 operations directly (1.21).
  - **A node layer's running code lives in the session** (`ObjectSession.code`), written again only when the exposed inputs change, as v1 does; 1.2's "the legacy view gives `nodeLayerCode(graph)`" is undone, so editing a graph never restarts its worker and the migrated view is now v1's state exactly (the 1.2 fixture test lost its one exception).
  - **History entries keep the session before and after** (references, not copies) in place of the two selections. Undo puts back the objects' runtime state from before (the code a worker runs, drafts, restart counters) as v1's whole-state undo did, keeping the current selection while its object exists. Each undo or redo updates the other side to the moment it happened, again as v1 kept the state it left.
  - **Two changes from v1's history, on purpose:** an action that changes nothing saved (a failed Run, a changed draft written by Run) is no undo step, and folding a group is no undo step (decision 1-H). The history cap is v2's 500 entries.
  - The legacy view caches each track per Param, so a track keeps its identity while its keys do not change (1.5's panels compare by identity).
  - **The oracle** (`legacy-actions.test.ts`): 60 random v1 documents × 40 random steps of every action type, undo, redo and clock ticks across the merge window, run on v1's store (with the two changes above) and on the bridge. After every step the states are deep-equal (tracks and groups compared as sets) and `canUndo`/`canRedo` agree. The random v1 document generator moved to `src/test/v1-arbitrary.ts`.
  - Checked: unit 191/191, lint, typecheck, e2e 48/48, the old-project web page pixel spec 37/37 (projects opened through the app, so through the bridge). The old-project goldens render from the file code without the store, so 1.4 does not reach them; they run at the phase end.

- **1.5** done. Panels subscribe to their own slice. `use-doc.ts` (`useDoc`, `useSlice`, `shallowEqual`, on `use-sync-external-store` 1.7.0 with-selector, pinned, with a licence entry), `frame-dispatch.ts` (`createFrameDispatch`: the latest change per key, once per animation frame; `flush` before any other change, undo, save or export; `cancel` on load), `slices.ts` (layer shells, `selectedSlice`, `transformTracksOf`) and `yieldToMain`/`yieldEvery` in `src/lib/idle.ts`. Measured: during a 2 s scrub the editor and the layer list re-render 0 times, the inspector once per applied change, the canvas twice (its refining mark); at most one store change per frame (e2e `slices.spec.ts`). Selecting a layer on M updates every view in 35–58 ms on the production build (budget 100). Differences from the plan:
  - **The editor reads a layer's shell**, not the layer: everything but its values, code and draft, kept as the same object while those fields are the same (a layer's transform and libraries are compared by content, since the legacy view rebuilds them with the layer). The selected node layer's graph is read as its JSON text.
  - **The inspector, code panel, node editor, timeline and export dialog each get a small host in `app.tsx`** that subscribes to their slice (the export dialog only while open), instead of each component importing the store: the components stay plain props-in, as the design system wants. The status and project bars get only a few plain values from the editor, which no longer re-renders for a scrub, so they need no slice of their own.
  - **The host pool follows the store directly** (`useHostPool(store)` subscribes outside React), and the editor reads only the layer statuses from it. The pool keeps snapshot parts that did not change (a host swapped in after a paused scrub reports the same status as a new object), and the canvas reads the live hosts and the refining mark itself (`useHosts`, `useRefining` in a `ViewportHost`). Without that the editor re-rendered at the start and end of every paused scrub.
  - **Undo, history and autosave:** the editor subscribes to `canUndo`/`canRedo` and to "changed since saved" only; autosave follows the store's revision outside React.
  - **The bridge's write-back now finds equal parts on the plain original**, entering the Immer draft only along the paths that change: walking the whole document through drafts cost 4.2 ms a change on M (0.25 ms now).
  - **`memo()`**: the inspector's Layer, Transform and Libraries sections (each on the fields it shows; the Libraries section was scanning the code for libraries on every change) and its parameter rows. The layer list re-renders 0 times in a scrub, so its rows need no memo of their own yet; the graph's nodes were already memoised, and its edges and the timeline lanes are left for when those panels are rebuilt.
  - **The scrub budget measures the interface's own work** (`perf/slices.spec.ts`): from the once-a-frame dispatch to React's render, at 4× slower CPU. Its median is 3.9–19 ms across runs (7.9 ms on the recorded run), recorded as a breach for 1.15. A CPU profile of the scrub has a few ms of JavaScript in all and over 400 ms of the browser's native work: under SwiftShader, compositing the M document's canvas stalls the main thread, and with the parameter set straight on the store (no pointer, no React) the main thread idles and still only 3 frames reach the screen in 2 s. So the 60 fps half of the budget is the display's (1.15), and the frame count is recorded only.
  - **React's production build runs no Profilers**, so the perf spec checks only the editor's own render counter; the e2e spec checks every panel on the development build. The development build renders a selection in 80–160 ms (it was the same before this step), so its e2e check only asks the views to agree.
  - **`yieldToMain`** is in place, with `yieldEvery(8)` for loops; the migration and the legacy view are synchronous today, and 1.20 moves loading into a worker, so the call sites and the "no task over 50 ms while opening L" test come with that step.
  - Checked: unit 198/198, lint, typecheck, e2e 50/50, the pixel project 42/42 (the old-project web page spec among them), `perf/slices.spec.ts` 2/2.
  - Fixed on the way: 1.3's random-sequence store test could pick an id that already existed (its randoms cycle) and fail on the refusal; it now skips taken ids (1,500 runs pass).

- **1.6** done. The app saves version 2 and opens version 1 or 2. `project-v2.ts` (`toProjectV2`, `fromProject`), `assets.ts` (`putAsset`, `getAsset`, `copyAssets`, `hashOf`; the editing copy lives in the browser's private storage, OPFS) and `storage.ts` rewritten on them; browser-fs-access 0.39.0 pinned, with a licence entry (it ships no NOTICE file). Ctrl+S, autosave and the test hook all write v2: a folder save puts `project.json` (code by `file` path), `sketches/<slug>-<id6>.js` and `assets/<sha256>.<ext>`; a single-file save and the autosave keep code inline. Differences from the plan:
  - **A single-file save with assets is refused with a message that says to save to a folder** (there are no assets before Phase 6 imports them, so this path is not reachable yet); the zip comes in Phase 6 as planned.
  - **Two clashing sketch names get `-2`, `-3`** after the id part, so every code file is unique.
  - **A missing code file opens the layer empty and reports it**, as v1 does; a missing asset is reported the same way. Problems in the code itself are not reported on open, also as in v1 (the code panel shows them).
  - **An oversized file is refused before any code file is read**: `fromProject` passes it straight to the schema, which checks the object count first (300,000 objects refused in well under 200 ms).
  - **`project-file.ts` keeps its v1 writer for now**: the golden spec, the fixture generator and some tests still write v1 files; nothing in the app does. It is removed in 1.21 with the rest of the v1 code.
  - The store's `load` now takes a v2 document and session (`LegacyStore.loadDocument`); the app's start state is v2 too.
  - Checked: unit (every fixture opens, saves as a folder and as a single file and reopens deep-equal; 100 random v2 documents round-trip both ways; a v3 file, a non-project and a damaged file are refused with their messages; the 300,000-object file; sketch files unique; a missing code file; the asset hash is the SHA-256 of the bytes and the same blob is stored once), lint, typecheck, e2e (new `project-v2.spec.ts`: autosave writes v2 and a reload opens it), the old-project web page pixel spec 37/37 (old projects opened through `fromProject`).

- **1.7** done. Sketch code can give Godot-style hints, and every surface reads values through one resolver. `params.ts` reads `softMin`, `softMax`, `unit` (length, angle, count, percent, time), `exp`, `group`, `description`, `more` and `varyPerCopy`; a spec without hints is exactly as before. New `meta-registry.ts` (`metaFromSpec`: `ParamSpec → ParamMeta`, missing bounds as ±Infinity; `specOf` back; the transform and style field metadata) and `resolve.ts` (`resolveParam(param, meta, ctx)` in the D1 order: time extras, main controller, value extras, range clamp; `resolveObjectParams`, `resolveTransform`; `registerController` and `registerExtra` dispatch tables with `fixed` and `keys` built in). Differences from the plan:
  - **The surfaces call the resolver through two small adapters**, `resolveLegacyParams` and `resolveLegacyTransform`, with `paramsAt`'s and `transformAt`'s signatures: the host pool, export, SVG, the web page and the inspector still read the v1 view until 1.21 moves them to the v2 document, so each keyed value is wrapped as a keys Param and resolved. `resolveObjectParams` and `resolveTransform` on the v2 document are tested against the same fixtures and are what 1.21 switches to.
  - **The inspector gets the resolver as a prop** (`resolve`), since components may not import from features; the app and the state pages pass `LEGACY_RESOLVE`.
  - **Keys still interpolate with `valueAt`** (the same easing and step snapping), so pixels are unchanged; a fixed value is clamped to the range only, never snapped to the step, as v1 left it.
  - **A soft range outside the hard range is pulled inside it** (and swapped if the wrong way round); an unknown unit is ignored rather than refused, since a hint should never stop a sketch from running. Hints accept negative numbers (`softMin: -5`).
  - An unknown controller or extra returns the fixed value and reports "\"kind\" comes in Phase 5" through the context's `report`; nothing reports to the user yet (Phase 5 adds the kinds).
  - The node layer's hidden `graph` param is not a v2 Param (the graph is the generator's own field), so the fixture comparison skips it.
  - Checked: unit (every fixture, frames 0 to the end in steps of 7: the adapters equal `paramsAt` and `transformAt`, and the v2 document's own Params and transform resolve to the same values; hint parsing; tier `more`; `specOf` round-trip; a palette resolves to its object, is never keyed, and a saved palette from a lazy library survives opening; unknown and registered controllers), unit 284/284, lint, typecheck, e2e 51/51, the pixel project 42/42, the golden suite 66/67 (the one failure is the known geo-boids watchdog under load, for 1.14).
  - **Fixed on the way (own commit):** the viewport subscribed a new layer's slot to its pictures before registering it, so a picture already waiting was delivered to a slot with no id, the layer's size was never recorded and its transform handles never appeared. It hit the camera e2e when the page loaded quickly from cache (6 of 12 runs under load, before 1.6 too); 12 of 12 pass now.

- **1.8** done. The path model every tool will use, in `src/features/geometry` (a shared feature for lint, like `document`): `path.ts` (points with permanent ids in chunks of at most 256; `createPath`, `insertAfter`, `removePoint`, `movePoint`, `setMode`, `moveHandle`, `autoHandles`, `refreshAuto`; converters `toCubics`, `toSegmentValues` for Paper, `trace` into any `PathSink` (Path2D, a canvas context or Pixi's Graphics), `toPath2D`, `toCommands`), `flatten.ts` (`toleranceFor(zoom, dpr)`, `exportTolerance`, `flattenPath`, `flatten`) and `pack.ts` (`pack`, `unpack`, `transferables`). Nothing in the app uses them yet: 2.x draws with them. Differences from the plan:
  - **The flattener is ours, not adaptive-bezier-curve.** fast-check found two shapes where AGG's flatness test goes wrong: a loop whose ends nearly meet (0.026 off at a 0.01 tolerance) and a spike that doubles back on itself (1.4 off at 0.01, 140 times the tolerance). AGG measures the control points against the chord *line*, which says nothing when the ends meet or the curve folds back, and splitting the curve first did not cure the spike. The replacement is 20 lines of halving with an exact test: a cubic lies inside the hull of its control points and the distance to a segment is convex, so when both controls are within the tolerance of the chord *segment*, the whole piece is. It still adapts (a straight path is just its corners; a 100 px circle at 0.25 px takes 17–128 points). The package and its licence entry were taken out again; `geometry.d.ts` is not needed.
  - **The zoom bucket settles its last step with exact doubling and halving**, since `Math.log2` can round at a band's edge (2^k·(1 + 6e-16) came out as k).
  - **Point modes:** smooth keeps each handle's length and lines them up along in→out; symmetric mirrors them at their average length; a point with no handles takes auto handles first, so smooth and symmetric always have a direction; moving a point refreshes the auto handles of it and its two neighbours. On a straight closing side `trace` draws only the close (the close is that line).
  - **Packed geometry** writes a straight segment as a cubic with its controls on its ends (the plan's three commands), and `unpack` gives absolute segments per path with its object.
  - Checked: unit (insert then delete restores ids and coordinates; ids never reused and no edit renumbers another point, over random edit runs; chunks stay 1–256 and one edit copies one chunk; a mode change keeps the point; smooth, symmetric and auto rules; flattening within the tolerance sampled over random paths, the loop and the spike; the bucket is a power of two, the same within a 2× band and halved per band; pack and unpack exact to float32; the buffers transfer), 298/298 with the rest, lint, typecheck. The geometry tests ran 7 times with fresh random cases.
  - **Fixed on the way (own commit):** the 300,000-object refusal counted the keys twice (60–90 ms each) and took 530 ms in a loaded run; it now counts once (57–79 ms alone).

- **1.9** done. `kernel.ts` (`kernel`: `boolean`, `offset`, `outline`, `simplify`, `polyBoolean`, `polyOffset`, `area`, `bounds`, `nearest`, `contains`; `guardLog`), `scene-index.ts` (`SceneIndex` on rbush) and `tests/fixtures/shapes/awkward.ts` (20 cases). Installed, pinned exactly: `paper` 1.0.0-rc.1, `clipper2-ts` 3.0.0, `bezier-js` 6.1.4, `rbush` 4.0.1, `earcut` 3.2.4 (the version Pixi already brings; nothing uses it yet, 2.x does), and dev `paper-legacy` (`npm:paper@0.12.18`); licence entries for the five (bezier-js has no licence file, so its MIT line comes from the head of its source). None of them is in the app's bundle yet: nothing imports the kernel until 2.x, so the first load is unchanged (327.5 KB of 332). Differences from the plan:
  - **Paper 1.0 works on plain path data** (`paper/boolean`, `paper/offset`, `paper/smoothing`): no scope, no items, no canvas, and it runs in Node, so the kernel and most of its tests need no browser.
  - **The guard compares areas with Clipper2 as the plan says, plus the operands' bounds for booleans**, with 1e-3 of the larger operand's area as the slack. Offsets and outlines use 5e-3 instead: the two libraries finish a miter past its limit differently (Clipper squares it, Paper bevels it). A variable-width outline is checked for finite numbers only, since Clipper2 has no counterpart. Clipper2's precision is chosen from the shapes' size (scaled coordinates under 10^12, at most 8 decimals), since its default of 2 decimals would round a 0.001-wide shape away.
  - **The fallback checks its own refit.** Paper's curve fitter checks its error only at the input points; refitting Clipper2's polygon where a circle meets a square came out 5.5% too big. A refit that moves the area by more than 1e-3 is not used: the polygon is, thinned to 1e-4 of the shape's size by Clipper2's own simplify.
  - **How often the guard steps in:** Paper rc.1 passes every boolean, offset and dashed outline on all 20 awkward shapes; the one fallback is the near-degenerate sliver's mitered outline, the corner difference above. So `kernel-guard.test.ts` makes Paper fail on purpose (a throw, a NaN, a valid shape of the wrong size) and checks that each is caught, with the right reason, and replaced by an area within 1e-3.
  - **rc.1 against 0.12.18** (snapshot written for review): they agree on everything but the self-crossing star under evenodd, where 0.12.18 fills the star's middle (its intersection with a square in the middle is the whole square, 3,600) and rc.1 leaves it a hole as evenodd says (417, which Clipper2 confirms).
  - **`contains` against `isPointInPath`:** the canvas answers in float32 with fixed near-zero cut-offs, so it got the 0.001-wide circle wrong; each shape is scaled to ~1,000 px in its own coordinates for the comparison (a canvas transform is not enough). Points within 1e-4 of the outline are skipped, as both answers are right there.
  - Outline profiles map our `{t, left, right}` to Paper's `{offset: t, width: left + right}` until 6.15 settles what a profile means. Dashes in the fallback use a small polyline dasher.
  - Checked: unit (every awkward shape × every op passes the guard or is approximated and none throws; the four forced failures; 120 random rectangle and circle pairs: union area = inclusion-exclusion within 1e-3, with the overlap from Clipper2 on densely sampled polygons; exact areas and curve bounds; nearest; contains under both fill rules; polygon booleans and offsets; simplify; the scene index after loads, moves and removals), 330/330 with the rest; browser (`kernel.browser.test.ts`: the rc.1/0.12.18 comparison and 10,000 points against `isPointInPath`); lint; typecheck; the licence check; the bundle check.

- **1.10** (built on the branch `clipper2`; merged into `main` on 2026-12-23, when the user approved the Offset rings change below). geo's booleans and offsets, and with them the Offset and Boolean nodes, run on Clipper2. `scripts/vendor.mjs` builds `public/vendor/clipper2-ts@3.0.0/clipper2.iife.js` (Vite library mode, IIFE, global `Clipper2`) once per version, for libraries marked `build` in `libraries.json`; the `clipper` library keeps its id and now loads that file; `geo.js` uses `globalThis.Clipper2` (same ×1000 grid, nonzero fill, join and end mapping, arc tolerance 0.25 × 1000) and falls back to `ClipperLib` while both exist. Per decision 1-B, a new `clipper-legacy` library keeps clipper-lib's file, unmodified, for sketches that call `ClipperLib` directly (none of the fixtures or presets does). Differences from the plan:
  - **The gate compares regions, not ring lists.** The plan's "area, ring count, holes and box within 1e-6" cannot hold: Clipper2 splits an xor's touching rings differently (10 rings against 3, the same region), and places round-join arc points differently (1e-4 to 2e-3 of the area, inside the same 0.25 arc tolerance). So the area where the two results differ must fit in a band along the outline: two grid steps (0.002) for booleans, miters and butt ends, 0.25 where a join or end is rounded. Booleans match exactly (zero difference) on every awkward shape; miters and butt ends too.
  - **Degenerate shapes are tested apart.** On rings with no area, paths that go out and back, needles and single points the libraries disagree, and Clipper 6 is not consistent with itself there (a 3 × 3 square around a point plus a spike came to 10.5). geo now cleans paths before Clipper2 exactly as Clipper 6's `AddPath` did (repeated points in a row, a closing point that repeats the start, closed rings under 3 points), and shrinking a ring with no inside gives nothing, as before; beyond that, degenerate shapes only have to stay finite and never throw. The random sets use points on a 0.01 grid without spikes, and offsets run one ring at a time (with several rings wound opposite ways, the libraries break the "which ring is the outline" tie differently; the ring and "B" shapes with holes agree).
  - **The picture gate: one preset changes.** Offset rings draws dashed lines along offset rings; the rings are where they were, but Clipper2 starts each ring at a different point and spaces round-join points differently, so the dashes shift along them (831 px on the preset golden, 1,823 on the old-project golden, 1,824 on the web page; 42 pixels change strongly). Everything else is pixel-identical: Voronoi stained glass (`geo.inset`), the boolean-node fixture and all other presets and fixtures. Waiting for your sign-off (decision 1-B) before it goes into `approved-differences.json` and clipper-lib is removed (the second commit).
  - Checked: the parity gate 22/22 (5 runs), unit 352/352, lint, typecheck, the licence check, pixel 41/42 and golden 64/67 (Offset rings three times; geo-boids is the known watchdog flake). The e2e run was stopped by the system for low memory; it runs again before the merge. The merge: the user approved the dash shift; `approved-differences.json` lists Offset rings' four frames and its GIF, MP4, WebM, SVG and web page exports (all from the same shift), and the preset golden `tests/fixtures/presets/geo-offset-rings.png` was written again and looked at (the same rings and colours, dashes moved). After the merge, all 37 web page goldens pass, golden 66/67 (geo-boids, the known watchdog flake; it passes alone), browser 83/83, e2e 63/63 (one worker), unit 424/424, pixel 42/42, lint, typecheck, licences.
  - **Sketch workers fetch geo.js and nodes.js themselves** (`src/geo/urls.ts`, `?url`; the worker drops their `export` and runs them, as it already did with the text). The page sent their 75 KB of source to every worker in its init message, so it was all on the first load; with Clipper2's code in geo.js the page went to 332.8 KB of 332. Now: 310.9 KB. Exported web pages still inline the same text (`source.ts`).
  - **A web page golden failed only against a stale dev server:** Playwright reuses a running dev server, and one started before the merge did not know the new library's version, so the page fetched the app's HTML for Clipper2 and drew nothing. With a fresh server it passes.
  - **Second commit, `chore: remove clipper-lib`:** clipper-lib left `dependencies` and geo's `ClipperLib` branch is gone (geo needs `Clipper2`; joins, ends and path cleaning unchanged, so pictures are too). Per DECISION 1.B, the unmodified `clipper.js` 6.4.2 is kept in the repo (`vendor/clipper-lib@6.4.2/`) as the opt-in library "Clipper 6 (legacy)" for sketches that call `ClipperLib.` directly: a `libraries.json` entry can carry `source` and `version`, which `scripts/vendor.mjs`, `vite.config.ts` and `scripts/build-licences.mjs` read instead of `node_modules` (the licence page keeps only the file's leading licence comment). `clipper-parity.test.ts` needed Clipper 6 inside geo, so its gate ran its last time with the first commit; `geo-clipper.test.ts` keeps what stands without it (the degenerate shapes, flat rings shrinking to nothing, exact square areas, the missing-library message). `display.spec.ts` now waits for the camera hook before reading it (it raced the canvas's lazy load on a busy machine). Checked: geometry tests 109/109, unit 406/406, golden 66/67 (geo-boids, the known watchdog flake; it passes alone), pixel 42/42, e2e 63/63 (one worker), lint, typecheck, licences, bundle 310.7 KB.
- **1.11** FastNoiseLite and looping noise in the engine. `src/features/geometry/noise.ts`: `createNoise(seed)` → `noise2`, `noise3`, `fractal({type, octaves, lacunarity, gain})`, `cellular({distance, returns, jitter})`, `warp({amp, frequency})` on FastNoiseLite 1.1.1 (OpenSimplex2 at frequency 1, the scale of `geo.noise`); `loopNoise(seed)` → `(x, y, t, period, radius?)`, simplex-noise 4D on the circle, seeded by our mulberry32. `geo.fnl(seed?)` gives sketches a configured FastNoiseLite; `geo.noise` is untouched (a snapshot of its values guards it). Node layers: `nodes.runner({ noise: 2 })` makes the four noise nodes read FastNoiseLite; `nodes.runner()` (every layer in existing documents) keeps `geo.noise`. The version travels in the layer's code (`noiseOf(code)`), so migrate sets the Generator's `noise` from it, `codeOf` writes it back, and the graph action keeps it; the Node graph preset now makes `noise: 2` layers. simplex-noise moved to dependencies; both licences listed. Differences from the plan:
  - **FastNoiseLite is not inlined into `GEO_SCRIPT`.** That put 23.7 KB gzip into the first load (351.2 KB, budget 332). Instead `scripts/vendor.mjs` copies it to `/vendor/fastnoise-lite@1.1.1/`, and the sketch worker fetches it synchronously the first time `geo.fnl` or node noise asks (a worker may block; later layers read it from the browser cache), through a new `createGeo(seed, { loadNoise })` option. Exported pages inline it (`FNL_SCRIPT`, inside the layer's own function, so no global name leaks). First load: 328.3 KB.
  - **`warp` is two offset noise reads,** because FastNoiseLite 1.1.1's `DomainWrap` only accepts its own `Vector2`, which the package does not export.
  - **`loopNoise` takes the seed first** (`loopNoise(seed)(x, y, t, period)`): it repeats exactly at `t + period` for whole frame numbers (property test, 500 runs); for fractions as far as `t % period` is exact.
  - Checked: noise tests 9/9, a new e2e (an old node layer draws exactly as before, the same graph as a new layer draws differently with FastNoiseLite, its web page export runs without errors), unit 339/339, lint, typecheck, licences, pixel fixture spec 42/42, golden 66/67 (geo-boids, the known watchdog flake), e2e 52/52 (one worker; the parallel run was stopped by the system for low memory).

- **1.12** The evaluator core, pure and tested without a worker (`src/features/evaluator/`): `Replica` (the document kept in step by the store's Immer patches, each bumping one global counter on the part it touched: source, modifiers, style, transform or meta; `versions.ts`), the three stages per object (geometry, styled, placed) cached by input versions plus the frame when timeful, `demand.ts` (drawn objects in the view grown by 25% run in full; out-of-view animated ones, hidden-but-read ones and everything read run geometry only; previews full; an export everything drawn), `checkpoint.ts` (`Superseded`, a yield every 8 ms by `scheduler.yield` or a `MessageChannel` post), the copy context with `hash32(docSeed, objectId, copyId, frame)`, per-stage timings and the `shuffle` order check. `src/features/document/order.ts`: references by modifier inputs and link controllers, `canReference` (refuses loops), dependency `levels`. The node `runner()` now keys nodes by version numbers (an unchanged node object is not looked at again; a new object with equal contents keeps its version) and takes `shuffle`, which permutes the order inputs are evaluated in. Differences from the plan:
  - **"Same result" compares the value and its bounds as text** (JSON), not packed bytes: the stages' values are not all geometry (a sketch's is what it is asked to draw), and packing to float32 would call different doubles equal. The first version compared values only and kept stale bounds when a placement stayed while what it placed grew; a test caught it.
  - **Code objects in the core:** generators really run their graphs (Node, the real `nodes.js`, FastNoiseLite noise for `noise: 2`); a sketch's geometry stage is its resolved params, as its pictures come from the worker in 1.14. Shapes' styled stage resolves the style for now; 1.13 plugs the style compile in (the `style` option).
  - **`canReference` is not yet called by an op:** no op connects objects until modifiers (Phase 4) and links (4.17); `levels` already finishes a hand-edited file with a loop.
  - Checked: evaluator tests 15/15, among them the order check (20 shuffled orders, frames 0 and 37, on all 36 fixtures, S, M and a shape document with references: byte-identical) and the runner's cache (same text, equal new text, the same node objects: nothing reruns; one edited node: it and what follows); unit 353/353 before the new tests, lint, typecheck; pixel fixture spec 42/42 (node layers draw exactly as before with the versioned runner), golden 66/67 (geo-boids, the known watchdog flake), e2e 52/52 (one worker).

- **1.13** The style compile skeleton (`src/features/style/compile.ts`): `compileStyle(geometry, style, ctx)` gives `CompiledItem`s (`kind`, packed paths, resolved paint, opacity, blend, fill rule; clip, feather and offset carried for Phase 6). A solid fill and a plain stroke pass through (the stroke keeps width, cap, join and miter limit); a dashed stroke, a variable width (`profile`), inside or outside alignment (twice the width, cut to the shape by a boolean) and a gradient along the stroke (64 slices of equal length, butt-ended between slices, each filled with its colour sampled in sRGB or OKLab, the dash pattern running on across slices) become filled outlines from `kernel.outline`. Items that are off are never pulled (a test spies on the kernel). The evaluator's styled stage now runs it for shapes. `style` joins `document` and `geometry` as a shared feature in `.oxlintrc.json`, since the evaluator imports it. Checked: compile tests 9/9 (a dashed circle covers dash × perimeter × width within 1%; the 64 slices together cover the whole stroke within 1%; inside and outside strokes have the exact area), the browser test (a dashed circle and a dashed round-capped star drawn from the compiled fills by Canvas 2D and by Pixi differ, at pixelmatch 0.1, in under 2% of the stroke's pixels, all at edges) 2/2, evaluator tests 15/15 with compiled styles (the order check included), unit 363/363, lint, typecheck. Nothing in the app imports the evaluator or the style step yet (1.14 and 1.21 do), so the pixel, golden and e2e suites are untouched by it.
- **1.14** The evaluator worker, mailbox and picture cache. `src/features/evaluator/`: `protocol.ts` (`EvaluatorApi`: `open`, `patch` (a batch of the store's patch events, a load included), `supersede`, `evaluate`), `service.ts` (the worker's work apart from the worker, so a page test can run it), `evaluator.worker.ts` (comlink; bitmaps and the bounds and live geometry buffers transferred), `settled.ts` (runs: consecutive Shapes, broken by a Sketch or Generator, a mask pair or the edge of a group that does not blend normally; each drawn by Canvas 2D on an `OffscreenCanvas` over the requested rect, capped at 16 MP, at zoom × dpr × density), `client.ts` (`Mailbox`: one request in flight, one pending slot, `supersede(gen)` at once, stale answers dropped with their bitmaps closed; drafts at half density and one final 150 ms after the last change; `feedPatches`: the store's patch events once per frame; `createEvaluatorClient`: starts the worker on first use, a worker that fails is dropped and the next request starts a fresh one). `src/features/canvas/picture-cache.ts` (LRU by bytes, pinned pictures kept, closed on eviction, `run:<key>:<version>:<scaleBucket>` and `crisp:<id>:<frame>:<density>` keys, 256 MB by default; View menu ▸ Picture cache: 128 MB, 256 MB, 512 MB or 1 GB, saved on this computer). The HUD has an Evaluator line (the slowest object's geometry + style + raster time, with its name) and the cache line adds the picture cache. `src/app/use-evaluator.ts` starts all this only when the document holds a Shape. `sketch-host/boot-queue.ts`: new sketch hosts boot at most four at a time, the top layer first; each host's watchdog starts with its own start. The dev-build button "Add test shape" (DECISION 1.G) adds a star with a fill and a dashed stroke; production builds leave it out, and its code loads on click. The reference documents are now v2 files with AB's counts: S 50 objects (4 sketches, 46 Shapes), M 1,000 (12 sketches, 988 Shapes), L 10,000 (50 sketches, 9,950 Shapes); AB's modifiers, effects and Repeat join when they exist. comlink 4.4.2 is installed with its licence entry; it loads with the first Shape. First load: 330.6 KB of 332. Differences from the plan:
  - **Settled runs are not on screen yet.** The worker draws them and the cache holds them, but the display that shows them is 1.15. Until then the request covers the whole artboard at the zoom that fits it in the window (drawing L's 4K artboard at 100% put each run near 33 MB); 1.15 passes the camera's own rect.
  - **Patches go before each evaluation.** The first version sent patches on the next animation frame but the request at once, so the worker evaluated the document from before the change (an undone Shape stayed; opening L gave M's answer). The client now flushes waiting patches before every evaluation; comlink messages arrive in order.
  - **"On screen first" in the boot order** waits for 1.15, which knows the view; until then it is top to bottom.
  - **Drafts lower the density only;** the 4× flattening tolerance needs the zoom-aware flattener in the style step, which comes with the display (1.15/1.16).
  - **The `open-project.m.first-picture` perf run and the re-recorded `perf/baselines.json` are left to the phase gate.** A perf run needs a production build and most of the free memory (about 1 GB here); the gate runs the whole perf suite anyway, and the new documents change what S, M and L measure, so the baselines are re-recorded there once, with that reason.
  - L is a 15 MB file on one line (10,000 Shapes with their full Params). It is seeded and only changes when `npm run refdocs:update` runs.
  - Checked: boot queue 3/3, mailbox and patch feed 4/4 (100 requests in 50 ms give 2 evaluations and only the latest answer is applied; the stale one's bitmap is closed; drafts then one final), picture cache 5/5 (LRU, pins, an L-like run of 300 frames × 50 runs never above 256 MB, the cap's range), runs 6/6, the worker browser test 3/3 (a Shape fixture through the real worker against the service in the page: pixelmatch 0 at threshold 0; timings for every demanded object; live objects left out of the run with their geometry returned), a new e2e (Add test shape starts the worker, the HUD shows "… ms · Test shape", Undo is followed; M and L open with every Shape evaluated, the cache within its cap, and L's 50 sketch layers boot with none stopped by the watchdog), evaluator core 15/15 on the new S and M, unit 381/381 (the 300,000-object timing test failed once in the loaded full run and passed alone), browser 75/76 (geo-stipple's 300 ms first frame took 348 ms, and fails the same way without this step's changes: a slow machine), pixel 42/42, e2e 54/54 (one worker), lint, typecheck, licences, bundle.
- **1.15 (first half: the display layers and the overlay, not yet wired in)** `src/features/canvas/`: `display.ts` (`display.setLive(ids)`, the only call tools make: the ids go into the next request's `live` and the live layer, `[]` settles them; the canvas size; `visibleRect`), `settled-layer.ts` (one sprite per vector run over the world rect it covers, slotted directly above the sketch layer it follows, so runs and sketch pictures interleave in document order inside the board's clip and blend pass; the picture cache keeps owning the bitmaps), `live-layer.ts` (live Shapes drawn by Pixi `Graphics` from the worker's packed geometry and compiled style, with the placement matrix; curve smoothness follows the zoom), `handles.ts` (the handles' layout in screen px snapped to device pixels, hit testing, and the move, scale, rotate and nudge maths of the SVG handles), `overlay.ts` (a screen-space render group: axis-aligned lines are filled rectangles one device pixel thick, turned lines `pixelLine` strokes; handles 8 px, stem 24 px, knob 4.5 px, 4.5 px of reach), `css-color.ts`. The evaluator is now asked for the camera's visible rect at its zoom × dpr, once the camera has rested 150 ms (panning scales the sprites already shown), and the worker sends live objects' matrices. State page `states/canvas-overlay`: idle, hover on each grip, each grip being dragged, locked, a rotated layer, a layer 100,000 px away, DPR 1, 1.25, 1.5, 2 and 3, zoom 1%, 100% and 6400%, demo and worst-case data; every stage also works by hand. One shared Pixi renderer draws all of them, so the page holds one WebGL context. The settled and live layer code loads with Pixi, not with the page: first load 331.3 KB of 332. Differences from the plan:
  - **The overlay is not wired into the editor yet.** The plan has the state page signed off before the SVG handles are replaced; the second half deletes `<svg class="transform-handles">`, wires the overlay and its pointer and key handling into the viewport, and runs the GPU pan-zoom and S2 drag checks.
  - **No `SmoothGraphics`:** it is a Pixi 7 package. Pixi 8's `Graphics` is used, and its `bezierSmoothness` is renderer-wide, so the live layer sets it from the zoom before each rebuild (0.5 at 100%, smoother closer in).
  - **The break-ui pass found nothing to fix in the overlay.** DPR 3 looked broken in a screenshot taken at DPR 1, because the 3× canvas was shrunk; captured at DPR 3, the top edge is exactly one lit device row. At 1% the handles overlap on a tiny box, as the plan expects (the hit order is knob, then corners).
  - **The L boot check now opens L's 50 sketch layers without its Shapes.** With the Shapes, the 51 full-screen runs composited by SwiftShader (the test browser's software GPU) starved the booting workers, and one to three p5 layers hit the 10 s setup watchdog; with the 1.14 commit they did not, because nothing drew the runs then. Looking again at the watchdog after a busy main thread, and asking the worker only when the camera rests, did not change it. The real-GPU run in the second half checks L with its Shapes.
  - Checked: handles 15/15 (sizes 8 ± 0.5 px on whole device pixels and lines on pixel centres at DPR 1–3; the same screen size at zoom 1%–6400%; the stem on a turned or flat box; hit order and reach; locked; 100,000 px away; move, Shift axis, scale, rotate, 15° steps, nudge), V4 in the browser (the overlay read back at DPR 1, 1.25, 1.5 and 2: no line pixel between 35% and 65% grey, the antialiased knob and the 60% anchor cross aside), V5 (corner squares 8 ± 0.5 px, the box edge one device pixel, at DPR 1 and 2), a display e2e (two Shapes show on the canvas through the settled layer; with the half-transparent one live, the pixel under it is still 50% white over red, never the 75% a double draw gives; settled again, the same), evaluator e2e 3/3, unit 396/396, pixel 42/42, e2e 54/55 before the L check was split (that check, above), then the viewport specs 27/27, lint, typecheck, bundle.
- **1.15 (second half: the overlay wired in; the real-GPU checks)** The state page was signed off on 2026-12-23. `sketch-viewport.tsx`: `<svg class="transform-handles">` and its CSS are deleted. The overlay loads with Pixi (beside the settled and live layers) and sits last on the stage, in screen space. It is laid out again in the camera's own frame callback (no React render while panning), and its ink follows the View menu's ground. The canvas host takes a press on the canvas in the capture phase when `hitTest` finds a grip: Space and the middle button still pan, and buttons and banners over the canvas keep their clicks. `data-grip` on the host gives the cursor; the pan cursors win. Keyboard focus and the accessible name ("… on the artboard: X, Y, scale, rotation", which the slices spec reads) moved to a `role="application"` element laid over the selected box that takes no pointer; arrows nudge 1, Shift 10. Test hook `handles()`. New `npm run perf:gpu` (`perf/gpu.config.ts`): headed Chrome on this machine's GPU at DPR 1.25, results and baselines suffixed `@gpu`, so the SwiftShader ones are never overwritten. Differences from the plan:
  - **S2 found three real costs, all fixed here.** (1) The worker redrew and re-sent every run on every request, and the client re-cached and re-uploaded all of them: L's 51 runs per drag frame, frames up to 1 s. Now each request carries `have` (the `runId`s the client still holds: key, rect and scale) and the worker answers those with no bitmap; a picture the client already holds is kept and the copy closed. The cache key now covers the rect, because a run picture over another rect at the same zoom replaced the one a sprite still showed. (2) L's 51 full-screen runs (~500 MB) are more than the 256 MB cache: storing one evicted another of the same answer, so the client kept asking again. An answer now pins its keys before storing (`pin(keys, true)`). (3) `hasShapes` scanned 10,000 objects on every store change; it now checks the last Shape found first.
  - **A live object moves on the main thread.** With latest-wins, each drag frame's request superseded the last before it was answered, so the shape did not move until release. A move, turn or resize changes only the matrix, so the client places the worker's last drawing from the document's transform (`moveLive`, using `evaluator/matrix.ts`, split from `settled.ts` so the app does not load the geometry code). Answers arriving mid-drag are placed at the current transform too. A transform with keys, links or extras keeps the worker's placement. The live layer keeps each object's `Graphics` while its drawing and smoothness are unchanged, and only sets the matrix. The canvas reads live objects from a source (`live: LiveSource`) instead of a prop: moving them through React re-rendered the whole canvas each frame (about 5 ms on L).
  - **Test picture reads leave the handles out.** `readComposite` and `readScreenPixel` render the stage, which now holds the handles; the anchor cross landed on the palette spec's centre pixel. They hide the overlay while they render, as the SVG handles were never in the canvas.
  - **The knob is not antialiased in the editor:** the viewport's Pixi app runs with `antialias: false` (the layers' own pixels must stay exact). Lines are unaffected, since they are filled device-pixel rectangles or `pixelLine` strokes.
  - Checked on the GPU (`ANGLE (NVIDIA GeForce RTX 4060 Laptop GPU, D3D11)`, DPR 1.25): pan/zoom p95 frame 7.1 ms (budget 16.7), p95 draw work 0.6 ms, 0 long frames, no React commits. **S2** on all of L (50 sketch layers and 10,000 Shapes), started once 30 frames in a row are calm (L's paused sketch layers can still be delivering their last 3840 × 2160 pictures, frames of 1 s that are opening, not dragging): 5.5–6.5 ms main-thread work per frame over four runs (budget 8), p95 frame 7–14 ms, the live shape 0 frames behind the document (p95), the settled runs unchanged through the drag. Before the fixes: 35.8 ms per frame and 1,007 ms p95 frames, and the shape did not follow at all. **L opened with its Shapes: no layer hung or failed** (the check SwiftShader cannot run, see the first half). Also: handles e2e 3/3 (move, Shift-move on one axis, scale to 50% about the anchor, Shift-rotate to 90°, arrow nudges after a drag; a locked layer: nothing grabs, no grab cursor; Space-drag over the box pans and leaves the layer alone), the camera spec's 8 px check read from the overlay, service browser 4/4 (a held run is not drawn again, a held run over another rect is), unit 396/396, browser (evaluator and canvas) 10/10, e2e 58/59 then 11/11 and the canvas specs 26/26 after the fix above, pixel 42/42, unit 395/396 (`core.test.ts` cancellation timing, run straight after the GPU run; 15/15 three times alone), lint, typecheck, bundle 331.9 KB of 332 (the run-skipping and live-move code is on first load: 0.6 KB; decision 1-J is due before 1.21).
- **1.16** Crisp replay and Draft quality. `src/features/canvas/crisp.ts`: `crispDensity(k, dpr, w, h)` (from `k × dpr > 1.25`: `ceil(k × dpr)` clamped to 1–4, lowered until w × h × d² ≤ 16 MP), the 150 ms wait, and the View menu's Quality (Full or Draft, saved on this computer; exports are unaffected). Paused, 150 ms after the camera or a new picture rests, each sketch layer that needs more density is replayed by a cold worker of its own at that density from frame 0, so accumulating sketches are exact (`sketch-host/crisp-replay.ts`, loaded on the first replay; `HostPool.crispHost`). The answer goes into the picture cache under `crisp:<layer#picture>:<frame>:<density>` and is held (never evicted) while it is shown; the Refining badge shows meanwhile. A newer picture, playing, or another zoom step drops the replay. Vector runs were already asked for again at camera rest, at zoom × dpr (1.15). `sketch.worker.ts` clamps the density to 0.5–8 in steps of 0.5 and sizes the canvas `round(w × density)`; `host.ts` reports frame sizes in sketch units, so the sprite stays the layer's size at any density. Draft runs every sketch host at density 0.5 (the pool replaces its hosts) and asks the evaluator at half density. The crisp pass and the sprite's picture swaps load with Pixi (`canvas/crisp-run.ts`). First load: 331.6 KB of 332, 0.3 KB less than before this step. Differences from the plan:
  - **The live picture is kept under a crisp one, and shown again when the zoom no longer needs more.** The first version kept the crisp picture at every zoom, and the preview-equals-export pixel test failed: at 100% the 3× picture scaled down is not the 1× picture (87 pixels differ). Now 100% is the live picture again, exact, and zooming back in finds the crisp one in the cache with no replay.
  - **`replayCrisp` is not a `HostPool` method:** the pool lends a host (`crispHost`) and the replay code, which only runs on a zoom, loads with the first replay; it kept the page within the 332 KB budget.
  - **The sharpness test uses its own two-square document** (a white square over a black one on a 200,000-unit artboard), not the dev-build test star: at every zoom from 1% to 6400% the edge then crosses a flat black-to-white row, which a dashed star does not give.
  - Checked: crisp 5/5, picture cache 6/6 (a held picture outlives the cap until released), **V3** (paused, three zoom steps 50 ms apart: one replay, started 151 ms after the last, done in 120–241 ms under SwiftShader, at 3×; the crisp picture equals a 3240² PNG export at density 3, pixelmatch 0 at threshold 0; out to 100% and back: no replay), playing never replays and a seek while paused is sharpened at its frame, Draft halves the backing to 540² and Full restores 1080², **sharpness** (edge 1.46 device px at 1%, 10%, 100%, 400%, 1600% and 6400%; sharp again 172–381 ms after the camera rests, budget 400), unit 399/401 in the loaded full run (the 300,000-object timing test and a random-geometry area test; both 71/71 twice alone), e2e 63/63 (one worker), then the canvas specs 22/22, pixel 42/42 (41/42 before the fix above), lint, typecheck, bundle.
- **1.17** The input layer (`src/features/input/`, a shared feature in `.oxlintrc.json` beside `document`, `geometry` and `style`, since every tool from Phase 2 on uses it). `gesture.ts`: `GestureMachine` (Idle → Pointing → Dragging → Done | Cancelled): a press becomes a drag after 4 screen px (6 on touch), starting from the press point so nothing jumps by the slop; while dragging, the tool's `update` runs at most once a display frame with the latest pointer and keys, and once more at the release point before `commit`; a press that never moved is a click on release, with its count (double-click within 500 ms and 4 px); `cancel` drops any waiting update. `pointer.ts`: `followPointer` captures the pointer and hands over every coalesced position. `modifiers-keys.ts`: Shift, Alt and Ctrl (⌘) from the keys themselves (by `e.code`, both sides), cleared on blur, synced from each pointer event's flags; a change re-runs a drag at once, in the key's own event (S9). `LegacyStore.gesture(label)`: a v1 action re-applied from the gesture's start on every update (D8) through `store.gesture`, one undo step on commit, none on cancel or when it ends where it began. The canvas handles now drive transforms through all this (`onTransformGesture`): one undo step per drag however long it pauses (before, 600 ms without moving split a drag in two), Esc puts the layer back (and goes no further, so it does not also leave focus mode), Ctrl+Z mid-drag does too (the store's rule). Nudges read the arrows by place (`e.code`) and Shift from the event or the tracker; a held arrow is one step through the existing `transform` merge key. Differences from the plan:
  - **Predicted events are not used:** a transform needs only the latest position and nothing it predicts is ever committed; a stroke tool can take them for its preview (Phase 6).
  - **Selection and double-click on release** are in the machine (`click(at, keys, count)`); the canvas has no click action yet (the select tool is Phase 2), so a press on a handle that never moves just ends.
  - **"Undo and redo reach the settled picture in 100 ms on doc M" is a perf check** (`perf/undo-m.spec.ts`, `undo.m.settled`), not an e2e one: on the dev server, React's development build (`jsxDEV`) and SwiftShader's compositing put long tasks of 57–124 ms after a 2 ms undo, so the e2e run read 95–355 ms while the worker's own work was 2 ms (one 750 × 655 run redrawn). On the production build: median 42–52 ms over 5 undos and redos, every one 38–65 ms. Timed while M's paused sketch layers were still delivering their last pictures, the first one read 230–2,285 ms, so the check waits for 30 calm frames first; that wait moved from `drag-l.spec.ts` into `perf/lib.ts` (`waitForCalm`).
  - **The numpad arrows with Shift on Windows** (NumLock on) arrive with Shift reported up, by the system itself; reading Shift from the keys does not change that.
  - Checked: gesture machine and modifier tracker 6/6, legacy gestures 2/2 (300 updates are one step and undo restores the start; cancel and back-to-start leave none), a new e2e 5/5 (a 300-move drag is one undo step and undo restores the exact transform; a 3 px wobble changes nothing; Esc mid-drag restores and moving on after it does nothing; Shift pressed with no pointer move snaps the rotation to 15° within that key event; 20 held-arrow repeats are one step and move 20 px), the handles, camera, slices and present specs 14/14 with it, perf `undo.m.settled` 42–52 ms (budget 100), unit 414/414, lint, typecheck.
- **1.18** Shortcuts and command search. `src/features/input/commands.ts`: one registry of `{id, label, group, keywords?, keys?, shownKeys?, checked?, when?, inFields?, repeat?, run}` (the newest registration of an id wins; `useCommands` registers from a component and always calls its latest `when`, `checked` and `run`), and `keyLabel` for the rows (Ctrl or ⌘). `keymap.ts`: `bindKeys` binds every command's keys with tinykeys 4.0.1 (by `e.code`, so a layout's letters do not move them) and rebinds when the registry changes; a key does nothing while typing in a field unless the command says `inFields` (Save, Open, Export, Focus mode, Search), nothing on key repeat unless it says `repeat` (Undo, Redo, zoom), nothing when its `when` is false, and nothing when something earlier already handled it. `app.tsx`'s keydown handler is gone: File, Edit, Layer, Playback and Focus mode register from the app; zoom, 100%, Fit artboard and Fit selection and HUD from `use-canvas-keys.ts`; Present, the snapshot, Split view, the View menu's toggles and Draft quality from the viewport. The Space tap and hold, Z and holding F5 stay key handlers of their own (they time the key's own events), and Space is shown on Play / pause. `command-search.tsx`: cmdk 1.1.1's `Command` inside the design-system `Dialog`, opened by Ctrl+K or F3 (also in fields), grouped and sorted by label, each row with its tick and its keys; a disabled command is listed but cannot be chosen; Enter closes the search, gives focus back and then runs the command. It loads on its own (`lazy-panels.tsx`, first in the idle order): cmdk and the Radix parts it uses are never on first load. State page `states/command-search` (empty query, a search, a keyword search, no results, 300 commands, an 80-character label, every row disabled; demo and worst-case data at 560 and 320 px). Differences from the plan:
  - **"Opens in ≤ 150 ms after first load" is a perf check** (`perf/command-search.spec.ts`, `command-search.open`), timed from the key's own event to the field on screen once the first picture is up. On the real GPU (`perf:gpu`): 27–41 ms, and 35–51 ms pressed while the app is still starting. Under SwiftShader, where the starter's 1080² pictures are uploaded in software as it plays, it read 42–244 ms (median 143) and 219–450 ms during startup: recorded, judged on the GPU. The search code itself arrives in 3–25 ms; the key is handled within 3 ms.
  - **Focus goes back on close from the component**, not from the dialog: the search leaves the page as it closes, which a browser does not count as closing the dialog. The field also takes focus one frame after opening, because `showModal()` moves focus to the close button after React's own `autoFocus`.
  - **The test hook can count without running** (`__gac.commands.dry`), so the e2e can press every registered key, disabled ones included, and check that each reaches its one command exactly once.
  - Break-ui: every enabled row was greyed out (cmdk writes `data-disabled="false"`, which the menu's `[data-disabled]` rule matched), the keys' outlines stayed grey on the highlighted row, and an unbroken search word ran past the no-results message. All fixed.
  - Checked: registry 3/3, keymap 1/1, a new e2e 3/3 (each of the registered keys reaches its one command once and no two share a key; Shift+0, Ctrl+Z and Ctrl+\\ still act, once; Ctrl+K and F3 open search, Enter runs Zoom to 100%, Esc gives focus back, a disabled Undo is listed but not chosen), the keys, View menu, camera, present, snapshots, handles, gestures, dialog, lazy panels, HUD, crisp and licences specs 48/48 with it, unit 417/417, lint, typecheck, design and licence checks, bundle 314.5 KB of 332 (tinykeys, the registry and 1.17's input layer together: 3.8 KB more than after 1.10).
- **1.19** The export worker. `src/features/export/encode-core.ts` (worker side): composes each frame with `compose.ts`, unchanged, and writes it: PNG and PNG sequences (`convertToBlob`), GIF (Phase 0's single palette and `paletteIndexer`, both stages), MP4 and WebM (mediabunny `CanvasSource` on an `OffscreenCanvas`, `StreamTarget` into the file, or `BufferTarget` for a download). `export.worker.ts` runs one export at a time, writing frames in order. It is made on the first export and kept. `export-protocol.ts` holds the messages. `export-client.ts` holds `runExport` (the same signature as before, so the dialog and the test hooks are unchanged): it steps the sketch hosts through `renderFrames`, whose new `onLayers` hands over each frame's layer pictures uncomposed and transfers them to the worker, with at most two frames in flight. Cancel stops both sides; the worker removes the partial file before `runExport` rejects. A download is built in the worker and saved by the page. `encode.ts` keeps the formats, the codec check, `paletteIndexer` and `save`; the idle prefetch now loads only mediabunny, for the dialog's codec check. Differences from the plan:
  - **The worker gets the file handle, not a writable stream:** a `FileSystemFileHandle` can be sent to a worker as it is, and the worker opens the stream itself.
  - **Vector runs are not in the export yet; they move to 1.21.** The export still reads the v1 document, which has no Shape objects, and in Phase 1 shapes come only from fixtures and the dev-only Add test shape (1.G). 1.21 moves every surface to v2; the export's document becomes v2 there, and the worker draws runs with the evaluator core then.
  - **Video is not real time on M, and the export is not what limits it.** One second of 1080p60 takes 21–22 s on the real GPU (51–60 s under SwiftShader; it was 41 s in Phase 0, all on the main thread). Per frame, about 500 ms goes to the first masked layer's pixel read. The sketch workers' GPU canvases record their drawing and do it when a picture is first read, so that read is where M's twelve sketches actually draw. Handed over and closed unread, the same 12 frames take 1.2 s. A GPU canvas for compositing was tried: S took 14 s instead of 18 s, still far from real time, and it risks the exact pixels, so it was not kept. `export.m.webm-1080p60-1s` is recorded as a breach on the GPU; no step yet speeds up the sketches' own drawing. **Decision for the user.**
  - Checked: exports browser 11/11 (a new test: a video cancelled at frame 10 rejects as cancelled, stops before frame 20, leaves no file, and the next export works), golden 66/67 (every format's export the same bytes or decoded frames as stored; geo-boids, the known watchdog flake, 1/1 alone), pixel 42/42 (preview equals export, HTML equals export), e2e 14/14 (lazy panels with a new test: no export worker after the idle prefetch, one after the first export, still one after the second; crisp, palette, View menu and HTML export), perf `export.m.png-4k` 1.2 s on the GPU and 2.3 s under SwiftShader (Phase 0: 4.3 s; budget 3 s), **0 tasks over 50 ms** during the 1080p60 export on the GPU (and in the last SwiftShader run; one earlier run had two of 51 and 53 ms), lint, typecheck, bundle 314.6 KB of 332.
- **1.20** Autosave and loading in a worker. `src/features/project-io/project.worker.ts`, the project worker, keeps its own copy of the document, kept in step by the store's patches (sent at most once a display frame). The autosave sends only the project's name; the worker serialises its copy and writes `autosave/project.json` and `autosave/sketches/*.js` through OPFS sync access handles. Only the sketch files whose code changed are written, files of removed objects are deleted, and project.json goes last. Saves run 1 s after the last change, and at least every 10 s while editing goes on (`AUTOSAVE_QUIET_MS`, `AUTOSAVE_MAX_MS`); a load and a rename save too. Opening a folder, a single file or the autosave (read, parse, migrate, validate, copy a folder's assets) runs in the worker too (`project-load.ts`); the page posts the `File` or the folder handle. A document the worker opened is handed back to it by a token when the store loads it, never sent back. An autosave from before (`autosave.gac.json`) is migrated once: written in the new layout, then kept as `autosave.v1.bak.json`. `autosave-worker.ts` is the page's client; `storage.ts` keeps the pickers and the saves the user asks for. The worker's client and comlink load at boot, beside the app's code. First load: 312.4 KB, 2.2 KB less, since the v2 reader and the migration left it. Differences from the plan:
  - **A project worker of its own, not the evaluator worker:** the evaluator worker starts only with a document's first Shape and brings the geometry and style code with it. The autosave and opening are needed for every project, from boot.
  - **The editor still mounts once the autosave is read,** as before (now read in the worker), so nothing flashes; opening a project keeps the open editor until the new document arrives.
  - **The autosave's main-thread time is now what the page really spends:** sending the waiting patches and the call. Before, the timer measured only the part before the first `await`, and the serialising, done after it on the main thread, went uncounted.
  - **A boot is read once per worker:** React's development double effect asked twice, and the second read met a migration half done (the old file gone, the new one not yet written) and started fresh.
  - **Opening M is judged on the real GPU:** 854 ms to every first picture (budget 1 s). Under SwiftShader it read 4.5–10 s from run to run on this machine (7.0 s before this step, 7.5 s after, the same day), so it is noted there, not held to a baseline.
  - Checked: a new autosave e2e 4/4 (a rename reaches `autosave/project.json` with the code in its own file and a reload opens it; an old `autosave.gac.json` migrates, leaves the backup byte for byte, and the next start reads the new layout with nothing changed; edits every 250 ms for 12 s, then a reload with no chance to save, restore a state set at most 10 s before the end; a project opened in the worker is adopted and its next autosave holds the edits made after), perf `autosave.m.main-thread` 3.6 ms, `autosave.l.main-thread` 0.4 ms (budget 5), `startup.first-edit` 1,284 ms (budget 1,500), `open-project.m.first-picture@gpu` 854 ms, e2e 75/75 (one worker), unit 417/417, lint, typecheck, bundle.
- **1.21a** The panels' actions are written on v2 directly. `src/features/document/actions.ts` has `DocAction` (v1's action list without `load`) and `recipeFor(state, action)`, one Immer recipe per action that writes only what it changes, or null when v1's reducer would have changed nothing. v1's view of the order is rebuilt from the tree (`layerOrder`: the sketches and generators in drawing order, each in its top-level group) and written back by `writeOrder`, which changes only the arrays that differ, drops the groups v1 dropped, and keeps shapes where they are. `legacy-actions.ts` now dispatches these recipes (and gestures re-run them from the start); `reduce`, `fromLegacy` and `reconcile` are no longer on the action path. Differences from the plan, and what building it found:
  - **The old equivalence test was much weaker than it looked.** It drew its steps from fast-check doubles, which bunch at 0 and 1, so almost every step was undo, redo or the same last action; steps that make keys nearly never ran (and would have failed, since the two sides make different key ids). The new test (`actions.test.ts`, with the oracle moved to `src/test/v1-oracle.ts`) steps from a seeded generator, maps the key ids each side makes, and compares three things after every step: the v1 view, the saved v2 document and the session (against `fromLegacy` of v1's state), and undo/redo availability. 150 sequences of 60 steps run in the unit suite; 1000 were run once by hand (`ACTION_RUNS=1000`).
  - **Rules it pinned down**, all v1's: Run, a failed Run and any new graph drop the keys of params the code does not declare; a param the code does not declare exists only while it has keys, and its value is its first key's; Reset Params clears all param keys; Restore keeps only declared values; a generator's `graph` param holds only keys (the graph itself is the graph). Equal values (palettes are objects, and -0 is 0 as JSON saves it) write nothing, so they make no undo step.
  - **The oracle learned decision 1-H.** Folding a group is not an undo step, so undo and redo keep the fold; v1 restored its whole old state and lost it. The bridge always behaved the v2 way; the weak test never reached it.
- **1.21b** The app runs on the v2 store and actions with no v1 path between. `app-store.ts` (`createAppStore`) replaces the bridge: the v2 store, `dispatch(DocAction)` through `recipeFor`, gestures, `load(StoreState)`, and the panels' view. `legacy-view.ts` became `views.ts`: `docView(doc, session)` builds the view models (`LayerView`, `GroupView`, `DocView`, memoised per object as before); their types live in `src/lib/doc-view.ts`, because components sit below the features and may not import from them. `src/lib/document.ts` lost `reduce`, the `Action` union, its store (`createDocumentStore`, `useDocument`, `useHistory`) and the track helpers: it is now the v1 model the reader builds (types, `emptyDocument`, `tidyLayers`, `layerFromPreset`) plus `stackOf` and `editable`. v1's reducer is kept, unchanged, as the oracle in `src/test/v1-reduce.ts` (the property test, the v1 reader's tests and the old-projects golden use it). State pages run their actions through v2 (`src/states/doc-actions.ts`). Differences from the plan:
  - **The panels keep row-shaped view models rather than a selector per field.** `docView` is the whole-document selector `useDoc` reads, and the editor's slices (`createShells`, `selectedSlice`) work on it as they did; the panels name `LayerView` and `GroupView` (imported as their old local names, so the panel code is unchanged). Selectors over single objects come with the panels that need them (Phase 2's shape rows).
  - **Checked:** unit 416/417 (the one failure is the geometry kernel's random union property, two circles of radius 1 at x 0, y 0 and y 151 (seed -904283340); 29/29 alone; untouched by this step, noted for the gate), lint, typecheck, bundle 314.2 KB of 332, e2e 75/75 (in three runs of one worker: the whole run was stopped by low memory after 20), golden 66/67 (geo-boids' repeat check, the flake seen in 1.19: 1 failure and 1 pass alone).
- **Fix (after 1.21b):** the geometry kernel's area check flattened every path at the tolerance of the whole set (1e-5 of its diagonal), so a small shape far from another lost area: two radius-1 circles 151 apart measured 0.1% short, past the guard's 1e-3, and the random union test failed for that seed (-904283340). `polys` now flattens each path at least as finely as its own size asks. The union property is exact again (about 60,000 random cases), with the case kept as a regression test. Booleans themselves were right; the guard's areas are now more accurate, so it falls back less often by mistake. Checked: geometry unit 56/56, geometry, evaluator and style browser tests 8/8, lint, typecheck.
- **Fix (after 1.21b): the geo-boids flake was a real bug.** Presets that replay a simulation to the frame shown (Boids, Life, Falling bodies, Swinging chains) do every step of the replay inside one draw after a setting changes. The host's watchdog (5 s in the app, 30 s in the checks) only heard from the worker between frames, so a long replay looked hung: in the repeat check, Boids at its largest settings (4,000 birds, vision 150) replays 330 steps at frame 90 and passed 30 s on a busy machine; in the app, dragging Count to its top at a later frame could stop the layer. New `geo.working()`: a sketch calls it inside a long loop and the worker tells the host it is still working (at most every 200 ms; elsewhere, as in exported pages, it does nothing). The four presets call it in their replay loops; it is in `geo.d.ts` for the code editor. The repeat check now names the phase and time when a sketch stops. Checked: `working.browser.test.ts` (a 1.5 s draw under a 0.5 s watchdog finishes with `geo.working()` and is stopped without it) 2/2, Boids' repeat check 3/3 (one run 126 s, which failed before), Life, Falling bodies and Swinging chains 3/3, unit 417/418 (`a 300,000-object file is refused in 200 ms` took 219 ms under the full suite; 42/42 three times alone), lint, typecheck.
- **1.21c, first commit: the surfaces read the real Params, and the v1 writer and samplers leave the app.** `views.ts` keeps each `LayerView`'s v2 object (shells made by `createShells` link to it too, relinked on every pass so a reused shell reads the newest keys) and adds `layerParamsAt`, `layerTransformAt`, `paramsAnimated`, `transformAnimated` and `VIEW_RESOLVE`: they resolve the object's own Params through the shared resolver, so controllers and extras (later phases) will reach every surface without another change. A layer made outside a document (a preset thumbnail, a state page) has no object; for it the functions read the tracks passed in. The host pool, the export renderers (frames, SVG, web page), the canvas, the node editor and the inspector use them; `resolveLegacyParams`, `resolveLegacyTransform` and `LEGACY_RESOLVE` are gone. v1's `paramsAt` and `transformAt` moved to `src/test/v1-sample.ts` and `toProjectFile` to `src/test/v1-writer.ts`: only the oracle tests use them. The resolver fixture test now checks the view resolvers both ways (through the object, through tracks) against v1's samplers on every fixture.
  - **The action property test found one more case (3,000-sequence runs):** fold a new group, undo its creation, redo it. v1 brought it back folded (redo restored a whole saved state); v2 brings it back unfolded, because redo replays the recorded change and a fold is never recorded (decision 1-H). Kept as v2 does it; the oracle models it.
  - Checked: unit (document, lib, canvas, project-io, export) 289/289, action sequences 3,000/3,000, lint, typecheck.
- **1.21c, second commit: the export draws the document's Shapes; the leak and order checks.** The export client sends the v2 document (`sourceDocument(view)`: `docView` remembers which document each view was made from) with the job when it has Shapes. The export worker keeps an evaluator of its own (`src/features/export/shape-runs.ts`, `ShapeRuns`) and, for each frame, evaluates the whole artboard (`export: true`: every drawn object in full, no superseding) and draws each run with the settled-art code over the artboard at the export's own pixels per unit, so a shape's curves are drawn as curves at the output size (no cached picture scaled up). `mergeRuns` places each run where its bottom object sits in the drawing order, between the sketch layers' pictures, which now arrive named by layer. Strict: a Shape that cannot be drawn stops the export with its name and frame. A document of Shapes alone now exports (PNG, video, GIF); the SVG and the web page still record sketches only, and the dialog says "Nothing to export" for them. Differences from the plan:
  - **No tolerance setting:** the plan's "tolerance 0.1 px" assumed shapes would be flattened; the settled-art code draws the compiled paths as Bézier curves, which Canvas 2D renders exactly at any scale, so there is nothing to flatten.
  - **`evaluator` joins the shared features** in `.oxlintrc.json` (as `style` did in 1.13): the export imports the evaluator core, the first feature to do so; until now only `src/app` did.
  - **The leak test's export warm-up:** the first exports load and compile their code, about 9% of the page heap, which landed inside the reopen measurement (9.9% against 10%); measured apart, 10 exports add 0.04 MB and 10 reopens 0.3 MB. Three export-and-reopen rounds now run before the baseline, as the panel checks already did.
  - Checked: `export-shapes.spec.ts` (black Shape, red sketch square, white Shape at 2 px per unit: each in its place, the edge exactly on a pixel boundary; a Shapes-only document exports) 2/2; the export order check (S and M with their objects listed in 3 other orders, frames 0 and 37: the same drawing order and byte-identical runs) 2/2; `mergeRuns` 3/3; the leak test (heap +1.36 MB over the panel rounds, +0.44% over 10 reopens of M with an export each; WebGL contexts, workers and GPU textures back to the start); pixel 42/42; e2e (gestures, handles, slices, snapshots, palette, web page, present, evaluator, project v2) 31/31; browser 63/63; old-projects golden 37/37; unit (export, evaluator, document) 209/209; bundle 314.9 KB of 332, lint, typecheck.
- **1.22** WebGL context budget, context-loss recovery and cost badges (DECISION 1.E).
  - **Budget:** `CONTEXT_BUDGET = 4` lives in `src/lib/perf.ts` with the counter (`overBudget()`, and `lost()`/`lostCount()` for losses); the HUD's warning (Phase 0) now reads it. **Doc M plus an export went over it** (the canvas, M's two PixiJS layers and the export's own two: 5), so, as 1-E allows when a real document goes over, the preview lends its contexts: while an export runs (the dialog's `onBusy`, and the test hook), `pool.lendWebgl(true)` stops the preview's PixiJS layers, whose last pictures stay on the canvas, and `lendWebgl(false)` runs them again at the frame shown. Peak during an export of M: 3 (5 with the lending switched off). The shared-slot turn-taking (AB) is still not needed.
  - **Context loss, main canvas:** Pixi already calls `preventDefault` and remakes its own objects when the context comes back; the canvas now also drops the snapshot textures (they lived only on the GPU), marks every texture to upload again from the picture it keeps, and asks for a render (nothing else would draw a paused canvas). Back in 320–550 ms.
  - **Context loss, PixiJS layers:** the worker reports `contextLost`; the pool runs the layer again at the frame shown (an export's host stops with a message instead: restarting it would lose its place in the render). Back in 400–670 ms. The test makes its square in a render texture during setup, a picture that exists only on the GPU: Pixi rebuilds plain Graphics by itself, so the first version of the test passed without the fix. It counts the layer's restarts (it fails with the fix switched off), and the live count settles back to one context.
  - **Cost badges:** a layer whose own code takes more than `COST_BADGE_MS` (8 ms) per frame shows its time in the Layers panel, in place of its runtime or mask label (the label moves to the tooltip; next to the label, long names shrank to one letter at 248 px on the state page); a second or more reads as seconds (8.0 s); a layer with a problem keeps its problem mark. The time is new: the worker now sends the real time its sketch code took per frame (`codeMs`, smoothed on the host). The round-trip `drawMs` (drawing, copy and transfer) gave a quick layer a badge on a busy machine. The app reads the hosts once a second and re-renders the list only when a badge changes. State page `states/layer-list`: Cost badges (8 ms shows none, 9, 42; worst: 1.2 s on a broken layer, 8.0 s, a mask, long and right-to-left names).
  - Checked: `context-loss.spec.ts` 2/2, `context-budget.spec.ts` 1/1, `cost-badge.spec.ts` 1/1 and 3/3 repeated; with exports, project v2, slices, web page, present, evaluator, snapshots 26/26 (twice); pixel 42/42; sketch-host unit 6/6 and browser 2/2; bundle 315.5 KB of 332, lint, typecheck.

## Phase report

Gate run 2026-12-24 on `main` from `e052f26` (1.22) to `da73341`, on this machine (laptop on AC, Balanced power plan, other programs open, about 2 GB of RAM free). SwiftShader runs the automated suites; the real-GPU run (`npm run perf:gpu`, RTX 4060 Laptop, DPR 1.25) judges the speed items the plan puts on the GPU. **The machine was slow today:** old commits measured 1.5–2× slower than when their baselines were recorded (the 1.20 code: command search 210 ms against its 143 ms baseline, drag on L 12.5 ms against 5.9 ms). Every regression flag below was checked against old code on the same machine, the same hour.

### What was built

- **Document v2 (1.0–1.6):**
  - 36 old-project fixtures with frozen goldens (frames 0, 30, 60, 119 and every export format);
  - the v2 types and schema (objects by id, Params that hold their own keys, a 300,000-object refusal);
  - the v1 → v2 migration, run by v1's own reader;
  - the Immer store with patch history, a sliding merge window and gestures (one undo step each);
  - panels subscribed to their own slice, with one dispatch per animation frame;
  - project files v2 (folder or single file, code as files), opening v1 and v2.
- **Params from code (1.7):** Godot-style hints, soft and hard ranges, and one shared resolver.
- **Geometry (1.8–1.11):**
  - the path model and our own flattener (fast-check found two shapes AGG's flatness test got wrong);
  - the kernel on Paper 1.0, with a Clipper2 area guard and the 20 awkward shapes;
  - clipper-lib replaced by clipper2-ts behind a picture gate;
  - FastNoiseLite with looping noise, loaded on demand.
- **Evaluator (1.12–1.16):**
  - the pure core and the style compile skeleton;
  - the worker with its mailbox and the picture cache (256 MB);
  - the three-layer display and the pixel-snapped transform overlay;
  - crisp replay at rest, and Draft quality.
- **Input (1.17–1.18):** the input layer (one gesture model for pointer, keys and wheel); one command registry with tinykeys shortcuts and cmdk command search.
- **Off the main thread (1.19–1.20):** the export worker (compositing and encoding); autosave and loading in a project worker.
- **Switch-over (1.21a–c):** actions written on v2, the app on the v2 store with no v1 path, the surfaces reading the document's own Params, and the export drawing the document's Shapes. v1's reducer, writer and sampler stay only as test oracles in `src/test/`.
- **Context budget (1.22):** at most 4 WebGL contexts, the preview lending its Pixi contexts to an export, context-loss recovery (canvas and each Pixi layer), and cost badges in the layer list.
- **At this gate:** inspector sections show five rows with the rest under More (`MoreRows`), and the page-overflow fix below.

### Deviations from the plan

- **1.21 was built in three commits** (a, b, c) instead of one, so each switch-over could be checked against the oracle on its own.
- **Folding a group is not an undo step (decision 1-H),** and a recreated group comes back unfolded on redo; the v1 oracle models both.
- **1.10 was built on a branch** (`clipper2`) and merged on 2026-12-23, once its picture gate passed (one preset, Offset rings, starts its dashes at a different point on each ring; approved).
- **First load stays on the 332 KB budget (decision 1.J),** not 250 KB: FastNoiseLite and Pixi load on demand to stay inside it.
- **Video export is not real time:** the sketches themselves draw slower than real time (1 s of M takes about 22–30 s on the GPU). Recorded as a breach, not scheduled; your call is still open.
- **Speed items judged on the real GPU:** pan/zoom, drag on L and L's boot (from 1.15); command search, PNG export and opening a project (from 1.19–1.20); and, from this gate, layer selection and the warm preset picker. SwiftShader records these as breaches only: its software compositing holds the next frame (selection: 410 ms on SwiftShader, 39 ms on the GPU).
- **Per-step test scope** (your call): each step ran its own tests; the full suites ran at this gate.
- Smaller per-step differences are in the build log above.

### Measured budgets (gate run)

GPU = the real-GPU run; SS = SwiftShader.

| Budget (19 §3.3) | Measured | Result |
|---|---|---|
| Pan/zoom: main-thread work ≤ 8 ms a frame | 0.6 ms p95 (GPU), 1.6 ms (SS) | pass |
| Pan/zoom display frames ≤ 16.7 ms, no long frames | 7.2 ms p95, 0 long frames (GPU) | pass |
| Drag on L: ≤ 8 ms main thread a frame | 11.7 ms (GPU); the 1.20 and 1.21c code measured 12.5 and 12.8 ms in the same hour; 5.5–6.5 ms at 1.15 | **open:** machine speed, to remeasure on a quiet machine |
| The dragged object follows in 1 frame | 0 frames behind (p95) | pass |
| No task over 50 ms | none during export or pan/zoom (GPU) | pass |
| Scrubbing at 60 fps (4× slower CPU) | all main-thread time 6.5–13 ms a frame; interface work median 11–21 ms (GPU), same on the 1.20 code | **open:** the stricter interface-work reading misses 8 ms; not a regression |
| Layer selection ≤ 100 ms | 37–44 ms (GPU) | pass |
| Undo ≤ 100 ms | 33 ms (GPU), 39 ms (SS) | pass |
| Sharp again: starts at 150 ms, done ≤ 400 ms | `e2e/crisp.spec.ts` | pass |
| Opening a panel ≤ 150 ms | Code 38, Timeline 15, Nodes 8, Export 35 ms | pass |
| Opening a project ≤ 1 s | 721 ms (M, GPU) | pass |
| Command search ≤ 150 ms | 40 ms (GPU) | pass |
| Preset picker warm open ≤ 150 ms | 130–134 ms (GPU) | pass |
| Autosave ≤ 5 ms | 1.0 ms (M), 0.7 ms (L), 1.8 ms at 4× | pass |
| PNG 4K ≤ 3 s | 2.06 s (GPU); 2.26 s on the 1.20 code the same hour | pass |
| Video ≥ real time, no long tasks | 29.4 s for 1 s of 1080p60 (GPU); 0 long tasks | breach, not scheduled (see above) |
| Picture cache ≤ 256 MB | 256 MB default in `src/features/canvas/picture-cache.ts`; its test pans an L-sized scene for 300 frames and never exceeds it | pass |
| Heap ≤ +10% after 10 cycles | 0.11% (1.36 MB over the panel and dialog cycles, budget 2 MB) | pass |
| ≤ 4 WebGL contexts | 3 at most with L; 3 with M plus an export | pass |
| First-load JS within 332 KB | 315.7 KB gzip | pass |
| HUD ≤ 0.5 ms a frame | 0.03 ms | pass |
| No regression over 20% | see below | pass, after checking each flag against old code |

**Regression flags, each checked against old code:**
- SwiftShader: command search (198–226 ms against 143), warm picker (184–247 against 127), selection (410 against 58). The 1.20 code measured 210, 212 and 176–472 ms the same hour.
- GPU: PNG 4K (2.06 s against 1.35 s) and video (29 s against 22 s); the 1.20 code measured 2.26 s and 31 s.
- The first GPU run read about 1,000 ms for command search and pan/zoom: Chrome slows a hidden or covered window to one frame a second. Rerun with the window visible: 40 ms and 7.2 ms.
- The baselines were not re-recorded from today's slow runs; new GPU baselines were added only for metrics that had none.

### Checklist

1. **Every step's tests and `npm run check`:** 508/510. The two misses fail alone too, and are timing on today's machine, not code:
   - "a 300,000-object file is refused in 200 ms": 1.7–2.1 s. Plain `Object.keys` on 300k objects alone takes 140–211 ms in Node right now; the code is unchanged since `b498215`.
   - "geo-stipple: a full first frame in under 300 ms at 1080²": 338 ms. With the worker and geo.js put back to `acd5d6b`, 332 ms.

   Neither limit was loosened. Both need a rerun on a quiet machine.
2. **Preview equals export:** the pixel project, 42/42 (PNG, video, GIF, SVG and the web page; 0 skipped).
3. **Old projects:** `test:golden` 67/67 (the 36 fixtures' goldens and export hashes, the preset goldens, and the repeat check, with Boids now passing all three repeats), with `approved-differences.json` holding only Offset rings (9 frame entries, 1.10, approved 2026-12-23).
4. **Speed:** the table above.
5. **Complexity:**
   - **Nothing selected:** the toolbar, layers, canvas and inspector, plus the status line, as at Phase 0.
   - **Inspector:** no section shows more than five rows. Transform keeps X, Y, Scale, Rotation and Mask, with Anchor under More. Layer folds the p5 version. Parameters show the first five core Params, and every `more: true` Param folds. Libraries lists the ones in use first. Checked by `src/components/inspector.browser.test.tsx` on a 40-parameter p5 layer with every library on.
6. **Break-ui on the whole app,** driven in the real app with screenshots checked:
   - the cases: 1×1 and 16384² artboards; doc L (50 sketch layers and 10,000 Shapes) with a layer moved 100,000 px away (kept at 10,000, the transform's range), selected and fitted; a 200-character name in Latin and Japanese, every number Param at 10¹², scale 9999 and rotation 123456; an empty document; DPR 3; and a 320×200 window;
   - no page errors in any of them;
   - values clamp to their ranges and long names end in "…";
   - at 320×200 the panels hide and the canvas shows.

   One finding, fixed with a regression test (`da73341`): **a tall inspector made the whole page scroll.** On doc L, the Libraries rows' visually-hidden descriptions are positioned absolutely with nothing positioned above them. They escaped every clip and stretched the page by 144 px. `.panel__body` is now their containing block. `e2e/page-overflow.spec.ts` fails without the fix (the page scrolled 90 px).
7. **E2E:** 82/82 in one run of one worker, after the fold and the fix (and 81/81 in thirds before them).
8. **This report.**
9. **Your hands-on sign-off:** waiting.

From 19, Phase 1 "Done when":
- Every saved project renders pixel-identical: the old-projects goldens above.
- A test shape is sharp from 1% to 6,400%: `e2e/sharpness.spec.ts`.
- Canvas rules V3, V4 and V5: in the 1.15–1.17 specs, all in this run.
- Undo is one step per gesture: `e2e/gestures.spec.ts`, and the store's property tests.
- The awkward-shapes and order-shuffle tests: in `npm run check` and the browser project, including the export order check on S and M (1.21c).
- "You can then", by hand: yours to try at sign-off.

### Known issues (for Phase 2)

- **To remeasure on a quiet machine:**
  - drag on L (11.7 ms against 8);
  - the two timing tests in `npm run check`;
  - the GPU PNG and video baselines.
- **Scrub interface work:** the median from dispatch to React's render is 11–21 ms at 4× slower CPU on the GPU, against 8 ms. The old code measures the same.
- **Video export is slower than real time** (about 25–30× on M), because the sketches draw slower than real time. Not scheduled; waiting for your call.
- **On SwiftShader, L's two Pixi layers and a few others hit the watchdog** when all 50 boot together. On the GPU, L boots clean. The L boot check runs only in `perf:gpu`.
- **The 1.18 command-search state page** is still waiting for your sign-off.
- The repeat check's Boids entry flaked in 1.19 and 1.21b (1 in 2 alone); it passed in this gate's run.

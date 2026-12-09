# Y. Reuse audit: app core, engine, exports

**The rule** (the user, 2026-12-09): "don't build from scratch if someone has already built it better and it has worked for years."

**Scope.** This note covers the app core:
- the evaluator engine;
- the document store and undo;
- the live code view;
- the formula language;
- exports;
- worker plumbing;
- tests.

**Evidence.** Gathered on 2026-12-09:
- npm registry (`registry.npmjs.org`): first publish date, latest version and date, licence, unpacked size and dependency count;
- npm downloads API: downloads in the week 2026-12-02 to 12-08;
- OSV.dev: known vulnerabilities;
- the source of `filtrex@3.1.0`, read directly;
- the mediabunny README and `package.json`.

**Code read:**
- `src/nodes/nodes.js` (the `runner()` at lines 478–607);
- `src/lib/document.ts` (the reducer and the store at 511–576);
- `src/features/export/*`;
- `src/features/sketch-host/*` (the SVG recorder in `sketch.worker.ts` 98–400).

The GitHub API rate limit was hit, so GitHub activity is taken from the date of the last npm release.

---

## Best pick per topic

| # | Topic | Pick | Why | Maturity evidence | Reuse | CHANGE vs 18? |
|---|---|---|---|---|---|---|
| 1 | Node / evaluator engine | **Keep ours.** Extend the same version-key runner to Params, drivers and references. | Our dependencies are *declared data* (edges, links, refs), not discovered by reads. The runner is ~130 lines, has no imports, and must run unchanged in the app, the workers and the exported page. Signals libraries are synchronous and track dependencies automatically; they do not handle explicit frame sampling, async abort or the import-free constraint. | Ours: built and working. Runner-up: **alien-signals** (2024, 15.8M/wk, MIT, 46 KB, its algorithm now in Vue 3.6). Fallback with a longer track record: **@preact/signals-core** (2022, 19.4M/wk). | Have | No (verdict confirmed; the trigger for revisiting is recorded below) |
| 2 | Document store and undo | **Our store + Immer `produceWithPatches`** (patches go to the worker replica and are used for undo). Keep our merge-key logic. | Our store is already a ~60-line zustand. zustand, Valtio and MST add nothing we lack. Yjs and Loro are collaboration CRDTs: overkill for one user, and they replace typed objects with Y.Map. | Immer: 2016, 101M/wk, MIT, v11.2.14 (2026-11-29). The 2021 prototype-pollution CVEs are fixed. | Dep | No |
| 3 | Live code view printer | **acorn (have) + astring.** We build an ESTree; astring prints it. Optional later: **magic-string** for in-place literal edits of user code. | Our part is the mapping from document to AST. Printing, precedence, escaping and indentation are solved problems. astring prints the same ESTree that acorn (already a dependency) parses. | astring: 2015, 31M/wk, MIT, 0 deps, last release 2024-08 (finished). acorn: 2012, 366M/wk. magic-string: 2014, 424M/wk. | Dep | **Yes** (was "write ourselves") |
| 4 | Formula driver | **acorn `parseExpressionAt` (have) + our whitelist compiler** (~100 lines) | filtrex's language is not JavaScript (`mod`, `^`, `and`, `if…then…else`; single quotes mean *variable names*). The live code view and code export would have to translate it. A whitelisted JS subset is pasted verbatim into generated code. filtrex also uses `new Function` (it does *not* avoid eval, as 18 states). | acorn: 2012, 366M/wk, already installed. If we refuse to own an evaluator, the runner-up is jsep (2013, 22.5M/wk). | Have + ours | **Yes** (was filtrex) |
| 5a | Video (MP4/WebM) | **mediabunny** (keep) | The only maintained, permissive WebCodecs muxer. It is the successor of mp4-muxer and webm-muxer, by the same author. | Name since 2025-06; lineage since 2022. 8.6M/wk, MPL-2.0, v1.66.5 (2026-11-26). Sponsored by Figma, Remotion, Screen Studio, Jitter. Tested with vitest in node and browser. | Have | No |
| 5b | GIF | **gifenc** (keep) + a **global palette** built from sampled frames | Fast, tiny, finished. gif.js was abandoned in 2016; gifski is AGPL. | 2021, 1.5M/wk, MIT, by mattdesl (canvas-sketch) | Have | No (fix: one palette for all frames, see §5) |
| 5c | PNG + metadata | `convertToBlob` + **png-chunks-extract / png-chunks-encode / png-chunk-text** (seed and params in `tEXt`) | Reproducible gen-art stills; finished micro-packages | 2015, ~2M/wk each, MIT | Dep (new) | **Yes** (new) |
| 5d | SVG | **Keep ours** (Canvas2D recorder in the worker + the planned document writer) | svgcanvas and canvas2svg need a DOM `document` and cannot run in our OffscreenCanvas worker. svg.js and Paper's `exportSVG` are also DOM-bound. | svgcanvas: 13.6k/wk; canvas2svg: last release 2015 | Have | No |
| 5e | Zip (sequence fallback, project bundles) | **fflate** | Streaming `Zip` + `ZipPassThrough` (store-only for PNGs), plus deflate for project files. One library for both. | 2020, 178M/wk, MIT, 0 deps, v0.8.4 (2026-12-07) | Dep (new) | **Yes** (new) |
| 5f | HTML page export | **Keep ours** (player model) | Specific to our runtime. Theatre and Rive use the same "data + runtime" pattern. | — | Have | No |
| 6 | Worker plumbing | **comlink** for the evaluator RPC. **Keep our sketch-host protocol** for frame streaming. Transfer ArrayBuffers and ImageBitmaps; **no SharedArrayBuffer**. | comlink is stable and finished. threads.js is stale (2021). workerpool fits stateless job pools, not our stateful per-layer workers. SharedArrayBuffer needs COOP/COEP, which breaks CDN libraries and iframes. | comlink: 4.8M/wk, Apache-2.0, v4.4.2 (2024-11). workerpool: 2014, 15M/wk. | Dep | No (adds "keep sketch-host protocol" and "no SAB") |
| 7 | Tests | **vitest** (+ `@vitest/browser` on Playwright), **@playwright/test**, **pixelmatch**, **fast-check** | Vite-native; real Chromium for OffscreenCanvas and WebCodecs; pure-JS image diff; property tests for geometry | vitest: 2021, 205M/wk. Playwright: 2020, 147M/wk. pixelmatch: 2015, 17M/wk. fast-check: 2017, 71.5M/wk. | Dep (dev) | **Yes**: adds vitest and fast-check (18 listed only pixelmatch and Playwright). Note: **the repo has no tests today.** |

---

## 1. Node / evaluator engine

**What we have.** `runner()` in `src/nodes/nodes.js` works like this:
- Each node gets a signature string: its type, bypass flag, `JSON.stringify(values)` and code version.
- To that it adds `upstreamId@version` for every connected input, the exposed layer-param values, and `f<frame>` if the node is time-dependent.
- Time-dependency is computed once per graph change by walking upstream.
- On a signature match it returns the cached `{out, version}`. Otherwise it reruns the node and bumps its version.
- Errors are caught per node, and the node returns typed empty outputs.
- Loops are found at prepare time and become per-node errors.
- Only the Output, the Viewer and nodes with preview on are pulled.

This is the TiXL / Observable design from research 07, in about 130 lines. It has no imports by design, so it runs in the app, the sketch workers and exported HTML.

**Candidates:**

| Library | First release | Weekly | Licence, size | Fits? |
|---|---|---|---|---|
| MobX `computed` | 2016 | 5.1M | MIT, 4.8 MB unpacked | Proven 10 years, but built around observable objects. Heavy. Synchronous. |
| @preact/signals-core | 2022 | 19.4M | MIT, 263 KB | Push-dirty, pull-evaluate with **version numbers**, the same algorithm as ours. Caches thrown errors per computed. Detects cycles. Synchronous. |
| alien-signals | 2024 | 15.8M | MIT, 46 KB | Fastest. Vue 3.6 adopted its algorithm. Young. |
| solid-js signals | 2018 | 14M | MIT | Tied to Solid's owner/root model. Version 2.0 is a big rewrite. |
| @vue/reactivity | 2019 | 28M | MIT | Proxy-based deep reactivity. We would fight it on immutable data. |
| Jotai derived atoms | 2020 | 11.7M | MIT | Store-scoped and React-oriented. Async atoms exist. |
| RxJS | 2012 | 157M | Apache-2.0 | Push streams. No lazy pull or memoised demand. Wrong shape. |
| @observablehq/runtime | 2018 | 32k | ISC, 41 KB | Its semantics are the closest (versions drop stale async, generators as time, per-cell errors). But it schedules on its own animation-frame loop and every value is a promise. You cannot synchronously ask for "frame 137 now", which strict export needs. Small user base. |
| @tldraw/state (signia) | 2023 | 720k | MIT | Signals with epoch-based versioning, built for a canvas app. Young. |

**Could one replace our invalidation and caching core?** Technically yes: make one `computed` per node that reads its upstream computeds, plus a `time` signal read only by time nodes. Time-free subgraphs would then stay cached automatically. But:

1. **Our dependencies are explicit data.** Edges, `sceneRef`, Param links and declared code `inputs` are all known before running. Automatic tracking pays off when dependencies are found by running imperative code. Here it would mean rebuilding the computed graph on every rewire, which is just as much glue as our `prepare()`.
2. **The import-free constraint.** The engine is inlined into exported pages and sketch workers. A dependency would have to be bundled into `GEO_SCRIPT`-style source.
3. **Async and abort** (code nodes in sandbox workers, research 07 §7) is outside every signals library. We would still write it.
4. **Export needs explicit, synchronous frame sampling** with strict mode. That is the opposite of the Observable runtime's own scheduler.
5. Our core is ~130 lines that already work. Replacing it would not remove code; it would move it into an adapter.

**Verdict: keep ours.** Grow the same signature/version runner to the document level (Params → drivers → links → object pipelines, 15 §7).

Take two ideas from preact/alien-signals, which have been proven at scale:
- a **global version counter** instead of string keys, if `JSON.stringify(values)` shows up in profiles;
- a check that a recomputed value is **equal to the old one**, so its version is not bumped and downstream nodes are not dirtied.

**Revisit trigger:** if code drivers ever read *arbitrary* Params at runtime (`param('circle.radius')` without declaring it), dependencies become dynamic. Then adopt **alien-signals**, or preact signals if we want the longer track record, for the Param layer only.

---

## 2. Document store and undo

**What we have.** `createDocumentStore` in `document.ts` is a pure reducer with ~25 action types and a `useSyncExternalStore` hook. Undo is **snapshot-based**:
- the `past` and `future` arrays hold whole states, which share structure;
- history is capped at 200;
- `mergeKey` merges continuous gestures within 600 ms;
- selection is kept across undo.

Research 18 says "our own op and inverse code" was planned. In fact, today's code does not do this; it stores snapshots.

**Candidates:**

| Option | Verdict |
|---|---|
| **zustand** (2019, 101M/wk) + immer middleware | Our store already *is* zustand's core (subscribe, getState, a selector hook). The immer middleware gives mutable-style reducers but **no patches or undo**; that needs zundo, which uses snapshots, which is what we have. No gain. |
| Valtio (2020, 3.1M/wk) | Mutable proxies plus snapshots. Undo again means snapshots. It hides the explicit action list we need for adjust-last-action (D7) and op streaming. |
| mobx-state-tree (2016, 273k/wk) | Has patches, undo middleware and typed models. Heavy, opinionated, and declining in use. It would replace our types with MST models. |
| Yjs (2015, 19.3M/wk, MIT) + UndoManager | Mature: `captureTimeout` merging and tracked origins. Its updates could also drive the worker replica. But it is a CRDT for collaboration: overkill for one user. Y.Map and Y.Array replace typed objects, with conversions everywhere. |
| Loro (2023, 413k/wk) | Young, wasm. Same overkill. |
| @tldraw/store (2023, 718k/wk) | **MIT** (unlike `tldraw` and `@tldraw/editor`, which use the tldraw licence). Record store with history diffs and migrations. Coupled to tldraw's record and schema model; only 3 years old. |
| **Immer `produceWithPatches`** (2016, 101M/wk, MIT) | Keeps our reducers. Gives forward patches (the op stream to the evaluator replica, 15 §7) and inverse patches (undo) without hand-written inverses. |

**Pick: no change.** Wrap `reduce` in `produceWithPatches`:
- Send forward patches to the evaluator worker.
- Store `{patches, inverse, mergeKey}` per history step, and keep our merge logic (Godot MERGE_ENDS semantics).
- Call `enablePatches()`, and also `enableMapSet()` if Maps get into the document.
- Apply patches only from our own reducers, never from files. The 2021 prototype-pollution CVEs were in applying untrusted patches, and are fixed.

Snapshot undo can stay as it is until the worker replica exists. The patches are needed for the replica, and undo moves onto them at the same time.

---

## 3. Live code view (document → readable JavaScript)

**How other tools do it:**
- **Figma Dev Mode** codegen plugins return *strings*: `figma.codegen.on('generate')` gives `{language, code}`, built with templates.
- **Houdini** `hou.Node.asCode()` and the **Blender** Info editor print script text from templates, per node or operator.
- **Cuttle** does not generate code: each modifier *is* a JS function, and the view shows its source (our Fork to code already does this).
- **Theatre.js** and **Rive** do not generate code. They ship state (JSON or `.riv`) plus a runtime: the "player" family, like our HTML export.

So a *readable* view is a printer over the model. Nobody publishes a printer for our model; the mapping is ours. But the printing is a solved problem.

| Printer | First | Weekly | Notes |
|---|---|---|---|
| **astring** | 2015 | 31M | MIT, 0 deps. Prints ESTree, the AST acorn produces. Fastest. Supports comments. Finished (last release 2024-08). |
| escodegen | 2012 | 68M | BSD-2, 4 deps, last release 2023-06. Largely legacy. |
| @babel/generator | 2017 | 345M | Babel AST, not acorn's ESTree. 6 deps. Pulls in Babel's types. |
| recast | 2012 | 66M | Reprints while *preserving* original formatting. Only useful for round-trip editing of user code. |
| prettier | 2017 | 206M | 11 MB unpacked; the browser standalone + estree + babel plugins are several hundred KB gzipped. At most a lazy "Format" button. Not the printer. |
| magic-string | 2014 | 424M | Edits source strings in place by position. The right tool for "drag a slider, patch the literal in the user's own code" (two-way literal editing), using acorn positions we already have. |

**Pick (CHANGED):** build an ESTree from the document with a few builder helpers, and print with **astring**. This is our mapping plus a reused printer. Formula drivers (§4) are already acorn ESTree, so they drop into the generated code as they are. Add **magic-string** only when two-way literal editing is built.

The "readable" flavour of source export (research 09 B5) uses the same printer.

---

## 4. Formula language

**What filtrex actually is.** Read in `src/filtrex.mjs` of version 3.1.0:
- A Jison grammar emits JS text, which is compiled with `new Function("call","ops","std","prop","data", …)` at line 414.
- It is safe because of the grammar, not because it avoids eval. Property access goes through a `hasOwnProperty` guard, so there is no prototype walking. OSV lists **no** advisories. It ships 9 security tests.
- Research 18's claim "with no eval" is wrong. Our workers already use `new Function`, so CSP is not the problem.

**The real problem is the language:**
- `x mod 3`, `x ^ 2`, `a and b`, `if a then b else c`;
- `'foo'` is a *variable*, and strings must use double quotes;
- `1 + true` is an error;
- no `%`, `&&`, `? :` or `Math.sin`.

Every other place a user types code in our app is JavaScript. The live code view and code export would need a filtrex-to-JS translator.

| Option | First | Weekly | Security | Fit |
|---|---|---|---|---|
| filtrex | 2014 | 810k | Clean; `new Function` over grammar-checked output | Non-JS syntax |
| mathjs `parse/compile` | 2013 | 5.6M | **Two advisories in 2026-04** (unsafe property setter, dynamic attribute modification) plus older remote-code-execution and pollution bugs | 9.3 MB, overkill |
| expr-eval | 2016 | 615k | **Three advisories 2025–26, including code execution.** Last release 2019. | Excluded |
| expr-eval-fork | 2024 | 4.7M | Young fork | Not proven |
| jexl | 2015 | 193k | Clean, but last release 2020 | Evaluation returns promises: wrong for per-frame, per-copy use |
| jsep (+ our evaluator) | 2013 | 22.5M | Parser only; evaluation is ours | JS syntax |
| **acorn `parseExpressionAt`** (have) | 2012 | 366M | Parser only | JS syntax, zero new dependencies, exact error positions |

**Pick (CHANGED): acorn + our whitelist compiler** (~100 lines).
- **Allowed node types:** `Literal` (numbers and booleans), `Identifier` (only `value`, `t`, `frame`, `i`, `n`, `seed`, declared params), `Unary`, `Binary`, `Logical`, `Conditional`, and `Call`.
- **Calls:** a whitelisted bare name (`sin`, `noise`, `lerp`, `clamp`, …) or `Math.<name>`.
- **Rejected:** everything else, with the error placed at its position. That covers member access, assignment, `this`, `new`, templates, arrows and sequences.
- **Compilation:** to closures, or to `new Function` over the *validated* AST printed by astring. That is filtrex's own technique, and it is safe because the subset contains nothing to escape through.
- **Tests:** fast-check fuzzing, checking that the compiler never touches `globalThis` and never throws outside its own error type.

If we decide not to own even 100 lines, **filtrex stays as the fallback**, at the cost of a translator for the code view.

---

## 5. Exports

**Video: mediabunny, keep.**
- 8.6M/wk, MPL-2.0. That licence is file-level copyleft and is fine as an unmodified dependency. Version 1.66.5 was released 2026-11-26.
- The npm name is 18 months old. The code lineage goes back to webm-muxer (2022) and mp4-muxer (2023): same author, both now deprecated in its favour.
- Platinum and gold sponsors are Figma and Remotion. It is tested with vitest in node and in browsers.
- Our `encode.ts` already uses it well: `CanvasSource`, `StreamTarget` straight to a file handle, `canEncodeVideo` checks, cancel cleanup.
- **ffmpeg.wasm**: the core is GPL (x264), about 31 MB, and the last release was 2025-01. Excluded.

**GIF: gifenc, keep, with one fix.**
- gifenc: 2021, 1.5M/wk, finished.
- gif.js: last release 2016, slower.
- modern-gif: 27k/wk.
- gifski-wasm: AGPL, so ideas only. It is the best quality available, with per-frame palettes and temporal dithering.

**Finding:** `encode.ts:155` calls `quantize()` on *every frame*. Each frame then gets its own palette, which causes colour flicker in generative loops and repeated quantise cost. Use gifenc's intended pattern instead:
1. Quantise once on a strided sample of all frames, or on the first frame plus a few others.
2. `applyPalette` to every frame against that one palette.
3. Write the palette only in the first frame.

Ordered or Floyd–Steinberg dithering stays ours (research 09).

**PNG with metadata (new).**
- Today a PNG is just `convertToBlob`.
- Gen-art users want the seed and params *inside* the file (Stable Diffusion's "PNG info" pattern; it also enables "drop a PNG to restore its settings").
- Use **png-chunks-extract + png-chunks-encode + png-chunk-text**: 2015, ~2M/wk each, MIT, finished.
- Store JSON in a `tEXt` chunk, escaping non-ASCII as `\uXXXX`, since `tEXt` is Latin-1.

**SVG: keep ours.**
- The worker recorder (`sketch.worker.ts` 98–400) patches the Canvas2D context and `Path2D`, so p5 2.x shapes are captured. It converts arcs to Béziers under the current matrix and reports what it could not represent.
- The reuse candidates, **svgcanvas** (2015, 13.6k/wk; its canvas2svg parent was last released in 2015), build a DOM with `document.createElementNS`. They **cannot run in a worker on OffscreenCanvas**.
- svg.js and Paper's `exportSVG` are DOM-bound too.
- The planned document-level writer (vector objects → SVG) is a small serialiser over our own geometry. Paper's `SvgExport.js` is the study reference.
- Golden-test the output with resvg-wasm (MPL-2.0, unmodified) plus pixelmatch.

**Zip: fflate (new).**
- PNG sequences currently need the File System Access folder picker (Chromium only).
- The fallback is a streamed zip: `Zip` + `ZipPassThrough`, store-only, because PNGs are already compressed.
- fflate also deflates project bundles (document + assets).
- fflate: 178M/wk, 0 deps.
- client-zip (2.2M/wk) is smaller but store-only, so it cannot cover bundles.
- JSZip is dual MIT/GPL and slower.

**HTML page: keep ours.** It is a player-family export (inlined libraries, a fixed 60 fps clock, CSS blend modes), with nothing comparable to reuse.

---

## 6. Worker plumbing

**comlink, keep the pick.**
- Google Chrome Labs, 4.8M/wk, Apache-2.0. Version 4.4.2 (2024-11) is stable and finished.
- Use it for the **evaluator worker's RPC**: `applyPatches`, `evaluate(frame)`, `hitTest`.
- Make **one call per frame** with a batched result, and wrap geometry buffers in `Comlink.transfer(...)`.

**Keep the sketch-host protocol as it is.** `protocol.ts`, `transport.ts` and `host-pool.ts` were built for:
- stateful one-worker-per-layer hosts;
- spare workers;
- frame streaming with `ImageBitmap` transfers;
- timing.

Re-plumbing that onto comlink would change working code for no gain.

| Alternative | Why not |
|---|---|
| threads.js (last release 2021) | Stale. |
| workerpool (2014, 15M/wk, Apache) | Fits pools of *stateless* jobs. Worth it only if we later parallelise pure work, such as tiles of a large-print render or heavy boolean batches. |

**Transfers:**
- `ImageBitmap` and `ArrayBuffer` (Float32Array geometry) are transferable. Use them.
- The worker's `createImageBitmap(c)` copy (`sketch.worker.ts:502`) is deliberate, because accumulating sketches must keep their canvas.
- **Avoid SharedArrayBuffer.** It requires cross-origin isolation (COOP/COEP), which blocks the CDN-loaded libraries and the iframes the HTML export and guests use.
- OffscreenCanvas (2D and WebGL) works in all current engines and is already used throughout.

---

## 7. Testing stack

The repo has **no test runner or test files today**. Research 18's "determinism-tested" refers to manual checks.

| Need | Pick | Evidence |
|---|---|---|
| Unit tests (geo, nodes runner, reducer, formula compiler) | **vitest** | 2021, 205M/wk, MIT. Shares the Vite 8 config. |
| Tests needing real OffscreenCanvas, WebCodecs, workers | **@vitest/browser** with the Playwright provider | 2022, 27.6M/wk |
| End-to-end and "preview = export" | **@playwright/test** | 2020, 147M/wk, Apache-2.0 |
| Image diff | **pixelmatch** | 2015, 17M/wk, ISC. Pure JS, so it runs in-page and in node. odiff is faster but a native binary; keep it in reserve for large suites. |
| Property tests: geometry invariants (boolean areas, offsets, determinism per seed, formula sandbox) | **fast-check** | 2017, 71.5M/wk, MIT. Shrinks failures to minimal cases. |

Add `"test": "vitest"`, and add `test` to `npm run check`.

---

## Changes to make in research 18

1. **§2.5 Live code view:** "Write ourselves" becomes "our document→ESTree mapping + **astring** printer (acorn already installed); magic-string later for literal patching".
2. **§2.4 Formula driver:** filtrex becomes "**acorn `parseExpressionAt` + our whitelist compiler** (a JS subset, pasted verbatim into the code view); filtrex is the fallback". Also correct the text: filtrex *does* use `new Function`.
3. **§2.5:** add **fflate** (zip) and **png-chunks-extract / png-chunks-encode / png-chunk-text** (PNG metadata).
4. **§2.5 Worker messaging:** add "the sketch-host protocol stays; no SharedArrayBuffer".
5. **§2.5 Ops with undo:** today's undo is snapshot-based, not op/inverse code. Immer patches arrive with the worker replica.
6. **§3 Add (dev):** vitest, @vitest/browser, @playwright/test, fast-check; pixelmatch was already listed.
7. **Bug to fix with the next export work:** GIF palette quantised per frame (`encode.ts:155`).
8. **§2.6 "Still our own":** the live code view shrinks to "the mapping"; add "the formula whitelist compiler (~100 lines)".

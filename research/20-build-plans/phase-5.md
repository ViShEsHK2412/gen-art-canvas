# Phase 5: Controllers

**Goal (19 §4).** Make anything move and vary without code. The test piece is the "breathing grid": keys plus a little noise on one value, with perfect loops, and no code.

**Sources.** 19 §1 (how controllers behave, D1), §3 and §4 Phase 5 are the scope. The detail comes from:
- 15 §4 and §13 (node anatomy, the six ways to change a value);
- 17 §1.3 and §2.4;
- Q §2.5–2.6;
- R §3 and §6;
- V §2.3 and §4.1–4.4;
- W §2.3 and §3 (1, 5, 11, 12);
- Y §4;
- AB §6 and §8;
- AC §2;
- AD §6, §7 and §9;
- X §3.6;
- AA §3.4, §3.5 and §3.8.

**Uses from earlier phases** (names as in [CONSISTENCY §1](CONSISTENCY.md); the step that builds each; the Phase 1–3 list in [phase-4.md](phase-4.md) also applies):
- `Param<V> {value, main: Controller, keys?: Key<V>[], extras: Extra[] (≤ 3)}`, `Controller` (`fixed | keys | link | behaviour | formula | code`), `Extra {id, kind: 'noise' | 'loop' | 'steps' | 'limit', on, settings}`, `Key {id, frame, value, ease: 'linear' | 'smooth' | 'hold'}`, `DocumentV2.markers`, `ParamPath`: 1.1; `ParamMeta` (`softRange`, `range`, `step`, `varyPerCopy`, `tier`): 1.1; `selectTracks(doc)`: 1.1.
- The shared resolver `resolve.ts` with its controller dispatch table ("comes in Phase 5" for unknown kinds) and `valueAt` in `src/lib/animation.ts`: 1.7, 1.21; `store.apply` / `store.gesture`: 1.3; `frame-dispatch.ts` and direct writes: 1.5.
- `loopNoise(x, y, t, period)` (simplex 4D) and `createNoise(seed).fractal` in `noise.ts`: 1.11; copy context `{frame, t, seed, i, n, copyId}`, identity `copyId ?? i`, `copySeed`, `canReference` (`order.ts`), timeful stages: 1.12; `EvalRequest.quality: 'draft' | 'final'`, picture cache `src/features/canvas/picture-cache.ts`: 1.14; HUD `hud.tsx`: 0.12; View menu: 0.11; `contexts.live()` in `src/lib/perf.ts`: 0.5, 1.22; command registry and keymap: 1.18; Transport (`src/features/sketch-host/transport.ts`, existing code).
- Design system: `menu.tsx` (ContextMenu), `popover.tsx`: 0.7, 2.1; `number-field.tsx` driven state (live value greyed, written through a ref): 2.2; `gradient-bar.tsx`: 2.3; inspector `param-row.tsx`, `section-rows.ts` (changed = differs from default or driven), Changed only: 2.4; "Replace … with a fixed value?" on handles: 2.14; `driver-mark.tsx`: existing code (renamed here in 5.1).
- `point-modes.ts`: 3.1; `src/features/geometry/falloff.ts`: 3.7; per-point `time`: 3.8; `@tanstack/react-virtual`: 3.9; d3-ease: 3.7.
- Phase 4: the modifier registry, `ModCtx` and `GeometrySet` (4.1); per-modifier stage versions (4.2); `src/lib/curve.ts`, `CurveField`, `ParamValue` with `Curve` (4.4); instance sets with the 40-byte per-copy buffer and `copyId` (4.5), `src/features/canvas/gpu/shader-cache.ts` (4.6); `arclength.ts` (4.7); `Modifier.inline` (4.1, D-4c); Time offset (4.16); exposed Params, `DocumentV2.exposed` and the minimal Link entry in `resolve.ts` (4.17); the row ContextMenu (4.17); the next-step bar (4.18); `src/features/variations/` (4.19); `catalog.ts`, `library-store.ts`, `add-menu.tsx` (4.20); preset documents and `rules.browser.test.ts` (4.21); "See an example" files (4.22).
- Palettes `src/lib/palettes/` (0.17); palette Param (0.18).
- **Layering (DN-1, 2a, C-1):** the resolver in `document` (core) and the evaluator never import `src/features/controllers/`; the worker entries (`evaluator.worker.ts`, `export.worker.ts`) and `src/app/app.tsx` register every `ControllerDef` into the 1.7 dispatch table and every GLSL emitter into the shader cache.

**The order of evaluation for one Param channel (D1).** This is the contract every step below follows. It is the 1.7 resolver's order (main, then extras), filled in:

```
t_in = document time (or the copy's time when a Time offset, 4.16, is upstream)
 1. time extras (Extra.kind 'loop' | 'steps'), top to bottom:
                                  Loop (repeat | ping-pong | hold, period)   → t'
                                  Steps (hold every N frames)                 → t''
 2. main controller (Param.main) at t'':
                                  fixed → value
                                  keys → keyed value (cycle-aware)
                                  behaviour → f(base = fixed value, ctx)     (Oscillate, Random, Noise…)
                                  link → curve(map(from)) ?? fallback
                                  formula → compiled(ctx)
                                  code → fn(ctx)
 3. value extras (Extra.kind 'noise' | 'limit'), top to bottom:
                                  Noise (add | multiply), Limit (min/max, soft)
 4. the ParamMeta hard range clamp, then step snapping (count Params stay whole)
```

- Keys under any other main controller are kept in `Param.keys`, switched off ("Back to keys" restores them), as 1.1 already stores them.
- The base of a behaviour is the Param's fixed value, so "Oscillate ±10 % around 40" keeps working when you type 50.

**Not in this phase:** an audio track and saving motion as a preset (Phase 9); particles listening to signals (Phase 8, contract defined here); a user shader graph (never, W §5).

---

## Steps

### Step 5.1 — Rename "driver" to "controller"
- **Goal:** one word everywhere before new code uses it (README §1 naming).
- **Files:**
  - `src/design-system/components/driver-mark.tsx` → `controller-mark.tsx`: `DriverMark` → `ControllerMark`, `DriverState` → `ControllerState`, the `.driver` class → `.controller`, `data-driver` → `data-controller`;
  - `src/design-system/INDEX.md`;
  - the design-system CSS;
  - `src/design-system/components/section.tsx` (comments);
  - `src/components/inspector/param-row.tsx` (2.4; the `driver()` helper → `controllerMark()`) and the `link` state added in 4.17;
  - `src/states/index.tsx` and `phase2-pages.tsx` (`DriverPage` → `ControllerMarkPage`; `states/keyframe-diamonds` kept as an alias of `states/controller-marks`);
  - `DESIGN.md` §6.7 and the glossary line at §10 ("driver" → "controller").
- **Details:**
  - The marks become: fixed (hollow diamond, muted), keys (filled diamond), behaviour (`~` wave glyph), link (bar), formula (ƒ), code (`</>`), live (filled square, slow pulse).
  - Shape carries the meaning, never colour.
  - The menu action is "Drive with…".
  - A grep test fails on new `driver` wording outside the migration notes.
- **Tests:**
  - unit: a vitest greps `src/**` for `/\bdriver\b/i`, allowing only the alias and the migration;
  - pixel: the mark page is identical to before for the fixed and keys states.
- **Done when:** `npm run check` passes and no UI text says "driver".
- **Commit:** `refactor: rename driver to controller`

### Step 5.2 — Controller registry and the evaluation contract
- **Goal:** every controller is a typed definition evaluated in the worker in the order above.
- **Files:**
  - new `src/features/controllers/types.ts`, `registry.ts`, `value-kinds.ts`;
  - changed `src/features/document/resolve.ts` (1.7): its dispatch table accepts registered entries; no second resolver is written. Each `ControllerDef` is registered into it by the worker entries and `app.tsx` (the resolver also runs on the main thread, 1-I);
  - changed `src/features/document/types.ts` and `schema.ts`: per-type `settings` schemas for `behaviour` and each `Extra` kind; `settings` values widen from `ParamValue` to `Param` limited to `main: fixed | keys` (D-5a); `Key.ease` widens for 5.5. These are additions with defaults (no Phase 1–4 file holds behaviour settings), so old files need no rewrite.
- **Details:**
  - The definition:
    ```ts
    interface ControllerDef<S> {
      kind: Controller['kind'] | Extra['kind'];                 // 'behaviour' | 'link' | 'formula' | 'code' | 'noise' | 'loop' | 'steps' | 'limit'
      type?: string;                                            // behaviour type: 'oscillate', 'random', 'gradient', 'stagger', 'ramp', 'bounce', 'noise', 'falloff'
      label: string; catalog: string;                           // "Time/Oscillate"
      settings: Record<string, ParamMeta>;                      // its own Params: fixed or keys only (D-5a)
      slot: 'main' | 'extra' | 'both';                          // Noise is both: behaviour 'noise' as main, Extra 'noise' as extra
      timeExtra?: boolean;                                      // Loop, Steps remap t
      valueKinds: ValueKind[];                                  // number, angle, colour, vec channel, boolean, select
      gpu?: GlslEmitter;                                        // 5.11
      evaluate(s: S, ctx: CtrlCtx): Value;
    }
    ```
  - `CtrlCtx` is the 1.12 copy context `{ frame, t, seed, i, n, copyId }` plus `{ loop, base, pos?, signals (5.16), rng }`.
  - **Value kinds:**
    - numbers and angles are direct;
    - colour runs through culori OKLCH (lerp, noise on L/C/H with a range);
    - vectors are per channel (19 §1, "each part separately");
    - boolean is a threshold at 0.5;
    - select picks an index.
  - Evaluation is batched per object per frame inside the evaluator (through `resolveObjectParams`, 1.7), never in React.
- **Tests:**
  - fast-check: for every (controller × value kind × random settings), the result is finite and inside the hard range;
  - unit: the same inputs give the same output (pure);
  - unit: the evaluation order matches the contract (Loop before the main, Limit after Noise).
- **Done when:** the matrix test covers every registered controller against every value kind (19 Phase 5 "done when").
- **Commit:** `feat: controller registry and evaluation order`

> **DECISION NEEDED (D-5a): can a controller's own settings be driven?** **Recommendation:** fixed or keys only, never another controller. Keying the Oscillate amount is common. Controllers of controllers bring recursion and cycles for little gain. Formula and Code can read declared Params instead.

### Step 5.3 — "Drive with…" and the controller row
- **Goal:** right-clicking any value grows the system (15 §4).
- **Files:**
  - new `src/features/controllers/ui/drive-menu.tsx`, `controller-row.tsx`, `controller-popover.tsx`;
  - new `src/states/drive-menu/`, `src/states/controller-row/`;
  - changed `src/components/inspector/param-row.tsx` (2.4; its row ContextMenu from 4.17 gains "Drive with…") and the next-step bar (4.18: Drive ▾ fills up).
- **Uses:** the design-system `menu.tsx` (ContextMenu) and `popover.tsx` (0.7, 2.1); Lucide.
- **Details:**
  - **The menu:** "Drive with ▸" lists Per copy (Random, Gradient, Stagger), Time (Oscillate, Ramp, Bounce, Noise), Space (Falloff), Link…, Formula…, Code…, then "Add extra ▸" (Noise, Loop, Steps, Limit). It also has Copy as link / Paste link, Back to keys, Remove controller and Expose… (4.17).
  - **The row:**
    - the mark, label and live value, greyed;
    - the controller's ≤ 5 core settings below the row, folded under the mark;
    - extras as small chips under the row, reorderable, at most 3.
  - The live value is written through refs every frame, with no React render (the driven state of `number-field.tsx`, 2.2).
  - **Dragging a driven value,** or its canvas handle, asks: "Replace Oscillate with a fixed value?" (the 2.14 question, reused). Link and simple Formula are the exceptions (5.8).
  - **Defaults (AD §8):** Oscillate is a 2 s loop at 10 % of the soft range. Noise has an amount of 10 % of the soft range.
  - Every controller is found by Ctrl+K (1.18) as "Controller › Oscillate".
- **State page:** `src/states/drive-menu/` and `src/states/controller-row/`:
  - each mark;
  - 3 extras;
  - an error (a bad formula, a missing link source);
  - a colour value, a vector channel;
  - a 320 px panel;
  - a 40-character Param name.
- **Tests:**
  - Playwright: Drive with Oscillate is one undo step (`store.apply`), and the keys are kept off;
  - "Back to keys" restores them byte-identical;
  - no React commit during playback with 20 driven rows (Profiler).
- **Done when:** the break-ui pass is clean and the menu is wired to every inspector row and node row.
- **Commit:** `feat: Drive with menu and controller rows`

### Step 5.4 — Per-copy controllers: Random per copy, Gradient across copies, Stagger
- **Goal:** values that vary across copies, stable by copy id.
- **Files:**
  - new `src/features/controllers/library/random.ts`, `gradient.ts`, `stagger.ts`;
  - new `src/vendor-ports/thi.ng/sfc32.ts`, `grid-iterators.ts` (Apache-2.0, NOTICE).
- **Uses:**
  - @thi.ng/random `sfc32` (port);
  - @thi.ng/grid-iterators `hilbert2d`, `spiral2d`, `zigzagRows2d`, `diagonal2d`, `random2d` (port, Q #73);
  - d3-interpolate `piecewise` (installed in 4.11);
  - culori.
- **Details:**
  - **Random:**
    - min/max or ± around the base;
    - distribution (uniform, gaussian from the ported canvas-sketch-util `gaussian`);
    - "steps" snapping;
    - seeded by hash(seed, objectId, paramPath, `copyId ?? i`) (the 1.12 identity).
  - **Gradient:**
    - from/to or a shared Gradient/Palette asset (5.13);
    - an ease curve;
    - by `i`, by position (x, y, radial) or by `density` (4.13).
  - **Stagger:**
    - offsets this Param's time by `order(i) × delay`;
    - order: index, reverse, centre-out, random, or a grid order (grid layouts only);
    - loop modes repeat, ping-pong and hold (V §1.5).
- **Tests:**
  - unit: Random is stable when the grid count grows (`copyId`s from 4.5);
  - unit: the Gradient ends equal from and to;
  - unit: Stagger with delay 0 is identity;
  - property: every output is finite.
- **Done when:** all three work on number, angle, colour and vector-channel Params on CPU copies.
- **Commit:** `feat: Random, Gradient and Stagger per copy`

### Step 5.5 — Time controllers and motion: Oscillate, Ramp, Bounce, easing, spring and decay
- **Goal:** periodic and eased motion, deterministic under scrubbing.
- **Files:**
  - new `library/oscillate.ts`, `ramp.ts`, `bounce.ts`;
  - new `src/vendor-ports/thi.ng/osc.ts` (Apache-2.0);
  - new `src/vendor-ports/popmotion/spring.ts`, `decay.ts` (MIT, © Framer BV);
  - changed `src/lib/animation.ts`: `valueAt` (used by `resolve.ts` since 1.7, kept there in 1.21) gains the new eases. It stays in `src/lib`, because the core resolver may not import `controllers`;
  - changed `src/features/document/types.ts` and `schema.ts`: `Key.ease` widens to the new eases (old values unchanged).
- **Uses:**
  - @thi.ng/dsp `osc-sin`, `osc-tri`, `osc-saw`, `osc-rect` (port);
  - d3-ease (installed in 3.7; BSD-3, keep the Penner notice);
  - bezier-easing (MIT; `package.json`: add it, 19 §2);
  - popmotion `spring.ts` and `decay.ts` (ported, not installed: 19 §2 drops the package, AA §3.5);
  - canvas-sketch-util `pingPong`, `lerpFrames`, `damp` (port).
- **Details:**
  - **Oscillate:** sine, triangle, saw or square; period (seconds or "loop ÷ k" so it loops exactly); amount; phase.
  - **Ramp:** from/to over a range, with an ease, then holding.
  - **Bounce:** see D-5b.
  - **Key eases:**
    - the existing `smooth` stays exactly `t²(3−2t)`, so old projects are pixel-identical;
    - added: d3-ease named eases (In/Out/InOut with overshoot, amplitude and period);
    - added: custom cubic-bezier (bezier-easing);
    - added: Spring and Decay (closed-form popmotion, deterministic for scrubbing).
  - **Cycle-aware keying (V §4.2):** when a Param's keys loop, the first and last keys' handles are computed as neighbours, and a key added at the loop end also writes the start.
  - **Colour over time:** keys interpolate in OKLCH through d3-interpolate `piecewise` with a culori OKLCH interpolator (19 Phase 5: d3-interpolate). The d3-scale-chromatic ramps are available as Gradient assets (5.13).
  - Hover+I adds a key, and Alt+I removes it (V §4.5; commands in the 1.18 registry).
- **Tests:**
  - unit: Oscillate with period = loop/k gives frame 0 equal to frame `loop`;
  - unit: the spring settles to its target within tolerance at t → ∞ and is identical at any scrub order;
  - unit: old `smooth`/`linear`/`hold` keys are unchanged (the fixture set).
- **Done when:** every ease shows in the key ease menu and the curve editor.
- **Commit:** `feat: Oscillate, Ramp, Bounce, eases, spring and decay`

> **DECISION NEEDED (D-5b): what "Bounce" is.** **Recommendation:** a periodic hop, where each period the value rises and lands with the d3-ease `bounceOut` shape, with height and period. Spring and Decay are **key eases** rather than controllers, because they need a start and a target, which keys already give.

### Step 5.6 — Noise controller and extra, with 4D looping noise
- **Goal:** smooth wandering values whose loops are bit-exact.
- **Files:** new `library/noise.ts` (behaviour type `noise` as a main controller, and `Extra.kind 'noise'`); changed `src/features/geometry/noise.ts` (1.11: `loopNoise` gains a radius and an integer-frame form).
- **Uses:** `loopNoise` (1.11, simplex-noise `createNoise4D`, MIT) and `createNoise(seed).fractal` (1.11, FastNoiseLite, non-looping). No second noise wrapper is written.
- **Details:**
  - Works as a **main** controller or as an **extra** (add or multiply).
  - **Settings:** amount, speed, detail (octaves), seed offset, "Per copy" (on by default for copies: a z offset from `copyId ?? i`).
  - **Looping:** if the document or the Param declares a loop of L frames:
    - θ = 2π · (frame mod L) / L;
    - the value is `loopNoise(copyZ, seedW, frame, L, r)`, i.e. `noise4D(r·cos θ, r·sin θ, copyZ, seedW)` with r = speed · L / (2π · fps);
    - **the integer `frame mod L`** makes frame L bit-identical to frame 0, with no floating-point drift (R §3 rule 9).
  - **Without a loop:** `createNoise(seed).fractal` (OpenSimplex2 FBm) at (t · speed, copyZ).
  - Steps (5.7) gives the "boiling line" look.
- **Tests:**
  - unit: frame 0 and frame L are bitwise equal for 1,000 random settings (fast-check);
  - unit: the output stays within ±amount;
  - unit: per-copy values differ by copy and are stable by `copyId`.
- **Done when:** the breathing grid's noise loops exactly in preview and every export.
- **Commit:** `feat: Noise controller with seamless 4D loops`

### Step 5.7 — The other extras: Loop, Steps, Limit
- **Goal:** complete the D1 extras.
- **Files:** new `library/extras.ts` (`Extra.kind` `loop`, `steps`, `limit`).
- **Details:**
  - **Loop:**
    - modes repeat, repeat with offset, ping-pong and hold;
    - period in frames (default: the document loop);
    - count (∞ by default);
    - a time extra.
  - **Steps:** hold the value for N frames (time), with "Snap value to" under More (D-5c).
  - **Limit:** min/max with a "soft" knee (tanh-shaped over 10 % of the range).
  - At most 3 extras on a value (the 1.1 schema cap). A 4th is refused in the menu, with "A value takes up to 3 extras".
- **Tests:**
  - unit: Loop repeat at t + period equals t;
  - unit: Steps N = 1 is identity;
  - unit: Limit never exceeds its bounds;
  - unit: the order matters exactly as listed (Noise→Limit ≠ Limit→Noise).
- **Done when:** the D1 matrix test passes with all four extras on every main controller.
- **Commit:** `feat: Loop, Steps and Limit extras`

> **DECISION NEEDED (D-5c): what Steps does.** **Recommendation:** hold time every N frames (Blender's "Steps", the hand-drawn boiling look) by default, with value snapping as a More option rather than a separate extra. This keeps the D1 set at four.

### Step 5.8 — Falloff and Link (mapping curve, fallback, Distance); handles through Link and simple Formula
- **Goal:** values from position and from other values, with handles that still work.
- **Files:**
  - new `library/falloff-ctrl.ts` (behaviour type `falloff`);
  - new `library/link.ts`: registered as the `link` entry of the 1.7 dispatch table, replacing the minimal linear-map entry 4.17 put in `resolve.ts`; it adds the `curve?: CurveRef` and `fallback?` fields that 1.1 already declares;
  - new `src/features/controllers/invert.ts`.
- **Uses:** `src/features/geometry/falloff.ts` (3.7), `src/lib/curve.ts` and CurveField (4.4), `canReference` (1.12).
- **Details:**
  - **Falloff:**
    - the value at a copy's (or a point's) position, by distance to a point, line or inline shape;
    - the 8 shapes plus a custom curve;
    - remapped to min/max.
    - It is the same falloff as proportional editing (3.7) and Affect (4.4) (D4).
  - **Link** (`{kind: 'link', from: ParamPath, map?: {in, out}, curve?, fallback?}`):
    - **Sources (`from`):** any Param, a value output (`count`, `bounds`, `length`) or **Distance** (between two objects, or from a copy to a point) (V §4.1).
    - **Mapping:** `map` gives the input range, and a curve (`curve`, an inline `Curve` or a shared Curve asset, 5.13) maps in to out, edited in the popover with CurveField.
    - **Fallback** (`fallback`) when the source is deleted.
    - **Cycles** are refused at connect time by `canReference` (1.12) with "That would loop back to itself".
    - **Copy as link / Paste link** on the menu.
  - **Handles (19 Phase 5):** dragging a canvas handle on a Param driven by Link or a simple Formula writes back through the inverse:
    - Link with a monotone curve is inverted numerically (bisection, 30 steps);
    - Formula of the form `a·x + b`, where x is a declared Param, is inverted exactly;
    - anything else falls back to the "Replace…?" question.
- **Tests:**
  - unit: link → delete the source → the fallback value is used, with no NaN;
  - unit: a cycle is refused;
  - unit: invert(map(x)) ≈ x within 1e-6 on monotone curves;
  - Playwright: dragging a Repeat spacing handle driven by Link moves the source.
- **Done when:** Link replaces the minimal 4.17 entry with no file change (a 4.17 link without `curve` resolves identically), and exposed Params gain curves.
- **Commit:** `feat: Falloff and Link controllers with inverse handles`

### Step 5.9 — Formula controller (acorn whitelist compiler, fuzzed)
- **Goal:** `t * 30 + i * 10` with exact errors and nothing reachable outside (Y §4).
- **Files:**
  - new `src/features/controllers/formula/compile.ts` (about 100 lines), `functions.ts`, `formula.test.ts`, `formula.fuzz.test.ts`;
  - new `ui/formula-field.tsx`.
- **Uses:** acorn `parseExpressionAt` (MIT, already installed), fast-check (dev, 0.1), astring (dev use in the fuzz test; 19 §2 "add now").
- **Details:**
  - **Allowed nodes:** Literal (numbers and booleans only), Identifier, Unary, Binary, Logical, Conditional and Call.
  - **Identifiers:** exactly 19 §4's list: `t`, `frame`, `i`, `n`, `seed`, `value`, and declared Params by name; plus the constant `pi`, accepted beside the whitelisted functions. (`id` and `loop` were dropped in the consistency pass to match 19; adding them needs a change to 19 first.)
  - **Calls:**
    - whitelisted bare names: `sin cos tan asin acos atan atan2 abs floor ceil round min max pow sqrt exp log sign fract mod lerp clamp smoothstep map noise rand`;
    - or `Math.<same>`;
    - `noise` and `rand` are our seeded functions keyed on the copy identity `copyId ?? i` (1.12), so formulas stay deterministic and per-copy values stay stable when the count changes.
  - **Rejected:** everything else, with the error placed at its position. That covers member access other than `Math.x`, assignment, `this`, `new`, templates, arrows, sequences, strings and regex.
  - **Compilation:** to closures over the validated AST (D-5d). The same AST also feeds the GLSL emitter in 5.11.
  - **The field:** one line, monospace, with the error underlined at its column and an autocomplete list of identifiers and functions. The `ƒ` mark opens it.
- **Tests:**
  - unit: a table of valid formulas and values;
  - unit: every rejected construct gives an error at the right column;
  - **fuzz:**
    - fast-check generates arbitrary strings and arbitrary JS-shaped ASTs (printed with astring);
    - the compiler either returns a function or throws `FormulaError`, never anything else;
    - running the output with a `globalThis` Proxy trap records zero accesses;
    - 10,000 runs in CI.
- **Done when:** the fuzz tests pass (19 Phase 5 "done when").
- **Commit:** `feat: Formula controller with whitelist compiler and fuzz tests`

> **DECISION NEEDED (D-5d): what formulas compile to.** **Recommendation:** closures, with no `new Function` anywhere. They are fast enough per copy (measure: 5,000 evaluations ≤ 0.5 ms), CSP-proof, and the same AST walk already produces GLSL. Switch to `new Function` over astring output (filtrex's technique) only if the measurement fails.

### Step 5.10 — Code controller
- **Goal:** a small function of `value`, `t` and the copy number, for anything the presets cannot do.
- **Files:** new `library/code-ctrl.ts`, `ui/code-ctrl-editor.tsx` (CodeMirror, lazy).
- **Details:**
  - The body of `(value, t, i, n, copyId, seed, params) => number | colour`, running inside the evaluator worker with the existing code-node runtime (`src/nodes/code-node.ts`).
  - `params` is a frozen object of its declared Params only. Reading anything else is an error. This is the guard for the alien-signals revisit trigger in 19 §5.
  - **Errors:** a throw, a NaN or a run over 2 ms per frame for all copies shows the `</>` mark in its error state with the message, and the value falls back to its base.
  - "Convert to code" from a Formula pre-fills the body.
- **State page:** `src/states/code-controller/`: empty, error at a line, over budget, and a 200-line body.
- **Tests:**
  - unit: a determinism check (two runs are identical);
  - unit: undeclared access throws;
  - unit: NaN falls back to base.
- **Done when:** a Code controller works on CPU copies and in export.
- **Commit:** `feat: Code controller`

### Step 5.11 — Per-copy controllers compiled to GPU code
- **Goal:** Oscillate, Noise, Random, Gradient and Stagger on copies cost zero CPU per frame (D3, W §3.1). The target is 100,000 copies at 60 fps.
- **Files:**
  - new `src/features/controllers/gpu/emit-glsl.ts`, `noise4d.glsl.ts`, `sfc32.glsl.ts`, `lut-texture.ts`;
  - changed `src/features/canvas/gpu/shader-cache.ts` (4.6: a registration hook for emitters; controller flags join the feature key) and `src/features/canvas/gpu/instanced-mesh.ts` (4.5). The emitters are registered by `app.tsx` and the worker entries, so the canvas never imports `controllers`.
- **Details:**
  - **Emitting:** each per-copy channel (x, y, rotation, scale, colour, opacity) with a GPU-capable main controller and extras emits one GLSL function. The feature key holds only controller *kinds* per channel; every setting is a uniform, so dragging never recompiles.
  - **Inputs:** `copyId` and `i` are instance attributes (the 4.5 buffer); `t`, `frame`, `loop` and `seed` are uniforms.
  - **Random:** sfc32 in GLSL ES 3.0 `uint` maths, bit-identical to the CPU port.
  - **Noise:** a GLSL port of simplex-noise's 4D algorithm with the same seeded permutation as `loopNoise` (1.11), uploaded as a 512-texel texture (D-5e).
  - **Gradient, Curve and Palette assets** (5.13, and inline `Curve`s, 4.4) are baked to 256-texel lookup textures (the Godot `curve_texture` idea, our code).
  - **Fallback:** anything not GPU-capable (Link, Formula with Params, Code, Falloff by shape) is evaluated on the CPU into the instance buffer each frame. The section notes "CPU: 5,000 copies".
  - The SVG and PNG exports render through the same instanced path. SVG export reads values back through the CPU twin (D-5e tolerance).
- **Tests:**
  - unit: GLSL Random matches the CPU bitwise (readback of 4,096 copies);
  - unit: GLSL noise matches the CPU within 1e-4;
  - pixel: GPU against a CPU-filled buffer at tolerance ≤ 1 level per channel;
  - perf: 100,000 copies with Oscillate rotation and Noise scale at 60 fps, with main-thread work ≤ 2 ms per frame;
  - (added in consistency pass) the 5.2 matrix test also runs on copies: every GPU-capable controller and extra through the GPU path, and every other one through the CPU fallback into the instance buffer, for every value kind (19 Phase 5 "done when": "including GPU copies").
- **Done when:** the 100,000-copy budget passes and no shader compiles during scrubbing.
- **Commit:** `perf: compile per-copy controllers to GPU code`

> **DECISION NEEDED (D-5e): the source of the GLSL noise.** The choices are our own GLSL port of simplex-noise's algorithm (MIT, keep the notice), or stegu/webgl-noise (MIT, but not in AA, so it needs your approval). **Recommendation:** port simplex-noise ourselves. It shares the permutation and gradients with the CPU, so preview and SVG export agree within 1e-4. LYGIA stays ideas only (Prosperity licence).

### Step 5.12 — Shapes over time: shape keys and flubber (D2)
- **Goal:** shapes that change over time as ordinary 0–1 Params.
- **Files:**
  - new `src/features/geometry/shape-keys.ts`, `src/features/modifiers/library/morph.ts`;
  - changed `src/features/document/types.ts` and `schema.ts`: `ShapeObject` gains `shapeKeys` (default `[]`);
  - an inspector "Shape keys" section on path shapes (`src/components/inspector/`).
- **Uses:** flubber (MIT; `package.json`: add it, 19 §2; **loaded only by dynamic `import()`**, AA §3.4); arc-length resampling from `arclength.ts` (4.7); d3-interpolate (4.11).
- **Details:**
  - **Shape keys:**
    - a path shape stores named shapes as **offsets keyed by point id** (the permanent ids of 1.8);
    - each shape adds one ordinary Param from 0 to 1 (soft range, typing can go to −1…2);
    - blending is additive;
    - so keys, Oscillate, Link and Random per copy animate shapes with no special track (V §4.4);
    - "Add shape key" captures the current point edits relative to the base.
  - **Morph modifier (A → B):**
    - if both shapes have the same point ids or point count, resample them to an equal count and lerp;
    - otherwise, `await import('flubber')` and cache `interpolate(a, b, { maxSegmentLength })` per (version A, version B);
    - a "Loading morph…" state shows on the first use only.
  - B is an inline path (`Modifier.inline`, D-4c) until Phase 7 references fill `inputs`.
- **Tests:**
  - unit: key at 0 gives the base, key at 1 gives the target, exactly;
  - unit: inserting a point keeps the keys valid (point ids);
  - unit: flubber is not in the main bundle (rollup-plugin-visualizer check);
  - pixel: a morph at t = 0.5.
- **Done when:** a star morphs to a circle, and a letter-like path morphs to a blob, in preview and every export.
- **Commit:** `feat: shape keys and Morph with lazy flubber`

### Step 5.13 — Shared assets: Palette, Gradient, Curve
- **Goal:** one palette, gradient or curve used by many objects.
- **Files:**
  - new `src/features/document/shared-assets.ts`, `src/features/presets/ui/asset-picker.tsx`, `src/states/asset-picker/`;
  - changed `src/features/document/types.ts` and `schema.ts` (`DocumentV2.sharedAssets`, default `{}`);
  - changed `src/features/presets/catalog.ts` (4.20: new kinds).
- **Uses:** culori, d3-scale-chromatic (named ramps as built-in Gradients; `package.json`: add it, 19 §2), the vendored palettes (`src/lib/palettes/`, 0.17).
- **Details:**
  - `DocumentV2.sharedAssets: Record<Id, { id, name, kind: 'palette' | 'gradient' | 'curve', value: Palette | Gradient | Curve }>`. This is separate from `DocumentV2.assets` (1.1), which holds hashed files (`AssetRef`). Params reference a shared asset by id (`CurveRef` in a Link's `curve` is an inline `Curve` or such an id).
  - "Used by N" shows in the picker. Editing an asset updates every user.
  - "Make local copy" detaches one user.
  - **Deleting an asset in use** asks first, then each user keeps a local copy.
  - **Gradient:** OKLab or sRGB interpolation, with stops edited by `gradient-bar.tsx` (2.3).
  - **Curve:** `src/lib/curve.ts` (4.4), edited with CurveField.
  - **Palette:** the 0.17 `Palette` type; a palette Param (0.18) can point at it.
  - Assets also live in the library (4.20) for reuse across documents (Append).
- **State page:** `src/states/asset-picker/`: 0 assets, 80 assets, a 40-character name, deletion of an asset in use.
- **Tests:**
  - unit: editing a Gradient re-renders every user once (version bump);
  - unit: delete → local copies are identical.
- **Done when:** a Palette asset drives a preset's palette, Random per copy and a Gradient across copies at once.
- **Commit:** `feat: shared Palette, Gradient and Curve assets`

### Step 5.14 — Timeline on one canvas, opening itself at the first key
- **Goal:** AC §2 and AD §6.
- **Files:**
  - `src/components/timeline.tsx` is split into `src/features/timeline/timeline.tsx` (the shell), `lanes-canvas.ts`, `track-list.tsx`, `key-proxy.tsx`;
  - `src/design-system/components/timeline-key.tsx` is kept as the focusable proxy;
  - new `src/states/timeline-lanes/`.
- **Uses:** @tanstack/react-virtual (installed in 3.9; the track-header column), Canvas 2D (D-5f), `selectTracks(doc)` (1.1).
- **Details:**
  - **Tracks:** only animated values: keyed Params (from `selectTracks`, 1.1), plus Params with a time-based controller, shown as a summary bar named after it ("Oscillate 2 s").
  - **Only selected** is on by default: the selected objects are expanded, and every other animated object is one summary row with key ticks.
  - **Lanes:** drawn on one canvas, scrolled by the same virtualizer as the header column. Hit testing is a per-lane sorted array with binary search on the frame.
  - **Selection:** the selected key gets a real focusable DOM proxy (keyboard: ←/→ move one frame, Shift ×10, Delete removes).
  - **No React work** during scrub or playback. The playhead and live values are written directly (1.5).
  - **The bottom panel** (closed by default since 0.13) opens itself at the first key ever added (AD §3). Ctrl+\ (focus mode, 0.13) still hides it.
  - Track groups fold by object (W §2.3).
- **State page:** `src/states/timeline-lanes/`: empty (no animated values), 1 key, 10,000 keys, 200 tracks, a 1-frame document, a 100,000-frame document, a 320×200 panel.
- **Tests:**
  - perf: 10,000 keys scroll at 60 fps, and scrubbing gives zero React commits;
  - Playwright: adding the first key opens the panel;
  - keyboard: key navigation through the proxy.
- **Done when:** the DOM timeline is gone and the break-ui pass is clean.
- **Commit:** `feat: timeline lanes on one canvas`

> **DECISION NEEDED (D-5f): what draws the lanes.** **Recommendation:** Canvas 2D, not Pixi. It uses no WebGL context, so the budget of 4 holds (AB §6), and the lanes are simple shapes.

### Step 5.15 — Curve editor
- **Goal:** Blender Graph Editor usability, on demand, for the selected tracks only (AD §6).
- **Files:** new `src/features/timeline/curve-editor.ts`, `curve-editor.tsx`, `src/states/curve-editor/`.
- **Details:**
  - It opens from the header toggle or by double-clicking a key. At most one is open.
  - **Handles:** auto, aligned, free and vector (Blender's names), following the point-mode rules of `point-modes.ts` (3.1: auto, smooth, symmetric, corner).
  - **Keys:** per-key interpolation from the 5.5 ease menu.
  - **Keyboard:** Home frames everything, F frames the selection, N normalises the view.
  - **Cycles:** shown faintly before and after.
  - Behaviours show as read-only sampled curves, so you see the Oscillate under the keys.
  - It shares `src/lib/curve.ts` maths with CurveField (4.4); it is the large editor, CurveField the small one, and neither duplicates the other. It is drawn on Canvas 2D.
- **State page:** `src/states/curve-editor/`: one track, 6 tracks, a flat track, huge values (1e9), a cycle, a 320×200 panel.
- **Tests:**
  - unit: auto handles on a looping track are continuous at the seam (cycle-aware);
  - Playwright: dragging a handle is one undo step (`store.gesture`).
- **Done when:** the breathing-grid keys can be shaped entirely in the editor.
- **Commit:** `feat: curve editor for selected tracks`

### Step 5.16 — Markers and the signal track
- **Goal:** fire bursts, re-seeds and palette switches at times, exactly when scrubbing (W §3.11).
- **Files:** new `src/features/document/signals.ts` (the pure functions below, in the core layer because the evaluator reads them); lane rendering and editing in `src/features/timeline/lanes-canvas.ts`; changed `src/features/document/types.ts` and `schema.ts` (`Marker` filled in for `DocumentV2.markers`, 1.1; new `DocumentV2.signals`, default `[]`).
- **Details:**
  - **Markers** (`DocumentV2.markers`, empty until now): a name and a frame. M adds one. They are snap targets for keys.
  - **Signals** (`DocumentV2.signals`): `{ frame, kind: 'reseed' | 'palette' | 'burst', target, value }`.
  - **Pure functions of time:**
    - `seedAt(frame) = hash(seed, count of reseed events ≤ frame)`;
    - `paletteAt(frame)` is the last palette event ≤ frame;
    - `burst` is a contract (`{ frame, count }` list) that Phase 8 particles read.
  - Controllers see `ctx.signals`, and `seedAt(frame)` feeds the `seed` of the 1.12 copy context.
- **Tests:**
  - unit: scrubbing backwards and forwards gives identical seeds;
  - unit: export equals preview across a reseed;
  - unit: deleting a signal reverts the frames after it.
- **Done when:** a preset re-seeds at its loop point and still loops (R §3 rule 9).
- **Commit:** `feat: markers and signal track`

> **DECISION NEEDED (D-5g): what a reseed changes.** **Recommendation:** only the document seed seen by controllers and modifiers from that frame on. It is never written back to the Params, so it is exact under scrubbing and undo-free.

### Step 5.17 — Playback: frame dropping, Play every frame, scrub cache
- **Goal:** real-time playback by default and instant scrubbing of what was already seen.
- **Files:** changed `src/features/sketch-host/transport.ts` (the existing `Transport` clock, which today lets the slowest layer set the pace), `src/features/canvas/view-menu.tsx` (0.11), `src/features/canvas/hud.tsx` (0.12), `src/features/canvas/picture-cache.ts` (1.14: a new key kind), `src/features/timeline/lanes-canvas.ts` (the band).
- **Details:**
  - The document time is the wall clock since play started. Late frames are skipped by default (added in consistency pass: stateful objects, such as 8.11's `sim-clock`, still step through skipped frames without drawing).
  - "Play every frame" sits in the View menu, and the HUD shows dropped frames per second.
  - **The frame cache** stores `ImageBitmap`s in the picture cache (1.14, inside its 256 MB cap), keyed `frame:<docVersion>:<viewKey>:<frame>`:
    - `quality: 'draft'` frames are cached while playing, and `'final'` (settled) frames while paused;
    - any edit clears it;
    - a band on the timeline shows cached frames (a token colour, not green, because the interface is monochrome).
- **Tests:**
  - perf: a heavy document plays in real time with drops counted;
  - unit: the cache key changes on any edit;
  - Playwright: the band grows while scrubbing.
- **Done when:** the 19 §3.3 playback budgets pass.
- **Commit:** `perf: frame dropping, Play every frame and scrub cache`

### Step 5.18 — Variations grid gains Mutate
- **Goal:** the variations grid explores values, not only seeds.
- **Files:** changed `src/features/variations/*` (4.19); new `src/features/variations/mutate.ts`, `src/states/mutate/`.
- **Details:**
  - **Mutate:** each unlocked Param (exposed Params first, 4.17, then every changed Param by 2.4's rule: differs from its default or is driven) is jittered by ±10 % of its `ParamMeta.softRange`, seeded by (cell, generation). It is clamped to the hard `range`, and counts stay whole.
  - **Locks:** a lock toggle beside each Param in the grid's side strip, and "Lock for Mutate" on the row menu (D-5h).
  - Seeds and Mutate are a segmented switch (`toggle-group.tsx`, 2.1).
  - Adopting a cell is one undo step (`store.apply`) that sets all the changed values.
- **State page:** `src/states/mutate/`: everything locked (Mutate disabled, with the reason), 0 unlocked, 60 Params.
- **Tests:**
  - unit: the same generation gives the same mutation;
  - unit: values stay within range;
  - V10 still holds for mutated cells.
- **Done when:** Mutate works on every wave-1 and wave-2 preset.
- **Commit:** `feat: Mutate in the variations grid`

> **DECISION NEEDED (D-5h): where the Mutate locks live.** **Recommendation:** in the grid's side strip, plus the row menu, never as a permanent icon on every inspector row (5-row rule, AD §1).

### Step 5.19 — Presets wave 2 and "See an example" for each controller
- **Goal:** the Phase 5 presets and one snippet per controller.
- **Files:** `src/features/presets/documents/*` (4.21), `src/features/presets/examples/<controller>.json` (the 4.22 folder).
- **Details:**
  - **Wave 2 (R §6, Ph5):**
    - #1 Breathing grid (the first lesson);
    - #2 Truchet tiles;
    - #4 Airport carpet;
    - #11 Pendulum wave;
    - #18 Isometric boxes;
    - #21 Mesh gradient: noise-driven blobs only, with blur and grain waiting for Phase 6 effects (D-5i);
    - #22 Riso print: blend modes and per-ink Jitter, with grain waiting for Phase 6;
    - #23 Moiré;
    - #24 Kinetic dots;
    - #25 Displaced squares.
  - Each preset passes `rules.browser.test.ts` (4.21).
  - **Examples:** one per controller and per extra: Random, Gradient, Stagger, Oscillate, Ramp, Bounce, Noise, Falloff, Link, Formula, Code, Loop, Steps, Limit, plus shape keys, Morph, signal track and shared assets.
- **Tests:** the rules test; an example-coverage test over the controller registry (as 4.22 does for modifiers).
- **Done when:** all 24 presets pass (the 14 from 4.21 plus these 10), and every controller has an example.
- **Commit:** `feat: presets wave 2 and controller examples`

> **DECISION NEEDED (D-5i): what ships for Mesh gradient and Riso print before Phase 6's effects.** **Recommendation:** ship them in Phase 5 without blur and grain, marked "look improves in Phase 6", rather than hold them back. Their lesson (Noise controller, blend modes) works now.

### Step 5.20 — Performance and the breathing-grid check
- **Goal:** prove the Phase 5 budgets and the 19 Phase 5 "you can then".
- **Files:** new `perf/phase5-controllers.spec.ts` (on `perf/lib.ts`, 0.5; baselines in `perf/baselines.json`), `e2e/breathing-grid.spec.ts`.
- **Details:**
  - **Perf:**
    - 100,000 GPU copies with GPU controllers at 60 fps;
    - 5,000 copies with CPU-only controllers (Link and Formula) at 60 fps;
    - scrubbing a number at 60 fps;
    - no task > 50 ms.
  - **e2e:** build the breathing grid with no code: a Repeat grid, keys on scale, Noise as an extra with Loop, export a GIF; frame 0 equals frame L byte-for-byte.
- **Done when:** both pass and the baselines are stored.
- **Commit:** `test: Phase 5 performance and breathing-grid scenario`

---

## Phase gate checklist
- [ ] Every step test passes; `npm run check` and `npm run gate` are green; the formula fuzz suite (10,000 runs) passes.
- [ ] Every controller and extra works on every value kind, including GPU copies (the matrix test).
- [ ] Loops repeat exactly: frame 0 equals frame L, bitwise, for Noise, Oscillate, Loop and Stagger in PNG, video, GIF and the web page.
- [ ] Preview equals export (SwiftShader; fails if skipped); SVG values within the stated tolerance.
- [ ] Old projects are pixel-identical (`smooth` keys unchanged).
- [ ] Budgets:
  - 100,000 GPU copies at 60 fps;
  - scrubbing at 60 fps with zero React commits;
  - 10,000 keys scroll at 60 fps;
  - ≤ 4 WebGL contexts (`contexts.live()`, 0.5 / 1.22).
- [ ] Complexity:
  - 4 regions with nothing selected (the timeline stays closed until the first key);
  - ≤ 5 rows plus More;
  - controller settings fold under their row;
  - one curve editor at most.
- [ ] Break-ui on the whole app: the gate list from the README, plus 3 extras on 50 values, a 100,000-frame document, a deleted Link source, a formula 2,000 characters long.
- [ ] No "driver" wording left in the interface.
- [ ] Licence page:
  - popmotion (MIT, © Framer BV);
  - thi.ng ports (Apache-2.0 NOTICE);
  - d3-ease (BSD-3, Penner);
  - bezier-easing, simplex-noise, flubber, acorn (MIT);
  - the GLSL noise port notice.
- [ ] Every controller is found by Ctrl+K and has "See an example".
- [ ] The phase report is appended, then your hands-on sign-off and one final commit.

## Risks
- **GPU against CPU drift.** Floats differ between GPU and CPU. Random uses `uint` maths, which matches bitwise. Noise is held to 1e-4, and PNG and video both render on the GPU path, so only SVG uses the CPU twin.
- **Evaluation-order surprises:** for example, Limit before Noise. The order is fixed (Loop and Steps, then main, then Noise and Limit in list order), shown top to bottom under the row, and covered by the matrix test.
- **Formula escape.** The whitelist plus closures has no path to `globalThis`, and the fuzz suite guards it. Never add member access beyond `Math.x`.
- **flubber is unmaintained** (2018). It is lazy-loaded, used only for unrelated shapes, and the risk is accepted (AA §3.4).
- **The timeline rewrite** is the largest interface change. The DOM timeline stays behind a flag until 5.14's tests pass.
- **Too many choices in "Drive with…".** The menu is grouped into 3 headings with ≤ 5 items each. Formula and Code sit under a separator.
- **Scope:** 20 steps. If time runs over, the cut order is Mutate locks UI polish, then Bounce, then the Distance link source. None blocks the breathing grid.

## Phase report
*(Appended at the gate: what was built, any deviations, the measured budgets, known issues.)*

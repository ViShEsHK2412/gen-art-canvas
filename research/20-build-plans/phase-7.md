# Phase 7 — References, the node graph and code

**Goal (19 §4 Phase 7).** Everything connected. One drawing drives another, and the whole artwork appears as nodes and as code.

**You can then:** build the flower-hill example end to end. Bending the hill moves every flower.

**Done when (19):**
- an edit in any view updates all views;
- the code view always matches the artwork.

**Sources:**
- 15 §5 (views), §6 (code), §13 (node anatomy);
- V §3.4–3.6 (node usability, gizmos, Apply once);
- W §1 (exposed Params, PCG point sets);
- U §7 (linked styles);
- Y §3 (code view);
- AD §4–5, §9 (graph scope, code folding, cost);
- AC §3 (React Flow at scale);
- AB §10 (cook times).

**Decisions used here:**
- approved: dagre for node auto layout and Tidy (L). The package is `@dagrejs/dagre`, per DECISION 7a's recommendation (pending; 19 §2 says only "dagre");
- approved: "controller" is the name, and "Drive with…" is the menu.

---

## 0. Uses from earlier phases

Names as [CONSISTENCY §1](CONSISTENCY.md); the step that builds each.

| Name | Built in |
|---|---|
| `src/features/document/types.ts`: `DocumentV2`, `DocObject`, `ObjectBase.visible` (eye: drawn) and `computed` (check), `GeneratorObject.graph`, `Param {value, main, keys?, extras}`, link controller `{kind:'link', from, map?, curve?, fallback?}`, `ObjectRef {ref}`, `Modifier {id, kind, on, params, inputs: Record<string, ObjectRef \| null>}`, `ParamPath`; `schema.ts` (additions with defaults) | 1.1 |
| `migrate.ts` (upgrade rules); `session.ts` (selection, `selection: {ids}` from 2.8, `copy` from 9.1) | 1.2, 2.8 |
| `store.ts` `apply(recipe, {mergeKey?, label?})`, `gesture`, `undo`, `jumpTo`; `ops.ts` recipes; Godot merge | 1.3 |
| `use-doc.ts` slice hook; `frame-dispatch.ts` | 1.5 |
| `resolve.ts` `resolveParam` (worker and main thread) | 1.7 |
| `src/features/geometry/flatten.ts` (0.25 px, zoom-independent bucket) | 1.8 |
| `src/features/evaluator/core.ts`, `demand.ts` (hidden but referenced objects run geometry only), version channels `source/modifiers/style/transform/meta`, stages `geometry → styled → placed`, `checkpoint()`, order-shuffle flag, copy context `{frame, t, seed, i, n, copyId}` | 1.12 |
| `src/features/document/order.ts`: topological order over `ObjectRef` and `link` paths, `canReference(doc, from, to)` | 1.12 |
| `EvaluatorApi.evaluate(EvalRequest)`, `EvalResult.timings[id] = {geometry, style, raster}`, `client.ts` mailbox (draft, then `final` after 150 ms), `protocol.ts` | 1.14 |
| `src/lib/perf.ts`; HUD "slowest layer" | 0.5, 0.12 |
| Heavy panels (Nodes, Code) load when opened | 0.25 |
| Command registry `src/features/input/commands.ts`, cmdk `command-search.tsx` | 1.18 |
| Layer time badge (> 8 ms) | 1.22 (also in 4.18) |
| `menu.tsx` (Menu, ContextMenu), `popover.tsx`, `tooltip.tsx` | 0.7, 2.1 |
| `param-slider.tsx`, `number-field.tsx`, `color-field.tsx`; inspector `src/components/inspector/` (`param-row.tsx`, More, search) | 2.2, 2.3, 2.4 |
| Hit testing; canvas overlays `src/features/canvas/overlays/` | 2.6, 2.8 |
| Adjust last action: `{label, params, rerun(values)}` through `history.ts`, panel `src/features/canvas/adjust-last.tsx` | 2.17 |
| Layers panel `src/components/layer-tree/` | 3.9 |
| `src/features/modifiers/registry.ts` `ModifierDef` (`run`, `input: 'instances' \| 'realised'`, `output`), files in `src/features/modifiers/library/`, generators in `src/features/modifiers/generators/` | 4.1, 4.11 |
| Per-modifier timings and errors; Viewport off | 4.2 |
| Godot Curve2D port and `arclength.ts` | 4.7 |
| Repeat "Along path" layout and Clip, with the `inline \| ref` path/shape Param (D-4c) | 4.8, 4.11 |
| Scatter (inside, on outline, stable ids) | 4.13 |
| Exposed Params `src/features/document/exposed.ts` | 4.17 |
| Asset catalog `src/features/presets/catalog.ts`; presets in `src/features/presets/documents/`; `rules.test.ts`; examples in `src/features/presets/examples/` | 4.20, 4.21, 4.22 |
| `controller-mark.tsx` | 5.1 |
| Behaviours (Oscillate 5.5, Random per copy 5.4); Link with value outputs `count`, `bounds`, `length` and Distance | 5.4, 5.5, 5.8 |
| Formula compiler `src/features/controllers/formula/compile.ts` (acorn whitelist) | 5.9 |
| Shared assets `src/features/document/shared-assets.ts`, `DocumentV2.sharedAssets` (Palette, Gradient, Curve) | 5.13 |
| Live Boolean modifier `src/features/modifiers/library/boolean.ts` | 6.10 |
| Style presets in unit-box space; looks (glow) | 6.18, 6.21 |
| Existing: `src/design-system/components/graph.tsx` (the only `@xyflow/react` import, 0.7 lint), `code-editor.tsx` (the only CodeMirror import), `src/nodes/nodes.js`, `code-node.ts`, `src/features/sketch-host/` | today's code |

---

## Steps

### Step 7.0 — Dependencies, register and licences
- **Goal:** add the phase's packages through the proper route.
- **Files:**
  - `package.json`: add `@dagrejs/dagre` (DECISION 7a) and make sure `astring` is a runtime dependency (5.9's fuzz tests may have added it as dev; check first);
  - `research/notes/AA-library-register.md`: a dagre row, as AD §4 requires;
  - `src/lib/licences.json`: dagre (MIT), astring (MIT), d3-force and d3-hierarchy (ISC);
  - `d3-force` and `d3-hierarchy` are in 19's "add now" list, but no earlier step installs them: add them here if they are missing.
- **Uses:** `@dagrejs/dagre`, astring, d3-force, d3-hierarchy (19 §2).
- **DECISION NEEDED (7a) — which dagre package.** Dagre itself is approved (DECISIONS, Decided); only the package name is open.
  - `@dagrejs/dagre` is the maintained continuation under the dagre organisation: MIT, ships its own types, and gets current releases.
  - The original `dagre@0.8.5` has not changed since 2019 and needs `@types/dagre`.
  - **Recommendation:** `@dagrejs/dagre`, the same project and the same API. Every mention of "dagre" in this file means this package.
- **Tests:** `npm run check` passes; `npm run check:bundle` shows dagre and d3-force only in lazily loaded chunks; the licence page lists every package.
- **Done when:** installed, registered, and listed on the licence page.
- **Commit:** `chore: add dagre, astring, d3-force and d3-hierarchy`

### Step 7.1 — References in the document, with cycle refusal
- **Goal:** let a modifier input or a source point at another object, and refuse any loop. This **extends** 1.1's `ObjectRef` and `Modifier.inputs`, and 1.12's `order.ts`; it does not build a second reference graph.
- **Already in 1.1 / 1.12:** `ObjectRef {ref: Id}`; `Modifier.inputs: Record<string, ObjectRef | null>` (ids, never copies); `order.ts` with a topological order over `ObjectRef` and `link` paths, and `canReference(doc, from, to)`, which refuses cycles when connecting; demand that pulls in referenced objects (geometry only when hidden).
- **Files:**
  - `src/features/document/types.ts` and `schema.ts` (additions with defaults): `ObjectRef` gains `out?: 'shapes' | 'path' | 'points' | 'value'`, `key?: string`, `space?: 'local' | 'world'` and `muted?: boolean`; a slot may hold a list (`ObjectRef[]`) for operands such as Boolean with;
  - `src/features/modifiers/registry.ts` (4.1): `ModifierDef` gains `slots?: Record<string, { accepts: Out[]; label: string; list?: boolean }>`, for example `{ path: { accepts: ['path'], label: 'Along' } }`. The D-4c `inline | ref` Params of 4.8 and 4.11 point their `ref` branch at a slot;
  - `src/features/document/order.ts` (1.12), extended to cover modifier inputs, Link controllers, exposed links (4.17), style links (7.13) and sketch inputs (7.16). It adds:
    - `canReference` returns the loop path (`{ ok: false, path: Id[] }`) as well as the refusal;
    - `usedBy(id): {id, where}[]`;
  - `src/features/document/ops.ts`: recipes `setRef`, `clearRef`, `muteRef`, applied with `store.apply(recipe)`. `setRef` runs `canReference` first. On a cycle it returns `{ refused: 'cycle', path }` and applies nothing;
  - `src/features/evaluator/core.ts`: resolves an `ObjectRef` to the target's **`geometry` stage** output (source → modifiers), before the target's own transform unless the ref's `space` is `world`. `demand.ts` already adds every referenced object.
- **Details:**
  - A cycle refusal shows a Message: "That would make a loop: Hill → Flower → Hill." It names the path, with no modal.
  - Deleting a referenced object leaves the slot empty, with a node warning and a "Missing: Hill" chip. Undo restores both.
  - A reference to a group resolves to all its descendants' shapes, merged.
  - References are **always live**, never copies (15 rule 4).
  - Copies stay copies: a referenced Repeat hands over a point set unless the slot needs realised shapes, following 4.1/4.2's `input: 'realised'` rule.
- **Tests:**
  - unit tests on the `order.ts` additions (`usedBy`, loop paths);
  - fast-check: random sequences of `setRef` on 2–30 objects never produce a cycle, and every refused op left the document unchanged;
  - deleting a referenced object, then undo, returns the document byte-identical.
- **Done when:** refs evaluate, loops are refused with a named path, and the property test passes.
- **Commit:** `feat: references between objects with cycle refusal`

### Step 7.2 — Eye and check: drawn versus computed; "used by" marks
- **Goal:** a hidden source still feeds others, and the layers panel makes both states plain.
- **Files:**
  - no schema change: `ObjectBase.visible` (the eye: drawn) and `computed` (the check, default true) exist since 1.1, and this step gives `computed` its UI;
  - `src/features/evaluator/demand.ts` (1.12): demanded = computed && (visible && on screen, or referenced by something demanded, or previewed, or being exported). 1.12 already runs hidden-but-referenced objects as geometry only; this step adds the `computed` gate. The style, raster and effect stages run only for drawn objects;
  - `src/components/layer-tree/layer-tree.tsx` (3.9): a check column, plus a "used by" mark (Lucide `link`, plus a count when over 1) from `order.ts` `usedBy` (7.1). Its tooltip lists the users, and clicking it selects them;
  - `src/states/layers-refs/` (new).
- **Details:**
  - An **unchecked** object computes nothing. Its users get an empty input and the warning "Hill is switched off".
  - **Hidden but checked** sources show their row in muted text. With the source selected, the canvas draws a 1 px dashed ghost of the hidden source's outline, so you can still edit it.
  - Mark wording (AD §10) is "Used by 3", never "dependents".
- **State page:** `states/layers-refs`. It shows: normal; hidden source feeding two users; unchecked source with a broken user; used by 1, 12 and 999; a long name inside the used-by tooltip; a 320 px panel.
- **Tests:**
  - unit: the demand set for the four eye/check combinations;
  - browser: hiding the hill keeps the flowers in the same place (pixel compare); unchecking it empties them and shows the warning.
- **Done when:** the semantics hold in the evaluator and the panel, and the break-ui pass is fixed.
- **Commit:** `feat: drawn and computed switches with used-by marks`

### Step 7.3 — Filling references: pickers, drag a row, the three reference modifiers
- **Goal:** Along path, Boolean with and Scatter onto, with every way to fill a slot.
- **Files:**
  - **Along path:** `src/features/modifiers/library/repeat.ts` (4.8). Its "Along path" layout already uses the Godot Curve2D port (4.7) for even spacing, plus align, start, end, offset; this step fills the `ref` branch of its D-4c path Param through a `path` slot, and adds loop. "Along path" in menus opens Repeat with that layout. `library/clip.ts` (4.11) gets the same `ref` branch for its shape;
  - **Scatter onto:** `src/features/modifiers/library/scatter.ts` (4.13) gains an `onto` slot. When it is filled, Inside and On outline sample the referenced outline or area (an Unreal PCG point set) instead of the object's own bounds; the sampler and its stable `id`s are reused unchanged. Menus list it as "Scatter onto";
  - **Boolean with:** `src/features/modifiers/library/boolean.ts` (6.10): operands may come from a `with` list slot (`ObjectRef[]`) as well as the group's children; an upgrade rule in `migrate.ts` covers Phase 6 documents;
  - `src/design-system/components/ref-field.tsx` (new, Base UI Combobox): lists objects with their kind icon, a "Pick on canvas" button (crosshair mode; Esc cancels) and Clear;
  - `src/components/layer-tree/` (3.9): rows are drag sources (`application/x-gac-obj`), and ref fields and modifier chips (4.3) are drop targets. An invalid target (a cycle or the wrong kind) shows a not-allowed cursor plus the reason in a tooltip;
  - `src/states/ref-field/`.
- **Details:**
  - A slot accepts only matching outputs. A text object counts as a path source from Phase 8 on.
  - The pick mode highlights valid objects on hover and dims invalid ones.
  - Each gets a "See an example" document in `src/features/presets/examples/` (4.22; 17 §2.4).
- **State page:** `states/ref-field`. It shows: empty, filled, missing target, refused cycle (message), pick mode, drag-over valid and invalid, and a 60-character object name.
- **Tests:**
  - unit: the even spacing of Along path matches the Godot test values;
  - Scatter onto keeps its ids stable when density changes;
  - browser: dragging a row onto the Along slot fills it as one undo step;
  - preview-equals-export for all three modifiers.
- **Done when:** all three work with picker, pick-on-canvas and drag, and their examples open.
- **Commit:** `feat: along path, boolean with and scatter onto through references`

### Step 7.4 — Flower-hill fixture (the phase's acceptance document)
- **Goal:** one fixture proves references end to end.
- **Files:**
  - `tests/fixtures/projects/flower-hill.gac.json`: a pen-drawn hill; a flower made of an ellipse with Repeat radial; Scatter onto the hill (60 flowers, Random per copy on scale);
  - `e2e/flower-hill.spec.ts`.
- **Tests:** dragging a hill point moves every flower in the same frame as the settled art (≤ 1 frame on the live object, final ≤ 250 ms); the flower count is unchanged; export pixels equal preview.
- **Done when:** the spec passes, and it is added to the phase-gate fixture set.
- **Commit:** `test: flower-hill reference fixture`

### Step 7.5 — Document ↔ graph mapping
- **Goal:** the graph is generated from the document, never stored (15 §13).
- **Files:**
  - `src/features/node-graph/map.ts` (new): `docToGraph(doc, { scope, openFrames, selection }) → { nodes, edges, stubs }`;
  - `src/features/node-graph/apply.ts` (new): `graphEditToRecipe(edit)`, an Immer recipe built from `ops.ts` recipes and applied with `store.apply(recipe, {label})` (1.3);
  - `src/features/node-graph/ids.ts` (new).
- **Details:**
  - **Deterministic ids:**
    - `obj:<id>`, the closed frame;
    - `src:<id>`;
    - `step:<id>:<modId>`;
    - `ctl:<paramPath>`, a controller node;
    - `out:<id>`, the style · transform · mask · blend output.
  - **Edges:**
    - the main shape wire (source → steps → out), solid;
    - reference wires, dashed (`ObjectRef` → slot port);
    - Link controllers (value output → Param port);
    - controller → Param.
  - **Value outputs (15 §13):** every step node can expose `count`, `bounds.w/h`, `length` and `area`. A wire from one into a Param creates a Link controller (`{kind: 'link', from, map?}`). 5.8 already lets Link read `count`, `bounds` and `length`; this step adds `area` and the ports.
  - **Scope:**
    - **Selection** (the default) shows the selected objects plus anything one reference away, drawn faded;
    - **Whole document** shows every top-level object as a closed frame.
  - Links to objects out of scope end in a labelled stub, "→ Hill" (AD §4); clicking the stub brings that object into scope.
  - **Closed frames:** each object shows as one frame with its title, thumbnail, step chips and its exposed Params. Tab or double-click opens it (level 2), revealing the source, the steps, the controllers and the output. There is **no level 3**: a generator's own graph (`GeneratorObject.graph`) replaces the view, with a path bar ("Document › Flower › Scatter"). Groups appear as collapsed frames.
  - **Edits map back:**

    | Graph edit | Document recipe |
    |---|---|
    | add a node on the shape wire | insert a modifier |
    | delete a step | remove a modifier |
    | wire into a Param | Link or a controller |
    | delete a controller wire | back to the fixed value |
    | wire into a ref slot | `setRef` |

  - Free wiring that has no document meaning is refused with a reason.
  - Mapping is memoised per object version channel (1.12), so editing one object re-maps one frame.
- **Tests:**
  - unit: round trip, where `docToGraph` → each edit → `graphEditToRecipe` → `docToGraph` gives the expected graph;
  - fast-check: random documents map with no dangling edges;
  - perf: mapping the L reference document takes ≤ 30 ms.
- **Done when:** every graph edit has a recipe, and the round-trip tests pass.
- **Commit:** `feat: generate the node graph from the document`

### Step 7.6 — Automatic layout with dagre; Tidy (L)
- **Goal:** the layout is generated, and a hand nudge stays until Tidy.
- **Files:**
  - `src/features/node-graph/layout.ts` (new): a `@dagrejs/dagre` wrapper with `rankdir: 'LR'`, `nodesep: 24`, `ranksep: 64`, and node sizes from measured boxes (falling back to estimates);
  - `src/features/node-graph/layout.worker.ts` (new, comlink), used when a layout job has more than 200 nodes;
  - `src/features/document/types.ts` and `schema.ts` (addition with a default): `DocumentV2.view?: { graph?: { pos: Record<string, {dx, dy}> } }`.
- **Details:**
  - Each open frame is laid out on its own, then the top level is laid out with frames as single boxes. This keeps every dagre call small.
  - Results are cached by a structure hash (node ids + edges + sizes).
  - **Hand positions** are stored as overrides: `doc.view.graph.pos[nodeId] = {dx, dy}`, as an offset from the auto position. Tidy (L) clears the overrides in scope, as one undo step.
  - **DECISION NEEDED (7b) — are hand positions saved with the project?**
    - **Recommendation:** yes, under `doc.view`. Undoable, merged per drag (one `store.gesture`, 1.3), excluded from the code view and from the "changed" state. The alternative (session only, in `session.ts`) loses arrangements on reload.
  - Layout runs again only when the structure changes, never while values change.
  - Changed positions animate over 150 ms ease-out, and there is no animation with reduced motion.
- **Tests:**
  - unit: layout is deterministic, with the same positions for the same input;
  - perf: 1,500 nodes (L document, whole scope, all frames open) laid out and opened in ≤ 300 ms (19 §3.3), with the worker counted.
- **Done when:** Tidy works, overrides persist, and the budget passes.
- **Commit:** `feat: dagre layout and Tidy for the node graph`

### Step 7.7 — Graph panel replaces the old node editor
- **Goal:** one Nodes tab showing the whole document. The old per-layer editor is removed.
- **Files:**
  - **new:** `src/features/node-graph/graph-panel.tsx` (header: scope segmented control, path bar, Overlays menu, Tidy, Fit);
  - **new:** `src/features/node-graph/views/frame-node.tsx`, `step-node.tsx`, `controller-node.tsx`, `output-node.tsx`, `stub-node.tsx` and `gen-node.tsx` (moved from `node-editor.tsx`'s `GenNodeView`, for generators' own graphs);
  - **new:** `src/features/node-graph/graph-store.ts`, the graph view's store fed by `map.ts` and handed to xyflow through `src/design-system/components/graph.tsx` (the only file that imports `@xyflow/react`, 0.7 lint). Components select their own slice and never read the full nodes array (AC §3);
  - **delete:** `src/components/node-editor.tsx` after the move. `node-properties.tsx` is folded into the inspector (`src/components/inspector/`, 2.4), where a selected graph node shows its Params as inspector rows. `node-code-panel.tsx` becomes the code-step editor (7.14);
  - **kept:** `src/nodes/nodes.js`, `node-layer.ts` and `code-node.ts`. They remain the engine for `GeneratorObject.graph`;
  - `src/states/graph-panel/` (replaces `src/states/nodes-pages.tsx`).
- **Details:**
  - **Speed and level of detail (AC §3, 19 Phase 7):**
    - node and edge types are declared at module level and memoised;
    - no shadows or animated edges;
    - groups are collapsed by default, so the default view has ≤ 200 visible nodes;
    - `onlyRenderVisibleElements` turns on above 300 nodes.
  - **Three zoom detail levels**, read as booleans from the zoom selector that `graph.tsx` exposes (xyflow's `useStore(s => s.transform[2])`):

    | Zoom | What a node shows |
    |---|---|
    | ≥ 0.6 | Full node |
    | 0.4–0.6 | Header, connected ports and thumbnail |
    | < 0.4 | A plain labelled box, with no widgets or ports |

    This reconciles AD's 60%/30% with 19's 0.4: 19 wins on the 0.4 floor.
  - **Keys:**
    - Home fits;
    - F frames the selection;
    - Tab opens or closes a frame;
    - Ctrl+G groups (objects, as in the layers panel);
    - Delete removes;
    - Ctrl+H toggles unused sockets.
  - There is **no minimap**.
  - The bottom panel opens itself on "Open Nodes" (AD §3). The panel stays a lazily loaded chunk (0.25).
- **State page:** `states/graph-panel`. It shows:
  - empty document ("Nothing selected. Select an object, or switch to Whole document.");
  - one object closed and opened;
  - flower-hill in both scopes;
  - stubs;
  - a 1,500-node L document;
  - the three LODs;
  - a 320×200 panel;
  - a 60-character object name;
  - a generator's own graph entered through the path bar.
- **Tests:**
  - browser: the panel opens in ≤ 150 ms after the first load;
  - perf: panning 1,000 nodes holds ≥ 50 fps (19 §3.3);
  - every old node-layer fixture (migrated to a Generator in 1.2) opens, and Tab shows its graph unchanged.
- **Done when:** the old editor is gone, old node layers open inside generators, and the budgets pass.
- **Commit:** `feat: whole-document node graph replaces the layer node editor`

### Step 7.8 — Node anatomy, preview flag and shared selection
- **Goal:** the 15 §13 node, and one selection across all views.
- **Files:**
  - `views/step-node.tsx`;
  - `src/features/node-graph/param-row.tsx` (new). It reuses the design-system editors the inspector uses (`param-slider.tsx`, `number-field.tsx` 2.2, `color-field.tsx` 2.3, `select.tsx`) plus `controller-mark.tsx` (5.1), and the same metadata rules as the inspector's `param-row.tsx` (2.4);
  - `src/features/document/session.ts`: the selection (1.2, 2.8) adds `node` and `param` focus;
  - `EvalRequest.previews` (1.14) carries the previewed node;
  - the canvas overlay's "Previewing: Jitter · Esc to stop" banner (`src/features/canvas/overlays/`).
- **Details:**
  - **Header:** name, preview (◉), bypass (⏻) and View code (`</>`).
  - **Rows:** one per Param, holding an editor, a controller mark (none, ◆, ~, link, ƒ, `</>`) and a left input port. There are at most 5 core rows, then More (the same metadata as the inspector).
  - A driven row shows its live value greyed out. Dragging it asks "Replace Oscillate with a fixed value?"
  - **Bottom:** thumbnail (when preview is on) and an error line.
  - **Ports:** two shapes only, "one value" (square) and "per copy" (diamond) (V §9.4).
  - **The preview flag** is separate from editing. The canvas shows that node's output, with a persistent banner, and export ignores it, with a warning in the export dialog when one is on.
  - **Shared selection:**
    - clicking a node selects its object on the canvas, its layer row and its inspector section;
    - selecting a Param in the inspector highlights its port;
    - selecting a copy (Phase 9) highlights the step that made it.
  - The 19 §3.3 budget applies: selecting a layer updates all views in ≤ 100 ms.
- **State page:** `states/node-anatomy`. It shows: every controller mark; driven-greyed; error; bypassed; preview on (with the banner); More open; long labels; 40 Params.
- **Tests:** browser: selecting in each of the four views highlights the other three; perf: ≤ 100 ms.
- **Done when:** the anatomy matches 15 §13 and selection is shared.
- **Commit:** `feat: node anatomy with controller marks, preview flag and shared selection`

### Step 7.9 — Blender usability, part 1: growing and changing graphs
- **Goal:** the four fastest graph edits (V §3.4).
- **Files:**
  - `graph-panel.tsx`;
  - `src/features/node-graph/wire-search.tsx` (new), built on cmdk's `Command` primitive as in `src/features/input/command-search.tsx` (1.18), listing from the modifier registry (4.1), the controller registry (5.2) and the asset catalog (4.20);
  - `src/features/node-graph/swap.ts` (new).
- **Details:**
  - **Drag a wire into empty space:** `onConnectEnd` with no target opens the search at the pointer. It lists only modifiers, controllers and objects whose ports fit the wire's type. Picking one inserts it and wires it, as one undo step.
  - **Drop a node on a wire:** dragging a step node over a shape wire highlights the wire, and dropping inserts it there (a modifier reorder). Holding Alt disables the drop. The layout re-flows, and the neighbours move.
  - **Swap (Shift+S):** replaces a step's `kind`, keeping inputs and Params that match by key and unit, for example "Swap Jitter → Noise warp". The Params that were dropped are listed in Adjust last action (2.17).
  - **Cut links:** Ctrl+right-drag draws a knife line, and every wire it crosses is removed.
  - **Hide unused sockets:** the default state; Ctrl+H toggles it per node.
- **State page:** `states/graph-edits`. It shows: wire search empty, filtered, and with no matches; the drop-on-wire highlight; the swap menu with lost Params; the knife line.
- **Tests:** browser, one per edit. Each is one undo step and gives the expected document.
- **Done when:** all five edits work and undo cleanly.
- **Commit:** `feat: wire search, drop on wire, swap, cut links and hidden sockets`

### Step 7.10 — Blender usability, part 2: debugging graphs
- **Goal:** see what flows and what costs.
- **Files:**
  - `graph-panel.tsx`;
  - `src/features/node-graph/overlays.ts` (new);
  - `src/features/evaluator/stats.ts` (new): per-port summaries, sent alongside `EvalResult` (1.14) when the graph panel asks for them.
- **Details:**
  - **Mute links:** Ctrl+Alt+right-drag, or right-click a wire → Mute. A muted reference (`ObjectRef.muted`, 7.1) gives an empty input; a muted controller wire uses the fixed value. It draws as a muted dashed line with a bar mark across it, using monochrome tokens only.
  - **Socket inspection:** hovering a port shows the last value, or "shapes: 60 paths, 1,240 points".
  - **Node warnings:** shown in the header from the last run (`EvalResult.errors` and 4.2's per-modifier errors).
  - **Viewer slots:** Ctrl+1…9 assigns the hovered node to a slot, and 1…9 previews that slot, using the same preview flag. Slots live in `session.ts` (not undoable).
  - **The Overlays menu:** timings (7.11), thumbnails, wire values and fade off-scope.
- **State page:** `states/graph-debug`. It shows: a muted reference, a muted controller, socket tooltips (number, colour, huge shape counts), a warning header, and slots 1–9 assigned.
- **Tests:** unit: a muted ref gives an empty input; browser: the tooltip values equal the evaluator stats.
- **Done when:** everything listed works.
- **Commit:** `feat: mute links, socket inspection, viewer slots and graph overlays`

### Step 7.11 — Cook-time overlay
- **Goal:** compute times per node and per object, quiet until they matter (AD §9).
- **Files:**
  - `src/features/evaluator/stats.ts`: a rolling median of 10 evaluations over `EvalResult.timings` (per object and stage, 1.14) and 4.2's per-modifier times, giving a `ms` per step and per object, sent with each result;
  - `overlays.ts`;
  - `src/components/layer-tree/`, whose time badge already exists (1.22; 4.18).
- **Details:**
  - The overlay reads the stats **through a ref** and writes to the DOM directly, with no React state (AC §3).
  - Each node shows ms. Frames show the sum of their children. The output node shows the object total.
  - Shading is against the 16 ms frame: nothing under 8 ms, bold text from 8–16 ms, and an inverted chip over 16 ms (monochrome tokens only).
  - The HUD's "slowest layer" (0.12) reads the same map.
- **Tests:** unit: frame sums; browser: the overlay causes no React commit per evaluation (profiler count).
- **Done when:** the times show, and with the overlay off it costs nothing.
- **Commit:** `feat: cook-time overlay in the node graph`

### Step 7.12 — Apply once
- **Goal:** run any modifier one time as a command (V §3.6).
- **Files:**
  - `src/features/modifiers/apply-once.ts` (new);
  - a command per modifier in `src/features/input/commands.ts` (1.18), found by Ctrl+K ("Apply once: Subdivide…");
  - the context menu on the selection (ContextMenu, 2.1);
  - Adjust last action registration (2.17).
- **Details:**
  - It runs the `ModifierDef.run` (4.1) on the selection's current evaluated `geometry` stage, at the current frame and with fixed values, then writes the result as editable `ShapeObject`s (`source.kind: 'path'`), replacing the selection.
  - It is one undo step. F9 shows the modifier's Params, and editing them re-runs the op as the same history entry.
  - Code modifiers can be applied once too.
  - Applying a modifier out of its stack order is not allowed (V §9.6). Apply once works only on whole objects.
- **Tests:** unit: the Apply once result equals the live modifier's output, geometry-equal; browser: F9 changes count, and undo restores.
- **Done when:** it works for every built-in modifier and for code modifiers.
- **Commit:** `feat: apply once with adjust last action`

### Step 7.13 — Packaged generators and linked style presets
- **Goal:** Houdini-asset-style packages, and styles you edit once.
- **Files:**
  - **packages:**
    - `src/features/document/exposed.ts` (4.17): the exposed list, which 4.17 gives presets and generators, may sit on any group or generator as its package (`types.ts`/`schema.ts` addition with a default);
    - the inspector: an "Expose on package" item in each Param's context menu (next to 4.17's "Expose…");
    - `frame-node.tsx`: the closed frame shows the exposed sliders;
    - (added in consistency pass) the override mark (2 px `fg` bar + bold label) is one design-system component, reused by 9.2;
  - **styles:**
    - `src/features/document/shared-assets.ts` (5.13): a `Style` kind (a `StyleStack`) joins Palette, Gradient and Curve; `ShapeObject.style` may be `{ link: AssetId, overrides?: Partial<StyleStack> }` (`types.ts`/`schema.ts` addition);
    - `src/features/style/linked.ts` (new);
    - Style section header (`src/components/inspector/style-section.tsx`, 2.15): a linked style chip with Edit, Unlink and Save as style;
    - `src/states/linked-style/`.
- **Details:**
  - **Packages:**
    - a group or generator becomes a package through "Package…", which picks 3–6 Params to promote;
    - inside, the full graph is reached with Tab;
    - exposed Params are Params, so they can take controllers and keys;
    - built-in presets ship as packages.
  - **Linked styles (U §7):**
    - stored in unit-box space (Phase 6), so they fit any shape;
    - editing the asset updates every user;
    - per-object overrides are marked like Phase 9 overrides;
    - "Unlink" copies the values into the object (5.13's "Make local copy");
    - "used by" counts appear in the asset picker (5.13) and in `order.ts` `usedBy` (7.1), so deleting a used style asks first.
  - The Phase 6 style presets (neon, riso, ink, glass; 6.18) become linkable assets on apply, with Append by default (V §6): applying one copies it into the document's shared assets.
- **State page:** `states/linked-style`. It shows: linked, linked with overrides, a missing asset, used by 1 and 200, and a long name.
- **Tests:** unit: editing the asset re-evaluates only its users' `styled` stage (the `style` version channel); browser: a package's slider is keyable.
- **Done when:** both features work, and old projects are unaffected.
- **Commit:** `feat: packaged generators and linked style presets`

### Step 7.14 — Code modifiers and code generators; View code and Fork
- **Goal:** code takes shapes and returns shapes, at document level (15 §6).
- **Files:**
  - `src/features/modifiers/library/code.ts` (new) and `src/features/modifiers/generators/code.ts` (new, beside 4.11's Spiral generator). Both reuse `src/nodes/code-node.ts` analysis (acorn: `inputs`, `params`, `outputs`, `run`);
  - `src/features/evaluator/code-runner.ts` (new) compiles `runnable` once per source hash;
  - `node-code-panel.tsx` → `src/features/code-view/code-step-editor.tsx` (CodeMirror through `src/design-system/components/code-editor.tsx`, existing completions);
  - `src/features/modifiers/registry.ts` (4.1): each built-in modifier file exports a `viewSource` string, through Vite `?raw` of its own file, so it can be viewed (`ModifierDef.source` stays the attribution field).
- **Details:**
  - **Contract:** `run(input, params, ctx)`, where `ctx` = `{ t, frame, seed, i, n, copyId, width, height, geo }` (1.12's copy context plus size and `geo`) and `input` is a point set or shapes. A code generator also gets its declared references.
  - Declared `params` become real Params: sliders, keys, controllers and links.
  - **View code** opens the built-in's readable source, read-only.
  - **Fork** replaces the built-in with a code modifier holding that source and the current values. It is one undo step, and the forked chip shows `</>`.
  - Errors show at their line, on the chip, the node and the inspector.
  - **DECISION NEEDED (7c) — runaway user code.** Code runs in the evaluator worker, so `while(true)` would freeze every view.
    - **Recommendation:** a 2 s watchdog in the mailbox (`client.ts`, 1.14) terminates and restarts the evaluator worker, re-opens the document (`open`, 1.14), and marks that step "Stopped: took over 2 s" with it bypassed.
    - The alternative, a separate code worker, costs a structured-clone hop per step.
- **Tests:**
  - unit: a forked built-in gives geometry identical to the built-in for 20 seeds;
  - the watchdog test: an infinite loop recovers in ≤ 3 s, and the rest of the document still renders.
- **Done when:** both kinds work in pipelines and in the graph, and Fork is exact.
- **Commit:** `feat: code modifiers and generators with view code and fork`

### Step 7.15 — Live read-only code view (acorn + astring)
- **Goal:** the whole artwork as readable JavaScript that always matches (Y §3, AD §5).
- **Files:**
  - `src/features/code-view/build.ts` (new): document → ESTree with small builder helpers (`call`, `obj`, `arrow`, `lit`);
  - `src/features/code-view/print.ts` (new): astring with comments, returning `{ text, ranges: Map<Id, {from, to, summary}> }`;
  - `src/features/code-view/code-view-panel.tsx` (new): read-only CodeMirror through `src/design-system/components/code-editor.tsx` (which gains a read-only mode and a `foldService` hook), folding over the object ranges;
  - `src/components/code-panel.tsx`: the Code tab hosts either the sketch editor or this view;
  - `src/states/code-view/`.
- **Details:**
  - **One file.** Each object is one top-level block:

    ```js
    const hill = shape(path([...]), { style: … });
    const flower = shape(ellipse({ rx: 8, ry: 14 })).repeat({ kind: 'radial', count: 6 });
    const flowers = flower.scatterOnto(hill, { count: 60, scale: randomPerCopy(0.6, 1.2) });
    ```

  - Formula controllers splice in the acorn AST that 5.9's compiler validated, unchanged. Keys print as `keys([[0, 10], [30, 80]], 'easeInOut')`. Code modifiers print their own source as a named function.
  - **Folding:**
    - the selected object's block is unfolded and scrolled into view;
    - every other block is folded to its summary, for example `// Flower · Repeat, Scatter onto · 2 controllers`;
    - with nothing selected, everything is folded;
    - "Unfold all" and "Fold others" sit in the header;
    - no more than one block unfolds automatically.
  - Printing is debounced by 100 ms after a document change and done in the evaluator worker, which already holds the replica (`replica.ts`, 1.12). `evaluator.worker.ts` registers the printer (worker entries are composition roots, C-1).
  - **Convert to code:** the selected object becomes a code generator (7.14) whose `run` is its printed block (one undo step; the original is kept hidden as "… (before code)"). This is separate from 5.10's "Convert to code" for a single Formula.
  - The view is never editable (19 §5). magic-string stays deferred.
- **State page:** `states/code-view`. It shows: an empty document; nothing selected (all folded); one selected; 500 objects; a 10,000-point path (points print as `path(points(<n>))`, with a "show all" fold); a formula error; long names.
- **Tests:**
  - the **matching test**: for every fixture, evaluating the printed code with the code-generator runtime gives geometry equal to the evaluator's output. This is the "always matches" guarantee;
  - perf: printing the L document takes ≤ 50 ms in the worker; typing in the code editor still costs ≤ 16 ms per key (19 §3.3).
- **Done when:** the matching test passes for all fixtures, and folding follows the selection.
- **Commit:** `feat: live read-only code view with folding and convert to code`

### Step 7.16 — p5 sketches read drawn shapes (`inputs.path`)
- **Goal:** draw a guide on the canvas, use it in code (15 §6).
- **Files:**
  - `src/lib/params.ts` `analyzeSketch`: reads `export const inputs = { path: 'shapes' }`, with types `shapes | points | value`;
  - `src/features/sketch-host/protocol.ts`: `InitMessage.inputs?: InputSpec[]`; `StepMessage.inputs?: InputFrame[]`, where `InputFrame = Record<key, { paths: Float32Array; offsets: Uint32Array; closed: Uint8Array } | number>`, sent as transfers;
  - `host.ts`: asks the evaluator for each input's shapes per stepped frame, sending only when the version changed;
  - `sketch.worker.ts`: exposes `inputs.path` as `[{ points: [{x, y}], closed }]`, rebuilt only when it changed;
  - the inspector: ref fields for the sketch's declared inputs;
  - `src/lib/completions.ts`: `inputs.` completions.
- **Details:**
  - Points are in artboard space, flattened by the zoom-independent flattener (`flatten.ts`, 1.8) at 0.25 px tolerance.
  - The input is stored as `SketchObject.inputs: Record<string, ObjectRef | null>` (a `types.ts`/`schema.ts` addition with a default, like `Modifier.inputs`), and `order.ts` covers it, so cycles and "used by" work.
  - **DECISION NEEDED (7d) — sketch vectors as a reference source.** Should a Sketch's recorded vectors be referenceable in this phase (19 §1)?
    - **Recommendation:** yes, as an opt-in "Record shapes" switch on the sketch, capped at 20,000 elements per frame. It uses the existing `record` path (`src/features/sketch-host/render-svg.ts`).
- **Tests:**
  - unit: protocol round trip;
  - browser: a p5 sketch drawing `inputs.path` follows a pen path while you drag its point, ≤ 2 frames behind;
  - export equals preview.
- **Done when:** the example "Draw a guide, use it in p5" works and is in "See an example".
- **Commit:** `feat: p5 sketches read drawn shapes through inputs`

### Step 7.17 — Physics relax and packing generators (d3-force, d3-hierarchy)
- **Goal:** the 17 §1.3 "7+" wave.
- **Files (new):** `src/features/modifiers/library/relax.ts` (it moves input copies, so it is a modifier); `src/features/modifiers/generators/pack.ts` and `treemap.ts` (beside 4.11's Spiral). 4.14's Lloyd relax inside Voronoi is a different thing and stays.
- **Details:**
  - **Relax (d3-force):**
    - forces: collide (radius from each copy's bounds plus padding), many-body (strength), and x/y to the start position (spring);
    - inside a referenced boundary, an optional point-in-polygon clamp;
    - it runs a **fixed number of ticks** (Param `steps`, default 120) synchronously with `simulation.stop().tick(n)`;
    - it is deterministic through `randomSource(seededLcg(seed))`;
    - animated relax (tick = frame) uses the Phase 8-style checkpoint helper later; in this phase only "settle" is offered;
  - **Pack (d3-hierarchy `pack`):** circles packed into a referenced shape's bounds, then clipped to the shape, with sizes from a Param or a controller. This is the tight, fixed-set packing that D-4d left for Phase 7; 4.13's grow-until-touch packing stays;
  - **Treemap:** splits a rectangle or referenced bounds by weights (squarify, binary or slice-dice);
  - each one gets a "See an example" (4.22).
- **Tests:** unit: the same seed gives the same output across runs and with the order-shuffle flag (1.12); perf: Relax on 2,000 copies ≤ 50 ms per evaluation.
- **Done when:** all three pass preview-equals-export.
- **Commit:** `feat: relax, pack and treemap generators`

### Step 7.18 — Presets wave 3
- **Goal:** the presets that need references (R §6.2 step 3).
- **Files:** `src/features/presets/documents/flower-field.json` and `metaballs.json` (4.21's folder), their catalog entries (4.20), thumbnails, and examples in `src/features/presets/examples/` (4.22).
- **Details:**
  - **Flower field (#14):** pen hill + Scatter onto; sliders Count, Hill, Depth.
  - **Metaballs / lava lamp (#28):** field → contours (4.14) + Oscillate (5.5); sliders Balls, Goo, Glow. It uses the Phase 6 glow look (6.21) and should loop.
  - Both are packages (7.13) with 3–6 exposed Params, a palette and a seed. They meet the 12 preset rules in R §3.
  - Also: "See an example" for References, Code modifier, Relax, Pack, Treemap and `inputs.path`.
- **Tests:** the preset rules suite (`src/features/presets/rules.test.ts`, 4.21: first frame complete, loops repeat exactly, deterministic by seed).
- **Done when:** both presets appear in the picker under their looks.
- **Commit:** `feat: presets wave 3, flower field and metaballs`

### Step 7.19 — React Compiler re-check
- **Goal:** 19 §5 "re-checked in Phase 7".
- **Files:** a branch-only trial of `babel-plugin-react-compiler` through `@vitejs/plugin-react`; the report goes in the phase report.
- **Details:**
  - Measure the graph pan, inspector scrub and selection budgets with the compiler on and off.
  - Adopt it only if every budget improves or holds, and no test fails.
  - Adoption needs the user's approval, because it is a package not listed in 19.
- **Done when:** a measured recommendation is written down.
- **Commit:** `docs: react compiler re-check results` (only the report; code is committed only if approved)

### Step 7.20 — Phase suites: all views agree (added in consistency pass)
- **Goal:** turn 19's two "Done when" lines and the 19 §3.3 rows this phase touches into automated suites, as 6.27 does for Phase 6.
- **Files:** `e2e/phase7/all-views.spec.ts`, `e2e/phase7/cycles.spec.ts`, `perf/phase7/*`; additions to the preview-equals-export spec in `e2e/pixel/` (0.2).
- **Details:**
  - **All views:** edit the hill in the canvas, the graph, the inspector and through the code view's Convert to code; after each, the other views show the change (19 "an edit in any view updates all views").
  - **Code view:** the 7.15 matching test over every fixture (19 "the code view always matches the artwork").
  - **Cycles:** a cycle attempt in every view (ref field, pick on canvas, row drag, graph wire, Link) is refused with the named path.
  - **Budgets (19 §3.3):** 1,500 nodes open in ≤ 300 ms; panning 1,000 nodes ≥ 50 fps; selecting a layer updates all views in ≤ 100 ms; opening a panel ≤ 150 ms; typing in the code editor ≤ 16 ms per key; no task over 50 ms while editing flower-hill. Results go into `perf/baselines.json`.
  - Preview equals export (PNG, video, GIF, SVG, web page) on flower-hill, metaballs and a code-modifier fixture, failing if WebGL is skipped (`swiftshader-guard.ts`).
  - Runs under `npm run gate`.
- **Done when:** every row of the gate below that these suites cover is green.
- **Commit:** `test: phase 7 all-views, cycle and perf suites`

---

## Phase gate checklist

- [ ] All step tests pass, and `npm run check` and `npm run gate` are green.
- [ ] Preview equals export for PNG, video, GIF, SVG and the web page, on flower-hill, metaballs and a code-modifier fixture (SwiftShader).
- [ ] All `tests/fixtures/projects/` render identically. Old node layers open as generators, with identical pixels.
- [ ] **Budgets:**
  - [ ] graph with 1,500 nodes opens in ≤ 300 ms;
  - [ ] panning 1,000 nodes ≥ 50 fps;
  - [ ] selection across views ≤ 100 ms;
  - [ ] panel open ≤ 150 ms;
  - [ ] code-editor typing ≤ 16 ms per key;
  - [ ] no task over 50 ms while editing flower-hill.
- [ ] **Complexity:**
  - [ ] with nothing selected, 4 regions;
  - [ ] Nodes and Code stay closed until asked;
  - [ ] the graph opens in Selection scope with closed frames;
  - [ ] the code view unfolds at most one block;
  - [ ] node rows show ≤ 5 plus More.
- [ ] The "an edit in any view updates all views" browser test passes (7.20): edit the hill in the canvas, the graph, the inspector and the code-view-driven Convert, then check the others.
- [ ] The code-view matching test passes for every fixture (7.15, 7.20).
- [ ] Whole-app break-ui pass, plus: a 1,500-node graph; a reference chain 50 deep; an object used by 999 others; a cycle attempt in every view.
- [ ] Phase report appended; the user's hands-on sign-off; one final commit.

## Risks

| Risk | Mitigation |
|---|---|
| Graph ↔ document mapping gets out of sync | `map.ts` is pure and memoised by version channel; round-trip property tests; the graph never holds its own state apart from `doc.view.graph.pos` |
| dagre too slow on whole-document scope | Per-frame layouts, a structure-hash cache, a worker above 200 nodes; the fallback is laying out only the open frame |
| The code view drifts from the evaluator | The matching test on every fixture, run in CI; builders are shared with the code-generator runtime |
| User code freezes the evaluator | 7.14 watchdog with restart and replay |
| React Flow DOM ceiling | AC §3 steps 1–5; litegraph canvas only if a real document measures under 30 fps with more than 2,000 visible nodes |
| References multiply recompute cost | Demand set plus version channels (1.12): only the referenced `geometry` stage invalidates users; cook-time overlay makes cost visible |
| Phase 6 Boolean operands stored differently | 7.3 adds an upgrade rule in `migrate.ts`; covered by the fixture set |

## Phase report

*(Appended at the gate: what was built, deviations, measured budgets, known issues.)*

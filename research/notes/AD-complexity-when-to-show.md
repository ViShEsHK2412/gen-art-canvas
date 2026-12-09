# AD. Handling complexity: when to show what

How the best creative tools keep a lot of power from overwhelming people, and the one method we adopt for each of ten topics. This note reads [19](../19-master-plan.md) (the plan), [15](../15-how-everything-connects.md) §5 and §13 (views, node anatomy) and [DESIGN.md](../../DESIGN.md) (dark, monochrome, Inter, zero radius, Lucide, Base UI). It adds no new phases. Each pick names the phase in 19 that adopts it.

**The one idea behind every pick:** *the screen shows what you are working on and nothing else, and anything you changed is never hidden.* Everything else is one click, one key or one search away.

---

## Best pick per topic

| # | Topic | The pick | Main source | Phase |
|---|---|---|---|---|
| 1 | Progressive disclosure | **Two levels only:** up to 5 core rows per section, then one "More" fold. A changed or driven value is never folded away. Plus a "Changed only" filter and an inspector search field | NN/g (two levels), Unreal Details (advanced fold, modified filter), After Effects UU, Godot hints | 1 (metadata), 2, 4 |
| 2 | Context | **A fixed inspector that follows the selection** (Figma), plus a small **next-step bar** under the selection with at most 4 verbs (Photoshop Contextual Task Bar) | Figma, Photoshop | 2 (inspector), 4 (bar) |
| 3 | Panels and space | **One layout that grows:** toolbar, layers, canvas and inspector. The bottom panel (Timeline, Nodes, Code) stays closed until the first action that needs it. Ctrl+\ is focus mode. No workspaces yet | Figma UI3, Procreate, Blender workspaces (as a warning) | 0, 5, 7 |
| 4 | Node graph | **Scoped graph:** shows the selection and its direct links, with Whole document as a toggle. Each object is a closed frame you open. Automatic layout, unused sockets hidden, three zoom detail levels, no minimap | Houdini networks, Blender node groups and Ctrl+H, TouchDesigner COMPs, Unreal Blueprint zoom detail | 7 |
| 5 | Code view | **The selected object's block, unfolded,** with every other object folded to one line, in the one file | VS Code and CodeMirror folding, Strudel (idea) | 7 |
| 6 | Timeline | **Only animated values,** with only the selected objects' tracks open. The curve editor opens for the selected tracks on demand | After Effects U, Blender "Only Show Selected" | 5 |
| 7 | Discoverability | **Command search is the safety net** (Ctrl+K / F3), with tooltips that show the shortcut, "See an example" on every modifier and controller, and an empty canvas that says what to do. No tour | Linear, Blender F3, Figma | 1, 2, 4, 5 |
| 8 | Defaults | **Blank first, good defaults on everything:** anything you add looks good in its first frame. Presets sit behind "Start from an example" | Cavalry, Figma, Procreate | 0, 2, 4 |
| 9 | Cost | **Quiet until it matters:** a time badge on a layer row only when the object costs over 8 ms, a warning at 20,000 copies with Draft one click away, and errors where they happen | Houdini performance monitor, TouchDesigner cook times, DESIGN §7 | 1, 4, 7 |
| 10 | Naming | **One plain word per idea,** with verb-first commands, all taken from one glossary | Apple HIG, DESIGN §8 | All |

---

## 1. Progressive disclosure

**Options compared:**
- **Everything visible.** Old Illustrator panels and TouchDesigner parameter pages do this. Fast for experts, but a wall of rows for a beginner.
- **Basic and advanced per section.** Unreal hides advanced properties behind an expander in each category. Godot groups and subgroups exported values, and its range hints shape each control.
- **Conditional visibility.** Houdini's "Hide When" and "Disable When" hide rows that don't apply to the current mode.
- **Show only what changed.** After Effects UU ("Reveal Modified Properties") and Unreal's "Show Only Modified Properties".
- **Search.** Unreal, Blender and Houdini all put a filter field at the top of their property editors.

**Pick: two levels, with changed values never hidden.**
- Each section shows up to **5 core rows**, then one **More** fold.
- Rows that don't apply are hidden (Houdini's conditional visibility): Spacing disappears when Repeat is set to Radial.
- Any value in More that differs from its default, or has a controller, is **lifted above the fold**. Like UU, changes stay visible.
- A toggle in the inspector header, **Changed only**, collapses everything to what you touched.
- A search field appears once the inspector holds more than 3 sections.

**Why.** NN/g finds that designs with more than two disclosure levels usually test poorly, because people lose their place moving between levels. That rules out "More inside More". Lifting changed values solves the classic complaint about advanced folds: in Unreal, users forget that something they changed is folded away. The AE UU habit shows that "what did I change?" is the question experienced users ask most.

**Evidence:**
- NN/g, *Progressive Disclosure*.
- Unreal Details panel docs (advanced expander; the settings menu has Show Only Modified).
- Adobe AE manual (UU, Animation › Reveal Modified Properties).
- SideFX operator type docs (conditionals).
- Godot export hints (`@export_group`, `@export_range`).

**Rules:**
- A Param gets `tier: core | more` and an optional `visibleWhen` in its metadata. This sits beside the Godot-style hints in D5 (Phase 1).
- At most **5 core rows** per section. More is one level deep and is never nested.
- The More fold's open or closed state is remembered for each modifier kind, not each instance.
- The fold header shows a count: "More · 2 changed".
- A modifier's **Affect** section (Phase 4) is collapsed by default and opens itself once it is set.
- Exposed Params (Phase 4, 3 to 6 per preset) are the core rows of a preset or generator. Everything inside counts as More.
- Code-declared params are core by default. A sketch can mark a param `more: true`.

**Phases.** Metadata in 1, the inspector in 2, Changed only and search in 4 (the first phase where sections pile up).

## 2. Context: what shows depends on selection and tool

**Options compared:**
- **Fixed contextual inspector.** Figma's properties panel and Blender's Properties editor: one place, and its contents follow the selection.
- **Control bar across the top.** Illustrator: properties change with the tool, and the row is cramped.
- **Floating bar near the selection.** Photoshop's Contextual Task Bar suggests next steps (Select Subject, Done or Cancel after a transform). It is on by default, and you can move, pin or hide it.
- **Operator redo panel.** Blender's Adjust Last Operation shows only the settings of the action you just did, in the corner.

**Pick: Figma's fixed inspector for all properties, plus a small next-step bar.**
- The bar holds **verbs, not properties**. Figma's UI3 forum feedback argued against mixing actions and properties in one panel ("those are not properties, those are actions"). The bar keeps them apart.
- For a shape: **Repeat ▾ · Drive ▾ · Style ▾ · Boolean ▾**.
- For a Repeat: **Along path · Add controller · Variations**.
- Adjust last action (D7) stays where Blender puts it: bottom-left, only after an action.

**Why.** A beginner learns faster from "what can I do next?" than from a full menu. Photoshop added its bar for exactly that reason. Keeping every property in one fixed place keeps the bar small.

**Rules:**
- The bar sits 8 px under the selection's bounds, flips above it near the artboard edge, and holds at most 4 items.
- It hides while dragging and while a tool other than Select is active.
- One switch in the View menu hides it for good.
- **The inspector shows:**
  - Nothing selected: the artboard and document settings, plus one tertiary line: "Select something to edit it, or draw with a tool on the left."
  - A drawing tool active and nothing selected: the tool's options (Illustrator's idea, kept in the inspector).
  - Several things selected: only the values they share, with mixed values shown as "Mixed".

**Phases.** The inspector rules in 2; the next-step bar in 4, when Repeat gives it its first useful verb.

## 3. Panels and space

**Options compared:**
- **Blender workspaces.** Layout, Modeling, Animation, Scripting and others. Powerful, but beginners regularly get lost in workspace tabs, and the docs teach them early because the screen changes so much between them.
- **Figma UI3.** Panels can be minimised, and the canvas is the focus. Figma's own post on UI3 describes cutting chrome to give the canvas room.
- **Procreate.** Almost no permanent chrome. Everything sits in a few corners and gestures.
- **Cavalry and After Effects.** Everything docked and visible at once, which is dense.

**Pick: one layout that grows, and panels that open when needed.**
- The default is the DESIGN §5.4 shell with the **bottom panel closed**.
- The bottom panel opens itself, once, at the first moment it is useful:
  - **Timeline:** when the first key is added or the first time-based controller is applied.
  - **Nodes:** from "Open Nodes" or a double-clicked generator.
  - **Code:** on "View code", pasting a sketch, or a code error.
- After that, you decide: closing it is remembered.
- Ctrl+\ hides every panel (focus mode, Phase 0), and F is Present mode.

**Why not workspaces now:** it is a single-user tool, and the panels already follow what you are doing. Saved layouts stay "later", as DESIGN §5.4 says. If you start switching the same three panels often, add the Draw, Animate, Nodes and Code layouts then, as saved panel states.

**Rules:**
- The canvas keeps at least 60% of the window width at 1440 px.
- Only one bottom tab is visible at a time.
- No panel opens itself twice.

**Phases.** 0 (focus mode), 5 (the timeline opens on first key), 7 (Nodes and Code).

## 4. Node graph complexity

**Options compared:**
- **Houdini.** Networks inside nodes (subnets and HDAs). Promoted parameters appear on the outer node. Network boxes, and Layout (L).
- **Blender.** Node groups (Ctrl+G, Tab to enter), frames, Ctrl+H to hide unused sockets, and node-wrangler auto-arrange.
- **TouchDesigner.** COMPs as containers, and you "go inside" them. A network can only be read one level at a time.
- **Unreal Blueprints.** Pins and labels simplify as you zoom out. Comment boxes, and collapse-to-function.
- **Minimap.** Common, but already "not planned" in 19 §4.

**Pick: a scoped, generated graph.** 15 §13 already makes the graph a view of the document, so its layout must be generated, not hand-kept.
- **Scope:** Selection (default) or Whole document, as a segmented control in the graph header. Selection scope shows the selected objects plus anything one reference away, drawn faded.
- **Objects are closed frames.** Each object appears as one closed frame: title, thumbnail and chips for its pipeline steps. Double-click or Tab opens it to show its source, steps and controllers. That is level 2, and there is no level 3: a generator's own graph replaces the view, with a path bar ("Document › Flower › Scatter"). This is TouchDesigner's "go inside" model.
- **Automatic layout** whenever the structure changes: sources on the left, output on the right. Nodes you move by hand keep their position as an override, which "Tidy" (L, as in Houdini) clears. **dagre** is the mature MIT choice and the `dagre-react-flow` pattern is standard with xyflow. It must be added to the AA register before Phase 7, because 19 lists no layout library.
- **Unused sockets hidden** by default (Blender Ctrl+H as the default state). A node shows connected ports plus its core rows (§1), and its More fold matches the inspector.
- **Zoom detail levels** (Unreal): above 60%, the full node; 30–60%, the header, connected ports and the thumbnail; below 30%, object frames with names only.
- **No minimap.** Fit (Home) and Frame selected (F) do the job, as 19 §4 says.

**Rules:**
- A beginner's first graph (15 §8 step 7) must fit on one screen without scrolling.
- Wires are only drawn to visible nodes. Links to off-scope objects end in a labelled stub ("→ Hill").

**Phase.** 7.

## 5. Code view complexity

**Options compared:**
- The whole generated file, always. Honest, but long.
- Only the selected object. Clear, but loses context.
- Folding (VS Code, CodeMirror `foldService`).
- Highlighting live code (Strudel, Hydra). Deferred in 19 §4.

**Pick: one file, with the selection unfolded and everything else folded.** The code view is read-only and generated by acorn and astring (Phase 7). Each object is one top-level block. The block for the current selection is unfolded and scrolled into view, and the others fold to a single summary line, for example `// Circle grid · Repeat, Jitter · 2 controllers`.
- "Unfold all" and "Fold others" sit in the panel header.
- With nothing selected, everything is folded, so the file reads as a table of contents.

**Why:** the user is learning p5, so seeing that one object equals one block of real code is the lesson. Folding keeps the whole file truthful and the visible part small.

**Rule:** no more than one object block is unfolded automatically.

**Phase.** 7.

## 6. Timeline complexity

**Options compared:**
- **After Effects.** Every property sits in twirl-downs; U shows only animated properties.
- **Blender Dope Sheet and Graph Editor.** "Only Show Selected" is on by default, and the curve editor is a separate editor.
- **Cavalry.** The Scene Window lists only attributes that are animated.
- **Rive.** One timeline per animation; only keyed properties appear.

**Pick: the timeline lists only animated values.** Tracks appear for keyed Params and Params with a time-based controller (Oscillate shown as a summary bar).
- **Only selected** is on by default: the selected objects' tracks are expanded, and every other animated object is one summary row with its key ticks.
- The curve editor (Phase 5) opens on demand (a toggle in the header, or double-click a key) for the selected tracks only.

**Why:** an empty timeline with 200 possible tracks is the classic beginner wall. Cavalry and Rive show that "only what moves" is enough.

**Rules:**
- No track is shown for a value with a fixed number.
- The summary row is the default for anything not selected.
- At most one curve editor is open.

**Phase.** 5.

## 7. Discoverability

**Options compared:**
- Command palettes: Linear and Figma's Ctrl+K, Blender's F3 menu search.
- Tooltips: Blender's Python tooltips and Figma's shortcut tooltips.
- Example files: Houdini's help-card examples and TouchDesigner's OP Snippets.
- First-run tours: commonly skipped, and Procreate has none.
- Undo-based exploration: Blender's Adjust Last Operation and Figma's version history.

**Pick: command search as the safety net, examples at the point of need, and no tour.**
- **Ctrl+K / F3 (cmdk, Phase 1).** Every command, modifier, controller, preset and setting is searchable, and each result shows where it lives ("Modifier › Repeat") and its shortcut. This makes hiding safe: anything you can't see, you can still type.
- **Tooltips** (DESIGN §6.15) give the name, one plain sentence and the shortcut. Modifiers and controllers also get a 120×72 looping preview in their Add menu entry. This is TouchDesigner's OP Snippets idea, shrunk.
- **"See an example"** on every modifier and controller (Phases 4 and 5, already in 19) opens a tiny document in a new tab, never inside yours.
- **Empty canvas** (Phase 2): the artboard shows one centred tertiary line, "Draw a shape with the tools on the left, or start from an example", and the button. It disappears with the first object.
- **The "?" key** opens a shortcut sheet generated from the same command registry, so it is never out of date.
- **Exploring safely:** Adjust last action (D7), the Undo History panel (Phase 2), snapshot compare (Phase 0) and the Variations grid (Phase 4). Trying things costs nothing.

**Rule:** a feature isn't finished until it can be found by name in Ctrl+K.

## 8. Defaults

**Options compared:**
- **Preset-first.** The current app, Procreate brushes and Canva templates: a quick win, but you learn little.
- **Blank-first.** Figma, Illustrator and Cavalry: you learn more, but risk an ugly first result.
- 19 has already decided blank-first (decision 5, Phase 2).

**Pick: blank-first, with good defaults on everything you add.**
- A new shape gets a palette fill and a 2 px stroke, never black on black.
- **Repeat › Grid** defaults to a 5×5 grid that fits the shape's own size, with a gap of half the shape.
- **Oscillate** defaults to a 2 s loop with a gentle amount (10% of the value's soft range).
- **Jitter** defaults to a visible but small amount.

This is Cavalry's habit: a new Duplicator shows a tidy grid at once. Presets stay one click away under "Start from an example" (Phases 0 and 2), with thumbnails.

**Rules:**
- Every Add produces a visible, pleasant change in the first frame.
- Default amounts are set relative to the object's size (the soft ranges from D5), never as absolute numbers.
- Every default is tested in the break-ui pass on a 10 px shape and a 2,000 px shape.

## 9. Feedback on cost

**Options compared:**
- Houdini's performance monitor and per-node cook times.
- TouchDesigner's cook-time overlays, which are always available.
- Blender's Simplify setting and viewport display limits.
- DESIGN §7 "Playback speed", already ours: one line led by the layer's name.
- The HUD's slowest-layer readout (Phase 0) and the graph's timings overlay (Phase 7), both already planned.

**Pick: quiet until it matters, then specific.**
- A layer row shows a **time badge** ("14 ms") only while that object takes over **8 ms** (half a 60 fps frame).
- At **20,000 copies** (four times the Phase 4 target of 5,000), the Repeat section shows a Message: "20,000 copies. Playback may slow. **Use Draft while editing**." Draft (density 0.5, Phase 1) is then one click away.
- While you drag a slider on an object over 16 ms, that object alone previews at Draft quality, and returns to full quality on release. This is the crisp-replay idea from Phase 1.
- Errors appear where they happen: on the node, the layer row and the inspector section, with the fix named (DESIGN §1.7, §6.14). Nothing else changes state.

**Rules:**
- No cost badges below 8 ms.
- Never block an action: warn and offer, don't stop.
- The warning names the object and the number.

**Phases.** 1 (Draft), 4 (copy warning, time badges), 7 (graph timings).

## 10. Naming and labels

**Options compared:**
- Expert jargon: Houdini (SOP, VOP, HDA) and TouchDesigner (CHOP, TOP).
- Plain language: Figma ("Auto layout"), Procreate, and Apple HIG, which says to use familiar terms and keep them consistent.
- DESIGN §8 already sets the voice: plain, verb-first, sentence case.

**Pick: one plain word per idea, from a single glossary used by the UI, the command search and the docs.**

**One clash to settle now:**
- 19 says **controller**, while 15 and DESIGN §6.7 say **driver** (DriverMark).
- Pick **controller** as the noun, the Cavalry-like word that 19 now uses, and **"Drive with…"** as the verb in menus.
- Rename DriverMark to ControllerMark in DESIGN when Phase 5 starts.

**Glossary rules:**
- Object, not layer or node, in the inspector.
- Modifier, not effect or deformer (effects are pixel filters).
- Copy, not instance or clone.
- Example, not preset, in the start screen. "Preset" stays inside menus.
- Changed, not "modified" or "non-default".
- Verbs: Add, Drive with, Link to, Apply once, Bake to shapes, See an example.
- No acronyms in the interface, except PNG, SVG and GIF.

---

## Default screen by phase

What a beginner sees on first open at the end of each phase. "Closed" means it is one key or click away, not missing.

| Phase | Toolbar | Left | Canvas | Right | Bottom | Appears on demand |
|---|---|---|---|---|---|---|
| **0 Quick wins** | Project, + Sketch, transport, Export | Layers | Artboard, zoom badge, View menu | Inspector (artboard sizes moved here) | Closed (Timeline and Code tabs as today) | Present (F), focus mode (Ctrl+\), snapshot compare, HUD (Alt+H), preset picker with palette and dice |
| **1 Foundations** | + Ctrl+K search | Layers | Same, sharper at any zoom | Inspector | Closed | Command search, Draft quality |
| **2 Select and shapes** | Tools: Select, Rect, Ellipse, Polygon, Hand, Zoom | Layers | Empty artboard with one hint line and "Start from an example" | Inspector: nothing selected shows artboard settings; a selected shape shows Transform, Shape and Style, each ≤5 rows + More | Closed | Undo history, Adjust last action (F9), rulers and guides from the View menu |
| **3 Pen and points** | + Pen | Layers | Same | Inspector; point options when editing points | Closed | Proportional falloff ring (only while editing points), SVG import report |
| **4 Modifiers** | Same | Layers with modifier chips | + **next-step bar** under the selection (Repeat · Drive · Style · Boolean) | Inspector: one section per modifier, Affect collapsed, Changed only, search | Closed | "See an example", Variations grid, copy-count warning, time badges over 8 ms |
| **5 Controllers** | Same | Layers | Same | Inspector rows with controller marks; a driven value shows greyed live | **Timeline opens itself at the first key**, showing animated values only and the selected object expanded | Curve editor for selected tracks, "Drive with…" right-click menu |
| **6 Pencil and style** | + Pencil | Layers | Same | Style section: core rows (fill, stroke, width) + More (offset, soften, masks); effects as their own section | As 5 | Boolean results marked "approximated", pressure curve in More |
| **7 Nodes and code** | Same | Layers with "used by" marks | Same | Inspector | Tabs Timeline · **Nodes** · **Code**, all closed until asked; Nodes opens in Selection scope with objects as closed frames; Code opens with the selected object's block unfolded | Whole-document scope, open a frame (Tab), Tidy (L), timings overlay |
| **8 Text and particles** | + Text | Layers | Same | Text section: font, size, spacing, alignment + More (axes, path modes); Particles: Born, Each frame, Draw chip stacks, each ≤5 core rows | As 7 | Font loading only on first Text use |
| **9 Copies and finishing** | Same | Layers | Same; select one copy by double-click | Inspector: overridden values carry a mark plus Revert and Apply to source | As 7 | Quick Favourites (Q), image tracing and PDF from Import |

**Check for every phase's break-ui pass:**
- With nothing selected, the screen shows at most 4 regions: toolbar, layers, canvas, inspector.
- No inspector section shows more than 5 rows plus More, unless rows were changed.

---

## Sources

- NN/g, Progressive Disclosure: https://www.nngroup.com/articles/progressive-disclosure/
- Figma, Our approach to designing UI3: https://www.figma.com/blog/our-approach-to-designing-ui3/
- Figma, Making the move to UI3: https://www.figma.com/blog/making-the-move-to-ui3-a-guide-to-figmas-next-chapter/
- Figma forum, UI3 properties panel feedback: https://forum.figma.com/archive-21/ui3-properties-panel-gripes-8217
- Adobe, Photoshop Contextual Task Bar: https://helpx.adobe.com/lv/photoshop/desktop/get-started/learn-the-basics/boost-workflows-with-the-contextual-task-bar.html
- Adobe AE manual, Reveal Modified Properties (UU): https://www.manualsdir.com/manuals/753844/adobe-after-effects.html?page=162
- Unreal, Level Editor Details panel: https://dev.epicgames.com/documentation/en-us/unreal-engine/level-editor-details-panel-in-unreal-engine
- Unreal, Show Only Modified Properties: https://issues.unrealengine.com/issue/UE-170380
- SideFX, Hide When and Disable When conditions: https://www.sidefx.com/docs/houdini/ref/windows/optype.html#conditions
- Blender Manual, Undo and Redo (Adjust Last Operation): https://docs.blender.org/manual/en/latest/interface/undo_redo.html
- Cavalry, Connections (dimmed incompatible attributes; the Scene Window shows animated attributes only): https://cavalry.studio/docs/getting-started/key-concepts/connections/
- Godot export hints, Blender node groups and Ctrl+H, TouchDesigner COMPs and OP Snippets, Unreal Blueprint zoom detail, Linear's Ctrl+K and Apple HIG: from product docs and common practice, as in notes C, V, W and Z.

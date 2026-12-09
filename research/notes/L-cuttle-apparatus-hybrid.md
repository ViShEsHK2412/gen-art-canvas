# L. Direct manipulation + code on the same objects (Cuttle, Apparatus, LPE, Figma, live coding)

Research note for the canvas + node graph + JS code + timeline architecture. Every fact cites the page it came from. Anything marked **INFERENCE** is my reading and is not stated on a page. Fetched 2026-12-09.

## Summary table

| Product | User draws | Code produces | Link from drawing to code | Code contract | Params → UI | Relationship view | Seeds/time |
|---|---|---|---|---|---|---|---|
| **Cuttle** | Shapes and paths, and components built from them | Modifiers (JS functions `input → Graphic`) and code components (`() → Graphic`) | Select shape → Modify menu → modifier is attached; live and non-destructive | Receives a `Graphic` tree, returns a `Graphic` or an array of them; can call other components and modifiers as functions | Component/project parameters, expressions in any field, checkbox and select controls, scripted hide/show | Modifier chain in inspector and Outline; pencil icon opens code | `random()` documented with no seed; no animation |
| **Apparatus** | Shapes in a vector editor; each attribute holds a value or an expression | Expressions (JS) on attributes; `spread()` turns a value into many | Expressions reference attributes across shapes; dragging solves back into variables | Dataflow, with each attribute's expression returning a value | Every attribute is a field; "variables" are custom attributes | Inspector of attributes; masters on the left | Spreads, not loops; no seed documented |
| **Inkscape LPE** | A path | Effect output drawn from the kept original | Select path → Path Effects → choose effect; stackable | Built-in effects only | Dialog options plus on-canvas handles (Node tool) | Effect stack in dialog | n/a |
| **Figma** | Main component | Instances | Instances copy main; overrides stored per property and matched by layer name | n/a | Component properties | Assets panel; "Go to main component" | n/a |
| **Weave (Figma)** | n/a (AI node graph) | Node outputs | Figma frame as a live node input ("coming soon") | n/a | Node params | Node graph | n/a |
| **Tweak Mode / p5 / Hydra / Strudel** | n/a | Running sketch | Numbers in code become draggable; auto-refresh; eval line or block; active code highlighted | Imperative or chain | Literal scrubbing, `slider()` inline | Source highlights | Hydra `time`/`bpm`; Strudel cycles |

---

## 1. Cuttle

**Drawn vs. produced.** Cuttle frames itself as a bridge: "authoring environments which prioritize spatial thinking while also enabling the generativity and flexibility that we associate today with code", letting you "move fluidly between these two ways of designing shapes" (https://cuttle.xyz/blog/cuttle-a-new-cad-tool-for-rapid-prototyping). This goes back to Recursive Drawing's idea that "By gesturing on the canvas, you are building and manipulating a *program* which is interpreted to create graphics" (same URL). The user draws shapes or drags in built-in shapes such as Polygon (https://cuttle.xyz/learn/hexagon-tiling.md). Code takes two forms:
- **Modifiers** start as `console.log(input); return input;`, and "Modifiers must `return` some geometry" (https://cuttle.xyz/learn/getting-started-with-scripting.md).
- **Code Components** "always `return` geometry", can take parameters, and "do not take `input`" (https://cuttle.xyz/learn/code-components.md).

**Can code output be edited on canvas?** The Tile Repeat tutorial adjusts the repeat by dragging on-canvas handles that snap to the hexagon's corners (https://cuttle.xyz/learn/hexagon-tiling.md). So a modifier's *parameters* have canvas handles. No page I read says individual repeated copies can be selected or edited. Per-copy variation comes from expressions instead (see below). **INFERENCE:** output geometry is derived and read-only, and you edit the source shape or the parameters.

**How a drawn shape becomes input.**
1. **Select + apply.** "Select a shape, then open the Modify menu and choose 'New Modifier'" (https://cuttle.xyz/learn/getting-started-with-scripting.md). Tile Repeat works the same way: "apply the Tile Repeat Modifier from the Modify menu" (https://cuttle.xyz/learn/hexagon-tiling.md).
2. **Multi-select + apply.** For Mask, "Select everything, then go to Modify > Mask", and the top-most shape is the mask (https://cuttle.xyz/learn/mask.md). For Attach, "the bottom shape will be the anchor" and shapes attach "in the order they appear in the outline" (https://cuttle.xyz/learn/attach.md). Stacking order in the Outline therefore assigns roles among the inputs.
3. **Reference by name.** Auto Layout takes a `pieces` parameter written as an expression that names components, e.g. `[ Name, Backer, Outline, ]` (https://cuttle.xyz/learn/auto-layout.md). Code calls components and modifiers as functions by their name with non-identifier characters removed ("Archimedean Spiral" → `ArchimedeanSpiral(...)`) (https://cuttle.xyz/learn/calling-other-components-and-modifiers.md). Toby says: "I am using just names in Cuttle for better or worse, not trying to innovate the language too much" (https://feelingof.com/episodes/051).

**Liveness.** "Since modifiers are live, changes you make to the original shape are propagated to all of the copies" (https://cuttle.xyz/learn/customized-repetitions). In the Sun Seeds project, the starting bezier acted as a literal, and changing it updated the whole design because the operations formed a program (https://cuttle.xyz/blog/cuttle-in-practice-designing-and-iterating-sun-seeds.md).

**Code contract (geometry, not imperative drawing).**
- `input` is "a special variable accessible only in modifiers". It holds the geometry that "comes from the original shape, or the previous modifier in the modifier chain" (https://cuttle.xyz/learn/getting-started-with-scripting.md).
- The data types are `Anchor` (`position`, `handleIn`, `handleOut`), `Path` (`anchors`, `closed`), `CompoundPath` (`paths`) and `Group` (`items`). Only Path and CompoundPath carry `.fill`/`.stroke`. "parent shapes in Cuttle do *not* have transformations": transforming a parent bakes the change into the leaf anchors. "All modifiers and code components need to return a `Graphic`", and you may also return an array, which becomes a Group (https://cuttle.xyz/learn/scripting-fundamentals.md).
- Modifiers are callable as `Modifier(params, graphic)`, and "the modifier will never mutate its input" (https://cuttle.xyz/learn/calling-other-components-and-modifiers.md).
- Built-in modifiers are written with the same scripting system. You can view their code with the pencil icon and fork one with "Create variation" (https://cuttle.xyz/learn/getting-started-with-scripting.md).
- Code components with no style render with a default hairline stroke. If any returned shape is styled, the default is dropped (https://cuttle.xyz/learn/code-components.md).

**Parameters → UI.**
- There are project parameters "accessible everywhere" and component parameters, which "can then be modified for each instance of the component". "Parameters can reference other parameters and use math expressions." Expressions can span several lines with a `return` and "don't need to evaluate to a number" (https://cuttle.xyz/learn/getting-started-with-parameters).
- Checkbox and Select controls exist. A `_hiding` script parameter calls `console.hideParameter("holeSize")` (https://cuttle.xyz/learn/showing-and-hiding-parameters).
- In modifier code, a parameter such as `amount` is referenced by bare name (https://cuttle.xyz/learn/getting-started-with-scripting.md).

**Per-copy variation (Repeat).** If you check "Customize Each Repetition", "any shape or modifier that comes before the repeat modifier will have access to a variable called `rep`". `rep` can be renamed (e.g. `hour`), and "The inspector always shows expression results from the first repetition" (https://cuttle.xyz/learn/customized-repetitions). Built-in repeats are Linear, Mirror, Rotational, Tile and Transform (https://cuttle.xyz/learn/reference/builtin-modifiers).

**Relationships visible as.** A modifier chain listed in the inspector, with a pencil icon per modifier (https://cuttle.xyz/learn/getting-started-with-scripting.md). Modifiers can also be selected in Outline View (https://cuttle.xyz/learn/hexagon-tiling.md). There are no wires.

**Discovery and first steps.** The Getting Started tutorial covers basic shapes, snapping, rotational repeat, boolean union and reordering in the Outline. That summary comes from a search result snippet, because the page itself would not render for me (https://cuttle.xyz/learn/getting-started). Procedural power is reached through the **Modify menu** on the current selection (pages above) and through templates (https://cuttle.xyz/learn).

**Determinism.** `random(min,max)` is uniform and inclusive (https://cuttle.xyz/learn/reference/random). The page documents no seed. **INFERENCE:** randomness is not reproducible, or the seeding is hidden. Cuttle has no animation, because it is a 2D CAD tool for cutting (https://cuttle.xyz/blog/cuttle-a-new-cad-tool-for-rapid-prototyping).

**Author lessons (Toby Schachman, https://feelingof.com/episodes/051):**
- Cuttle borrows "tried-and-true" programming patterns. Parameterized functions replace Apparatus's inheritance because they have "the same structure as how you would code up your geometry if you were doing it purely with code".
- He dropped inheritance because "It was never really clear to me, in using it, what you were doing".
- On recursion: "it's really tricky to understand sort of what level you're changing a definition".
- He dropped spreads and says "I kind of miss them".
- Apparatus had no way to reference existing geometry. Cuttle adds that through modifiers.
- He favours familiarity over novelty: "practical, which means being familiar".
- The rapid-prototyping post says Cuttle will "walk back some of the more experimental ideas from Apparatus" (https://cuttle.xyz/blog/cuttle-a-new-cad-tool-for-rapid-prototyping).
- In Sun Seeds, a few lines of JS ("doubles each path") wrapped the output whenever it was cut from one material. Code handled a fabrication concern on top of a hand-built design (https://cuttle.xyz/blog/cuttle-in-practice-designing-and-iterating-sun-seeds.md).

## 2. Apparatus

**Model.** It "combines the direct manipulation capabilities of a vector graphics editor with the dataflow capabilities of a spreadsheet… Dataflow defines the state space of a diagram, algebra driving geometry. Dragging shapes moves through this state space, geometry driving algebra" (https://thestrangeloop.com/2015/apparatus-a-hybrid-graphics-editor-slash-programming-environment-for-creating-interactive-diagrams.html).

**Drawing ↔ attributes.**
- Selecting a shape shows its attributes in an inspector. Each attribute can hold an expression, and "These references can go across shapes".
- The talk describes "no hidden state", and the editor is live with no separate edit and run modes.
- Custom attributes are "variables". Renaming one updates every reference because the editor is structured, not textual.

(All from https://dynamicland.org/2015/Apparatus_at_Future_Programming_Workshop/.) Expressions are JavaScript, and multi-line expressions need `return` (http://aprt.us/).

**Editing computed output on canvas.** Dragging changes x/y by default. A control can remap a drag onto other variables, and the solver uses "numerical minimization" of the distance between the mouse and the shape. The talk's own caveat: the solver can jump between solutions, as in the bike example (https://dynamicland.org/2015/Apparatus_at_Future_Programming_Workshop/). The source has a `ParticularElement` that pairs an element with a `spreadEnv` (https://raw.githubusercontent.com/cdglabs/apparatus/master/src/Model/ParticularElement.coffee). **INFERENCE:** clicking one copy produced by a spread picks out that specific copy, so dragging it can solve against that copy's index. This is a way to make *code-generated* copies selectable.

**Spreads.** "Instead of loops, Apparatus uses spreads which allow any value to exist in a 'superposition'. This allows shapes to be looped over implicitly" (Strange Loop URL above). `spread(0,5)` gives 0–4, and an optional step argument changes the increment (http://aprt.us/). Two independent spreads produce a cross product. Referencing the same spread gives a component-wise result (https://dynamicland.org/2015/Apparatus_at_Future_Programming_Workshop/).

**Reuse.** "Call by copying": you drag a master out to make instances. Changes to the master propagate unless an instance overrode that attribute, which the talk compares to prototypal inheritance (https://dynamicland.org/2015/Apparatus_at_Future_Programming_Workshop/). "Reused diagrams do not need to be explicitly parameterized" (Strange Loop URL). The model's README confirms that variants inherit through the prototype chain (https://raw.githubusercontent.com/cdglabs/apparatus/master/src/Model/readme.md). The Edit menu has "Create Symbol" (https://raw.githubusercontent.com/cdglabs/apparatus/master/doc/menubar.txt).

**Starting out.** The six tutorials are Face, Clock, Color Picker, Bar Chart, Plot and Polygon. Export is SVG or animated GIF (http://aprt.us/, menubar.txt above).

**Lessons.** The talk argues that coding diagrams forces constant switching between symbolic and spatial thinking. It also says propagating reuse needs a structured editor, because propagating changes across pasted text code would be messy (https://dynamicland.org/2015/Apparatus_at_Future_Programming_Workshop/). Inventing the UI conventions for that propagation model "is its own year or two or five of work" (https://feelingof.com/episodes/051).

## 3. Recursive Drawing / Inkscape Live Path Effects

**Recursive Drawing.** It is a directly manipulable version of the textual language Context Free and was Toby's ITP thesis (search snippet for https://itp.nyu.edu/shows/thesis2012/?p=761; the page body did not render). Created shapes "can be reused within other shapes" like functions (https://cuttle.xyz/blog/cuttle-a-new-cad-tool-for-rapid-prototyping). Toby says the sidebar of definitions "just seemed the most natural thing" and "doesn't really scale" (https://feelingof.com/episodes/051).

**Inkscape LPE.**
- Effects work "without destroying the original paths", so "all the stacked effects will automatically adjust to the changes".
- You apply an effect via Path ‣ Path Effects on a selected object.
- "Path effects can also be stacked."
- Most effects "can also be manipulated by dragging the effect's handles with the Node tool on canvas".

(All from https://inkscape-manuals.readthedocs.io/en/latest/live-path-effects.html.) This is the same pattern as Cuttle: the original is kept, the output is derived, the stack is ordered, and parameters get canvas handles.

## 4. Figma

**Overrides.** Overrides are per-property changes on an instance: text properties, fill and stroke, effects, layout guides, export settings, layer names and nested instance swaps. "It's not possible to make changes to the underlying structure of an instance", so z-order, position and constraints cannot be overridden. When you swap variants, overrides are preserved by **matching layer names**, and only if the original values matched. Text layers also need a similar hierarchy. You can reset one property or all of them, and push overrides back to the main component (https://help.figma.com/hc/en-us/articles/360039150733-Apply-overrides-to-instances). **INFERENCE:** overrides are stored as a sparse map from (layer path, property) to value on the instance, layered over the main component.

**Figma Weave** (formerly Weavy, acquired Oct 2025) is a node-based AI image and video graph (https://www.figma.com/blog/welcome-weavy-to-figma/). A planned "Figma node" brings frames into Weave so that "any edits you make to the frame in Figma will reflect in real time across your Weave workflow" (https://www.figma.com/blog/connecting-figma-and-weave/). This is a canvas object used as a live graph input.

## 5. Creative-coding bridges

- **Processing Tweak Mode.** "All hard-coded numbers become interactive and can be modified by clicking and dragging", and "the PDE will update the running sketch with the new value" (https://github.com/galsasson/TweakMode). The repo does not say whether edits are written back to the source.
- **p5 web editor.** It has an Auto-refresh checkbox. A tutorial recommends disabling it while debugging (https://abstractmachine.net/tutorials/stratifications/Auto-refresh, via search).
- **Bret Victor, Learnable Programming.**
  - "Show the data."
  - "All state must be *eliminated* or *shown*."
  - "Get something on the screen as soon as possible."
  - Create by abstracting: "start constant, then vary" and "start with one, then make many".
  - Timeline scrubbing makes time visible.
  - Draggable numbers are supported only when the user already knows what the number means.

  (All from http://worrydream.com/LearnableProgramming/.)
- **Bret Victor, Drawing Dynamic Visualizations.**
  - Drawing steps are recorded as a procedure, and the editor "does not 'guess'".
  - The artist "generalizes the example by explicitly parameterizing the steps".
  - Snapping is explicit and uses tab to cycle.
  - Self-reported limits: "not currently possible to iterate over geometry", and no way yet to package a procedure that modifies existing objects.

  (All from https://worrydream.com/DrawingDynamicVisualizationsTalkAddendum.) The second limit is exactly the gap that Cuttle's modifiers fill.
- **Hydra.**
  - Chains are "inspired by analog modular synthesis" (https://hydra.ojack.xyz/docs/).
  - Ctrl-Enter evaluates a line, Alt-Enter a block and Ctrl-Shift-Enter everything. Running all code updates a shareable URL, and back/forward steps through versions (https://hydra.ojack.xyz/docs/docs/learning/web-editor/).
  - Arrays act as sequences driven by `bpm` (default 30), `.fast()` and `.offset()` (https://hydra.ojack.xyz/docs/docs/learning/sequencing/arrays/).
- **Strudel.**
  - Code is parsed with acorn and transpiled. "Each update transpiles and evaluates it to create a `Pattern`", and a scheduler queries it at intervals.
  - Each mini-notation element gets a source location via `withLoc`, "which can be later used for highlighting" (https://strudel.cc/technical-manual/repl/).
  - Active notes are highlighted, and `_`-prefixed visuals render inline in the code (https://strudel.cc/learn/visual-feedback/).
  - `slider(value,min,max,step)` shows an inline HTML slider (https://codeberg.org/munshkr/flok/issues/361; no official doc found).

---

## Patterns we could adopt

1. **Modifier stack on any shape (non-destructive).** The original is kept, effects are an ordered list in the inspector, and editing the original updates everything. *Cuttle* (customized-repetitions, getting-started-with-scripting), *Inkscape LPE*. This maps cleanly to a linear chain in our node graph: the inspector stack *is* the graph view of one shape.
2. **Select → Modify menu → modifier auto-wired to the selection.** Multi-select order (Outline z-order) assigns input roles, e.g. top = mask and bottom = anchor. *Cuttle* (mask.md, attach.md), *Inkscape*. For us, "Repeat" applied to selected layers should create the node and wire the live references in one step.
3. **Code receives geometry and returns geometry (pure function).** The signature is `(params, input: Graphic) → Graphic | Graphic[]`, and input is never mutated. *Cuttle* (calling-other-components-and-modifiers, scripting-fundamentals). Our p5-style imperative code can stay a separate node kind ("code component": no input, draws). Geometry-in/geometry-out modifiers then become the bridge to hand-drawn layers.
4. **Built-ins written in the user's own API, with "view code" and "create variation".** *Cuttle* (pencil icon, "Create variation"). This fits our "fork to code" feature.
5. **Per-copy variable injected upstream of a repeat.** Upstream shapes and params see `rep`, which is renameable, and the inspector previews copy 0. *Cuttle* (customized-repetitions). *Apparatus* spreads are the implicit version. Toby says he misses spreads (feelingof 051).
6. **Every field accepts an expression, and expressions can reference names.** Params, other params and components are all referenced by plain names, with multi-line `return`. *Cuttle* (getting-started-with-parameters, auto-layout), *Apparatus* (attributes). We would need renames to update references, which Apparatus got from structured references (Future Programming Workshop).
7. **Code-declared params become controls, with scripted visibility.** Checkbox and select controls, `console.hideParameter`. *Cuttle*. Inline sliders in code: *Strudel* `slider()`, *Tweak Mode* scrubbable literals.
8. **On-canvas handles for modifier parameters**, plus drag-to-solve for computed values. *Cuttle* Tile Repeat handles, *Inkscape* LPE handles. *Apparatus* goes further with numeric minimization, but warns about solution jumps.
9. **Make generated copies addressable.** Identify a generated item as (source element, iteration index) so it can be selected, highlighted or overridden. *Apparatus* `ParticularElement` (INFERENCE on its UI use). Combine this with *Figma* sparse per-property overrides keyed by stable names, preserved only when the base value is unchanged. Then "override copy #7's colour" survives regeneration.
10. **Source ↔ output highlighting and versioned evaluation.** Attach source locations to produced items and highlight them while they are active. Keep the history of evaluated code (URL or back/forward). *Strudel* `withLoc`, *Hydra* URL history. Bret Victor's "show the data" and "start constant, then vary / one, then many" give the onboarding order.

**Cautions from authors.** Prefer familiar function and parameter structure over novel inheritance and recursion (Toby, feelingof 051). Don't let the editor "guess" intent; make generalization explicit (Victor addendum). Cuttle documents no seed for `random()` (reference/random), so we should make seeds explicit to keep timeline scrubbing and export deterministic.

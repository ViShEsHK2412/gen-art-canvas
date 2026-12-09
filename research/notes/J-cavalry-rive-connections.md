# J. Cavalry and Rive: how drawn objects, generators, code and animation join into one artwork

Researched 2026-12-09 from official docs. Cavalry docs moved from docs.cavalry.scenegroup.co to cavalry.studio/docs (301 redirects); the old GitBook mirror is scenegroup.gitbook.io/cavalry. Rive docs live at rive.app/docs (an index is at https://rive.app/docs/llms.txt). "INFERENCE" marks anything the docs do not say outright. "DOCS SILENT" marks questions the docs leave unanswered.

## Summary table

| Question | Cavalry | Rive |
|---|---|---|
| Object model | Everything is a Layer in 4 categories: Shapes, Behaviours, Utilities, Effects. Only Shapes (plus Falloffs and Nulls) "draw" | Hierarchy of stage items (shapes, groups, bones, constraints, components); timelines and state machines are separate; data lives in View Models; Luau scripts |
| Connection primitive | Attribute-to-attribute connection; a Layer's `id` is its output. Many outputs, one input per attribute | A transform constraint targets another object; a data bind links a View Model property to an element property; a listener targets an element |
| Where connections are shown | Yellow (input) and purple (output) icons on Attribute Editor rows, a popover listing them, and the Dependency Graph window (editable since 2.4, replacing the read-only Flow Graph) | Bound field turns green (yellow means an error); state-machine graph; listeners icon |
| Generated copies | The Duplicator is one Shape layer. Its copies are not layers; you vary them per copy through the index Context | No duplicator concept in the editor; scripts and lists fill this role |
| Code | JS Utility, JS Shape, JS Deformer, JS Emitter and JS Modifier are ordinary layers. Each declares typed attributes (n0, n1, ...) with a + button, can be connected like any other layer, and returns a value or points | Luau scripts by protocol: Node (draws via a renderer), Path Effect (path in, path out), Converter, Layout, and others. `Input<T>` shows up in the sidebar and can be data bound |
| Animation | A keyframe curve counts as an attribute's single input. A behaviour such as Oscillator is another input to the same slot | Design mode holds the base values; animate mode keys them on timelines; a state machine sequences the timelines |
| First-run conveniences | Shelf buttons that use the selection: Duplicator, Extrude, Auto-Animate, Text along a Path and others. Right-click an attribute for Add Behaviour, Add Utility, Add Math/Script | Tab switches modes. Right-click a field and choose Data Bind. There is "Apply all to design mode" |
| Deliberately absent | The Flow Graph was "not a Node Editor" until it was replaced in 2.4. Input-shape transforms are ignored "by design" | Design changes made while a timeline is selected become keys. Inputs are deprecated in favour of data binding |

---

## 1. Object model

### Cavalry
- "Cavalry's building blocks are split into 4 categories": **Shapes** ("polygonal objects that can be drawn in the viewport", with a transform, and affected by Behaviours), **Behaviours** ("used to animate values or deform Shapes"), **Utilities** ("building blocks ... to create custom recipes") and **Effects** ("Shaders and image based Filters"). https://cavalry.studio/docs/getting-started/key-concepts/layers/
- A Shape "contains a Mesh which can be styled using a Fill and Stroke". Meshes nest; a Text Shape, for example, nests line > word > character. The Sub-Mesh Deformer edits child meshes at a chosen depth, and the Mesh Explorer window shows the hierarchy. https://cavalry.studio/docs/nodes/shapes/
- Behaviours "can be thought of as effects. They can be used to animate or deform other Layers." Examples include Noise, Oscillator, Wave, Bend Deformer and Align. https://cavalry.studio/docs/nodes/behaviours/
- The Utilities list includes Shape Array, Index Context, Index to Color, Math/Math2/Math3, Value Arrays, Falloff, Logic, Spreadsheet, Accumulator, Particle Emitter, and the JavaScript Utility, Emitter and Modifier. https://cavalry.studio/docs/nodes/utilities/
- The **Duplicator** is a Shape whose `Input Shapes` attribute receives shapes ("Connect Shapes to be duplicated") and whose `Distribution` sets the layout. https://cavalry.studio/docs/nodes/shapes/duplicator/ Distributions are attribute-level types: Grid, Random, Shape Points, Mask, Particle, Sort, Shuffle, Sub-Mesh and more. https://cavalry.studio/docs/nodes/general/distribution-types/ Some shapes expose a "Generator" dropdown that picks a Distribution Type, for example Quad Tree Shape (search snippet of scenegroup.gitbook.io/cavalry/nodes/shapes/quad-tree-shape; page not opened).
- **Which layers draw:** the Scene Tree shows an eye icon for "drawable Layers (Shapes, Falloffs, Nulls)" and a checkmark for non-drawable ones, where the checkmark enables or disables a Behaviour, Utility or Effect. "Hidden Shapes aren't rendered, but they are still calculated when connected to other Layers, such as an Input Shape for a Duplicator." https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/scene-tree/
- Deformers are not their own category. A Shape has a `Deformers` attribute ("A list of connected Deformers") and a `Filters` list. Behaviours and JS Deformers connect into it. https://cavalry.studio/docs/nodes/shapes/common-attributes/

### Rive
- Six core concepts: Design (vector graphics, layouts, components; "Artboards are the foundation"), Animate (timelines and keyframes), Make Interactive (state machines), Control using Data (data binding), Scripting, and Publish. https://rive.app/docs/getting-started/introduction.md
- In the Hierarchy, each row is an item on the stage. "Objects higher in the Hierarchy render above objects lower", and nesting affects transforms, not draw order. https://rive.app/docs/editor/interface-overview/hierarchy.md
- Constraints are "a way to control the properties of an object through another target object". They stack top to bottom in the Inspector and have a 0–100% Strength. https://rive.app/docs/editor/constraints/constraints-overview.md
- A state machine "connect[s] your timelines with logic". Each state is "what's playing, usually a timeline or a blend of timelines". Layers run in parallel, and when they animate the same property the lower layer wins. https://rive.app/docs/editor/state-machine/state-machine.md
- **Which parts draw:** hierarchy items draw. Timelines, state machines, View Models and converters do not; they only drive other things. Node scripts draw. INFERENCE drawn from the pages above.

## 2. Connections

### Cavalry
- "Connections let one attribute drive another ... data passes directly from one Layer's attribute to another's". A connection is not an expression. https://cavalry.studio/docs/getting-started/key-concepts/connections/
- **In the Attribute Editor:** hover an attribute and its Connection Anchor changes state. Hover the anchor, then drag; the line turns blue over a valid target. On release, icons appear on both ends. A Layer's `id`, shown in its header bar, is the Layer's output. (same URL)
- **In the Scene Window:** roll over a Layer to show its anchor, drag onto another Layer (it highlights blue), then pick the target attribute from a popup. (same URL)
- **Modifier keys:** Option/Alt connects one source to all selected layers. Cmd/Ctrl overwrites an existing connection; the context menu also has "Replace Connection". (same URL)
- **Rule:** "An attribute can have many outputs but only one input." An animation curve counts as an input, so connecting over it replaces the curve and the keyframes are lost. Types must be compatible; incompatible targets are dimmed (Attribute Editor) or hidden (Scene Window). (same URL)
- **How connections are shown:** an input has a **yellow** left-facing icon and an output a **purple** right-facing one. Clicking the icon opens a popover listing the connections. Double-clicking a row jumps to that layer and attribute; the X button breaks the connection. (same URL) List rows show a count and their own popover, and have a `+` icon "to add and connect a new Layer" from a list of compatible layers, or accept a layer dragged onto the row. They can be reordered by dragging, and the context menu has "Disconnect All Inputs". https://cavalry.studio/docs/user-interface/menus/window-menu/attribute-editor/control-rows/control-rows-types/
- **Context menu on an attribute:** "Add Behaviour – Select a Behaviour to create and connect its Id to the selected Attribute". "Add Array", "Add Math/Script" and "Add Utility" work the same way, and there is "Disconnect Input". https://cavalry.studio/docs/user-interface/menus/window-menu/attribute-editor/control-rows/control-rows-interaction/
- Since 2.4, an input connection can be muted, and connections to unused Generators are no longer listed. https://cavalry.studio/docs/tech-info/release-notes/2.4/2-4-0-release-notes/
- **Graph view:** the original **Flow Graph** was "a window giving you an overview of your connections. This is not a Node Editor and so does not allow you to make connections ... there are plans for this functionality in the future". You filled it by dragging elements in. https://scenegroup.gitbook.io/cavalry/user-interface/menus/window-menu/flow-graph (legacy). In **2.4.0 (May 2025)** the "Dependency Graph window providing an interactive schematic view or map of the connections within a Composition ... replaces the Flow Graph". Starter (free) users can view it but cannot edit. https://cavalry.studio/docs/tech-info/release-notes/2.4/2-4-0-release-notes/
- **Dependency Graph details:** each Layer is a block that lists its attributes, with input ports on the left, output ports on the right, and colours by data type. You can create connections (click or drag from port to port), overwrite them, delete them, and add Attribute Expressions on a connection. Adding a Layer from the Scene Tree also brings in its upstream Layers. "Clear Selected" removes a layer from the layout only, while deleting a layer in the graph deletes it from the scene. The layout is saved with the scene. Some connections are not shown: those to Self and those from Comp Settings, the Render Manager and the Scene Palette. https://cavalry.studio/docs/user-interface/menus/window-menu/dependency-graph/
- **So is it a projection?** Yes. It is a partial view of the same layers and connections; you add layers to it by hand, and only its layout is graph-specific. INFERENCE, but strongly implied by "Clear Selected ... only affects the graph view" versus Delete removing the layer from the scene.
- The Scene Tree shows parent/child hierarchy and animated attributes. Connections do not appear as nesting there. Its one connection gesture: dragging a connection onto a keyframed layer exposes an extra "Animation Offset" input. https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/scene-tree/

### Rive
- To bind data, right-click a field (for example X), choose **Data Bind**, and pick a View Model property. The field turns **green**; a yellow border means a problem such as an incompatible type. Directions: Source to target (the default), Target to source, Bidirectional, and Bind once. "Bindings are not limited to visual properties": transforms, animation speeds, converter values, script inputs and transition-condition values can all be bound. https://rive.app/docs/editor/data-binding/binding-data.md
- A listener targets "the element you want the listener to respond to". Its actions are View Model Change, Input Change (deprecated), Align Target and Report Event. https://rive.app/docs/editor/state-machine/listeners.md

## 3. Where generated content lives (Cavalry)
- The Duplicator is one Shape layer, and its copies are **not** Scene Tree layers. A copy is addressed by its **index**: "a number that a Duplicator assigns to each shape it generates, and other layers can read it." A Random behaviour connected into the Duplicator's chain is evaluated once per copy ("Random receives indices 0 to 9, changing its seed for each one"). Indices flow through nested Duplicators. https://cavalry.studio/docs/getting-started/key-concepts/context/
- Per-copy attributes are Shape Position, Rotation, Scale, Visibility, Opacity, Shape Id (which input shape to use) and Shape Time Offset (the docs suggest connecting a Stagger behaviour). "The transform information of an Input Shape is ignored", though children keep theirs. https://cavalry.studio/docs/nodes/shapes/duplicator/ ; the rationale ("to prevent confusing offsets") is at https://cavalry.studio/docs/tips/input-shapes-transforms/
- **Selecting or overriding a single copy on the canvas:** DOCS SILENT. INFERENCE: copies cannot be selected one by one. You override one by feeding index-aware values into per-copy attributes (a JS `ctx.index` branch, Index Context, Shape Id, or Visibility).
- The original input shape is still a normal layer. It is typically hidden, and hidden shapes are still calculated (Scene Tree URL above).

## 4. Code

### Cavalry
- JS layers include the JavaScript Utility, Shape, Deformer, Emitter and Modifier. They "set many attribute types". The rule: the expression "must return a value", and the last evaluated expression is the result. https://cavalry.studio/docs/nodes/general/javascript-layers/
- **Parameters:** "hit the `+` button at the bottom of the UI and choose the relevant data type". These become variables `n0`, `n1` and so on (renamable) and appear as ordinary attributes, so they can be connected, keyed or driven by behaviours like any other attribute. Types are double, int, bool, string, color, point data, Asset and Layer. A Layer-typed input exposes `n1.mesh`, position, rotation and scale; use `hasInput` before reading it. (same URL)
- **Context:** `ctx.index`, `ctx.count` and `ctx.positionX/Y` inside a Duplicator. `ctx.layerId` and `ctx.attributeId` let one utility return different values to each consumer. Globals must use `var`, because the code re-runs every frame. (same URL)
- **JS Utility** returns data that connects to an attribute, for example `javaScript.id > text.string` with `animation[ctx.index]`. https://cavalry.studio/docs/nodes/utilities/javascript-utility/
- **JS Shape** is "a Shape that can be defined via a JavaScript expression" (built with the Path class). An equivalent is a JS Utility connected into a Custom Shape. Right-clicking a shape in the viewport offers "Copy as JavaScript". https://cavalry.studio/docs/nodes/shapes/javascript-shape/ (from a search snippet; return type DOCS UNCLEAR)
- **JS Deformer** reads `def.getPoints()` and writes `def.setPoints(points)`, and is connected with `javaScriptDeformer.id → basicLine.deformers`. https://cavalry.studio/docs/nodes/behaviours/javascript-deformer/
- **Attribute Expressions** can "only be added to attributes with an input connection" and are edited with the π button. https://cavalry.studio/docs/user-interface/menus/window-menu/attribute-editor/control-rows/control-rows-interaction/
- **Pattern:** code is never a special side channel. Every JS kind is a layer of the matching category: Utility (data), Shape (geometry), Deformer (geometry modifier). INFERENCE.

### Rive
- Scripting is in Luau, pitched as "Scripting lets you iterate on code, design, and animation in one collaborative editor". https://rive.app/docs/scripting/getting-started.md
- Protocols: Node, Layout, Converter, Path Effect, Transition Condition, Listener Action, Util, Test, and File Format. https://rive.app/docs/scripting/protocols/overview.md
- A **Node script** draws. Its lifecycle is `init`, `advance(seconds)`, `update` (when an input changes) and `draw(renderer)`, for example `renderer:drawPath(path, paint)`. https://rive.app/docs/scripting/protocols/node-scripts.md
- A **Path Effect script** is a pure function: `update` "receives the original PathData and returns a modified version". You attach it to a stroke under Options > Effects > + > Script Effects, and its inputs appear in that panel. https://rive.app/docs/scripting/protocols/path-effect-scripts.md
- **Script inputs** are declared as typed fields (`score: Input<number>`) with defaults. They appear in the right sidebar and can be data bound (right-click > Data Bind). Types are number, color, boolean, view model instance and artboard component. https://rive.app/docs/scripting/script-inputs.md
- A converter script is a script used as a binding converter. https://rive.app/docs/editor/data-binding/converters.md

## 5. Animation

### Cavalry
- Keyframes are an input: "An animation curve (keyframes) counts as an input". Connecting a behaviour replaces the curve. https://cavalry.studio/docs/getting-started/key-concepts/connections/ A behaviour is just another source for the same single slot. Oscillator is added with "Right click on the Position attribute > Add Behaviour > Oscillator > Y". Its `Time` "is automatically connected to the Composition's time". It also has a Deformer tab, so the same layer can drive a value or deform a shape. https://cavalry.studio/docs/nodes/behaviours/oscillator/
- Behaviour parameters can themselves be keyed or connected (`math.id → oscillator.frequency`, same URL). Layers with keyframes get an "Animation Offset" input. https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/scene-tree/
- The Scene Window contains the Timeline, Scene Tree, Time Editor and Graph Editor. https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/

### Rive
- "While a timeline is selected, changing a property creates a key". Keys interpolate. Key-button states: grey (not animated), outlined (animated, with no key at the playhead), filled (key at the playhead). https://rive.app/docs/editor/animate-mode/keys.md
- By default, data binding only controls elements while the state machine is playing. A Preview toggle shows bound values in the editor. https://rive.app/docs/editor/data-binding/binding-data.md

## 6. The first five minutes

### Cavalry
- The official Quick Start is a set of short recipes, not a walkthrough. Infrequency uses one Basic Line, an Oscillator and a Duplicator. Iris is "Duplicator on a Basic Line with a circular distribution" plus Index to Color. Others cover Look At, per-character text with Sub-Mesh, and Falloff. The steps are videos and are not written in the docs. https://cavalry.studio/docs/getting-started/quick-start/ The Canva tutorials could not be fetched (403).
- **Ways to create layers:** the Add Layers window (double-click, drag, or arrows + Return; Cmd/Ctrl + period), the Scene Window `+`, the Create menu, the Shelf and the Toolbar. https://cavalry.studio/docs/user-interface/menus/window-menu/add-layers-window/ , https://cavalry.studio/docs/getting-started/key-concepts/layers/
- **Selection-aware auto-wiring (Shelf)**, from https://cavalry.studio/docs/user-interface/menus/window-menu/shelf/ :
  - **Duplicator:** creates a Duplicator and adds the selected Shapes to `Input Shapes`.
  - **Extrude:** adds the selected Shapes to `Input Shapes`.
  - **Forge Dynamics:** adds the selected Shapes to `Bodies`.
  - **Auto-Animate** and **Align:** add a Behaviour and connect it to each selected Shape's `Deformers`.
  - **Rubber Hose:** connects to the selected Shape's `Deformers`.
  - **Text along a Path:** with a Text Shape and a Shape selected, connects the path to `Text Path`.
  - **Scheduling Group** and **Layout Group:** wrap the selected Shapes.
  - **Particles, Rig Control and Camera:** ignore the selection.
- **Attribute-first wiring:** right-click an attribute and choose Add Behaviour, Add Utility, Add Array or Add Math/Script; the new layer is created and connected (control-rows-interaction URL). The list `+` creates a compatible layer and connects it (control-rows-types URL). Option/Alt-drag fans one connection out to all selected layers (connections URL).
- Preferences have **no** global "auto-connect selection" option; the only selection preference is about Tags. https://cavalry.studio/docs/user-interface/menus/window-menu/preferences/ So auto-wiring is a per-command convenience, not a general rule.
- Third-party beginner advice (School of Motion): "Create one circle → Add a Duplicator, set count and distribution → Right-click radius, Add Random Behaviour"; "anything can connect to anything". https://schoolofmotion.com/blog/getting-started-with-cavalry-5-things-every-beginner-should-know

### Rive
- A new file asks for an artboard first (preset or custom size). https://rive.app/docs/editor/fundamentals/artboards (from a search snippet)
- The introduction points to a video-only "step-by-step quickstart" (https://www.youtube.com/embed/u2kThOXc3Ek); there are no written steps. https://rive.app/docs/getting-started/introduction ; the steps themselves are DOCS SILENT.
- Its "Anything you want to animate or interact with must exist in Design Mode first" sets the order: design, then animate, then state machine, then data. https://rive.app/blog/design-vs-animate-mode

## 7. Rive: one object, many editing faces
- **Design and animate modes share objects.** Design mode is "for creating, editing, importing, and rigging objects"; animate mode is "for creating timelines, state machines, keys, and animation logic". Tab toggles between them. https://rive.app/docs/editor/fundamentals/design-vs-animate-mode.md Design mode is "the default starting point before any interaction or animation has happened" (blog URL above). INFERENCE: design values are the base pose, and timelines store only keyed overrides on the same objects.
- **Escape hatch:** design edits made in animate mode can be moved back with right-click "Apply all to design mode", or from the timeline's ellipsis menu. https://rive.app/docs/editor/animate-mode/animate-mode-overview.md
- **State machine → design:** states reference timelines, and timelines key properties of the design objects. Listeners target design elements. Transition conditions can read View Model properties. Inputs are "the older way ... Use data binding for new work." (state-machine and listeners URLs above)
- **Data binding** is the universal parameter layer. View Model (the schema), Instance (the values), and Binding (property ↔ element) let you "organize data separately from the scene hierarchy". https://rive.app/docs/editor/data-binding/overview.md Instances attach to an artboard or component, or are global. Bindings to global properties are relative, resolved by name, nearest first. https://rive.app/docs/editor/data-binding/view-models.md Converters such as Range Map, Formula, Interpolator, Round and String Template transform values and can be chained. https://rive.app/docs/editor/data-binding/converters.md
- Script inputs join the same binding system (script-inputs URL above), so code parameters, UI fields and state-machine conditions all share one parameter model.

## 8. Deliberate omissions and stated reasons
- **Cavalry:** for years there was no node editor: the Flow Graph was "not a Node Editor ... plans for this functionality in the future" (legacy GitBook URL). It was fulfilled in 2.4 with the editable Dependency Graph, which is optional, filled by hand, and paywalled for editing. The layer list plus the Attribute Editor stays the main way to work. No stated rationale beyond the roadmap note. Input shape transforms are ignored "by design to prevent confusing offsets" (input-shapes-transforms URL). There is one input per attribute, so keyframes and connections are mutually exclusive (connections URL).
- **Rive:** design edits are not allowed to silently become animation; the docs warn and provide "Apply all to design mode". State-machine Inputs are deprecated in favour of data binding (state-machine URL). Lock and isolate "do not change the exported file" (hierarchy URL). Rive gives its dual-mode split one reason: it exports interactive content, unlike Figma or After Effects (blog URL).
- Neither product's docs explain why there is no general-purpose node canvas for design objects. Rive's only graph is the state machine. DOCS SILENT.

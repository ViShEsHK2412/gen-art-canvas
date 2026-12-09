# K. Canvas and node graph as two views of one artwork: Graphite, NodeBox 3, Houdini, TouchDesigner

Researched 2026-12-09. Graphite source is a shallow clone of `GraphiteEditor/Graphite` at `258e4bc` (2026-12-07). NodeBox source is `nodebox/nodebox` at `5c00109` (2026-11-04, release 3.2.0). Paths marked `G:` are relative to the Graphite repo root and paths marked `NB:` are relative to the NodeBox repo root. **INFERENCE** marks my own conclusions.

## Summary table

| Question | Graphite (late 2026) | NodeBox 3 | Houdini | TouchDesigner |
|---|---|---|---|---|
| Where the graph is | Overlaid on the viewport and toggled. The Layers panel shows each layer's node chain inline. | A separate Network pane | A separate Network editor pane | The network is the main editor, and nodes carry their own viewers. |
| What a drawing tool creates | A generator node (Rectangle) or a Path node, then Transform, Fill and Stroke, all feeding a Merge "layer" node | Tools don't create nodes. The Freehand node's handle writes the strokes into its `path` string. | A node per tool action, such as a Curve SOP with stored operations | N/A |
| What marks the output | The graph export, plus a temporary per-view "Preview" that leaves the export alone | The "rendered node" (white triangle, set by double-click) | Display flag, plus a Render flag that can be separated from it | Display/Render flags on SOPs/POPs in a Geometry COMP, the Viewer flag per node, and a Perform window |
| Handles bound to params | Shape gizmos send `SetInput` to the generator node. The Layers panel outlines the node the active tool will edit. | `Handle` classes call `HandleDelegate.setValue(port)` for the selected ("active") node. | Handles belong to the selected node. On assets, handle parts are bound to promoted parameters. | Node viewers don't change params (Camera COMP is the exception). |
| Animation | Animation Time, Real Time and Pointer Position nodes, plus play/restart. Curve data exists, but the Timeline panel is still planned. | A `FRAME` value, a frame node and a Play button | Full keyframes (not researched) | Not researched |
| User code | A math-expression parameter. Custom nodes are subgraphs. A code editor is planned for "1.0". | A Python/Clojure function bound to a node's `Function` field | Python viewer states and VEX (not researched) | Script TOP/SOP in Python, GLSL TOP with the shader in Text DATs, and Python expressions in any parameter |

## 1. Graphite: how the canvas, Layers panel and graph line up

**The roadmap claim.** "Users can ignore the node graph, use it exclusively, or switch back and forth with the press of a button… Interacting with the canvas using tools will manipulate the nodes behind the scenes. And the layer panel and node graph provide two equivalent, interchangeable views of the same document structure" (G:`website/content/features.md` line 43; https://graphite.art/features).

**Where the graph lives.** The node graph is "overlaid" on the Document panel's viewport, not shown in a panel of its own (G:`website/content/learn/interface/document-panel.md`). The manual gives Ctrl+Space as the shortcut and lists a "Node Graph" toggle button in the viewport controls. The current input map binds a double-tap of Space to `GraphViewOverlayToggle` (G:`editor/src/messages/input_mapper/input_mappings.rs:346`), so the manual's shortcut may be out of date. The panels are Document, Inspector, Layers, Data, History and Collaboration (G:`frontend/src/components/panels/*.svelte`; View menu in G:`editor/src/messages/menu_bar/menu_bar_message_handler.rs`). The panel that used to be called "Properties" is now the **Inspector**.

**What a tool creates.**
- **Shape tool (Rectangle and the others).** `Rectangle::create_node()` returns a parametric **Rectangle generator node** (G:`editor/src/messages/tool/common_functionality/shapes/rectangle_shape.rs:17`). `graph_modification_utils::new_custom` then wraps it in a new layer and selects it (G:`editor/src/messages/tool/common_functionality/graph_modification_utils.rs:264`). A layer is a **Merge** node (`create_layer`, G:`editor/src/messages/portfolio/document/graph_operation/utility_types.rs:64`). The shape tool then sends `TransformSet`, `apply_fill_to_new_layer` and `apply_stroke_to_new_layer` (G:`editor/src/messages/tool/tool_messages/shape_tool.rs:1192-1206`). Each of those creates its node if it is missing (`existing_node_id(…, create_if_nonexistent)` / `create_node`, G:`utility_types.rs:361-430`).
  - **INFERENCE** from the insertion order and `move_node_to_chain_start`: the chain reads Rectangle → Transform → Fill → Stroke → Merge (the layer), and the layer stacks into its parent layer or artboard.
  - Shapes are therefore procedural from the start. The drawn rectangle keeps its width and height as node parameters; it is not frozen into a path.
- **Pen tool.** It creates a **Path** node in a new layer, then adds Fill and Stroke the same way (G:`editor/src/messages/tool/tool_messages/pen_tool.rs:1437-1446`). The points are stored as a `VectorModification` (G:`utility_types.rs:150-157`).
- **Path tool on a procedural shape.** It inserts a Path node downstream of the generator. `EditTarget` documents "The Path node, which vector edits insert beside a layer with vector content when it's missing" (G:`editor/src/messages/tool/common_functionality/edit_target.rs` ~line 79). The menu has the same operation as **Layer › Make Path Editable**, which sends `NodeGraphMessage::AddPathNode` (G:`menu_bar_message_handler.rs:522-526`).

**Layer vs node.** A layer is a Merge node in a stack, and every other node sits in the "chain" that feeds a layer.
- Issue #1935, "Show nodes as mini layers in the Layers panel" (open since 2024), named the problem: "it becomes unclear how the data is sourced and transformed if the layer panel lacks that information" (https://github.com/GraphiteEditor/Graphite/issues/1935).
- Graphite shipped a fix in October 2026:
  - PR #4663, "Add node chains as selectable, draggable icons in the Layers panel" (merged 2026-10-10).
  - PR #4674, "expandable node chain rows."
  - PR #4673, which ellipsizes long chains.
  - PR #4667, "Outline the node icon in the Layers panel that the active tool will edit, or is editing."
  - PR #4668, which outlines layers in the viewport when you hover them in the Layers panel.
  - Source for the list: https://api.github.com/search/issues?q=repo:GraphiteEditor/Graphite+%22layers+panel%22+in:title
- Each layer row now carries `chain_nodes` ("The nodes in the chain feeding this layer, in the graph's left-to-right order"), a `chain_expanded` flag, and a `tool_target_insertion` ("The node the active tool would add to the chain to edit this layer, shown ghosted where it would go"). Chain nodes can be reordered unless they are source nodes. Source: G:`editor/src/messages/portfolio/document/utility_types/nodes.rs:36-104`.

**Making a drawing procedural without the graph.**
- The Layers panel has a "Node" popover button: "Add an operation to the end of this layer's chain of nodes." Its catalog is pre-filtered to node types that are compatible with the layer (G:`editor/src/messages/portfolio/document/document_message_handler.rs:4235-4251`).
- The Layer menu inserts nodes directly: Boolean, Blend, Morph and Make Path Editable (G:`menu_bar_message_handler.rs`; `insert_blend_data` and `insert_morph_data` in G:`utility_types.rs:97-119`).
- The manual's procedural example is Path → Fill → Circular Repeat → layer, built "Once you've drawn some content… by opening the node graph" (G:`website/content/learn/introduction/features-and-limitations.md`).
- Repeat nodes include `repeat`, `tile`, `repeat_radial` and `repeat_on_points` (G:`node-graph/nodes/repeat/src/repeat_nodes.rs`).
- **INFERENCE:** the interface never says "procedural" or "manual" to the user. Shape tools always make parametric generators. Path editing quietly appends a Path node, and the ghosted insertion icon in the Layers panel shows that it is about to happen.

**Selection sync.** There is one selection list, `SelectedNodes(Vec<NodeId>)`, documented with "the same node may appear multiple times" (G:`nodes.rs:105`). Tools write to it through `NodeGraphMessage::SelectedNodesSet` (G:`graph_modification_utils.rs:268`). Chain-node icons show as selected "in every layer whose chain shares it" (G:`nodes.rs`, `LayerPanelChainNode.selected`).

**Showing the output.** The graph export is what gets rendered. A "Preview" toggle "Renders `toggle_id` in place of the network's export". This is "per-peer view state that leaves the export untouched" (G:`editor/src/messages/portfolio/document/utility_types/network_interface/mutations.rs:1362`, `types.rs:339`). Older versions previewed by rewiring the export, and that format is now migrated away.

## 2. Graphite: parameters, animation, code

**Inspector.**
- Selecting a layer shows sections for the chain feeding it: "The nodes of the chain feeding a node's input… from the one feeding it back to where a layer's stack feeds the chain" (G:`editor/src/messages/portfolio/document/node_graph/node_inspector.rs:118-152`).
- Each parameter can be **exposed** to the graph so another node drives it (`expose_widget`, same file). The manual says the same thing: "These parameters can also be exposed into the graph so they are driven by the calculated numerical outputs of other nodes" (features-and-limitations.md).

**Viewport handles bound to parameters.** Shape gizmos cover Star, Polygon, Arc, Circle, Grid, Spiral and Heart, with handles such as point radius, number-of-points dial, sweep angle and grid rows/columns (G:`editor/src/messages/tool/common_functionality/gizmos/`). They write straight to the generator node's inputs with `NodeGraphMessage::SetInput` (e.g. G:`gizmos/shape_gizmos/number_of_points_dial.rs:210`).

**Animation.**
- The nodes in category "Data: Animation" are:
  - Animation Time ("time, in seconds on the timeline, since the beginning of animation playback", with a Rate input)
  - Real Time
  - Step Real Time / Step Animation Time
  - Pointer Position
  - Evaluate Curve
  - Source: G:`node-graph/nodes/gcore/src/animation.rs`.
- The viewport has Play/Pause (Shift+Space) and Restart (Shift+Home) (G:`input_mappings.rs:477-478`; `document_message_handler.rs:3966-3978`).
- Keyframe data (`Keyframe`, `AnimationCurve`, with Bezier, Linear and Constant interpolation) exists in G:`node-graph/libraries/animation/src/lib.rs`. PR #4290 (merged October 2026) converts curve values into `eval_curve` nodes "In the future… to allow exposing inputs to the timeline" (https://github.com/GraphiteEditor/Graphite/pull/4290).
- The tracking issue #2187 still lists "Implement the Timeline panel" and "Exposing channels for keyframing from the Properties panel" as not done (https://github.com/GraphiteEditor/Graphite/issues/2187).
- The roadmap says: "Node parameters can be set to a constant value in the Inspector, exposed to the graph for procedural animation, or exposed to a channel in the upcoming Timeline panel" (features.md:457).
- **INFERENCE:** in the editor UI today, motion is parametric only. Nothing in `editor/` or `frontend/` references `AnimationCurve`.

**Code.**
- No scripting language has shipped. An experimental Rhai integration (PR #2460) was closed without merging.
- What exists is the Math nodes' expression parameter, `f(x) =` such as `4sin(x/2)` (G:`node-graph/nodes/math/src/*.rs`, `math_function` / `math_formula`).
- "Custom nodes" are user-built subgraphs: "Add an empty subgraph, which can be entered to build a node of your own out of other nodes" (G:`node_graph_message_handler.rs:3265-3268`; PR #5030, November 2026).
- The roadmap lists "Code editor for custom nodes" for 1.0 (features.md:305).

## 3. Graphite: onboarding

- The manual's "Jump right in" section and its Introduction chapter both point to a single video, "Vector Art Quickstart". The page says that "more will be released… throughout early 2026" (G:`website/content/learn/_index.md`, `learn/introduction/_index.md`). I could not read the video's content.
- The written manual covers only the features overview and the interface chapters. There is a Welcome panel (G:`frontend/src/components/panels/Welcome.svelte`) and a File › Open Demo Artwork entry.
- **INFERENCE:** a beginner's first path is drawing with tools. The graph is introduced as something to "inspect… when the need arises" (document-panel.md).

## 4. NodeBox 3

- **Panes.** A document has three panes: the Viewer, "showing the composition you're working on"; the Parameter pane; and the Network pane, "showing all nodes and their connections" (https://www.nodebox.net/node/documentation/tutorial/getting-started.html).
- **Rendered node.** The viewer shows one rendered node at a time, marked by "the little white triangle in the right corner of the node". You change it by double-clicking another node.
- **Selected node.** This is separate from the rendered node: a single click selects a node and shows its parameters (same page). The user can therefore edit an upstream node while still looking at the final output.
- **First steps.** A new document opens with a default `rect` node. The tutorial has you delete it, add nodes from the New Node dialog, and drag from an output port to an input port (same page).
- **Handles in the viewer.**
  - Node definitions declare a handle, e.g. `rect` → `corevector/fourPointHandle`; `rotate`, `scale` and `reflect` have their own (NB:`libraries/corevector/corevector.ndbx` lines 112-200).
  - `createHandleForActiveNode()` builds the handle for the **selected** node, not the rendered one (NB:`src/main/java/nodebox/client/NodeBoxDocument.java:1102-1122`).
  - Handles write port values through `HandleDelegate.setValue/silentSet`, and `startEdits` / `stopEditing` group a drag into one undo step (NB:`src/main/java/nodebox/handle/HandleDelegate.java`).
- **Hand-made shapes.**
  - The `freehand` node is described as "Draw directly on the canvas using the mouse". Its `FreehandHandle` appends `"M x,y …"` to the node's `path` string port (NB:`corevector.ndbx:112`; NB:`src/main/java/nodebox/handle/FreehandHandle.java:49-62`).
  - The `import_svg` node is described as "Import geometry from a SVG file" (NB:`corevector.ndbx:125`).
  - In both cases the drawing is stored as a parameter of a node. There is no separate layer model.
- **Code.** You add a `.py` file through File › Code Libraries, set a node's Metadata › Function to `namespace/function`, add ports to match its arguments, and reload with Node › Reload (https://www.nodebox.net/node/documentation/advanced/programming-nodes.html).
- **Animation.** "Every frame, NodeBox sets the value of FRAME"; a frame node reads it, and Play sits in the animation bar (https://www.nodebox.net/node/documentation/using/animation.html; NB:`src/main/java/nodebox/client/AnimationBar.java`).

## 5. Houdini (brief)

- **Tools work on the selection.** "When you use a tool on the shelf, it operates on the current selection." The created node "remembers which components were selected in its parameters" (a Group parameter with a Reselect button). "The node is already selected, so you can immediately reselect geometry" (https://www.sidefx.com/docs/houdini/basics/select.html).
- **Working without nodes.** Users can "work in a 3D view using the shelf tools without having to worry about nodes", and can "go back to previous nodes… changes automatically propagate" (https://www.sidefx.com/docs/houdini/basics/intro.html).
- **Display flag after a tool.** A forum answer, not official documentation, says viewport/shelf operations "pretty much always" set the display flag on the newest node (https://www.sidefx.com/forum/post/82569/).
- **Flags.** "Display marks the node whose geometry appears in the 3D viewer". It is often the end of the network, but users move it to inspect other nodes. The Render flag follows it by default, but "you can separate them". Template shows a node's geometry, and makes it snappable, without the display flag (https://www.sidefx.com/docs/houdini/network/flags.html).
- **Curve SOP.** Select the node, then press Enter for the Handles tool. Its modes are Draw, Edit (F), Auto-Bézier (H) and Orient (O). The node records operations and re-applies them to its input (https://www.sidefx.com/docs/houdini/nodes/sop/curve.html).
- **Handles.** The Handles tool shows "the handles specific to the selected node", and a handle can be made "Persistent" (https://www.sidefx.com/docs/houdini/basics/handles.html). On digital assets, each part of a handle is bound to a parameter under "Bindings", but "you must first promote the parameters onto the asset" (https://www.sidefx.com/docs/houdini/assets/asset_ui.html).
- **Which node you are editing.** It is the *selected* node. Its handles appear even when the display flag is on a different node.

## 6. TouchDesigner (brief)

- **Node viewers.**
  - Each node can show either its icon or a live viewer, switched with the Viewer flag. The output can also open as a floating viewer or in a Pane.
  - "Moving content inside a node viewer does not affect its transforms or parameters", with Camera COMP as the exception (https://docs.derivative.ca/Node_Viewer).
  - Viewer Active "makes the viewer interactive" (https://docs.derivative.ca/Flag).
- **Display/Render flags.** Inside a Geometry COMP, the POPs/SOPs with the Render flag are rendered by a Render TOP, and those with the Display flag are seen in the Geometry Viewer (https://docs.derivative.ca/Geometry_COMP).
- **Final output.** Perform Mode "only renders one specified Window COMP" (https://docs.derivative.ca/Perform_Mode).
- **Parameters.** "The topmost visible parameter dialog is the currently selected OP." Each parameter has four modes, Constant, Expression (Python), Export (from a CHOP/DAT) and Bind, all stored at once so users can switch between them (https://docs.derivative.ca/Parameter_Dialog).
- **Code operators.**
  - The GLSL TOP's shader code lives in docked Text DATs, and named uniforms are set on its parameter pages. Errors go to an Info DAT, and the Error Behavior parameter picks checkerboard, black, or the last good shader (https://docs.derivative.ca/GLSL_TOP).
  - The Script TOP fills its image from Python through `copyNumpyArray`, using a Callbacks DAT (https://docs.derivative.ca/Script_TOP).
  - In both cases, code operators are ordinary nodes whose source sits in a DAT node beside them.

## 7. Cross-product patterns and admitted pitfalls

**(a) Keeping canvas and graph in sync.** Each product keeps one document and derives every view from it, with one shared selection.
- Graphite derives the layer tree from the graph and now shows each layer's chain inline as node icons. It ghosts the node a tool would add and outlines the node a tool is editing (§1).
- NodeBox and TouchDesigner have no layer model, so there is nothing to keep in sync.
- Houdini leaves edits on the selected node, and tools leave the new node selected.

**(b) Marking the output.**
- Graphite: the export, plus a temporary per-view Preview that does not rewire the export.
- NodeBox: the rendered-node triangle.
- Houdini: Display and Render flags that can be split.
- TouchDesigner: Display/Render flags inside a COMP and a Perform window.
- Everywhere, "what I see" (output or display) is kept separate from "what I edit" (the selected node).

**(c) Direct manipulation bound to parameters.** All four bind handles to the selected node's ports or parameters:
- Graphite: gizmos send `SetInput`.
- NodeBox: `HandleDelegate.setValue`.
- Houdini: asset handle Bindings.
- TouchDesigner: none apart from Camera COMP.

Freehand drawing is stored as a parameter value: NodeBox's `path` string, Graphite's `VectorModification`, and Houdini's Curve operations.

**(d) Where code lives.**
- NodeBox: an external `.py` file bound by a Function name.
- TouchDesigner: DAT nodes docked to the operator.
- Graphite: only expression parameters and subgraph "custom nodes"; the code editor is still planned.

**Pitfalls.** Graphite:
- #1935: the Layers panel hid non-layer nodes until October 2026.
- #3260: "the Artboard itself and its entire content disappears from the Layers Panel" after you expand Artboard inputs in the graph. Closed as *not planned*.
- #3195 (open): "Individual layers have their transforms set relative to parent node transforms", so a layer jumps when it is moved to another group.
- #4748 (open, 2026-10): moving shapes inside a Blend layer through the Layers panel "messes with transform".
- #2501: Duplicate in the graph makes extra duplicates of shared input nodes.

Sources for these: https://github.com/GraphiteEditor/Graphite/issues/3260, /3195, /4748, /2501.

Houdini:
- The display and render flags are separate, and selection is separate from both. That is powerful, but the forum post above shows users asking why the viewport does not show the node they just edited.

**INFERENCE** for our editor:
- Keep one selection.
- Mark the output separately from selection, as NodeBox's triangle and Houdini's display flag do.
- Let drawing tools create a generator node plus transform and style nodes, keeping parameters live as Graphite does.
- Store freehand strokes as a parameter on a node.
- Give the selected node's parameters viewport handles.
- Show a layer's node chain in the layer list, and outline the node the current tool will edit. Graphite shipped this answer to its own layer/graph mismatch in 2026.

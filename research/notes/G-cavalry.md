# G — Cavalry (Scene Group) as an architectural reference

Researched 2026-12-08 from the official docs at https://cavalry.studio/docs/. Cavalry is proprietary, so everything here comes from the documentation, not from source code.

Conventions:
- **[doc]** means the claim is stated on the cited page.
- **[inference]** means it is my reading of the docs or a design opinion. It is not stated in the docs.
- If a topic is marked "not documented", I looked for it and did not find it.
- Some pages exist on mirrors with older text: docs.cavalry.scenegroup.co, scenegroup.gitbook.io and beta-docs. Where they differ, I used cavalry.studio.

---

## 0. One-paragraph summary

Cavalry's interface is a layer list, but its engine is a dataflow graph. Its "Connections" page says it is "node based under the hood". Data passes "directly" from one layer's attribute to another's, and an attribute "can have several outputs but can only have one input" (https://cavalry.studio/docs/getting-started/key-concepts/connections/).

Procedural pieces are ordinary layers in the same Scene Tree as drawable shapes: Behaviours, Utilities, Effects, Distributions and JS layers. Non-drawable layers get a checkmark (enable/disable) instead of an eye icon (https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/scene-tree/). A separate **Dependency Graph** window shows the same connections as nodes with ports, and you can edit them there (https://cavalry.studio/docs/user-interface/menus/window-menu/dependency-graph/).

Per-instance variation comes from a **Context** system. Layers such as the Duplicator ask their inputs for a value once per index (https://cavalry.studio/docs/getting-started/key-concepts/context/).

JavaScript appears in three forms:
1. Editor scripts, using the `api` module.
2. Evaluated layers: JS Utility, Shape, Deformer, Emitter and Modifier, using the `ctx`, `cavalry` and `def` modules.
3. Plugins, using `definitions.json` plus `.sksl` or `.js` files.

Shading uses Skia's SkSL through the SkSL Shader and SkSL Filter.

---

## 1. Document / scene model

### Compositions
- A Composition is "the stage to compose Layers on". Several can be open as tabs, but only one is active. Presets set resolution and frame rate (https://cavalry.studio/docs/nodes/shapes/composition/). [doc]
- **Pre-Comps:** a Composition placed inside another one. "Any changes made to the original Composition will propagate through to all its Pre-Comps", so a pre-comp is a reference, not a copy. Pre-Compose Selection exists. Option/Alt-dragging onto a pre-comp swaps its source. [doc] (same URL)
  - **Artboard** option: children aren't masked by the boundary and no background is drawn.
  - **Preserve Frame Rate:** if unchecked, the pre-comp is re-interpolated to the parent's fps.
- The Composition page is in the *Shapes* section of the docs, which suggests a pre-comp behaves as a Shape layer inside its parent. [inference]
- **Components** are "Layers that contain a collection of other Layers". You promote child attributes to the Component's Control tab to build a custom UI. **Edit Component** on/off shows or hides the children and locks editing (https://cavalry.studio/docs/nodes/shapes/component-shape/). [doc]
  - The File menu exports selected connected layers to `.cvc` (https://cavalry.studio/docs/user-interface/menus/file-menu/). That `.cvc` is the Component file format is my inference.
- **Control Centre:** a scene-level panel for promoting "the most important attributes in a Scene". It is used for rigging, client handoff and Canva. Groups are only one level deep. You can't promote one channel of a multi-value row such as `position.x`; the workaround is to connect a Value node and promote that (https://cavalry.studio/docs/user-interface/menus/window-menu/control-centre/). [doc]

### Layers and categories
- The Key Concepts page names four categories (https://cavalry.studio/docs/getting-started/key-concepts/layers/): [doc]
  - **Shapes:** drawable, with a transform.
  - **Behaviours:** "animate values or deform Shapes".
  - **Utilities:** "building blocks… to create custom recipes".
  - **Effects:** Shaders and image Filters.
- The layer reference lists about 40 Shapes, about 80 Behaviours, about 100 Utilities, 51 Filters and 12 Shaders. Sources: https://cavalry.studio/docs/nodes/shapes/, https://cavalry.studio/docs/nodes/behaviours/, https://cavalry.studio/docs/nodes/utilities/, https://cavalry.studio/docs/nodes/effects/filters/, https://cavalry.studio/docs/nodes/effects/shaders/.
- **Shape data model** (https://cavalry.studio/docs/nodes/shapes/): [doc]
  - A Shape is a Layer containing a **Mesh**.
  - A Mesh = Transform + Fill + Stroke + Path + **Child Meshes**. Child meshes let Text break down into lines, words and characters.
  - A **Path** is a realtime-optimised primitive and can't be point-edited.
  - An **Editable Path**, made of Editable Points with in/out handles and lock settings, belongs to an **Editable Shape**. The visible point count can differ from the real count; for example, a triangle is stored as four points.
  - There are two kinds of shape: *procedural* Shapes with parameters, and *Editable* Shapes. Procedural shapes are converted to Editable Shapes for direct manipulation.
  - Exception: the Particle Shape outputs no Path. It has no Fill or Stroke tab, can't be deformed and can't go to SVG (https://cavalry.studio/docs/nodes/shapes/particle-shape/).
- **Basic Shape** has a **Primitive Type** selector: Arc, Arrow, Capsule, Cogwheel, Ellipse, Polygon, Rectangle, Ring, Star, Super Ellipse, Super Shape. Each has "procedural attributes like Width, Height, Radius". **Shape > Create Editable Primitives** creates editable versions instead (https://cavalry.studio/docs/nodes/shapes/basic-shape/). [doc]
- **Generators** are a sub-object pattern inside a layer:
  - The scripting API has `setGenerator(layerId, attrId, type)`, for example switching a Basic Shape to Ellipse, plus `getGenerators` and `getCurrentGeneratorType`. Attribute paths look like `generator.radius` (https://cavalry.studio/docs/tech-info/scripting/api-module/). [doc]
  - The attribute right-click menu has **Reveal Generator**. It "adds a hidden Generator to the Scene Tree so it can be connected", and once revealed it "cannot be hidden from the Scene Tree again" (https://cavalry.studio/docs/user-interface/menus/window-menu/attribute-editor/control-rows/control-rows-interaction/). [doc]
  - Other generators include the Text Shape's String Generator, added via the **Generator** button next to String (https://cavalry.studio/docs/nodes/shapes/text-shape/).
  - So generators are polymorphic sub-nodes owned by a layer, hidden by default, and promotable to full layers. [inference]
- **Layer IDs** take the form `type#n`, for example `basicShape#1`, `null#1` or `keyframe#3`. Keyframes have IDs too, which suggests keyframes are nodes as well. Attribute paths use dots, for example `position.x`, `material.materialColor` and `array.1`. Layers also have UUIDs (`api.uuid`, `getLayerFromUUID`) and arbitrary user data (`setUserData`) (https://cavalry.studio/docs/tech-info/scripting/api-module/). [doc]

### How a procedural system lives in a layer list
- The Scene Tree shows a "dual hierarchy of both parent/child Layers and animated attributes". Drawable layers (Shapes, Falloffs, Nulls) inherit their parent's transform (https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/scene-tree/). [doc]
  - Non-drawable layers show a checkmark that "will enable/disable the Behaviour/Utility/Effect (i.e. stop it calculating)". [doc]
  - Hidden shapes that feed other layers, such as a Duplicator's inputs, "are still calculated". This means visibility (render) and evaluation (dependency) are separate. [doc]
- Attributes appear in the Scene Tree only once they are animated (https://cavalry.studio/docs/user-interface/menus/window-menu/attribute-editor/). [doc]
- **Time Editor clips:** for Behaviours, "the clip represents when it will be enabled". Utilities, Filters and Shaders show a chevron clip that has no effect on timing. Exceptions are Falloffs, Nulls and the Sound Behaviour (https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/time-editor/). [doc]
- **Not documented:** whether connected Behaviours or Deformers get nested under their target shape in the tree. The pages describe parenting and connections as separate concepts. [inference]
- The workflow shortcut is "Add Behaviour / Add Array / Add Math/Script / Add Utility" on any attribute's right-click menu. Each one "create[s] a new Layer and connect[s] its Id to the Attribute" (control-rows-interaction URL above). [doc]
  - This is the key UX move: the graph grows from the attribute you are looking at. No node canvas is needed. [inference]

---

## 2. Connections, Attribute Editor, Dependency Graph, Context

### Connections (https://cavalry.studio/docs/getting-started/key-concepts/connections/) [doc]
- "Node based under the hood": data is "directly passed" from attribute to attribute. Connections are explicitly *not* JS expressions, which gives "speedy computation".
- **One input, many outputs.** Keyframes count as the input, so connecting over an animated attribute replaces the curve and "any keyframe data will be lost".
- Inputs show a yellow left-facing icon and outputs a purple right-facing one.
- Cmd/Ctrl-connect or **Replace Connection** overwrites a connection. Option/Alt-drag connects to several selected layers at once.
- Types must be compatible ("text cannot connect to a numeric value"). Incompatible targets are dimmed or hidden.
- A layer's whole result is its `id` output. For example, `stagger.id` connects to `duplicator.shapePosition.y`, and `javaScript.id` to `text.string` (https://cavalry.studio/docs/nodes/behaviours/stagger/, https://cavalry.studio/docs/nodes/utilities/javascript-utility/).
  - So each behaviour or utility layer is effectively a single-output function node, and `id` is its output port. [inference]
- **Animation Offset:** dragging a connection onto a row with keyframes adds an extra input that offsets the animation. The original curve appears ghosted in the Graph Editor (scene-tree URL). [doc]
- **Attribute Expressions** (control-rows-interaction URL; dependency-graph URL): [doc]
  - These are stored per connection and "can only be added to attributes with an input connection".
  - They use `value` for the incoming value, for example `*2`, `clamp(-45, value, 45)` or `if(value<0,0,value)`.
  - They are based on **ExprTk** (a C++ math expression library), not JS.
  - The incoming value is converted to the target type before the expression runs.
  - A π symbol marks the connection.
  - So the model is: connection, then an optional scalar post-transform. [doc]
- **Dynamic and array attributes:** `api.addDynamic(layerId, attrId, type)`, available only on some layers such as the JS Utility. `addArrayIndex` and `removeArrayIndex` change array children, which are addressed as `array.N` (https://cavalry.studio/docs/tech-info/scripting/api-module/). [doc]
- **Input Lists:** multi-connection rows such as the Duplicator's Input Shapes, a Shape's Deformers and Filters, and a Behaviour's Falloffs. You fill one by dragging a layer onto the row, connecting, or clicking **+** to create and connect a new layer (duplicator URL; https://cavalry.studio/docs/nodes/shapes/common-attributes/). [doc]
  - The "one input per attribute" rule therefore applies to scalar or vector attributes. List attributes are the explicit exception. [inference]
- Other control-row features (control-rows-interaction URL): [doc]
  - **Control with Null**, **Duplicate and Replace** (which clones the upstream layer), Set Selected Attributes/Layers, and Copy Scripting Path.
  - Per-control keyframe diamonds with three states. Auto Key is on by default.

### Dependency Graph ("Flow Graph") (https://cavalry.studio/docs/user-interface/menus/window-menu/dependency-graph/) [doc]
- "An interactive schematic view or map of the connections within a Composition."
- Each layer is a block listing its attributes, with an input port on the left and an output port on the right. Ports are colour-coded by type, and the header uses the layer's label colour.
- You can create connections by clicking or dragging, replace them, delete them, and add or edit expressions on a connection.
- Dragging a layer from the Scene Tree "maps" it as the root and adds its upstream layers. **Clear Selected** removes it from the graph only; Delete deletes the layer. The graph layout is saved with the scene.
- Some connections are not drawn: to Self, from Composition Settings, from the Render Manager and from the Scene Palette.
- The Attribute Editor has a **Dependency Graph button**, which opens a *non-editable* preview (https://cavalry.studio/docs/user-interface/menus/window-menu/attribute-editor/).
- In other words, the graph is a *view* of the same model, not a separate document. [inference]

### Context / per-instance evaluation
- "An index is simply a number passed to another layer."
  - The Duplicator asks its input for a value N times, each time with a different index. A Random Behaviour reseeds per index, so each copy differs.
  - Indices "flow through" nested Duplicators. **Use Index Context** (Duplicator > Advanced) turns accumulation off.
  - Source: https://cavalry.studio/docs/getting-started/key-concepts/context/ [doc]
- **Index Context utility:** "acts as an input that only exists during the computation of the Layers". Its **Depth** setting picks which level of the context chain to read (1 = nearest). Duplicators also expose `indexContext` directly (https://cavalry.studio/docs/nodes/utilities/index-context/). [doc]
  - This is a dynamic-scope or "evaluation context stack" pattern. Upstream nodes are evaluated many times with different contexts, so evaluation is pull-based and context-parameterised, not a single value per frame. [inference]
- Behaviour flags:
  - **Use Index Context** and **Use Position Context** on Noise (https://cavalry.studio/docs/nodes/behaviours/noise/). [doc]
  - **Use Layer as Seed** on Noise and Random (https://cavalry.studio/docs/nodes/behaviours/random/). [doc]
- Other context sources:
  - Length Context, Velocity Context and Velocity Magnitude Context utilities (utilities index).
  - `ctx.index` is also provided by "Connect Shape or Trails" (https://cavalry.studio/docs/tech-info/scripting/context-module/). [doc]
- **Stagger:** "Generate sequential values between a minimum and maximum". The first `Id` gets Minimum and the last gets Maximum. A Graph shapes the curve and Offset shifts both ends.
  - Connected to the Duplicator's **Shape Time Offset**, it gives "Stagger Value + Current Frame = Shape Time Offset", so each instance samples the *time* of its input shape's animation with an offset (https://cavalry.studio/docs/nodes/behaviours/stagger/, https://cavalry.studio/docs/nodes/shapes/duplicator/). [doc]
  - This means the context can carry a time offset too: the upstream animation is evaluated at time t + offset_i. [inference, strongly implied by docs]
- **Value Array:** a list of values indexed per instance. Modes are Index, Min, Max, Average and Accumulate. It has Auto Index, Array Index (drivable, for example by Random), Reverse and Count (https://cavalry.studio/docs/nodes/utilities/value-array/). [doc]
  - Siblings: Color, Shape, String, Typeface, Asset and Shader Arrays (utilities index).
- **Duplicator details** (https://cavalry.studio/docs/nodes/shapes/duplicator/): [doc]
  - Input Shapes list. **Auto Id** cycles through the inputs; **Shape Id** picks one.
  - Distribution, plus per-duplicate Shape Position, Rotation, Scale, Visibility and Opacity.
  - **Skip Invisible Duplicates** improves performance.
  - It ignores the input shape's *root* transform. Children keep theirs, so you wrap the shape in a Group to offset it.

### Distributions (https://cavalry.studio/docs/nodes/general/distribution-types/) [doc]
- Types: Array, Circle, Custom (JavaScript), Fibonacci, Grid, Intersections, Linear, Mask (filters points), Math (expressions), Particle, Path, Point, Random, Rose, Shape Edges, Shape Points, **Sort / Shuffle** (reorder another distribution's ids), Sub-Mesh, Transform, Voxelize.
- Distributions are point generators consumed by the Duplicator, Connect Shape, Apply Distribution, and others.
- Sort, Shuffle and Mask take *another distribution* as input, so distributions compose. [doc]
- The Duplicator page describes Distribution as an attribute that selects a type (duplicator URL). So distributions are probably generator-style sub-objects, not top-level layers. [inference; not explicit]
- Point data reaches JS as `n1.points[i].position.x` (https://cavalry.studio/docs/nodes/general/javascript-layers/). [doc]

---

## 3. Behaviours and procedural animation
- "Behaviours can be thought of as effects" that animate values or deform Shapes (https://cavalry.studio/docs/nodes/behaviours/). The same Behaviour can drive a number or be added to a Shape's **Deformers** list (https://cavalry.studio/docs/nodes/shapes/common-attributes/). [doc]
- **Common attributes** (https://cavalry.studio/docs/nodes/behaviours/common-attributes-behaviours/): [doc]
  - **Strength**.
  - An optional **Graph** widget for shaping the response.
  - A **Falloffs** list. Each falloff has a visibility toggle and a **Layer Mode**: Normal (Add), Min, Max, Minus, Multiply, Screen, Overlay.
  - "Each layer adds to the result of the layers below it so layer order is very important." The bottom falloff must be Normal.
- **Falloff utility** (https://cavalry.studio/docs/nodes/utilities/falloff/): [doc]
  - Outputs 1 at its centre, falling off to 0 at the edges, and multiplies a Behaviour's Strength.
  - Shapes: Circle (radial), Rectangle (x/y), Linear (1D), Sweep (angular, with Repetitions), and Shape (custom input shapes, with Filled Path or Path Edges mode plus Distance).
  - The Graph controls the falloff curve.
  - **Probability** mode turns the value into a random 1 or 0 with a seed.
  - Works with "most Behaviours and Fields".
  - A Falloff is a drawable layer in the tree with its own transform (scene-tree URL). [doc]
  - There is also a separate **Range Falloff** utility (utilities index). Its details weren't checked.
- **Noise** (https://cavalry.studio/docs/nodes/behaviours/noise/): [doc]
  - Types: Simplex, Cubic, Value, Cellular (with jitter, distance function and cell type).
  - Frequency, Strength, Seed and Use Layer as Seed.
  - **Time** is connected to Composition time by default; also Time Scale, Looping plus Loop Length, and Stagger.
  - Fractal controls: Octaves, Lacunarity, Gain. Also Curl Noise.
  - Noise Position, Rotation and Scale.
  - Use Index Context and Use Position Context.
  - As a Deformer it adds **Use Normals**.
  - **Strength Fade to Zero**: when on, strength interpolates from 0; otherwise it interpolates between Min and Max.
- **Oscillator** (https://cavalry.studio/docs/nodes/behaviours/oscillator/): [doc]
  - Sine, Cosine or Tangent, with wave styles Normal, Square, Triangle, Sawtooth, or Custom (graph).
  - Min and Max, Value Offset, Frequency, and Time Mode (Seconds or Minutes BPM).
  - Time Offset acts as phase. Time is auto-connected to comp time, with Time Scale.
  - Stagger and Separate Channels.
  - As a Deformer it has Number of Waves.
  - A legacy pre-2.4 Oscillator must be rebuilt manually, which shows that behaviour versioning matters.
- **Random** (https://cavalry.studio/docs/nodes/behaviours/random/): [doc]
  - Min and Max, Seed, Use Layer as Seed, Separate Channels, Offset, Strength Fade to Zero, and Use Normals for deformer use.
  - **Bias Graph** controls the probability distribution.
- **Spring** (https://cavalry.studio/docs/nodes/behaviours/spring/): [doc]
  - "Add dynamic secondary motion to a Shape's position keyframes". Attributes are Damping, Mass and Speed Limit.
  - **Experimental**: requires Enable Experimental Features.
  - **Not documented:** how state is handled when scrubbing.
- **Sound** (https://cavalry.studio/docs/nodes/behaviours/sound/): [doc]
  - Dragging an audio asset in creates a Sound behaviour.
  - Mode **Spectral** gives frequency bands; **Level** gives a single loudness value and is "cheaper".
  - Frequency Scale: Log, Mel, Bark or Linear. Also frequency range, band count, Equaliser, and Channel.
  - Band Weighting Graph and Volume Clipping.
  - **Sub Steps** and **Smoothing Frames**, with a documented cost of (smoothingFrames+1)×subSteps.
  - Output is in dB, with Auto-Normalise to 0..1.
  - Read-only outputs: dB Range, File Length and Active Bands.
  - Frame Offset.
  - **Not documented:** whether analysis is precomputed. Smoothing averages previous frames, so the analysis is a function of time that can be computed on demand without state. [inference]
- **Value / Value2 / Value3:** "store and manipulate a one dimensional value". These are the "null"-style scalar drivers (https://cavalry.studio/docs/nodes/behaviours/value/). [doc]
- **Distance:** drives an attribute from the distance to a **Target** layer. The page notes it avoids the cycle you would get with Measure (https://cavalry.studio/docs/nodes/behaviours/distance/). [doc]
  - Cavalry therefore has some cycle-breaking semantics: reading a layer's transform without depending on its output. [inference]
- **Math nodes:** Math, Math2, Math3, Jsmath (a JS math node), Logic, Comparison, If Else, Accumulator, Number Range, Modulate. Solvers: Value Solver and Mesh Solver. **Behaviour Mixer** (behaviours and utilities indexes). [doc: names only; details not fetched]

---

## 4. Keyframe animation
- **Scene Window** = Timeline + Scene Tree + Time Editor + Graph Editor (https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/). [doc]
- **Time Editor** (https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/time-editor/): [doc]
  - Clips are layer in/out ranges. You can split, merge, or add clips at the start or end.
  - Keybars are drawn solid when values differ and dashed when they match.
  - Copy Easing, Align, the Transform tool, Snapping, and Pacing Markers (seconds or BPM).
- **Magic Easing:** "Apply mathematical interpolation between Keyframes". It also supports **Edit Custom Expression...**.
  - Cavalry "follows the forthcoming Web Animation easing standard", which may differ from After Effects (Time Editor URL). [doc]
  - The list of named magic easings is **not documented** on the pages I fetched.
- **Graph Editor** (https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/graph-editor/): [doc]
  - Interpolations:
    - Linear, Bézier and Step.
    - **Stepped Next**.
    - **Auto-Bézier**, which flattens at extrema and doesn't overshoot.
    - **Plateau**, which forces the first and last keys flat and guarantees extrema land on keys.
    - **Spline**, which can overshoot.
    - **Clamped**, which goes linear when neighbouring values are close, to avoid foot-slip.
  - Tangents: Angle Locking, Weight Locking, broken or joined handles, weighted handles, and a collapse-handle option.
  - The "Use Absolute Bezier Positions" preference.
  - Pre/post loop modes: None, Looping, Looping with Offset, Oscillate (ping-pong), optionally limited to N loops or to the last N keys.
- **Keyframe Layers:** additive (Normal) or Overwrite layers of keyframes on the same attribute, each with Active and an animatable **Strength**. Used for blending animation states, like animation layers in 3D software. The Scene Tree shows a read-only combined value (https://cavalry.studio/docs/user-interface/menus/window-menu/scene-window/keyframe-layers/). [doc]
- **Bake Animation** samples a curve and can convert Behaviours or Magic Easing into keyframes (https://cavalry.studio/docs/user-interface/menus/animation-menu/). [doc]
- **Posterize Time** is a per-shape attribute with Frame Rate and Offset (https://cavalry.studio/docs/nodes/shapes/common-attributes/). [doc]
- **Time offsets:**
  - Duplicator **Shape Time Offset**.
  - Value behaviour **Time Offset**.
  - Animation Offset connections.
  - Oscillator and Noise **Time** inputs, which are auto-connected to comp time and therefore replaceable by keyframes or another driver. The Particle Emitter page states this explicitly: Time "can be replaced with keyframes or another Behaviour" (https://cavalry.studio/docs/nodes/utilities/particle-emitter/). [doc]
  - The architectural point: **time is an ordinary connectable input**, not a global. [inference from multiple pages]
- **Scripted keyframes:** `api.keyframe(layerId, frame, {obj})`, `modifyKeyframe`, `modifyKeyframeTangent`, `setKeyframeVelocity` and `getKeyframeTimes` (api-module URL). [doc]

---

## 5. Simulation
- **Particles** (https://cavalry.studio/docs/nodes/shapes/particle-shape/, https://cavalry.studio/docs/nodes/utilities/particle-emitter/): [doc]
  - The Particle Shape is in "technical preview" and experimental. It hosts **Emitters** and **Modifiers** lists.
  - Emitters:
    - Time mode (Rate per second, per frame or sub-frame) or Distance mode (particles per pixel). Duration, Interval and Probability create bursts.
    - Emitter Shape: Point, Circle, Square, Input Shape, or Input Shape Perimeter.
    - Direction types, Initial Speed, and Seed.
    - Override Lifespan.
  - Particle Shape:
    - Shape Style: Square, Circle or Input Shape.
    - Radius and scale over lifespan, rotation, and colour by age gradient.
    - Image sequences.
    - **Start Frame**, **Time Step**, World Scale.
    - **Use Cache** and **Cache File Path**, with no further explanation.
  - Modifiers (utilities index): Force, Flow Field, Goal, Image, Magnetic, Path, Speed, Turbulence, Vortex, Visual, Data, and JavaScript Modifier.
  - For editable per-particle geometry, use a Duplicator with a **Particle Distribution**, since the Particle Shape outputs no path.
  - **Not documented:** how scrubbing or backwards playback works, and whether there is pre-roll.
  - With a Start Frame and a Time Step, the simulation is likely re-run from Start Frame when you jump backwards, unless a cache is present. [inference]
- **Forge Dynamics** (https://cavalry.studio/docs/nodes/shapes/forge-dynamics/forge-dynamics-shape/): [doc]
  - "A 2d physics engine built on the amazing Box2D."
  - Bodies are connected shapes, with types Dynamic, Still, Kinematic (follows keyframes only; "Procedural animation via Behaviours **is not** supported") and Kinematic Hybrid (keyframes, then simulation after the last key).
  - Collision shapes: Box, Circle, Simple Polygon (up to 12 sides), Complex Polygon, Chain, and **Soft Body** (stiffness, damping, pressure, shape matching).
  - Sensors, Constraints (Bridge, Distance, Pin, Bounding Box), Fields (Attractor, Buoyancy, Direction, Drag, Vortex), and Collision Events (Color, Impulse, Sticky, Visibility, Body Settings).
  - Time Step and velocity/position iterations.
  - **Cache Solver** writes an `.sdcache` file over the Playback Range. **Cache Offset** shifts it, which you can keyframe to build loops. Caching "is also required for Motion Blur".
  - Animating input geometry during the simulation is unsupported.
  - Dynamics menu: Make Dynamic, Active Forge Solver, Add Field, Add Collision Event, Cache Solver (https://cavalry.studio/docs/user-interface/menus/dynamics-menu/).
- Stateful JS: `ctx.saveObject` and `loadObject` exist, and their "normal use case… is when creating solvers" (https://cavalry.studio/docs/tech-info/scripting/context-module/). [doc]
  - Cavalry has no built-in rewind semantics for user state; the user carries state between frames. [inference]

---

## 6. Scripting / JavaScript

### Modules (https://cavalry.studio/docs/tech-info/scripting/scripting-getting-started/) [doc]
| Module | Where | Purpose |
|---|---|---|
| `api` | JavaScript Editor only (and UI scripts / render scripts) | Edit the scene and the file system |
| `ctx` | JS layers | Evaluation context |
| `cavalry` | JS layers + Editor | Geometry, math, noise, colour, text utilities |
| `def` | JS Deformer only | Read and write the mesh hierarchy |
| `ui` | Script UIs | Widgets and callbacks (https://cavalry.studio/docs/tech-info/scripting/script-uis/) |

- **Engine:** **not documented.** Neither the getting-started, api, cavalry, web-apis nor JS layers pages name V8, QuickJS or JSC, or an ES version. Examples use `let`/`const`, template literals, `for...of`, `Object.entries` and `JSON.parse`. [doc absence]
  - The Web Player (WASM) does **not** support JavaScript Layers or Jsmath (https://cavalry.studio/docs/web-player/). That fits an embedded native engine that wasn't ported to the WASM build. [inference]
- **No module system:** `api.load(filePath)` "is not a module loader", it just runs a file. `api.exec(scriptId, source)` takes a reverse-DNS `scriptId` used to store permissions (https://cavalry.studio/docs/tech-info/scripting/api-module/). [doc] There is no npm, `import` or `require` documented.
- **Scene-editing API** (api-module URL): [doc]
  - Layers: `create`, `primitive`, `set`/`get`, `connect`/`disconnect`/`disconnectInput`/`getInConnection`/`getOutConnections`.
  - `addDynamic`, `addArrayIndex`, `setGenerator`, keyframe functions.
  - Rendering: `render`, `renderAll`, `renderPNGFrame`, `renderSVGFrame`, `snapshotLayer` (base64 PNG), background render.
  - Serialisation: `serialise`/`deserialise` (layers to and from save-format JSON), `exportSceneAs`, `exportSelected`, `importScene`, `convertSVGToLayers`.
  - Files: file I/O, `unzip`, `encodeBinary`.
  - Processes: `runProcess` (blocking, with a trust warning) and `runDetachedProcess`.
  - `api.Timer`, user data, UUIDs.
  - **WebClient** (blocking GET/POST/PUT) and **WebServer** (`listen`, plus callback polling of `/post`) (https://cavalry.studio/docs/tech-info/scripting/web-apis/). There is no `fetch`, `WebSocket` or `setTimeout` documented.
- **`cavalry` module** (https://cavalry.studio/docs/tech-info/scripting/cavalry-module/): [doc]
  - Path:
    - Drawing: moveTo, lineTo, cubicTo, quadTo, arcTo, conicTo, close, addText, addRect, addEllipse, append.
    - Transforms: translate, rotate, scale, applyMatrix.
    - Booleans: intersect, unite, difference, mergeOverlaps.
    - Operations: offset, trim, resample, relax, smooth, scatter, reverse.
    - Conversion: convertToCurves/Lines, toObject/fromObject, pathData/setPathData.
    - Queries: contains, boundingBox, length, line/path intersections.
    - Parametric: pointAtParam, tangentAtParam, normalAtParam, paramAtLength, findClosestPoint.
  - Line class.
  - **Mesh**: addPath, get/setPathAtIndex, get/setMaterialAtIndex, child meshes, getFlattenedPath.
  - **Material**: fill, stroke, colours, strokeWidth, trim*.
  - **Matrix**, **PointCloud** and Point.
  - Random: `random(min,max,seed,sequence)`, `uniform(min,max,seed)`.
  - Noise: `noise1d/2d/3d(…, seed, frequency)`, documented as Improved Perlin.
  - Math: dist, map, norm, clamp, lerp, angle/vector helpers.
  - Colour conversions and `nameThatColor`.
  - Font helpers: fontExists, measureText, fontMetrics.
  - `versionLessThan`.
  - Path conics and `arcTo`/`conicTo` mirror Skia's SkPath API, which suggests Path is a thin wrapper over SkPath. [inference]
- **`ctx`** (context-module URL): [doc]
  - `index`, `count`, `positionX`/`positionY` (from the Duplicator, Connect Shape or Trails).
  - `layerId` and `attributeId`, which identify which consumer requested the value. One JS node can therefore return different values per consumer.
  - `saveObject`, `loadObject`, `hasObject`, `niceName`.
  - `transformationMatrix()` and `globalTransformationMatrix()`, which return the upstream matrices.
- **`def`** (https://cavalry.studio/docs/tech-info/scripting/deformer-module/): [doc]
  - `getRootMesh`/`setRootMesh`, `getPoints`/`setPoints`.
  - `getFalloffAtPoint(x, y)`, which combines Strength and connected falloffs, so user deformers get falloffs for free.
  - `getBoundingBox`, and depth-indexed mesh access, transforms and materials (`meshDepth`, `getMeshesAtDepth`, `setTransformAtDepthAtIndex`, …).
- **JS layers** (https://cavalry.studio/docs/nodes/general/javascript-layers/): [doc]
  - Utility, Shape, Deformer, Emitter and Modifier. Custom Distribution is also JS-based.
  - **User attributes are declared in the UI:** you press **+** and pick a type, and they become variables `n0`, `n1`, … which you can rename. Types: `double`, `double2`, `double3`, `int`, `int2`, `bool`, `string`, `color`, `pointData`, `assetId`, `layerId`.
  - Complex values are plain objects, such as `{r,g,b,a}` or `{x,y}`.
  - Mismatched connections auto-convert, but matching types are advised.
  - **Assets:** Text loads as a string, JSON as an object, CSV/Excel as columns with `rows`, `min` and `max`.
  - **Layer inputs** expose `position`, `rotation` and `scale` (use `rotation.z` for 2D), `mesh` (a cavalry.Mesh) and `hasInput`.
  - The expression "must return a value". The last expression is the result; examples end with `toCelsius(n0);`.
  - It runs **every frame**, so globals must use `var` rather than `let`/`const`, because re-running would otherwise fail on redeclaration. **This is a re-evaluated script body in a persistent global scope, not a function with an isolated scope.** [doc + inference]
  - Errors go to the JavaScript Console.
- **JavaScript Emitter** (https://cavalry.studio/docs/nodes/utilities/javascript-emitter/): [doc]
  - Experimental.
  - Globals: `time` (frame), `fps`, `lifespan`, and `particles` (an array you push `{position, speed, angle}` onto).
  - `cavalry.random(-15, 15, time, i)` is used for deterministic, time-seeded randomness.
- **JavaScript Shape** (https://cavalry.studio/docs/nodes/shapes/javascript-shape/): [doc]
  - The expression creates the shape, and "a mesh can be defined… using the Path Class".
  - Demo: Create > Demo Scenes > JavaScript > Heart Path.
  - **Copy as JavaScript** on any shape in the viewport.
  - The exact return contract is not documented on that page.
- **JavaScript Editor** (https://cavalry.studio/docs/user-interface/menus/window-menu/javascript-editor/): [doc]
  - Tabs that persist across sessions, not file-backed.
  - Run the whole tab or the selection.
  - A Snippet Panel with JSON import and export.
  - **Stallion** is a VS Code extension that sends scripts to Cavalry and "ships with Cavalry's Typescript definitions". Its transport is not documented.
- **Script UIs** (https://cavalry.studio/docs/tech-info/scripting/script-uis/): [doc]
  - `ui` widgets (Button, Slider, NumericField, ColorPicker, List, Draw, TabView, …) and `ui.show()`.
  - `.js` or `.jsc` (encoded) files in `AppData/Roaming/Cavalry/Scripts` are hot-loaded into the Scripts menu as dockable windows.
  - App callbacks: `onSelectionChanged`, `onAttrChanged`, `onLayerAdded`, `onCompChanged`. The docs warn against using Timers to detect scene changes.
- **Render scripts:** Setup, Pre-Render and Post-Render scripts per render-queue item (https://cavalry.studio/docs/user-interface/menus/window-menu/render-manager/). [doc]
- **Plugins** (https://cavalry.studio/docs/tech-info/third-party-plugins/): [doc]
  - Custom Shaders, Filters and JS layers "loaded as native Layers".
  - SuperTypes: `thirdPartyFilter`, `thirdPartyShader`, `thirdPartyJavaScript`, `thirdPartyJavaScriptShape`, `thirdPartyJavaScriptDeformer`.
  - Folder layout: `definitions.json` (attributes, UI order, icon, `author`), `strings.json` (nice names, tooltips), `layer.sksl` (or encoded `.skslc`), `setup.js`, `welcome.js`, and `versioning.js` (which runs on scene open and has `saveData`, i.e. a **migration hook**).
  - Attributes in the definition become shader uniforms automatically.
  - Child shaders and multi-pass filters are supported.
  - An SDK zip is offered. No C++ SDK is documented.

---

## 7. Effects: filters, shaders, blend modes, masks
- Effects = **Shaders** plus **Filters** (https://cavalry.studio/docs/nodes/effects/): [doc]
  - Shaders are added to a Shape's Fill and/or Stroke materials, and can be stacked and combined.
  - Filters alter pixels after shading. "Shaders are added to a Shape's materials before a Filter is applied."
- **Shaders:** Blend, Checkerboard, Color, Gradient, Image, Multi-Point Gradient, Noise, Shape to Shader, **SkSL**, SLA, Voronoi. A shader "can be connected to multiple Shapes" (https://cavalry.studio/docs/nodes/effects/shaders/). [doc]
- **SkSL Shader** (https://cavalry.studio/docs/nodes/effects/shaders/sksl-shader/): [doc]
  - Uses SkSL, "a variant of GLSL", and Shadertoy code ports "with some minor modifications".
  - Code goes in **Shader Code**. Uniforms are added with **+** and renamed to become variable names.
  - **No integer uniforms; use floats.**
  - Input shaders are sampled with `inputShader.eval(p)`.
  - The built-in `resolution` uniform is the size of the shape. There is no built-in `time`; you add a uniform and connect a Frame behaviour.
  - It has a blend mode.
  - **Export to Plugin** creates the `definitions.json` and `strings.json` scaffolding.
  - Older mirror pages called it beta or experimental and Pro-only (from the search snippet of docs.cavalry.scenegroup.co). [unverified on the current page]
- **SkSL Filter** exists (https://cavalry.studio/docs/nodes/effects/filters/sksl-filter/; listed on the filters index). Per the search snippet it doesn't accept integer uniforms. [not fetched in full]
- **Filters** (51), including blurs (Gaussian, Box, Directional, Zoom, Bilateral, Luminance, Background), Glow, Drop/Inner Shadow, Halftone, Pixel Sorting, Slit Scan, Chromatic Aberration, Curves, Levels, Gradient Map, Dithering, Grain, Ripple, Twist and Bulge.
  - Filters attach to *Shapes* through the Shape's **Filters** list. One filter can be shared by many shapes.
  - Adding filters makes the viewport show "a rasterised 'image'", which is anti-aliased.
  - Source: https://cavalry.studio/docs/nodes/effects/filters/ [doc]
- **Blend modes** (https://cavalry.studio/docs/nodes/general/blend-modes/): [doc]
  - Replace, Normal, Plus Lighter, Screen, Overlay, Darken, Lighten, Color Dodge/Burn, Hard/Soft Light, Difference, Exclusion, Multiply, Plus Darker, Hue, Saturation, Color, Luminosity, Alpha Add.
  - These match Skia's SkBlendMode set. [inference]
  - Alpha Add fixes seams between edge-to-edge shapes, but only when the background alpha is 0.
- **Masks** (https://cavalry.studio/docs/nodes/shapes/common-attributes/): [doc]
  - **Clipping Masks** are geometric ("use the outline of a shape rather than its colour"), with Union, Subtract and Intersect.
  - **Track Mattes** are image-based (Alpha or Alpha Inverted). A shape that has a track matte can't itself be a track matte.
- **Motion blur** (https://cavalry.studio/docs/nodes/general/motion-blur/): [doc]
  - Per shape: None, Full, or Transform Only (Fast). The comp must also have it enabled.
  - Transform Only uses sub-step samples and doesn't support deformers or path animation.
  - Simulations need a cache before motion blur works (Forge page).

---

## 8. Rendering and export
- **Render Manager** (https://cavalry.studio/docs/user-interface/menus/window-menu/render-manager/): [doc]
  - Formats:
    - Image sequences: PNG (8 or 16-bit), JPEG, WebP, APNG.
    - GIF (palette, dithering).
    - MP4 H.264, capped at 9,437,184 px.
    - QuickTime: MJPEG, Uncompressed 422, ProRes 422 HQ/422/LT/Proxy/4444/4444 XQ.
    - WebM: VP8, VP9, AV1.
    - **SVG**, as "a sequence of SVGs, not an animated SVG".
    - **Lottie** JSON.
    - Audio only: AAC, AIFF, WAV.
    - **Sprite Sheet** with JSON metadata.
  - Alpha: set comp Background Alpha to 0. The docs contradict themselves on WebM alpha.
  - Render Queue Items are saved with the scene and have Output, Format, Dynamic, Compositions, Scripts and Upload tabs.
  - **Dynamic Rendering**: Render Range iterates; **Dynamic Index** is fed to attributes and drives data-driven variants; Ensure Unique File Names.
  - Render Tokens and Upload presets.
- **Lottie export** (https://cavalry.studio/docs/user-interface/menus/window-menu/render-manager/lottie-export/): [doc]
  - Cavalry "will attempt to intelligently bake the shape animation".
  - Native without baking (if no deformers are connected): position, rotation, fill/stroke alpha, stroke width, trim, path animation, and Star primitives.
  - Supported but large: Deformers, Magic Easing on paths, most primitive animation, the Duplicator.
  - Baking modes: Automatic, Still, Animated, Nuclear.
  - Unsupported:
    - **All Filters**.
    - Noise, SkSL, Color and Shape-to-Shader shaders.
    - Sweep and conical gradients.
    - Colour-alpha (use the Alpha attribute instead).
    - Dash patterns, skew, Shape Opacity.
    - **Text** (exported as shapes).
    - **Looping curves**.
    - **Track mattes** (use clipping masks).
    - Masking a group.
  - Images need a `.json` plus an `images/` folder; image sequences aren't supported.
  - With a Starter licence, export is limited to the first selected layer ("Demo Mode") (file-menu URL).
- **File menu** (https://cavalry.studio/docs/user-interface/menus/file-menu/): [doc]
  - `.cv` scene, Import Reference (another `.cv` as a Reference), Import Scene (`.cv`/`.cvc`), Export Selected to `.cvc`, Export Lottie, Export as Project (with assets).
  - Export for Canva (`.cvb`), Render Current Frame to SVG.
- **Web Player** (https://cavalry.studio/docs/web-player/): [doc]
  - "A WebAssembly-based runtime for rendering and playing Cavalry animations (.cv)".
  - Requires WASM, WebGL 2 and ES modules. About 3 MB compressed.
  - "99% of features" supported.
  - **Unsupported:** audio, Image/Audio Smart Folders, **JavaScript Layers**, **Jsmath**.
  - API: `MakeWithPath`, `makeWebGLSurfaceFromElement`, `render`, `play`/`stop`/`isPlaying`, `tick` (which returns `frameChanged`). Attribute updates come via the Web Player API (https://cavalry.studio/docs/web-player/api/).
  - Status: **"On hold… currently unavailable"**. There is no state machine.
  - This is the closest analogue to "the document *is* the runtime format", which Lottie can't be. [inference]
  - Separately there is a desktop **Cavalry Player** app (https://cavalry.studio/docs/applications/cavalry-player/; not fetched).
- **What export loses** (synthesis of the pages above):
  - Lottie loses filters, procedural shaders, text editability, looping curves and track mattes, and bakes procedural motion into per-frame data.
  - SVG export is static frames.
  - The Web Player loses JS layers and audio.
  - So **procedural or JS logic does not survive outside Cavalry except via the WASM player, and JS doesn't survive even there.** [inference]

---

## 9. File format
- `.cv` scenes are **JSON**. Preferences > Save offers **Pretty** (4-space), **Compact** (1-space) and **One Line**. Pretty-printers can reformat the smaller variants (https://cavalry.studio/docs/user-interface/menus/window-menu/preferences/, https://cavalry.studio/docs/user-interface/menus/file-menu/). [doc]
- Related formats: `.cvc` (selected layers or components), `.cvb` (Canva package), `.sdcache` (physics cache), `.jsc`/`.skslc` (encoded scripts and shaders). The Web Player requires a file version ≥ `1.0.55`, which shows a scene-format version field exists (https://cavalry.studio/docs/web-player/). [doc]
- `api.serialise(layers, includeInputConnections)` produces "save-file format" JSON for a subset of layers, and `deserialise` reverses it (api-module URL). Copy/paste and component export probably share this serialiser. [doc; inference]
- **The schema is not documented.** From the API's ID and path scheme, the file likely stores layers keyed by `type#n` IDs, with attribute values, connections as (fromLayer.attr → toLayer.attr) pairs, keyframes as their own objects (`keyframe#3`), and UI state such as the Dependency Graph layout and render queue items. All of that is inference except that graph layout and RQIs are "saved with the Scene" ([doc], dependency-graph and render-manager URLs).
- Plugins carry a `versioning.js` migration hook, and the Oscillator pre-2.4 legacy shows that node versioning is a real concern (third-party plugins page; oscillator page). [doc]

---

## 10. Lessons for our app (TS, JS-first, one document model)

### Adopt
1. **"Layer list UI, dataflow graph engine."** Keep one document. Every procedural thing (behaviour, utility, distribution, falloff, JS node, effect) is a *node* that also has a row in the layer list. The node graph is a *view* that you can edit, not a second document. Drawable vs non-drawable differs only in the eye vs checkmark toggle. **Render visibility ≠ evaluation**: hidden inputs still compute.
2. **One input per scalar attribute, many outputs; list attributes are explicit multi-input.**
   - This makes "what drives this value?" a single answer, which is good for UI, undo and serialisation.
   - Use typed `InputList<T>` for Input Shapes, Deformers, Filters and Falloffs.
   - Make the replace/overwrite rule explicit. Cavalry silently drops keyframes when you connect over them; instead, keep the keyframes on a disabled `keyframes` driver so the operation can be undone and the curve kept.
3. **Attribute-centric graph growth.** Put "Add Behaviour / Utility / Math / JS / Array" on every attribute's context menu. Each one creates a node and wires its output in, with "Duplicate and Replace" and "Control with Null" alongside. This is the main UX lesson: users build graphs without ever opening a node canvas.
4. **Context / evaluation-context stack.** Evaluation is pull-based: `evaluate(attr, ctx)`, where `ctx = { time, index, count, position, depthStack[], requester:{layerId, attrId}, seed }`.
   - Replicators (Duplicator, Connect, Trails, particle distributions) re-evaluate upstream once per instance with a pushed frame.
   - An `IndexContext(depth)` node reads the stack.
   - Per-node `useIndexContext` / `usePositionContext` / `useLayerAsSeed` flags decide which context fields affect the result.
   - Stagger and time-offset work by modifying `ctx.time` for upstream evaluation, which is what makes per-instance time offsets cheap and elegant.
5. **Time is an input.** Noise, Oscillator, Emitter and so on default-connect `time` to comp time but can be rewired, for example to keyframes or a remap. Do the same: a `timeInput` with a default link to `comp.time`.
6. **Behaviours = Strength × Graph × Falloff stack**, all with the same common contract.
   - A falloff stack with layer modes (add, min, max, minus, multiply, screen, overlay) is a reusable "mask for numbers".
   - Expose `getFalloffAtPoint` to user JS deformers, as `def.getFalloffAtPoint` does.
   - The same behaviour works as a *value driver* and as a *deformer*, through the Deformers list.
7. **Generators as polymorphic sub-objects:**
   - Basic Shape owns a swappable `generator` (rect, ellipse, star, …). Text owns a String Generator. Distributions are swappable types.
   - Generators are hidden by default and can be revealed as full nodes.
   - In TS: `generator: { type: 'star', params: {...} }`, with a registry keyed by `type`.
8. **Attribute expressions on connections:** a small, sandboxed, non-JS math language (Cavalry uses ExprTk) as a post-transform of a link (`value * 2`, `clamp`). This is cheap, serialisable, runs in workers and on export, and avoids the cost of the full JS engine.
9. **Keyframe system details worth copying:**
   - Interpolation modes Plateau, Clamped, Auto-Bézier and Stepped Next.
   - Angle and weight locking.
   - Pre/post loop modes (loop, loop with offset, oscillate, with limits).
   - **Keyframe Layers** (additive or overwrite, with animatable strength).
   - "Magic easing" as parametric easing between keys, with custom expressions, following the Web Animations / CSS easing definitions.
   - **Bake** any driver to keys.
10. **JS node design:**
    - Typed user attributes declared in a UI or manifest become variables.
    - Assets (JSON, CSV, text) are first-class inputs.
    - A `ctx` gives index, count, position, requester and transforms.
    - Ship a rich **geometry stdlib**: Path with booleans, offset, resample and parametric queries; Mesh with child meshes and materials; seeded noise and random.
    - Keep a **plugin manifest** (definitions + strings + code + a `versioning.js` migration hook) so user nodes become "native" library nodes.
    - Expose **SkSL-like shader nodes** with auto-uniforms from declared attributes and a built-in `resolution`.
11. **Two separate scripting surfaces:** *evaluated* nodes are pure-ish and sandboxed, with no scene mutation. *Editor/automation* scripts use the `api` to mutate the scene through commands, so they get undo. This split is right, and it maps to "node runtime" vs "plugin/automation API".
12. **Data-driven rendering:** Dynamic Index drives render variants, with pre/post render hooks. Also serialise and deserialise any layer subset as JSON for copy/paste, components and templates.
13. **Promote/expose attributes:** use Components with a custom Control tab, plus a scene-level Control Centre for templating, embedding and the web runtime.

### Avoid or improve
1. **Script-body-in-persistent-global-scope.** Cavalry needs `var`, not `let`, because the body is re-run every frame. Instead, compile user code once as a *module* exporting `evaluate(inputs, ctx)` (and optional `init`/`dispose`). That gives an isolated scope, is cache-friendly and allows hot reload.
2. **Unnamed engine, no modules.** Cavalry documents neither an engine nor ES modules, and `load()` "is not a module loader". We are JS-first in the browser, so use real ESM:
   - Import maps.
   - A vetted package allowlist, or bundling via esbuild-wasm.
   - TypeScript types (Stallion ships TS definitions, which shows the demand).
   - Sandbox user nodes in a Worker, an iframe realm or a QuickJS-wasm path so they are deterministic and killable.
3. **JS that doesn't survive export.** In Cavalry, JS layers are unsupported in the Web Player, and Lottie bakes or drops procedural content. Our advantage is that the browser *is* the runtime, so the exported player can run the same TS evaluator and the same user JS. Design the evaluator to be headless from day one, with no DOM or UI dependencies.
4. **Stateful solvers via `saveObject` with undefined scrub semantics.** For Spring, particles and physics, define it explicitly: `StatefulNode { initialState, step(state, dt, inputs) }`, with a simulation cache keyed by (node, inputs-hash, frame). Re-simulate from the nearest cached frame when scrubbing. Make "cache to file" or "bake" explicit as Forge does with `.sdcache` and Cache Offset. Treat the simulation start frame and pre-roll as fields.
5. **Destructive connect-over-keyframes.** See Adopt 2.
6. **Silent type auto-conversion.** Cavalry auto-converts JS-attribute mismatches. Prefer explicit, visible converter nodes or link adapters, but allow implicit *widening* (int → float, scalar → vec splat).
7. **Engine-specific shader limits.** "No int uniforms" is a Skia runtime-effect quirk. If we target WebGL2/WebGPU, use WGSL or GLSL directly, or adopt SkSL through CanvasKit only if Skia is our renderer.
8. **Hidden behaviour/target relationships in the tree.** The docs don't show connected behaviours nested under their targets. Offer an optional "show drivers under the driven layer" view, an inline mini-graph on hover, and "reveal upstream" commands.
9. **Exposure rules.** Cavalry can't promote a single channel such as `position.x` and needs a Value node workaround. Make every channel promotable.

### Mapping to our TS document model
```ts
type Id = string; // stable UUID; plus human handle like "duplicator#1" for scripts

type Driver<T> =
  | { kind: 'constant'; value: T }
  | { kind: 'keyframes'; track: KeyTrack<T>; layers?: KeyLayer<T>[];            // Keyframe Layers (add/overwrite, strength)
      preInfinity?: Loop; postInfinity?: Loop }
  | { kind: 'expression'; src: string; lang: 'expr' }                             // ExprTk-like, sandboxed, no JS
  | { kind: 'link'; from: { node: Id; port: string }; post?: { src: string } }    // one input per attribute; optional attribute-expression
  | { kind: 'graph-output'; node: Id; port: string };                              // output of a behaviour/utility/JS node (Cavalry's `layer.id`)
// For `link` and `graph-output`, keep the replaced keyframes (`shadowed?: Driver<T>`) so undo and toggling don't lose data.

interface Param<T> { type: ParamType; driver: Driver<T>; meta?: { min?: number; max?: number; step?: number; label?: string } }
interface ListParam<T> { type: ParamType; items: Driver<T>[] }                      // Input Lists (shapes, deformers, filters, falloffs)

interface Node {                                                                     // every row in the layer list
  id: Id; type: string; version: number;                                            // version → migrations (cf. versioning.js / legacy Oscillator)
  name: string; parent?: Id; children: Id[];                                         // tree = organisation + transform inheritance (drawables)
  drawable: boolean; visible: boolean; enabled: boolean;                             // eye vs checkmark; visibility ≠ evaluation
  clip?: { in: number; out: number };                                                // for behaviours: active range
  params: Record<string, Param<any> | ListParam<any>>;
  generator?: { type: string; params: Record<string, Param<any>> };                 // Basic Shape / Text / Distribution sub-object
  contextFlags?: { useIndex?: boolean; usePosition?: boolean; layerAsSeed?: boolean };
  timeInput?: Param<number>;                                                         // default link to comp.time
}

interface EvalCtx {                                                                   // Cavalry "Context"
  time: number; fps: number;
  stack: { index: number; count: number; position?: Vec2; timeOffset?: number }[]; // nested replicators; IndexContext(depth) reads it
  requester?: { node: Id; attr: string };                                            // ctx.layerId / ctx.attributeId
  seed: number;
}
// evaluate(node, port, ctx) — pull-based, memoised on (node, port, ctx-hash, time); replicators push stack frames.
```
- Behaviours compile to `graph-output` drivers whose node holds `strength`, a `graph` (a curve) and `falloffs: ListParam<FalloffRef>` with per-item blend mode.
- Effects are `ListParam`s on a shape's `fill.shaders`, `stroke.shaders` and `filters`, so they are shareable nodes.
- Scene file is JSON, with a top-level `formatVersion`, `nodes`, `compositions` (with pre-comp refs), `assets`, `renderQueue` and `ui` (graph layout). Same as Cavalry, but with a published schema.

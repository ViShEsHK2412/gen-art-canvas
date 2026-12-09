# W. What a 2D generative-art editor can learn from game-engine editors (Unity, with Godot and Unreal)

*Research note, 2026-12-09. Input for [15](../15-how-everything-connects.md), [16](../16-drawing-tools-and-phases.md) and [17](../17-modifiers-presets-style.md). No app code. Facts carry a source. **INFERENCE** marks my own reasoning. Phases are the 9 phases of 16 §5 as amended by 17 §6.*

*Rule applied (user, this session): for each topic, pick one best option. Prefer mature, proven work over building our own, and record its maturity. Godot's MIT code and mature JS libraries count as reuse. Unity and Unreal are ideas only.*

---

## 0. Licences (verified 2026-12-09)

| Source | Licence | Checked where | What we may take |
|---|---|---|---|
| Unity Editor and engine C# source (`Unity-Technologies/UnityCsReference`) | Unity **Reference-Only** License | `LICENSE.md` in the repo points to unity3d.com/legal/licenses/Unity_Reference_Only_License | **Ideas only** |
| Unity Graphics repo (VFX Graph, Shader Graph, URP: `Unity-Technologies/Graphics`) | **Unity Companion License (UCL)** | Root `LICENSE.md`, `Packages/com.unity.visualeffectgraph/LICENSE.md`, `Packages/com.unity.shadergraph/LICENSE.md` | **Ideas only.** UCL §1 says use is allowed only "in connection with the authoring and/or distribution of applications … under a valid Unity … Engine License". It is not OSI-approved, and a browser app is not Unity content. |
| Unity Splines package (`com.unity.splines`) | UCL ("Splines copyright © 2024 Unity Technologies ApS") | docs.unity3d.com/Packages/com.unity.splines@2.8/license/LICENSE.html | **Ideas only** (it is not open, despite being readable) |
| Unity 2D Tilemap Extras (Rule Tile, `Unity-Technologies/2d-extras`) | UCL | Repo `LICENSE.md` | **Ideas only** |
| Unreal Engine (Niagara, PCG) | Epic source-available EULA | (known terms; source is behind a GitHub account link) | **Ideas only** |
| Houdini Engine | SideFX proprietary | — | **Ideas only** |
| **Godot** (`godotengine/godot`) | **MIT** (Expat) | `LICENSE.txt` at master | **Code reuse allowed** with the copyright notice. `scene/animation/easing_equations.h` is also MIT (Robert Penner, 2001; `COPYRIGHT.txt` says "License: Expat"). |

---

## 1. Summary table

| Feature | Engine | What it does | Our plan now | Verdict and phase |
|---|---|---|---|---|
| Context pipeline Spawn → Initialize → Update → Output, with stacked blocks | Unity VFX Graph | One system is 4 stages. Each stage is an ordered stack of one-job blocks. | A particles generator in Phase 8. GpuSim `ParticlesGPU` in P4. No stage model. | **Adapt.** Particles = 3 stage stacks (born, each frame, draw), each a modifier-like chip list. Phase 8 |
| Fixed capacity, attributes kept in GPU buffers | VFX Graph, Godot GPUParticles2D | Buffers are allocated once (`capacity`, `amount`), so there is no allocation per frame | P4 has a vertex-pull Mesh | **Adopt.** Phase 8 |
| Same settings on CPU and GPU | Godot CPUParticles2D / GPUParticles2D | One parameter set with two back ends, plus "Convert to CPUParticles" | P4 has a CPU fallback "where feasible" | **Adopt** (our worker CPU path = export and fallback). Phase 8 |
| Material settings generate the shader; enabled features form a key; the compiled shader is cached | Godot ParticleProcessMaterial | Only the enabled features get compiled | 17 §4: effects written once as GLSL | **Adopt (port the pattern).** Phases 4, 6 and 8 |
| Per-copy behaviours computed on the GPU from seed and time | VFX Graph attributes (INFERENCE as applied to us) | No CPU work per particle | 16 §8: 5,000 animated copies at 60 fps | **Adapt.** Compile simple drivers to GLSL. Phases 4–5 |
| GPU events (on die, on rate) and strips/trails | VFX Graph, Godot sub-emitters and trails | Particles spawn particles; ribbons | Not planned | **Skip now.** Trails via Feedback block 10. Phase 9+ |
| Point cache / emission points from a shape or texture | VFX pcache, Godot emission mask | Bake a shape into points with attributes, then emit from them | W1: particles from text | **Adopt.** Phase 8 |
| Property Binders | VFX Graph | Bind scene values to exposed properties | Link driver | **Already ours** (Link). — |
| Scratch Pad modules and Data Interfaces | Unreal Niagara | Write a module inline; typed access to curves, meshes and splines | Code modifier; references | **Confirms the plan.** Phase 7 |
| Blackboard (exposed properties), sub-graphs, a preview on every node, keywords | Unity Shader Graph, Godot VisualShader | Promoted params; one shader compiled from the graph | 15 §13 node previews; generators open as sub-graphs | **Adapt** the blackboard as "Exposed Params" of a generator or preset. **Skip** a user shader graph. Phase 7 |
| Track types: value, bezier, method/signal, audio, nested animation | Godot AnimationPlayer, Unity Timeline | One timeline for every kind of time event | Keys on Params only | **Adopt** markers and signal track (Phase 5) and audio track (Phase 9). **Skip** nested timelines for now |
| RESET track / capture mode | Godot AnimationPlayer | Base pose kept; animation starts from the current value | 15 §4: base value kept under keys | **Already ours.** — |
| Reusable clips and AnimationLibrary | Unity, Godot | An animation as an asset, applied to many targets | None | **Adapt** ("Save motion as preset"). Phase 9 |
| Tween transition × ease table | Godot Tween | 12 transitions × 4 ease types | Easing on keys | **Port** `easing_equations.h`. Phase 5 |
| Cinemachine procedural camera | Unity | Follow, noise and blends between cameras | None | **Skip** (personal scope). Maybe a "View" object later |
| Curve2D adaptive tessellation, arc-length baking, closest offset | Godot | Angle-tolerance subdivision; even-length samples; `sample_baked_with_rotation` | bezier-js, Paper | **Port** (for Along path and Path offset). Phase 4 |
| Line2D joints, caps, width curve, gradient, tile/stretch texture | Godot LineBuilder | Triangle-strip stroke builder | Style compile step (17 §3) | **Port the rules** (sharp limit → bevel; round precision; UV modes). Phase 6 |
| Sprite Shape (fill plus tiled edge sprites by angle) | Unity | Edge art chosen by the segment's angle | Not planned | **Adapt** as a "Pattern along path" style item. Phase 6+ |
| Rule Tile | Unity 2d-extras | Neighbour rules pick the tile | Not planned | **Adapt** later as a Truchet/Wang modifier. Phase 7+ |
| Inspector attributes ([Range], [Header], drawers) / Godot `@export` hints | Unity, Godot | Metadata on a value chooses its editor | Code `params` declarations | **Adopt Godot's hint vocabulary.** Phase 1 |
| Handles API (`Handles.PositionHandle` returns a new value) | Unity | Immediate-mode handles that edit a value through Undo | 15 §5: handles bound to Params | **Adopt** the shape of the API. Phase 2 |
| Prefab variants and per-property overrides (bold plus blue bar, Apply/Revert) | Unity | Instances with sparse overrides | Per-copy overrides (Phase 9), references | **Adopt the UX.** Phase 9 |
| ScriptableObject / Godot Resource | Unity, Godot | Shared data asset used by many objects | Palettes, presets | **Adapt** (palette, gradient and curve as shared assets). Phase 5 |
| Undo merge modes (`MERGE_ENDS`) | Godot UndoRedo | One undo step per gesture | "Undo per gesture" (Phase 1) | **Port the idea.** Phase 1 |
| Play mode versus edit mode | Unity | Changes in play mode are discarded | Always live | **Skip.** Play must never discard edits |
| `@tool` / `[ExecuteAlways]` scripts | Godot, Unity | Code runs in the editor | Sketches always run | **Already ours.** — |
| PCG graph (points carry density and attributes; sample → filter → spawn) | Unreal | Procedural scatter on a point set | Scatter modifiers; copies with identity | **Adopt the point-set model.** Phase 4 (scatter) and Phase 7 (scatter onto) |
| Houdini Digital Assets (promoted params) | Houdini Engine | A graph packaged with a few exposed knobs | Presets, generators | **Same as Blackboard row.** Phase 7 |

---

## 2. Details

### 2.1 GPU particles: VFX Graph, Niagara, Godot

**Unity VFX Graph.** ([Graph logic](https://docs.unity3d.com/Packages/com.unity.visualeffectgraph@17.0/manual/GraphLogicAndPhilosophy.html), [Attributes](https://docs.unity3d.com/Packages/com.unity.visualeffectgraph@17.0/manual/Attributes.html), [Events](https://docs.unity3d.com/Packages/com.unity.visualeffectgraph@17.0/manual/Events.html), [Point cache](https://docs.unity3d.com/Packages/com.unity.visualeffectgraph@17.0/manual/point-cache-in-vfx-graph.html), [Property Binders](https://docs.unity3d.com/Packages/com.unity.visualeffectgraph@17.0/manual/PropertyBinders.html))
- **Contexts.** Spawn "computes the amount of particles to spawn". Initialize runs once per new particle. Update runs every frame on all particles. Output sets shape and draw. Blocks are stacked in each context, "every Block is in charge of one operation", and run top to bottom.
- **Attributes.** Named per-particle values (position, velocity, color, size, age, lifetime, seed, and custom ones). They live in GPU buffers.
- **Scale.** Unity markets "millions of particles" running on the GPU ([unity.com/visual-effect-graph](https://unity.com/visual-effect-graph)). The scale comes from three things:
  1. Simulation runs in compute shaders.
  2. Each system has a fixed **capacity** allocated up front.
  3. Rendering is instanced from the same buffers, so particle data never returns to the CPU.

  The point about rendering from the same buffers is INFERENCE from the architecture; the docs state capacity and GPU simulation.
- **GPU Events.** "Trigger Event On Die / Rate / Always" spawn particles in a child system directly on the GPU. Strips are ribbons whose particles are linked by index. A known capacity bug with GPU events plus strips (UUM-72015) shows that these interact in tricky ways.
- **Point cache (`.pcache`).** Points baked from a mesh or texture, each with attributes, used for emission. This is exactly "emit from text" for us.
- **Property Binders.** Bind scene values (a transform, a light, audio) to exposed properties. This is our **Link** driver.

**Unreal Niagara.** ([overview](https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-niagara-effects-for-unreal-engine), [Scratch Pad](https://dev.epicgames.com/documentation/en-us/unreal-engine/scratch-pad-modules-in-niagara-effects-for-unreal-engine))
- **Same stage idea.** System and Emitter stages (Spawn, Update), each a stack of **modules**.
- **Scratch Pad.** Lets you author a module inline, in the asset that uses it. This confirms our "Code modifier with the same contract as built-ins" (15 §6).
- **Data Interfaces.** Typed read access to curves, meshes, splines, textures and audio. This confirms our reference inputs (15 rule 4).

**Godot GPUParticles2D and ParticleProcessMaterial.** MIT. ([docs](https://docs.godotengine.org/en/stable/tutorials/2d/particle_systems_2d.html), [class](https://docs.godotengine.org/en/stable/classes/class_particleprocessmaterial.html))
- **Shader generation.** `scene/resources/particle_process_material.cpp` turns the material's settings into particle shader code in `_update_shader()`. It computes a `MaterialKey` (`_compute_key()`) from which features are on, and caches the generated shader in a static `shader_map` keyed by that key. Twenty materials with the same features share one shader, and turning a feature off removes its code.
- **Particle record.** `servers/rendering/renderer_rd/shaders/particles.glsl` defines `struct ParticleData` (transform, velocity, flags, color, custom, `userdata1..6`), emission flags (`EMISSION_FLAG_HAS_POSITION/ROTATION_SCALE/VELOCITY/COLOR/CUSTOM`) and collider types that include `COLLIDER_TYPE_2D_SDF`.
- **Godot stays approachable.** The material has one flat list of settings: emission shape (including points from a texture mask), direction, spread, gravity, orbit, damping, scale/colour over life as curves and gradients, turbulence (noise strength, scale and speed, influence over life), collision and sub-emitter. Users who outgrow it write a `shader_type particles` with `start()` and `process()`.
- **CPUParticles2D** mirrors the same settings on the CPU, and the editor can convert between the two.
- **Preprocess and `fixed_fps`.** Godot particles can pre-simulate and run at a fixed tick. VFX Graph has prewarm.

**What maps to us.**
- **Particles (Phase 8).** Use Godot's model, not VFX Graph's free graph. Particles are one Generator object with three chip stacks: *Born* (emit from shape, text points, rate, burst), *Each frame* (forces: gravity, noise/turbulence, attract to a reference, drag, collide with a reference shape's SDF) and *Draw* (shape, size and colour over life).
  - Every setting is a Param, so drivers work on it.
  - Feature toggles produce a key, and the key selects a cached GLSL program (the Godot `shader_map` pattern).
  - The same settings run in the CPU worker for export, small counts and the fallback (the CPU/GPU pair pattern).
- **Determinism.** Neither engine needs scrubbing; we do (exact export). Keep P4's rule: simulate at a fixed dt from frame 0, with a checkpoint ring for scrubbing. Godot's `fixed_fps` plus preprocess is the closest prior art. INFERENCE: GPU float results differ across GPUs, so the video export should use the same machine and back end as the preview, or the CPU path.
- **"Many animated copies on the GPU" (16 §8).** This is *not* a particle sim. It is instanced drawing, Godot `MultiMesh` style ([using_multimesh](https://docs.godotengine.org/en/stable/tutorials/performance/using_multimesh.html)): one buffer of per-instance transform, colour and custom data. The VFX Graph lesson is to **compute per-copy attributes on the GPU from (copy index, seed, t)**.
  - Behaviours such as Oscillate, Noise, Random per copy, Gradient across copies and Stagger are pure functions of those three inputs, so each can be a short GLSL function.
  - The evaluator sends the base copies once; the vertex shader adds the driver result every frame; the CPU does nothing per frame. (INFERENCE; this is the key design decision for the 5,000-copies benchmark.)
  - Drivers that are not pure (code drivers, links into non-GPU values) fall back to CPU evaluation and a buffer upload.

### 2.2 Shader Graph and Godot visual shaders

**Unity Shader Graph.** ([Blackboard](https://docs.unity3d.com/Packages/com.unity.shadergraph@17.0/manual/Blackboard.html), [Sub Graph](https://docs.unity3d.com/Packages/com.unity.shadergraph@17.0/manual/Sub-graph.html), [Keywords](https://docs.unity3d.com/Packages/com.unity.shadergraph@17.0/manual/Keywords.html))
- The **Blackboard** lists the graph's properties and keywords. Properties marked *Exposed* appear in the material inspector; others are internal.
- **Sub Graphs** package a graph as one node with its own blackboard as inputs.
- **Every node shows a preview**, and the whole graph compiles to one shader.
- **Keywords** create shader *variants* (one compiled program per combination). The official docs warn about variant counts.

**Godot VisualShader** (MIT, `modules/visual_shader/visual_shader.cpp`):
- `_update_shader()` walks the graph and emits one shader through `_write_node()`.
- `generate_preview_shader(type, node, port, …)` builds a **separate small shader that ends at one node's port**. That is how per-node previews work without a second engine.

**For our 10 effect blocks (17 §4).**
- Pick hand-written GLSL blocks, not a user shader graph.
- Every block Param is a **uniform**, never a constant baked into the shader text. Dragging a slider or keying a value then never recompiles.
- Only on/off feature switches change the program, through a key and a cached program (Godot's `shader_map`). Keep keys to a few booleans per block; Unity's variant explosion is the warning.
- A chain of effect blocks on one object could later be fused into one pass by concatenating snippets the way `_write_node` does. Start with one pass per block on ping-pong render textures, which is simpler and good enough for a personal tool (INFERENCE).

**Blackboard = our Params?**
- Partly. The document-level equivalent is "**Exposed Params**" of a Generator or preset: a short list of Params promoted to the object's top inspector section and the preset card.
- This is also Houdini Digital Assets' promoted parameters, VFX Graph exposed properties and Godot `@export`.
- It solves 17 §2's "presets feel bad" problem: a preset shows 3–6 promoted knobs, not 40 raw Params. Phase 7, with the first use in Phase 4 presets.

### 2.3 Timeline and animation

**Unity Timeline** ([manual](https://docs.unity3d.com/Packages/com.unity.timeline@1.8/manual/index.html), [Signals](https://docs.unity3d.com/Packages/com.unity.timeline@1.8/manual/wf-signals.html), [Playables](https://docs.unity3d.com/Manual/Playables.html))
- **Track types:** Activation, Animation, Audio, Control (drives a nested Timeline or a particle system in sync), Signal, and custom Playable tracks.
- **Clips** are reusable assets placed on tracks. They can be trimmed, looped and blended with ease-in/out overlaps.
- **Track groups** fold related tracks.
- **Markers and Signals** fire named events at a time, handled by a Signal Receiver.
- **Playables** is the runtime graph that mixes these.
- **Animator** (state machines) and **Cinemachine** ([docs](https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/manual/index.html): virtual cameras with follow, look-at, noise profiles and blends) sit beside Timeline.

**Godot AnimationPlayer** ([AnimationTree](https://docs.godotengine.org/en/stable/tutorials/animation/animation_tree.html), [Tween](https://docs.godotengine.org/en/stable/classes/class_tween.html); code `scene/animation/animation_player.cpp`, `scene/resources/animation.cpp`, tests `tests/scene/test_animation.cpp`)
- **Track types:** Value (any property), Bezier (per-key tangents), Method Call, Audio Playback, Animation Playback (nested), plus 3D ones.
- **Value-track update modes:** Continuous, Discrete or **Capture** (blend from the current value into the first key).
- **A `RESET` animation** stores the base pose.
- **Animations live in `AnimationLibrary` resources** and are reusable across players.
- **Tween** is code-driven animation with a 12 × 4 table of transitions (Linear, Sine, Quint, Quart, Quad, Expo, Elastic, Cubic, Circ, Bounce, Back, Spring) × ease (In, Out, InOut, OutIn), implemented in `scene/animation/easing_equations.h` (Penner, MIT).

**Compared with ours** (keys and drivers on Params, tracks keyed by Param path, 15 §4):
- **We already have** the base pose under keys and per-channel tracks.
- **We lack:**
  - **Markers and a signal track.** "At 3.2 s: burst 200 particles / re-seed / switch palette." A marker fires a named event that a Param's driver or a particle Born stack can listen to. Cheap, and high value for generative work. Phase 5.
  - **Audio track.** Place an audio file and see the waveform. Its amplitude is also available as a driver source (P3 live inputs already plans audio analysis; this is the offline, exact-export version). Phase 9.
  - **Reusable clips.** "Save this object's motion as a preset" and re-apply it to another object with a time offset. That is Godot's AnimationLibrary in our terms. Phase 9.
  - **Track groups.** Group tracks by object; the tree already implies this. Phase 5, small.
- **Skip** nested timelines (Control track), the Animator, AnimationTree state machines and Cinemachine. Game-runtime concerns; personal scope.

### 2.4 Splines and 2D tools

**Unity Splines** ([manual](https://docs.unity3d.com/Packages/com.unity.splines@2.8/manual/index.html)). Knots with tangent modes (auto/linear/mirrored/continuous/broken), SplineContainer, SplineInstantiate (copies along a spline), SplineExtrude, and per-knot **data** (`SplineData<T>`: values keyed by distance along the spline, used for width and roll). UCL, so **ideas only**. The idea worth taking is `SplineData<T>`: **Params that vary along a path**, keyed by distance. That is our "width profile" (17 §3) generalised to any per-copy value in Along path. Phase 4.

**Sprite Shape** ([manual](https://docs.unity3d.com/Packages/com.unity.2d.spriteshape@10.0/manual/index.html)) fills a closed spline with a tiled texture and dresses edges with sprites chosen by **edge angle ranges** (top, sides, bottom), plus corner sprites. Adapt as a style item "pattern along path, chosen by angle": a stroke that repeats a referenced shape and picks among variants by segment angle. It is a nice generative-border tool. Phase 6 or later.

**2D Animation** (bones, skinning, sprite swap): **skip**, game-character tooling.

**Tilemaps and Rule Tile** ([Rule Tile](https://docs.unity3d.com/Packages/com.unity.2d.tilemap.extras@4.0/manual/RuleTile.html), UCL): each tile carries neighbour rules (this / not this / any for 8 neighbours, with rotation and mirror). Adapt as a **"Tile by neighbours" modifier** on a Repeat grid: it picks one of N referenced shapes per cell from a rule table, which covers Truchet, Wang tiles and maze walls. Phase 7 or later.

**2D Lights:** skip; our glow, shadow and blend blocks cover the look.

**Godot Path2D, Curve2D, Line2D and Polygon2D** (MIT; [Curve2D](https://docs.godotengine.org/en/stable/classes/class_curve2d.html), [Line2D](https://docs.godotengine.org/en/stable/classes/class_line2d.html)):
- **`scene/resources/curve.cpp`:**
  - `Curve2D::tessellate(max_stages, tolerance_degrees)` uses `_bake_segment2d`. It is recursive midpoint subdivision that keeps a midpoint only when the turn angle exceeds the tolerance (`dp < cos(tol)`). Straight runs stay sparse and bends get dense.
  - `tessellate_even_length()` and `_bake()` produce an arc-length table at `bake_interval`.
  - `sample_baked_with_rotation()` returns a position plus tangent frame at a distance.
  - `get_closest_offset()` returns the distance along the curve nearest a point.
  - Tests: `tests/scene/test_curve_2d.cpp`, `test_path_2d.cpp`, `test_path_follow_2d.cpp`.
- **`scene/2d/line_builder.cpp`.** Builds a triangle strip with:
  - joint modes Sharp, Bevel and Round, where **Sharp falls back to Bevel when the miter exceeds `sharp_limit`** (default 2) and Round uses `round_precision` (8);
  - caps None, Box and Round;
  - a width curve (`width_factor` sampled along the length);
  - a colour gradient along the length;
  - texture modes None, Tile and Stretch, which give UVs along the length.
- **Polygon2D:** a textured polygon with internal vertices and UVs. Little for us.

### 2.5 Editor UX

**Inspector metadata.** Unity [`[Range]`](https://docs.unity3d.com/ScriptReference/RangeAttribute.html), `[Header]`, `[Tooltip]`, `[Min]`, and custom [`PropertyDrawer`](https://docs.unity3d.com/ScriptReference/PropertyDrawer.html)s. Godot [`@export` annotations](https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_exports.html): `@export_range(min, max, step, "or_greater", "or_less", "exp", "radians_as_degrees", "suffix:px")`, `@export_enum`, `@export_exp_easing`, `@export_color_no_alpha`, `@export_group` / `@export_subgroup`, `@export_category`; the enum is `PropertyHint` in `core/object/property_info.h` (`PROPERTY_HINT_RANGE`, `PROPERTY_HINT_EXP_EASING`, `PROPERTY_HINT_LINK` …).
- **Pick Godot's vocabulary for Param metadata.** It is one compact, battle-tested schema:
  - `range {min, max, step, softMax (or_greater), exp, unit/suffix, angle}`;
  - `enum`;
  - `easing`;
  - `color {alpha}`;
  - `group / subgroup` (our More folding);
  - `link` (Godot's chain icon locks x and y together).
- "or_greater" is the key detail: the slider range is a *soft* range and typing beyond it is allowed. Generative artists hit slider ceilings constantly. Phase 1 (Param schema), used by code `params` declarations.

**Handles.**
- **Unity.** [`Handles.PositionHandle(pos, rot)`](https://docs.unity3d.com/ScriptReference/Handles.PositionHandle.html) is immediate mode: it is called every repaint, returns the possibly changed value, and the caller writes it back inside `EditorGUI.BeginChangeCheck` / `Undo.RecordObject`.
- **Godot.** `_draw_handles`/gizmo plugins, and `@tool` scripts with `EditorPlugin._forward_canvas_draw_over_viewport`.
- **Adopt Unity's shape.** A modifier declares handles as `handles(params, ctx) → [{kind: 'point'|'distance'|'angle'|'radius', param, at}]`. The canvas draws them, and dragging writes the Param through one op. Built-in and code modifiers declare handles the same way, which keeps 15 §13's "canvas handle" row uniform. Phase 2 (transform), Phase 4 (modifier handles).

**Prefabs and variants.** ([Prefab Variants](https://docs.unity3d.com/Manual/PrefabVariants.html))
- An instance stores only overridden properties.
- The inspector shows overrides **in bold with a blue bar in the margin**, and per-property right-click offers *Apply to Prefab* or *Revert*. The Overrides dropdown lists all overrides.
- A variant is a prefab based on another prefab with its own overrides, and edits to the base flow through.
- Godot has *inherited scenes* and *Editable Children* (`scene/resources/packed_scene.cpp`).
- **Adopt the UX for per-copy overrides** (Phase 9): a margin bar on overridden Params, plus Revert, Revert all, and an "N overrides" list. "Apply to source" is the inverse of our sparse override. Variants map to "Duplicate preset as variant".

**ScriptableObject / Godot Resource.** Shared data assets referenced by many objects (Godot `Gradient`, `Curve`, `CurveTexture`: `scene/resources/gradient.cpp`, `curve_texture.cpp`). Adapt by making **Palette, Gradient and Curve (falloff/over-life profile) document-level assets** that Params reference. Change the palette once and everything updates. That is rule 4 applied to data. Phase 5 (Gradient across copies wants it).

**Play mode.** Unity discards inspector edits made during Play, a famous foot-gun. **Skip:** in our app, Play only advances time and never forks state.

**Undo.**
- Unity [`Undo`](https://docs.unity3d.com/ScriptReference/Undo.html) has `RecordObject`, collapse groups and named groups.
- Godot `core/object/undo_redo.cpp` (tests `tests/core/object/test_undo_redo.cpp`) has `create_action(name, MergeMode)` with `MERGE_DISABLE / MERGE_ENDS / MERGE_ALL`. `MERGE_ENDS` keeps the first "undo" and the last "do" of consecutive same-named actions, which is exactly a slider drag. `EditorUndoRedoManager` keeps per-scene histories.
- Adopt `MERGE_ENDS` semantics for our op log (Phase 1).

**Hot reload and tool scripts.** Unity domain-reloads on script change; Godot `@tool` ([running code in the editor](https://docs.godotengine.org/en/stable/tutorials/plugins/running_code_in_the_editor.html)) and Unity [`[ExecuteAlways]`](https://docs.unity3d.com/ScriptReference/ExecuteAlways.html) run user code inside the editor. We already run sketches live. Lesson from Godot's docs: tool code mutates the edited scene and **its changes are not undoable unless routed through the undo manager**. Our code modifiers return shapes and never mutate the document, which avoids this. Keep that rule.

**Godot signals** are named events on nodes, connected in the editor. Our markers from §2.3 are the time-based subset. Skip general signals; behaviours and links cover data flow.

### 2.6 Unreal PCG and Houdini Engine

**PCG** ([overview](https://dev.epicgames.com/documentation/en-us/unreal-engine/procedural-content-generation-overview)):
- Graphs pass **point data**. Each point has a transform, bounds, **density** (0–1), seed, colour and steepness, plus arbitrary **attributes** (metadata).
- **Samplers** make points from surfaces, volumes and splines.
- **Filters** prune by density or attribute, **Self Pruning** removes overlaps by bounds, and **Spawners** place meshes. The Static Mesh Spawner can pick the mesh by attribute and map attributes onto instance properties (`static_mesh_component_property_overrides`).
- Density is the clever bit: a noise or distance node *writes density*, and a later filter thresholds it. "Fewer near the road" then needs no special node.

**Houdini Engine** ([UE plugin](https://dev.epicgames.com/documentation/en-us/unreal-engine/houdini-engine-for-unreal-engine)): a procedural asset (HDA) cooks inside the host with promoted parameters and reference inputs. That confirms Generators with Exposed Params and reference inputs.

**Adopt PCG's point-set model for copies (15 §3.3):**
- A Repeat or Scatter outputs a **point set**: per-copy transform, bounds, density, seed and attributes, plus the stable copy id.
- Modifiers such as *Density from noise / distance to reference / image*, *Filter by density*, *Prune overlaps* and *Pick shape by attribute* compose freely.
- Drivers "per copy" read attributes.
- This is cleaner than letting every modifier invent its own per-copy fields (INFERENCE). Phase 4 (point set and density), Phase 7 (Scatter onto reference, prune by reference).

---

## 3. Top 12 ideas to take

1. **Compile pure per-copy drivers to GLSL** (Oscillate, Noise, Random per copy, Gradient, Stagger as functions of index, seed and t). It hits the 5,000-copy benchmark with zero per-frame CPU. (VFX Graph attributes; Phases 4–5.)
2. **Instanced copies with a fixed per-instance buffer** (Godot MultiMesh, VFX capacity). Allocate once and grow by doubling. (Phase 4.)
3. **Particles as three chip stacks: Born, Each frame, Draw** (VFX contexts and blocks, Niagara modules), with Godot's flat, friendly settings list as the default content. (Phase 8.)
4. **One settings set, two back ends** (CPUParticles2D and GPUParticles2D): the worker CPU path for export and fallback, the GPU path for preview. (Phase 8.)
5. **Feature key → cached shader program; Params are uniforms** (Godot `ParticleProcessMaterial::shader_map`). Applies to particles and all 10 effect blocks. Dragging never recompiles. (Phases 4, 6, 8.)
6. **Emission from a baked point cache of any referenced shape or text** (VFX pcache, Godot emission mask). The W1 milestone. (Phase 8.)
7. **Point sets with density and attributes** for every Repeat and Scatter output, plus density-writing and filtering modifiers (Unreal PCG). (Phases 4 and 7.)
8. **Exposed Params** promoted to the top of a Generator or preset (Shader Graph Blackboard, Houdini HDA, VFX exposed properties). This is the fix for preset UX. (Phases 4 and 7.)
9. **Godot's Param hint vocabulary**, especially *soft range (`or_greater`)*, `exp`, units and groups. (Phase 1.)
10. **Undo merge for gestures** (Godot `MERGE_ENDS`) and handles that write Params through one op (Unity Handles). (Phases 1–2.)
11. **Timeline markers and a signal track** that fire bursts, re-seeds and palette switches; an audio track later (Unity Signals, Godot Method/Audio tracks). (Phases 5 and 9.)
12. **Prefab-style override UX** for per-copy overrides (margin bar, Revert, Apply to source, override list), and **shared Palette, Gradient and Curve assets** (ScriptableObject and Resource). (Phases 5 and 9.)

---

## 4. Godot code worth porting (MIT, keep the notice)

| File (godotengine/godot, master) | What to port | Into | Tests to port with it |
|---|---|---|---|
| `scene/resources/curve.cpp`: `Curve2D::_bake_segment2d`, `tessellate`, `_bake_segment2d_even_length`, `tessellate_even_length`, `_bake`, `sample_baked_with_rotation`, `get_closest_offset` | Angle-tolerance flattening; arc-length table; position plus frame at distance; nearest offset | The geometry worker: Along path, Path offset, the zoom-aware flattener (16 §2.2) | `tests/scene/test_curve_2d.cpp`, `test_path_2d.cpp`, `test_path_follow_2d.cpp` |
| `scene/2d/line_builder.cpp` / `.h` | Joint rules (sharp → bevel past `sharp_limit`), round-joint and cap tessellation, width-curve and gradient sampling along length, Tile and Stretch UVs | The style compile step's stroke outliner and the Pixi live layer | — (write our own from Line2D docs) |
| `scene/animation/easing_equations.h` | 12 transitions × In/Out/InOut/OutIn (Penner, MIT) | The keyframe easing menu and the Tween-like code driver | Trivial to test |
| `scene/resources/particle_process_material.cpp` | The settings list, the `MaterialKey` → generated shader → `shader_map` cache pattern, turbulence parameters | The particles generator and the effect-block program cache | — |
| `servers/rendering/renderer_rd/shaders/particles.glsl` | `ParticleData` layout, emission flags, the 2D SDF collider idea, the integrate/turbulence code (rewrite Vulkan GLSL 450 → WebGL2 GLSL ES 3.0 texture ping-pong) | P4 `ParticlesGPU` | — |
| `modules/visual_shader/visual_shader.cpp`: `generate_preview_shader`, `_write_node` | Pattern only: per-node preview shaders; snippet concatenation for later fused effect chains | Effect-block previews | — |
| `core/object/undo_redo.cpp` (`MergeMode`) | `MERGE_ENDS` semantics | Op log | `tests/core/object/test_undo_redo.cpp` |
| `scene/resources/gradient.cpp`, `curve_texture.cpp` | Gradient sampling (constant/linear/cubic, OKLab option exists in Godot 4) and curve-to-lookup-texture baking for GPU over-life curves | Palette and Gradient assets; GPU uniforms | — |

---

## 5. Complexity traps to avoid

- **A user-facing shader graph.** Unity and Godot both ship one, and both carry huge node libraries, variant systems and target stacks. We have 10 effect blocks and a GLSL code path. Do not build a visual shader editor.
- **Shader variant explosion.** Unity Keywords multiply programs. Keep feature keys tiny and make everything else uniforms.
- **The VFX Graph free graph for particles.** Its contexts, flow edges and GPU events form a second graph language. Use stacks of chips inside one Generator. Skip GPU events and strips until a real artwork needs them; Feedback block 10 covers trails.
- **Non-scrubbable simulations.** Game engines never need frame-exact replay. Ours does (export). Fixed dt from frame 0 plus checkpoints, always.
- **Play mode that forks state** (Unity). Our Play is only time.
- **Animator and AnimationTree state machines, Playables mixing graphs, nested timelines, Cinemachine.** These are game-runtime systems.
- **Prefab nesting depth.** Unity's nested-prefab and variant-of-variant override resolution is notoriously confusing. Keep one level: source → reference or copy → sparse override.
- **Editor scripts that mutate the document** (Godot `@tool` undo pitfalls). Code returns shapes; only ops mutate.
- **Rule tiles, skeletal 2D animation and 2D lights.** Game art tools with little generative payoff now.
- **Copying Unity or Unreal code.** UCL, Reference-Only and the Epic EULA all forbid it outside their engines. Ideas only, written from docs.

---

## 6. Best pick per topic

| Topic | Pick | Why it is best | Maturity evidence | Reuse type |
|---|---|---|---|---|
| 1a. Particles (sim) | **Godot GPUParticles2D + ParticleProcessMaterial model**, implemented on P4's Pixi vertex-pull runner, with CPUParticles2D-style CPU twin | Flat settings list artists understand; shader generated per feature key; the same settings on CPU and GPU; 2D-specific (SDF collision); MIT, so we can port the GLSL | Godot is MIT, open-sourced in 2014 (code since 2007 per `LICENSE.txt`); about 113k GitHub stars (Star History, Jun 2026); hundreds of contributors; GPU particles shipped since Godot 3.0 (2018), the 4.x material since 2023 (INFERENCE on dates); in daily use in shipped games | **Port code** (particles.glsl logic, material settings and cache pattern) |
| 1b. Many animated copies | **Instanced drawing through Pixi v8 (already a dependency) with per-copy drivers compiled to GLSL** (MultiMesh / VFX attribute idea) | No CPU per frame; uses the renderer we already ship; no new library | Pixi: MIT, since 2013, already in the app; MultiMesh in Godot since 2.x | **Dependency** (Pixi) + **idea** (GPU drivers) |
| 2. Effects compile | **Hand-written GLSL blocks, uniforms for Params, feature key → cached program** (Godot `shader_map`) | Fewest parts; no recompiles on drag; no graph compiler to maintain | Pattern in production in Godot's particle and material system for years | **Port pattern** |
| 3. Timeline additions | **Godot Animation track model** (value with capture, bezier, method → our markers, audio) **+ `easing_equations.h`** | Closest to ours (base pose under keys); MIT; the easing table is a drop-in | `scene/resources/animation.cpp` with `tests/scene/test_animation.cpp`; Penner equations (2001) are the industry standard | **Port code** (easing) + **idea** (track kinds) |
| 4. Splines and strokes | **Godot `Curve2D` baking/tessellation + `LineBuilder` joint and cap rules**, beside bezier-js already planned | Adaptive flattening and arc-length sampling are exactly what Along path needs; LineBuilder's fallback rules are proven | Curve2D tested (`test_curve_2d.cpp`, `test_path_2d.cpp`, `test_path_follow_2d.cpp`); bezier-js: MIT, npm since 2015, about 1.9M downloads a week | **Port code** (Godot) + **dependency** (bezier-js) |
| 5. Inspector, handles, undo, overrides | **Godot `@export` hint vocabulary + `UndoRedo` `MERGE_ENDS`**; Unity Handles and prefab-override UX as ideas | Compact, proven schema with soft ranges; merge semantics fit gestures; Unity's override UX is the most widely learnt | Godot `property_info.h` hints and `test_undo_redo.cpp`; Unity prefab variants since 2018.3 | **Port** (schema, merge rule) + **idea only** (Unity) |
| 6. Scatter and generators | **Unreal PCG point-set model (density + attributes)**, sampled with **`poisson-disk-sampling`** (npm) and d3-delaunay (already used) | Density-then-filter composes every scatter rule; a mature sampler avoids writing Bridson's algorithm ourselves | PCG production-ready since UE 5.4 (INFERENCE, from Epic release notes; not fetched); poisson-disk-sampling: MIT, npm since 2015, about 4.5k a week, stable 2.3.1 | **Idea only** (PCG) + **dependency** (sampler) |

*Mature JS libraries considered and not picked:*
- **@pixi/particle-emitter** (MIT; lineage `pixi-particles` since 2015; about 16k a week): CPU-only, config-driven, no scrubbing. Fine for confetti, wrong for our Param-driven sims.
- **three.quarks** (MIT, 2019, about 45k a week): tied to three.js.
- **tweakpane** (2016, about 421k a week) and **lil-gui** (2019, about 520k a week): we already have an inspector; their metadata is no richer than Godot's hints.

---

### Sources (main)
Unity: docs.unity3d.com pages linked inline; github.com/Unity-Technologies/Graphics `LICENSE.md` and package `LICENSE.md` files; github.com/Unity-Technologies/UnityCsReference `LICENSE.md`; unity.com/legal/licenses/unity-companion-license; issuetracker.unity3d.com (GPU event plus strips capacity). Godot: github.com/godotengine/godot (files cited, fetched from master 2026-12-09); docs.godotengine.org pages linked inline; star-history.com/godotengine/godot. Unreal: dev.epicgames.com pages linked inline; PCG Static Mesh Spawner Python API. npm registry and api.npmjs.org for package ages and downloads.

# 21. TouchDesigner and nine tools like it: what to take

Researched 2026-12-14. I read the TouchDesigner documentation and the nine tools' code, licence files and release feeds. Each repository was shallow-cloned on 2026-12-14 to check its last commit and licence. Star counts come from each GitHub page on the same day.

This is research only. Nothing in the app or its plans was changed. Each recommendation says which phase file in [20-build-plans](20-build-plans/README.md) it would go into, if you approve it.

---

## The short answer

Most of TouchDesigner's big ideas are **already in our plan**, under other names:
- previews on nodes;
- bypass;
- a viewer;
- caching that only recomputes what changed;
- exposed Params (TouchDesigner calls them custom parameters);
- Link and Formula controllers (TouchDesigner's export and expression modes);
- GPU copies (instancing);
- a feedback effect;
- Present mode;
- a cook-time overlay.

What is worth taking is a set of **small, cheap habits** that these tools have tested in real use:
- version numbers on node types, so a fixed bug never changes an old project's picture (cables);
- a node that fails keeps its last good result instead of going blank (penumbra);
- warnings kept separate from errors, and errors shown on the closed group that contains them (TouchDesigner, cables);
- "why did this node recompute?" info for each node (TouchDesigner);
- a Freeze flag that keeps a node's result (TouchDesigner's Lock);
- hovering over a variation to preview it, and blending between two variations (TiXL);
- drag a value onto a slider to link them (TouchDesigner, penumbra);
- a strip of controls in Present mode (TouchDesigner's Perform mode).

There is only one piece of **reusable code**: cables.gl's MIT-licensed GLSL effect shaders. They are small, readable starting points for Phase 9's Lighting effect and for extra looks. Hydra is AGPL and penumbra is a desktop Rust app, so both are **ideas only**. Hydra's one deep idea is to join a chain of per-pixel steps into one shader, so the GPU draws the screen once instead of once per step. It is worth remembering for our effects, but only once we have measured that we need it.

---

## 1. The nine tools at a glance

"Last activity" is the newest commit on the default branch, from a shallow clone on 2026-12-14, plus the newest release in the repository's release feed.

| Tool | Real licence (from the file) | Last activity | Platform | Maturity | One-line verdict |
|---|---|---|---|---|---|
| **penumbra** | MIT **or** Apache-2.0, your choice ([LICENSE-MIT](https://github.com/alexanderalber/penumbra/blob/main/LICENSE-MIT), [LICENSE-APACHE](https://github.com/alexanderalber/penumbra/blob/main/LICENSE-APACHE)) | commit 2026-12-10; release 0.12.0 on 2026-12-10 ([releases](https://github.com/alexanderalber/penumbra/releases)) | Windows desktop (Rust, egui, wgpu); downloads are Windows x64 only ([repo](https://github.com/alexanderalber/penumbra)) | Young (2026), 782 commits, 25 stars; "work in progress, used for real installations" ([README](https://github.com/alexanderalber/penumbra#readme)) | **Ideas.** Its cook scheduler is the clearest written design here: "previous" inputs for feedback, keep the last good result, every action is a command. |
| **Infinite** | MIT for the source ([LICENSE](https://github.com/n1m21n/Infinite/blob/main/LICENSE)); the prebuilt downloads are GPLv3 because they bundle VST3 and FFmpeg ([site](https://infinitedevices.org/), [repo](https://github.com/n1m21n/Infinite)) | commit 2026-12-14; release v2.3.1 on 2026-12-13 | macOS, Windows, Linux desktop (C++, OpenGL 3.2) | 6,252 commits, 366 stars; very active; 372 node types ([README](https://github.com/n1m21n/Infinite#readme)) | **Ideas.** Two are worth taking: the "Mod Matrix", which lists every modulation in one table, and a performance surface of knobs and faders. Far too big to borrow from. The link works; infinitedevices.org is its real website. |
| **ossia score** | GPLv3 ([LICENSE.txt](https://github.com/ossia/score/blob/master/LICENSE.txt)) | commit 2026-12-14; stable v3.9.0 on 2026-10-17, plus nightly "Continuous" builds ([releases](https://github.com/ossia/score/releases)) | Windows, macOS, Linux, web (WASM) and Raspberry Pi ([repo](https://github.com/ossia/score)) | Mature: 16,298 commits, 2.1k stars, academic roots | **Not a fit.** It is an "intermedia sequencer" whose timelines branch on conditions and triggers ([ossia.io](https://ossia.io/)). That is for interactive shows, not for drawing. |
| **OpenTouchDesigner** | MIT ([LICENSE](https://github.com/Ar9av/opentouchdesigner/blob/main/LICENSE)) | commit 2026-11-10; release v0.1.1 on 2026-09-04 | Rust and wgpu; a release only for Apple Silicon Macs, other systems build from source ([README](https://github.com/Ar9av/opentouchdesigner#readme)) | Very young: 79 commits, 15 stars | **Ideas.** Its beginner guide, "motion comes from a loop", and its tested "recipes" are good teaching. The code is too early to reuse. |
| **PraxisLIVE** | IDE GPLv3 ([LICENSE.md](https://github.com/praxis-live/praxis-live/blob/master/LICENSE.md)); the PraxisCORE runtime is LGPLv3 ([README](https://github.com/praxis-live/praxis-live#license)) | commit 2026-11-03; v6.8.0 (site says released 2026-10-29) ([praxislive.org](https://www.praxislive.org/)) | Java desktop (NetBeans-based) | Mature: 835 commits, 374 stars | **Ideas only.** You can edit a component's Java code while it runs. We already plan Fork and code modifiers. Wrong language, GPL. |
| **cables.gl** | MIT according to `package.json` and the cables licence page ([licence FAQ](https://github.com/cables-gl/cables/blob/develop/docs/md/faq/licence_payment/licence/licence.md)). **The core repo has no LICENSE file.** The editor UI repo shows MIT ([cables_ui](https://github.com/cables-gl/cables_ui)). | commit 2026-12-13 on `develop`; npm `@cables/cables` 0.29.0 on 2026-12-02 ([npm](https://www.npmjs.com/package/@cables/cables)) | Browser (JavaScript, WebGL), plus a desktop "standalone" app | Mature: 15,415 commits, 581 stars, about 6,600 files under `src/ops/base` | **The best code source.** Its op model is a good reference. Its MIT GLSL effect shaders are worth porting. Do not adopt the engine itself. |
| **TiXL** (was Tooll3) | MIT ([LICENSE.txt](https://github.com/tixl3d/tixl/blob/main/LICENSE.txt)) | commit 2026-12-11; release v4.4.0.19 on 2026-12-05 | Windows, macOS, Linux (C#, DirectX 11 and Vulkan) ([README](https://github.com/tixl3d/tixl#readme)) | Mature: 10,722 commits, 5.3k stars | **The best design reference** for an engine with a timeline, and our plan already follows it. The new idea is its Variations window: hover to preview, Alt to blend. |
| **Guipper** | MIT ([LICENSE](https://github.com/guipper/Guipper/blob/main/LICENSE)) | commit 2026-12-04; release 0.1.0-beta.8 on 2026-12-05 | openFrameworks C++, Windows, macOS, Linux ([README](https://github.com/guipper/Guipper#readme)) | Beta: 395 commits, 18 stars | **Nothing new.** Its GLSL shader nodes, cues and crossfades are already covered by our ISF-style shader research ([P4](notes/P4-gpu-shaders-sims.md)). |
| **Hydra** | AGPL-3.0, both the editor ([LICENSE](https://github.com/hydra-synth/hydra/blob/main/LICENSE)) and the engine `hydra-synth` ([LICENSE](https://github.com/hydra-synth/hydra-synth/blob/main/LICENSE)) | editor commit 2026-04-25; engine commit 2026-07-16; npm `hydra-synth` 1.4.0 on 2025-09-14 ([npm](https://www.npmjs.com/package/hydra-synth)) | Browser (JavaScript, WebGL through regl) | Mature and popular: 2.8k stars, but slow-moving | **Ideas only (AGPL).** Its chain-to-one-shader trick is clever. Do not build it into the app (see §4). |

**All links were right.** Every repository exists. Two of the names point to tools whose own descriptions say they are "in the spirit of TouchDesigner": penumbra ([README](https://github.com/alexanderalber/penumbra#readme)) and OpenTouchDesigner ([README](https://github.com/Ar9av/opentouchdesigner#readme)). Neither one opens TouchDesigner files.

### What is clever in each, in one paragraph

- **penumbra.** Its [ARCHITECTURE.md](https://github.com/alexanderalber/penumbra/blob/main/ARCHITECTURE.md) is a model of clear writing:
  - **Pull-based cooking.** Each frame it names what is wanted, and it cooks only that and what lies upstream.
  - **Feedback without a cycle.** An input marked `previous` reads what its source made on the frame before, so it is no dependency and a feedback wire never counts as a loop.
  - **Switch nodes cook only the input they chose.**
  - **Failures keep the last picture.** "A failing node keeps its last good outputs, so the projectors keep showing the last working frame."
  - **Everything is a command.** Every action is a command on a local JSON channel, so a script or Claude Code can build a network and take pictures of it.
  - **Search by other names.** The add dialog finds a node by the TouchDesigner name of the operator that does the same job.
- **Infinite.** One canvas for visuals, music and code. Two ideas fit us ([README](https://github.com/n1m21n/Infinite#readme)):
  - the **Mod Matrix**, "every modulation in one table";
  - a **Performance** page, "a surface of knobs, faders and pads for playing a patch live".
- **ossia score.** It is a timeline whose parts can wait for conditions and branch ([ossia.io](https://ossia.io/)). That is clever, but it is for live shows.
- **OpenTouchDesigner.**
  - Its [GUIDE.md](https://github.com/Ar9av/opentouchdesigner/blob/main/docs/GUIDE.md) teaches beginners one idea: "Almost nothing interesting comes from a single operator. It comes from a loop." It then gives a table of feedback settings, such as scale 1.03 for a tunnel and rotate 1° for spirals.
  - Its example files are generated from code, and a test fails if a committed example drifts from the code ([README](https://github.com/Ar9av/opentouchdesigner#readme)).
- **PraxisLIVE.** You "fork components on-the-fly, or create new ones from scratch, with real-time code reload" ([praxislive.org](https://www.praxislive.org/)).
- **cables.gl.** See §4.
- **TiXL.** See §4.
- **Guipper.** Fragment shaders as nodes, with a live-reload code editor, audio-reactive Params, cues and crossfades ([README](https://github.com/guipper/Guipper#readme)).
- **Hydra.** See §4.

---

## 2. TouchDesigner, one idea at a time

TouchDesigner is a closed, paid desktop program by Derivative. We take only ideas from it. Each idea below has a short explanation, an example, and whether our app already has it.

| TouchDesigner idea | What it means, simply | Do we have it? |
|---|---|---|
| **Operator families** | Nodes come in seven kinds, by the data they carry: **TOP** (pictures), **CHOP** (numbers over time), **SOP** (3D shapes, the older kind), **POP** (points on the GPU, the newest kind), **DAT** (text and tables), **MAT** (materials), **COMP** (containers) ([Operator](https://docs.derivative.ca/Operator)). Wires only join nodes of the same kind. POPs were announced on 2024-05-19 as "the first new operator family since DATs in 2005" ([Derivative post](https://derivative.ca/community-post/pops-new-operator-family-touchdesigner/69468)), and were the headline feature of the official 2025 release ([2025 post](https://derivative.ca/community-post/2025-official-update/73153)). | **Partly.** Our ports are typed `shapes`, `points`, `number`, `color`, `text` and others ([src/nodes/nodes.js](../src/nodes/nodes.js) lines 23–30). Pixels live in sketch layers, not in the graph. That is a deliberate choice: the graph makes shapes ([19 §1](19-master-plan.md)). |
| **Cooking: "pull", with a request and a reason** | "Cooking" means computing. A node cooks only if two things are true. Something **asks** for its data: a node downstream, an open viewer, an export or a script. And it has a **reason**: an input changed, a parameter changed, or it depends on time. If it is asked but has no reason, it does nothing ([Cook](https://docs.derivative.ca/Cook)). Example: a Constant CHOP with its viewer open is asked every frame, but never cooks. | **Yes.** Our engine runs only what the Output needs. It caches each node and recomputes on a value change, an upstream change, or, for time nodes, a new frame ([nodes.js](../src/nodes/nodes.js) lines 8–10, 478–503). Phase 1 keeps this with version numbers ([phase-1.md](20-build-plans/phase-1.md) step 1.12). "Compute only what is needed" is in [19 Phase 1](19-master-plan.md). |
| **Seeing the cook** | Middle-click a node to see how long its last cook took and how many times it has cooked ([Cook](https://docs.derivative.ca/Cook)). The Info CHOP gives `cook_time`, `total_cooks`, `cooked_this_frame`, `warnings` and `errors` for any node ([Info CHOP](https://docs.derivative.ca/Info_CHOP)). | **Partly.** Nodes that just recomputed are already lit up (`changed`, [node-editor.tsx](../src/components/node-editor.tsx) line 272). Per-node milliseconds come in [phase-7.md](20-build-plans/phase-7.md) step 7.11. A cook count and a reason are missing: see recommendation 2. |
| **Performance Monitor** | It records which nodes cooked in a frame and for how long, drawn as bars. A "frame trigger" logs the **next** frame that runs over a threshold you set ([Performance Monitor](https://docs.derivative.ca/Performance_Monitor_Dialog)). | **Partly.** The HUD shows fps and the slowest layer ([phase-0.md](20-build-plans/phase-0.md) step 0.12, done). The perf harness is step 0.5. A "catch the next slow frame" button is missing: recommendation 13. |
| **Node viewers and the active viewer** | Each node can show its own live picture inside it. With **Viewer Active** turned on, you can interact with that picture. With it off, you can still move and select the node ([Flag](https://docs.derivative.ca/Flag), [Viewer](https://docs.derivative.ca/Viewer)). An open viewer counts as a request to cook ([Cook](https://docs.derivative.ca/Cook)). | **Yes.** There are node thumbnails, capped at 10 redraws a second ([nodes.js](../src/nodes/nodes.js) line 665), and a Viewer node that takes over the canvas (line 587). Phase 7 adds a "preview this node" flag and viewer slots 1–9 ([phase-7.md](20-build-plans/phase-7.md) step 7.10). |
| **Flags** | On/off switches on a node that are **not** parameters, so flipping one does not cause a cook ([Flag](https://docs.derivative.ca/Flag)): Bypass (the first input passes straight through), **Lock** (the output is frozen in memory and saved in the file), Cooking (switch off a whole container), Viewer, Display and Render. | **Mostly.** Bypass and preview flags exist ([nodes.js](../src/nodes/nodes.js) line 570; [node-editor.tsx](../src/components/node-editor.tsx)). Phase 7 adds "eye means drawn, check means computed" ([19 Phase 7](19-master-plan.md)). **Lock is missing:** recommendation 6. |
| **Parameter modes** | Every parameter is in one of four modes. **Constant** is a typed number. **Expression** is a Python formula. **Export** means a CHOP channel drives it, and the parameter turns green. **Bind** keeps two parameters in sync both ways ([Parameter](https://docs.derivative.ca/Parameter), [Binding](https://docs.derivative.ca/Binding)). | **Yes, under our names.** One main controller per value: fixed, keys, behaviour, link, formula or code ([19 §1](19-master-plan.md), decision D1). Like TouchDesigner, it never loses keys when you switch ([19 §1](19-master-plan.md), "Keys are never lost"). |
| **CHOP exports** | You drag a channel from a CHOP onto a parameter and choose "Export". From then on, that channel drives the parameter, shown as a grey dotted wire ([Export](https://docs.derivative.ca/Export)). | **The result, yes; the gesture, no.** Link is planned ([phase-5.md](20-build-plans/phase-5.md) step 5.8). Making a link by dragging is not: recommendation 9. |
| **References between operators** | Any parameter can read another node: `op('lfo1').par.phase` ([Parameter](https://docs.derivative.ca/Parameter)). A reference also counts as a request to cook ([Cook](https://docs.derivative.ca/Cook)). | **Yes.** References and the Link controller ([19 Phase 7](19-master-plan.md), [phase-5.md](20-build-plans/phase-5.md) step 5.8). Nodes can expose value outputs such as count, bounds and length ([19 Phase 7](19-master-plan.md)). |
| **COMPs with custom parameters** | A COMP is a box with a network inside. Through "Customize…" you give it its own sliders on pages. The insides read them with `parent().par.Name`. Clones share the slider definitions but keep their own values ([Custom Parameters](https://docs.derivative.ca/Custom_Parameters)). | **Yes.** Exposed Params ([phase-4.md](20-build-plans/phase-4.md) step 4.17), packaged generators ([phase-7.md](20-build-plans/phase-7.md) step 7.13), and frames you open with Tab ([19 Phase 7](19-master-plan.md)). Graph inputs exposed to layer Params already exist today ([nodes.js](../src/nodes/nodes.js) line 488). |
| **The Palette** | A built-in library of ready-made components that you drag into a network. Your own go in "My Components" ([Palette](https://docs.derivative.ca/Palette)). | **Yes.** Presets, "Library examples", and Add menus built from asset catalogs, with user presets beside the built-in ones ([phase-4.md](20-build-plans/phase-4.md) step 4.20). |
| **Perform mode and panels** | F1 hides the editor and shows only one chosen window, which holds the output and, if you like, a control panel you built ([Perform Mode](https://docs.derivative.ca/Perform_Mode)). | **Half.** Present mode exists (F, fullscreen; [phase-0.md](20-build-plans/phase-0.md) step 0.13). A control strip in Present mode is missing: recommendation 8. |
| **Replicator** | The "for-loop" of nodes: it makes one copy of a master node for each row of a table. When one row changes, the other copies are left alone ([Replicator COMP](https://docs.derivative.ca/Replicator_COMP)). | **Not needed.** Repeat and Copy to points make copies of *shapes*, which is what art needs ([nodes.js](../src/nodes/nodes.js), [phase-4.md](20-build-plans/phase-4.md)). Copying whole *nodes* from a table is a show-control feature. |
| **Instancing** | The GPU draws one shape many times. Each copy's position, rotation, scale, colour and texture come from any data: CHOP channels, table columns or image pixels. An `active` value of 0 hides a copy ([Geometry COMP](https://docs.derivative.ca/Geometry_COMP)). | **Planned.** Copies on the GPU with attributes, and an instance buffer that doubles as it grows ([phase-4.md](20-build-plans/phase-4.md) steps 4.5–4.6). Per-copy controllers become GPU code ([phase-5.md](20-build-plans/phase-5.md) step 5.11). |
| **Feedback TOP** | Feeds an image from later in the chain back into the start, one frame late, which gives trails, tunnels and smears. It has a Reset pulse to clear it ([Feedback TOP](https://docs.derivative.ca/Feedback_TOP)). | **Planned.** Feedback (trails), computed from frame 0 with checkpoints, so scrubbing is exact ([phase-9.md](20-build-plans/phase-9.md) step 9.9). Recommendation 11 adds beginner settings. |
| **Timeline and component time** | One timeline for the whole project, but every COMP can have its own time, scoped with an "S" button ([Timeline](https://docs.derivative.ca/Timeline)). | **Mostly.** One document time, Loop extras, and "Time offset per copy" ([phase-4.md](20-build-plans/phase-4.md) step 4.16). Our own clock for one group is missing: recommendation 15 (later). |
| **Time slicing** | If frames are dropped, number channels process all the missed frames at once, so curves stay smooth and no event is lost ([Time Slicing](https://docs.derivative.ca/Time_Slicing)). | **Not needed.** Our time is document time, so every frame can be computed exactly. Simulations use a fixed time step from frame 0 ([19 Phase 8](19-master-plan.md)). That gives the same smooth result. |
| **Errors and warnings on nodes** | A node with a problem shows a marker. "If there is an error anywhere inside a Component, it will show an error marker", so you go inside until you find it. Errors and warnings are counted separately ([Troubleshooting](https://derivative.ca/UserGuide/Troubleshooting_in_TouchDesigner), [Info CHOP](https://docs.derivative.ca/Info_CHOP), [Error DAT](https://derivative.ca/UserGuide/Error_DAT)). | **Errors, yes. Warnings and bubbling, no.** Errors show on the node today ([node-editor.tsx](../src/components/node-editor.tsx) line 96), and later on the modifier chip and layer row ([phase-4.md](20-build-plans/phase-4.md) step 4.2). Recommendation 3. |
| **Python everywhere** | Python runs in parameter expressions, script nodes and callbacks ([Python](https://docs.derivative.ca/Python)). | **JavaScript, in safe places.** The Formula controller (a whitelist, not `eval`), the Code controller, code modifiers and p5 layers ([phase-5.md](20-build-plans/phase-5.md) steps 5.9–5.10, [phase-7.md](20-build-plans/phase-7.md) step 7.14). |

**What this table shows:** our plan already covers TouchDesigner's core ideas. The gaps are small. They are about seeing and debugging, not about new engine parts.

---

## 3. Recommendations

Each item says:
- what it is;
- where it comes from;
- why it helps;
- the smallest version worth building;
- where it fits;
- effort (S = under a day, M = a few days, L = a week or more);
- the risk.

**CODE** means code we may copy, under a permissive licence. **IDEA** means we write our own.

Each item names a step in the existing plans, which it would extend. Nothing here needs a new phase.

### 1. Version numbers on node and modifier types — IDEA
- **What:** each node or modifier type carries a version number. When we change how one works, we add `v2` and keep `v1`. Old files keep running `v1`, so their pictures never change. New nodes get `v2`. An "Upgrade" item on the node offers the new behaviour.
- **From:** cables.gl. It has **532** versioned op folders, such as `Ops.Gl.ImageCompose.Twirl_v4`, with the old ones kept beside them ([src/ops/base](https://github.com/cables-gl/cables/tree/develop/src/ops/base)). Its constants define `OP_VERSION_PREFIX: "_v"` ([constants.js](https://github.com/cables-gl/cables/blob/develop/src/core/constants.js)).
- **Why it helps us:** "Old projects must keep opening" and "render pixel-identical" are rules at every phase gate ([20-build-plans README](20-build-plans/README.md) §1, §3). Today, fixing a bug in Voronoi or Hatch would quietly change every saved picture that uses it. The plans version files and caches, but not node *types*: `ModifierDef` has no version field ([CONSISTENCY](20-build-plans/CONSISTENCY.md) row "Modifier").
- **Smallest version:**
  - a `version` field on node defs (default 1), saved with each node;
  - the registry looks up `type@version`;
  - one fixture test that loads an old file and checks its pixels.
- **Fits:** [phase-1.md](20-build-plans/phase-1.md) step 1.7 (Param metadata and registry) for nodes, and [phase-4.md](20-build-plans/phase-4.md) step 4.1 (the modifier registry).
- **Effort:** S.
- **Risk:** old versions pile up. Keep a versioned copy only when the picture would actually change.

### 2. "Why did this node recompute?" — IDEA
- **What:** hover a node, or open its info, to see:
  - its last time in ms;
  - how many times it has run;
  - the frame it last ran;
  - **why** it ran: a value changed, an input changed, time moved, or it was opened.
- **From:** TouchDesigner's rule that a node cooks only with a *request* and a *reason* ([Cook](https://docs.derivative.ca/Cook)), and the Info CHOP's `total_cooks`, `cook_frame` and `cooked_this_frame` ([Info CHOP](https://docs.derivative.ca/Info_CHOP)). TiXL keeps `FramesSinceLastUpdate` and `WasUpdatedThisFrame` on every slot for its editor ([DirtyFlag.cs](https://github.com/tixl3d/tixl/blob/main/Core/Operator/Slots/DirtyFlag.cs)).
- **Why it helps us:** "Why is it slow?" usually means "why does this run every frame?". The answer is almost always an unseen time dependency upstream. Our engine already knows the reason: the `timeful` set, and the cache key parts ([nodes.js](../src/nodes/nodes.js) lines 503, 560).
- **Smallest version:** the engine records `{runs, lastFrame, reason}` next to `info[id]`. The socket tooltip planned in 7.10 shows it.
- **Fits:** [phase-7.md](20-build-plans/phase-7.md) steps 7.10 and 7.11 (stats.ts already gathers timings). It could also go into today's node editor straight away.
- **Effort:** S.
- **Risk:** none worth noting. Keep it off the React path (7.11 already says this).

### 3. Warnings apart from errors, and errors shown on closed groups — IDEA
- **What:**
  - **Errors and warnings are different.** A node can finish *and* report a warning, such as "Limited to 1,000,000 points" or "3 shapes were not closed and were skipped". An error means it could not finish.
  - **Messages are keyed.** A node can hold several messages, each with an id, so one can be cleared without touching the others.
  - **Errors bubble up.** A closed frame, a group's layer row, and a closed group in the graph show a small count when anything inside has an error.
- **From:**
  - cables: `op.setUiError(id, text, level)`, with an id per message and a level ([core_op.js](https://github.com/cables-gl/cables/blob/develop/src/core/core_op.js), `setUiError`);
  - TouchDesigner: separate `warnings` and `errors` counts ([Info CHOP](https://docs.derivative.ca/Info_CHOP)), and the rule that a COMP "will show an error marker" when anything inside has one ([Troubleshooting](https://derivative.ca/UserGuide/Troubleshooting_in_TouchDesigner)).
- **Why it helps us:** our engine has only `{ error }` ([nodes.js](../src/nodes/nodes.js) line 576). Today a node such as Grid points must *throw* to say "too many", which wipes its output. Phase 7 makes each object a closed frame by default ([19 Phase 7](19-master-plan.md)), so an error inside a closed frame would be invisible without bubbling.
- **Smallest version:**
  - `info[id].messages = [{id, level: 'warning'|'error', text}]`;
  - a warning keeps the output;
  - the closed frame or group shows the worst level and a count.
- **Fits:** [phase-4.md](20-build-plans/phase-4.md) step 4.2 (per-modifier errors) and [phase-7.md](20-build-plans/phase-7.md) step 7.10 (node warnings).
- **Effort:** S.
- **Risk:** too many warnings become noise. Keep warnings for real limits only.

### 4. Keep the last good result while code is being edited — IDEA
- **What:** while you type in a Code node or code modifier, a broken line does not blank the canvas. The node keeps showing its last good result, greyed and marked "Showing last working result". The error appears at its line.
- **From:** penumbra: "A failing node keeps its last good outputs, so the projectors keep showing the last working frame; a panicking operator is caught and replaced" ([ARCHITECTURE.md](https://github.com/alexanderalber/penumbra/blob/main/ARCHITECTURE.md), "Cooking").
- **Why it helps us:** today a failing node outputs empty values (`0` or `[]`, [nodes.js](../src/nodes/nodes.js) lines 574–576), so everything downstream disappears on every typo. The plan has a failing modifier pass its *input* through ([phase-4.md](20-build-plans/phase-4.md) step 4.2). That is right for built-in modifiers, but jumpy while you type code.
- **Smallest version:** only for code steps, and only while the code editor is focused. On error, reuse the cached `out` from the last success for the same node.
- **Fits:** [phase-7.md](20-build-plans/phase-7.md) step 7.14 (code modifiers and generators). It could go into today's Code node too.
- **Effort:** S.
- **Risk:** a stale picture can mislead. Always show the mark. Never export a stale result: export must fail loudly.

### 5. Hover a variation to preview it; hold Alt to blend — IDEA
- **What:** in the variations grid:
  - hovering a cell shows it full size on the canvas, and moving away restores the current state;
  - holding Alt while hovering blends the current state towards that cell, with the mouse setting the amount;
  - selecting two cells gives a slider between them, which may go below 0 % or past 100 % to push further.
- **From:** TiXL's Variations window: "Holding ALT while hovering blends between variations… Notice how you can mix with ratio below 0 or above 100%!" ([Presets and Snapshots](https://help.tixl.app/using/PresetsAndSnapshots/)).
- **Why it helps us:** our grid has seeds (4.19) and Mutate (5.18). Blending turns two lucky accidents into a whole family of in-betweens. It works on Params only, never on seeds.
- **Smallest version:** hover preview first, then blending between the current state and one cell. Numbers are mixed linearly, colours in OKLCH, and whole-number counts are rounded.
- **Fits:** [phase-5.md](20-build-plans/phase-5.md) step 5.18 (Mutate).
- **Effort:** M.
- **Risk:** extrapolation past 100 % can leave a Param's soft range. Clamp to the hard range, as Mutate already does.

### 6. Freeze a node (TouchDesigner's Lock flag) — IDEA
- **What:** a Freeze toggle on a node or modifier. Its current result is kept and saved, and the steps upstream stop running. Turning it off brings back the live result.
- **From:** TouchDesigner's Lock flag: "the data the node outputs is frozen in memory. Locked data is saved in .toe and .tox files" ([Flag](https://docs.derivative.ca/Flag)).
- **Why it helps us:** Relax, Voronoi, circle packing and physics relax can take hundreds of milliseconds. The plan has **Apply once** ([phase-7.md](20-build-plans/phase-7.md) step 7.12) and **Bake to shapes** ([19 Phase 9](19-master-plan.md)). Both are one-way. Freeze is the reversible middle step: "stop recomputing this while I work downstream".
- **Smallest version:**
  - a `frozen` flag;
  - the evaluator returns the stored result and skips upstream;
  - the result is stored as an asset file (assets are already separate files, [19 Phase 1](19-master-plan.md));
  - a frozen node has a clear outline and the label "Frozen".
- **Fits:** [phase-7.md](20-build-plans/phase-7.md) step 7.10 (graph debugging), plus the matching row action on modifier chips ([phase-4.md](20-build-plans/phase-4.md) step 4.2).
- **Effort:** M.
- **Risk:** people forget something is frozen, and files grow. Show it plainly. The HUD could count frozen nodes.

### 7. "Search by any name" in the Add menu and command search — IDEA
- **What:** each node, modifier and controller lists other names people may type. Examples:
  - "instance", "copy stamp" and "replicator" find Copy to points;
  - "feedback" and "trails" find the Feedback effect;
  - "Noise TOP" finds Noise;
  - "array" finds Repeat.
- **From:** penumbra: "The add dialog finds a node by the name of the TouchDesigner operator whose job it does" ([README](https://github.com/alexanderalber/penumbra#readme)).
- **Why it helps us:** you are learning from many tools (p5, TouchDesigner, Blender, Houdini). Names from tutorials should just work.
- **Smallest version:** a `keywords: string[]` field on each def, fed into the cmdk search. The command registry already has `keywords` ([CONSISTENCY](20-build-plans/CONSISTENCY.md) row "Command registry").
- **Fits:** [phase-4.md](20-build-plans/phase-4.md) step 4.20 (Add menus) and [phase-1.md](20-build-plans/phase-1.md) step 1.18 (command search).
- **Effort:** S.
- **Risk:** none.

### 8. A control strip in Present mode — IDEA
- **What:** in Present mode, a key (C) shows a thin strip of the document's exposed Params as sliders. You can play with the art fullscreen. The strip hides itself after 3 s without movement, and it is never exported.
- **From:**
  - TouchDesigner's Perform mode, which shows the output plus a panel you built ([Perform Mode](https://docs.derivative.ca/Perform_Mode));
  - TiXL's snapshot control lists, which "can also be used without storing any snapshots, as a filtered control surface" ([Presets and Snapshots](https://help.tixl.app/using/PresetsAndSnapshots/));
  - Infinite's Performance page ([README](https://github.com/n1m21n/Infinite#readme)).
- **Why it helps us:** Present mode (F, R for a new seed) exists ([phase-0.md](20-build-plans/phase-0.md) step 0.13). Exposed Params give each piece its 3–6 best sliders ([phase-4.md](20-build-plans/phase-4.md) step 4.17). Putting them together makes every preset a small instrument, with no panel-building.
- **Smallest version:** reuse the inspector's slider part for the exposed Params only. No layout editor.
- **Fits:** [phase-4.md](20-build-plans/phase-4.md), right after step 4.17.
- **Effort:** S.
- **Risk:** it adds a screen region. It only shows on request, so the "at most 4 regions" rule ([19 §3.4](19-master-plan.md)) is safe.

### 9. Drag a value onto a slider to link it — IDEA
- **What:** drag from any number source onto any inspector row or node input, and a **Link** controller is made. A number source can be a node's value output, an exposed value such as a shape's length, or another row's label. Before you let go, it says "Link Size to Circle › radius".
- **From:**
  - TouchDesigner: drag a CHOP channel onto a parameter and choose Export ([Export](https://docs.derivative.ca/Export));
  - TouchDesigner's Bind, set by dragging one parameter onto another ([Binding](https://docs.derivative.ca/Binding));
  - penumbra: "Any param bound to a channel by dragging a wire onto it" ([README](https://github.com/alexanderalber/penumbra#readme)).
- **Why it helps us:** Link is planned, with a mapping curve and a fallback ([phase-5.md](20-build-plans/phase-5.md) step 5.8). The plan reaches it through right-click → "Drive with…". Dragging is the quicker way, and it is how beginners find out that links exist.
- **Smallest version:** drag from a row's label onto another row's label. Drop makes a Link with an identity mapping. The usual "Drive with…" menu then edits it.
- **Fits:** [phase-5.md](20-build-plans/phase-5.md) step 5.8.
- **Effort:** S.
- **Risk:** a link that loops back must be refused, as reference cycles already are ([19 Phase 7](19-master-plan.md)).

### 10. One table of every controller — IDEA
- **What:** a command, "Show all controllers", opens a table with one row per driven value: object, value, controller kind, its main setting, and a mute switch. Click a row to select that object and value.
- **From:** Infinite's Mod Matrix: "every modulation in one table" ([README](https://github.com/n1m21n/Infinite#readme)).
- **Why it helps us:** once a piece has 20 oscillators and links spread over many objects, there is no single place to see them. The timeline shows only keyed values ([phase-5.md](20-build-plans/phase-5.md) step 5.14).
- **Smallest version:** a read-only list in a dialog, opened from Ctrl+K, with click to select. Muting comes second.
- **Fits:** [phase-5.md](20-build-plans/phase-5.md), next to step 5.14 (timeline).
- **Effort:** M.
- **Risk:** it is another view to keep in sync. It reads the same document and selection, so rule 6 ([19 §1](19-master-plan.md)) covers it.

### 11. Beginner settings and a recipe for Feedback — IDEA
- **What:** when Feedback arrives, it comes with:
  - named starting points: Tunnel (zoom 1.03), Drain (zoom 0.97), Spiral (rotate 1°), Smear (shift 0.002), Warp spiral (zoom and rotate);
  - a "Trails" slider explained as "how long trails last: 0.99 is seconds, 0.85 is a short tail".
- **From:** OpenTouchDesigner's [GUIDE.md](https://github.com/Ar9av/opentouchdesigner/blob/main/docs/GUIDE.md): its feedback table and "There is no correct value — this is the dial you sit and turn". The four-part loop follows TouchDesigner's Feedback TOP ([Feedback TOP](https://docs.derivative.ca/Feedback_TOP)).
- **Why it helps us:** Feedback is planned ([phase-9.md](20-build-plans/phase-9.md) step 9.9). These numbers make it useful on the first click, which fits the "complete first frame" preset rule ([19 Phase 0](19-master-plan.md)).
- **Smallest version:** five presets in the Feedback block, plus its "See an example".
- **Fits:** [phase-9.md](20-build-plans/phase-9.md) step 9.9.
- **Effort:** S.
- **Risk:** none. They are just numbers, not code.

### 12. Port cables.gl's GLSL effect shaders as starting points — CODE (MIT)
- **What:** cables has about 200 image-effect ops under `Ops.Gl.ImageCompose.*`. Their shader files are small and plain GLSL, written with `IN` and `UNI` macros ([src/ops/base](https://github.com/cables-gl/cables/tree/develop/src/ops/base)). Good candidates:
  - **ToNormalMap_v2** (Sobel normals, [att_tonormal.frag](https://github.com/cables-gl/cables/blob/develop/src/ops/base/Ops.Gl.ImageCompose.ToNormalMap_v2/att_tonormal.frag)) as the first half of Phase 9's **Lighting** block;
  - **PixelSort_v2**, **Dither_v2**, **Kaleidoscope_v2**, **Noise.HexagonNoise_v2**, **Twirl_v4**, **Wobble_v2** and **Posterize_v2** as extra looks.
- **Why it helps us:** step 9.10 says "our own GLSL" for Lighting ([phase-9.md](20-build-plans/phase-9.md)). The plan's rule is "Reuse proven work" ([19](19-master-plan.md)). These shaders have been used in public cables patches for years.
- **Smallest version:**
  - port ToNormalMap into `src/vendor-ports/cables/` with a header naming the source and commit;
  - turn the macros into WebGL2 GLSL ES 3.0;
  - make the uniforms Params.
- **Fits:** [phase-9.md](20-build-plans/phase-9.md) step 9.10 (Lighting), and the looks list in [phase-6.md](20-build-plans/phase-6.md) step 6.21.
- **Effort:** S per shader.
- **Licence:** the cables core repo has **no LICENSE file**. Its `package.json` says `"license": "MIT"`, and its licence page says "Everything needed to run a cables patch is licensed under the MIT License" ([licence.md](https://github.com/cables-gl/cables/blob/develop/docs/md/faq/licence_payment/licence/licence.md)). Record both as evidence in `src/lib/licences.json` and [notes/AA](notes/AA-library-register.md). Adding the port needs your approval under the reuse rule ([20-build-plans README](20-build-plans/README.md) §1).
- **Risk:** the shaders assume cables' texture size uniform, so you have to pass `size = 1/resolution`. Every ported shader needs a golden-pixel test, under the existing determinism rules ([phase-6.md](20-build-plans/phase-6.md) step 6.12).

### 13. "Catch the next slow frame" — IDEA
- **What:** a HUD button with a threshold (default 33 ms). The next frame that runs over it is captured, with every layer's and node's time sorted slowest first. It stays on screen until you dismiss it.
- **From:** TouchDesigner's Performance Monitor "Frame Trigger": enter a threshold in ms, press Analyze, and the next frame over it is logged ([Performance Monitor](https://docs.derivative.ca/Performance_Monitor_Dialog)).
- **Why it helps us:** stutters are rare and quick. A live fps number cannot catch them, and a captured frame can.
- **Smallest version:** keep the last frame's per-layer `drawMs` ([phase-0.md](20-build-plans/phase-0.md) step 0.12 already reads it). When a frame is over the threshold, freeze a copy and list it.
- **Fits:** [phase-7.md](20-build-plans/phase-7.md) step 7.11 (the cook-time overlay shares the timings). It could also go into the Phase 0 HUD as a follow-up.
- **Effort:** S.
- **Risk:** none.

### 14. Commands that a script can run, in dev builds only — IDEA
- **What:** in `npm run dev` only, `window.__gac` exposes `run(commandId, args)`, `snapshot(layerId)` and `state()`. Playwright tests, and Claude Code with a browser tool, can then drive the app the way you do.
- **From:**
  - penumbra: "Every action in the app is also a command on a local JSON control channel. A script, or Claude Code, can build, change, run and photograph a network" ([README](https://github.com/alexanderalber/penumbra#readme));
  - OpenTouchDesigner's headless `otd render` and `otd stats` ([README](https://github.com/Ar9av/opentouchdesigner#readme));
  - Infinite's CLI and MCP server ([README](https://github.com/n1m21n/Infinite#readme)).
- **Why it helps us:** the command registry already exists in the plan ([phase-1.md](20-build-plans/phase-1.md) step 1.18). Every phase gate needs browser tests and break-ui passes ([20-build-plans README](20-build-plans/README.md) §3). A small handle makes those tests shorter and steadier than clicking through the interface.
- **Smallest version:** expose the registry's `run`, and the export pipeline's PNG of one layer, behind `import.meta.env.DEV`.
- **Fits:** [phase-1.md](20-build-plans/phase-1.md) step 1.18.
- **Effort:** S.
- **Risk:** it must never ship in a build. Add a test that the production bundle has no `__gac`. This is not a public API, which fits the personal-use rule.

### 15. A clock of its own for a group — later — IDEA
- **What:** a group (or object) gets Time Params: Offset, Speed and Hold (freeze at a frame). Everything inside it sees the changed time, so an animated group can be slid later or slowed down as one piece.
- **From:**
  - TiXL's time clips, which "scale or offset the source time it exposes to its sub-graph" ([Timeline help](https://help.tixl.app/using/Timeline/)), and its `TimeClip` and `Animator.GetLocalAnimationTime` code ([TimeClip.cs](https://github.com/tixl3d/tixl/blob/main/Core/Animation/TimeClip.cs), [Animator.cs](https://github.com/tixl3d/tixl/blob/main/Core/Operator/Animator.cs));
  - TouchDesigner, where "Every component can have its own Timeline" ([Timeline](https://docs.derivative.ca/Timeline)).
- **Why it helps us:** "Time offset per copy" ([phase-4.md](20-build-plans/phase-4.md) step 4.16) and the Loop extra ([phase-5.md](20-build-plans/phase-5.md)) cover copies and single values, but not "this whole flower starts 2 s later".
- **Smallest version:** Offset and Speed on groups only. The evaluator passes `t' = (t − offset) × speed` to the group's children.
- **Fits:** [phase-5.md](20-build-plans/phase-5.md) (controllers and timeline), as an optional step after 5.17.
- **Effort:** M.
- **Risk:** TiXL's own documentation warns that remapping "interacts with keyframe editing in surprising ways" ([Timeline help](https://help.tixl.app/using/Timeline/)). Keys must be shown in the group's own time. Wait until real artwork needs it.

### 16. Join per-pixel effects into one shader — later, only if measured — IDEA (from AGPL code)
- **What:** some effects work on one pixel at a time, such as colour, levels, posterize, gradient map and duotone. When several of these sit in a row, write them as GLSL snippets and join them into **one** shader, so the GPU makes one pass instead of five.
- **From:** Hydra. Each function is a GLSL snippet with a kind: `src`, `coord`, `color`, `combine` or `combineCoord` ([glsl-functions.js](https://github.com/hydra-synth/hydra-synth/blob/main/src/glsl/glsl-functions.js)). A chain like `osc(20).rotate(0.8).kaleid(4)` is turned into one fragment shader by nesting the snippets ([generate-glsl.js](https://github.com/hydra-synth/hydra-synth/blob/main/src/generate-glsl.js)). Coordinate steps are applied *before* the earlier steps, because they move where you read from.
- **Why it helps us:** Phase 6 runs effects through pixi-filters, one pass each ([19 Phase 6](19-master-plan.md)). A look with five colour steps at 4K costs five full-screen passes.
- **Smallest version:** none for now. First measure a real look in the Phase 6 perf scenarios. Join only our own colour-only blocks, never pixi-filters.
- **Fits:** [phase-6.md](20-build-plans/phase-6.md) step 6.12 (effects host), as a later optimisation.
- **Effort:** M–L.
- **Risk:** Hydra is AGPL, so **ideas only**: write it from scratch and never open Hydra's files while writing. One joined shader is also harder to debug than separate passes.

---

## 4. Deep dives: cables.gl, TiXL and Hydra

### cables.gl (browser, WebGL, MIT)

**How an op is written.** An op is one JavaScript file that runs with an `op` object in scope. It declares its ports by calling functions ([cables docs](https://cables.gl/docs/5_writing_ops/dev_hello_op/dev_hello_op), [Ops.Anim.AnimNumber.js](https://github.com/cables-gl/cables/blob/develop/src/ops/base/Ops.Anim.AnimNumber/Ops.Anim.AnimNumber.js)):

```js
const exe = op.inTrigger("exe"), value = op.inFloat("Value"), result = op.outNumber("result");
value.onChange = init;          // runs when the value port gets a new value
exe.onTriggered = () => { result.set(anim.getValue(CABLES.now() / 1000)); next.trigger(); };
```

Each op also has a JSON file beside it with an id, author, a changelog, docs text for each port, an example patch id and a port layout ([Ops.Anim.AnimNumber.json](https://github.com/cables-gl/cables/blob/develop/src/ops/base/Ops.Anim.AnimNumber/Ops.Anim.AnimNumber.json)). Our Code node already works this way: declared `params` become sliders ([nodes.js](../src/nodes/nodes.js) line 368). So does the plan's code-modifier contract ([phase-7.md](20-build-plans/phase-7.md) step 7.14).

**Ports and types.**
- **Two families of ports.** *Trigger* ports carry "do this now". *Value* ports carry numbers, strings, objects, arrays and textures. The old constants are `TYPE_VALUE 0`, `TYPE_TRIGGER 1`, `TYPE_OBJECT/TEXTURE 2`, `TYPE_ARRAY 3`, `TYPE_DYNAMIC 4` and `TYPE_STRING 5` ([constants.js](https://github.com/cables-gl/cables/blob/develop/src/core/constants.js)).
- **Many port helpers.** Ops can declare ports with helpers such as `inDropDown`, `inSwitch`, `inGradient`, `inCurve`, `inFile`, `inTexture` and `inArray` ([core_op.js](https://github.com/cables-gl/cables/blob/develop/src/core/core_op.js)).
- **Values push.** Setting a value sends it down every link at once, and calls `onChange` only when it really changed ([core_port.js](https://github.com/cables-gl/cables/blob/develop/src/core/core_port.js), `setValue`).
- **Triggers drive the frame.** The **MainLoop** op "updates all connected ports 60 times a second", and drawing happens in the order of the trigger wires ([trigger ports](https://cables.gl/docs/5_writing_ops/dev_creating_ports/dev_ports_trigger/dev_ports_trigger)).
- **For us:** our earlier note [C](notes/C-node-graphs.md) §7 already judged this model. Copy the per-port crash isolation and the error ids. Do not copy eager push, which does wasted work when two paths meet again downstream. Recommendations 1 and 3 come from here.

**Patch format.** A patch is JSON. Each op is saved as `{opId, objName, id, uiAttribs, portsIn: [...], portsOut: [...]}`, and each port saves its own value or animation ([core_op.js](https://github.com/cables-gl/cables/blob/develop/src/core/core_op.js), `getSerialized`). Things that exist only on screen, such as `uierrors`, `highlighted` and `heatmapIntensity`, are removed before saving (same function). That is a good habit: our session state, such as viewer slots, is kept out of the file in the same way ([phase-7.md](20-build-plans/phase-7.md) step 7.10).

**Timing and animation.**
- **Any port can be animated.** Make an input port animated from its menu, then drag the timeline to set keys ([timeline animation](https://cables.gl/docs/3_tools/timeline/animation)).
- **Curves.** The `Anim` class stores keys with about 28 easings and four loop modes: off, repeat, mirror and offset ([anim.js](https://github.com/cables-gl/cables/blob/develop/src/core/anim.js)).
- **For us:** our plan already has the same loop modes: repeat, repeat with offset, ping-pong and hold ([phase-5.md](20-build-plans/phase-5.md) line 239). It also uses d3-ease and bezier-easing, so there is nothing to port here.

**Performance tools.**
- **The Performance op** shows FPS and average frame time. You find the slow part by unplugging the trigger below it, branch by branch ([Performance op](https://cables.gl/docs/9_performance_optimization/01_tools/01_performance/performance)).
- **The Profiler** (Tools › Profile) measures CPU time per op and per subpatch ([profiler](https://cables.gl/docs/9_performance_optimization/01_tools/02_profiler/profiler_howto)), using `OpProfiler` ([core_op_profiler.js](https://github.com/cables-gl/cables/blob/develop/src/core/core_op_profiler.js)).
- **A heatmap** colours the ops in the editor (the `heatmapIntensity` attribute, [core_op.js](https://github.com/cables-gl/cables/blob/develop/src/core/core_op.js)).
- **For us:** our 7.11 cook-time overlay is the same idea, with monochrome shading ([phase-7.md](20-build-plans/phase-7.md)).

**Licence and reuse.** The core is MIT by its `package.json` and licence page, but has no LICENSE file. The UI repo shows MIT ([cables_ui](https://github.com/cables-gl/cables_ui)).
- **Worth reusing:** the GLSL shader files (recommendation 12).
- **Not worth reusing:** the engine. It is built on triggers and WebGL state, while ours is a pure function of time and makes shapes ([19 §2](19-master-plan.md), "Our node engine (kept: small, synchronous, deterministic)").

### TiXL (C#, MIT)

**Symbols and instances.**
- **Symbol.** A *Symbol* is a definition: its inputs, its child placements, its connections and its animations.
- **Child.** A *Symbol.Child* is one placement of a symbol inside another, with its own input values.
- **Instance.** An *Instance* is the running object ([Core/Operator](https://github.com/tixl3d/tixl/tree/main/Core/Operator)).
- **Graphs nest by default.** A composition is just a symbol whose children are other symbols, so every op can be opened.
- **For us:** our notes [C §8](notes/C-node-graphs.md) and [06](06-document-and-graph-model.md) already adopted this as "objects refer to each other; they never copy" ([19 §1](19-master-plan.md) rule 4), and as packaged generators ([phase-7.md](20-build-plans/phase-7.md) step 7.13).

**How it decides what to recompute.**
- **Two version numbers per slot.** Each slot's `DirtyFlag` keeps `SourceVersion` and `ValueVersion`. It is dirty when they differ, or when it is marked to run every frame ([DirtyFlag.cs](https://github.com/tixl3d/tixl/blob/main/Core/Operator/Slots/DirtyFlag.cs)).
- **Global numbering.** The source comment explains why versions are unique across *all* slots: after rewiring, a counter per slot "could hand it the very version it had already cached and the new value would be skipped".
- **Only some inputs recompute every frame.** Animated inputs get the `Animated` trigger, so only they recompute each frame ([DirtyFlagTrigger.cs](https://github.com/tixl3d/tixl/blob/main/Core/Operator/Slots/DirtyFlagTrigger.cs)).
- **For us:** Phase 1 already plans "a global version counter; no bump when a value is unchanged" ([19 Phase 1](19-master-plan.md)), which is the same lesson.

**Animation curves, and how the timeline meets the graph.**
- **Keys live on inputs.** Each animated input has `Curve`s kept in the symbol's `Animator` ([Animator.cs](https://github.com/tixl3d/tixl/blob/main/Core/Operator/Animator.cs)). Curves use constant, linear, spline or Bezier interpolation, and four rules for before the first key and after the last: constant, cycle, cycle with offset, oscillate ([Core/Animation](https://github.com/tixl3d/tixl/tree/main/Core/Animation)).
- **Adding a key.** In the editor you Alt-click a parameter to add the first key. You edit keys in a dope sheet, or in a curve editor beside it ([Timeline help](https://help.tixl.app/using/Timeline/)).
- **Time units.** Time can be shown in bars (from the project's BPM), seconds or frames (same page).
- **Time clips.** Time-clip ops are only evaluated while the playhead is inside them, and they can remap time for their sub-graph (same page).
- **For us:** our plan matches this. Keys are one kind of controller on a Param, there is a curve editor ([phase-5.md](20-build-plans/phase-5.md) step 5.15), and keying is cycle-aware ([19 Phase 5](19-master-plan.md)). Two things are new: hover-and-blend variations (recommendation 5) and a clock per group (recommendation 15).

### Hydra (browser, JavaScript, AGPL)

**The chained API.**
- **A chain of methods.** A sketch is one chain: `osc(20, 0.1, 0.8).rotate(0.8).kaleid(4).out(o0)` ([README](https://github.com/hydra-synth/hydra#readme)).
- **53 functions in five kinds.** The engine counts 9 `src` (sources), 10 `coord` (move pixels), 16 `color`, 7 `combine` and 11 `combineCoord` (use a second chain to blend, or to move pixels) ([glsl-functions.js](https://github.com/hydra-synth/hydra-synth/blob/main/src/glsl/glsl-functions.js)).
- **Four buffers each way.** There are four outputs `o0`–`o3` and four sources `s0`–`s3` ([hydra-synth.js](https://github.com/hydra-synth/hydra-synth/blob/main/src/hydra-synth.js)). Feedback is just reading your own output, `src(o0)`.
- **Live arguments.** Any argument can be a number, a function such as `() => time`, or an array that steps through values, with `.fast()`, `.smooth()` and `.ease()` ([array-utils.js](https://github.com/hydra-synth/hydra-synth/blob/main/src/lib/array-utils.js)).
- **One shader per chain.** Each chain becomes one fragment shader ([generate-glsl.js](https://github.com/hydra-synth/hydra-synth/blob/main/src/generate-glsl.js)).

**Does it fit our node graph?** Not directly.
- **Different data.** Hydra makes *pixels*. Our graph makes *shapes* ([19 §1](19-master-plan.md)). A Hydra chain *would* map neatly to nodes: one node per function, and `combine` nodes with a second input. But that would be a second, pixel-only graph inside the app. The plan's ISF-style ShaderGraph is already the place for shader generators ([P4](notes/P4-gpu-shaders-sims.md) §1).
- **Arguments.** Hydra's arrays and functions as arguments match our controllers: Steps, Formula and Code ([19 §1](19-master-plan.md)). We already have them.

**Does it fit our code layers?** Technically yes, legally no, as a built-in.
- **It needs shims.** It needs `self.window = self` and `hydra.tick(dt)` in a worker ([P5](notes/P5-library-compat-matrix.md), Hydra row).
- **AGPL.** The app's HTML export would ship Hydra inside your pages, and the AGPL would then apply to them ([P5](notes/P5-library-compat-matrix.md) licence table). Under the plan's rules, GPL and AGPL code is ideas only ([19](19-master-plan.md)).
- **What we can do:** keep Hydra out of the app. If you ever want it for a personal sketch, you load it yourself in your own p5 or Canvas layer's code. That is your code, not the app's. The idea worth keeping is recommendation 16.

---

## 5. Things NOT to copy

| Thing | From | Why not |
|---|---|---|
| A separate node family for each kind of data (TOP, CHOP, SOP, DAT…) | TouchDesigner | Our graph has one main kind of data, shapes, with a few value types. More families would make the graph harder for a beginner and would split the document model ([19 §1](19-master-plan.md), six rules). |
| Python, or any `eval`, in every parameter | TouchDesigner | Our Formula controller is a whitelist compiler, tested by fuzzing never to reach `globalThis` ([phase-5.md](20-build-plans/phase-5.md)). Free-form scripting in every field would undo that. |
| The Replicator (copies of nodes from a table) | TouchDesigner | Show-control feature. Copies of *shapes* are what art needs, and they are planned ([phase-4.md](20-build-plans/phase-4.md)). |
| Time slicing | TouchDesigner | We compute exact frames from document time ([19 §1](19-master-plan.md), "Time is an input like any other"), so there are no dropped samples to catch up. |
| Eager "push" value propagation and a trigger-ordered render loop | cables.gl | It does wasted work when paths meet again, and it hides drawing order in wire order ([C §7](notes/C-node-graphs.md)). Our evaluator is pull-based and versioned ([19 Phase 1](19-master-plan.md)). |
| The whole cables engine or editor | cables.gl | It would replace our small engine, which the plan keeps on purpose ([19 §2](19-master-plan.md)). Take shaders only. |
| Any Hydra code, or a built-in "Hydra layer" | Hydra | AGPL. It would affect your exported pages ([P5](notes/P5-library-compat-matrix.md)). |
| Projection mapping, DMX, Art-Net, NDI, Spout, OSC, MIDI learn | penumbra, Infinite, Guipper, OpenTouchDesigner | Desktop show tools. Outside a personal drawing app in the browser. Live inputs are already scoped in [P3](notes/P3-live-inputs.md). |
| Branching, condition-driven timelines | ossia score | They are for interactive shows. Our signal track (bursts, re-seeds, palette switches) is enough ([phase-5.md](20-build-plans/phase-5.md) step 5.16). |
| A built-in AI assistant that builds patches | OpenTouchDesigner, penumbra (MCP), Infinite (MCP) | Product work. You already use Claude Code, and recommendation 14 gives it a test handle in dev builds. API keys and chat are out of scope for a personal tool. |
| Text project files with one node per line, for git merges | penumbra, OpenTouchDesigner | Made for teams merging changes. We have a single user and a JSON project with a schema ([19 Phase 1](19-master-plan.md)). |
| Live Java component reloading and a distributed actor runtime | PraxisLIVE | Wrong language and far too heavy. Fork and code modifiers already give "edit a built-in while it runs" ([phase-7.md](20-build-plans/phase-7.md) step 7.14). |
| A full DAW: synths, mixer, VST hosting | Infinite | Out of scope. The plan stops at an audio track and an audio level controller ([phase-9.md](20-build-plans/phase-9.md) step 9.11). |
| A desktop 3D renderer: path tracer, PBR, cloth | Infinite, TiXL, penumbra | The plan is 2D, with WebGL2 through Pixi ([19 §5](19-master-plan.md), "Not now: WebGPU"). |

---

## 6. Where these would go, by phase

This is only a map. Each item still needs your go-ahead, and then a line in the phase file.

| Phase file | Recommendations |
|---|---|
| [phase-1.md](20-build-plans/phase-1.md) | 1 (node versions), 14 (dev command handle) |
| [phase-4.md](20-build-plans/phase-4.md) | 1 (modifier versions), 3 (warnings, bubbling), 7 (search keywords), 8 (Present controls) |
| [phase-5.md](20-build-plans/phase-5.md) | 5 (hover and blend variations), 9 (drag to link), 10 (controllers table), 15 (group clock, later) |
| [phase-6.md](20-build-plans/phase-6.md) | 12 (cables shaders as looks), 16 (joined shaders, only if measured) |
| [phase-7.md](20-build-plans/phase-7.md) | 2 (why it recomputed), 3 (warnings in nodes), 4 (last good result), 6 (Freeze), 13 (slow-frame capture) |
| [phase-9.md](20-build-plans/phase-9.md) | 11 (Feedback recipes), 12 (cables ToNormalMap for Lighting) |

Items 2, 3 and 4 could also go into today's node engine ([src/nodes/nodes.js](../src/nodes/nodes.js)) right away, since they are small. But the plan is paused after Phase 0, so that is your call.

---

## 7. Sources

**TouchDesigner (Derivative documentation)**
- Operator families: https://docs.derivative.ca/Operator
- Cooking: https://docs.derivative.ca/Cook
- Flags: https://docs.derivative.ca/Flag
- Viewers: https://docs.derivative.ca/Viewer
- Parameters and modes: https://docs.derivative.ca/Parameter
- Binding: https://docs.derivative.ca/Binding
- Export: https://docs.derivative.ca/Export
- Custom parameters: https://docs.derivative.ca/Custom_Parameters
- Palette: https://docs.derivative.ca/Palette
- Perform mode: https://docs.derivative.ca/Perform_Mode
- Replicator: https://docs.derivative.ca/Replicator_COMP
- Instancing (Geometry COMP): https://docs.derivative.ca/Geometry_COMP
- Feedback TOP: https://docs.derivative.ca/Feedback_TOP
- Timeline: https://docs.derivative.ca/Timeline
- Time slicing: https://docs.derivative.ca/Time_Slicing
- Performance Monitor: https://docs.derivative.ca/Performance_Monitor_Dialog
- Info CHOP: https://docs.derivative.ca/Info_CHOP
- Error DAT: https://derivative.ca/UserGuide/Error_DAT
- Troubleshooting (error markers on COMPs): https://derivative.ca/UserGuide/Troubleshooting_in_TouchDesigner
- POPs: https://docs.derivative.ca/POP
- POPs announcement (2024-05-19): https://derivative.ca/community-post/pops-new-operator-family-touchdesigner/69468
- 2025 official release: https://derivative.ca/community-post/2025-official-update/73153
- Python: https://docs.derivative.ca/Python

**penumbra**
- Repository: https://github.com/alexanderalber/penumbra
- README: https://github.com/alexanderalber/penumbra#readme
- Architecture: https://github.com/alexanderalber/penumbra/blob/main/ARCHITECTURE.md
- Licences: https://github.com/alexanderalber/penumbra/blob/main/LICENSE-MIT and https://github.com/alexanderalber/penumbra/blob/main/LICENSE-APACHE
- Releases: https://github.com/alexanderalber/penumbra/releases

**Infinite**
- Repository and README: https://github.com/n1m21n/Infinite
- Licence: https://github.com/n1m21n/Infinite/blob/main/LICENSE
- Website: https://infinitedevices.org/

**ossia score**
- Website: https://ossia.io/
- Repository: https://github.com/ossia/score
- Licence: https://github.com/ossia/score/blob/master/LICENSE.txt
- Releases: https://github.com/ossia/score/releases

**OpenTouchDesigner**
- Repository: https://github.com/Ar9av/opentouchdesigner
- Licence: https://github.com/Ar9av/opentouchdesigner/blob/main/LICENSE
- Guide: https://github.com/Ar9av/opentouchdesigner/blob/main/docs/GUIDE.md

**PraxisLIVE**
- Website: https://www.praxislive.org/
- Repository: https://github.com/praxis-live/praxis-live
- Licence: https://github.com/praxis-live/praxis-live/blob/master/LICENSE.md

**cables.gl**
- Core repository: https://github.com/cables-gl/cables
- UI repository: https://github.com/cables-gl/cables_ui
- Licence page: https://github.com/cables-gl/cables/blob/develop/docs/md/faq/licence_payment/licence/licence.md
- npm: https://www.npmjs.com/package/@cables/cables
- Code read:
  - https://github.com/cables-gl/cables/blob/develop/src/core/core_op.js
  - https://github.com/cables-gl/cables/blob/develop/src/core/core_port.js
  - https://github.com/cables-gl/cables/blob/develop/src/core/anim.js
  - https://github.com/cables-gl/cables/blob/develop/src/core/constants.js
  - https://github.com/cables-gl/cables/blob/develop/src/core/core_op_profiler.js
- Ops: https://github.com/cables-gl/cables/tree/develop/src/ops/base
- Docs:
  - https://cables.gl/docs/5_writing_ops/dev_hello_op/dev_hello_op
  - https://cables.gl/docs/5_writing_ops/dev_creating_ports/dev_ports_trigger/dev_ports_trigger
  - https://cables.gl/docs/3_tools/timeline/animation
  - https://cables.gl/docs/9_performance_optimization/01_tools/01_performance/performance
  - https://cables.gl/docs/9_performance_optimization/01_tools/02_profiler/profiler_howto

**TiXL**
- Repository: https://github.com/tixl3d/tixl
- Licence: https://github.com/tixl3d/tixl/blob/main/LICENSE.txt
- Code read:
  - https://github.com/tixl3d/tixl/blob/main/Core/Operator/Slots/DirtyFlag.cs
  - https://github.com/tixl3d/tixl/blob/main/Core/Operator/Slots/DirtyFlagTrigger.cs
  - https://github.com/tixl3d/tixl/blob/main/Core/Operator/Animator.cs
  - https://github.com/tixl3d/tixl/blob/main/Core/Animation/TimeClip.cs
  - https://github.com/tixl3d/tixl/tree/main/Core/Animation
- Help:
  - https://help.tixl.app/using/Timeline/
  - https://help.tixl.app/using/PresetsAndSnapshots/

**Guipper**
- Repository: https://github.com/guipper/Guipper
- Licence: https://github.com/guipper/Guipper/blob/main/LICENSE

**Hydra**
- Editor: https://github.com/hydra-synth/hydra
- Engine: https://github.com/hydra-synth/hydra-synth
- Licences: https://github.com/hydra-synth/hydra/blob/main/LICENSE and https://github.com/hydra-synth/hydra-synth/blob/main/LICENSE
- npm: https://www.npmjs.com/package/hydra-synth
- Code read:
  - https://github.com/hydra-synth/hydra-synth/blob/main/src/glsl/glsl-functions.js
  - https://github.com/hydra-synth/hydra-synth/blob/main/src/generate-glsl.js
  - https://github.com/hydra-synth/hydra-synth/blob/main/src/lib/array-utils.js

**Our own files cited**
- [19-master-plan.md](19-master-plan.md)
- [20-build-plans/README.md](20-build-plans/README.md) and [CONSISTENCY.md](20-build-plans/CONSISTENCY.md)
- Phase files: [phase-0.md](20-build-plans/phase-0.md), [phase-1.md](20-build-plans/phase-1.md), [phase-4.md](20-build-plans/phase-4.md), [phase-5.md](20-build-plans/phase-5.md), [phase-6.md](20-build-plans/phase-6.md), [phase-7.md](20-build-plans/phase-7.md), [phase-9.md](20-build-plans/phase-9.md)
- Notes: [C](notes/C-node-graphs.md), [K](notes/K-graphite-nodebox-houdini.md), [P3](notes/P3-live-inputs.md), [P4](notes/P4-gpu-shaders-sims.md), [P5](notes/P5-library-compat-matrix.md), [AA](notes/AA-library-register.md)
- Code: [src/nodes/nodes.js](../src/nodes/nodes.js) and [src/components/node-editor.tsx](../src/components/node-editor.tsx)

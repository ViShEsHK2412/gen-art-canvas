# I. OpenProcessing 2D generative-art survey (2026-12-08)

## Method and access notes

- **Public API**: `https://openprocessing.org/api/sketch/<id>` and `/api/sketch/<id>/code` returned **HTTP 429** ("Direct requests are subject to very low rate limits... create an API token") from the very first call, from both curl and the browser. I did not create a token or log in.
- **curl/WebFetch of sketch pages**: blocked by a Cloudflare challenge (HTTP 403, or the challenge HTML).
- **What worked**: Chrome (claude-in-chrome). The Cloudflare check passed on its own, with no CAPTCHA. The Discover page (`/discover/#/trending`, `#/generativeart`, `#/particles`, `#/pattern`, `#/shader`, `#/physics`, `#/math`, `#/dataviz`, `#/AI`, `#/3D`) produced about 576 unique sketch IDs and titles. A sketch page's HTML embeds `var sketch = {...}`, which holds the title, author, engine URL, libraries, tags, instructions and **full source of every code tab**. I fetched sketch pages one at a time with backoff (at most 1 every 6 s, waiting 60 s after any 429). The site rate-limited me at first, so I slowed down. In total I parsed **136 unique sketches**: 29 are 3D (WEBGL with 3D primitives or tagged 3d) and 8 are near-identical forks of one large `@ngsm` template, which leaves **about 99 distinct 2D sketches** analysed from code.
- **Feature detection**: a regex scan of each sketch's code, with comments stripped, flagged API usage. Examples: `loadPixels/pixels[]`, `createGraphics`, `blendMode`, `drawingContext.*`, `noise`, `randomSeed`, `mouse*/key*`, `createCapture`, `FFT`, `ml5`, and whether `background()/clear()` appears inside `draw()`. I spot-checked about 15 sketches by reading code excerpts. Topic flags such as "CA", "ray", "recursion" and "subdiv" are noisy keyword hits, so I used them only when a title, tag or code excerpt confirmed them.
- **Not accessed**: curation pages (`/curation/...`) and tag browse (`/browse/?q=...`). I skipped them to stay under the rate limit. A web search turned up only older single sketches (for example, reaction-diffusion 2315240 and 4222, circle packing 11727, Truchet 2531714), which I did not open. I also found a Hugging Face dataset (t14n/openprocessing-sketches, about 11.6k–23k sketches with code, built from curations 78544 and 88104 plus heavy-hitter users such as @u110137). The user declined fetching it, so I did not use it.
- **Sampling bias**: Trending (top about 50) contains curated, high-quality work from regulars such as @ronikaufman, @okazz, @epi, @chubas, @atzedent, @u110137 (Ivan Rudnicki), @ntsutae, @garabatospr and @kfahn. The category tabs are recency feeds, so they also contain student and novice work ("My Sketch", AI-made games, number-counter "LNGI" forks). I kept some of those because they show the long tail.

## Sampled 2D sketches (observed from code + metadata)

Legend: **I** = interactive (M=mouse, K=keyboard, W=webcam, A=audio-in, S=sound out), **An/St** = animated/static (static = `noLoop` or draws once), **Accum** = `draw()` never clears, so frames accumulate. Libraries are p5.js only unless listed. URL = `https://openprocessing.org/sketch/<id>`.

| id | title | author | technique (observed) | libs / engine | I | An/St | notable low-level features |
|---|---|---|---|---|---|---|---|
| 3019066 | Leaves | @chubas | watercolor/brush leaves, regenerate on click | p5 2.3.3 + **p5.brush** | M | St (click regen) | p5.brush (WEBGL-backed brush sim); tags watercolor |
| 3003523 | Divide | @ntsutae | recursive/space division driven by mouse | p5 1.11 (fork of Particle Life demo) | M | An | `beginShape`; no bg clear in draw |
| 2995996 | linescape | @coreysj | image-traced scrolling lines ("Tracer", "ScrollingTracer" classes) | p5 1.11 | – | An | `loadImage`, `loadPixels/pixels[]`, `get()`, 3 code tabs |
| 3012850 | Flip (Night & Day) | @atzedent | full-screen fragment shader | raw WebGL2, HTML mode (vert.glsl/frag.glsl tabs) | M,K | An | GLSL; separate .glsl files |
| 3017691 | Leaves (shader) | @atzedent | 2D fragment shader (tag "2d") | raw WebGL, HTML mode | M,K | An | GLSL, noise in shader |
| 2999191 | Binary | @atzedent | 2D shader | raw WebGL, HTML mode | M | An | GLSL |
| 2986290 | Tunnel | @atzedent | 2D tunnel shader (tag "2d") | raw WebGL, HTML mode | M,K | An | GLSL |
| 2971896 | Fluid | @atzedent | fluid-look shader (tagged 3d, raymarched look) | raw WebGL | M,K | An | GLSL |
| 3008056 | Folded Papers #WCCChallenge "Flip" | @epi | paper-fold geometry, scenes | p5 + p5-epi-colors (palette lib) | M | An | `randomSeed`+`noiseSeed`, `copy()`, double-click new scene |
| 3002497 | Sliced Image #WCCChallenge "Rain" | @epi | slicing/displacing photo strips | p5 2.3 | M | An | `loadImage`, `clip()`, `copy()`, `get()`, noise |
| 3028834 | Rotated Diamonds #WCCChallenge "Jewel" | @epi | subdivided rotated diamond tiling | p5 1.11 | M,K | An | seeded noise and random, 75 hex colors |
| 2964138 | Fire #WCCChallenge "Beautiful Burnout" | @epi | animated fire forms | p5 2.2 + p5-epi-colors | M,K | An | `blendMode`, `noLoop` toggling, fullscreen |
| 2966972 | Chaos2Order #WCCChallenge "Balls" | @epi | balls ordering by area (packing-like) | p5 2.3 (WEBGL canvas) | M,K | An | `blendMode` |
| 2985636 | Abstract Tunnel #WCCChallenge | @epi | 2D nested tunnel shapes | p5 2.3 + p5-epi-colors | M | St (regen) | `clip()`, `copy()`, noise |
| 2980511 | Hatched Flight #WCCChallenge "Drone" | @epi | hatched line drawing, **SVG export** ("S to save svg") | p5 (SVG) | K | An | smooth-noise functions, plotter-style |
| 2989365 | maquinitas recursivas | @garabatospr | recursive circles (`recCircle`) | p5 2.3 | – | An | `randomSeed`, HSB |
| 3041900 | sombras | @garabatospr | shadows / alpha layering | p5 2.3 | – | An (accum) | `randomSeed`, HSB, alpha fills, no clear |
| 2975369 | laberinto | @garabatospr | maze/pattern with drop shadows | p5 2.2 + **p5.pattern** | – | St | `drawingContext.shadowBlur` |
| 2990045 | Clock | @ntsutae | typographic clock | p5 1.11 | – | An | `text()` |
| 3008797 | Dancing with Friends and Enemies | @ntsutae | particle-life–style attraction/repulsion | p5 2.3 | – | An | classes, shapes |
| 2967659 | Particle Life Demo | @ntsutae | particle life (N types, attraction matrix), mouse repels | p5 1.11 | M | An | about 1000 particles, `background(0)` per frame |
| 2998051 | 10 PRINT | @humanbydefinition | 10 PRINT maze in a C64 text-mode look | textmode-style renderer (tags textmode, c64) | – | An | character-grid rendering |
| 3035379 | 364 | @ronikaufman | rectangle/square packing, animated sliding rects | p5 1.6 | – | An | 2 `createGraphics` buffers, `get()` |
| 3021496 | 362 | @ronikaufman | square packing (graph) | p5 1.6 | – | An | offscreen buffers |
| 3059490 | 16 x 20 (animated) | @ronikaufman | checkerboard square packing, glitch | p5 1.4 | – | An | minimal |
| 3046302 | Circles in Squares | @ronikaufman | quadtree subdivision + graph colouring (DSatur) | p5 1.6 | – | St (`noLoop`) | algorithmic colouring |
| 2982301 | Ppattern | @ronikaufman | square-packing pattern | p5 1.11 | – | An | – |
| 2978325 | Network | @ronikaufman | animated checkerboard network | p5 1.11 | – | An | offscreen buffer composited |
| 2993522 | 260822a | @okazz | geometric motion graphics | p5 1.11 | – | An | `drawingContext` + `clip()` |
| 3039167 | 261020a | @okazz | wave-driven geometric animation | p5 2.3 | – | An | HSB palette |
| 3049874 | Revolutions? | @MathyCathy | rotating circles (math art) | p5 2.3 | M,K | An | offscreen buffer |
| 3065346 | Colorful Waves (WCC "Waveforms") | @sellis | sine waves | p5 2.4 | – | An | tiny (1.1 KB) |
| 2998335 | tp5_260831_CircleLine | @Haukun | tweet-size noise circles (#つぶやきProcessing) | p5 | – | An | code-golf |
| 2962993 | Hypnotic Ripples (homage) | @Kazoops | tweet-size circle grid ripple | p5 | – | An | **`background(0,10)` translucent trails** |
| 2975482 | Log-Polar Conformal Warp | @Kazoops | tweet-size conformal map | p5 | – | An | code-golf |
| 2965117 | Kishōtenketsu: Four-Act Generative Story | @Kazoops | narrative generative animation with text | p5 1.11 | – | An | `noiseSeed`, `copy()`, text |
| 2974309 | RADIOACTIVITY (Kraftwerk homage) | @Kazoops | glowing waves + text | p5 1.11 | – | An | `shadowBlur` glow |
| 3021507 | Long Division | @u110137 (Ivan Rudnicki) | typographic long division, click | p5 2.3 | M | An | `loadFont`, `text()` |
| 2979451 | Digital Didgeridoo | @u110137 | audio-reactive waveform, mouse controls pitch | p5 1.11 + **p5.sound** | M,S | An | **FFT**, `blendMode`, noise |
| 2986999 | Sunset Variations | @u110137 | layered landscape variations | p5 1.11 | M | An | `filter()`, `blendMode` |
| 2988582 | Superellipse Clock | @kfahn | superellipse clock | p5 | – | An | 68 hex colours |
| 3069069 | Labyrinth | @kfahn | maze from font glyph via framebuffer pixels | p5 (WEBGL canvas) | GUI | An | **`createFramebuffer`**, `fb.pixels`, `loadFont`, `filter()` |
| 2895135 | Julia Kaleidoscope | @kfahn | Julia-set fractal in shader | p5 | M, GUI | An | GLSL fractal |
| 2963899 | lantern sunset | @fuzzle | layered city/lantern silhouettes with gradient palettes | p5 2.3 | K | St | `clip()`, dithering keyword, 124 hex colours |
| 2978746 | 2026-07-11 | @Senbaku | gradient-filled bezier shapes, clipped | p5 1.11 | – | An | **`createLinearGradient`, `setLineDash`**, `clip()`, offscreen buffer, seeded |
| 2977419 | Lines #1 | @sihan | noise line drawing | p5 1.11 | K (save) | St | `noLoop`, `save()` |
| 2983089 | curved fill v2 | @u261766 | Bauhaus flood-fill composition | p5 | M | St (regen) | `get()` flood fill, 35 hex palette |
| 2966104 | Zen Pots | @prakhar | generative pottery illustration | p5 1.7 | – | St | offscreen layers, `lerpColor`, recursive sticks |
| 2985581 | 圖騰 (totem) | @FEKO | **Truchet** totem (Mesoamerican) | p5 1.9 + p5.flex | – | St | `pixelDensity(4)`, curveVertex, 99 hex |
| 2964618 | Burned out | @chubas | variable-font typography, plotter | p5 2.3 + **p5.FIP** (filters) + **p5.plotSvg** | K | An | shader filter, SVG export |
| 3031868 | Gemstones | @chubas | brushed gemstone facets (polygon decomposition) | p5 2.3 + p5.brush + decomp.js | – | St | `clip()`, recursion |
| 2978869 | Maze Algorithms | @kiantiong | maze generation algorithms, Voronoi-ish clipping | p5 2.3 | – | St | polygon clipping (`clipEdge`), 58 KB |
| 2965588 | Reignition | @nehanaik | ember particles, click to reignite | p5 1.11 | M,K | An | `blendMode`, curveVertex, save |
| 2963566 | Ashes of Attention | @nehanaik | particle network, click pulse | p5 1.11 | M,K | An | `blendMode`, noise |
| 2969080 | Sphere works | @nehanaik | 2D pseudo-sphere particles | p5 1.11 | M | An | `copy()` |
| 2985707 | Multi Dotted Random Walker 2 | @gkaneto | random walkers with trails | p5 1.11 | M | An | noise, HSB |
| 2985391 | TOONEL // Engine | @ixtam | 2D pseudo-3D tunnel, mouse steers | p5 1.11 | M,K, DOM UI | An | `shadowBlur`, `blendMode`, offscreen |
| 2972296 | Quasar Bit | @u330489 | noise particles | p5 1.11 | – | An (accum) | HSB, no clear |
| 2972858 | Starry Swirly Night | @LeroyJenkins | 1000 particles take colour from an image, swirl around click-placed attractors | p5 1.4 | M | An (accum) | `loadImage` + `get()` per particle |
| 2970753 | curliness clay | @iaigurjao | image-sampled particles | p5 1.5 + OPC | – | An (accum) | `loadImage` |
| 2979850 | Sticky Particles HD | @u504162 | particles fill text mask (text drawn to buffer, pixels read) | p5 1.11 | – | An | **text → `createGraphics` → `pixels[]` sampling** |
| 2976216 | Cherenkov Breathes | @robred | glowing particles | p5 1.11 | – | An | `blendMode` (additive glow) |
| 2987347 | Echoes of Expansion | @megamitts | expanding particle rings | p5 | – | An (accum) | – |
| 2982115 | Particle Fireworks | @AuroraSage | fireworks particles | p5 1.11 | M,K, DOM UI | An | `shadowBlur` |
| 2985246 | Random Particles | @AuroraSage | 3000 particles | p5 1.11 | M | An | – |
| 2964633 | rainbow ebat | @paulinhofoster | **GPU particles via WebGL2 transform feedback** | p5 (WEBGL) + raw `gl.*` | M | An | `gl.createVertexArray/createBuffer`, tags "transform feedback" |
| 2959304 | waves | @u310955 | **flow field**, 3000 particles, noise angle | p5 0.6 | – | An (accum) | `background(0)` once, never cleared |
| 2867233 | topoRivere - 3 | @jubalsmith | noise flow-field topo lines for **plotter** | p5 1.11 + **p5.plotSvg** | K | St | `randomSeed`, SVG export |
| 2953948 | Color smoke | @trumpliu | noise smoke lines | p5 0.5.7 | – | St/accum | `noiseSeed`, HSB |
| 2941094 | Murmuration | @trumpliu | **boids** flock (150) + predators | p5 1.11 | – | An | background image |
| 2944742 | KVRMA Woven Embroidery | @trumpliu | procedural textile weaving | p5 1.11 | M,K | St (regen) | pixels, `filter()`, seeded |
| 2943367 | Fern | @trumpliu | IFS fern | **Processing.js 1.4.8** (Java mode) | – | St | `get/set` points |
| 2961942 | 重紡 | @XOuox | cloth/thread physics, 3 stages | p5 1.9 | M,K | An | verlet-like constraints |
| 2920748 | Cloth!! | @u591864 | 2D verlet cloth, click to move, D deletes | p5 1.10 | M,K | An | springs |
| 2941443 | Wobbly Swarm | @u582033 | soft swarm balls | p5 0.5.16 | M,K | An | `shadowBlur` |
| 2962165 | Newtonian plinko | @RomaPervushin | plinko physics game | p5 2.3 | M,K | An | 50 KB hand-rolled physics |
| 2943812 | boneka | @u594013 | hand-gesture puppet with physics | **p5play** + **ml5** | **W** | An | webcam, hand tracking |
| 2943989 | BioSim-Z | @Alvarez | agent sim (zombies/humans) | p5 1.11 | M,K, DOM UI | An | agents |
| 2902555 | Colorful Trees 4K | @bourneidentity | **recursive fractal trees** (`CreateBranch`) | p5 1.5 | M (save) | An (accum) | – |
| 2930166 | Gradient Rush 4K | @bourneidentity | gradient geometric pattern | p5 1.9 + **GSAP** | M (save) | An | canvas gradients, 816 hex colours |
| 2925326 | My Sketch2 | @u122405 | geometry/gradation pattern (same template family) | p5 1.11 | – | An | **`drawingContext.filter` (CSS blur)**, `shadowBlur` |
| 2921439 | Wavey Radial test | @u594176 | radial square wave pattern | p5 1.11 | – | An | `copy()` |
| 2860176 | Particle Flowers | @u583556 | particle flowers | p5 1.11 | – | An | – |
| 2898897 | à voir | @nousnouss | collision-constrained rects + text | p5 + **p5.collide2d** | M | An | – |
| 2881718 | De Stijl Advanced Viewer – Type | @u321939 | Mondrian subdivision + type, shader post | p5 1.11 + **lil-gui** | GUI | St | WEBGL shader post, `loadFont` |
| 2882048 | NET.ART // identity breach | @missionkg | face-tracked glitch interface | p5 1.11 + **ml5** | W,M,K | An | webcam, `blendMode`, `tint`, offscreen |
| 3043645 | p5.strands + ml5: blur around face | @davepagurek | face-mask blur | p5 2.3 + ml5 | W | An | **p5.strands** shader filter |
| 2985676 | Gradient mapping photobooth | @davepagurek | webcam gradient-map filter | p5 2.3 | W | An | shader `filter()` |
| 2977718 | OPC MIDI | @msawired | MIDI-controller-driven visuals | p5 1.4 + OPC lib | MIDI, K | An | Web MIDI |
| 2861845 | Man vs Dragon Game | @u583491 | choice-based game | p5 + p5.sound | M,S | An | images, text |
| 2975106 | 2D Rubic Cube | @blykmonky | puzzle toy | p5 1.11 | M | An | arcs |
| 2909628 | untitled | @u592238 | particles + shader | p5 1.4 (WEBGL) | – | An | pixels, gradients, `setLineDash`, offscreen |
| 2986050, 2966952, 2966967, 2900025, 2900246, 2903942 | Shader_2608xx / untitled 2026_xxxx series | @samuelyan | daily 2D GLSL fragment shaders | p5 1.9 WEBGL | M | An | GLSL |
| 2963533 | Shader Swirls 4K | @bruveping | GLSL swirls | p5 1.4 | M (save) | An | GLSL |
| 2969025, 2969028 | 靈 / Not Safe inverted | @di00go | Genuary GPU shader particles (WebGL2) | HTML/WebGL2 | – | An | 5–8 code tabs |

Excluded as 3D (observed WEBGL with 3D primitives or tags), for reference: 3073188 Labyrinth (ii), 3063032 Escher Reflective Sphere, 3006412 girl01, 2994531 Record Groove, 3026321 261003a, 3078159 Space Dust, 2978719 Maze, 2968872 Balls, 2984836 Masonry Tunnel, 2983693 sphereworks, 2983658 spiral, 2966433 Perpetual Motion, 2955000 Textured Cloth Simulation, 2938515 Möbius Roll, 2969123 Kintsugi Sphere, 2984802 Tunnel of Love, 2900905 CRT Cube to Sphere, 2986203 GenArtMachinaV3, 2979220 Quick Draw Drone Show, 2981523 Drone (shader), and others.

Seen only as titles in listings (no code read; listed only for breadth): 2984690 "feko Reaction-Diffusion", 2971133 "Multi Maze - Triangle Style", 2971704 "QuadMosaicFork", 2942211 / 2954351 "RE:BubbleChamber", 2942931 "Neural Waterfall", 2941162 "plant_growing", 2983221 "Fluid particle simulation", 2984549 "The Big Bang", 2942313 "Gaussian Free Field", 2961647 "Hello pegs", 2889754 "Hilbert", 2899204 "Pixel Collapse", 2893519 "Liquid Gold", 2888913 "Magical trail shader", 2931479 "Dynamic K-Means", 2872371 "Concentric Sound 4K", 2908672 "Minimum distance to n...", 2998152 "Riemann Globe", 3002582 "Eisenstein Music Visua...", 2995768 "ComplexBruh(a, b)", 3000930 "Exclusion Blob".

## Aggregate feature counts (about 99 distinct 2D sketches, regex-detected)

| feature | count | notes |
|---|---|---|
| animated (uses frameCount/millis/deltaTime) | 58 | most work is animated; about 22 are static or regenerate on click (`noLoop`, or draw once) |
| `draw()` exists but never calls background/clear | 54 | of these, about 26 are true accumulation (animated, non-shader) and the rest are static or shader. 14 more use a **translucent background** (`background(c, alpha)`) for trails |
| mouse input | 47 | click-to-regenerate is the most common use, then attract/repel and drag |
| keyboard input | 28 | save (S), regenerate (R), mode toggles |
| classes (agents, particles) | 42 | |
| `noise()` | 35 | `noiseSeed` 7, `randomSeed` 10 |
| alpha fills/strokes | 30 | |
| `pixelDensity()` set explicitly | 28 | hi-res export (2 to 4x), "4K" sketches |
| `beginShape`/`vertex` | 27 | curveVertex 4, bezier 3 |
| GLSL shaders (incl. raw WebGL HTML-mode and p5 filter shaders) | 23 | about 15 are pure full-screen fragment shaders |
| external libraries | 22 | see below |
| HSB/HSL colour mode | 20 | `lerpColor` 7. Many embed hex palettes (up to 800+ colours) |
| `text()` | 19 | `loadFont` 4, text-to-pixel sampling 2, variable fonts 1 |
| `copy()` | 18 | slicing/displacement, feedback-like scroll |
| `image()` / `loadImage` | 18 / 8 | photo sources (incl. hotlinked Wikimedia) |
| `get()`/`set()` | 17 | colour sampling of images, flood fill |
| raw `drawingContext` (Canvas2D API) | 15 | `shadowBlur` 7, gradients 4, `setLineDash` 2, `ctx.filter` 1 |
| `save()`/`saveCanvas` | 14 | |
| offscreen `createGraphics` | 13 | `createFramebuffer` 1 |
| `blendMode` | 12 | ADD and SCREEN for glow |
| `filter()` | 9 | BLUR/THRESHOLD and shader filters |
| `clip()` | 8 | p5 2.x clip masks |
| `loadPixels/pixels[]` | 6 | |
| webcam (`createCapture`) | 4 | 3 with ml5 (face/hand tracking) |
| sound output / FFT | 3 / 2 | p5.sound |
| DOM GUI (sliders, lil-gui) | 4+ | |
| SVG export for plotters | 2 (p5.plotSvg), plus 1 "save svg" | |

Libraries observed: p5.js (0.5.x to 2.4.0; the 1.x/2.x split is roughly 60/40 among recent work, and p5 2.x features such as `clip()`, `p5.strands` and `createFramebuffer` appear), **p5.brush** (2), **p5.sound** (4), **ml5** (3), **p5play** (1), **p5.collide2d** (1), **p5.plotSvg** (2), **p5.FIP** (1), **p5.pattern** (1), **p5.flex** (1), **p5-epi-colors** (palette lib, 4), **lil-gui** (1), **GSAP** (1), **decomp.js** (1), **OPC** (OpenProcessing config/MIDI helper, 3), **p5.csg** (3D only). There are also raw WebGL2 **HTML-mode** sketches with separate `.glsl`, `.css` and `.html` tabs (about 8, mainly @atzedent and @di00go), **Processing.js** Java-mode legacy sketches (1), and textmode/C64 rendering (1). Code size ranges from 272-character tweet sketches (#つぶやきProcessing) to 760 KB.

## Taxonomy of 2D techniques (counts = observed sketches in sample; a sketch can be in several)

1. **Shaders / GPU fragment art** (about 20): full-screen GLSL (samuelyan daily series, atzedent 2D tunnels and Binary), Julia fractal kaleidoscope (2895135), webcam filter shaders (2985676, 3043645 p5.strands), GPU transform-feedback particles (2964633). These need WebGL, multi-file GLSL, uniforms (time, mouse, resolution) and sometimes raw `gl.*` access.
2. **Particles and agents** (about 20): ember/firework/glow particles (2965588, 2982115, 2976216), particle life (2967659, 3008797), random walkers (2985707), image-coloured particles (2972858, 2970753), text-mask particles (2979850), boids (2941094), agent sims (2943989). Counts of 1000 to 3000 particles on the CPU at 60 fps are typical, and GPU counts go higher.
3. **Noise and flow fields** (about 10 explicit): flow-field particles (2959304), topo flow lines (2867233), smoke (2953948), noise lines (2977419). Noise also appears as a modifier in about 35 sketches.
4. **Accumulation, trails, painterly** (about 26 accumulate plus 14 translucent-bg trails): never-cleared canvases (2959304, 2972858, 3041900), `background(0,10)` fades (2962993), p5.brush watercolor (3019066, 3031868), additive glow (`blendMode(ADD)`, `shadowBlur`).
5. **Packing and subdivision** (about 12): square/rect packing (Roni Kaufman 3035379, 3021496, 3059490, 2982301), quadtree subdivision + graph colouring (3046302), Mondrian subdivision (2881718), diamond subdivision (3028834), circles-by-area (2966972).
6. **Tilings, patterns, mazes, Truchet** (about 10): Truchet totem (2985581), 10 PRINT (2998051), maze algorithms (2978869), labyrinth from glyph (3069069), laberinto with p5.pattern (2975369), checkerboards (2978325), weaving/textile (2944742), radial patterns (2921439).
7. **Recursion, fractals, L-systems, IFS** (about 6): recursive circles (2989365), fractal trees (2902555), IFS fern in Processing.js (2943367), Julia set shader (2895135), recursive division (3003523). Listing titles also include "Hilbert" (2889754). I observed no L-system code.
8. **Geometric motion graphics / math art** (about 12): okazz (2993522, 3039167), MathyCathy Revolutions (3049874), superellipse clock (2988582), waves (3065346), tweet-size ripples and conformal warps (2962993, 2975482), Möbius/complex-map titles.
9. **Typography** (about 8): typographic clock (2990045), long division (3021507), variable-font plotter piece (2964618), glyph-to-maze via framebuffer (3069069), text-mask particles (2979850), text-mode C64 (2998051), De Stijl type (2881718).
10. **Image and pixel processing** (about 8): image-traced lines (2995996), sliced/displaced image (3002497), flood fill via `get()` (2983089), image-sampled particles (2972858), textile pixels+filter (2944742), webcam gradient map / blur (2985676, 3043645), glitch face interface (2882048).
11. **Physics simulations** (about 7): verlet cloth (2920748, 2961942), plinko (2962165), soft swarm (2941443), collision rects (2898897), p5play puppet (2943812). All hand-rolled except p5play and collide2d. Matter.js did not appear in the sample.
12. **Cellular automata / reaction-diffusion**: none confirmed in sampled code (only the keyword-noisy flags). The title "feko Reaction-Diffusion" (2984690) appears in the Generative Art feed, and search results show older RD/BZ sketches. This category exists but was under-sampled.
13. **Voronoi/Delaunay**: none confirmed in sampled 2D code. Maze Algorithms (2978869) does polygon clipping, and the K-Means title (2931479) was seen only as a title. Under-sampled.
14. **Plotter / line art / SVG** (about 4): p5.plotSvg (2867233, 2964618), hatching with SVG save (2980511), noise line drawing (2977419).
15. **Colour and palette systems** (pervasive): hex palettes (up to hundreds of entries), palette libs (p5-epi-colors), HSB, `lerpColor`, canvas linear gradients (2978746, 2930166), gradient-mapping shader.
16. **Audio / MIDI / ML-reactive** (about 6): FFT didgeridoo (2979451), sound games, MIDI controller (2977718), ml5 face/hand tracking with webcam (2943812, 2882048, 3043645).
17. **Interactive toys and games** (about 7): 2D Rubik puzzle (2975106), plinko, choice game, AI-generated games (AI feed), particle fireworks.
18. **Code-golf / tweet-size** (about 4): #つぶやきProcessing sketches of 270 to 1200 characters, written as arrow-function `draw` with setup inside the first frame.
19. **Glitch / slicing / displacement** (about 4): image slicing (3002497), square-packing glitch (3059490), NET.ART glitch, `copy()`-based displacement.

## Low-level capabilities these sketches require (ordered roughly by how demanding they are)

1. **Persistent canvas without clearing (accumulation)** and **translucent-clear trails**. About 40% of animated 2D sketches rely on this. Draw order and alpha compositing must match Canvas2D.
2. **GLSL fragment shaders** with uniforms (time, resolution, mouse), multi-file code (`.vert`/`.frag` tabs), WebGL2, p5 `filter(shader)` / **p5.strands**, and occasionally **raw WebGL calls** (transform feedback, VAOs). About 20% of trending work is shader-first.
3. **Offscreen buffers** (`createGraphics`, `createFramebuffer`) composited with `image()`, and buffer-to-buffer `copy()` for slicing and feedback.
4. **Per-pixel read/write**: `loadPixels/pixels[]/updatePixels`, `get()`/`set()` (image colour sampling, flood fill, text masks, framebuffer pixel reads).
5. **Image and font loading**: `loadImage` (including remote URLs), `loadFont`, variable fonts, `text()` metrics, glyph rasterisation for sampling.
6. **Blend modes and Canvas2D extras**: `blendMode(ADD/SCREEN/…)`, `drawingContext.shadowBlur`, `create*Gradient`, `setLineDash`, `ctx.filter` (CSS blur), `globalCompositeOperation`, `clip()` masks, `erase()`.
7. **Real-time simulation at 60 fps** with 1k to 3k CPU particles or agents (O(n²) particle life, boids, verlet cloth). GPU particles go higher.
8. **Input**: mouse position, press, drag and wheel, touch, keyboard (regen, save, toggles), **webcam** (`createCapture`), **ML models** (ml5 face/hand), **audio out + FFT** (p5.sound), **Web MIDI**, DOM sliders and lil-gui.
9. **Seeded randomness** (`randomSeed`/`noiseSeed`, click-to-regenerate with a new seed), Perlin `noise` with `noiseDetail`.
10. **High-res export**: `pixelDensity(2–4)`, "4K" canvases, `saveCanvas`, **SVG export** (p5.plotSvg) for plotters.
11. **External libraries via CDN**: p5.brush, p5.sound, ml5, p5play, collide2d, p5.plotSvg, p5.pattern, GSAP, decomp, lil-gui, palette libs. Also **HTML mode** (arbitrary HTML/CSS/JS + ES modules) and multiple p5 versions (0.5 to 2.4) with different APIs (p5 2.x `clip`, async preload).
12. **Multi-file projects** (up to 9 tabs: classes, glsl, css, html) and very large code (up to about 760 KB of embedded data/palettes).
13. **Static and animated modes**: `noLoop` single render (often slow, "takes a few seconds to render") and continuous loop, with frame-rate control.

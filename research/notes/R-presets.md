# R. Presets: audit, what a great library looks like, and a catalogue (2026-12-09)

Scope: research only, no app code. Covers today's 22 presets (`src/lib/presets.ts`, `src/lib/geo-presets.ts`), how the best tools offer starting points, a catalogue of 120 preset ideas, palette sources with licences, and a recommended first set of 30.

Context: in the new model ([15](../15-how-everything-connects.md) §2–4, §8; [16](../16-drawing-tools-and-phases.md) §5), a preset becomes a small **document**: objects, modifiers and drivers, with code only where code is the point. A preset therefore has two jobs: look good on frame 0, and teach one tool.

---

## 0. Summary

- **Why today's presets feel weak.** 17 of 22 draw one off-white colour (`#f5f5f5`) on near-black (`#070707`), so they all look alike. The app's dark UI has leaked into the artwork. Every picture fills the square edge to edge with uniform density, uniform line weight and uniform random sizes: no composition, focal point, margin or scale hierarchy. Several are near-duplicates: there are three sets of centred concentric rings, two flow fields, two Voronois and two wave stacks. Four are library demos rather than artworks (Matter, Planck, chroma, culori). The picker is a text list grouped by *technology* ("Sketches / Geometry / With libraries") instead of by *look*, with no thumbnails. No animation loops cleanly. Several presets open on a blank or half-built frame. Sliders are technical (`noiseScale 0.0035`, `resolution`, `relax steps`, `variation 1–99`) with no palette and no seed button.
- **What great libraries do.** Cavalry, TouchDesigner's OP Snippets, the p5 examples, Generative Design, Nature of Code and Hydra each show **one idea per example**, open on a strong first frame, expose a few named, meaningful controls, and make "remix" the default next step (open the code, fork, randomise). Gallery sites (OpenProcessing, Shadertoy, Observable) add thumbnails, curation and categories.
- **Usable code (verified licence files):** Generative Design p5 package (Apache-2.0), Nature of Code p5 examples (MIT), Coding Train challenges (MIT), canvas-sketch and canvas-sketch-util (MIT), penplot (MIT), Kjetil Golid's p5ycho and chromotome (MIT), inconvergent sand-spline and differential-line (MIT), fieldplay (MIT), thi.ng/umbrella (Apache-2.0), spite/genuary-2023 (MIT), p5.js-website repo (MIT).
- **Ideas only:** Hydra and Strudel (AGPL), NodeBox (GPL-2), Jason Webb's morphogenesis repos and Matt DesLauriers' workshop JS (CC BY-NC-SA 4.0), Shadertoy (default CC BY-NC-SA 3.0), the Nature of Code book text (CC BY-NC-SA 4.0), Processing examples and hydra-examples (no licence file), and unlicensed Observable notebooks.
- **Palettes:** chromotome (MIT, built for exactly this use), riso-colors (MIT), Sanzo Wada's dictionary (MIT dataset of a 1930s book; Wada died in 1967) and Lospec (no formal licence; credit the creator). nice-color-palettes has an MIT repo, but its data comes from COLOURlovers, which is CC BY-NC-SA, so flag it. For Coolors, use the site by hand; don't take its data.
- **Recommendation.** Ship a first set of **30 presets in 10 categories**, each a document that showcases a different tool. Keep 8 of today's presets (improved), merge 6 into 3, and drop or relabel 8 (the library demos become "Library examples", not presets). Add a palette system (one `palette` param on every preset), a seed button, perfect-loop durations and thumbnails.

---

## 1. Audit of the current presets

### 1.1 Per preset

| Preset | What's good | What's weak | Verdict |
|---|---|---|---|
| Flow field (p5) | The classic first generative sketch | Stateful (`random()`, trails), so seek and export don't match. Opens on black and takes seconds to build. Uniform grey haze, no colour. `noiseScale` is meaningless to a non-coder. Duplicates Flow lines | **Merge** into Flow lines (keep a "particles with trails" mode as a code example) |
| Orbits | Simple, loops in principle | Centred concentric rings; the period isn't a loop. Looks like a loading spinner | **Drop** (becomes "Radial repeat" in §5) |
| Falling bodies (Matter) | Physics is a real category | A library demo: white blobs in a pile, nothing to compose. Stateful | **Relabel** as a "Library example", not a preset |
| Swinging chains (Planck) | Same | Same; five white lines | **Relabel** as a Library example |
| Voronoi drift (d3) | Relaxation is a good idea | Thin white mesh, edge to edge; duplicates Voronoi cells | **Merge** into Voronoi cells |
| Colour bands (chroma) | One of only two presets with colour | Arbitrary palette; bands meet the edges; motion doesn't loop | **Merge** with Waves into "Wave stack / Joy-division lines" with a palette |
| OKLCH rings (culori) | Shows OKLCH interpolation | A centred bullseye, the third ring preset. A library demo | **Drop** (OKLCH becomes the default gradient interpolation everywhere) |
| Pencil study (p5.brush) | The only preset with texture and paper. Real charm | Random shapes with no composition; slow; hidden seed | **Keep, improve**: composed still life, palette, seed |
| Noise grid | Grid + noise is a key teaching step | White squares with uniform weight, no palette | **Keep as a document**: Repeat grid + Noise driver on rotation and scale (the canonical §8 lesson) |
| Swarm (Pixi) | Shows GPU scale | 12k additive white dots blow out to a white blob | **Relabel** as a Library example, or rebuild as "Particles from text" |
| Waves (canvas) | Simple | Same as Colour bands | **Merge** (see Colour bands) |
| Stipple | Poisson sampling is excellent | White dots, edge to edge, noise only; no image or shape source | **Keep, improve**: stipple a shape, text or image with density from a gradient, with margins |
| Flow lines | **The best technique here** (evenly spaced streamlines, Jobard–Lefer style) | Opens blank (reveal is 4 s); white; no margin; no variable weight or colour | **Keep, improve**: frame 0 complete, palette by angle or length, margin, weight variation |
| Voronoi cells | Inset + rounding is nice | White outlines; edge to edge | **Keep, improve**: filled with a palette, a few cells highlighted, margin |
| Offset rings | Union + offset is a great "tools" lesson | Blob placement is random; white dashes | **Keep, improve** as a document: drawn shapes → Boolean union → Offset repeat |
| L-system plant | Real, recognisable output | Fixed white; a `plant` slider of 0/1/2 instead of a named choice | **Keep, improve**: named species, palette, ground line, seeded variation |
| Subdivided grid | A strong composition engine | White; the "looks" are random. No palette (Mondrian and Bauhaus would be one click away) | **Keep, improve**: palette fills, weighted split ratios, margin |
| Contour map | Good, deterministic | White on black; no fill bands; levels have no hierarchy (index contours) | **Keep, improve**: filled bands from a palette, every 5th line thicker |
| Dashed rings | — | The second concentric-ring preset | **Merge** into "Radial repeat + Dash" |
| Sketchy shapes | Rough is a great modifier demo | Random polygons in a grid; no meaning | **Merge** into the Pencil study / "Rough" modifier lesson |
| Boids | Real flocking | Unseeded and stateful, so seek breaks. White ticks | **Keep, improve**: seeded, deterministic step, palette by heading |
| Game of Life | Correct and deterministic | White squares; the soup dies into a static frame | **Keep, improve**: CA family with rules (Life, Brian's Brain, cyclic), colour by age |

### 1.2 Patterns across the set (why it feels bad)

1. **Monochrome.** 17/22 are `#f5f5f5` on `#070707`, so thumbnails would be indistinguishable. The UI's design rules (dark, monochrome) are for the *chrome*, not the art. The artwork needs colour, paper and ink.
2. **No composition.** Edge to edge, uniform density, centred. No margins (only Subdivision has 40 px), no rule of thirds, no negative space, no big/medium/small hierarchy. Hobbs, ["Randomness in the composition of artwork"](https://www.tylerxhobbs.com/words/randomness-in-the-composition-of-artwork).
3. **Uniform randomness.** Everything uses uniform `rand(a,b)`. Great work uses skewed and Gaussian distributions, rare events and weighted choices. Hobbs, ["Probability distributions for algorithmic artists"](https://www.tylerxhobbs.com/words/probability-distributions-for-algorithmic-artists).
4. **Same line weight everywhere** (1–1.5 px at 1080). It reads as weak at thumbnail size, and there's no weight hierarchy.
5. **Duplicates:** 3× concentric rings, 2× flow, 2× Voronoi, 2× waves.
6. **Organised by tech, not by look.** "With libraries" is meaningless to someone picking a look. The list is text-only, with no thumbnails and names that describe an algorithm.
7. **Library demos posing as art** (Matter, Planck, chroma, culori, Pixi swarm).
8. **Weak first frame.** Flow lines (reveal), Flow field (builds up) and Falling bodies all open nearly empty.
9. **Motion doesn't loop.** Motion is "noise z drifts" or "rotate at an arbitrary speed", never with a loop period, so a GIF or video export jumps.
10. **Determinism is broken** in Flow field, Boids and Falling bodies (state plus unseeded random), which goes against the project's own rule that "frame = f(params, t)".
11. **Sliders are technical and too numerous** (up to 10), equal in weight, with odd ranges. `variation` is a slider instead of a seed with a dice button. There's no palette param, no margin param and no "density" in human terms.
12. **No teaching.** None uses text, a drawn path, a boolean, Repeat, Scatter or a driver. In the document model they demonstrate none of the tools.
13. **Whole categories missing:** typography, tilings/Truchet, packing, op-art, gradients/grain, reaction-diffusion, DLA, differential growth, fractals, metaballs/SDF, plotter hatching, isometric, the classics (LeWitt, Molnár, Nees, Riley).

---

## 2. How the best tools present starting points

| Source | How starting points are offered | What to take | Licence of the code |
|---|---|---|---|
| **Cavalry** example files ([docs](https://cavalry.studio/docs/getting-started/example-files/), community [Scenery](https://scenery-vk9r.onrender.com/), 140+ scenes) | Small scenes, each about one behaviour or one modifier (Duplicator, Stagger, Noise, Path Offset). Downloaded and opened as documents | Preset = a **document** you dissect; each one is named after the *feature it teaches* | Scenes: per author, ideas only |
| **TouchDesigner** Palette + OP Snippets ([derivative.ca](https://derivative.ca/UserGuide/OP_Snippets)) | The Palette is drag-in components (tools). OP Snippets are one tiny network per operator, showing exactly that operator | **Two shelves:** "components" (reusable rigs) and "snippets" (one per modifier/driver). Our modifier and driver menus should each link to a snippet preset | Ideas |
| **Hydra** ([hydra.ojack.xyz](https://hydra.ojack.xyz)) | A "random example" button loads a short, live, readable patch; you edit it immediately | A dice button that loads a *random preset*; tiny presets you can understand in 10 seconds | AGPL-3.0 (hydra); hydra-examples has no licence. **Ideas only** |
| **Strudel** ([strudel.cc](https://strudel.cc)) | Shuffled examples; each line is explained in the docs | The same "shuffle" | AGPL-3.0, **ideas only** |
| **p5.js examples** ([p5js.org/examples](https://p5js.org/examples/)) | About 70 examples in teaching categories (Repetition: Noise, Recursive Tree, Kaleidoscope; Math & Physics: Game of Life, Mandelbrot, Flocking) | Teaching order; one concept each; always a working first frame | Website repo is [MIT](https://github.com/processing/p5.js-website); confirm per file |
| **OpenProcessing** ([discover](https://openprocessing.org/discover), curations, #WCCChallenge) | Trending plus curated collections plus a weekly theme; fork button; thumbnails animate on hover | Curation, **animated thumbnails on hover**, fork/remix count. See notes [I](I-openprocessing-survey.md) for 99 analysed sketches | Per sketch (usually a CC NC/SA licence); **ideas only** unless stated |
| **Shadertoy** | Thumbnail grid, tags, "popular" | Live thumbnails | Default **CC BY-NC-SA 3.0**, **ideas only** |
| **Observable** ([gallery](https://observablehq.com/@observablehq/explore)) | Notebooks that explain as they run; fork | Explanatory prose next to the live piece | **No default licence** ([docs](https://observablehq.com/documentation/collaboration/licenses)); only MIT/ISC/Apache notebooks are usable |
| **Figma Community** | Files you duplicate into your own drafts | "Duplicate to my project", never edit the original | Per file |
| **Processing examples** (in the IDE) | Basics/Topics tree, opens as a sketch | Topic tree | No LICENSE file in [processing-examples](https://github.com/processing/processing-examples), **ideas only** |
| **NodeBox** examples | Each example is a graph document | Graph-first presets | GPL-2, **ideas only** |
| **Generative Design** ([generative-gestaltung.de/2](http://www.generative-gestaltung.de/2/)) | Numbered sketches P_1… (Colour, Shape, Type, Image) with keyboard toggles | The best structured curriculum: P.1 colour, P.2 shape, P.3 type, P.4 image, M.x complex methods | [Code-Package-p5.js](https://github.com/generative-design/Code-Package-p5.js): **Apache-2.0** (verified) |
| **Nature of Code** ([natureofcode.com](https://natureofcode.com)) | Chapters: randomness, vectors, forces, oscillation, particles, agents, physics, CA, fractals, evolution | Simulation category backbone | Book text **CC BY-NC-SA 4.0** (2024 edition, [credits](https://natureofcode.com/credits)). Examples [noc-examples-p5.js](https://github.com/nature-of-code/noc-examples-p5.js): **MIT** |
| **Coding Train** ([challenges](https://thecodingtrain.com/challenges)) | 180+ challenges: Purple Rain, Phyllotaxis, Metaballs, Reaction Diffusion, DLA, Circle Packing, Maurer Rose, Superellipse, 10 PRINT, Marching Squares… | A ready list of classic "first wow" pieces | [Coding-Challenges](https://github.com/CodingTrain/Coding-Challenges): **MIT** (verified) |
| **Tyler Hobbs** essays ([words](https://www.tylerxhobbs.com/words)) | Flow fields, colour arrangement, working with colour, composition randomness, probability, watercolor, circle packing, triangle subdivision, soft textures, seeds | Defaults: colour weighting, distributions, margins, layered translucent watercolor | Essays: ideas. **Never copy Fidenza/QQL look** |
| **Inconvergent** ([On Generative Algorithms](https://inconvergent.net/generative/)) | Hyphae, Trees, Linetrace, Differential Line/Mesh/Lattice, Fractures, Sand Spline, Sand Creatures, Sand Glyphs | "Sand" rendering (many translucent dots along a curve) is a great *style* modifier | sand-spline and differential-line: **MIT** (Python; port the idea) |
| **canvas-sketch** ([repo](https://github.com/mattdesl/canvas-sketch)) | `examples/` folder: animated loops (`playbackRate`, `duration`), pen-plotter, grids, palettes | **Loop duration as a first-class setting**; export sizes in print units | **MIT** (also canvas-sketch-util, penplot). Workshop repo JS is **CC BY-NC-SA 4.0**, ideas only |
| **Kjetil Golid** ([p5ycho](https://github.com/kgolid/p5ycho), [chromotome](https://github.com/kgolid/chromotome)) | Isometric blocks, recursive "tiles", crystal growth, palettes | Palette plus background plus stroke as one object (chromotome) | **MIT** (both) |
| **Zach Lieberman** daily sketches | Daily animated loops: soft blobs, gradients, line studies | *Techniques*: smooth noise loops, offset lines, layered gradients | No code licence: **ideas only** |
| **Genuary** ([2022](https://genuary.art/2022/prompts), [2023](https://genuary.art/2023/prompts), [2024](https://genuary.art/2024/prompts), [2025](https://genuary.art/2025/prompts), [2026](https://genuary.art/prompts)) | 31 prompts a year | Theme list (§3.3) | Prompts are ideas; [spite/genuary-2023](https://github.com/spite/genuary-2023) is **MIT** |
| **Plotter art** (#plottertwitter, [penplot](https://github.com/mattdesl/penplot), vpype) | Hatching, occlusion, single line, offset fills, line-only renders | A "Plotter-ready" check: vectors only, no fills, line-merge | penplot MIT; vpype MIT |
| **Art Blocks** | Long-form seeded outputs | *Techniques only*: seeded variety, rare traits, curated palettes | Per project, often NC. **Never copy a project's look** |
| **Classics:** Vera Molnár, Manfred Mohr, Georg Nees ("Schotter"), Sol LeWitt wall drawings, Bridget Riley, Truchet (1704), 10 PRINT | Public historical *techniques*: displaced squares, cube edges, instructions as art, op-art waves | Lovely, low-effort, high-teaching presets. Name them after the technique ("Displaced squares"), not as a reproduction of a specific work | Ideas (we write our own) |

### 2.1 Lessons from these tools

- **One idea per preset, named after the result** ("Evenly spaced streamlines" or "Flow lines", not "geo-flow-lines").
- **Two shelves.** *Gallery* presets are beautiful finished documents. *Snippets* are one per modifier or driver, opened from that tool's menu or "?" (the TouchDesigner OP Snippets model).
- **Shuffle and fork.** Hydra's random button, OpenProcessing's fork, Figma's duplicate. A preset opens as *your* copy.
- **Thumbnails that move on hover** (OpenProcessing, Shadertoy).
- **The first frame is the finished picture.** Animation is optional sugar (Cavalry scenes open mid-motion; p5 examples draw immediately).

---

## 3. Principles of a great preset library

1. **Beautiful defaults.** A curated palette (background + ink + 3–5 accents, weighted so one accent is rare; Hobbs, ["Working with color"](https://www.tylerxhobbs.com/words/working-with-color-in-generative-art) and ["Color arrangement"](https://www.tylerxhobbs.com/words/color-arrangment-in-generative-art)). A margin of 6–10% of the short side. Line weights at **2–3 px at 1080** with one heavier accent weight. Paper or grain where the style allows. A clear focal area.
2. **3–6 meaningful sliders**, named for what you see ("Density", "Wobble", "Calm ↔ Chaotic", "Margin"), with ranges where every value looks good. Hide the rest under "More". In the document model these are the *document's top-level Params*, linked to the inner modifiers.
3. **Seed + dice.** A `seed` with a Randomise button (and ← → history) in place of `variation 1–99`. Every preset deterministic: frame = f(params, seed, t).
4. **Palette as one param.** A swatch picker from a palette library (§4), with "shuffle palette". It works the same on every preset, so the "same look" problem disappears in one click.
5. **Remix path.** Open as a copy → change a slider → "View as layers / nodes / code" → fork a modifier into code (15 §6). Each preset has a "Try this next" line ("Swap the circle for a star", "Drive Rotation with Random per copy").
6. **Teaching value.** Each preset demonstrates **one** tool (Repeat, Scatter, Boolean, a driver, Text, Particles, Code). Label it with chips ("Shows: Repeat grid · Noise driver"). Build simple, few-object documents, not monolith code.
7. **Thumbnails.** Rendered at build time from the default seed, plus a hover loop of 2–3 s.
8. **Categories by look and subject, plus search and tags.** Patterns, Flow, Particles, Growth, Geometry, Type, Colour, Op-art, Line/Plotter, Blobs, Cellular, Fractals, Simulations, Structure, Loops. Tags carry the tech (code, p5, GPU, plotter-ready, loop).
9. **Perfect loops.** Animated presets declare `loop: seconds`. Motion uses periodic drivers (oscillate with period = loop/k; noise sampled on a circle in noise space: `noise(r·cos θ, r·sin θ)` with θ = 2πt/T). canvas-sketch's `duration` + `playhead` model, Genuary 2023 day 1.
10. **Export-ready.** Square 1080, 4:5 1080×1350, 9:16 1080×1920, A-series print at 300 dpi, and plotter SVG. Composition is in relative units so aspect changes keep the margins.
11. **Variety across the set.** No two presets with the same silhouette; mix stills and loops, dense and sparse, colour and monochrome, vector and textured.
12. **Fast first frame** (<300 ms). Heavy simulations ship a precomputed warm-up state or step N frames before showing.

---

## 3.3 Genuary themes (all years, verified from genuary.art)

Useful as a preset brainstorm and as a "challenge of the day" feature. Bold = maps directly onto a preset in §5.

- **2022:** **Draw 10,000 of something**; Dithering; Space; "The next next Fidenza"; **Destroy a square**; Trade styles; **Sol LeWitt wall drawing**; **Single curve only**; Architecture; ML wrong answers; No computer; **Packing**; 800×80; Something you'd never make; **Sand**; Colour gradients gone wrong; **3 colours**; VHS; **Typography**; **Sea of shapes**; Combine two pieces; Looks different in a year; **Abstract vegetation**; Your own PRNG; Perspective; **Airport carpet**; a given 5-colour palette; Self portrait; **Isometric**; **Organic from rectangles only**; Negative space.
- **2023:** **Perfect loop**; Made in 10 minutes; Glitch; **Intersections**; Debug view; Steal like an artist; Palette from a movie or album cover; **SDFs**; **Plants**; Generative music; **Suprematism**; **Tessellation**; Something you always wanted to learn; **Asemic writing**; **Sine waves**; Reflection of a reflection; **Grid inside a grid inside a grid**; **Definitely not a grid**; Black and white; **Art Deco**; **Persian rug**; Shadows; **Moiré**; **Textile**; Kusama; My kid could have made that; Hilma af Klint; Generative poetry; Maximalism; **Minimalism**; Break a previous piece.
- **2024:** **Particles, lots of them**; No palettes (procedural colour); **Droste**; Pixels; **Vera Molnár**; **Screensaver**; Progress bar; **Chaotic system**; **ASCII**; **Hexagonal**; Anni Albers; **Lava lamp**; **Wobbly functions**; <1 KB; **Physics library**; 10,000 of something; **Islamic patterns**; **Bauhaus**; **Flocking**; **Generative typography**; New library; **Point–line–plane**; 16×16; Impossible objects; Recreate a photo of a pattern; **Grow a seed**; Code for one hour; Skeuomorphism; SDFs; Shaders; Generative music.
- **2025:** **Vertical or horizontal lines only**; **Layers upon layers**; 42 lines of code; Black on black; **Isometric**; **Landscape from primitives**; Non-art software; One million of something; **Transit seat textile**; Only TAU; Impossible day; **Subdivision**; **Triangles only**; Pure B/W; **Design a rug**; **Generative palette**; pi=4; **What does wind look like?**; **Op art**; Generative architecture; Collision detection; **Gradients only**; Brutalism; **One shape only**; **One line**; **Symmetry**; No randomness/noise/trig; **Infinite scroll**; **Grid-based graphic design**; **Abstract map**; **Pixel sorting**.
- **2026:** **One colour, one shape**; **12 principles of animation**; **Fibonacci**; Lowres; **Write "Genuary" without a font**; Lights on/off; **Boolean algebra**; **Generative metropolis**; **CA with unusual rules**; **Polar coordinates**; Quine; **Boxes only**; Self portrait; **Everything fits perfectly**; Shadows only; **Order and disorder**; **Wallpaper group**; **Route with one simple rule**; 16×16; **One line**; **Bauhaus poster**; **Pen-plotter ready**; **Transparency**; Perfectionist's nightmare; **Organic geometry**; **Recursive grids**; **Lifeform**; HTML only; **Genetic evolution**; Bug as feature; GLSL day.

---

## 4. Palette sources and licences

| Source | What | Licence / terms | Use |
|---|---|---|---|
| **chromotome** ([repo](https://github.com/kgolid/chromotome), [overview](https://kgolid.github.io/chromotome-site/)) | ~200 named palettes, each `{colors, stroke, background}`, made for generative art | **MIT** (verified) | **Primary default library.** The background + stroke structure fits our palette param exactly |
| **riso-colors** ([repo](https://github.com/mattdesl/riso-colors)) | Risograph ink colours (name + hex) | **MIT** (verified) | A "Riso" palette family plus a print look (2–3 inks, multiply blend, grain) |
| **Sanzo Wada, A Dictionary of Colour Combinations** ([mattdesl dataset](https://github.com/mattdesl/dictionary-of-colour-combinations)) | 348 combinations of 159 named colours (Japan, 1933–34) | Dataset **MIT** (mattdesl fork, from [dblodorn/sanzo-wada](https://github.com/dblodorn/sanzo-wada), also MIT). Wada died in 1967, so the original book is likely public domain in Japan (life+50 then); colour combinations are facts. Attribute the dataset | **Second library**: elegant, muted, print-like palettes |
| **nice-color-palettes** ([repo](https://github.com/Jam3/nice-color-palettes)) | Top 100–1000 COLOURlovers palettes | Repo **MIT**, but the data is scraped from COLOURlovers, whose palettes carry **CC BY-NC-SA 3.0** (as mirrored by [cpt-city](https://phillips.shef.ac.uk/pub/cpt-city/colo/rphnick)) | Fine for personal use. **Avoid bundling** in a public repo, or bundle with an NC note. Prefer chromotome and Wada |
| **Lospec** ([palette list](https://lospec.com/palette-list)) | Pixel-art palettes (PICO-8, Game Boy, Endesga…) | No formal licence found; the community norm is free use, credit appreciated; palettes are generally not copyrightable | Pixel/lowres presets; store the name, author and link with each one |
| **Coolors** | Palette generator | Terms page refused automated fetch (403). Treat as **no data reuse**; using it by hand to pick colours is fine | A UI idea only: lock + spacebar-to-shuffle |
| **Generative (our own)** | OKLCH schemes: analogous, complementary, triad; tinted neutrals; one-accent | Ours | Genuary 2024 "No palettes" and 2025 "Generative palette". Ship a "Generate" tab in the palette picker |
| **Historical/art-movement sets** (Bauhaus primaries, De Stijl, Suprematism, Art Deco golds, Memphis) | Our own picks, inspired by movements | Ours | Named families for the classic presets |

Palette object to store: `{ name, background, ink, accents[], weights[], source, licence }`. The `weights` let one accent be rare (Hobbs).

---

## 5. Catalogue (120 preset ideas)

**Columns:** *Shows* = which of our tools it teaches (Shape tools, Pen/Pencil, Text; modifiers **Repeat** (grid / radial / along path), **Scatter**, **Jitter**, **Noise warp**, **Twist**, **Smooth**, **Rough**, **Offset**, **Dash**, **Boolean**, **Inset**, **Outline**, **Code mod**; drivers **Osc**, **Noise drv**, **Rand/copy**, **Gradient/copy**, **Stagger**, **Link**, **Formula**; generators **Voronoi**, **Flow lines**, **Contours**, **Poisson**, **Subdivide**, **L-system**, **Particles**, **Sketch**). *A/S* = animated loop or still. *D* = difficulty to build (1 easy, 3 hard). *Ph* = earliest phase in 16 §5 that can express it as a document. "now" means it can ship today as a geo/Canvas sketch.

Reference keys: **GD** Generative Design (Apache-2.0) · **NoC** Nature of Code (examples MIT, text CC BY-NC-SA) · **CT** Coding Train challenge (MIT) · **TH** Tyler Hobbs essay (ideas) · **INC** inconvergent essays (ideas; 2 repos MIT) · **CS** canvas-sketch (MIT) · **KG** Kjetil Golid p5ycho (MIT) · **IQ** Inigo Quilez articles (maths/ideas) · **JW** Jason Webb morphogenesis-resources (list; his code is CC BY-NC-SA, ideas) · **PB** Paul Bourke (maths) · **G'yy/dd** Genuary prompt · **Hist** historical technique (ideas).

### 5.1 Patterns and tilings

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 1 | Truchet tiles | Quarter-arc tiles, random rotation per cell; continuous meandering lines | Repeat grid + Rand/copy (rotation, 90° steps) | S (A: tiles flip with Stagger) | 1 | 5 | Hist (Truchet 1704); [CT](https://thecodingtrain.com/challenges) |
| 2 | 10 PRINT maze | Diagonal / or \ per cell | Repeat grid + Rand/copy | S/A | 1 | 5 | Hist; [10print.org](https://10print.org) (ideas) |
| 3 | Multi-scale Truchet | Truchet with recursive smaller tiles (Carlson-style) | Subdivide + Repeat | S | 2 | 7 | Hist (Christopher Carlson, ideas) |
| 4 | Hex grid weave | Hex Truchet with 3 arcs per tile | Repeat hex grid + Rand/copy | S | 2 | 5 | [Red Blob hex](https://www.redblobgames.com/grids/hexagons/) (ideas); G'24/10 |
| 5 | Wallpaper group | A motif you drew, repeated with p4m / p6m symmetry | Pen + Repeat (symmetry modes) | S | 2 | 4 | G'26/17; [tiled.art](https://tiled.art/en/symmetryClassification/) |
| 6 | Islamic star pattern | Polygons-in-contact (Hankin) star construction | Repeat + Code mod | S | 3 | 7 | Hist (Hankin method); G'24/17 |
| 7 | Airport carpet | Bold geometric motif repeat in a 4-colour palette, slight jitter | Repeat grid + Gradient/copy + palette | S | 1 | 5 | G'22/26 |
| 8 | Persian rug | Border bands + central medallion via radial and grid repeats | Repeat radial + Repeat grid + Boolean | S | 3 | 6 | G'23/21, G'25/15 |
| 9 | Transit seat moquette | Small dense motifs scattered on a dark ground, 3 bright inks | Scatter + Rand/copy (shape choice) | S | 1 | 4 | G'25/9 |
| 10 | Penrose / aperiodic | P3 rhombs by deflation | Code generator | S | 3 | 7 | Hist (maths) |
| 11 | Herringbone & basketweave | Brick bonds with colour noise | Repeat grid (offset rows) + Noise drv (colour) | S | 1 | 5 | Hist |
| 12 | Scales / fish-scale | Offset rows of arcs, overlapping in order | Repeat grid (offset) + Gradient/copy | S/A | 1 | 5 | Hist |
| 13 | Quilt blocks | Half-square triangles with random orientation and palette | Repeat grid + Rand/copy | S | 1 | 5 | Hist; G'23/24 |
| 14 | Dot-grid halftone | Dots sized by a gradient or noise field | Repeat grid + Noise drv (scale) | S/A | 1 | 5 | GD P.2 |

### 5.2 Flow and noise

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 15 | **Flow lines** (keep) | Evenly spaced streamlines, palette by angle, weight by length | Flow lines generator + palette | S (A: draw-on) | 2 | now | TH [Flow fields](https://www.tylerxhobbs.com/words/flow-fields); Jobard & Lefer 1997 |
| 16 | Flow ribbons | Streamlines thickened into tapered ribbons | Flow lines + Outline + width driver | S | 2 | 6 | TH |
| 17 | Curl-noise smoke | Particles in curl noise, translucent accumulation | Particles + Noise warp | A | 2 | 8 | Bridson 2007 (maths) |
| 18 | Noise-warped grid | A grid of lines bent by domain-warped noise | Repeat grid (lines) + **Noise warp** | A loop | 1 | 4 | IQ [warp](https://iquilezles.org/articles/warp/) (ideas) |
| 19 | Joy-division lines | Stacked horizontal lines with bumps; each occludes the ones behind | Repeat (lines) + Noise warp + fill occlusion | S/A | 1 | 4 | Hist (pulsar plot); CS examples |
| 20 | Wind | Short strokes aligned to a field, length by speed | Scatter + Rand/copy + Link(rotation→field) | A | 2 | 7 | G'25/18 |
| 21 | Field arrows (debug view) | Visible vector field with arrow glyphs | Repeat grid + Formula driver (rotation) | A | 1 | 5 | G'23/5; [fieldplay](https://github.com/anvaka/fieldplay) (MIT) |
| 22 | Formula field | Type `vx, vy` equations; streamlines follow | Flow lines + Formula | A | 2 | 7 | fieldplay (MIT) |
| 23 | Contour map (keep) | Marching squares, filled bands, index contours | Contours generator + palette | S/A | 2 | now | [CT Marching squares](https://thecodingtrain.com/challenges) |
| 24 | Abstract map | Contours + roads (flow lines) + labels (text) | Contours + Flow lines + Text | S | 3 | 8 | G'25/30 |
| 25 | Noise landscape | Layered ridge silhouettes, aerial perspective by palette | Repeat (stack) + Noise warp + Gradient/copy | S | 1 | 4 | G'25/6 |
| 26 | Sand spline | Many translucent dots along drifting splines | Pen path + Code mod (sand render) | A (accum) | 2 | 7 | INC [sand-spline](https://inconvergent.net/generative/sand-spline) (MIT repo) |
| 27 | Wobbly functions | Nested sines `sin(a+b·sin(c))` as lines or rings | Repeat + Formula driver | A loop | 1 | 5 | G'24/13 (Piter Pasma article) |
| 28 | Perlin loops | Closed blobs whose radius samples noise on a circle: perfect loops | Ellipse + Noise warp (looping) | A loop | 1 | 4 | CS loops; CT "Polar Perlin noise loops" |

### 5.3 Particles and physics

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 29 | Particles from text | Type a word; particles emit from the glyph outlines and disperse | Text + Particles | A | 2 | 8 | 15 §8 milestone |
| 30 | Particle life | N species with an attraction matrix | Particles + Code mod | A | 2 | 8 | OpenProcessing (ideas); [CT](https://thecodingtrain.com/challenges) |
| 31 | Attractor dust | Clifford / De Jong attractor plotted with 1M points | Code generator (points) | S/A | 1 | 7 | PB [attractors](https://paulbourke.net/fractals/) (maths); G'24/8 |
| 32 | Lorenz ribbon | Lorenz trajectory as a ribbon | Code generator + Outline | A | 2 | 7 | Hist |
| 33 | Purple rain | Falling streaks with parallax depth | Particles + Rand/copy (depth→size,speed) | A loop | 1 | 8 | CT #4 (MIT) |
| 34 | Fireworks | Emitters with gravity and fade | Particles + Stagger | A | 1 | 8 | CT #27 (MIT) |
| 35 | Draw 10,000 | 10k tiny drawn shapes scattered with size distribution | Scatter (count) + Rand/copy (power-law size) | S | 1 | 4 | G'22/1, G'24/16 |
| 36 | Pile of shapes | Your drawn shapes fall and stack (physics) | Shapes + Physics (Library example) | A | 2 | 7 | Matter.js (MIT) |
| 37 | Pendulum wave | N pendulums, lengths tuned to realign at loop end | Repeat + Osc (period per copy) | A loop | 1 | 5 | Hist |
| 38 | Soft body blob | Spring mesh jelly | Code mod (Verlet) | A | 2 | 7 | NoC ch. 6 (MIT examples) |
| 39 | Orbital resonance | Planets on ellipses, trails form rosettes | Repeat radial + Osc + trails | A loop | 1 | 5 | Hist |
| 40 | Screensaver | Bouncing / Mystify polygons with trails | Shape + Osc (x,y) + echo trail | A loop | 1 | 5 | G'24/6 |

### 5.4 Growth and nature

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 41 | **L-system plants** (keep) | Named species (bush, fern, weed, seaweed), wind sway | L-system generator + Osc | A loop | 1 | now | [ABOP](http://algorithmicbotany.org/papers/#abop) (ideas) |
| 42 | Phyllotaxis | Golden-angle spiral of dots (sunflower) | Repeat (phyllotaxis mode) + Gradient/copy | S/A | 1 | 4 | CT #30 (MIT); G'26/3 Fibonacci |
| 43 | Recursive tree | Branching with angle/length decay; seasons by palette | Code generator / L-system | A loop | 1 | 7 | p5 examples "Recursive Tree"; CT #14 |
| 44 | Space colonization | Tree veins grow towards attractor points inside a shape you drew | Pen shape → Code generator | A | 2 | 7 | Runions 2005 (ideas); JW list |
| 45 | Leaf venation | Space colonisation inside a leaf outline | Pen + generator | S | 3 | 7 | Runions (ideas) |
| 46 | Abstract vegetation | Grass blades: Scatter thin curves, Twist, Osc sway | Pen (blade) + Scatter + Twist + Osc | A loop | 1 | 5 | G'22/23 |
| 47 | Flower field | One drawn flower → Scatter on a hill path, size by depth | Pen + Scatter onto path + Gradient/copy | S | 1 | 7 | 15 §8 "flower-hill" |
| 48 | Coral / hyphae | Branching growth that avoids itself | Code generator | A | 3 | 7 | INC [hyphae](https://inconvergent.net/generative/) |
| 49 | Lichen rings | Inset/offset rings of blobs | Offset (repeat) + Noise warp | S | 1 | 6 | — |
| 50 | Starry sky | Poisson stars, size power-law, slow twinkle | Poisson Scatter + Noise drv (opacity) | A loop | 1 | 5 | — |
| 51 | Landscape from primitives | Sun circle, triangle mountains, rect fields | Shape tools + Repeat + palette | S | 1 | 2 | G'25/6 |
| 52 | Waves on water | Stacked arcs bobbing (ukiyo-e inspired technique) | Repeat + Osc + Stagger | A loop | 1 | 5 | Hist |

### 5.5 Geometry and subdivision

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 53 | **Recursive grid** (keep Subdivided grid) | Weighted splits; fills from palette; Mondrian/Bauhaus modes | Subdivide generator + palette | S/A | 1 | now | G'26/26, G'25/12 |
| 54 | Triangle subdivision | Recursive midpoint triangle splits with skewed split points | Subdivide (triangles) | S | 2 | 7 | TH [triangle subdivision](https://www.tylerxhobbs.com/words/aesthetically-pleasing-triangle-subdivision) |
| 55 | Circle packing | Growing circles that never overlap, size power-law | Scatter (packing mode) | S/A | 2 | 4 | TH [circle packing](https://www.tylerxhobbs.com/words/a-randomized-approach-to-circle-packing); CT #50 |
| 56 | Pack inside a letter | Circle packing clipped to text | Text + Scatter (packing) + Boolean | S | 2 | 8 | G'22/12 |
| 57 | **Voronoi cells** (keep) | Relaxed, inset, rounded, filled with palette | Voronoi generator + Inset + Smooth | S/A | 1 | now | d3-delaunay (ISC) |
| 58 | Stained glass | Voronoi + thick lead lines + glow | Voronoi + Outline + palette | S | 1 | 6 | — |
| 59 | Delaunay low-poly | Triangulate Poisson points, colour from a gradient | Poisson + Delaunay + Gradient | S | 1 | 7 | — |
| 60 | Superformula | Gielis superformula shapes, morphing | Code shape + Osc | A loop | 1 | 7 | CT "Superellipse" (MIT); PB |
| 61 | Maurer rose | Rose curve connected at fixed degree steps | Formula path | A | 1 | 7 | CT #55 (MIT) |
| 62 | Spirograph | Hypotrochoids with Osc ratios | Formula path + Osc | A loop | 1 | 7 | Hist |
| 63 | Boxes only | Isometric cube stacks | Repeat + Shape (cube) | S | 1 | 5 | G'26/12; KG isometric (MIT) |
| 64 | Generative metropolis | Isometric blocks with windows | Subdivide + Repeat + palette | S | 2 | 7 | G'26/8; KG p5ycho (MIT) |
| 65 | Folded paper | Strips with light/shade per fold | Repeat + Gradient/copy | S | 2 | 5 | OpenProcessing @epi (ideas) |
| 66 | Polar coordinates | A grid mapped into polar space | Repeat grid + Code mod (polar warp) | S/A | 1 | 7 | G'26/10 |
| 67 | Droste | Self-similar zoom loop | Repeat (scale+rotate copies) + Osc | A loop | 2 | 5 | G'24/3 |

### 5.6 Typography

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 68 | Type along a path | Text following a drawn curve, animated offset | Text + Pen + Repeat along path | A loop | 1 | 8 | GD P.3 |
| 69 | Kinetic word | Letters as copies with Stagger on y/scale | Text + Stagger | A loop | 1 | 8 | Cavalry examples (ideas) |
| 70 | Outline echoes | Word offset outward many times | Text + Offset (repeat) | S | 1 | 8 | — |
| 71 | Dotted letters | Letters filled with Poisson dots | Text + Scatter (inside) | S | 1 | 8 | GD P.3 |
| 72 | Noise-warped type | Glyph outlines through Noise warp | Text + Noise warp | A loop | 1 | 8 | — |
| 73 | Write without a font | Letters built from rects on a 5×7 grid | Repeat grid + Code | S | 1 | 7 | G'26/5 |
| 74 | Asemic writing | Fake script from random strokes in lines | Code generator + Rough | S | 2 | 7 | G'23/14 |
| 75 | ASCII shading | Characters by brightness from an image or noise | Repeat grid + Text + Link (brightness→glyph) | A | 2 | 8 | G'24/9 |
| 76 | Type poster grid | Swiss grid of repeated word at varied weights | Text + Repeat + Gradient/copy (weight axis) | S | 1 | 8 | G'25/29 |
| 77 | Split letters | Boolean-cut word slid apart | Text + Boolean + Osc | A loop | 2 | 8 | — |

### 5.7 Colour and gradients

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 78 | Mesh gradient | 4–6 blurred colour blobs drifting, grain on top | Ellipses + blur + Noise drv + grain | A loop | 1 | 5 | Zach Lieberman (technique); G'25/22 |
| 79 | Gradient bands (merge Colour bands + Waves) | Wavy stacked bands, OKLCH scale between palette stops | Repeat + Noise warp + Gradient/copy | A loop | 1 | 5 | chroma/culori |
| 80 | Colour field study | Rothko-like soft rectangles (technique: layered translucent edges) | Rect + Rough + layered opacity | S | 1 | 6 | TH [soft textures](https://www.tylerxhobbs.com/words/creating-soft-textures-generatively) |
| 81 | Watercolor blobs | Deformed polygons layered at 4% opacity | Shape + Noise warp (recursive) + Repeat (layers) | S | 2 | 7 | TH [watercolor](https://www.tylerxhobbs.com/words/a-guide-to-simulating-watercolor-paint-with-generative-art) |
| 82 | Riso print | 2–3 riso inks, multiply blend, misregistration, grain | Any shapes + blend + Jitter (offset per ink) | S | 1 | 5 | riso-colors (MIT) |
| 83 | Albers squares | Nested squares, interaction of colour | Repeat (scale) + Gradient/copy | S | 1 | 5 | Hist (Albers' technique) |
| 84 | Colour wheel / OKLCH ramp | Hue ring and chroma ramps as a palette inspector | Repeat radial + Gradient/copy | S | 1 | 5 | p5 "Color Wheel" |
| 85 | Generative palette | Palette built from OKLCH rules, shown as swatches + sample | Palette generator | S | 1 | 5 | G'24/2, G'25/16 |
| 86 | Dither | Ordered/Floyd–Steinberg dither of a gradient or image | Sketch (pixels) | S | 2 | now | G'22/2 |
| 87 | Pixel sorting | Sort pixel runs by brightness | Sketch (pixels) | S | 2 | now | G'25/31 |

### 5.8 Op-art and illusion

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 88 | Moiré | Two line or ring sets, one rotated slowly | Repeat ×2 + Osc (rotation) | A loop | 1 | 5 | G'23/23 |
| 89 | Op-art waves | Stripes with sine displacement and varying width (Riley technique) | Repeat (lines) + Formula warp | S/A | 1 | 5 | Hist; G'25/19 |
| 90 | Bulging checkerboard | Checker grid with radial lens warp | Repeat grid + Code mod (lens) | S | 1 | 7 | Hist (Vasarely technique) |
| 91 | Café-wall / illusions | Classic illusions with sliders that break them | Repeat + offset | S | 1 | 5 | Hist |
| 92 | Impossible object | Penrose triangle from 3 bars, boolean-joined | Shapes + Boolean | S | 2 | 6 | G'24/24 |
| 93 | Rotating squares tunnel | Nested squares, rotation staggered | Repeat (scale) + Stagger (rotation) | A loop | 1 | 5 | Hist |
| 94 | Kinetic dots | Grid of dots on circles with phase by position: "waves" emerge | Repeat grid + Osc + Gradient/copy (phase) | A loop | 1 | 5 | Hist (Bees & Bombs-style technique) |

### 5.9 Line and plotter

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 95 | Displaced squares | Grid of squares with rotation/offset increasing down the page | Repeat grid + Gradient/copy → Jitter | S | 1 | 5 | Hist (Georg Nees technique); G'22/5 |
| 96 | (Dés)ordres | Concentric squares per cell, vertices jittered | Repeat grid + Repeat (scale) + Jitter | S | 1 | 5 | Hist (Vera Molnár technique); G'24/5 |
| 97 | Instruction drawing | Lines between random points by written rule | Code generator, visible "instruction" text | S | 1 | 7 | Hist (LeWitt technique); G'22/7 |
| 98 | Cube edges | Subsets of a cube's 12 edges per cell | Repeat grid + Rand/copy | S | 2 | 7 | Hist (Manfred Mohr technique) |
| 99 | Single line portrait | One continuous TSP path through stippled points | Poisson (weighted) + Code (TSP) | S | 3 | 7 | G'22/8, G'26/20 |
| 100 | Hatch fill | Shapes filled with hatch/cross-hatch at varied angles | Hatch modifier + Rough | S | 1 | 6 | penplot (MIT) |
| 101 | Spiral fill | Shape filled by an inward offset spiral | Offset (repeat) + join | S | 2 | 6 | — |
| 102 | Occluded lines | Stacked shapes where hidden lines are removed (plotter style) | Boolean (subtract per layer) | S | 2 | 6 | CS penplot examples |
| 103 | **Sketchy shapes** (merge into Pencil study) | Rough modifier lesson | Shape + Rough + boil (Osc) | A | 1 | 4 | Rough.js (MIT, ideas) |
| 104 | Vertical / horizontal only | Composition of only h/v lines of varied weight | Repeat + Rand/copy (length, weight) | S | 1 | 5 | G'25/1 |

### 5.10 Organic blobs and metaballs

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 105 | Metaballs | Marching-squares isosurface of moving charges | Contours (field from ellipses) + Osc | A loop | 2 | 7 | CT #28 (MIT) |
| 106 | Lava lamp | Metaballs + gradient + glow | Metaballs + Gradient | A loop | 2 | 7 | G'24/12 |
| 107 | Gooey union | Smooth-union of drawn circles (SDF smin) | Shapes + Boolean (smooth) | A | 2 | 6 | IQ [smin](https://iquilezles.org/articles/smin/) (maths) |
| 108 | **Offset rings** (keep) | Union of blobs + inward offsets + dashes | Boolean union + Offset repeat + Dash | S/A | 1 | 6 | Clipper (BSL) |
| 109 | Blob family | One blob (noise-warped circle) repeated with Rand/copy seed | Ellipse + Noise warp + Repeat + Rand/copy | A loop | 1 | 5 | — |
| 110 | SDF shapes | 2D SDF primitives combined, iso-lines shown | Code generator (SDF) + Contours | A | 2 | 7 | IQ [2D SDFs](https://iquilezles.org/articles/distfunctions2d/); G'23/8 |

### 5.11 Cellular automata

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 111 | **Life & friends** (keep Game of Life) | Life / HighLife / Brian's Brain / Day & Night; colour by age | Sketch / Code generator | A | 1 | now | NoC ch. 7 (MIT examples) |
| 112 | Elementary CA (Rule 30/90/110) | 1D rule shown as rows growing down | Repeat grid + Code | S/A | 1 | now | NoC ch. 7; Wolfram (ideas) |
| 113 | Cyclic CA | Spiral-forming cyclic automaton | Sketch (pixels) | A | 1 | now | Hist (Griffeath) |
| 114 | Sandpile | Abelian sandpile fractal | Sketch (pixels) | S/A | 1 | now | Hist |

### 5.12 Fractals

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 115 | Koch / snowflake family | Recursive edge replacement on a drawn polygon | Polygon + Code mod (recurse) | S | 1 | 7 | NoC ch. 8 |
| 116 | Sierpinski / chaos game | Chaos game on a drawn triangle's points | Shape → Code generator | S/A | 1 | 7 | NoC ch. 8 |
| 117 | Mandelbrot / Julia zoom | Escape-time, palette ramp, looped zoom | Sketch (GPU later) | A loop | 2 | now | p5 examples "Mandelbrot Set"; PB |
| 118 | Space-filling curve | Hilbert / Gosper curve, drawn on | L-system + reveal | A | 1 | now | G'24/10 (Gosper) |

### 5.13 Simulations

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 119 | Reaction-diffusion | Gray–Scott, feed/kill presets (coral, mitosis, worms), seeded from a drawn shape or text | Sketch (GPU) + Text/shape as seed | A | 2 | P4-GPU | [Karl Sims RD tutorial](https://www.karlsims.com/rd.html) (maths); CT #13 (MIT) |
| 120 | DLA | Diffusion-limited aggregation from a seed line | Code generator | A | 2 | 7 | CT #34 (MIT); JW list |
| 121 | Differential growth | A closed line that grows and folds (brain coral) | Pen (closed path) → Code mod | A | 3 | 7 | INC [differential line](https://inconvergent.net/generative/differential-line) (MIT repo) |
| 122 | **Boids** (keep) | Seeded flock, colour by heading, optional obstacles from drawn shapes | Particles + shapes as obstacles | A | 2 | 8 | NoC ch. 5 (MIT); G'24/19 |
| 123 | Physarum (slime) | Agents deposit and sense trails | Sketch (GPU) | A | 3 | P4-GPU | Jones 2010 (ideas); Sage Jenson (ideas) |
| 124 | Genetic shapes | Evolve shapes towards a target silhouette | Code | A | 3 | 7 | NoC ch. 9; G'26/29 |

### 5.14 Data-like and structure

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 125 | Bauhaus poster | Circles, bars, quarter-discs on a grid in primaries, plus a title | Shape tools + Repeat + Text + palette | S | 1 | 8 | G'24/18, G'26/21 |
| 126 | Suprematist composition | Rotated bars and squares, weighted scales, cream ground | Scatter + Rand/copy (rotation, power-law size) | S | 1 | 4 | G'23/11 (technique) |
| 127 | Point–line–plane | Kandinsky-style element study (technique) | Shape tools + Scatter | S | 1 | 4 | G'24/22 |
| 128 | Fake chart / sparkline wall | Grid of mini line-charts from noise | Repeat grid + Code mod | A | 1 | 7 | — |
| 129 | Circuit board | Traces routed on a grid with 45° turns + pads | Code generator + Offset | S | 2 | 7 | G'26/18 "route with one rule" |
| 130 | Grid inside a grid | Nested Repeat grids with Rand/copy | Repeat (nested) | S | 1 | 5 | G'23/17 |

### 5.15 Motion loops

| # | Name | Idea / technique | Shows | A/S | D | Ph | Ref |
|---|---|---|---|---|---|---|---|
| 131 | Breathing grid (the §8 lesson) | Circle → Repeat grid → Rand/copy rotation → Osc spacing | Repeat + Rand/copy + Osc | A loop | 1 | 5 | 15 §8 |
| 132 | Stagger wave | A row of bars, scale driven by Osc with Stagger | Repeat + Osc + Stagger | A loop | 1 | 5 | Cavalry (ideas) |
| 133 | Radial repeat (replaces Orbits / Dashed rings) | Rings of copies counter-rotating, dash, palette per ring | Repeat radial (nested) + Osc + Dash + Gradient/copy | A loop | 1 | 5 | — |
| 134 | Shape morph | Circle ↔ star ↔ square, loop | Shape + keyed source params / morph | A loop | 2 | 5 | flubber (MIT, ideas) |
| 135 | 12 principles | A ball with squash/stretch, anticipation, follow-through | Shape + Keyframes + easing | A loop | 1 | 5 | G'26/2 |
| 136 | Loading indicators | 6 progress-loader variants | Repeat radial + Stagger | A loop | 1 | 5 | G'24/7 |
| 137 | Infinite scroll | Seamless parallax layers scrolling | Repeat + Osc (offset, wrap) | A loop | 1 | 5 | G'25/28 |
| 138 | Path follower | Dots travelling along a drawn path, staggered | Pen + Repeat along path + Osc (offset) | A loop | 1 | 7 | — |

That is 138 entries. Stills and loops are roughly balanced; about 45 can be pure documents by Phase 5.

---

## 6. Recommended first set (30)

Selection rules: every category is covered; every one of our tools is shown at least once; no two share a silhouette; 16 loops and 14 stills; ~10 shippable now as sketches/generators, the rest as documents when their phase lands. Each gets a palette param, a seed, and 3–6 sliders.

| # | Preset | Category | Teaches | A/S | Ships | Key sliders |
|---|---|---|---|---|---|---|
| 1 | Breathing grid (131) | Motion | Repeat grid + Rand/copy + Osc: **the first lesson** | A | Ph5 | Count, Spacing, Breathe, Shape |
| 2 | Truchet tiles (1) | Patterns | Rand/copy with steps | S | Ph5 | Tile size, Style (arcs/lines), Weight |
| 3 | Wallpaper symmetry (5) | Patterns | Pen + symmetry Repeat | S | Ph4 | Group, Cell size |
| 4 | Airport carpet (7) | Patterns | Gradient/copy + palette | S | Ph5 | Motif, Scale, Jitter |
| 5 | Flow lines (15) | Flow | Flow-lines generator | S (+draw-on) | **now** | Calm↔Chaos, Spacing, Length, Weight |
| 6 | Noise-warped grid (18) | Flow | Noise warp modifier | A | Ph4 | Warp, Detail, Lines |
| 7 | Joy-division lines (19) | Flow | Repeat + occlusion | A | now→Ph4 | Lines, Peak, Calm↔Chaos |
| 8 | Contour map (23) | Flow | Contours generator, filled bands | S/A | **now** | Levels, Scale, Fill on/off |
| 9 | Particles from text (29) | Particles | Text + Particles | A | Ph8 | Word, Count, Disperse |
| 10 | Attractor dust (31) | Particles | Code generator, many points | S | now | Attractor, a/b/c, Points |
| 11 | Pendulum wave (37) | Particles | Osc period per copy | A | Ph5 | Pendulums, Cycle |
| 12 | L-system plants (41) | Growth | L-system + Osc sway | A | **now** | Species, Depth, Angle, Wind |
| 13 | Phyllotaxis (42) | Growth | Repeat phyllotaxis + Gradient/copy | S/A | Ph4 | Count, Angle (golden), Dot |
| 14 | Flower field (47) | Growth | Pen + Scatter onto path (references) | S | Ph7 | Count, Hill, Depth |
| 15 | Recursive grid (53) | Geometry | Subdivide + palette | S | **now** | Depth, Split bias, Gutter, Style |
| 16 | Circle packing (55) | Geometry | Scatter packing mode | S/A | Ph4 | Count, Size range, Padding |
| 17 | Voronoi stained glass (57+58) | Geometry | Voronoi + Inset + Smooth | S | **now** | Cells, Relax, Inset, Lead width |
| 18 | Boxes only / isometric (63) | Geometry | Repeat + iso shape | S | Ph5 | Grid, Height noise |
| 19 | Type along a path (68) | Type | Text + Repeat along path | A | Ph8 | Text, Speed, Size |
| 20 | Kinetic word (69) | Type | Text + Stagger | A | Ph8 | Text, Wave, Delay |
| 21 | Mesh gradient (78) | Colour | Blur + Noise drv + grain | A | Ph5 | Blobs, Softness, Grain |
| 22 | Riso print (82) | Colour | Blend modes + per-ink Jitter | S | Ph5 | Inks, Misregister, Grain |
| 23 | Moiré (88) | Op-art | Two Repeats + Osc | A | Ph5 | Lines, Angle, Speed |
| 24 | Kinetic dots (94) | Op-art | Osc + Gradient/copy (phase) | A | Ph5 | Grid, Phase, Radius |
| 25 | Displaced squares (95) | Line/plotter | Gradient/copy → Jitter | S | Ph5 | Grid, Disorder ramp |
| 26 | Pencil study (+Sketchy, 103) | Line/plotter | Rough + hatch + p5.brush paper | S | now | Pencil, Hatch, Roughness |
| 27 | Offset rings (108) | Blobs | Boolean union + Offset repeat + Dash | S/A | **now**→Ph6 | Blobs, Rings, Spacing, Dash |
| 28 | Metaballs / lava lamp (105–106) | Blobs | Field → contours, Osc | A | Ph7 | Balls, Goo, Glow |
| 29 | Life & friends (111) | Cellular | Code generator (rules) | A | **now** | Rule, Density, Speed |
| 30 | Reaction-diffusion (119) | Simulation | GPU sketch, seeded from text or shape | A | GPU phase | Pattern (coral/mitosis/worms), Speed, Seed shape |

Plus a **Library examples** shelf (not presets): Falling bodies (Matter), Swinging chains (Planck), Swarm (Pixi), OKLCH ramps (culori/chroma). They show *how to use a library*, and the picker labels them as such.

Plus **one snippet per modifier and per driver** (TouchDesigner OP Snippets model). Each is a 2–3-object document opened from that tool's menu ("See an example"). These can reuse the catalogue (e.g. Twist → grass blades; Dash → radial repeat).

### 6.1 Current presets: keep, merge, drop

| Current | Decision | Becomes |
|---|---|---|
| Flow lines | **Keep, improve** | #5 (palette, margin, complete first frame) |
| Flow field | **Merge** | A "Particles + trails" mode or code example inside #5 |
| Contour map | **Keep, improve** | #8 (filled bands, index lines) |
| L-system plant | **Keep, improve** | #12 (named species, ground) |
| Subdivided grid | **Keep, improve** | #15 |
| Voronoi cells + Voronoi drift | **Merge** | #17 |
| Offset rings | **Keep, improve** | #27 |
| Pencil study + Sketchy shapes | **Merge** | #26 |
| Game of Life | **Keep, improve** | #29 (rule family, colour by age) |
| Boids | **Keep, improve** (seed, deterministic) | Catalogue #122, in the second batch |
| Stipple | **Keep, improve** | Stipple a shape/text/image (catalogue #71), second batch |
| Noise grid | **Replace** | #1 Breathing grid (the same idea as a document) |
| Colour bands + Waves | **Merge** | #7 Joy-division lines / #79 Gradient bands |
| Orbits, Dashed rings, OKLCH rings | **Drop** | Covered by Radial repeat (#133) and Kinetic dots (#24) |
| Falling bodies, Swinging chains, Swarm | **Relabel** | Library examples shelf |

### 6.2 Build order suggestion

1. **Now, before Phase 2:** add the palette param (chromotome + Wada) and a seed button to the 9 kept presets. Fix determinism (Boids, Flow field). Set a margin and 2 px weights. Make first frames complete. Regroup the picker by category, with thumbnails. That alone fixes most of the "shit" feeling.
2. **Ph4–5:** the document presets (#1–4, 6, 11, 13, 16, 18, 21–25) as soon as Repeat/Scatter/Noise warp and drivers exist. Ship one per modifier as they land.
3. **Ph7–8:** the presets that use references, text and particles (#9, 14, 19, 20, 28).
4. **GPU phase:** #30 and physarum.

---

## 7. Sources

**Licences verified from LICENSE files (2026-12-09):**
- Apache-2.0: [Generative Design Code-Package-p5.js](https://github.com/generative-design/Code-Package-p5.js), [thi.ng/umbrella](https://github.com/thi-ng/umbrella)
- MIT: [noc-examples-p5.js](https://github.com/nature-of-code/noc-examples-p5.js), [CodingTrain/Coding-Challenges](https://github.com/CodingTrain/Coding-Challenges), [thecodingtrain.com](https://github.com/CodingTrain/thecodingtrain.com), [canvas-sketch](https://github.com/mattdesl/canvas-sketch), [canvas-sketch-util](https://github.com/mattdesl/canvas-sketch-util), [penplot](https://github.com/mattdesl/penplot), [riso-colors](https://github.com/mattdesl/riso-colors), [dictionary-of-colour-combinations](https://github.com/mattdesl/dictionary-of-colour-combinations), [dblodorn/sanzo-wada](https://github.com/dblodorn/sanzo-wada), [chromotome](https://github.com/kgolid/chromotome), [p5ycho](https://github.com/kgolid/p5ycho), [nice-color-palettes](https://github.com/Jam3/nice-color-palettes) (data caveat), [inconvergent/sand-spline](https://github.com/inconvergent/sand-spline), [inconvergent/differential-line](https://github.com/inconvergent/differential-line), [anvaka/fieldplay](https://github.com/anvaka/fieldplay), [spite/genuary-2023](https://github.com/spite/genuary-2023), [p5.js-website](https://github.com/processing/p5.js-website)
- AGPL-3.0: [hydra](https://github.com/hydra-synth/hydra), [strudel](https://github.com/tidalcycles/strudel). GPL-2.0: [nodebox](https://github.com/nodebox/nodebox)
- CC BY-NC-SA 4.0: [jasonwebb 2d-differential-growth](https://github.com/jasonwebb/2d-differential-growth-experiments), [2d-DLA](https://github.com/jasonwebb/2d-diffusion-limited-aggregation-experiments), [reaction-diffusion-playground](https://github.com/jasonwebb/reaction-diffusion-playground); [workshop-generative-art](https://github.com/mattdesl/workshop-generative-art) JS
- No licence file found (ideas only): processing/processing-examples, hydra-synth/hydra-examples, nature-of-code/noc-book-2, bit101/coding-curves
- From published pages: Nature of Code 2024 text CC BY-NC-SA 4.0 ([credits](https://natureofcode.com/credits)); Observable has no default licence ([docs](https://observablehq.com/documentation/collaboration/licenses)); COLOURlovers palettes CC BY-NC-SA 3.0 (per the [cpt-city mirror](https://phillips.shef.ac.uk/pub/cpt-city/colo/rphnick)). Shadertoy default CC BY-NC-SA 3.0 is widely documented, but its terms page refused automated fetch, as did Coolors'.

**Essays and references:** [Tyler Hobbs essays](https://www.tylerxhobbs.com/words) · [inconvergent](https://inconvergent.net/generative/) · [Inigo Quilez articles](https://iquilezles.org/articles/) · [Karl Sims RD](https://www.karlsims.com/rd.html) · [Paul Bourke](https://paulbourke.net) · [Red Blob Games hex grids](https://www.redblobgames.com/grids/hexagons/) · [morphogenesis-resources](https://github.com/jasonwebb/morphogenesis-resources) · [Genuary](https://genuary.art/prompts) · [Cavalry example files](https://cavalry.studio/docs/getting-started/example-files/) · [p5.js examples](https://p5js.org/examples/) · [OpenProcessing discover](https://openprocessing.org/discover) · [Generative Design](http://www.generative-gestaltung.de/2/) · [Coding Train challenges](https://thecodingtrain.com/challenges) · local notes [I](I-openprocessing-survey.md).

**Not verified:** the TouchDesigner OP Snippets URL, the Algorithmic Botany link, and the exact Coding Train challenge numbers are from memory; check them before citing in the UI.

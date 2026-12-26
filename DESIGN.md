# DESIGN.md: gen-art-canvas design system

Version 0.1, 2026-12-08. Author: Vishesh Kathuria.

This document is the specification for the editor's interface. The tokens, the CSS, the icon sprite and the showcase in `design-system/` implement it. When this file and the code disagree, the code is wrong or this file is stale, and either way the fix is one change that brings them back together.

| | |
|---|---|
| Theme | Dark only. There is no light theme and no theme switch. |
| Colour | Monochrome. One achromatic ramp. Hue appears only inside user content. |
| Type | Inter only (variable, 4.1, OFL), self-hosted. |
| Corners | No radius anywhere. |
| Icons | Lucide 1.89.0 (ISC), compiled to one sprite, named by job. |
| Density | A professional tool: 28px default controls, 13px UI text. |
| Showcase | `npm run showcase`, then open http://localhost:4173/showcase/ |
| Checks | `npm run check` (tokens, contrast, icons, 12 stylesheet and screen rules, outtrue lint) |

---

## Contents

1. [Principles](#1-principles)
2. [The four constraints and their exceptions](#2-the-four-constraints-and-their-exceptions)
3. [References](#3-references)
4. [How the system is built](#4-how-the-system-is-built)
5. [Foundations](#5-foundations): colour, typography, space and size, layout, surfaces and elevation, focus, icons, motion, layers (z-index), cursors
6. [Components](#6-components)
7. [Patterns](#7-patterns)
8. [Content and voice](#8-content-and-voice)
9. [Accessibility](#9-accessibility)
10. [Building components in code](#10-building-components-in-code)
11. [Enforcement and governance](#11-enforcement-and-governance)
12. [Not yet verified](#12-not-yet-verified)

---

## 1. Principles

1. **The artwork is the loudest thing on screen.** The chrome is grey, flat and quiet so that colour, motion and contrast belong to the work. Nothing in the UI competes with the canvas.
2. **Hierarchy from lightness, weight and space, never hue.** With colour removed, every state still reads because it changes lightness, weight, shape or position. This also makes the UI work for colour-blind users by construction.
3. **Every value comes from a scale.** No colour, size, space, duration or easing is chosen at a call site. If a value is missing, it is added to `tokens.json` with a role name, or it does not ship.
4. **Instant beats animated for anything frequent.** A creative tool is used for hours. Tool switches, menus, row selection and keyboard actions do not animate. Motion is kept for rare moments and for state that moves in space.
5. **Direct manipulation is 1:1.** Scrubbing, dragging, panning and resizing follow the pointer exactly, respect the grab offset, and never lag behind it.
6. **Low floor, no ceiling.** The UI for a parameter that code declares is the same UI as for a built-in one. Nothing about the interface limits what code can do.
7. **Errors name the fix.** An error is the highest-contrast thing in its panel and says what to do next, in the user's own terms (line numbers, layer names).

## 2. The four constraints and their exceptions

| Constraint | Rule | Exceptions (complete list) |
|---|---|---|
| Monochrome | Chrome uses only the `gray` ramp through semantic tokens. | **User content** may carry any colour: the artwork, colour swatches, thumbnails, image and node previews. The field around a swatch stays grey. |
| Dark only | One theme. `color-scheme: dark` is set at the root. | None. |
| Inter only | Every element, including `code`, `kbd`, `pre` and the code editor, uses Inter. | None. Code uses Inter's Disambiguation set (ss02), tabular figures and a slashed zero instead of a monospace face. |
| No radius | `border-radius` is 0 everywhere; base.css sets it on `*`. | The **spinner** (in `.spinner` and pending buttons): a rotating arc only reads as loading when it is round. Lucide icons keep their own drawn geometry (round caps), which is the icon library's design and is not redrawn. Circles in user content are content. |

Why these work for this product: a monochrome, square UI reads as a precise instrument (in the spirit of Blender, TouchDesigner and hardware tools), keeps attention on the canvas, and makes generated colour easy to judge because nothing nearby is tinted.

## 3. References

Facts below were checked on 2026-12-08. Product names in the last group are interaction-pattern references only: no values, names or assets were copied from them.

**Method and structure**
- What a production design system contains (tokens, components, documentation, governance): [Figma, Design systems 103](https://www.figma.com/blog/design-systems-103-documentation-that-drives-adoption/); [Brad Frost, governance process](https://bradfrost.com/blog/post/a-design-system-governance-process/).
- Token format: [Design Tokens Community Group format](https://design-tokens.github.io/community-group/format/) (`$value`, `$type`, `$description`, aliases in braces).
- Ramp roles (backgrounds, component fills for rest, hover and pressed, borders, solids, text): the structure of [Radix Colors' 12-step scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale). Our values are computed, not copied.
- Docs structure (introduction, foundations, one page per component): Vercel Geist. Structure only.
- Systems decisions and hierarchy: Refactoring UI (Wathan and Schoger): spacing scale with ~25% steps, three text colours, emphasise by de-emphasising, no grey text on colour.
- Critique method: Interface Craft (Josh Puckett): context, first impressions, visual design, interface design, consistency, user context.

**Accessibility**
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/): 1.4.3 text contrast 4.5:1, 1.4.11 non-text contrast 3:1, 1.4.1 use of colour, 2.4.7 and 2.4.11 focus, 2.5.8 target size 24×24, 2.5.7 dragging alternatives, 2.2.2 pause and stop.
- ARIA Authoring Practices: tabs, radio group, menu, tree, slider and dialog keyboard models.

**Motion**
- Emil Kowalski, *Animations on the Web* (animations.dev): frequency decides whether to animate, ease-out for enter and exit, ease-in-out for on-screen movement, never `ease-in`, never from `scale(0)`, press at 0.96 to 0.97, exits shorter than enters, interruptible transitions over keyframes.
- Apple, *Designing Fluid Interfaces* (WWDC 2018): respond on pointer-down, 1:1 tracking with grab offset, interruptibility, critically damped springs by default, velocity handoff, rubber-banding.

**Type and icons**
- [Inter](https://rsms.me/inter/) 4.1: features verified in the shipped file with fontTools: axes `opsz` 14 to 32 and `wght` 100 to 900; `ss01` Open digits, `ss02` Disambiguation, `ss03` Round quotes and commas, `ss04` Disambiguation (no slashed zero), `ss05` Circled characters, `ss06` Squared characters, `ss07` Square punctuation, `ss08` Square quotes; plus `tnum`, `zero`, `case`, `cv01` to `cv14`.
- Blender's UI uses Inter with `ss01`, `ss02` and `tnum` ([blender PR 112795](https://projects.blender.org/blender/blender/pulls/112795)), a precedent for Inter in a dense creative tool.
- [Lucide](https://lucide.dev): `lucide-static` 1.89.0, ISC.

**Enforcement**
- [outtrue](https://github.com/jakubkrehel/outtrue) (Jakub Krehel, MIT): Oxlint and ESLint rules that keep React + Tailwind v4 code on a design system: `no-raw-values`, `layout-only-classname`, `closed-variants`, `no-boolean-variants`, `semantic-tokens-only`, `known-tokens`, `icon-button-label`, `wrapped-libraries`, `one-way-imports`, `index-in-sync`, `complete-composition`, and others. Every message names the fix. See §10 and §11.

**Interaction patterns studied (no values taken)**
- Blender: draggable number fields, area layout, dense dark panels.
- Figma: layers panel and property inspector.
- After Effects and Cavalry: properties listed under each layer in the timeline; keyframe diamonds.
- TouchDesigner: live previews inside nodes.
- The p5.js web editor and OpenProcessing: code beside its result with a play button.

## 4. How the system is built

```
design-system/
  tokens/tokens.json        source of truth (DTCG). Edit this, nothing generated.
  css/tokens.css            generated: CSS custom properties for plain CSS
  css/theme.css             generated: Tailwind v4 @theme with defaults reset
  css/base.css              fonts, reset, focus, reduced motion, text primitives
  css/components.css        every component's CSS, reads semantic tokens only
  icons/sprite.svg          generated from lucide-static; names by job
  fonts/                    InterVariable(.woff2, -Italic) + OFL licence
  showcase/index.html       every component and state, and the editor composition
  scripts/build-tokens.mjs  tokens.json -> tokens.css + theme.css, measures contrast
  scripts/build-icons.mjs   lucide-static -> sprite.svg
  scripts/check.mjs         lint rules for CSS and HTML, with --self-test
  scripts/serve.mjs         static server for the showcase (no dependencies)
```

**Token layers.** Primitive (`gray.0`–`gray.13`, `alpha.*`) → semantic (`color.surface.raised`, `color.fg.secondary`) → component (none yet; one is added only when a component must theme apart from its role). Components and product code read semantic tokens only. `check.mjs` fails on any `var(--gray-*)` outside tokens.css.

**Names.** Category, role, variant, state: `color.control.hover`. Roles avoid the CSS property word so Tailwind utilities do not double up: text colours are `fg` (`text-fg-primary`), boundaries are `line` (`border-line-control`). One word per idea: `subtle` means lower emphasis in every category.

**Generation.** `npm run tokens` rewrites both CSS files; `npm run check` fails when either is stale. Output is stable, so a second run leaves no diff. Hex values are computed from OKLCH lightness by the script, never by eye.

**Commands**

| Command | Does |
|---|---|
| `npm install` | Installs the one dev dependency, `lucide-static` |
| `npm run tokens` | Regenerates tokens.css and theme.css and prints the contrast report |
| `npm run icons` | Regenerates the icon sprite |
| `npm run check` | Fails if generated files are stale, any contrast pair fails, or any lint rule fires |
| `npm run showcase` | Serves the showcase at http://localhost:4173/showcase/ |
| `node design-system/scripts/check.mjs --self-test` | Proves every rule fails on a planted violation |

---

## 5. Foundations

### 5.1 Colour

**Ramp.** 14 steps, OKLCH with chroma 0, so every step is a true neutral. Steps are spaced finely at the dark end, where the surfaces live, and widely through the middle, where text needs to clear contrast thresholds.

| Step | OKLCH L | Hex | Used for |
|---|---|---|---|
| gray.0 | 0.130 | `#070707` | canvas ground |
| gray.1 | 0.165 | `#0e0e0e` | app and panel surface, inverse text |
| gray.2 | 0.195 | `#151515` | raised surface: headers, menus, dialogs |
| gray.3 | 0.225 | `#1c1c1c` | control rest |
| gray.4 | 0.255 | `#232323` | control hover |
| gray.5 | 0.290 | `#2b2b2b` | control pressed, selected row |
| gray.6 | 0.340 | `#383838` | decorative separator |
| gray.7 | 0.450 | `#555555` | disabled text, idle wires |
| gray.8 | 0.57 | `#777777` | input boundary (3:1) |
| gray.9 | 0.68 | `#989898` | muted icons |
| gray.10 | 0.78 | `#b7b7b7` | tertiary text, default icons, strong line |
| gray.11 | 0.87 | `#d4d4d4` | secondary text, solid pressed |
| gray.12 | 0.970 | `#f5f5f5` | primary text, solid rest, inverse surface |
| gray.13 | 1.000 | `#ffffff` | focus ring, selection, solid hover |

The canvas ground is darker than the panels, so the artboard sits in the deepest well and the UI recedes around it. Pure black is avoided everywhere except inside user content.

**Roles**

| Role token | Points at | Job |
|---|---|---|
| `color.canvas.ground` | gray.0 | Behind the artboard, node graph background |
| `color.surface.base` | gray.1 | App background, docked panels |
| `color.surface.raised` | gray.2 | Panel headers, menus, popovers, dialogs |
| `color.surface.inverse` | gray.12 | Tooltip, toast, inverse badge, error node header |
| `color.control.rest / hover / pressed / selected` | gray.3 / 4 / 5 / 5 | Fills for buttons, fields, rows |
| `color.solid.rest / hover / pressed` | gray.12 / 13 / 11 | The one primary action, pressed tool |
| `color.line.subtle` | gray.6 | Separators and panel seams (decorative) |
| `color.line.control` | gray.8 | Boundary that identifies an input |
| `color.line.strong` | gray.10 | Hovered input, drag-over |
| `color.line.selected` | gray.13 | Selected object, node, keyframe; invalid input |
| `color.fg.primary / secondary / tertiary` | gray.12 / 11 / 10 | The three text levels: APCA Lc 100 / 75+ / 60+ |
| `color.fg.disabled` | gray.7 | Disabled text (exempt from 1.4.3) |
| `color.fg.gutter` | gray.9 | Line numbers beside code; not for labels or hints (use fg.tertiary) |
| `color.fg.inverse` | gray.1 | Text on inverse and solid surfaces |
| `color.icon.default / muted / active / disabled` | gray.10 / 9 / 12 / 7 | Icon states |
| `color.focus.ring` | gray.13 | Focus indicator |
| `color.graph.wire / wire-active / wire-selected` | gray.7 / 10 / 13 | Node graph connections |
| `color.overlay.scrim` | black 60% | Behind modal dialogs |
| `color.overlay.image-outline` | white 10% | 1px inset outline on thumbnails and previews |

**Measured contrast** (from `npm run tokens`; every pair the UI renders is listed in tokens.json and fails the build under its minimum, in WCAG 2 and, for text, APCA: secondary text is most of this UI at 12 to 14px, so it needs |Lc| 75, and captions |Lc| 60):

| Pair | Ratio | Needs |
|---|---|---|
| fg.primary on surface.base | 17.71 | 4.5 |
| fg.secondary on control.selected | 9.55 (APCA Lc 76) | 4.5 (Lc 75) |
| fg.tertiary on surface.base | 9.63 (APCA Lc 63) | 4.5 (Lc 60) |
| fg.tertiary on control.hover | 7.84 | 4.5 |
| fg.tertiary on control.selected | 7.06 | 4.5 |
| fg.inverse on solid.pressed | 13.02 | 4.5 |
| line.control on control.rest | 3.81 | 3 |
| line.control on surface.base | 4.31 | 3 |
| focus.ring on control.selected | 14.16 | 3 |
| graph.wire-active on canvas.ground | 10.04 | 3 |

Tertiary text is the lowest step that clears 4.5:1 on every surface it sits on. Never place tertiary text on a surface lighter than `control.selected`.

**Status without colour.** Status is carried by shape, weight and inversion, always with a label:

| State | Mark | Text |
|---|---|---|
| idle | hollow square | secondary |
| running | half-filled square, slow pulse (the half fill stays when motion is reduced) | secondary |
| ok / compiled | filled square | secondary |
| warning | hollow diamond | secondary |
| error | filled triangle, same 8px box | primary (weight unchanged, so the label never reflows) |

An error banner adds a 2px white leading edge, the alert icon, a bold title and a sentence with the fix. An error node inverts its header. An invalid field gets a 2px white boundary plus the error line. Colour is never the only carrier of meaning, and here it is never a carrier at all.

### 5.2 Typography

Inter 4.1 variable, self-hosted (`fonts/InterVariable.woff2`), `font-display: swap`, `font-optical-sizing: auto` (the `opsz` axis switches between Text and Display cuts by size). While Inter loads, text shows in `Inter Fallback`: local Arial resized to Inter's metrics (`size-adjust`, ascent, descent and line-gap overrides in base.css), so nothing changes width when Inter swaps in.

**Features.** UI: `ss07` Square punctuation and `ss08` Square quotes, so no curve appears in chrome. Code: adds `ss02` Disambiguation (distinguishes l, I, 1, 0 and O). Every number that changes while you watch (inspector values, timecode, counters, frame numbers, the ruler) uses `font-variant-numeric: tabular-nums slashed-zero` (the `.num` class).

| Role | Size | Line height | Weight | Tracking | Used for |
|---|---|---|---|---|---|
| micro | 11px (0.6875rem) | 1.25 | 400 | 0 | Ruler ticks, size labels on canvas. Never sentences. |
| caption | 12px (0.75rem) | 1.4 | 400 / 500 | 0 | Field labels, helper and error text, shortcuts, meta |
| ui | 13px (0.8125rem) | 1.25 | 400 / 500 | 0 | Default: controls, rows, menus, inspector |
| body | 14px (0.875rem) | 1.5 | 400 | 0 | Paragraphs in dialogs and docs; max 65ch |
| title | 16px (1rem) | 1.4 | 600 | 0 | Dialog and empty-state titles |
| heading | 20px (1.25rem) | 1.4 | 600 | -0.01em | Docs and showcase sections |
| display | 32px (2rem) | 1.25 | 600 | -0.02em | Docs page title only |

Rules:
- Sizes are in rem so the reader's browser font size still applies. Line heights are unitless.
- Three weights only: 400, 500, 600. Nothing under 400. De-emphasise with a lighter text role, never a lighter weight.
- 13px is the deliberate density choice for a professional tool; 12px is the floor for anything a person reads; 11px is for glanceable labels only.
- Headings and short labels use `text-wrap: balance`; paragraphs use `text-wrap: pretty`. Interface text is `text-align: start`.
- Truncate with an ellipsis only where the full value is reachable (a tooltip, the inspector, rename on double-click).
- Natural case in data; sentence case on screen. No uppercase labels.
- `-webkit-font-smoothing: antialiased` is set once on the root.

### 5.3 Space and size

**Space scale** (`space.*`): 1px hairline, then 2, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96. From 8px up, adjacent steps differ by at least 25%, so a choice is never 12 against 13. In Tailwind these are `p-0.5, p-1, p-1.5, p-2, p-3, p-4, p-6, p-8, p-12, p-16, p-24` (4px steps); other steps are not used.

**Grouping.** Space inside a group is at most half the space between groups. A label sits 4px from its field, fields sit 8px apart inside a section, and sections are separated by 12px of padding plus a hairline.

**Sizes**

| Token | Value | Use |
|---|---|---|
| size.control-sm | 24px | Inspector rows, timeline track headers, small buttons. The WCAG 2.5.8 minimum target. |
| size.control-md | 28px | Default control and row height |
| size.control-lg | 32px | Toolbar tools, dialog buttons |
| size.panel-header | 32px | Panel headers and tabs |
| size.toolbar | 40px | Top toolbar |
| size.icon-sm / md / lg | 12 / 16 / 20px | Icons beside captions / in controls / large empty states |
| size.sidebar | 248px | Layers panel default width |
| size.inspector | 280px | Inspector default width |
| size.timeline | 240px | Bottom panel default height |
| size.panel-min | 200px | Minimum panel width |
| size.dialog-sm / md | 400 / 560px | Dialog widths |
| size.measure | 65ch | Max paragraph length |

**Hit areas.** Every target is at least 24×24. A 24px button gets an invisible 28px target from a pseudo-element; neighbours keep at least 4px between them so extended targets never overlap.

### 5.4 Layout

```
┌───────────────────────────────────────────────────────────────┐
│ Toolbar 40: project · tools · + Sketch · transport · Export   │
├──────────┬─────────────────────────────────────┬──────────────┤
│ Layers   │                                     │ Inspector    │
│ 248      │   Viewport (canvas.ground)          │ 280          │
│          │   artboard centred, overlays above  │              │
├──────────┴─────────────────────────────────────┴──────────────┤
│ Timeline · Code · Graph (tabs), 240                           │
└───────────────────────────────────────────────────────────────┘
```

- Panels are separated by 1px seams of `line.subtle`, not by gaps or shadows. Panels are fixed width and resizable through a splitter; the viewport flexes.
- Docking (dockview, per the research) can rearrange any panel; saved layouts are a later feature. The default layout above is what the showcase composes.
- The minimum supported viewport is 1024×640. Below that, side panels collapse to toggles. The canvas, timeline and graph are two-dimensional content and are exempt from 320px reflow (WCAG 1.4.10 exception); document-like surfaces (dialogs, docs, settings) still reflow.
- Scrollable panels set `overscroll-behavior: contain`.
- Leading and trailing use logical properties (`padding-inline-start`), so a future RTL pass is mechanical.

### 5.5 Surfaces and elevation

Dark interfaces show depth by getting lighter, not by casting shadows. Three levels:

| Level | Surface | Edge | Shadow | Examples |
|---|---|---|---|---|
| 0 flush | surface.base | 1px seam | none | Docked panels |
| 1 floating | surface.raised | 1px white ring at 10%, inside the shadow | shadow.floating `0 0 0 1px oklch(1 0 0 / 0.1), 0 8px 24px oklch(0 0 0 / 0.5)` | Menus, popovers, tooltips (inverse), toasts (inverse) |
| 2 modal | surface.raised | 1px white ring at 10%, inside the shadow | shadow.modal `0 0 0 1px oklch(1 0 0 / 0.1), 0 16px 48px oklch(0 0 0 / 0.6)` + scrim 60% | Dialogs, command palette |

Floating edges are a translucent ring rather than a solid `line.subtle` border, so the same edge works over any surface or artwork; the soft black layer stays because these float over bright generative art, where it is visible. Seams and dividers stay real 1px borders, also on high-density screens: `line.subtle` is only 1.6:1 against the surface, and at 0.5px the seams this line-built UI depends on would vanish.

Inverse surfaces (tooltip, toast) are the lightest thing on screen, so they separate from any artwork without a heavier shadow. Never stack a raised surface on another raised surface without a line between them.

Borders do structure, not decoration: input boundaries (3:1), separators, selection, drop targets. A disabled control's boundary is dashed, so it reads as unavailable without dimming its label below legibility.

### 5.6 Focus

- `:focus-visible` only, so keyboard users get a ring and pointer users do not.
- 2px solid `focus.ring` (white), offset 2px. On white primary buttons the offset gap keeps the ring visible against the panel.
- Rows, cells, tabs and menu items inside scrollers use an inset ring (`data-focus="inset"` or `outline-offset: -2px`) so the ring is never clipped.
- Composite inputs (number field, colour field) draw the ring on the wrapper through `:focus-within`.
- Menu items show focus as the inverted highlight, the same as hover, because the menu is a single focus stop with arrow-key movement.
- Forced-colours mode switches the ring to the system `Highlight` colour.
- No focused element may sit fully under sticky chrome (2.4.11): panels pad their scrollers by their header height.

### 5.7 Icons

- **Library:** Lucide (`lucide-static`, pinned at 1.89.0 in package.json), ISC licence, shipped in `icons/LICENSE-Lucide-ISC.txt`.
- **Delivery:** `npm run icons` compiles the icons the app uses into `icons/sprite.svg`. Markup: `<svg class="icon" aria-hidden="true"><use href="icons/sprite.svg#i-pen"/></svg>`. In React this is one `Icon` primitive with a closed `name` union generated from the same map.
- **Names by job:** `select`, `pen`, `sketch`, `graph`, `seed`, `keyframe`, `export`… mapped to Lucide names in `scripts/build-icons.mjs`. Swapping a glyph is a one-line change in that map.
- **Size and stroke:** 16px in controls and rows, 12px beside captions, 20px for empty states. Stroke is set by CSS in Lucide's 24-unit grid so it renders at 1.5px at 16px and 20px, matching Inter at 400 to 500. Library geometry and caps are never redrawn.
- **Colour:** `currentColor` only. States come from `icon.*` tokens. Outline is the default; `data-fill` is used only for play and pause.
- **No hand-drawn icons.** `check.mjs` fails on pasted `<path>` art in markup.
- Current set (45): select, direct, pen, rect, ellipse, text, frame, hand; sketch, graph, shape, image, group, layers, shader; eye, eye-off, lock, unlock, grip, more; chevron-right, chevron-down, plus, minus, close, search, undo, redo; play, pause, skip-back, skip-forward, loop, keyframe, seed, record; mic, pointer-input, export, code, sliders; check, alert, info.

### 5.8 Motion

**When to animate.** Decided by how often a person sees it:

| Frequency | Examples | Decision |
|---|---|---|
| Hundreds of times a day | Tool switch, keyboard shortcut, menu, context menu, tooltip, tab switch, row hover and selection, scrub, undo | **Never animated.** Instant. |
| Often | Button hover, input hover | Colour only, 120ms `ease` |
| Occasionally | Popover from a pointer, toast, dialog | Short enter, shorter exit |
| Rarely | Export complete, first launch | May carry a single considered moment |

Anything opened from the keyboard is instant, even if the pointer version animates.

**Presets**

| Preset | Duration | Easing | Properties | Used by | Reduced motion |
|---|---|---|---|---|---|
| instant | 0ms | — | any | as above | same |
| micro | 120ms | `ease` | background-color, color, border-color | hover | same |
| press | 150ms | ease-out | scale to 0.96 | text buttons on pointer press; switch thumb | none |
| enter | 180ms | ease-out | opacity, scale from 0.97, translate 8px | popovers, toasts | opacity only |
| exit | 120ms | ease-out | opacity, translate 4px | popovers, toasts | opacity only |
| overlay | 200ms | ease-out | dialog opacity + scale from 0.97, scrim opacity on the same clock | dialogs, command palette | opacity only |
| move | 240ms | ease-in-out | transform | reorder settle, panel collapse | none |
| loader | 900ms | linear | rotate, translate | spinner, indeterminate progress | spinner pulses; progress fills the track dimly |
| pulse | 1600ms | ease-in-out | opacity 1 to 0.4 | running status, live driver, skeleton, loading thumbnail | none (the shape still says the state) |
| follow | 0ms | 1:1 with the pointer | transform | drag, scrub, pan, zoom, playhead | same |

Easings: `ease.out` = `cubic-bezier(0.23, 1, 0.32, 1)`, `ease.in-out` = `cubic-bezier(0.645, 0.045, 0.355, 1)`, `ease.hover` = `ease`, `ease.linear` = `linear`. `ease-in` is never used.

**Rules**
- Interactive state uses transitions, which reverse mid-flight. Keyframes are only for one-shot or looping motion (spinner, pulse, enter).
- Name the transitioned properties; `transition: all` fails the check.
- Animate `transform`, `opacity` and colours only. Never width, height, top or left.
- Nothing enters from `scale(0)`. Popovers grow from their trigger (`transform-origin` set to the trigger side); dialogs grow from the centre.
- Press feedback (0.96) is on text buttons only. Tools and icon buttons do not move: they are pressed hundreds of times.
- Exits are shorter than enters and travel less.
- Drag, scrub and pan respond on pointer-down, track 1:1 with pointer capture and keep the grab offset. A released drag that settles uses a critically damped spring (bounce 0); bounce is never used in chrome.
- Every animated change leaves a static cue (colour, icon or label), so nothing is communicated by motion alone.
- `prefers-reduced-motion: reduce` removes movement and scale, keeps short opacity and colour changes, and stops loops. The artwork itself follows the project's playback setting, not the UI preference; the editor never autoplays a sketch on load.
- The live-input driver mark and running status pulse at 1.6s; under reduced motion they are static.

### 5.9 Layers (z-index)

| Token | Value | For |
|---|---|---|
| z.canvas-overlay | 10 | Handles, guides and selection above the artboard |
| z.panel | 20 | Docked panels above the viewport |
| z.dock-preview | 30 | Docking drop preview |
| z.popover | 40 | Menus, popovers |
| z.dialog | 60 | Dialogs (native top layer when using showModal) |
| z.toast | 70 | Toasts |
| z.tooltip | 80 | Tooltips, above dialogs |
| z.drag | 90 | Drag ghost |

### 5.10 Cursors

`default` for chrome (it is a tool, not a web page: buttons do not use `pointer`); `ew-resize` on scrubbable numbers and sliders; `col-resize` and `row-resize` on splitters; resize cursors on canvas handles; `crosshair` for the pen and shape tools; `grab` and `grabbing` for the hand tool; `progress` on a pending button.

---

## 6. Components

All components are implemented in `design-system/css/components.css` and shown, in every state, in the showcase. "React ready" means a typed primitive exists in `src/design-system/components/` (listed in its INDEX.md); the rest are CSS only until a phase needs them (§10). TreeRow ships as `ListRow`, Field as `TextField`, CodeSurface as `CodeEditor` (CodeMirror 6).

### 6.0 Registry

| Component | Class | Variants (closed) | Sizes | Status |
|---|---|---|---|---|
| Text | `.text-{micro,caption,ui,body,title,heading,display}` | role | — | React ready |
| Icon | `.icon` | — | sm, md, lg | React ready |
| Kbd | `.kbd` | — | — | React ready |
| Button | `.button` | primary, secondary, ghost | sm, md, lg | React ready |
| IconButton | `.button[data-icon-only]` | primary, secondary, ghost | sm, md, lg | React ready |
| Tool | `.tool` | — | — | css only: the toolbar toggles use IconButton |
| Toolbar | `.toolbar` | — | — | React ready |
| SegmentedControl | `.segmented` | — | — | css ready |
| Field | `.field` (label, control, help, error) | — | — | React ready (Field, and the label inside TextField, Select) |
| TextInput / TextArea / Search | `.input`, `.input-wrap` | — | — | React ready |
| InlineField | `.inline-field` | — | row, toolbar | React ready |
| Select | `.select` (native) | — | — | React ready |
| NumberField | `.number` | — | — | React ready |
| VecField | `.vec` of NumberFields | — | — | React ready |
| ParamSlider | `.slider` | — | — | React ready |
| DriverMark | `.driver` | const, keys, expr, link, live | — | React ready (const, keys) |
| Checkbox | `.check` | — | — | css ready |
| Switch | `.check.switch` | — | — | React ready |
| ColorField | `.color-field` + `.swatch`; picker `.color-picker` (react-colorful) | — | — | React ready |
| GradientBar | `.gradient-bar` (track, strip, stop, edit) | — | — | React ready |
| XYPad | `.xy-pad` (area, dot, fields) | — | — | React ready |
| AngleDial | `.angle-dial` (face, hand) | — | — | React ready |
| Tabs | `.tabs` / `.tab` | — | — | React ready |
| Panel | `.panel` (header, title, actions, body) | — | — | React ready |
| Section | `details.section` | — | — | React ready |
| PropertyRow | `.prop` | — | — | React ready |
| TreeRow | `.row` | — | — | React ready |
| Badge | `.badge` | neutral, strong, inverse | — | React ready |
| Status | `.status` | idle, running, ok, warning, error | — | React ready (`hideLabel` for a mark in a dense row) |
| Message | `.message` | info, error | — | React ready |
| Tooltip | `.tooltip` | — | — | React ready |
| Menu | `.menu` | — | — | React ready |
| Popover | `.popover` | — | — | React ready |
| Dialog | `dialog.dialog` | — | sm, md | React ready |
| Toast | `.toast` | — | — | css ready |
| Progress | `.progress` | determinate, indeterminate | — | React ready |
| Spinner | `.spinner` | — | — | React ready |
| Skeleton | `.skeleton` | — | — | css ready |
| EmptyState | `.empty` | — | — | React ready |
| CodeSurface | `.code` | — | — | React ready (CodeMirror theme in Phase 0) |
| Timeline parts | `.timeline`, `.key`, `.playhead`, `.timecode` | key ease: smooth, linear, hold | — | React ready (Timeline, TimelineKey) |
| Graph parts | `.graph`, `.node`, `.port`, GraphCanvas, GraphPort | node state: normal, selected, error, bypassed; port type: value, geometry, field | xyflow | built |
| Canvas overlays | `.selection`, `.handle`, `.size-label`, `.guide` | — | — | css ready |
| Splitter | `.splitter` | vertical, horizontal | — | React ready |
| CommandPalette | `.command-search` inside a dialog (cmdk) | — | — | built (src/features/input/command-search.tsx) |

State order for every interactive component, strongest first: **disabled, invalid, focus, pressed, hover, selected, rest.** Hover never overrides focus or invalid, and disabled controls ignore hover and press.

### 6.1 Button

**Purpose:** run an action. **Anatomy:** optional leading icon, label, optional trailing icon.

| Variant | Look | Use |
|---|---|---|
| primary | solid near-white, dark label | The one primary action in a view (Export, Delete layer inside its confirmation) |
| secondary (default) | control fill, white label | Everything else |
| ghost | transparent, secondary label | Actions inside panels, rows and toolbars |

Sizes: sm 24 (12px label), md 28, lg 32. Icon-only buttons are square at the same heights.

States: hover lifts the fill one step (120ms colour); pressed goes one step further, and text buttons scale to 0.96 over 150ms; `aria-pressed="true"` or `aria-expanded="true"` shows the selected fill; disabled shows the rest fill with disabled text and no hover or press.

**Pending:** the label stays in the DOM, its content is hidden, a spinner takes the same box, `aria-busy="true"` and `aria-disabled="true"` are set, and repeat activation is ignored. The width never changes and the label is never swapped for "Saving…". Pending keeps the variant's look; it is not drawn as disabled.

**Destructive actions** use the secondary look until their confirmation, where the destructive button is the primary.

**When not to use.** A command shown only as an icon (toolbars, row actions): use IconButton, which requires the accessible name. Two primaries in one view: one of them is not the main action; make it secondary. Mutually exclusive dialog states (Export, then Done) may each have one.

Keyboard: Enter and Space activate. Accessibility: icon-only buttons require `aria-label` naming the action ("Hide layer", not "Eye"); tooltips repeat the label and the shortcut.

### 6.2 Tool and toolbar

Tools are 32px square icon toggles in a `role="toolbar"`. Exactly one tool in a group is `aria-pressed="true"`, shown inverted (solid fill, dark icon). Tools never animate. Each tool's accessible name includes its shortcut ("Pen (P)"). Toolbar groups are separated by a 16px hairline. Arrow keys move between tools; Tab leaves the toolbar. `Toolbar` keeps its own roving tab stop rather than Base UI `Toolbar`: Base UI roves only between its own `Toolbar.Button` items, and ours hold menus, tooltip-wrapped buttons, a rename field and the timecode.

### 6.3 Segmented control

A `role="radiogroup"` of `role="radio"` buttons. The checked item takes the selected fill. Arrow keys move and select (roving tabindex); only the checked item is in the tab order. Use for 2 to 4 mutually exclusive options that are all visible (renderer, input source). Built as `Segmented` on Base UI `RadioGroup`; it never grows past its column: items shrink to 28px and labels truncate, with the full label as the button's title. **When not to use:** five or more options, or labels longer than about 12 characters: use a Select, which keeps the panel width.

### 6.4 Field, text input, select

**Anatomy:** label (caption, 500, secondary), control, then help text or an error line. The label is a real `<label for>`; a placeholder is never the label and shows an example value only.

| State | Boundary | Other |
|---|---|---|
| rest | 1px line.control (3:1) | control fill |
| hover | 1px line.strong | — |
| focus | 1px line.strong + 2px focus ring | — |
| invalid | 2px line.selected (white) | error line with alert icon, `aria-invalid`, `aria-describedby` |
| disabled | 1px dashed line.subtle | transparent fill, disabled text |
| read-only | 1px line.subtle | transparent fill, primary text |

Validation runs on blur and submit, never by disabling the submit button. The error sentence says how to fix it: "Enter a whole number from 1 to 240, such as 60." Required fields are marked in the label with the word "required", not an asterisk alone. Selects are native `<select>` elements, restyled, so their keyboard behaviour and pickers stay the platform's.

**InlineField** edits a name where it is shown (a layer row, the project name). It has no visible label, because it replaces the text it renames; its accessible name says what is being named. It opens with the text selected, commits on Enter or blur and cancels on Escape, and keys stay inside it so a row's shortcuts do not fire while typing. **When not to use:** any value entered in a form or dialog: use TextField, which has a visible label, help and error text.

### 6.5 NumberField and VecField

A compact (24px) field with a one-letter scrub handle (X, Y, R, W) and a right-aligned tabular value, with optional unit.

| Input | Result |
|---|---|
| Drag the letter horizontally | One step per pixel; Shift ×10, Alt ×0.1 (the value then shows one more decimal); the field shows its scrubbing state; with a mouse the pointer is locked and hidden, so the drag never runs out of screen; Escape puts the value back |
| Type | Sets the value on Enter or blur; Escape restores the last good value. Sums work: `+ - * / ( )`, unary minus, and `%` (of the artboard for X, Y, W and H, else of the range maximum), so `120+40` sets 160. Built without `eval` |
| Arrow Up / Down | Step by one increment; Shift ×10, Alt ×0.1 |
| Text that cannot be parsed | Not committed; the field shows why; the last good value is kept. A sum still being typed (`12+`, `2*(3`) is not shown as an error |
| Expression-driven value | Read-only; shows the expression text; the driver mark opens the editor |

VecField puts two to four NumberFields in one row with 4px gaps, as a labelled group. Our own input, not Base UI `NumberField`: Base UI's input refuses `* / ( )` as you type and commits on every key, so it cannot take sums or the commit-on-Enter rule.

### 6.6 ParamSlider

The control code exposes through `export const params`. A 24px bar: the fill shows the value's position, the value is printed inside it, right-aligned in tabular figures. No separate thumb: the fill's leading edge is the thumb.

- `role="slider"` with `aria-valuemin`, `aria-valuemax`, `aria-valuenow`, `aria-valuetext` (formatted value).
- Pointer-down sets the value at the pointer and starts a 1:1 drag with pointer capture.
- Arrow keys step, Shift ×10, Home and End go to the limits, Page Up and Down step ×10.
- Double-click opens the value for typing (a NumberField in place).
- Disabled: dashed boundary, no fill, disabled value text.

### 6.7 DriverMark

The 16px mark before every animatable parameter. It tells you what owns the value and opens the matching editor:

| Driver | Mark | Click opens |
|---|---|---|
| const | hollow diamond, muted | Add a keyframe at the current time |
| keys | filled diamond | Keyframe navigation for this parameter |
| expr | hollow square | Expression editor |
| link | bar | Link target |
| live | filled square, slow pulse | Input binding (mic, MIDI, pointer) and Record take |

Each mark has one accessible name that says the state and the action ("Rotation is keyframed. Open keyframes"), shown as a tooltip, never as a `title` and never with `aria-pressed` beside it. Its hit area is 24px around the 16px mark; a disabled mark does not react to hover. Shape carries the meaning, never colour.

### 6.8 Checkbox and Switch

Checkbox: 14px square, solid when checked with a dark tick, a bar when indeterminate, dashed when disabled. The label is part of the hit target. Switch: 28×16 track with a 10px square thumb that moves 12px over 150ms (no movement under reduced motion); `role="switch"`. Switch labels describe the ON state ("Show safe area").

### 6.9 ColorField

A swatch (content colour, 1px white-10% inset outline) and the hex value in tabular uppercase. The hex box reads 3, 4, 6 or 8 digits; alpha lives in the last two, and picking a new colour keeps it. Text it cannot read gets the invalid look; Escape puts the colour back; leaving without a change commits nothing. Focus rings the hex box when it has focus, and the swatch when its button does. The swatch opens a popover picker: react-colorful's saturation, hue and alpha areas (each a slider: arrows move it), squared to the system, and the value as OKLCH text, which takes any CSS colour (`oklch(…)`, `rgb(…)`, a name) and commits it as hex. A `palette` slot under it holds the document's palette; the design system draws none of its own. react-colorful injects unlayered styles, so its overrides live in `vendor.css`, imported after the layers. This is the only component that shows hue, besides the gradient bar, because the hue is the user's content.

### 6.9a Editor widgets (Z §4)

- **GradientBar:** the gradient painted from samples on a 24px bar, each stop a square of its colour standing over it. Click the bar to add a stop with the colour already there; drag a stop along it, or more than 24px off it to remove it (never below two stops; it dims while off). Each stop is a slider: arrows 1% (Shift 10%), Home and End, Delete removes. The chosen stop's colour, position and Remove sit under the bar. Hand-written, not Base UI `Slider`: Base UI moves the nearest thumb when the track is pressed, where pressing here adds a stop.
- **XYPad:** a 72px square, y growing downward as on the canvas, with a square dot and X and Y fields beside it. Drag anywhere; Shift locks to the axis moved most. Arrows step (Shift ×10).
- **AngleDial:** a 32px square with a hand from the centre, 0° pointing right, clockwise positive. Pressing points it at the pointer the shorter way round; dragging keeps whole turns (−720° stays −720°); Shift snaps to 15°. Arrows turn 1° (Shift 15°), the wheel 1° (it does not scroll the panel). A NumberField beside it takes typed angles and sums.

### 6.10 Tabs

`role="tablist"`, `role="tab"`, `role="tabpanel"`. The selected tab has primary text and a 2px white underline; others are tertiary. Arrow keys move and activate (roving tabindex); Home and End jump. Switching tabs is instant.

### 6.11 Panel, Section, PropertyRow

- **Panel:** header (32px: title or tabs, trailing actions) above a scrolling body. Panels sit flush against one another with 1px seams.
- **Section:** native `<details>` and `<summary>` with a chevron that rotates 90° (120ms; instant under reduced motion). Enter and Space toggle it. A closed section unmounts its body; an open one skips layout and paint while scrolled out of view (`content-visibility: auto`). With `remember="kind:section"` the open state is kept per kind of object and section, across selections and reloads. A section action (Reset) sits beside the summary, which keeps room for one short word.
- **PropertyRow:** a three-column grid: 16px driver mark, 88px label (secondary, truncates with the full name in a tooltip), control. Rows are 24px, 8px apart.

### 6.12 TreeRow (layers)

28px rows, indented 16px per depth: twisty, kind icon, name, optional meta (renderer, frame count), trailing actions.

| State | Look |
|---|---|
| hover | control.rest fill, primary text (pointer devices only) |
| selected | control.selected fill, primary text, 2px white leading edge |
| focus | inset 2px ring |
| hidden | name and icon in disabled text; the eye-off action stays visible |
| locked | the lock action stays visible |
| drop before / after | 2px white line at the insertion edge |
| drop inside | 2px white inset outline |

Actions appear on hover, focus-within and selection; an action that is on (hidden, locked) stays visible so the row always shows why it behaves differently.

Semantics: `List tree` renders `role="tree"` with treeitems carrying `aria-level` (group headers are level 1 and carry `aria-expanded`); a flat list stays a listbox of options. **When not to use** List: for commands that run and close (use a Menu, which takes focus back to its trigger); List is for picking and acting on items that stay on screen.

Keyboard (tree pattern): Up and Down move; Right expands or enters; Left collapses or goes to the parent; Enter renames; Space toggles selection; Shift and Ctrl extend it; Delete removes with undo. Drag to reorder has a keyboard and menu alternative (Move up, Move down, Move into group), per WCAG 2.5.7.

### 6.13 Badge and Status

Badges are 18px, caption weight 500, tabular. Tones: neutral (hairline), strong (strong line, primary text), inverse (solid, dark text, used for errors and counts that need attention). Status marks are described in §5.1.

### 6.14 Message (inline banner)

Sits inside a panel. Leading icon, bold title, body, optional actions, optional dismiss. **When not to use:** a passing confirmation of something that already worked ("Saved") belongs in a Toast or the status bar; a Message stays until its cause is gone. The info tone has a 2px strong-grey leading edge; the error tone has a 2px white edge and the alert icon, and uses `role="alert"` only when it appears in response to the user's own action. The body names the fix and links to the cause: "`noise is not defined` on line 18. Import it from `@app/noise` or call `random()`, then press Run." with a "Show line 18" action.

### 6.15 Tooltip

Inverse surface, caption text, optional shortcut. **When not to use:** for anything interactive or longer than a line (use a Popover; a tooltip cannot be entered or clicked). Opens after 500ms hover or immediately on keyboard focus; once one tooltip is open, neighbours open instantly with no delay or animation. Never holds information that is not also available elsewhere; never on a disabled native button (use `aria-disabled` so it stays focusable, or put the reason in text).

### 6.16 Menu

Raised surface, 4px vertical padding, 28px items: icon column, label, shortcut or hint. Highlight is the inverted solid fill (hover and keyboard alike). **When not to use:** to choose one value that stays shown in a field (use a Select, which shows the current choice when closed); a Menu runs commands. Disabled items stay visible with a hint that says why ("Sketch only"). Separators are hairlines; group labels are caption, tertiary.

**ContextMenu** is the same menu opened by right-click, or the menu key and Shift+F10 on anything focused inside its area, at the pointer. It is a shortcut, never the only way to an action: everything in it is also in a toolbar, the inspector or Ctrl+K.

Keyboard: from the trigger, Enter, Space or Down opens and focuses the first item; Up opens to the last. In the menu, arrows move, Home and End jump, typing a letter jumps to the next match, Enter activates and closes, Escape and Tab close and return focus to the trigger. Menus open instantly.

### 6.17 Popover

Raised surface with 12px padding. **When not to use:** when the user must answer before going on, or the content needs its own title and footer actions (use a Dialog, which makes the page inert); a Popover is light and closes on an outside click. Opens from its trigger: from a pointer it grows from the trigger side (enter preset); from the keyboard it appears instantly. Focus moves into it; Escape closes and returns focus. Clicking outside closes non-modal popovers.

### 6.18 Dialog

Native `<dialog>` opened with `showModal()`: the page behind becomes inert, focus is trapped, Escape closes, and focus returns to the opener. Header (title, 16/600; close button), body (14px, secondary), footer (right-aligned actions, primary last). Header and footer stay put while the body scrolls, so the actions never leave a short window. Every close (Escape, the close button, the parent) reports to `onClose` once. The title names the action and the object ("Delete "Flow field"?"); the body states what is lost and whether it can be undone; buttons are verb plus object ("Delete layer", "Cancel"). Initial focus goes to the first control of the body, or else the first footer action, which is the least destructive; never the close button. Enter and exit use the overlay preset; the scrim animates on the same clock.

### 6.19 Toast

Inverse surface, bottom-right, in a polite live region that exists before any toast is added. A toast with an action ("Layer archived. Undo") stays until it is used or dismissed; an informational toast may dismiss itself after 5 seconds unless hovered or focused. Never used for errors that need action (those are Messages in the panel that failed).

### 6.20 Progress, Spinner, Skeleton

- **Progress:** a 2px bar, white on line.subtle, `role="progressbar"` with a value and a text twin ("Exporting frame 384 of 600"). Indeterminate slides a 30% segment; under reduced motion it fills the track in line.strong instead (a still 30% would read as 30% done).
- **Spinner:** a 12px round arc (1.5px, three quarters of a circle, the one allowed radius), rotating at 900ms linear and centred in its box. With a `label` it is `role="img"` with that name; without one it is decoration (`aria-hidden`), and the surrounding text says what is loading. Under reduced motion it breathes in place instead of turning.
- **Skeleton:** flat control-rest blocks at the content's real geometry; a slow opacity pulse that stops under reduced motion. No shimmer gradients.

### 6.21 Empty state

Says what the place is, how to fill it, and offers one next action: title (ui, 600), one or two sentences (tertiary), one button. A filtered empty state names the query and offers to clear it.

### 6.22 Code surface

The CodeMirror 6 theme is built from these tokens. Inter with `ss02`, tabular figures and slashed zero; 13px on a 20px line. Gutter numbers are fg.gutter (gray.9, readable at 4.5:1 but quieter than code); the current line number is secondary and its line gets the control-rest band; an error line number is primary and bold, and the error span gets a wavy underline in primary text. Syntax uses one hue: keywords primary 600, functions and numbers primary 400, properties secondary, strings secondary italic, comments tertiary.

Completion is a raised list (surface.raised, hairline line.subtle, no icons) in caption size: the matched letters are primary 600, the signature tertiary after the name, the chosen row control-selected. Brackets and quotes close as you type.

The console sits under the editor, collapsed to a 28px bar ("Console", the line count, how many were left out, Clear) until something is printed. Lines are caption size, at most 132px tall then scrolling, and stay scrolled to the newest unless you scroll up. Plain logs have no mark; warnings get the info icon and errors the alert icon, both on an overlay-hover band, because colour is not used for status. A Code node's lines start with its name in tertiary text; the frame number sits at the right in tabular figures.

When a Code node is selected, the Code tab edits it: the header says "Node: name", and Run, Revert and the problem message behave as for a layer. A runtime failure is titled "This node failed on line N" (never the node's name, which can be a sentence) with the message capped at 96px and scrolling.

### 6.23 Timeline parts

- Track headers on the left (200px), tracks on the right, a 24px ruler with micro tick labels.
- Keyframes are 9px diamonds (bezier), squares (linear) or narrow bars (hold); selected keys are white with an outer ring and `aria-current`. A focused key moves with Left and Right (Shift: ten frames), and the Key time field sets it exactly, so dragging is never the only way (WCAG 2.5.7).
- Clips are control-hover blocks with a control boundary; a selected clip has a white boundary.
- The playhead is a 1px line.selected line with a pentagon head, moved by `translate` (no layout per frame). It moves 1:1 with scrubbing and linearly during playback. Ruler labels count whole steps (0.3 s, never float noise).
- Timecode uses tabular figures at 13/500.
- Keyboard: Left and Right step one frame, Shift ten; J, K, L shuttle; Home and End jump; K or Space plays and pauses.

### 6.24 Node graph parts

- Background: canvas ground with a 16px dot grid in line.subtle.
- Nodes: raised surface, 184px, 28px header (kind icon, title, status mark), optional 72px live preview on the canvas ground, then ports at 24px.
- Port shapes name the type: square for values, diamond for geometry, triangle for fields. Connected ports are filled.
- Wires: bezier curves; idle gray.7, data that changed this frame gray.10, selected white and 2px.
- States: selected (white boundary and ring), error (inverted header and an error line naming the fix), bypassed (50% opacity, dashed boundary).
- Built on xyflow through `GraphCanvas` and `GraphPort` (src/design-system/components/graph.tsx); never import xyflow directly. A port's hit area is 24px over its 8px shape, on 24px rows, so neighbouring targets never overlap. Every wire can also be made without dragging: the inspector's Input from select lists each output that fits the input and makes no loop ("Circle 2" when two share a name).
- Rows truncate: a long name or value ends in an ellipsis inside the node, and the inspector shows it whole. The header's count uses grouped digits. An error line stops at three lines; the inspector's Message has all of it.
- Inputs that take wires (shapes, points, numbers) have a port; the rest (choices, colours, text, switches) are rows in tertiary text with no port, set in the inspector.
- A node type the app does not know (a newer file) shows as "Unknown node" with an alert icon and the ports its wires use, so it can be seen and deleted.
- Fit view leaves 32px around the nodes and never zooms past 100%. A new node goes at the centre of the view, or the nearest free spot, and the view pans to it if it lands outside.
- Previews: P or the inspector's Preview switch puts the 72px strip (drawn at 2x) under the header, the node's shapes or points in fg.primary on the canvas ground, fitted to their own bounds with 6px padding. Dots shrink as points crowd, so a dense field reads as texture. Redrawn at most 10 times a second.
- Bypass: B or the inspector's Bypass switch; the bypassed state above, and the header's status reads "Bypassed". The inspector says what passes through, or that nothing does.
- Viewer: a sink in Output. While its On canvas switch is on, the canvas shows its input instead of the Output, its header reads "On canvas", and a notice (eye icon, line.strong boundary) sits at the editor's top left until it is turned off.
- Lit wires (graph.wire-active): the wires out of every node whose result is new. An edit lights the chain below it for 300 ms; playback keeps Time-driven chains lit. Selection outranks it.
- Groups are frames behind their nodes: a dashed line.strong boundary on overlay.hover, a 28px name bar (group icon, name, node count that never wraps) and 16px padding. The frame fits its nodes as they move; dragging it moves them all in one undo step. Selected: solid white boundary. Deleting a frame ungroups; its nodes stay. Ctrl+G groups the selection, Ctrl+Shift+G ungroups.
- An input shown as a layer slider has a sliders mark after its name, and its value is the slider's at the playhead. In the inspector its row says which slider sets it; the sliders button after each settable input turns this on and off (pressed when on). The sliders themselves are in the layer's Parameters section, keyframeable like any parameter, named by the input ("Count") or, when two share a name, by node and input.

### 6.25 Canvas overlays

Selection is a 1px white outline; handles are 7px squares with a dark fill and a white edge; the size label is an inverse micro tag below the selection; smart guides are white at 60% opacity. Overlays are drawn above the artwork in screen space, so they stay 1px at any zoom.

Layer transform handles (`.transform-handles`) follow these rules on the selected layer: its box is the 1px outline (drag inside to move, Shift for one axis), the four corner squares scale around the anchor, a 9px round handle on a 24px stem above the top edge rotates (Shift: 15° steps), and the anchor is a small cross at 60% opacity. The box takes focus: arrow keys move 1 artboard pixel, Shift 10. A locked layer, or one in a locked group, shows a dashed box and no handles. A drag on a keyframed value sets the key at the playhead, as the inspector does.

### 6.26 Splitter

A 1px seam with a 7px invisible hit area. Hover shows line.strong; dragging shows white. Keyboard: focusable, arrows resize by 8px (Shift 32px), Enter collapses or restores the panel. `role="separator"` with `aria-orientation` and `aria-valuenow`.

### 6.27 Command palette

A dialog (560px) with a 44px search field and a list of menu items with shortcuts. Opens with Ctrl+K, instantly. Up and Down move, Enter runs, Escape closes. Results show the command, its location ("Layer ▸ Duplicate") and its shortcut.

---

## 7. Patterns

**Editor shell.** One primary action in the toolbar (Export). The project name is followed by its save state in tertiary text. Transport (go to start, play, timecode) is centred. The showcase's first section is the reference composition.

**Inspector.** Sections in a fixed order: Transform, the layer kind's own section (Sketch, Shape, Text, Image), Appearance (opacity, blend), Effects. Parameters declared by code appear in the kind section in declaration order, with the controls their schema asks for (number → slider when it has min and max, otherwise NumberField; colour → ColorField; boolean → Switch; enum of ≤4 → Segmented, otherwise Select; vec2 → VecField). Every animatable row has a DriverMark.

**Layers.** Groups expand in place. Hidden and locked layers show why. Selecting a layer on the canvas selects its row and scrolls it into view without animation.

**Errors in user code.** A sketch that throws keeps its last good frame on the canvas, shows a Message in the Code panel with the line, the error and the fix, marks its row and node with the error status, and keeps everything else running. Nothing else in the app turns into an error state because one sketch failed.

**Loading.** Under 300ms: show nothing. Over 300ms: a skeleton at the content's geometry, or the spinner inside the control that started the work. Long work (export, baking) shows determinate progress with a text twin and a Cancel action.

**Pasting a sketch.** Ctrl+V anywhere outside a text field (or Add layer, then Paste code) opens the dialog with the code filled in. Pasted code becomes the layer's code exactly as pasted, never merged into a template. p5 1.x is the default for pasted p5 (most published sketches target it) and can be switched to 2.x per layer. Code that does not parse is still added: the problem shows in the Code panel and nothing runs until it is fixed.

**Libraries.** A sketch layer's add-on libraries are switches in the Inspector's Libraries section, one row per library with the global it defines (`Matter`, `d3`). Turning one on or off restarts the layer; the library loads after p5 and before the code, unmodified, from `/vendor`. A library the layer can't load stays listed, disabled, with the reason ("Needs p5 2.x."). When the code calls a library that is off (found by name, outside comments and strings), the section opens with a Message that offers it ("Turn on"), or, when it needs the other p5, "Use p5 2.x". Pasted code gets the libraries it calls automatically, and p5.brush code defaults to p5 2.x.

**Playback speed.** Frames are never skipped: a layer slower than 16 ms a frame slows playback for every layer, and the status bar says so in one line led by the layer's name ("Noise grid needs 34 ms a frame, so playback runs at 0.5×"), with the fix the app offers (q5 for p5 code) and the reassurance that exports get every frame. It appears only below 55 fps, truncates with the full text in its tooltip, and on narrow windows the artboard size and layer count give it room. A paused change shows at once; while the exact frame is replayed behind it, a Refining badge sits beside the zoom badge.

**SVG export.** Export, SVG records the frame at the playhead as shapes. It has no size setting (vectors scale), only Background. PixiJS layers block it with an error Message naming them (at most three names, then "and N more") and the Export button disabled. While it runs, an indeterminate progress bar; when done, the Message gives the shape count and size, then a list of what could not be saved as vectors, one line per layer.

**Long pickers.** A List of more than about twelve rows scrolls inside its frame (`scroll`), with ListGroup labels in caption text; arrow keys, Home and End move across groups as one list.

**Web page export.** Export, Web page writes one HTML file that plays the timeline offline: each layer in its own frame with its libraries inlined unmodified, the same seeds and clock, and CSS blend modes. It is live, not frame-exact, and the dialog says so and points to video for an exact file. It has no size, range or frame-rate settings.

**Resizable layout.** Every panel seam is a Splitter (§6.26): drag 1:1, drag past half the minimum to collapse, double-click to reset, arrows to resize, Enter to collapse or restore. Toolbar toggles show and hide each panel. Sizes persist between sessions; on a small window the panels give way so the viewport keeps at least 320 × 200, and an unusably narrow inspector collapses instead of being crushed.

**Keyframes.** The diamond before a parameter adds or removes a key at the playhead (hollow muted: not animated; hollow bright: animated, between keys; filled: on a key). Changing an animated parameter sets a key at the playhead (auto-key). Numbers interpolate on the parameter's step grid and range, colours in RGB; switches, choices and text hold. Keys use Smooth, Linear or Hold easing to the next key.

**Time and determinism.** Every layer steps in fixed frames on one clock, with seeded randomness and virtual time, so frame N is always the same picture: a seek backwards replays layers from frame 0 rather than restoring a snapshot (a sketch's memory cannot be captured from outside). 2D sketch canvases render in software (`willReadFrequently`) because GPU flush timing otherwise changes antialiased pixels. A slider changed while paused replays the layer to the current frame with the new value; while playing it applies from the next frame.

**Saving.** Every change autosaves in the browser (OPFS) and is restored on load. Save writes a project folder (`project.json` and `sketches/*.js`, readable and diffable); browsers without folder access download one `.gac.json` file. Undo and redo cover every document change; continuous gestures (a slider drag, a key drag) are one step; selection and unrun code drafts are not steps.

**Export.** Export never records the screen. It starts fresh copies of every visible layer's sketch, steps them on the same fixed clock with the same seeds and keyframes, composites them with the preview's blend modes (2D canvas compositing, the same formulas Pixi uses) and encodes each frame: MP4 (H.264) and WebM (VP9) through WebCodecs and mediabunny, GIF through gifenc, PNG through the canvas. A frame in the file is byte-identical to that frame of the sketch. Larger sizes (2×, 4×) render the sketches themselves at that pixel density, so lines stay sharp instead of being upscaled. Frame rates divide 60 (video 60 or 30, GIF 20 or 10), so every exported frame is a real document frame. Video streams straight into the chosen file, so long exports do not have to fit in memory; a cancelled or failed export removes its unfinished file. The preview pauses while an export runs.

**Destructive actions.** Prefer undo: delete, archive and move act at once and offer "Undo" in a toast. Confirm only when it cannot be undone, affects other layers, or removes many things; the dialog names the object and the consequence.

**Empty project.** The canvas shows the artboard; the Layers panel shows the empty state with "New sketch" as the one primary action.

**Export.** A dialog listing what will be produced and what cannot be (the export report from the research), with the format as a Segmented control, settings as Fields, and one primary "Export" button that becomes a pending button with progress.

---

## 8. Content and voice

- Plain, calm and exact. Name things by the product's nouns: layer, sketch, parameter, keyframe, driver, node, artboard, project.
- Sentence case everywhere. No uppercase labels, no exclamation marks, no emoji.
- Buttons start with a verb and name the object when it is not obvious: "Export video", "Delete layer", "New seed".
- Errors say what happened and what to do, next to where it happened. No "Oops", no "Something went wrong", no blame.
- Settings and switches describe the ON state.
- Numbers use the user's locale through `Intl`; units are stated (px, °, %, s, fps).
- Strings are written whole with placeholders, never assembled from fragments, so a later translation is possible.

## 9. Accessibility

Target: WCAG 2.2 AA for all chrome. Checklist each component must pass before it is marked ready:

- [ ] Native element first (`button`, `a`, `input`, `select`, `details`, `dialog`); ARIA only where none exists.
- [ ] Accessible name on every control; icon-only buttons name the action.
- [ ] Visible `:focus-visible` ring with 3:1 against everything it crosses; never clipped.
- [ ] Full keyboard path, matching the APG pattern named in its spec.
- [ ] Text 4.5:1, boundaries and states 3:1 (measured by `npm run tokens`).
- [ ] State never carried by colour; here it is carried by shape, weight, inversion or text.
- [ ] Targets at least 24×24 with no overlapping hit areas.
- [ ] Drag has a single-pointer or keyboard alternative.
- [ ] Motion respects `prefers-reduced-motion`; nothing autoplays; loops can be stopped.
- [ ] Errors announced (field: `aria-describedby`; panel: `role="alert"` in response to the user's action; background: polite status).
- [ ] Text survives 200% zoom in document-like surfaces.
- [ ] Forced-colours mode keeps every edge and the focus ring.

## 10. Building components in code

The app is React + TypeScript + Vite with Tailwind v4 and **Base UI** headless primitives styled only with our design tokens (the user's decision, 2026-12-09). These rules follow outtrue's model, so its lint rules can enforce them from the first React commit.

**Folder and layers.** Primitives live in `src/design-system/components/`, with `src/design-system/INDEX.md` listing every one. Imports go one way only: `design-system` ← `lib` (shared types) ← `components` (app-level compositions such as Inspector, LayerTree) ← `features` (timeline, graph, code, canvas) ← `app`. A feature never imports from another feature, with two exceptions that form layers inside `features` (DECISIONS 2a, X-1): the **core** (`document` ← `geometry` ← `style` ← `input`, in that order) which any feature may use, and above it the **engine** (`evaluator` ← `canvas`) which every feature above may use too. Core never imports engine, and the evaluator never imports `canvas` (`canvas` may use the evaluator's client and protocol only, a rule kept by review). A worker entry that must register parts of several features is a composition root: it lives in `src/app` (for example `src/app/workers/`), not inside one feature. Other shared parts move down a layer. Primitives are imported from their own file (`@/design-system/components/button`), never through a barrel: outtrue can only recognise a primitive, and so check its `className`, through its real path.

**Styling.** Tailwind v4 with `design-system/css/theme.css` imported after Tailwind. That theme resets Tailwind's colour, radius, shadow, font, text, leading, tracking, easing and animation namespaces and defines only ours, so `bg-gray-900`, `rounded-md` or `shadow-lg` generate nothing. Utilities read: `bg-surface-raised`, `text-fg-secondary`, `border-line-control`, `text-ui`, `font-medium`, `shadow-floating`, `ease-out`, spacing `p-2` (8px) and so on.

**Primitive API rules**

| Rule | Example |
|---|---|
| Variants and sizes are closed unions | `variant?: 'primary' \| 'secondary' \| 'ghost'`, `size?: 'sm' \| 'md' \| 'lg'` |
| No boolean variants | not `isPrimary`, `small`, `ghost`; use `variant` and `size` |
| `className` only places a primitive | margin, size, position, flex and grid placement; never colour, padding, radius or type. A new look is a new variant in the primitive. |
| Primitives apply the `className` they accept | `cn(base, variants[v], className)` |
| No reaching into a primitive | no `[&_svg]:size-4` at a call site |
| Icon-only buttons require a label | `<IconButton icon="seed" label="New seed" />`; `label` is a required prop |
| Composition is complete | `Dialog` requires `Dialog.Title`; `Field` requires `Field.Label`; `Menu` requires `Menu.Trigger` and `Menu.Content` |
| Third-party UI is wrapped | Base UI, CodeMirror, @xyflow/react and dockview are imported only inside `src/design-system` |
| No raw values or inline styles | no `mt-[13px]`, `#fff`, `style={{ padding: 12 }}`; dynamic geometry (a slider's fill, a node's position) goes through a CSS variable such as `style={{ '--value': v }}` |
| No `!important` | fix the cascade instead |
| Primitives are named by function | `ParamSlider`, not `InspectorSliderLarge` |

**outtrue configuration** (installed in Phase 0; the live file is `.oxlintrc.json`, and this is its core):

```jsonc
// .oxlintrc.json
{
  "extends": ["./node_modules/outtrue/configs/all.json"],
  "settings": { "design-system": { "primitives": "src/design-system/components" } },
  "rules": {
    "design-system/complete-composition": ["error", { "parts": {
      "Dialog": ["Dialog.Title"], "Field": ["Field.Label"], "Menu": ["Menu.Trigger", "Menu.Content"]
    } }],
    "design-system/one-way-imports": ["error", { "layers": [
      "src/design-system", "src/components", "src/features", "src/app"
    ] }]
  }
}
```

Verified against outtrue 0.7.0: planted violations fire `no-raw-values`, `no-rebuilt-primitives`, `no-template-classname`, `no-inline-style`, `no-important`, `semantic-tokens-only` and `layout-only-classname`.

## 11. Enforcement and governance

**Checks now** (`npm run check`):

| Check | Fails when |
|---|---|
| tokens up to date | tokens.css or theme.css differs from what tokens.json generates |
| contrast | any listed pair is under its minimum |
| icons up to date | sprite.svg differs from the Lucide map, or a mapped icon is missing |
| `no-radius` | any border-radius other than 0 (the spinner carries a `ds-allow`) |
| `no-raw-color` | hex, rgb, hsl or oklch in a component stylesheet |
| `semantic-tokens-only` | a `--gray-*` or `--alpha-*` primitive read outside tokens.css |
| `known-tokens` | a `var(--…)` that is not a token (with a did-you-mean) |
| `no-transition-all` | `transition: all` |
| `inter-only` | any other font-family |
| `no-gradient` | a gradient without a `ds-allow: no-gradient (reason)` comment |
| `hover-gated` | a `:hover` rule outside `@media (hover: hover)` |
| `no-important` | `!important` outside the reduced-motion block |
| `icon-button-label` | an icon-only button without `aria-label` |
| `no-inline-icon` | hand-drawn `<path>` icon markup instead of the sprite |
| `no-reach-in` | a screen (`src/**/*.tsx` outside the design system) uses a primitive's inner class such as `field__label`; the list is read from the primitives, so it never drifts |

Every rule has been seen failing on a planted case (`--self-test`). Every message names the fix. Exceptions are per line and say why: `/* ds-allow: no-gradient (ruler ticks) */`. Current allowances: the timeline ruler ticks and the graph dot grid (pattern gradients), the native select's chevron, whose stroke is written into a data URI and documented next to it, the `Inter Fallback` face (inter-only), and command search's rows, which take the menu row's look on purpose (no-reach-in).

**JSX checks:** outtrue runs in `npm run lint` (§10). The post-edit hook (`scripts/check-edited.mjs`, wired in `.claude/settings.json`) runs lint and these checks on every file an agent edits. There is no CI job, by the user's choice: `npm run check` runs locally at each phase gate.

**Changing the system**
1. A new value starts as a role in `tokens.json` with a `$description`. If an existing role fits within tolerance (colour ΔE OK 2, spacing 2px, duration 30ms), use it instead.
2. A new component starts as a gap row in the registry (§6.0), then gets CSS, every state in the showcase, and a spec section here, in that order.
3. A rule that keeps getting broken becomes a check, not another sentence.
4. Allowances and baselines only shrink.

**Versioning.** The system is versioned with the app (semver from 0.1). Removing or renaming a token or component is a breaking change: keep an alias for one release, mark it deprecated in tokens.json and here, then remove it.

## 12. Not yet verified

- Rendering in Firefox and Safari (the showcase was checked in Chrome on Windows only).
- Windows High Contrast and forced-colours rendering of every component.
- Screen-reader announcements (NVDA, VoiceOver) for the tree, slider, menu and toast.
- 200% zoom on the dialog and form surfaces.
- dockview is listed for wrapping but not used; the panels are our own (Panel, Splitter).

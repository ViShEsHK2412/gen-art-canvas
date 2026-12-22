# Repeat baseline

Written by `src/features/sketch-host/repeat.slow.browser.test.ts` (seed 4127, frames 0, 1, 30, 90, density 1).

- **seek**: jumping ahead in batches (preview after a seek, and export) gives the same picture as stepping one frame at a time.
- **fresh**: a new worker drawing only that frame gives the same picture.
- **changeBack**: at the frame, redrawing with other values and then the original ones gives the original picture.

| Preset | id | seek | fresh | changeBack |
|---|---|---|---|---|
| Attractor dust | `geo-attractor` | pass | pass | pass |
| Boids | `geo-boids` | error: Boids: stopped responding | | |
| Contour map | `geo-contours` | pass | pass | pass |
| Falling bodies | `falling-bodies` | pass | pass | pass |
| Flow lines | `geo-flow-lines` | pass | pass | pass |
| Joy-division lines | `geo-joy` | pass | pass | pass |
| L-system plants | `geo-lsystem` | pass | pass | pass |
| Life & friends | `geo-life` | pass | pass | pass |
| Noise grid | `noise-grid` | pass | pass | pass |
| Offset rings | `geo-offset-rings` | pass | pass | pass |
| Pencil study | `pencil-study` | pass | pass | pass |
| Recursive grid | `geo-subdivision` | pass | pass | pass |
| Stipple | `geo-stipple` | pass | pass | pass |
| Swarm (Pixi) | `pixi-swarm` | pass | pass | pass |
| Swinging chains | `swinging-chains` | pass | pass | pass |
| Voronoi stained glass | `geo-voronoi-cells` | pass | pass | pass |

# Repeat baseline

Written by `src/features/sketch-host/repeat.slow.browser.test.ts` (seed 4127, frames 0, 1, 30, 90, density 1).

- **seek**: jumping ahead in batches (preview after a seek, and export) gives the same picture as stepping one frame at a time.
- **fresh**: a new worker drawing only that frame gives the same picture.
- **changeBack**: at the frame, redrawing with other values and then the original ones gives the original picture.

| Preset | id | seek | fresh | changeBack |
|---|---|---|---|---|
| Boids | `geo-boids` | pass | pass | fail (frames 0, 1, 30, 90) |
| Colour bands | `colour-bands` | pass | pass | pass |
| Contour map | `geo-contours` | pass | pass | pass |
| Dashed rings | `geo-dashed-rings` | pass | pass | pass |
| Falling bodies | `falling-bodies` | pass | pass | fail (frames 0, 1, 30, 90) |
| Flow field | `flow-field` | pass | pass | fail (frames 0, 1, 30, 90) |
| Flow lines | `geo-flow-lines` | pass | pass | pass |
| Game of Life | `geo-life` | pass | pass | pass |
| L-system plant | `geo-lsystem` | pass | pass | pass |
| Noise grid | `noise-grid` | pass | pass | pass |
| OKLCH rings | `oklch-rings` | pass | pass | pass |
| Offset rings | `geo-offset-rings` | pass | pass | pass |
| Orbits | `orbits` | pass | pass | pass |
| Pencil study | `pencil-study` | pass | pass | pass |
| Sketchy shapes | `geo-sketchy` | pass | pass | pass |
| Stipple | `geo-stipple` | pass | pass | pass |
| Subdivided grid | `geo-subdivision` | pass | pass | pass |
| Swarm (Pixi) | `pixi-swarm` | error: Swarm (Pixi): Cannot read properties of null (reading 'alphaMode') | | |
| Swinging chains | `swinging-chains` | pass | pass | fail (frames 0, 1, 30, 90) |
| Voronoi cells | `geo-voronoi-cells` | pass | pass | pass |
| Voronoi drift | `voronoi-drift` | pass | pass | pass |
| Waves (canvas) | `canvas-waves` | pass | pass | pass |

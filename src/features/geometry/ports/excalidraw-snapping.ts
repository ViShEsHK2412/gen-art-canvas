// Ported from excalidraw/excalidraw@c2afe49b0c37eef1983e65fc6a4a15d873a1fd0c packages/excalidraw/snapping.ts
// (2.11). MIT License, Copyright (c) 2020 Excalidraw: the full text is in ./LICENSES/excalidraw.txt.
//
// What changed in the port: Excalidraw's elements, app state and static cache are replaced by plain
// boxes (`SnapBox`: bounds plus the points that snap) and a cache object made per gesture. The point
// and gap searches, the two-pass offset (find, then re-run at the snapped place to collect every exact
// line) and the line builders are Excalidraw's, step for step. Resizing and new-element snapping are
// not ported: our resize snaps its handle as one moving point through the same point search.
// Speed (2,000 objects in view, ≤ 1 ms a query): the reference points are kept sorted by x and by y,
// so the point search reads only the points within reach instead of every one; and the gap loops
// compare numbers in place instead of allocating a range per pair. The snaps found are the same.

export type Point = readonly [number, number];
/** [minX, minY, maxX, maxY] */
export type Bounds = readonly [number, number, number, number];
type Range = readonly [number, number];

/** Something that can be snapped to, or snapped: its box and the points on it that snap. */
export interface SnapBox {
  bounds: Bounds;
  points: readonly Point[];
}

type PointPair = [Point, Point];

export type PointSnap = { type: 'point'; points: PointPair; offset: number };

export type Gap = {
  startBounds: Bounds;
  endBounds: Bounds;
  startSide: [Point, Point];
  endSide: [Point, Point];
  overlap: Range;
  length: number;
};

export type GapSnap = {
  type: 'gap';
  direction: 'center_horizontal' | 'center_vertical' | 'side_left' | 'side_right' | 'side_top' | 'side_bottom';
  gap: Gap;
  offset: number;
};

export type Snap = GapSnap | PointSnap;
export type Snaps = Snap[];

export type PointSnapLine = { type: 'points'; points: Point[] };
export type GapSnapLine = { type: 'gap'; direction: 'horizontal' | 'vertical'; points: PointPair };
export type SnapLine = PointSnapLine | GapSnapLine;

type Vector2D = { x: number; y: number };

// ---- ranges (from @excalidraw/math) --------------------------------------------------------------------

const rangeInclusive = (a: number, b: number): Range => [Math.min(a, b), Math.max(a, b)];
const rangeIntersection = (a: Range, b: Range): Range | null => {
  const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
  return lo <= hi ? [lo, hi] : null;
};

export const round = (x: number) => {
  const decimalPlaces = 6;
  return Math.round(x * 10 ** decimalPlaces) / 10 ** decimalPlaces;
};

// ---- the cache: reference points and visible gaps, made once per gesture -------------------------------

export interface SnapCache {
  points: readonly Point[];
  /** The points sorted by x, and by y, for the point search. */
  byX: readonly Point[];
  byY: readonly Point[];
  horizontalGaps: Gap[];
  verticalGaps: Gap[];
}

export function createSnapCache(reference: readonly SnapBox[], gapBoxes: readonly SnapBox[] = reference): SnapCache {
  const points = reference.flatMap(b => b.points.map(p => [round(p[0]), round(p[1])] as Point));
  return {
    points,
    byX: [...points].sort((a, b) => a[0] - b[0]),
    byY: [...points].sort((a, b) => a[1] - b[1]),
    ...getVisibleGaps(gapBoxes.map(b => b.bounds.map(round) as unknown as Bounds)),
  };
}

/** The first index in `sorted` whose `axis` coordinate is ≥ v. */
function lowerBound(sorted: readonly Point[], axis: 0 | 1, v: number): number {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]![axis] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Excalidraw caps the pairs per axis; its limit (99999) is kept. */
const VISIBLE_GAPS_LIMIT_PER_AXIS = 99999;

export function getVisibleGaps(referenceBounds: Bounds[]): { horizontalGaps: Gap[]; verticalGaps: Gap[] } {
  const horizontallySorted = [...referenceBounds].sort((a, b) => a[0] - b[0]);
  const horizontalGaps: Gap[] = [];
  let c = 0;
  horizontal: for (let i = 0; i < horizontallySorted.length; i++) {
    const startBounds = horizontallySorted[i]!;
    for (let j = i + 1; j < horizontallySorted.length; j++) {
      if (++c > VISIBLE_GAPS_LIMIT_PER_AXIS) break horizontal;
      const endBounds = horizontallySorted[j]!;
      // Index reads, not destructuring: this loop runs for every pair.
      const startMinY = startBounds[1], startMaxX = startBounds[2], startMaxY = startBounds[3];
      const endMinX = endBounds[0], endMinY = endBounds[1], endMaxY = endBounds[3];
      if (startMaxX < endMinX && startMinY <= endMaxY && endMinY <= startMaxY) {
        horizontalGaps.push({
          startBounds,
          endBounds,
          startSide: [[startMaxX, startMinY], [startMaxX, startMaxY]],
          endSide: [[endMinX, endMinY], [endMinX, endMaxY]],
          length: endMinX - startMaxX,
          overlap: rangeIntersection(rangeInclusive(startMinY, startMaxY), rangeInclusive(endMinY, endMaxY))!,
        });
      }
    }
  }
  const verticallySorted = [...referenceBounds].sort((a, b) => a[1] - b[1]);
  const verticalGaps: Gap[] = [];
  c = 0;
  vertical: for (let i = 0; i < verticallySorted.length; i++) {
    const startBounds = verticallySorted[i]!;
    for (let j = i + 1; j < verticallySorted.length; j++) {
      if (++c > VISIBLE_GAPS_LIMIT_PER_AXIS) break vertical;
      const endBounds = verticallySorted[j]!;
      const startMinX = startBounds[0], startMaxX = startBounds[2], startMaxY = startBounds[3];
      const endMinX = endBounds[0], endMinY = endBounds[1], endMaxX = endBounds[2];
      if (startMaxY < endMinY && startMinX <= endMaxX && endMinX <= startMaxX) {
        verticalGaps.push({
          startBounds,
          endBounds,
          startSide: [[startMinX, startMaxY], [startMaxX, startMaxY]],
          endSide: [[endMinX, endMinY], [endMaxX, endMinY]],
          length: endMinY - startMaxY,
          overlap: rangeIntersection(rangeInclusive(startMinX, startMaxX), rangeInclusive(endMinX, endMaxX))!,
        });
      }
    }
  }
  return { horizontalGaps, verticalGaps };
}

// ---- the searches --------------------------------------------------------------------------------------

const moved = (b: Bounds, d: Vector2D): Bounds => [b[0] + d.x, b[1] + d.y, b[2] + d.x, b[3] + d.y];

export function getGapSnaps(selection: Bounds, dragOffset: Vector2D, cache: SnapCache, nearestSnapsX: Snaps, nearestSnapsY: Snaps, minOffset: Vector2D): void {
  const [minX, minY, maxX, maxY] = moved(selection, dragOffset).map(round) as unknown as Bounds;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  for (const gap of cache.horizontalGaps) {
    if (!(minY <= gap.overlap[1] && gap.overlap[0] <= maxY)) continue;
    // center gap
    const gapMidX = gap.startSide[0][0] + gap.length / 2;
    const centerOffset = round(gapMidX - centerX);
    const gapIsLargerThanSelection = gap.length > maxX - minX;
    if (gapIsLargerThanSelection && Math.abs(centerOffset) <= minOffset.x) {
      if (Math.abs(centerOffset) < minOffset.x) nearestSnapsX.length = 0;
      minOffset.x = Math.abs(centerOffset);
      nearestSnapsX.push({ type: 'gap', direction: 'center_horizontal', gap, offset: centerOffset });
      continue;
    }
    // side gap, from the right
    const endMaxX = gap.endBounds[2];
    const distanceToEndElementX = minX - endMaxX;
    const sideOffsetRight = round(gap.length - distanceToEndElementX);
    if (Math.abs(sideOffsetRight) <= minOffset.x) {
      if (Math.abs(sideOffsetRight) < minOffset.x) nearestSnapsX.length = 0;
      minOffset.x = Math.abs(sideOffsetRight);
      nearestSnapsX.push({ type: 'gap', direction: 'side_right', gap, offset: sideOffsetRight });
      continue;
    }
    // side gap, from the left
    const startMinX = gap.startBounds[0];
    const distanceToStartElementX = startMinX - maxX;
    const sideOffsetLeft = round(distanceToStartElementX - gap.length);
    if (Math.abs(sideOffsetLeft) <= minOffset.x) {
      if (Math.abs(sideOffsetLeft) < minOffset.x) nearestSnapsX.length = 0;
      minOffset.x = Math.abs(sideOffsetLeft);
      nearestSnapsX.push({ type: 'gap', direction: 'side_left', gap, offset: sideOffsetLeft });
      continue;
    }
  }
  for (const gap of cache.verticalGaps) {
    if (!(minX <= gap.overlap[1] && gap.overlap[0] <= maxX)) continue;
    // center gap
    const gapMidY = gap.startSide[0][1] + gap.length / 2;
    const centerOffset = round(gapMidY - centerY);
    const gapIsLargerThanSelection = gap.length > maxY - minY;
    if (gapIsLargerThanSelection && Math.abs(centerOffset) <= minOffset.y) {
      if (Math.abs(centerOffset) < minOffset.y) nearestSnapsY.length = 0;
      minOffset.y = Math.abs(centerOffset);
      nearestSnapsY.push({ type: 'gap', direction: 'center_vertical', gap, offset: centerOffset });
      continue;
    }
    // side gap, from the top
    const startMinY = gap.startBounds[1];
    const distanceToStartElementY = startMinY - maxY;
    const sideOffsetTop = round(distanceToStartElementY - gap.length);
    if (Math.abs(sideOffsetTop) <= minOffset.y) {
      if (Math.abs(sideOffsetTop) < minOffset.y) nearestSnapsY.length = 0;
      minOffset.y = Math.abs(sideOffsetTop);
      nearestSnapsY.push({ type: 'gap', direction: 'side_top', gap, offset: sideOffsetTop });
      continue;
    }
    // side gap, from the bottom
    const endMaxY = gap.endBounds[3];
    const distanceToEndElementY = round(minY - endMaxY);
    const sideOffsetBottom = gap.length - distanceToEndElementY;
    if (Math.abs(sideOffsetBottom) <= minOffset.y) {
      if (Math.abs(sideOffsetBottom) < minOffset.y) nearestSnapsY.length = 0;
      minOffset.y = Math.abs(sideOffsetBottom);
      nearestSnapsY.push({ type: 'gap', direction: 'side_bottom', gap, offset: sideOffsetBottom });
      continue;
    }
  }
}

export function getPointSnaps(selectionSnapPoints: readonly Point[], cache: SnapCache, nearestSnapsX: Snaps, nearestSnapsY: Snaps, minOffset: Vector2D): void {
  for (const thisSnapPoint of selectionSnapPoints) {
    // Only the points within the current reach on each axis can pass the test below.
    for (let i = lowerBound(cache.byX, 0, thisSnapPoint[0] - minOffset.x); i < cache.byX.length; i++) {
      const otherSnapPoint = cache.byX[i]!;
      const offsetX = otherSnapPoint[0] - thisSnapPoint[0];
      if (offsetX > minOffset.x) break;
      if (Math.abs(offsetX) <= minOffset.x) {
        if (Math.abs(offsetX) < minOffset.x) nearestSnapsX.length = 0;
        nearestSnapsX.push({ type: 'point', points: [thisSnapPoint, otherSnapPoint], offset: offsetX });
        minOffset.x = Math.abs(offsetX);
      }
    }
    for (let i = lowerBound(cache.byY, 1, thisSnapPoint[1] - minOffset.y); i < cache.byY.length; i++) {
      const otherSnapPoint = cache.byY[i]!;
      const offsetY = otherSnapPoint[1] - thisSnapPoint[1];
      if (offsetY > minOffset.y) break;
      if (Math.abs(offsetY) <= minOffset.y) {
        if (Math.abs(offsetY) < minOffset.y) nearestSnapsY.length = 0;
        nearestSnapsY.push({ type: 'point', points: [thisSnapPoint, otherSnapPoint], offset: offsetY });
        minOffset.y = Math.abs(offsetY);
      }
    }
  }
}

const movedPoints = (points: readonly Point[], d: Vector2D): Point[] => points.map(p => [round(p[0] + d.x), round(p[1] + d.y)]);

/**
 * The nearest snaps on each axis for a selection dragged by `dragOffset`, within `snapDistance` (world
 * units) per axis. `gaps` false searches points only (a resize handle).
 */
export function nearestSnaps(selection: SnapBox, dragOffset: Vector2D, cache: SnapCache, snapDistance: Vector2D, gaps = true): { x: Snaps; y: Snaps } {
  const x: Snaps = [], y: Snaps = [];
  const minOffset = { ...snapDistance };
  getPointSnaps(movedPoints(selection.points, dragOffset), cache, x, y, minOffset);
  if (gaps) getGapSnaps(selection.bounds, dragOffset, cache, x, y, minOffset);
  return { x, y };
}

/** The second pass: at the snapped place, every exact snap, as lines to draw. */
export function snapLinesAt(selection: SnapBox, dragOffset: Vector2D, cache: SnapCache, gaps = true): SnapLine[] {
  const { x, y } = nearestSnaps(selection, dragOffset, cache, { x: 0, y: 0 }, gaps);
  return [...createPointSnapLines(x, y), ...createGapSnapLines(selection.bounds, dragOffset, [...x, ...y].filter((s): s is GapSnap => s.type === 'gap'))];
}

// ---- the lines ----------------------------------------------------------------------------------------

/**
 * Drops repeated points. Departs from Excalidraw's string-keyed map: callers pass points sorted along
 * the line, so equal points are neighbours. Keying every point cost 0.65 ms a frame on a 2,000-box grid.
 */
const dedupePoints = (points: Point[]): Point[] => {
  const out: Point[] = [];
  for (const p of points) {
    const q = out[out.length - 1];
    if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p);
  }
  return out;
};

export function createPointSnapLines(nearestSnapsX: Snaps, nearestSnapsY: Snaps): PointSnapLine[] {
  const snapsX: Record<string, Point[]> = {};
  const snapsY: Record<string, Point[]> = {};
  for (const snap of nearestSnapsX) {
    if (snap.type !== 'point') continue;
    // key = thisPoint.x
    const key = round(snap.points[0][0]);
    (snapsX[key] ??= []).push(...snap.points.map(p => [round(p[0]), round(p[1])] as Point));
  }
  for (const snap of nearestSnapsY) {
    if (snap.type !== 'point') continue;
    // key = thisPoint.y
    const key = round(snap.points[0][1]);
    (snapsY[key] ??= []).push(...snap.points.map(p => [round(p[0]), round(p[1])] as Point));
  }
  return Object.entries(snapsX)
    .map(([key, points]): PointSnapLine => ({ type: 'points', points: dedupePoints(points.map(p => [Number(key), p[1]] as Point).sort((a, b) => a[1] - b[1])) }))
    .concat(Object.entries(snapsY).map(([key, points]): PointSnapLine => ({ type: 'points', points: dedupePoints(points.map(p => [p[0], Number(key)] as Point).sort((a, b) => a[0] - b[0])) })));
}

const dedupeGapSnapLines = (gapSnapLines: GapSnapLine[]) => {
  const map = new Map<string, GapSnapLine>();
  for (const gapSnapLine of gapSnapLines) {
    const key = gapSnapLine.points.flat().map(point => [round(point)]).join(',');
    if (!map.has(key)) map.set(key, gapSnapLine);
  }
  return Array.from(map.values());
};

export function createGapSnapLines(selection: Bounds, dragOffset: Vector2D, gapSnaps: GapSnap[]): GapSnapLine[] {
  const [minX, minY, maxX, maxY] = moved(selection, dragOffset);
  const gapSnapLines: GapSnapLine[] = [];
  for (const gapSnap of gapSnaps) {
    const [startMinX, startMinY, startMaxX, startMaxY] = gapSnap.gap.startBounds;
    const [endMinX, endMinY, endMaxX, endMaxY] = gapSnap.gap.endBounds;
    const verticalIntersection = rangeIntersection(rangeInclusive(minY, maxY), gapSnap.gap.overlap);
    const horizontalGapIntersection = rangeIntersection(rangeInclusive(minX, maxX), gapSnap.gap.overlap);
    const h = (a: Point, b: Point): GapSnapLine => ({ type: 'gap', direction: 'horizontal', points: [a, b] });
    const v = (a: Point, b: Point): GapSnapLine => ({ type: 'gap', direction: 'vertical', points: [a, b] });
    switch (gapSnap.direction) {
      case 'center_horizontal': {
        if (verticalIntersection) {
          const y = (verticalIntersection[0] + verticalIntersection[1]) / 2;
          gapSnapLines.push(h([gapSnap.gap.startSide[0][0], y], [minX, y]), h([maxX, y], [gapSnap.gap.endSide[0][0], y]));
        }
        break;
      }
      case 'center_vertical': {
        if (horizontalGapIntersection) {
          const x = (horizontalGapIntersection[0] + horizontalGapIntersection[1]) / 2;
          gapSnapLines.push(v([x, gapSnap.gap.startSide[0][1]], [x, minY]), v([x, maxY], [x, gapSnap.gap.endSide[0][1]]));
        }
        break;
      }
      case 'side_right': {
        if (verticalIntersection) {
          const y = (verticalIntersection[0] + verticalIntersection[1]) / 2;
          gapSnapLines.push(h([startMaxX, y], [endMinX, y]), h([endMaxX, y], [minX, y]));
        }
        break;
      }
      case 'side_left': {
        if (verticalIntersection) {
          const y = (verticalIntersection[0] + verticalIntersection[1]) / 2;
          gapSnapLines.push(h([maxX, y], [startMinX, y]), h([startMaxX, y], [endMinX, y]));
        }
        break;
      }
      case 'side_top': {
        if (horizontalGapIntersection) {
          const x = (horizontalGapIntersection[0] + horizontalGapIntersection[1]) / 2;
          gapSnapLines.push(v([x, maxY], [x, startMinY]), v([x, startMaxY], [x, endMinY]));
        }
        break;
      }
      case 'side_bottom': {
        if (horizontalGapIntersection) {
          const x = (horizontalGapIntersection[0] + horizontalGapIntersection[1]) / 2;
          gapSnapLines.push(v([x, startMaxY], [x, endMinY]), v([x, endMaxY], [x, minY]));
        }
        break;
      }
    }
  }
  return dedupeGapSnapLines(gapSnapLines.map(l => ({ ...l, points: l.points.map(p => [round(p[0]), round(p[1])] as Point) as PointPair })));
}

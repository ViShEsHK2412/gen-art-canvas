import { describe, expect, it } from 'vitest';
import { createSnapCache, getVisibleGaps, type SnapBox } from '@/features/geometry/ports/excalidraw-snapping';
import { holds, TUNABLES, unseats } from '@/features/geometry/ports/graphite-snap-tunables';
import { createSnapSession, distancesAt, measureBetween, snapBox, type SnapFrame } from './session';

/** Frames 16 ms apart with the pointer moving 1 px each: well under the speed limit. */
function slow() {
  let t = 0, x = 0;
  return (over: Partial<SnapFrame> = {}): SnapFrame => ({ zoom: 1, enabled: true, pointer: { x: (x += 1), y: 0 }, now: (t += 16), ...over });
}

const moving = snapBox([0, 50, 10, 60]);
const target = snapBox([100, 0, 110, 10]);

describe('snap session feel (Graphite tunables)', () => {
  it('reads 8 / 12 / 2 from tunables.rs', () => {
    expect(TUNABLES).toMatchObject({ reach: 8, release: 12, switchMargin: 2 });
    expect(holds({ distance: 12, tier: 0 })).toBe(true);
    expect(holds({ distance: 12.01, tier: 0 })).toBe(false);
    expect(unseats({ distance: 4.5, tier: 0 }, { distance: 6, tier: 0 })).toBe(false);
    expect(unseats({ distance: 3.5, tier: 0 }, { distance: 6, tier: 0 })).toBe(true);
    expect(unseats({ distance: 7, tier: 0 }, { distance: 6, tier: 1 })).toBe(true);
  });

  it('catches at 8 px, holds to 12 and lets go past it', () => {
    const f = slow();
    const s = createSnapSession(moving, [target]);
    expect(s.update({ x: 81, y: 0 }, f()).offset.x).toBe(0); // 9 px away: not yet
    expect(s.update({ x: 82, y: 0 }, f()).offset.x).toBe(8); // 8 px: caught, right edge on 100
    expect(s.update({ x: 78, y: 0 }, f()).offset.x).toBe(12); // drifted to 12: still held
    expect(s.update({ x: 77, y: 0 }, f()).offset.x).toBe(0); // 13: let go
  });

  it('held on a snap, the next frame gives the same lines (the canvas keeps them); a new place, new ones', () => {
    const f = slow();
    const s = createSnapSession(moving, [target]);
    const a = s.update({ x: 82, y: 0 }, f());
    const b = s.update({ x: 81, y: 0 }, f());
    expect(a.lines.length).toBeGreaterThan(0);
    expect(b.offset.x).toBe(9);
    expect(b.lines).toBe(a.lines);
    expect(b.distances).toBe(a.distances);
    const c = s.update({ x: 77, y: 0 }, f());
    expect(c.lines).toEqual([]);
    expect(c.distances).not.toBe(a.distances);
  });

  it('scales with zoom: 8 screen px is 4 art px at 200%', () => {
    const f = slow();
    const s = createSnapSession(moving, [target]);
    expect(s.update({ x: 85, y: 0 }, f({ zoom: 2 })).offset.x).toBe(0); // 5 art px = 10 screen px
    expect(s.update({ x: 86, y: 0 }, f({ zoom: 2 })).offset.x).toBe(4);
  });

  it('a rival 1.5 px nearer does not take over; 2.5 px nearer does', () => {
    for (const [rivalX, expected] of [[98.5, 6], [97.5, 3.5]] as const) {
      const f = slow();
      const rival: SnapBox = { bounds: [rivalX, 300, rivalX, 300], points: [[rivalX, 300]] };
      const s = createSnapSession(moving, [target], { pointsOnly: [rival] });
      expect(s.update({ x: 90, y: 0 }, f()).offset.x).toBe(0); // exactly on: held at the edge
      // 6 px from the held edge; the rival is 4.5 (1.5 nearer) or 3.5 (2.5 nearer).
      expect(s.update({ x: 84, y: 0 }, f()).offset.x).toBeCloseTo(expected, 6);
    }
  });

  it('never flickers under ±1 px jitter at 9–11 px from the edge', () => {
    const f = slow();
    const s = createSnapSession(moving, [target]);
    s.update({ x: 84, y: 0 }, f()); // 6 px: caught
    const offsets = new Set<number>();
    for (let i = 0; i < 100; i++) {
      const dist = 9 + (i % 3); // 9, 10, 11 px
      const r = s.update({ x: 90 - dist, y: 0 }, f());
      offsets.add(90 - (90 - dist) - r.offset.x);
    }
    expect([...offsets]).toEqual([0]); // the edge stayed on 100 every frame
  });

  it('nothing new catches while the pointer is fast, and it catches again once slow', () => {
    let t = 0;
    const s = createSnapSession(moving, [target]);
    // 4 px per ms, a quick fling.
    for (let i = 0; i < 5; i++) s.update({ x: 60 + i, y: 0 }, { zoom: 1, enabled: true, pointer: { x: i * 64, y: 0 }, now: (t += 16) });
    expect(s.speed).toBeGreaterThan(0.5);
    expect(s.update({ x: 88, y: 0 }, { zoom: 1, enabled: true, pointer: { x: 400, y: 0 }, now: (t += 16) }).offset.x).toBe(0);
    for (let i = 0; i < 30; i++) s.update({ x: 88, y: 0 }, { zoom: 1, enabled: true, pointer: { x: 400, y: 0 }, now: (t += 16) });
    expect(s.speed).toBeLessThan(0.5);
    expect(s.update({ x: 88, y: 0 }, { zoom: 1, enabled: true, pointer: { x: 400, y: 0 }, now: (t += 16) }).offset.x).toBe(2);
  });

  it('turned off (or Ctrl inverting it) snaps nothing and lets go', () => {
    const f = slow();
    const s = createSnapSession(moving, [target]);
    expect(s.update({ x: 86, y: 0 }, f()).offset.x).toBe(4);
    expect(s.update({ x: 86, y: 0 }, f({ enabled: false })).offset.x).toBe(0);
  });

  it('a locked axis does not snap', () => {
    const f = slow();
    const s = createSnapSession(moving, [target]);
    expect(s.update({ x: 86, y: 0 }, f({ axes: { x: false, y: true } })).offset.x).toBe(0);
  });
});

describe('equal gaps (Excalidraw)', () => {
  const a = snapBox([0, 0, 10, 10]), b = snapBox([30, 0, 40, 10]);

  it('finds the gap between neighbours that overlap across', () => {
    const g = getVisibleGaps([a.bounds, b.bounds, [0, 100, 10, 110]]);
    expect(g.horizontalGaps.map(x => x.length)).toEqual([20]);
    expect(g.verticalGaps.length).toBe(1); // the third box sits below the first only
  });

  it('snaps a third box to the same gap and draws both gaps', () => {
    const f = slow();
    const s = createSnapSession(snapBox([100, 0, 110, 10]), [a, b]);
    const r = s.update({ x: -43, y: 0 }, f()); // left edge at 57: 3 px short of an equal 20
    expect(r.offset.x).toBe(3);
    expect(r.lines.filter(l => l.type === 'gap').length).toBe(2);
  });

  it('builds the cache once from the boxes', () => {
    const c = createSnapCache([a, b]);
    expect(c.points.length).toBe(18);
    expect(c.horizontalGaps.length).toBe(1);
  });
});

describe('distances', () => {
  it('to the nearest neighbour on each side', () => {
    const d = distancesAt([50, 0, 60, 10], { x: 0, y: 0 }, [snapBox([0, 0, 10, 10]), snapBox([30, 0, 40, 10]), snapBox([80, 2, 90, 8])]);
    expect(d.map(m => m.value).sort((x, y) => x - y)).toEqual([10, 20]);
  });

  it('Alt-measure: apart, and one inside the other', () => {
    expect(measureBetween([0, 0, 10, 10], [30, 0, 40, 10]).map(m => m.value)).toEqual([20]);
    expect(measureBetween([10, 10, 20, 20], [0, 0, 100, 100]).map(m => m.value)).toEqual([10, 80, 10, 80]);
  });
});

describe('cost', () => {
  it('a snap query with 2,000 objects in view takes at most 1 ms', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const boxes = Array.from({ length: 2000 }, () => {
      const x = rnd() * 4000, y = rnd() * 4000, w = 10 + rnd() * 60, h = 10 + rnd() * 60;
      return snapBox([x, y, x + w, y + h]);
    });
    const s = createSnapSession(snapBox([0, 0, 50, 50]), boxes);
    const f = slow();
    for (let i = 0; i < 20; i++) s.update({ x: i * 13, y: i * 7 }, f()); // warm up
    const times: number[] = [];
    for (let i = 0; i < 100; i++) {
      const t0 = performance.now();
      s.update({ x: 1000 + i * 17, y: 900 + i * 11 }, f());
      times.push(performance.now() - t0);
    }
    times.sort((x, y) => x - y);
    expect(times[50]!).toBeLessThanOrEqual(1);
  });
});

describe('ruler guides (2.12)', () => {
  it('a guide catches like an object edge', () => {
    const f = slow();
    const s = createSnapSession(moving, [], { guides: { x: [100], y: [] } });
    expect(s.update({ x: 85, y: 0 }, f()).offset.x).toBe(5); // right edge 95 → 100
  });

  it('an object edge within the tie beats a guide', () => {
    const f = slow();
    const s = createSnapSession(moving, [target], { guides: { x: [100.3], y: [] } });
    expect(s.update({ x: 86, y: 0 }, f()).offset.x).toBe(4); // the box at 100, not the guide at 100.3
  });
});

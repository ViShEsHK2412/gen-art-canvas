// geo: geometry for generative sketches. Points are [x, y]; a path is an array of points; shapes are
// arrays of paths. Everything is plain data, so it can be drawn, exported as SVG, or (later) fed to nodes.
// Randomness comes from Math.random, which the sketch host seeds, so results repeat run to run;
// noise() has its own generator from the layer's seed, so calling it never shifts Math.random.
// Import-free on purpose: the same source runs in the sketch worker and is inlined into exported pages.
// Types: geo.d.ts.

/** `loadNoise`: returns the FastNoiseLite class, for geo.fnl where it is not defined beside geo. */
export function createGeo(seed = 1, { loadNoise } = {}) {
  const TAU = Math.PI * 2;
  const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));

  /**
   * Runs fn with Math.random replaced by a generator seeded from n, then puts it back. Work done this
   * way depends only on n, so it can be cached between frames without changing the sketch's own
   * random sequence (which keeps paused edits and exports identical).
   */
  function withSeed(n, fn) {
    const saved = Math.random;
    let a = (n | 0) ^ 0x2545f491;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    try {
      return fn();
    } finally {
      Math.random = saved;
    }
  }

  /** One of items, chosen with rand; weights (default all 1) make some rarer, such as a palette's accent. */
  function pick(items, weights) {
    if (!items.length) return undefined;
    const w = weights && weights.length === items.length ? weights : items.map(() => 1);
    let r = rand(w.reduce((a, b) => a + b, 0));
    for (let i = 0; i < items.length; i++) if ((r -= w[i]) < 0) return items[i];
    return items[items.length - 1];
  }

  /**
   * One generation of a cellular automaton on a grid that wraps at the edges. cells holds one state
   * per cell (row by row). rule is Life-like notation such as 'B3/S23' (states 0 and 1), or 'brain'
   * for Brian's Brain (0 off, 1 on, 2 dying: off turns on with exactly 2 on neighbours).
   */
  function cellular(cells, cols, rows, rule) {
    const out = new Uint8Array(cells.length);
    const brain = rule === 'brain';
    const born = new Uint8Array(9), survive = new Uint8Array(9);
    if (!brain) {
      const m = /^B(\d*)\/S(\d*)$/i.exec(rule);
      if (!m) throw new Error(`geo.cellular: unknown rule ${rule}. Use notation such as 'B3/S23', or 'brain'.`);
      for (const c of m[1]) born[+c] = 1;
      for (const c of m[2]) survive[+c] = 1;
    }
    for (let y = 0; y < rows; y++) {
      const up = ((y + rows - 1) % rows) * cols, mid = y * cols, down = ((y + 1) % rows) * cols;
      for (let x = 0; x < cols; x++) {
        const l = x === 0 ? cols - 1 : x - 1, r = x === cols - 1 ? 0 : x + 1;
        const n = (cells[up + l] === 1) + (cells[up + x] === 1) + (cells[up + r] === 1) + (cells[mid + l] === 1) + (cells[mid + r] === 1) + (cells[down + l] === 1) + (cells[down + x] === 1) + (cells[down + r] === 1);
        const s = cells[mid + x];
        out[mid + x] = brain ? (s === 1 ? 2 : s === 2 ? 0 : n === 2 ? 1 : 0) : s === 1 ? survive[n] : born[n];
      }
    }
    return out;
  }

  // ---- measure ---------------------------------------------------------------------------------
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  function length(path, closed = false) {
    let n = 0;
    for (let i = 1; i < path.length; i++) n += dist(path[i - 1], path[i]);
    if (closed && path.length > 1) n += dist(path[path.length - 1], path[0]);
    return n;
  }
  function area(poly) {
    let s = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
    return s / 2;
  }
  function centroid(poly) {
    let x = 0, y = 0, a = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
      x += (poly[j][0] + poly[i][0]) * f;
      y += (poly[j][1] + poly[i][1]) * f;
      a += f;
    }
    if (Math.abs(a) < 1e-12) {
      const n = poly.length || 1;
      return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
    }
    return [x / (3 * a), y / (3 * a)];
  }
  function bounds(points) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of points.flat(points.length && Array.isArray(points[0][0]) ? 1 : 0)) {
      if (p[0] < x0) x0 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0];
      if (p[1] > y1) y1 = p[1];
    }
    return [x0, y0, x1, y1];
  }

  // ---- make ------------------------------------------------------------------------------------
  const circle = (cx, cy, r, n = 64) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * TAU) * r, cy + Math.sin((i / n) * TAU) * r]);
  const polygon = (cx, cy, r, sides = 6, rotation = -Math.PI / 2) => Array.from({ length: sides }, (_, i) => [cx + Math.cos(rotation + (i / sides) * TAU) * r, cy + Math.sin(rotation + (i / sides) * TAU) * r]);
  const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  function grid(cols, rows, width, height) {
    const out = [];
    const w = width / cols, h = height / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ x: c * w, y: r * h, w, h, col: c, row: r, center: [c * w + w / 2, r * h + h / 2] });
    return out;
  }

  // ---- transform -------------------------------------------------------------------------------
  const map = (path, f) => path.map(f);
  const translate = (path, dx, dy) => path.map(p => [p[0] + dx, p[1] + dy]);
  const scale = (path, sx, sy = sx, o = [0, 0]) => path.map(p => [o[0] + (p[0] - o[0]) * sx, o[1] + (p[1] - o[1]) * sy]);
  function rotate(path, angle, o = [0, 0]) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return path.map(p => [o[0] + (p[0] - o[0]) * c - (p[1] - o[1]) * s, o[1] + (p[0] - o[0]) * s + (p[1] - o[1]) * c]);
  }

  // ---- reshape paths ---------------------------------------------------------------------------
  /** Ramer-Douglas-Peucker: drops points closer than `tolerance` to the simplified line. */
  function simplify(path, tolerance = 1) {
    if (path.length < 3) return path.slice();
    const keep = new Uint8Array(path.length);
    keep[0] = keep[path.length - 1] = 1;
    const stack = [[0, path.length - 1]];
    const t2 = tolerance * tolerance;
    while (stack.length) {
      const [a, b] = stack.pop();
      let far = -1, best = t2;
      const [ax, ay] = path[a], [bx, by] = path[b];
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
      for (let i = a + 1; i < b; i++) {
        const t = Math.max(0, Math.min(1, ((path[i][0] - ax) * dx + (path[i][1] - ay) * dy) / len2));
        const ex = ax + t * dx - path[i][0], ey = ay + t * dy - path[i][1];
        const d2 = ex * ex + ey * ey;
        if (d2 > best) {
          best = d2;
          far = i;
        }
      }
      if (far >= 0) {
        keep[far] = 1;
        stack.push([a, far], [far, b]);
      }
    }
    return path.filter((_, i) => keep[i]);
  }
  /** Chaikin corner cutting: each pass rounds every corner. */
  function smooth(path, passes = 2, closed = false) {
    let p = path;
    for (let k = 0; k < passes; k++) {
      const out = closed ? [] : [p[0]];
      const n = p.length;
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = p[i], b = p[(i + 1) % n];
        out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
      }
      if (!closed) out.push(p[n - 1]);
      p = out;
    }
    return p;
  }
  /** Points every `spacing` along the path (evenly spaced, for stippling, dashes and plotters). */
  function resample(path, spacing, closed = false) {
    const pts = closed ? [...path, path[0]] : path;
    if (pts.length < 2 || spacing <= 0) return path.slice();
    const out = [pts[0]];
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const seg = dist(a, b);
      let t = spacing - carry;
      while (t <= seg) {
        out.push([a[0] + ((b[0] - a[0]) * t) / seg, a[1] + ((b[1] - a[1]) * t) / seg]);
        t += spacing;
      }
      carry = seg - (t - spacing);
    }
    if (closed && out.length > 1 && dist(out[0], out[out.length - 1]) < spacing * 0.5) out.pop();
    return out;
  }
  /** Splits a path into dashes: `on` drawn, `off` skipped, along its length. */
  function dash(path, on, off, closed = false) {
    const pts = closed ? [...path, path[0]] : path;
    const out = [];
    let cur = [pts[0]], drawing = true, left = on;
    for (let i = 1; i < pts.length; i++) {
      let a = pts[i - 1];
      const b = pts[i];
      let seg = dist(a, b);
      while (seg > left) {
        const t = left / seg;
        const m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (drawing) {
          cur.push(m);
          out.push(cur);
        } else cur = [m];
        drawing = !drawing;
        seg -= left;
        a = m;
        left = drawing ? on : off;
      }
      left -= seg;
      if (drawing) cur.push(b);
    }
    if (drawing && cur.length > 1) out.push(cur);
    return out;
  }
  /** Moves every edge of a convex polygon inward by `d` (outward when negative). Null when it vanishes. */
  function inset(poly, d) {
    const n = poly.length;
    if (n < 3) return null;
    const sign = area(poly) > 0 ? 1 : -1;
    const lines = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const len = dist(a, b) || 1;
      const nx = (sign * (b[1] - a[1])) / len, ny = (sign * -(b[0] - a[0])) / len;
      lines.push([[a[0] + nx * d, a[1] + ny * d], [b[0] + nx * d, b[1] + ny * d]]);
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const [p1, p2] = lines[(i + n - 1) % n], [p3, p4] = lines[i];
      const den = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
      if (Math.abs(den) < 1e-9) continue;
      const t = ((p1[0] - p3[0]) * (p3[1] - p4[1]) - (p1[1] - p3[1]) * (p3[0] - p4[0])) / den;
      out.push([p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])]);
    }
    if (out.length !== n) return null;
    // Past the point where it vanishes, edges come out reversed: every edge must keep its direction.
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n], p = out[i], q = out[(i + 1) % n];
      if ((b[0] - a[0]) * (q[0] - p[0]) + (b[1] - a[1]) * (q[1] - p[1]) <= 0) return null;
    }
    return out;
  }

  // ---- distribute ------------------------------------------------------------------------------
  /** Poisson-disc sampling (Bridson): points no closer than `radius`, evenly spread, never on a grid. */
  function poisson(width, height, radius, { k = 30, limit = 100000 } = {}) {
    const cell = radius / Math.SQRT2;
    const gw = Math.ceil(width / cell), gh = Math.ceil(height / cell);
    const gridArr = new Int32Array(gw * gh).fill(-1);
    const pts = [], active = [];
    const add = p => {
      pts.push(p);
      active.push(pts.length - 1);
      gridArr[Math.floor(p[1] / cell) * gw + Math.floor(p[0] / cell)] = pts.length - 1;
    };
    add([rand(width), rand(height)]);
    while (active.length && pts.length < limit) {
      const ai = Math.floor(rand(active.length));
      const base = pts[active[ai]];
      let found = false;
      for (let j = 0; j < k; j++) {
        const a = rand(TAU), r = radius * (1 + rand());
        const p = [base[0] + Math.cos(a) * r, base[1] + Math.sin(a) * r];
        if (p[0] < 0 || p[1] < 0 || p[0] >= width || p[1] >= height) continue;
        const gx = Math.floor(p[0] / cell), gy = Math.floor(p[1] / cell);
        let ok = true;
        for (let y = Math.max(0, gy - 2); ok && y <= Math.min(gh - 1, gy + 2); y++)
          for (let x = Math.max(0, gx - 2); x <= Math.min(gw - 1, gx + 2); x++) {
            const q = gridArr[y * gw + x];
            if (q >= 0 && dist(pts[q], p) < radius) {
              ok = false;
              break;
            }
          }
        if (ok) {
          add(p);
          found = true;
          break;
        }
      }
      if (!found) {
        active[ai] = active[active.length - 1];
        active.pop();
      }
    }
    return pts;
  }
  /** Recursive subdivision of a rectangle into smaller ones. */
  function subdivide(x, y, w, h, { depth = 5, min = 20, chance = 0.8, jitter = 0.3 } = {}) {
    const out = [];
    const go = (x, y, w, h, d) => {
      if (d <= 0 || (w < min * 2 && h < min * 2) || (d < depth && rand() > chance)) {
        out.push({ x, y, w, h, depth: depth - d });
        return;
      }
      const t = 0.5 + (rand() - 0.5) * jitter;
      if (w > h ? w >= min * 2 : h < min * 2) {
        go(x, y, w * t, h, d - 1);
        go(x + w * t, y, w * (1 - t), h, d - 1);
      } else {
        go(x, y, w, h * t, d - 1);
        go(x, y + h * t, w, h * (1 - t), d - 1);
      }
    };
    go(x, y, w, h, depth);
    return out;
  }

  // ---- Delaunay and Voronoi (uses d3-delaunay: turn it on in the layer's Libraries) ------------
  function needD3() {
    const d3 = globalThis.d3;
    if (!d3 || !d3.Delaunay) throw new Error('geo.voronoi and geo.delaunay need d3-delaunay: turn it on in the Inspector, Libraries.');
    return d3.Delaunay;
  }
  function delaunay(points) {
    const D = needD3().from(points);
    const out = [];
    for (let i = 0; i < D.triangles.length; i += 3) out.push([points[D.triangles[i]], points[D.triangles[i + 1]], points[D.triangles[i + 2]]]);
    return out;
  }
  /** One convex cell per point, clipped to [x0, y0, x1, y1]. */
  function voronoi(points, box) {
    const v = needD3().from(points).voronoi(box);
    return points.map((_, i) => {
      const c = v.cellPolygon(i);
      return c ? c.slice(0, -1) : [];
    });
  }
  /** Lloyd relaxation: moves each point to its cell's centroid, `passes` times, for even, organic spacing. */
  function relax(points, box, passes = 1) {
    let p = points;
    for (let i = 0; i < passes; i++) p = voronoi(p, box).map((c, j) => (c.length ? centroid(c) : p[j]));
    return p;
  }

  // ---- booleans and offsets (use Clipper: turn it on in the layer's Libraries) -------------------
  // Clipper2 (globalThis.Clipper2) since Phase 1; the old Clipper 6 (globalThis.ClipperLib) still works
  // while both exist. Both get the same integer scale, fill rule, joins and arc tolerance.
  const CLIP_SCALE = 1000;
  function needClipper() {
    const C2 = globalThis.Clipper2;
    if (C2 && C2.booleanOp) return { v: 2, C: C2 };
    const C = globalThis.ClipperLib;
    if (C && C.Clipper) return { v: 1, C };
    throw new Error('geo.union, difference, intersection, xor, offset and outline need Clipper: turn it on in the Inspector, Libraries.');
  }
  const many = shapes => (shapes.length && typeof shapes[0][0] === 'number' ? [shapes] : shapes);
  const toClip = shapes => many(shapes).map(p => p.map(q => ({ X: Math.round(q[0] * CLIP_SCALE), Y: Math.round(q[1] * CLIP_SCALE) })));
  const fromClip = paths => paths.map(p => p.map(q => [q.X / CLIP_SCALE, q.Y / CLIP_SCALE]));
  const toClip2 = shapes => many(shapes).map(p => p.map(q => ({ x: Math.round(q[0] * CLIP_SCALE), y: Math.round(q[1] * CLIP_SCALE) })));
  const fromClip2 = paths => paths.map(p => p.map(q => [q.x / CLIP_SCALE, q.y / CLIP_SCALE]));
  const CLIP2_TYPE = { ctUnion: 'Union', ctDifference: 'Difference', ctIntersection: 'Intersection', ctXor: 'Xor' };
  function boolean(kind, a, b) {
    const { v, C } = needClipper();
    if (v === 2) return fromClip2(C.booleanOp(C.ClipType[CLIP2_TYPE[kind]], toClip2(a), b ? toClip2(b) : null, C.FillRule.NonZero));
    const c = new C.Clipper();
    c.AddPaths(toClip(a), C.PolyType.ptSubject, true);
    if (b) c.AddPaths(toClip(b), C.PolyType.ptClip, true);
    const out = new C.Paths();
    c.Execute(C.ClipType[kind], out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
    return fromClip(out);
  }
  /** Shapes merged into one outline (all of `a`, plus `b` when given). */
  const union = (a, b) => boolean('ctUnion', a, b);
  /** `a` with `b` cut away. */
  const difference = (a, b) => boolean('ctDifference', a, b);
  /** Where `a` and `b` overlap. */
  const intersection = (a, b) => boolean('ctIntersection', a, b);
  /** Where exactly one of `a` and `b` is. */
  const xor = (a, b) => boolean('ctXor', a, b);
  const JOIN = { round: 'jtRound', miter: 'jtMiter', square: 'jtSquare' };
  const END = { round: 'etOpenRound', butt: 'etOpenButt', square: 'etOpenSquare' };
  const JOIN2 = { jtRound: 'Round', jtMiter: 'Miter', jtSquare: 'Square' };
  const END2 = { etClosedPolygon: 'Polygon', etOpenRound: 'Round', etOpenButt: 'Butt', etOpenSquare: 'Square' };
  function offsetPaths(shapes, d, join, end, miterLimit) {
    const { v, C } = needClipper();
    const jt = JOIN[join] ?? 'jtRound';
    if (v === 2) {
      // Clipper 6 cleans each path first (ClipperOffset.AddPath): repeated points in a row go, a closed
      // ring's end that repeats its start goes, and a closed ring left with under 3 points is skipped.
      // Clipper2 would grow such a ring into a disc or a capsule, so the same cleaning runs here.
      const closed = end === 'etClosedPolygon';
      const paths = toClip2(shapes)
        .map(p => {
          const q = p.filter((pt, i) => i === 0 || pt.x !== p[i - 1].x || pt.y !== p[i - 1].y);
          if (closed) while (q.length > 1 && q[q.length - 1].x === q[0].x && q[q.length - 1].y === q[0].y) q.pop();
          return q;
        })
        .filter(q => q.length >= (closed ? 3 : 1))
        // Shrinking a ring with no inside (a line out and back) gives nothing in Clipper 6; Clipper2
        // takes it for a hole and grows it instead.
        .filter(q => !(closed && d < 0 && C.area(q) === 0));
      return fromClip2(C.inflatePaths(paths, d * CLIP_SCALE, C.JoinType[JOIN2[jt]], C.EndType[END2[end]], miterLimit, 0.25 * CLIP_SCALE));
    }
    const co = new C.ClipperOffset(miterLimit, 0.25 * CLIP_SCALE);
    co.AddPaths(toClip(shapes), C.JoinType[jt], C.EndType[end]);
    const out = new C.Paths();
    co.Execute(out, d * CLIP_SCALE);
    return fromClip(out);
  }
  /** Closed shapes grown by d (shrunk when negative), any shape, holes included. */
  const offset = (shapes, d, { join = 'round', miterLimit = 2 } = {}) => offsetPaths(shapes, d, join, 'etClosedPolygon', miterLimit);
  /** Open paths turned into filled outlines `width` wide, like a stroke made into shapes. */
  const outline = (paths, width, { join = 'round', end = 'round', miterLimit = 2 } = {}) => offsetPaths(paths, width / 2, join, END[end] ?? 'etOpenRound', miterLimit);

  // ---- fields and growth -----------------------------------------------------------------------
  /** Traces lines through an angle field: field(x, y) returns an angle in radians. Lines keep `gap` apart. */
  function flowLines(field, seeds, { step = 2, steps = 200, gap = 0, box = null, both = true } = {}) {
    const cellSize = gap > 0 ? gap : 1;
    const taken = new Map();
    const key = (x, y) => `${Math.floor(x / cellSize)},${Math.floor(y / cellSize)}`;
    const near = p => {
      if (gap <= 0) return false;
      const cx = Math.floor(p[0] / cellSize), cy = Math.floor(p[1] / cellSize);
      for (let y = cy - 1; y <= cy + 1; y++)
        for (let x = cx - 1; x <= cx + 1; x++) for (const q of taken.get(`${x},${y}`) ?? []) if (dist(p, q) < gap) return true;
      return false;
    };
    const inside = p => !box || (p[0] >= box[0] && p[1] >= box[1] && p[0] <= box[2] && p[1] <= box[3]);
    const lines = [];
    for (const seed of seeds) {
      if (near(seed) || !inside(seed)) continue;
      const walk = dir => {
        const out = [];
        let p = seed;
        for (let i = 0; i < steps; i++) {
          const a = field(p[0], p[1]);
          const q = [p[0] + Math.cos(a) * step * dir, p[1] + Math.sin(a) * step * dir];
          if (!inside(q) || near(q)) break;
          out.push(q);
          p = q;
        }
        return out;
      };
      const line = [...(both ? walk(-1).reverse() : []), seed, ...walk(1)];
      if (line.length < 2) continue;
      lines.push(line);
      if (gap > 0) for (const p of line) {
        const k = key(p[0], p[1]);
        if (!taken.has(k)) taken.set(k, []);
        taken.get(k).push(p);
      }
    }
    return lines;
  }
  /** Rewrites `axiom` with `rules` ({ F: 'F+F-F' }) `n` times. */
  function lsystem(axiom, rules, n) {
    let s = axiom;
    for (let i = 0; i < n; i++) {
      let next = '';
      for (const c of s) next += rules[c] ?? c;
      s = next;
      if (s.length > 2_000_000) throw new Error('geo.lsystem: the string grew past 2 million symbols. Use fewer iterations.');
    }
    return s;
  }
  /** Draws an L-system string as paths: F/G forward drawing, f forward moving, + and - turn, [ and ] save and restore. */
  function turtle(commands, { x = 0, y = 0, heading = -Math.PI / 2, angle = Math.PI / 6, step = 10, shrink = 1, jitter = 0 } = {}) {
    const paths = [];
    const stack = [];
    let state = { x, y, h: heading, s: step };
    let cur = [[x, y]];
    for (const c of commands) {
      if (c === 'F' || c === 'G' || c === 'f') {
        state.x += Math.cos(state.h) * state.s;
        state.y += Math.sin(state.h) * state.s;
        if (c === 'f') {
          if (cur.length > 1) paths.push(cur);
          cur = [[state.x, state.y]];
        } else cur.push([state.x, state.y]);
      } else if (c === '+' || c === '-') state.h += (c === '+' ? 1 : -1) * angle * (1 + (jitter ? (rand() - 0.5) * jitter : 0));
      else if (c === '[') {
        stack.push({ ...state });
        state.s *= shrink;
      } else if (c === ']') {
        if (cur.length > 1) paths.push(cur);
        state = stack.pop() ?? state;
        cur = [[state.x, state.y]];
      }
    }
    if (cur.length > 1) paths.push(cur);
    return paths;
  }

  /** Parallel lines filling a polygon, `spacing` apart at `angle` radians (even-odd inside). */
  function hatch(poly, spacing, angle = 0) {
    if (poly.length < 3 || spacing <= 0) return [];
    const c = Math.cos(-angle), s = Math.sin(-angle);
    const r = poly.map(p => [p[0] * c - p[1] * s, p[0] * s + p[1] * c]);
    let y0 = Infinity, y1 = -Infinity;
    for (const p of r) {
      if (p[1] < y0) y0 = p[1];
      if (p[1] > y1) y1 = p[1];
    }
    const out = [];
    const ci = Math.cos(angle), si = Math.sin(angle);
    const back = (x, y) => [x * ci - y * si, x * si + y * ci];
    for (let y = Math.ceil(y0 / spacing) * spacing; y <= y1; y += spacing) {
      const xs = [];
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[j], b = r[i];
        if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) out.push([back(xs[k], y), back(xs[k + 1], y)]);
    }
    return out;
  }

  /**
   * Contour lines (marching squares) of field(x, y) at each level, sampled every `cell` units over
   * width × height, joined into polylines (closed ones end where they start).
   */
  function contours(field, width, height, cell, levels) {
    const cols = Math.max(1, Math.ceil(width / cell)), rows = Math.max(1, Math.ceil(height / cell));
    const W = cols + 1;
    const v = new Float64Array(W * (rows + 1));
    for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) v[y * W + x] = field(x * cell, y * cell);
    // Every crossing sits on a grid edge: horizontal edge (x, y) is 2(yW + x), vertical is 2(yW + x) + 1.
    const edges = 2 * W * (rows + 1);
    const a1 = new Int32Array(edges), a2 = new Int32Array(edges);
    const all = [];
    for (const level of Array.isArray(levels) ? levels : [levels]) {
      const segA = [], segB = [];
      const add = (e, f) => {
        segA.push(e);
        segB.push(f);
      };
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const i = y * W + x;
          const a = v[i], b = v[i + 1], c = v[i + W + 1], d = v[i + W];
          const code = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
          if (code === 0 || code === 15) continue;
          const T = 2 * i, R = 2 * (i + 1) + 1, B = 2 * (i + W), L = 2 * i + 1;
          switch (code) {
            case 1: case 14: add(L, B); break;
            case 2: case 13: add(B, R); break;
            case 3: case 12: add(L, R); break;
            case 4: case 11: add(T, R); break;
            case 6: case 9: add(T, B); break;
            case 7: case 8: add(L, T); break;
            case 5: if ((a + b + c + d) / 4 > level) { add(L, T); add(B, R); } else { add(L, B); add(T, R); } break;
            case 10: if ((a + b + c + d) / 4 > level) { add(T, R); add(L, B); } else { add(L, T); add(B, R); } break;
          }
        }
      // Each edge is shared by at most two segments: link them, then walk the chains.
      a1.fill(-1);
      a2.fill(-1);
      for (let s = 0; s < segA.length; s++)
        for (const e of [segA[s], segB[s]]) {
          if (a1[e] < 0) a1[e] = s;
          else a2[e] = s;
        }
      const point = e => {
        const i = e >> 1, x = i % W, y = (i - x) / W;
        const p = v[i], q = e & 1 ? v[i + W] : v[i + 1];
        const t = (level - p) / (q - p || 1e-12);
        return e & 1 ? [x * cell, (y + t) * cell] : [(x + t) * cell, y * cell];
      };
      const used = new Uint8Array(segA.length);
      const walk = (s, from, line, atEnd) => {
        for (;;) {
          used[s] = 1;
          const to = segA[s] === from ? segB[s] : segA[s];
          if (atEnd) line.push(point(to));
          else line.unshift(point(to));
          const next = a1[to] === s ? a2[to] : a1[to];
          if (next < 0 || used[next]) return to;
          s = next;
          from = to;
        }
      };
      for (let s = 0; s < segA.length; s++) {
        if (used[s]) continue;
        const line = [point(segA[s])];
        const end = walk(s, segA[s], line, true);
        // An open line may continue past its start: walk that way too.
        const back = a1[segA[s]] === s ? a2[segA[s]] : a1[segA[s]];
        if (back >= 0 && !used[back]) walk(back, segA[s], line, false);
        else if (end === segA[s]) line.push(line[0]);
        all.push(line);
      }
    }
    return all;
  }
  /** Joins two-point segments that share endpoints into polylines. */
  function join(segs) {
    const key = p => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
    const ends = new Map();
    const used = new Uint8Array(segs.length);
    segs.forEach((s, i) => {
      for (const p of s) {
        const k = key(p);
        if (!ends.has(k)) ends.set(k, []);
        ends.get(k).push(i);
      }
    });
    const out = [];
    const extend = (line, atEnd) => {
      for (;;) {
        const tip = atEnd ? line[line.length - 1] : line[0];
        const next = (ends.get(key(tip)) ?? []).find(i => !used[i]);
        if (next === undefined) return;
        used[next] = 1;
        const [p, q] = segs[next];
        const far = key(p) === key(tip) ? q : p;
        if (atEnd) line.push(far);
        else line.unshift(far);
      }
    };
    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const line = [segs[i][0], segs[i][1]];
      extend(line, true);
      extend(line, false);
      out.push(line);
    }
    return out;
  }

  // ---- noise: its own generator from the layer's seed, so calling it never shifts Math.random --------
  let perm = null;
  let noiseState = seed | 0;
  const GRAD = [[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]];
  function noiseSeed(n) {
    if (n !== undefined) noiseState = n | 0;
    let a = noiseState ^ 0x9e3779b9;
    const next = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  }
  /** 3D simplex noise in [-1, 1]. */
  function noise(x, y = 0, z = 0) {
    if (!perm) noiseSeed();
    const F3 = 1 / 3, G3 = 1 / 6;
    const s = (x + y + z) * F3;
    const i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
    const t = (i + j + k) * G3;
    const x0 = x - i + t, y0 = y - j + t, z0 = z - k + t;
    // Which simplex the point is in: the offsets of its second and third corners.
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
    else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
    else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    const ii = i & 255, jj = j & 255, kk = k & 255;
    const corner = (dx, dy, dz, g) => {
      let tt = 0.6 - dx * dx - dy * dy - dz * dz;
      if (tt < 0) return 0;
      const gr = GRAD[g % 12];
      tt *= tt;
      return tt * tt * (gr[0] * dx + gr[1] * dy + gr[2] * dz);
    };
    const n =
      corner(x0, y0, z0, perm[ii + perm[jj + perm[kk]]]) +
      corner(x0 - i1 + G3, y0 - j1 + G3, z0 - k1 + G3, perm[ii + i1 + perm[jj + j1 + perm[kk + k1]]]) +
      corner(x0 - i2 + 2 * G3, y0 - j2 + 2 * G3, z0 - k2 + 2 * G3, perm[ii + i2 + perm[jj + j2 + perm[kk + k2]]]) +
      corner(x0 - 1 + 3 * G3, y0 - 1 + 3 * G3, z0 - 1 + 3 * G3, perm[ii + 1 + perm[jj + 1 + perm[kk + 1]]]);
    return 32 * n;
  }

  /**
   * A FastNoiseLite generator (OpenSimplex2 at frequency 1, the scale of noise()), seeded with `n`
   * (default: the layer's seed). Its setters choose other noise, fractals, cellular and domain warp;
   * GetNoise(x, y, z?) reads it. noise() stays as it was, so older sketches draw what they drew.
   */
  function fnl(n = seed) {
    // From loadNoise (the sketch worker), defined beside this file (exported pages), or on globalThis.
    const F = loadNoise?.() ?? (typeof FastNoiseLite !== 'undefined' ? FastNoiseLite : globalThis.FastNoiseLite);
    if (!F) throw new Error('geo.fnl needs FastNoiseLite.');
    const f = new F(n | 0);
    f.SetNoiseType(F.NoiseType.OpenSimplex2);
    f.SetFrequency(1);
    return f;
  }

  /** A hand-drawn look: each segment redrawn `passes` times with wobble of about `roughness` px. */
  function rough(path, { roughness = 1.5, passes = 2, closed = false, bow = 1 } = {}) {
    const pts = closed && path.length ? [...path, path[0]] : path;
    const out = [];
    for (let k = 0; k < passes; k++) {
      const line = [];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const len = dist(a, b);
        const w = Math.min(roughness, len / 10) + roughness * 0.2;
        const j = () => (rand() - 0.5) * 2 * w;
        const nx = -(b[1] - a[1]) / (len || 1), ny = (b[0] - a[0]) / (len || 1);
        const off = (rand() - 0.5) * len * 0.04 * bow;
        const mid = [a[0] + (b[0] - a[0]) * 0.5 + nx * off + j(), a[1] + (b[1] - a[1]) * 0.5 + ny * off + j()];
        if (i === 1) line.push([a[0] + j(), a[1] + j()]);
        line.push(mid, [b[0] + j(), b[1] + j()]);
      }
      out.push(smooth(line, 1));
    }
    return out;
  }

  // ---- draw: a Canvas 2D context, or p5 (its drawingContext) -----------------------------------
  const ctxOf = target => (target && typeof target.beginPath === 'function' ? target : target?.drawingContext ?? globalThis.drawingContext);
  /** Adds paths to the context's current path (call ctx.beginPath() first, then fill or stroke). */
  function trace(target, shapes, closed = false) {
    const ctx = ctxOf(target);
    const list = shapes.length && typeof shapes[0][0] === 'number' ? [shapes] : shapes;
    for (const path of list) {
      if (!path.length) continue;
      ctx.moveTo(path[0][0], path[0][1]);
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i][0], path[i][1]);
      if (closed) ctx.closePath();
    }
  }
  /** Draws paths in one go: { stroke, fill, width, closed }. Colours are any CSS colour. */
  function draw(target, shapes, { stroke = null, fill = null, width = 1, closed = false } = {}) {
    const ctx = ctxOf(target);
    ctx.beginPath();
    trace(ctx, shapes, closed);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  return {
    // The layer's seed: a simulation rebuilt with withSeed(seed, ...) is the same however the frame was reached.
    seed,
    TAU, rand, withSeed, pick, cellular,
    dist, length, area, centroid, bounds,
    circle, polygon, rect, grid,
    map, translate, scale, rotate,
    simplify, smooth, resample, dash, inset, rough,
    poisson, subdivide, delaunay, voronoi, relax,
    union, difference, intersection, xor, offset, outline,
    flowLines, lsystem, turtle, hatch, contours, join,
    noise, noiseSeed, fnl,
    trace, draw,
  };
}

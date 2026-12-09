// nodes: the node graph engine and its node library, built on geo. Plain JavaScript with no imports,
// so the same source runs in the app (for the editor), in sketch workers and in exported pages.
// Types: nodes.d.ts.
//
// A graph is data: { nodes: [{ id, type, x, y, values }], edges: [{ id, from, fromPort, to, toPort }] }.
// A node's inputs take their value from an edge when one is connected, otherwise from `values`,
// otherwise from the node type's default. The Output node is the sink: only the nodes it depends on run.
// Results are cached per node and recomputed only when the node's values, an upstream result or (for
// nodes that depend on time) the frame changes. Every node is a pure function of its inputs: anything
// random is seeded from a `seed` input with geo.withSeed, so caching never changes a picture.

export function createNodes(geo) {
  const DEG = Math.PI / 180;
  const W = 1080, H = 1080;

  // ---- data -------------------------------------------------------------------------------------
  // shapes: [{ path: [[x, y], ...], closed: boolean, style?: { stroke, fill, width } }]
  const shape = (path, closed = true) => ({ path, closed });
  const each = (shapes, f) => shapes.map(s => ({ ...s, path: f(s.path, s) }));
  const flat = (shapes, f) => shapes.flatMap(s => f(s).map(p => ({ ...s, path: p.path ?? p, closed: p.closed ?? s.closed })));
  const allPoints = shapes => shapes.flatMap(s => s.path);
  const box = v => [v.x, v.y, v.x + v.width, v.y + v.height];
  const num = (key, value, o = {}) => ({ key, type: 'number', value, ...o });
  const shapesIn = (key = 'shapes', label) => ({ key, type: 'shapes', value: [], label });
  const pointsIn = (key = 'points') => ({ key, type: 'points', value: [] });
  const select = (key, value, options) => ({ key, type: 'select', value, options });
  const seedIn = num('seed', 1, { min: 0, max: 9999, step: 1 });
  const OUT_SHAPES = [{ key: 'shapes', type: 'shapes' }];
  const OUT_POINTS = [{ key: 'points', type: 'points' }];
  const OUT_NUMBER = [{ key: 'value', type: 'number' }];
  const MATH = {
    add: (a, b) => a + b,
    subtract: (a, b) => a - b,
    multiply: (a, b) => a * b,
    divide: (a, b) => (b === 0 ? 0 : a / b),
    power: (a, b) => Math.pow(a, b),
    modulo: (a, b) => (b === 0 ? 0 : ((a % b) + b) % b),
    min: Math.min,
    max: Math.max,
    sine: a => Math.sin(a),
    cosine: a => Math.cos(a),
    absolute: a => Math.abs(a),
    round: a => Math.round(a),
  };

  /** Every node type: inputs (with defaults), outputs, and run(inputs) -> outputs. */
  const TYPES = [
    // ---- Shapes
    {
      type: 'circle', label: 'Circle', category: 'Shapes', help: 'A circle as a closed path.',
      inputs: [num('x', 540), num('y', 540), num('radius', 300, { min: 0 }), num('segments', 96, { min: 3, max: 2000, step: 1 })],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: [shape(geo.circle(v.x, v.y, Math.max(0, v.radius), Math.max(3, Math.round(v.segments))))] }),
    },
    {
      type: 'rectangle', label: 'Rectangle', category: 'Shapes', help: 'A rectangle from its top-left corner.',
      inputs: [num('x', 140), num('y', 140), num('width', 800, { min: 0 }), num('height', 800, { min: 0 })],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: [shape(geo.rect(v.x, v.y, v.width, v.height))] }),
    },
    {
      type: 'polygon', label: 'Polygon', category: 'Shapes', help: 'A regular polygon around a centre.',
      inputs: [num('x', 540), num('y', 540), num('radius', 300, { min: 0 }), num('sides', 6, { min: 3, max: 200, step: 1 }), num('rotation', 0, { label: 'Rotation (°)' })],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: [shape(geo.polygon(v.x, v.y, v.radius, Math.max(3, Math.round(v.sides)), -Math.PI / 2 + v.rotation * DEG))] }),
    },
    {
      type: 'star', label: 'Star', category: 'Shapes', help: 'A star with outer and inner radii.',
      inputs: [num('x', 540), num('y', 540), num('outer', 320, { min: 0 }), num('inner', 140, { min: 0 }), num('points', 5, { min: 2, max: 200, step: 1 }), num('rotation', 0, { label: 'Rotation (°)' })],
      outputs: OUT_SHAPES,
      run: v => {
        const n = Math.max(2, Math.round(v.points)) * 2;
        const path = Array.from({ length: n }, (_, i) => {
          const a = -Math.PI / 2 + v.rotation * DEG + (i / n) * geo.TAU, r = i % 2 ? v.inner : v.outer;
          return [v.x + Math.cos(a) * r, v.y + Math.sin(a) * r];
        });
        return { shapes: [shape(path)] };
      },
    },
    {
      type: 'line', label: 'Line', category: 'Shapes', help: 'A straight line between two points.',
      inputs: [num('x1', 140), num('y1', 540), num('x2', 940), num('y2', 540)],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: [shape([[v.x1, v.y1], [v.x2, v.y2]], false)] }),
    },
    // ---- Points
    {
      type: 'grid-points', label: 'Grid points', category: 'Points', help: 'Points on a grid, cell centres.',
      inputs: [num('columns', 10, { min: 1, max: 1000, step: 1 }), num('rows', 10, { min: 1, max: 1000, step: 1 }), num('x', 90), num('y', 90), num('width', 900, { min: 0 }), num('height', 900, { min: 0 })],
      outputs: OUT_POINTS,
      run: v => {
        const c = Math.max(1, Math.round(v.columns)), r = Math.max(1, Math.round(v.rows));
        if (c * r > 1_000_000) throw new Error(`${c} × ${r} is over a million points. Use fewer columns or rows.`);
        return { points: geo.grid(c, r, v.width, v.height).map(g => [v.x + g.center[0], v.y + g.center[1]]) };
      },
    },
    {
      type: 'poisson-points', label: 'Poisson points', category: 'Points', help: 'Evenly spread points, never closer than the spacing.',
      inputs: [num('spacing', 40, { min: 2 }), num('x', 0), num('y', 0), num('width', W, { min: 0 }), num('height', H, { min: 0 }), seedIn],
      outputs: OUT_POINTS,
      run: v => ({ points: geo.withSeed(v.seed, () => geo.poisson(v.width, v.height, Math.max(2, v.spacing))).map(p => [p[0] + v.x, p[1] + v.y]) }),
    },
    {
      type: 'random-points', label: 'Random points', category: 'Points', help: 'Points scattered at random in a box.',
      inputs: [num('count', 200, { min: 0, max: 200000, step: 1 }), num('x', 0), num('y', 0), num('width', W, { min: 0 }), num('height', H, { min: 0 }), seedIn],
      outputs: OUT_POINTS,
      run: v => ({ points: geo.withSeed(v.seed, () => Array.from({ length: Math.max(0, Math.min(200000, Math.round(v.count))) }, () => [v.x + geo.rand(v.width), v.y + geo.rand(v.height)])) }),
    },
    {
      type: 'points-on-shapes', label: 'Points on shapes', category: 'Points', help: 'Points every so far along each outline.',
      inputs: [shapesIn(), num('spacing', 20, { min: 0.5 })],
      outputs: OUT_POINTS,
      run: v => ({ points: v.shapes.flatMap(s => geo.resample(s.path, Math.max(0.5, v.spacing), s.closed)) }),
    },
    {
      type: 'relax', label: 'Relax points', category: 'Points', help: 'Moves points apart evenly (Lloyd relaxation). Needs d3-delaunay.', libraries: ['d3-delaunay'],
      inputs: [pointsIn(), num('steps', 2, { min: 0, max: 50, step: 1 }), num('x', 0), num('y', 0), num('width', W, { min: 1 }), num('height', H, { min: 1 })],
      outputs: OUT_POINTS,
      run: v => ({ points: v.points.length > 2 ? geo.relax(v.points, box(v), Math.round(v.steps)) : v.points }),
    },
    // ---- Generate
    {
      type: 'voronoi', label: 'Voronoi cells', category: 'Generate', help: 'One cell around each point. Needs d3-delaunay.', libraries: ['d3-delaunay'],
      inputs: [pointsIn(), num('x', 0), num('y', 0), num('width', W, { min: 1 }), num('height', H, { min: 1 })],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: v.points.length ? geo.voronoi(v.points, box(v)).filter(c => c.length > 2).map(c => shape(c)) : [] }),
    },
    {
      type: 'delaunay', label: 'Triangulate', category: 'Generate', help: 'Delaunay triangles between the points. Needs d3-delaunay.', libraries: ['d3-delaunay'],
      inputs: [pointsIn()],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: v.points.length > 2 ? geo.delaunay(v.points).map(t => shape(t)) : [] }),
    },
    {
      type: 'flow-lines', label: 'Flow lines', category: 'Generate', help: 'Lines traced from each point through a noise field.',
      inputs: [pointsIn('seeds'), num('scale', 0.003, { min: 0, step: 0.0005 }), num('turn', 2, { step: 0.1 }), num('length', 300, { min: 1 }), num('gap', 8, { min: 0 }), num('z', 0, { step: 0.01, label: 'Field offset' })],
      outputs: OUT_SHAPES,
      run: v => ({
        shapes: geo
          .flowLines((x, y) => geo.noise(x * v.scale, y * v.scale, v.z) * v.turn * Math.PI, v.seeds, { step: 2, steps: Math.min(5000, v.length / 2), gap: Math.max(0, v.gap) })
          .map(l => shape(l, false)),
      }),
    },
    {
      type: 'l-system', label: 'L-system', category: 'Generate', help: 'Rewriting rules drawn by a turtle: F draws, + and - turn, [ and ] branch.',
      inputs: [
        { key: 'axiom', type: 'text', value: 'F' },
        { key: 'rules', type: 'text', value: 'F=FF+[+F-F-F]-[-F+F+F]', label: 'Rules (A=…; B=…)' },
        num('depth', 4, { min: 0, max: 8, step: 1 }),
        num('angle', 22, { label: 'Angle (°)' }),
        num('step', 10, { min: 0 }),
        num('x', 540),
        num('y', 1040),
      ],
      outputs: OUT_SHAPES,
      run: v => {
        const rules = {};
        for (const part of String(v.rules).split(/[;\n]/)) {
          const [k, r] = part.split('=');
          if (k?.trim() && r !== undefined) rules[k.trim()[0]] = r.trim();
        }
        const commands = geo.lsystem(String(v.axiom), rules, Math.round(v.depth));
        return { shapes: geo.turtle(commands, { x: v.x, y: v.y, angle: v.angle * DEG, step: v.step }).map(p => shape(p, false)) };
      },
    },
    {
      type: 'subdivide', label: 'Subdivide', category: 'Generate', help: 'A rectangle split again and again.',
      inputs: [num('x', 40), num('y', 40), num('width', 1000, { min: 1 }), num('height', 1000, { min: 1 }), num('depth', 6, { min: 0, max: 16, step: 1 }), num('smallest', 40, { min: 2, label: 'Min size' }), num('split', 0.8, { min: 0, max: 1, step: 0.05 }), num('jitter', 0.5, { min: 0, max: 1, step: 0.05 }), seedIn],
      outputs: OUT_SHAPES,
      run: v => ({
        shapes: geo.withSeed(v.seed, () => geo.subdivide(v.x, v.y, v.width, v.height, { depth: Math.round(v.depth), min: v.smallest, chance: v.split, jitter: v.jitter })).map(c => shape(geo.rect(c.x, c.y, c.w, c.h))),
      }),
    },
    {
      type: 'contours', label: 'Contours', category: 'Generate', help: 'Topographic lines of noise (marching squares).',
      inputs: [num('levels', 12, { min: 1, max: 100, step: 1 }), num('scale', 0.003, { min: 0, step: 0.0005 }), num('resolution', 8, { min: 2, max: 100, step: 1, label: 'Sampling' }), num('z', 0, { step: 0.01, label: 'Field offset' }), num('width', W, { min: 1 }), num('height', H, { min: 1 })],
      outputs: OUT_SHAPES,
      run: v => {
        const n = Math.max(1, Math.round(v.levels));
        const levels = Array.from({ length: n }, (_, i) => -1 + (2 * (i + 0.5)) / n);
        return { shapes: geo.contours((x, y) => geo.noise(x * v.scale, y * v.scale, v.z), v.width, v.height, Math.max(2, v.resolution), levels).map(l => shape(l, false)) };
      },
    },
    // ---- Modify
    {
      type: 'transform', label: 'Transform', category: 'Modify', help: 'Moves, turns and scales shapes around an origin.',
      inputs: [shapesIn(), num('dx', 0, { label: 'Move x' }), num('dy', 0, { label: 'Move y' }), num('angle', 0, { label: 'Turn (°)' }), num('scale', 1, { step: 0.01 }), num('ox', 540, { label: 'Origin x' }), num('oy', 540, { label: 'Origin y' })],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: each(v.shapes, p => geo.translate(geo.rotate(geo.scale(p, v.scale, v.scale, [v.ox, v.oy]), v.angle * DEG, [v.ox, v.oy]), v.dx, v.dy)) }),
    },
    {
      type: 'smooth', label: 'Smooth', category: 'Modify', help: 'Rounds every corner (Chaikin).',
      inputs: [shapesIn(), num('passes', 2, { min: 0, max: 8, step: 1 })],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: each(v.shapes, (p, s) => geo.smooth(p, Math.round(v.passes), s.closed)) }),
    },
    {
      type: 'simplify', label: 'Simplify', category: 'Modify', help: 'Drops points that barely change the outline.',
      inputs: [shapesIn(), num('tolerance', 1, { min: 0, step: 0.1 })],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: each(v.shapes, p => geo.simplify(p, v.tolerance)) }),
    },
    {
      type: 'resample', label: 'Resample', category: 'Modify', help: 'Evenly spaced points along each outline.',
      inputs: [shapesIn(), num('spacing', 10, { min: 0.5 })],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: each(v.shapes, (p, s) => geo.resample(p, Math.max(0.5, v.spacing), s.closed)) }),
    },
    {
      type: 'dash', label: 'Dash', category: 'Modify', help: 'Cuts outlines into dashes.',
      inputs: [shapesIn(), num('dash', 12, { min: 0.5 }), num('gap', 8, { min: 0.5 })],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: flat(v.shapes, s => geo.dash(s.path, Math.max(0.5, v.dash), Math.max(0.5, v.gap), s.closed).map(p => ({ path: p, closed: false }))) }),
    },
    {
      type: 'rough', label: 'Hand-drawn', category: 'Modify', help: 'Wobbly, doubled strokes like a pen sketch.',
      inputs: [shapesIn(), num('roughness', 2, { min: 0, step: 0.25 }), num('passes', 2, { min: 1, max: 6, step: 1 }), seedIn],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: geo.withSeed(v.seed, () => flat(v.shapes, s => geo.rough(s.path, { roughness: v.roughness, passes: Math.round(v.passes), closed: s.closed }).map(p => ({ path: p, closed: false })))) }),
    },
    {
      type: 'hatch', label: 'Hatch', category: 'Modify', help: 'Fills closed shapes with parallel lines.',
      inputs: [shapesIn(), num('spacing', 8, { min: 0.5 }), num('angle', 45, { label: 'Angle (°)' })],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: v.shapes.filter(s => s.closed).flatMap(s => geo.hatch(s.path, Math.max(0.5, v.spacing), v.angle * DEG).map(l => ({ ...s, path: l, closed: false }))) }),
    },
    {
      type: 'noise-displace', label: 'Noise displace', category: 'Modify', help: 'Pushes every point by a noise field. Connect Time to the offset to animate.',
      inputs: [shapesIn(), num('amount', 20), num('scale', 0.01, { min: 0, step: 0.001 }), num('z', 0, { step: 0.01, label: 'Field offset' })],
      outputs: OUT_SHAPES,
      run: v => ({
        shapes: each(v.shapes, p => p.map(([x, y]) => [x + geo.noise(x * v.scale, y * v.scale, v.z) * v.amount, y + geo.noise(x * v.scale + 31.7, y * v.scale - 12.3, v.z) * v.amount])),
      }),
    },
    {
      type: 'offset', label: 'Offset', category: 'Modify', help: 'Grows closed shapes outward (or inward when negative). Needs Clipper.', libraries: ['clipper'],
      inputs: [shapesIn(), num('distance', -10), select('join', 'round', ['round', 'miter', 'square'])],
      outputs: OUT_SHAPES,
      run: v => {
        const closed = v.shapes.filter(s => s.closed);
        return { shapes: closed.length ? geo.offset(closed.map(s => s.path), v.distance, { join: v.join }).map(p => ({ ...closed[0], path: p, closed: true })) : [] };
      },
    },
    {
      type: 'boolean', label: 'Boolean', category: 'Modify', help: 'Combines two sets of closed shapes. Needs Clipper.', libraries: ['clipper'],
      inputs: [shapesIn('a', 'A'), shapesIn('b', 'B'), select('operation', 'union', ['union', 'difference', 'intersection', 'xor'])],
      outputs: OUT_SHAPES,
      run: v => {
        const a = v.a.filter(s => s.closed).map(s => s.path), b = v.b.filter(s => s.closed).map(s => s.path);
        if (!a.length && !b.length) return { shapes: [] };
        const out = v.operation === 'union' ? geo.union(a, b.length ? b : undefined) : geo[v.operation](a, b);
        const style = v.a[0]?.style ?? v.b[0]?.style;
        return { shapes: out.map(p => ({ path: p, closed: true, style })) };
      },
    },
    // ---- Repeat
    {
      type: 'repeat-grid', label: 'Repeat grid', category: 'Repeat', help: 'Copies shapes on a grid, centred on the original.',
      inputs: [shapesIn(), num('columns', 3, { min: 1, max: 200, step: 1 }), num('rows', 3, { min: 1, max: 200, step: 1 }), num('dx', 300, { label: 'Spacing x' }), num('dy', 300, { label: 'Spacing y' })],
      outputs: OUT_SHAPES,
      run: v => {
        const c = Math.max(1, Math.round(v.columns)), r = Math.max(1, Math.round(v.rows));
        const out = [];
        for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) out.push(...each(v.shapes, p => geo.translate(p, (i - (c - 1) / 2) * v.dx, (j - (r - 1) / 2) * v.dy)));
        return { shapes: out };
      },
    },
    {
      type: 'repeat-radial', label: 'Repeat radial', category: 'Repeat', help: 'Copies shapes turned around a centre.',
      inputs: [shapesIn(), num('count', 8, { min: 1, max: 1000, step: 1 }), num('cx', 540, { label: 'Centre x' }), num('cy', 540, { label: 'Centre y' }), num('sweep', 360, { label: 'Sweep (°)' })],
      outputs: OUT_SHAPES,
      run: v => {
        const n = Math.max(1, Math.round(v.count));
        const step = Math.abs(v.sweep) >= 360 ? (v.sweep * DEG) / n : n > 1 ? (v.sweep * DEG) / (n - 1) : 0;
        const out = [];
        for (let i = 0; i < n; i++) out.push(...each(v.shapes, p => geo.rotate(p, i * step, [v.cx, v.cy])));
        return { shapes: out };
      },
    },
    {
      type: 'copy-to-points', label: 'Copy to points', category: 'Repeat', help: 'A copy of the shapes centred on every point.',
      inputs: [shapesIn(), pointsIn(), num('scale', 1, { step: 0.01 }), num('spin', 0, { label: 'Random turn (°)' }), seedIn],
      outputs: OUT_SHAPES,
      run: v => {
        if (!v.shapes.length || !v.points.length) return { shapes: [] };
        if (v.shapes.length * v.points.length > 500000) throw new Error(`${v.shapes.length} shapes × ${v.points.length} points is too many copies. Use fewer points.`);
        const [x0, y0, x1, y1] = geo.bounds(allPoints(v.shapes));
        const c = [(x0 + x1) / 2, (y0 + y1) / 2];
        return {
          shapes: geo.withSeed(v.seed, () =>
            v.points.flatMap(pt => {
              const turn = v.spin ? geo.rand(-0.5, 0.5) * v.spin * DEG : 0;
              return each(v.shapes, p => geo.translate(geo.rotate(geo.scale(p, v.scale, v.scale, c), turn, c), pt[0] - c[0], pt[1] - c[1]));
            }),
          ),
        };
      },
    },
    // ---- Combine and style
    {
      type: 'merge', label: 'Merge', category: 'Combine', help: 'All shapes from up to four inputs, A drawn first.',
      inputs: [shapesIn('a', 'A'), shapesIn('b', 'B'), shapesIn('c', 'C'), shapesIn('d', 'D')],
      outputs: OUT_SHAPES,
      run: v => ({ shapes: [...v.a, ...v.b, ...v.c, ...v.d] }),
    },
    {
      type: 'style', label: 'Style', category: 'Combine', help: 'Sets how shapes are drawn: stroke, fill and line width.',
      inputs: [shapesIn(), { key: 'stroke', type: 'bool', value: true }, { key: 'strokeColor', type: 'color', value: '#f5f5f5', label: 'Stroke colour' }, num('width', 1.5, { min: 0, step: 0.25 }), { key: 'fill', type: 'bool', value: false }, { key: 'fillColor', type: 'color', value: '#f5f5f5', label: 'Fill colour' }],
      outputs: OUT_SHAPES,
      run: v => {
        const style = { stroke: v.stroke ? v.strokeColor : null, fill: v.fill ? v.fillColor : null, width: v.width };
        return { shapes: v.shapes.map(s => ({ ...s, style })) };
      },
    },
    // ---- Values
    {
      type: 'number', label: 'Number', category: 'Values', help: 'A number to connect to several inputs.',
      inputs: [num('value', 1)],
      outputs: OUT_NUMBER,
      run: v => ({ value: v.value }),
    },
    {
      type: 'time', label: 'Time', category: 'Values', help: 'Seconds since the start, times a speed. Connect it to animate.', time: true,
      inputs: [num('speed', 1, { step: 0.05 }), num('offset', 0, { step: 0.1 })],
      outputs: OUT_NUMBER,
      run: (v, env) => ({ value: env.t * v.speed + v.offset }),
    },
    {
      type: 'math', label: 'Math', category: 'Values', help: 'One operation on A and B (sine, cosine, absolute and round use A only).',
      inputs: [num('a', 0, { label: 'A' }), num('b', 1, { label: 'B' }), select('operation', 'add', Object.keys(MATH))],
      outputs: OUT_NUMBER,
      run: v => {
        const f = MATH[v.operation];
        if (!f) throw new Error(`Unknown operation ${v.operation}.`);
        const r = f(v.a, v.b);
        return { value: Number.isFinite(r) ? r : 0 };
      },
    },
    {
      type: 'random', label: 'Random number', category: 'Values', help: 'A random number between min and max, the same for the same seed.',
      inputs: [num('min', 0), num('max', 1), seedIn],
      outputs: OUT_NUMBER,
      run: v => ({ value: geo.withSeed(v.seed, () => geo.rand(v.min, v.max)) }),
    },
    {
      type: 'noise-value', label: 'Noise', category: 'Values', help: 'Smooth noise in −1 to 1 at a position. Connect Time to x to wander.',
      inputs: [num('x', 0, { step: 0.01 }), num('y', 0, { step: 0.01 }), num('z', 0, { step: 0.01 }), num('amount', 1, { step: 0.1 })],
      outputs: OUT_NUMBER,
      run: v => ({ value: geo.noise(v.x, v.y, v.z) * v.amount }),
    },
    // ---- Output
    {
      type: 'output', label: 'Output', category: 'Output', help: 'What the layer draws. Unstyled shapes get these colours.', sink: true,
      inputs: [shapesIn(), { key: 'background', type: 'color', value: '#070707' }, { key: 'clear', type: 'bool', value: true, label: 'Fill background' }, { key: 'stroke', type: 'color', value: '#f5f5f5', label: 'Default stroke' }, num('width', 1.5, { min: 0, step: 0.25, label: 'Default width' })],
      outputs: [],
      run: v => ({ shapes: v.shapes }),
    },
  ];
  const BY_TYPE = new Map(TYPES.map(t => [t.type, t]));

  /** Port types an edge may join: the same type, or a number into any number input. */
  const fits = (from, to) => from === to;

  // ---- checking ---------------------------------------------------------------------------------
  /** Whether adding an edge from -> to would make a cycle. */
  function wouldCycle(graph, from, to) {
    if (from === to) return true;
    const next = new Map();
    for (const e of graph.edges) {
      if (!next.has(e.from)) next.set(e.from, []);
      next.get(e.from).push(e.to);
    }
    const seen = new Set();
    const stack = [to];
    while (stack.length) {
      const n = stack.pop();
      if (n === from) return true;
      if (seen.has(n)) continue;
      seen.add(n);
      stack.push(...(next.get(n) ?? []));
    }
    return false;
  }

  /** Libraries a graph needs, from its node types. */
  const librariesOf = graph => [...new Set(graph.nodes.flatMap(n => BY_TYPE.get(n.type)?.libraries ?? []))];

  // ---- running ----------------------------------------------------------------------------------
  /**
   * A runner keeps each node's last result. run() evaluates what the Output node needs, recomputing
   * a node only when its values, an upstream result or (for time nodes) the frame changed.
   */
  function runner() {
    let source = null, graph = null, incoming = new Map(), sig = new Map(), timeful = new Set(), looped = new Set();
    const cache = new Map(); // id -> { key, out, version }
    let ran = 0;

    function prepare(g) {
      graph = g;
      incoming = new Map();
      for (const e of g.edges) incoming.set(`${e.to}:${e.toPort}`, e);
      sig = new Map(g.nodes.map(n => [n.id, `${n.type}|${JSON.stringify(n.values ?? {})}`]));
      // A node depends on time if it or anything upstream does.
      timeful = new Set();
      const byId = new Map(g.nodes.map(n => [n.id, n]));
      const memo = new Map();
      const usesTime = (id, seen = new Set()) => {
        if (memo.has(id)) return memo.get(id);
        if (seen.has(id)) return false;
        seen.add(id);
        const n = byId.get(id);
        const t = !!n && (!!BY_TYPE.get(n.type)?.time || g.edges.some(e => e.to === id && usesTime(e.from, seen)));
        memo.set(id, t);
        return t;
      };
      for (const n of g.nodes) if (usesTime(n.id)) timeful.add(n.id);
      // Nodes on a loop never run (the editor refuses loops; this guards hand-edited files).
      looped = new Set(g.nodes.filter(n => g.edges.some(e => e.to === n.id && wouldCycle(g, e.from, n.id))).map(n => n.id));
      for (const id of cache.keys()) if (!byId.has(id)) cache.delete(id);
    }

    function run(graphOrJson, env) {
      if (graphOrJson !== source) {
        source = graphOrJson;
        let g;
        try {
          g = typeof graphOrJson === 'string' ? JSON.parse(graphOrJson || '{"nodes":[],"edges":[]}') : graphOrJson;
        } catch {
          g = { nodes: [], edges: [] };
        }
        prepare({ nodes: g.nodes ?? [], edges: g.edges ?? [] });
      }
      ran = 0;
      const info = {};
      const byId = new Map(graph.nodes.map(n => [n.id, n]));
      const visiting = new Set();

      function evalNode(id) {
        const node = byId.get(id);
        const def = node && BY_TYPE.get(node.type);
        if (!def) {
          if (node) info[id] = { error: `Unknown node type ${node.type}.` };
          return { out: {}, version: 0 };
        }
        if (looped.has(id) || visiting.has(id)) {
          info[id] = { error: 'This node is part of a loop: one of its inputs depends on its own result.' };
          return { out: {}, version: 0 };
        }
        visiting.add(id);
        const values = {};
        const parts = [sig.get(id)];
        for (const input of def.inputs) {
          const e = incoming.get(`${id}:${input.key}`);
          if (e && byId.has(e.from)) {
            const up = evalNode(e.from);
            const v = up.out[e.fromPort];
            values[input.key] = v === undefined ? input.value : v;
            parts.push(`${e.from}@${up.version}`);
          } else {
            const own = node.values?.[input.key];
            values[input.key] = own === undefined ? input.value : own;
          }
        }
        visiting.delete(id);
        if (timeful.has(id)) parts.push(`f${env.frame}`);
        const key = parts.join('/');
        const hit = cache.get(id);
        if (hit && hit.key === key) {
          if (hit.info) info[id] = hit.info;
          return hit;
        }
        let out;
        try {
          out = def.run(values, env) ?? {};
          const n = out.shapes?.length ?? out.points?.length;
          info[id] = n === undefined ? { value: typeof out.value === 'number' ? out.value : undefined } : { count: n };
        } catch (err) {
          out = Object.fromEntries(def.outputs.map(o => [o.key, o.type === 'number' ? 0 : []]));
          info[id] = { error: err instanceof Error ? err.message : String(err) };
        }
        ran++;
        const entry = { key, out, version: (hit?.version ?? 0) + 1, info: info[id] };
        cache.set(id, entry);
        return entry;
      }

      const sink = graph.nodes.find(n => n.type === 'output');
      if (!sink) return { output: null, info, ran };
      const result = evalNode(sink.id);
      const n = byId.get(sink.id);
      const v = id => n.values?.[id] ?? BY_TYPE.get('output').inputs.find(i => i.key === id).value;
      return { output: { shapes: result.out.shapes ?? [], background: v('background'), clear: v('clear'), stroke: v('stroke'), width: v('width') }, info, ran };
    }
    return { run };
  }

  // ---- drawing ----------------------------------------------------------------------------------
  /** Draws a run's output: background, then shapes in order, batching runs of the same style. */
  function draw(ctx, result, width, height) {
    const o = result?.output;
    if (!o) {
      ctx.clearRect(0, 0, width, height);
      return;
    }
    if (o.clear) {
      ctx.fillStyle = o.background;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const list = o.shapes;
    let i = 0;
    while (i < list.length) {
      const st = list[i].style;
      const stroke = st ? st.stroke : o.stroke, fill = st ? st.fill : null, w = st ? st.width : o.width;
      ctx.beginPath();
      let j = i;
      for (; j < list.length && list[j].style === st; j++) {
        const s = list[j];
        if (s.path.length) geo.trace(ctx, s.path, s.closed);
      }
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill('evenodd');
      }
      if (stroke && w > 0) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = w;
        ctx.stroke();
      }
      i = j;
    }
  }

  let lastReport = '';
  /** Sends node results to the editor when they change (a no-op outside the app). */
  function report(result) {
    const send = globalThis.__reportNodes;
    if (typeof send !== 'function') return;
    const s = JSON.stringify(result.info);
    if (s === lastReport) return;
    lastReport = s;
    send(result.info);
  }

  return { TYPES, BY_TYPE, fits, wouldCycle, librariesOf, runner, draw, report };
}

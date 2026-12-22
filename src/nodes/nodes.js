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
  // The noise the noise nodes read: geo.noise for layers made before FastNoiseLite (their pictures
  // stay exactly as they were), FastNoiseLite for new ones (runner({ noise: 2 })). Set per run.
  let noise3 = geo.noise;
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
          .flowLines((x, y) => noise3(x * v.scale, y * v.scale, v.z) * v.turn * Math.PI, v.seeds, { step: 2, steps: Math.min(5000, v.length / 2), gap: Math.max(0, v.gap) })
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
        return { shapes: geo.contours((x, y) => noise3(x * v.scale, y * v.scale, v.z), v.width, v.height, Math.max(2, v.resolution), levels).map(l => shape(l, false)) };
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
        shapes: each(v.shapes, p => p.map(([x, y]) => [x + noise3(x * v.scale, y * v.scale, v.z) * v.amount, y + noise3(x * v.scale + 31.7, y * v.scale - 12.3, v.z) * v.amount])),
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
      run: v => ({ value: noise3(v.x, v.y, v.z) * v.amount }),
    },
    // ---- Output
    {
      type: 'output', label: 'Output', category: 'Output', help: 'What the layer draws. Unstyled shapes get these colours.', sink: true,
      inputs: [shapesIn(), { key: 'background', type: 'color', value: '#070707' }, { key: 'clear', type: 'bool', value: true, label: 'Fill background' }, { key: 'stroke', type: 'color', value: '#f5f5f5', label: 'Default stroke' }, num('width', 1.5, { min: 0, step: 0.25, label: 'Default width' })],
      outputs: [],
      run: v => ({ shapes: v.shapes }),
    },
    {
      type: 'viewer', label: 'Viewer', category: 'Output', help: 'Shows its shapes on the canvas in place of the Output while it is on, to check one step. Turn it off (or bypass it) before exporting.', sink: true,
      inputs: [shapesIn(), { key: 'on', type: 'bool', value: true, label: 'On canvas' }],
      outputs: [],
      run: v => ({ shapes: v.shapes }),
    },
  ];
  // The Code node: its ports come from its code (worked out in the app, saved on the node as `ports`),
  // and its run() is the code itself, compiled once per version of the code.
  TYPES.push({
    type: 'code', label: 'Code', category: 'Code', help: 'A node you write in JavaScript: its params become sliders, its inputs ports, and run() makes its outputs.',
    inputs: [], outputs: [], run: () => ({}),
  });
  const BY_TYPE = new Map(TYPES.map(t => [t.type, t]));

  /** What Code nodes see besides their inputs: geo, and the helpers the built-in nodes use. */
  const CODE_GLOBALS = { geo, shape, each, flat, allPoints, box, DEG, MATH, W, H };
  const compiled = new Map(); // runnable -> run function, or an Error
  const codeDefs = new Map(); // node id -> { key, def }

  /** A Code node's run() from its runnable code (exports removed, params blanked out). */
  function compile(runnable) {
    if (compiled.has(runnable)) return compiled.get(runnable);
    let out;
    try {
      const names = Object.keys(CODE_GLOBALS);
      const make = new Function(...names, `${runnable}\n;return typeof run === 'function' ? run : undefined;`);
      out = make(...names.map(k => CODE_GLOBALS[k])) ?? new Error('Define run: export function run(inputs, { t, frame, width, height }) { return { shapes }; }');
    } catch (err) {
      out = err instanceof Error ? err : new Error(String(err));
    }
    if (compiled.size > 200) compiled.clear();
    compiled.set(runnable, out);
    return out;
  }

  /** The line in the node's own code an error points at (new Function adds two lines before it). */
  function lineOf(err) {
    const m = /<anonymous>:(\d+):(\d+)/.exec(err?.stack ?? '');
    return m ? Number(m[1]) - 2 : undefined;
  }

  /** Accepts what code tends to return: shapes as { path, closed } or plain arrays of points. */
  function normalize(type, v) {
    if (type === 'number') return typeof v === 'number' && Number.isFinite(v) ? v : 0;
    if (!Array.isArray(v)) return [];
    if (type === 'points') return v.filter(q => Array.isArray(q) && q.length >= 2);
    if (v.length && typeof v[0]?.[0] === 'number') return [{ path: v, closed: false }]; // one path
    return v.flatMap(s => (Array.isArray(s) ? [{ path: s, closed: false }] : s && Array.isArray(s.path) ? [s] : []));
  }

  /** A node's type: its built-in type, or for a Code node one made from its code. */
  function typeOf(node) {
    if (node.type !== 'code') return BY_TYPE.get(node.type);
    const ports = node.ports ?? { inputs: [], outputs: [] };
    const key = `${node.label ?? ''}\u0000${node.runnable ?? ''}\u0000${JSON.stringify(ports)}`;
    const hit = codeDefs.get(node.id);
    if (hit && hit.key === key) return hit.def;
    const fn = node.runnable ? compile(node.runnable) : new Error('This Code node has no code yet.');
    const def = {
      ...BY_TYPE.get('code'),
      label: node.label?.trim() || 'Code',
      inputs: ports.inputs,
      outputs: ports.outputs,
      // Code that reads the time (t or frame) runs every frame; other code only when its inputs change.
      time: /\b(t|frame)\b/.test(node.runnable ?? ''),
      run: (v, env) => {
        if (fn instanceof Error) throw fn;
        let out;
        // What it prints is labelled with the node's name in the app's console.
        globalThis.__logSource = node.label?.trim() || 'Code';
        try {
          out = fn(v, env);
        } catch (err) {
          const line = lineOf(err);
          throw new Error(`${line ? `Line ${line}: ` : ''}${err instanceof Error ? err.message : String(err)}`);
        } finally {
          globalThis.__logSource = undefined;
        }
        const o = ports.outputs;
        if (o.length === 1 && (out === null || typeof out !== 'object' || Array.isArray(out))) out = { [o[0].key]: out };
        return Object.fromEntries(o.map(p => [p.key, normalize(p.type, out?.[p.key])]));
      },
    };
    codeDefs.set(node.id, { key, def });
    return def;
  }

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
  const librariesOf = graph => [...new Set(graph.nodes.flatMap(n => typeOf(n)?.libraries ?? []))];

  // ---- running ----------------------------------------------------------------------------------
  /**
   * A runner keeps each node's last result. run() evaluates what the Output node needs, recomputing
   * a node only when its values, an upstream result or (for time nodes) the frame changed.
   */
  /**
   * `noise`: see noise3 above. `shuffle`: a seed that permutes the order inputs are evaluated in (the
   * evaluator's order check: results must not depend on it).
   */
  function runner({ noise = 1, shuffle = null } = {}) {
    let fnl3 = null;
    const noiseFn = () => {
      if (noise !== 2) return geo.noise;
      if (!fnl3) {
        const f = geo.fnl(geo.seed);
        fnl3 = (x, y = 0, z = 0) => f.GetNoise(x, y, z);
      }
      return fnl3;
    };
    let source = null, graph = null, incoming = new Map(), sig = new Map(), timeful = new Set(), looped = new Set(), exposedBy = new Map();
    const cache = new Map(); // id -> { key, out, version }
    let ran = 0;
    // Each node's version: bumped when the node changes. A node object seen before (a structured
    // graph keeps unchanged nodes as the same objects) is not looked at again; a new object is
    // compared by its contents once, so an edit that changes nothing keeps the version.
    const known = new Map(); // id -> { node, text, version }
    let versions = 0;
    const versionOf = n => {
      const was = known.get(n.id);
      if (was && was.node === n) return was.version;
      const text = `${n.type}|${n.bypass ? 'b|' : ''}${JSON.stringify(n.values ?? {})}${n.type === 'code' ? `|${n.runnable ?? ''}|${JSON.stringify(n.ports ?? null)}` : ''}`;
      const version = was && was.text === text ? was.version : ++versions;
      known.set(n.id, { node: n, text, version });
      return version;
    };
    let pick = 0x2545f491 ^ (shuffle ?? 0);
    const order = n => {
      const idx = Array.from({ length: n }, (_, i) => i);
      if (shuffle === null) return idx;
      for (let i = n - 1; i > 0; i--) {
        pick = (Math.imul(pick ^ (pick >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
        const j = (pick >>> 0) % (i + 1);
        [idx[i], idx[j]] = [idx[j], idx[i]];
      }
      return idx;
    };

    function prepare(g) {
      graph = g;
      incoming = new Map();
      for (const e of g.edges) incoming.set(`${e.to}:${e.toPort}`, e);
      // Exposed inputs take their value from the layer's parameter of the same key.
      exposedBy = new Map((g.exposed ?? []).map(x => [`${x.node}:${x.input}`, x.key]));
      sig = new Map(g.nodes.map(n => [n.id, `v${versionOf(n)}`]));
      for (const id of known.keys()) if (!g.nodes.some(n => n.id === id)) known.delete(id);
      // A node depends on time if it or anything upstream does.
      timeful = new Set();
      const byId = new Map(g.nodes.map(n => [n.id, n]));
      const memo = new Map();
      const usesTime = (id, seen = new Set()) => {
        if (memo.has(id)) return memo.get(id);
        if (seen.has(id)) return false;
        seen.add(id);
        const n = byId.get(id);
        const t = !!n && (!!typeOf(n)?.time || g.edges.some(e => e.to === id && usesTime(e.from, seen)));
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
        prepare({ nodes: g.nodes ?? [], edges: g.edges ?? [], exposed: g.exposed ?? [] });
      }
      ran = 0;
      const info = {};
      const changed = new Set(); // nodes whose result is new this run: their wires light up
      const byId = new Map(graph.nodes.map(n => [n.id, n]));
      const visiting = new Set();

      function evalNode(id) {
        const node = byId.get(id);
        const def = node && typeOf(node);
        if (!def) {
          if (node) info[id] = { error: `Unknown node type ${node.type}.` };
          return { out: {}, version: 0 };
        }
        if (looped.has(id) || visiting.has(id)) {
          info[id] = { error: 'This node is part of a loop: one of its inputs depends on its own result.' };
          return { out: {}, version: 0 };
        }
        visiting.add(id);
        const got = Array.from({ length: def.inputs.length });
        for (const k of order(def.inputs.length)) {
          const input = def.inputs[k];
          const e = incoming.get(`${id}:${input.key}`);
          if (e && byId.has(e.from)) {
            const up = evalNode(e.from);
            const v = up.out[e.fromPort];
            got[k] = [v === undefined ? input.value : v, `${e.from}@${up.version}`];
          } else {
            const param = exposedBy.get(`${id}:${input.key}`);
            const fromLayer = param !== undefined ? env.params?.[param] : undefined;
            if (fromLayer !== undefined) got[k] = [fromLayer, `${input.key}=${JSON.stringify(fromLayer)}`];
            else {
              const own = node.values?.[input.key];
              got[k] = [own === undefined ? input.value : own, null];
            }
          }
        }
        // Values and the cache key in the inputs' own order, whatever order they were evaluated in.
        const values = {};
        const parts = [sig.get(id)];
        def.inputs.forEach((input, k) => {
          values[input.key] = got[k][0];
          if (got[k][1] !== null) parts.push(got[k][1]);
        });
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
          noise3 = noiseFn();
          // A bypassed node passes its first input of each output's type straight through.
          out = node.bypass ? passThrough(def, values) : (def.run(values, env) ?? {});
          const n = out.shapes?.length ?? out.points?.length;
          info[id] = n === undefined ? { value: typeof out.value === 'number' ? out.value : undefined } : { count: n };
          if (node.bypass) info[id].bypassed = true;
        } catch (err) {
          out = Object.fromEntries(def.outputs.map(o => [o.key, o.type === 'number' ? 0 : []]));
          info[id] = { error: err instanceof Error ? err.message : String(err) };
        }
        ran++;
        changed.add(id);
        const entry = { key, out, version: (hit?.version ?? 0) + 1, info: info[id] };
        cache.set(id, entry);
        return entry;
      }

      const sink = graph.nodes.find(n => n.type === 'output');
      // A Viewer that is on (and not bypassed) takes the Output's place on the canvas.
      const viewer = graph.nodes.find(n => n.type === 'viewer' && !n.bypass && (n.values?.on ?? true) !== false);
      const result = sink ? evalNode(sink.id) : null;
      const shown = viewer ? evalNode(viewer.id) : result;
      // Nodes with their preview on run too, wherever they are, so their thumbnails stay current.
      const previews = [];
      for (const n of graph.nodes) {
        if (!n.preview) continue;
        const d = typeOf(n);
        const port = d?.outputs[0];
        if (!port || (port.type !== 'shapes' && port.type !== 'points')) continue;
        const e = evalNode(n.id);
        previews.push({ id: n.id, version: e.version, type: port.type, data: e.out[port.key] ?? [] });
      }
      if (!shown) return { output: null, info, ran, changed: [...changed], previews, viewing: null };
      const n = sink ? byId.get(sink.id) : null;
      const v = id => n?.values?.[id] ?? BY_TYPE.get('output').inputs.find(i => i.key === id).value;
      return { output: { shapes: shown.out.shapes ?? [], background: v('background'), clear: v('clear'), stroke: v('stroke'), width: v('width') }, info, ran, changed: [...changed], previews, viewing: viewer ? viewer.id : null };
    }
    return { run };
  }

  /** A bypassed node's outputs: its first input of the same type, or nothing. */
  function passThrough(def, values) {
    const out = {};
    for (const o of def.outputs) {
      const from = def.inputs.find(i => i.type === o.type);
      out[o.key] = from ? values[from.key] : o.type === 'number' ? 0 : [];
    }
    return out;
  }

  // ---- drawing ----------------------------------------------------------------------------------
  /** Draws a run's output: background, then shapes in order, batching runs of the same style. */
  /** Points per canvas path when drawing the Output; far below where Chrome stops drawing. */
  const DRAW_CHUNK = 200_000;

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
      // Chrome silently draws nothing for one path of several million points: stroke in chunks,
      // split between shapes (never inside one), so even-odd fills within a shape are unchanged.
      let points = 0;
      for (; j < list.length && list[j].style === st && (j === i || points < DRAW_CHUNK); j++) {
        const s = list[j];
        if (s.path.length) geo.trace(ctx, s.path, s.closed);
        points += s.path.length;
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

  // ---- reporting to the editor ------------------------------------------------------------------
  const PREVIEW_W = 368, PREVIEW_H = 144; // 184 × 72 at 2x
  const PREVIEW_MS = 100; // a preview that changes every frame redraws at most 10 times a second
  let lastReport = '', lastSent = 0;
  const previewAt = new Map(); // id -> { version, at }

  /** A node's result drawn small: fitted to its own bounds, so a tiny shape still reads. */
  function previewOf(p) {
    const c = new OffscreenCanvas(PREVIEW_W, PREVIEW_H);
    const ctx = c.getContext('2d');
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const paths = p.type === 'points' ? [p.data] : p.data.map(s => s.path);
    for (const path of paths) for (const q of path) {
      if (q[0] < x0) x0 = q[0];
      if (q[0] > x1) x1 = q[0];
      if (q[1] < y0) y0 = q[1];
      if (q[1] > y1) y1 = q[1];
    }
    if (x0 <= x1) {
      const pad = 12, w = Math.max(x1 - x0, 1), h = Math.max(y1 - y0, 1);
      const k = Math.min((PREVIEW_W - pad * 2) / w, (PREVIEW_H - pad * 2) / h);
      ctx.translate(PREVIEW_W / 2, PREVIEW_H / 2);
      ctx.scale(k, k);
      ctx.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
      ctx.fillStyle = ctx.strokeStyle = '#f5f5f5';
      ctx.lineWidth = 1.5 / k;
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.beginPath();
      if (p.type === 'points') {
        // Dots shrink as points crowd, so a dense field reads as texture, not a solid block.
        const shown = p.data.length > 20000 ? p.data.filter((_, i) => i % Math.ceil(p.data.length / 20000) === 0) : p.data;
        const r = Math.max(0.5, Math.min(1.5, 1.5 * Math.sqrt(400 / Math.max(1, shown.length)))) / k;
        for (const q of shown) ctx.rect(q[0] - r, q[1] - r, r * 2, r * 2);
        ctx.fill();
      } else {
        for (const s of p.data) if (s.path.length) geo.trace(ctx, s.path, s.closed);
        ctx.stroke();
      }
    }
    return c.transferToImageBitmap();
  }

  /**
   * Sends node results to the editor (a no-op outside the app): counts, values and errors when they
   * change, the nodes that ran (their wires light up; resent while that goes on so it stays lit) and
   * new previews.
   */
  function report(result) {
    const send = globalThis.__reportNodes;
    if (typeof send !== 'function') return;
    const now = Date.now();
    const previews = {};
    let any = false;
    for (const p of result.previews ?? []) {
      const last = previewAt.get(p.id);
      if (last && (last.version === p.version || now - last.at < PREVIEW_MS)) continue;
      previewAt.set(p.id, { version: p.version, at: now });
      previews[p.id] = previewOf(p);
      any = true;
    }
    const changed = result.changed ?? [];
    const s = JSON.stringify([result.info, changed, result.viewing ?? null]);
    if (!any && s === lastReport && !(changed.length && now - lastSent > 150)) return;
    lastReport = s;
    lastSent = now;
    send(result.info, { changed, viewing: result.viewing ?? null, previews: any ? previews : undefined });
  }

  return { TYPES, BY_TYPE, typeOf, fits, wouldCycle, librariesOf, runner, draw, report, previewOf };
}

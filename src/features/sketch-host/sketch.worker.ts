/// <reference lib="webworker" />
// Sketch worker: runs one unmodified guest library (p5) and one user sketch on an OffscreenCanvas.
// A classic worker on purpose: p5 global mode and user code need sloppy global scope and importScripts.
// No import or export statements at all: even a type import leaves `export {}` behind, which a
// classic worker cannot parse. Types come in through inline import() type references instead.
type HostToWorker = import('./protocol').HostToWorker;
type WorkerToHost = import('./protocol').WorkerToHost;
type NodeInfo = import('./protocol').NodeInfo;
type NodeReport = import('./protocol').NodeReport;

// Everything lives in this closure: the global scope belongs to p5 global mode and the user's sketch,
// so a sketch that declares `function init()` or `step` never collides with the worker's own names.
(() => {

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the shim decorates globals with untyped DOM look-alikes
const g = self as any;
const post = (m: WorkerToHost, transfer: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(m, transfer);

// ---- 1. Time and randomness belong to the host ------------------------------------------------
// The real clock, kept for the worker's own heartbeat before the sketch's clock replaces it.
const realNow = performance.now.bind(performance);
let T = 0; // document time in ms, advanced only by the host
const EPOCH = Date.UTC(2026, 0, 1);
performance.now = () => T;
Date.now = () => EPOCH + T;
let rngState = 1;
Math.random = () => {
  // mulberry32: seeded, so Math.random in a sketch repeats run to run
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// p5 never runs its own loop here (noLoop + host-driven redraw); a stray rAF resolves on the next task.
g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(T), 0);
g.cancelAnimationFrame = (id: number) => clearTimeout(id);

// p5 2.x fetches error-message translations for the browser language when it loads (./en-US.json,
// then jsdelivr). Its English messages are built in: answer those requests here, with no network.
const realFetch = fetch.bind(self);
const TRANSLATION = /^\.\/[a-z]{2,3}(-[A-Za-z]{2,4})?\.json$|\/npm\/p5@[^/]+\/translations\/[^/]+\/extracted\.json$/;
g.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return TRANSLATION.test(url) ? Promise.resolve(new Response('{}', { headers: { 'content-type': 'application/json' } })) : realFetch(input, init);
};

// ---- 2a. Deterministic 2D canvases -----------------------------------------------------------
// A GPU-backed 2D canvas resolves accumulated, antialiased drawing at flush points, and where those
// fall depends on how often we copy the canvas out. The same sketch then gives slightly different
// pixels at frame N depending on how frames were batched, so a seek would not match playback.
// willReadFrequently keeps 2D canvases in software, where the result depends only on what was drawn.
//
// GPU mode keeps the canvas on the GPU (much faster for heavy drawing) and makes the flush points
// fixed instead: every frame is resolved (createImageBitmap) before the next one starts, so the
// pixels no longer depend on batching. The host picks the mode per layer (raster.ts).
let GPU_2D = true;
const canvases2d = new Set<OffscreenCanvas>();
function deterministicCanvas(w: number, h: number): OffscreenCanvas {
  const c = new OffscreenCanvas(w, h);
  const getContext = c.getContext.bind(c) as (id: string, o?: object) => unknown;
  (c as unknown as { getContext: typeof getContext }).getContext = (id: string, o?: object) => {
    if (id !== '2d') return getContext(id, o);
    canvases2d.add(c);
    const ctx = getContext(id, GPU_2D ? o : { ...o, willReadFrequently: true });
    if (RECORD && ctx && !recordings.has(c)) record(c, ctx as OffscreenCanvasRenderingContext2D);
    return ctx;
  };
  return c;
}

/** Resolve every 2D canvas's pending GPU work now, so the next frame starts from settled pixels. */
async function flush2d() {
  // A Pixi layer's WebGL canvas is resolved every frame too, for the same reason.
  if (runtime === 'pixi' && cv) (await createImageBitmap(cv)).close();
  if (!GPU_2D) return;
  for (const c of canvases2d) {
    if (c.width === 0 || c.height === 0) continue;
    (await createImageBitmap(c)).close();
  }
}

// ---- 2b. Vector recording, for SVG export ----------------------------------------------------
// With `record` on, every 2D context also writes what it draws as SVG elements, in canvas pixels.
// Paths and text become vectors; images, clipping and gradients cannot, and are listed in a note.
// A clear or an opaque fill over the whole canvas starts the drawing again, so a sketch that clears
// every frame yields that frame, and one that never clears yields everything since it started.
let RECORD = false;
const MAX_ITEMS = 400_000;
type Mat = { a: number; b: number; c: number; d: number; e: number; f: number };
type Op = [string, number[]];
interface Recording {
  items: string[];
  path: string[];
  notes: Set<string>;
  truncated: boolean;
}
const recordings = new Map<OffscreenCanvas, Recording>();
const r2 = (v: number) => Math.round(v * 100) / 100;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const P = (m: Mat, x: number, y: number) => `${r2(m.a * x + m.c * y + m.e)} ${r2(m.b * x + m.d * y + m.f)}`;

/** An elliptical arc as cubic Béziers, following the canvas rules for the sweep. */
function arcD(m: Mat, x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw: boolean, joined: boolean): string {
  const TAU = Math.PI * 2;
  let sweep: number;
  if (!ccw && a1 - a0 >= TAU) sweep = TAU;
  else if (ccw && a0 - a1 >= TAU) sweep = -TAU;
  else if (!ccw) sweep = (((a1 - a0) % TAU) + TAU) % TAU;
  else sweep = -((((a0 - a1) % TAU) + TAU) % TAU);
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const at = (a: number, s = 1, dx = 0, dy = 0) => {
    const ux = Math.cos(a) * s + dx, uy = Math.sin(a) * s + dy;
    const px = ux * rx, py = uy * ry;
    return P(m, x + px * cr - py * sr, y + px * sr + py * cr);
  };
  let d = `${joined ? 'L' : 'M'}${at(a0)}`;
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const step = sweep / n;
  const k = (4 / 3) * Math.tan(step / 4);
  for (let i = 0; i < n; i++) {
    const s = a0 + i * step, e = s + step;
    const c1 = `${at(s, 1, -Math.sin(s) * k, Math.cos(s) * k)}`;
    const c2 = `${at(e, 1, Math.sin(e) * k, -Math.cos(e) * k)}`;
    d += `C${c1} ${c2} ${at(e)}`;
  }
  return d;
}

/** One path command as SVG path data under matrix m. `joined`: the path already has a current point. */
function opD(m: Mat, [op, a]: Op, joined: boolean, notes: Set<string>): string {
  switch (op) {
    case 'moveTo': return `M${P(m, a[0]!, a[1]!)}`;
    case 'lineTo': return `L${P(m, a[0]!, a[1]!)}`;
    case 'bezierCurveTo': return `C${P(m, a[0]!, a[1]!)} ${P(m, a[2]!, a[3]!)} ${P(m, a[4]!, a[5]!)}`;
    case 'quadraticCurveTo': return `Q${P(m, a[0]!, a[1]!)} ${P(m, a[2]!, a[3]!)}`;
    case 'closePath': return 'Z';
    case 'rect':
    case 'roundRect': {
      if (op === 'roundRect') notes.add('rounded rectangle corners (drawn square)');
      const [x, y, w, h] = a as [number, number, number, number];
      return `M${P(m, x, y)}L${P(m, x + w, y)}L${P(m, x + w, y + h)}L${P(m, x, y + h)}Z`;
    }
    case 'arc': return arcD(m, a[0]!, a[1]!, a[2]!, a[2]!, 0, a[3]!, a[4]!, !!a[5], joined);
    case 'ellipse': return arcD(m, a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, a[5]!, a[6]!, !!a[7], joined);
    case 'arcTo':
      notes.add('arcTo corners (drawn sharp)');
      return `${joined ? 'L' : 'M'}${P(m, a[0]!, a[1]!)}`;
    default: return '';
  }
}

/** Path data whose every subpath is a single straight segment: no area to fill. */
const FLAT = /^(M[-\d. ]+L[-\d. ]+)+$/;

const PATH_OPS = ['moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'closePath', 'rect', 'roundRect', 'arc', 'ellipse', 'arcTo'];

/** Path2D that remembers its commands, so p5 2.x shapes (built as Path2D) can be recorded. */
function recordPath2D() {
  const Base = g.Path2D as typeof Path2D;
  class RecordedPath2D extends Base {
    ops: Op[] | null = [];
    constructor(from?: Path2D | string) {
      super(from as Path2D);
      if (typeof from === 'string') this.ops = null;
      else if (from) this.ops = (from as RecordedPath2D).ops ? [...(from as RecordedPath2D).ops!] : null;
    }
    addPath(p: Path2D, t?: DOMMatrix2DInit) {
      super.addPath(p, t);
      const o = (p as RecordedPath2D).ops;
      if (!this.ops) return;
      if (!o || (t && (t.a !== 1 || t.b || t.c || t.d !== 1 || t.e || t.f))) this.ops = null;
      else this.ops.push(...o);
    }
  }
  for (const name of PATH_OPS) {
    const base = (Base.prototype as unknown as Record<string, (...a: unknown[]) => void>)[name]!;
    (RecordedPath2D.prototype as unknown as Record<string, unknown>)[name] = function (this: RecordedPath2D, ...a: number[]) {
      base.apply(this, a);
      this.ops?.push([name, a.map(v => (typeof v === 'number' ? v : 0))]);
    };
  }
  g.Path2D = RecordedPath2D;
}

function record(c: OffscreenCanvas, ctx: OffscreenCanvasRenderingContext2D) {
  const rec: Recording = { items: [], path: [], notes: new Set(), truncated: false };
  recordings.set(c, rec);
  const proto = Object.getPrototypeOf(ctx) as Record<string, (...a: unknown[]) => unknown>;
  const self_ = ctx as unknown as Record<string, unknown>;
  const mat = () => ctx.getTransform() as Mat;
  const push = (s: string) => {
    if (rec.items.length >= MAX_ITEMS) rec.truncated = true;
    else rec.items.push(s);
  };
  const paint = (style: unknown): [string, number] => {
    if (typeof style !== 'string') {
      rec.notes.add('gradients and patterns (drawn grey)');
      return ['#808080', 1];
    }
    const m = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(style);
    return m ? [`rgb(${m[1]},${m[2]},${m[3]})`, Number(m[4])] : [style, 1];
  };
  const extra = () => {
    const op = ctx.globalCompositeOperation;
    if (op === 'source-over') return '';
    const css = op === 'lighter' ? 'plus-lighter' : ['multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'].includes(op) ? op : null;
    if (!css) {
      rec.notes.add(`the ${op} composite mode`);
      return '';
    }
    return ` style="mix-blend-mode:${css}"`;
  };
  const opacity = (attr: string, a: number) => (a < 1 ? ` ${attr}="${Math.round(a * 1000) / 1000}"` : '');
  const fillEl = (d: string, rule?: unknown) => {
    // Lines with no area (p5 fills its line paths too) fill nothing: leave them out.
    if (!d || FLAT.test(d)) return;
    const [col, a] = paint(ctx.fillStyle);
    push(`<path d="${d}" fill="${esc(col)}"${opacity('fill-opacity', a * ctx.globalAlpha)}${rule === 'evenodd' ? ' fill-rule="evenodd"' : ''}${extra()}/>`);
  };
  const strokeEl = (d: string) => {
    if (!d) return;
    const m = mat();
    const k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
    const [col, a] = paint(ctx.strokeStyle);
    const dash = ctx.getLineDash();
    push(
      `<path d="${d}" fill="none" stroke="${esc(col)}" stroke-width="${r2(ctx.lineWidth * k)}"${opacity('stroke-opacity', a * ctx.globalAlpha)}` +
        `${ctx.lineCap !== 'butt' ? ` stroke-linecap="${ctx.lineCap}"` : ''}${ctx.lineJoin !== 'miter' ? ` stroke-linejoin="${ctx.lineJoin}"` : ''}` +
        `${dash.length ? ` stroke-dasharray="${dash.map(v => r2(v * k)).join(' ')}"${ctx.lineDashOffset ? ` stroke-dashoffset="${r2(ctx.lineDashOffset * k)}"` : ''}` : ''}${extra()}/>`,
    );
  };
  const pathOf = (p: unknown): string | null => {
    const ops = (p as { ops?: Op[] | null }).ops;
    if (!ops) {
      rec.notes.add('Path2D shapes made from SVG strings');
      return null;
    }
    const m = mat();
    let d = '';
    for (const o of ops) d += opD(m, o, d.length > 0, rec.notes);
    return d;
  };
  /** Whether rect x, y, w, h covers the whole canvas under the current transform. */
  const covers = (x: number, y: number, w: number, h: number) => {
    const m = mat();
    if (Math.abs(m.b) > 1e-9 || Math.abs(m.c) > 1e-9) return false;
    const x0 = Math.min(m.a * x + m.e, m.a * (x + w) + m.e), x1 = Math.max(m.a * x + m.e, m.a * (x + w) + m.e);
    const y0 = Math.min(m.d * y + m.f, m.d * (y + h) + m.f), y1 = Math.max(m.d * y + m.f, m.d * (y + h) + m.f);
    return x0 <= 0.5 && y0 <= 0.5 && x1 >= c.width - 0.5 && y1 >= c.height - 0.5;
  };
  const wrap = (name: string, fn: (...a: never[]) => void) => {
    const base = proto[name]!;
    self_[name] = function (...a: unknown[]) {
      (fn as (...a: unknown[]) => void)(...a);
      return base.apply(ctx, a);
    };
  };
  wrap('beginPath', () => (rec.path = []));
  for (const name of PATH_OPS) wrap(name, (...a: number[]) => rec.path.push(opD(mat(), [name, a], rec.path.length > 0, rec.notes)));
  wrap('fill', (a?: unknown, b?: unknown) => {
    if (a && typeof a === 'object') {
      const d = pathOf(a);
      if (d !== null) fillEl(d, b);
    } else fillEl(rec.path.join(''), a);
  });
  wrap('stroke', (a?: unknown) => {
    if (a && typeof a === 'object') {
      const d = pathOf(a);
      if (d !== null) strokeEl(d);
    } else strokeEl(rec.path.join(''));
  });
  const rectD = (x: number, y: number, w: number, h: number) => opD(mat(), ['rect', [x, y, w, h]], false, rec.notes);
  wrap('fillRect', (x: number, y: number, w: number, h: number) => {
    const [, a] = paint(ctx.fillStyle);
    if (covers(x, y, w, h) && a * ctx.globalAlpha >= 1 && ctx.globalCompositeOperation === 'source-over') {
      rec.items = [];
      rec.truncated = false;
    }
    fillEl(rectD(x, y, w, h));
  });
  wrap('strokeRect', (x: number, y: number, w: number, h: number) => strokeEl(rectD(x, y, w, h)));
  wrap('clearRect', (x: number, y: number, w: number, h: number) => {
    if (covers(x, y, w, h)) {
      rec.items = [];
      rec.truncated = false;
    } else rec.notes.add('partial clears');
  });
  const text = (kind: 'fill' | 'stroke') => (s: unknown, x: number, y: number) => {
    const m = mat();
    const anchor = { center: 'middle', right: 'end', end: 'end' }[ctx.textAlign as string] ?? '';
    const base = { top: 'text-before-edge', middle: 'central', bottom: 'text-after-edge', hanging: 'hanging' }[ctx.textBaseline as string] ?? '';
    const [col, a] = paint(kind === 'fill' ? ctx.fillStyle : ctx.strokeStyle);
    const look = kind === 'fill' ? `fill="${esc(col)}"${opacity('fill-opacity', a * ctx.globalAlpha)}` : `fill="none" stroke="${esc(col)}" stroke-width="${r2(ctx.lineWidth)}"${opacity('stroke-opacity', a * ctx.globalAlpha)}`;
    push(
      `<text transform="matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map(r2).join(' ')})" x="${r2(x)}" y="${r2(y)}" style="font:${esc(ctx.font)}"${anchor ? ` text-anchor="${anchor}"` : ''}${base ? ` dominant-baseline="${base}"` : ''} ${look}${extra()}>${esc(String(s))}</text>`,
    );
  };
  wrap('fillText', text('fill'));
  wrap('strokeText', text('stroke'));
  wrap('drawImage', () => rec.notes.add('images and other canvases'));
  wrap('putImageData', () => rec.notes.add('pixel edits'));
  wrap('clip', () => rec.notes.add('clipping (shapes drawn unclipped)'));
}

/** The main canvas's recording as one SVG document, sized in sketch units. */
function svgOf(): { svg: string | null; notes: string[]; truncated: boolean } {
  const c = canvas();
  const rec = c ? recordings.get(c) : undefined;
  if (!c || !rec) {
    const why = runtime === 'pixi' ? 'PixiJS draws with WebGL' : c && !canvases2d.has(c) ? 'it draws with WebGL' : 'it drew nothing';
    return { svg: null, notes: [why], truncated: false };
  }
  const w = c.width / density, h = c.height / density;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${c.width} ${c.height}">${rec.items.join('')}</svg>`;
  return { svg, notes: [...rec.notes], truncated: rec.truncated };
}

// ---- 2. Minimal DOM so p5 1.x and 2.x load in a worker (from research spike P2) ---------------
(() => {
  const noop = () => {};
  const events = { addEventListener: noop, removeEventListener: noop, dispatchEvent: () => true };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const decorate = (el: any, tag: string) => {
    el.tagName = tag.toUpperCase();
    el.nodeName = el.tagName;
    el.style = {};
    el.dataset = {};
    el.id = '';
    const set = new Set<string>();
    el.classList = { add: (c: string) => set.add(c), remove: (c: string) => set.delete(c), contains: (c: string) => set.has(c), toggle: noop };
    el.setAttribute = noop;
    el.getAttribute = () => null;
    el.removeAttribute = noop;
    el.hasAttribute = () => false;
    el.contains = () => false;
    el.insertAdjacentHTML = noop;
    el.insertAdjacentElement = (_w: string, c: unknown) => c;
    el.appendChild = (c: unknown) => c;
    el.append = noop;
    el.prepend = noop;
    el.insertBefore = (c: unknown) => c;
    el.removeChild = (c: unknown) => c;
    el.remove = noop;
    el.children = [];
    el.childNodes = [];
    el.parentNode = null;
    el.parentElement = null;
    if (!el.addEventListener) Object.assign(el, events);
    el.getBoundingClientRect = () => ({ left: 0, top: 0, x: 0, y: 0, width: el.width || 0, height: el.height || 0 });
    el.focus = noop;
    el.blur = noop;
    return el;
  };
  const main = decorate({}, 'main');
  const html = decorate({}, 'html');
  html.clientWidth = 1080;
  html.clientHeight = 1080;
  g.document = Object.assign(
    {
      readyState: 'complete',
      body: decorate({}, 'body'),
      head: decorate({}, 'head'),
      documentElement: html,
      createElement: (tag: string) => {
        if (tag !== 'canvas') return decorate({}, tag);
        const c = decorate(deterministicCanvas(300, 150), 'canvas');
        // q5 reads its canvas's parent when it sizes the canvas.
        c.parentElement = c.parentNode = decorate({}, 'div');
        return c;
      },
      createElementNS: (_ns: string, tag: string) => g.document.createElement(tag),
      createTextNode: (t: string) => ({ textContent: t }),
      getElementsByTagName: (t: string) => (t === 'main' ? [main] : []),
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      hasFocus: () => true,
    },
    events,
  );
  g.window = self;
  g.screen = { width: 1920, height: 1080 };
  g.devicePixelRatio = 1;
  g.innerWidth = 1080;
  g.innerHeight = 1080;
  for (const name of ['HTMLElement', 'HTMLImageElement', 'HTMLVideoElement', 'Element', 'Node', 'MouseEvent']) g[name] ??= class {};
  g.HTMLCanvasElement ??= OffscreenCanvas;
  g.getComputedStyle ??= () => ({ getPropertyValue: () => '' });
  g.matchMedia ??= () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop });
  // Chrome workers reject string-initialised DOMMatrix; p5 2.x passes an existing matrix, which stringifies.
  const DM = g.DOMMatrix;
  if (DM) {
    g.DOMMatrix = class extends DM {
      constructor(init?: unknown) {
        if (init instanceof DM) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const m = init as any;
          super(m.is2D ? [m.a, m.b, m.c, m.d, m.e, m.f] : m.toFloat64Array());
        } else if (init === undefined) super();
        else super(init);
      }
    };
  }
})();

// ---- 3. Error reporting with sketch line numbers ----------------------------------------------
const SOURCE = 'sketch.js';
function report(phase: 'load' | 'setup' | 'draw', err: unknown) {
  const e = err instanceof Error ? err : new Error(String(err));
  const at = new RegExp(`${SOURCE.replace('.', '\\.')}:(\\d+):(\\d+)`).exec(e.stack ?? '');
  post({ type: 'error', phase, name: e.name, message: e.message, line: at ? Number(at[1]) : undefined, column: at ? Number(at[2]) : undefined });
}

// ---- 4. Lifecycle ------------------------------------------------------------------------------
let frameMs = 1000 / 60;
let failed = false;
let runtime: 'p5' | 'canvas' | 'pixi' = 'p5';
let frame = 0;
// The sketch reads this object; host updates are applied in place so references in the sketch stay live.
const params: Record<string, unknown> = {};
g.params = params;

// ---- Console: what the sketch prints shows in the app's console, batched and capped --------------
type LogLine = import('./protocol').LogLine;
const LOG_PER_SECOND = 200;
const LOG_TEXT = 500;
let logLines: LogLine[] = [];
let logDropped = 0;
let logWindow = { at: 0, count: 0 };
let logTimer: ReturnType<typeof setTimeout> | null = null;

/** A value as one readable line: strings as they are, the rest as short JSON-like text. */
function show(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (typeof v === 'function') return `[function ${v.name || 'anonymous'}]`;
  try {
    const seen = new WeakSet();
    const s = JSON.stringify(v, (_, x: unknown) => {
      if (typeof x === 'bigint') return `${x}n`;
      if (typeof x === 'number' && !Number.isFinite(x)) return String(x);
      if (x && typeof x === 'object') {
        if (seen.has(x)) return '[circular]';
        seen.add(x);
      }
      return x;
    });
    return s === undefined ? String(v) : s;
  } catch {
    return String(v);
  }
}

function capture(level: LogLine['level'], args: unknown[]) {
  const now = Date.now();
  if (now - logWindow.at > 1000) logWindow = { at: now, count: 0 };
  if (++logWindow.count > LOG_PER_SECOND) {
    logDropped++;
  } else {
    let text = args.map(show).join(' ');
    if (text.length > LOG_TEXT) text = `${text.slice(0, LOG_TEXT)}…`;
    const source = typeof g.__logSource === 'string' ? g.__logSource : undefined;
    logLines.push({ level, text, source, frame });
  }
  logTimer ??= setTimeout(() => {
    logTimer = null;
    post({ type: 'log', lines: logLines, dropped: logDropped });
    logLines = [];
    logDropped = 0;
  }, 100);
}

for (const [name, level] of [['log', 'log'], ['info', 'log'], ['debug', 'log'], ['warn', 'warn'], ['error', 'error']] as const) {
  console[name] = (...args: unknown[]) => capture(level, args);
}

// What the last drawn frame started from, so `redraw` can draw it again the same way.
let before = { rng: 0, frameCount: 0 };

// Canvas runtime state.
let cv: OffscreenCanvas | null = null;
let ctx2d: OffscreenCanvasRenderingContext2D | null = null;

function canvas(): OffscreenCanvas | null {
  if (runtime === 'canvas' || runtime === 'pixi') return cv;
  return p5Instance()?.canvas ?? g._renderer?.canvas ?? null;
}

function fail(phase: 'load' | 'setup' | 'draw', err: unknown) {
  failed = true;
  report(phase, err);
}

async function sendFrame(picture = true, codeMs?: number) {
  const c = canvas();
  if (!c) return;
  if (!picture) {
    post({ type: 'frame', width: c.width, height: c.height, codeMs });
    return;
  }
  // createImageBitmap copies; transferToImageBitmap would clear a canvas that sketches accumulate on.
  const bitmap = await createImageBitmap(c);
  post({ type: 'frame', bitmap, width: c.width, height: c.height, codeMs }, [bitmap]);
}

function setParams(values: Record<string, unknown>) {
  for (const k of Object.keys(params)) if (!(k in values)) delete params[k];
  Object.assign(params, values);
}

// A sketch's top-level `const size` or `const draw = () => {}` lives in the global lexical scope, not on
// the global object, so read names the way the sketch itself would see them.
function sketchGlobal(name: string): unknown {
  // oxlint-disable-next-line no-eval
  return (0, eval)(`typeof ${name} !== 'undefined' ? ${name} : undefined`);
}
let userDraw: ((a: object) => void) | null = null;

/** Pixels per canvas unit. Above 1, sketches draw in their own units and come out sharper. */
let density = 1;
/** The canvas runtime's size in the sketch's own units. */
let logical = { width: 0, height: 0 };

function drawCanvas() {
  userDraw!({ ctx: ctx2d, t: T / 1000, frame, width: logical.width, height: logical.height, params });
}

// Pixi runtime state: one Application drawing into a WebGL OffscreenCanvas, rendered once per frame.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let pixiApp: any = null;

function drawPixi() {
  userDraw!({ app: pixiApp, PIXI: g.PIXI, t: T / 1000, frame, width: logical.width, height: logical.height, params });
  pixiApp.renderer.render(pixiApp.stage);
}

/** Scales a 2D context by `d` so a sketch keeps drawing in its own units, even when it resets the transform. */
function scaleContext(ctx: OffscreenCanvasRenderingContext2D, d: number) {
  if (d === 1) return;
  const set = ctx.setTransform.bind(ctx) as (...a: number[]) => void;
  ctx.setTransform = ((...a: unknown[]) => {
    if (a.length >= 6) return set(...(a.slice(0, 6) as number[]).map(v => v * d));
    const m = (a[0] ?? {}) as DOMMatrix2DInit;
    return set((m.a ?? 1) * d, (m.b ?? 0) * d, (m.c ?? 0) * d, (m.d ?? 1) * d, (m.e ?? 0) * d, (m.f ?? 0) * d);
  }) as typeof ctx.setTransform;
  ctx.resetTransform = () => set(d, 0, 0, d, 0, 0);
  set(d, 0, 0, d, 0, 0);
}

/** The running p5 (or q5) instance. q5 sets p5 to itself but keeps its instances in Q5.instances. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const p5Instance = (): any => g.p5?.instance ?? g.Q5?.instances?.[0] ?? null;

/**
 * q5 starts itself a moment after it loads, phones home for its latest version, and defaults to an
 * opaque canvas. Here it waits for the sketch like p5 does (global mode starts it in startP5), stays
 * offline, and keeps a transparent sRGB canvas like p5's, so it blends as a layer.
 */
function tameQ5() {
  const Q5 = g.Q5;
  if (!Q5) return;
  Q5._hasGlobal = true; // its own start checks this and stands down
  Q5.online = false;
  Q5.canvasOptions = { ...Q5.canvasOptions, alpha: true, colorSpace: 'srgb' };
}

/** The guest library a spare worker already loaded (preload), so init can skip it. */
let preloaded = '';

async function initP5(libraryUrl: string) {
  try {
    if (preloaded !== libraryUrl) {
      importScripts(libraryUrl);
      tameQ5();
    }
  } catch (err) {
    fail('load', new Error(`Could not load ${libraryUrl.split('/').slice(-2).join('/')}. ${err instanceof Error ? err.message : ''}`.trim()));
    return false;
  }
  // Compatibility: older p5 ignored extra createCanvas arguments, and golfed sketches rely on it
  // (createCanvas(W, W, WEBGL, Z = stroke)). Newer p5 treats a 4th argument as a canvas to draw into
  // and crashes; drop it unless it really is a canvas.
  const proto = g.p5?.prototype;
  const original = proto?.createCanvas;
  if (typeof original === 'function') {
    proto.createCanvas = function createCanvas(this: unknown, ...args: unknown[]) {
      const fourth = args[3] as { getContext?: unknown } | undefined;
      if (args.length > 3 && typeof fourth?.getContext !== 'function') args.length = 3;
      return original.apply(this, args);
    };
  }
  return true;
}

async function startP5() {
  if (typeof g.setup !== 'function' && typeof g.draw !== 'function') {
    fail('load', new Error('No setup() or draw() found. A p5 sketch defines at least one of them.'));
    return;
  }
  const userSetup = g.setup;
  await new Promise<void>(resolve => {
    g.setup = async function setupWrapper() {
      try {
        if (typeof userSetup === 'function') await userSetup();
        else g.createCanvas(400, 400);
        g.noLoop();
        // p5's own first draw follows: record where it starts, for redraw at frame 0.
        before = { rng: rngState, frameCount: 0 };
      } catch (err) {
        fail('setup', err);
      }
      resolve();
    };
    try {
      if (g.Q5) g.Q5._hasGlobal = false; // tameQ5 held its start back until now
      new g.p5(); // global mode (q5 sets p5 to itself)
    } catch (err) {
      fail('setup', err);
      resolve();
    }
  });
  if (failed) return;
  // p5 draws once on its own after setup, scheduled asynchronously. Wait for that draw to finish
  // before reporting ready: if a host step overtook it, runs would differ by one draw and replays
  // after a seek would not match. (A sketch with no draw() never counts a frame: stop waiting.)
  const started = Date.now();
  while ((p5Instance()?.frameCount ?? 0) < 1 && typeof g.draw === 'function' && Date.now() - started < 2000) {
    await new Promise(r => setTimeout(r, 0));
  }
  await new Promise(r => setTimeout(r, 0));
}

function startCanvas() {
  const draw = sketchGlobal('draw');
  const setup = sketchGlobal('setup');
  if (typeof draw !== 'function') {
    fail('load', new Error('No draw() found. A canvas sketch exports draw({ ctx, t, width, height, params }).'));
    return;
  }
  userDraw = draw as (a: object) => void;
  const size = sketchSize();
  if (!size) return;
  const { width: w, height: h } = size;
  logical = size;
  cv = deterministicCanvas(Math.min(16384, Math.round(w * density)), Math.min(16384, Math.round(h * density)));
  ctx2d = cv.getContext('2d');
  if (ctx2d) scaleContext(ctx2d, density);
  try {
    if (typeof setup === 'function') setup({ ctx: ctx2d, width: w, height: h, params });
    before = { rng: rngState, frameCount: 0 };
    drawCanvas();
  } catch (err) {
    fail(typeof setup === 'function' ? 'setup' : 'draw', err);
  }
}

/** The sketch's `size` export, checked: [w, h] whole numbers from 1 to 16384. Null after a failure. */
function sketchSize(): { width: number; height: number } | null {
  const sizeValue = (globalThis as { __sketchSize?: unknown }).__sketchSize ?? sketchGlobal('size');
  const size = Array.isArray(sizeValue) ? sizeValue : [1080, 1080];
  const w = Math.round(Number(size[0]));
  const h = Math.round(Number(size[1]));
  if (!(w >= 1 && h >= 1 && w <= 16384 && h <= 16384)) {
    fail('load', new Error(`size must be two whole numbers from 1 to 16384, such as [1080, 1080]. It is [${size.join(', ')}].`));
    return null;
  }
  return { width: w, height: h };
}

async function startPixi() {
  const draw = sketchGlobal('draw');
  const setup = sketchGlobal('setup');
  if (typeof draw !== 'function') {
    fail('load', new Error('No draw() found. A Pixi sketch exports draw({ app, PIXI, t, width, height, params }).'));
    return;
  }
  userDraw = draw as (a: object) => void;
  const size = sketchSize();
  if (!size) return;
  logical = size;
  cv = new OffscreenCanvas(Math.min(16384, Math.round(size.width * density)), Math.min(16384, Math.round(size.height * density)));
  try {
    // Pixi's browser adapter assumes a DOM canvas; in a worker, its scratch canvases (text, gradients)
    // are OffscreenCanvases with the worker's 2D context class.
    g.PIXI.DOMAdapter.set({
      ...g.PIXI.BrowserAdapter,
      createCanvas: (w?: number, h?: number) => new OffscreenCanvas(w ?? 1, h ?? 1),
      getCanvasRenderingContext2D: () => OffscreenCanvasRenderingContext2D,
      getBaseUrl: () => self.location.href,
      getFontFaceSet: () => (self as unknown as { fonts?: FontFaceSet }).fonts ?? null,
    });
    pixiApp = new g.PIXI.Application();
    // No ticker: the host steps every frame. preserveDrawingBuffer keeps the picture for the copy.
    await pixiApp.init({ canvas: cv, width: size.width, height: size.height, resolution: density, autoStart: false, sharedTicker: false, preference: 'webgl', preserveDrawingBuffer: true, antialias: true, backgroundAlpha: 0 });
    pixiApp.ticker?.stop();
    // What the sketch made lives on the GPU and cannot be restored: the host runs it again (1.22).
    cv!.addEventListener('webglcontextlost', () => post({ type: 'contextLost' }), { once: true });
  } catch (err) {
    fail('load', new Error(`Pixi could not start a WebGL canvas here. ${err instanceof Error ? err.message : ''}`.trim()));
    return;
  }
  try {
    if (typeof setup === 'function') await setup({ app: pixiApp, PIXI: g.PIXI, width: size.width, height: size.height, params });
    before = { rng: rngState, frameCount: 0 };
    drawPixi();
  } catch (err) {
    fail(typeof setup === 'function' ? 'setup' : 'draw', err);
  }
}

async function init(m: Extract<HostToWorker, { type: 'init' }>) {
  frameMs = m.frameMs;
  rngState = m.seed | 0;
  runtime = m.runtime;
  GPU_2D = m.raster !== 'cpu';
  // p5 takes its pixel density from devicePixelRatio when it starts, so set it before the library loads.
  // Halves allowed (1.16): Draft runs the preview at 0.5; crisp replays at 2 to 4.
  density = Math.max(0.5, Math.min(8, Math.round((m.density ?? 1) * 2) / 2));
  g.devicePixelRatio = density;
  setParams(m.params);
  RECORD = m.record === true;
  if (RECORD) recordPath2D();
  // geo: the geometry toolkit (src/geo/geo.js), a global in every sketch, its noise seeded per layer.
  // nodes: the node graph engine (src/nodes/nodes.js) that node layers run, built on that geo.
  // Fetched at once (a worker may), from the browser's cache after the first worker; their module
  // `export` is dropped so they run as plain script.
  const geoSource = (m.geoUrls ?? [])
    .map(url => {
      const x = new XMLHttpRequest();
      x.open('GET', url, false);
      x.send();
      if (x.status !== 200) throw new Error(`Could not load ${url} (${x.status})`);
      return x.responseText.replace(/\bexport function (create\w+)/, 'function $1');
    })
    .join('\n');
  if (geoSource) {
    const [createGeo, createNodes] = new Function(`${geoSource}
return [createGeo, createNodes];`)();
    // FastNoiseLite (geo.fnl, and new node layers' noise), fetched the first time a sketch asks for it:
    // synchronously, as geo.fnl() answers at once (a worker may), and from the browser's cache after.
    let fnl: unknown = null;
    const noiseUrl = m.noiseUrl;
    const loadNoise = () => {
      if (fnl || !noiseUrl) return fnl;
      const x = new XMLHttpRequest();
      x.open('GET', noiseUrl, false);
      x.send();
      if (x.status !== 200) throw new Error(`FastNoiseLite did not load (${x.status}).`);
      fnl = new Function(`${x.responseText.replace('export default class FastNoiseLite', 'class FastNoiseLite')}
return FastNoiseLite;`)();
      return fnl;
    };
    g.geo = createGeo(m.seed, { loadNoise, working: beatIfDue });
    g.nodes = createNodes(g.geo);
    // Node layers report each node's result (a count, a value or an error) for the editor.
    g.__reportNodes = (info: NodeInfo, report: NodeReport) => post({ type: 'nodes', info, report }, Object.values(report.previews ?? {}));
  }
  if (runtime === 'p5' && !(await initP5(m.libraryUrl))) return;
  if (runtime === 'pixi') {
    try {
      if (preloaded !== m.libraryUrl) importScripts(m.libraryUrl);
    } catch (err) {
      fail('load', new Error(`Could not load Pixi. ${err instanceof Error ? err.message : ''}`.trim()));
      return;
    }
  }
  // Add-on libraries load after p5 (p5.brush extends it) and before the code, so the sketch sees their globals.
  for (const url of m.addonUrls ?? []) {
    try {
      importScripts(url);
    } catch (err) {
      fail('load', new Error(`Could not load the library ${url.split('/').slice(-2).join('/')}. ${err instanceof Error ? err.message : ''}`.trim()));
      return;
    }
  }
  try {
    // Indirect eval: sloppy, global scope, so `function setup()` becomes a global the way p5 expects.
    // It runs only inside this worker, never in the app.
    // A top-level const or let stays in the eval's own scope, so `export const size` is read out here,
    // in the same eval, after the code. Line numbers are unchanged.
    // oxlint-disable-next-line no-eval
    (0, eval)(`${m.code}\n;globalThis.__sketchSize = typeof size !== 'undefined' ? size : undefined;\n//# sourceURL=${SOURCE}`);
  } catch (err) {
    fail('load', err);
    return;
  }
  if (runtime === 'p5') await startP5();
  else if (runtime === 'pixi') await startPixi();
  else startCanvas();
  if (failed) return;
  const c = canvas();
  post({ type: 'ready', width: c?.width ?? 0, height: c?.height ?? 0 });
  await sendFrame();
}


function p5FrameCount(): number {
  return p5Instance()?.frameCount ?? 0;
}
function setP5FrameCount(n: number) {
  const inst = p5Instance();
  if (!inst) return;
  // p5 1.x mirrors frameCount onto the global through _setProperty; 2.x reads the instance field.
  if (typeof inst._setProperty === 'function') inst._setProperty('frameCount', n);
  inst.frameCount = n;
}

async function drawOnce() {
  before = { rng: rngState, frameCount: p5FrameCount() };
  if (runtime === 'p5') await p5Instance()?.redraw();
  else if (runtime === 'pixi') drawPixi();
  else drawCanvas();
  await flush2d();
}

let beat = 0;

/** Tells the host the current draw or batch is still working, at most every 200 ms. */
function beatIfDue() {
  if (realNow() - beat > 200) {
    beat = realNow();
    post({ type: 'progress' });
  }
}

async function advance(frames: number, moveTime: boolean, perFrame?: Record<string, unknown>[], picture = true) {
  beat = realNow();
  let spent = 0;
  try {
    for (let i = 0; i < frames; i++) {
      const values = perFrame?.[i];
      if (values) setParams(values);
      if (moveTime) {
        T += frameMs;
        frame += 1;
      }
      const t0 = realNow();
      await drawOnce();
      spent += realNow() - t0;
      // A long batch of slow frames is work, not a hang: tell the host each time one finishes.
      beatIfDue();
    }
  } catch (err) {
    fail('draw', err);
    return;
  }
  await sendFrame(picture, frames > 0 ? spent / frames : undefined);
}

/** Draw the last frame again from the same starting point, with new values. */
async function redraw(values: Record<string, unknown>) {
  setParams(values);
  rngState = before.rng;
  setP5FrameCount(before.frameCount);
  try {
    await drawOnce();
  } catch (err) {
    fail('draw', err);
    return;
  }
  await sendFrame();
}

// Messages are handled one at a time, in order, so a redraw never interleaves with a step.
let queue = Promise.resolve();
self.addEventListener('message', (e: MessageEvent<HostToWorker>) => {
  const m = e.data;
  queue = queue.then(async () => {
    if (m.type === 'preload') {
      // A spare worker loads its library while idle. A failure here is reported by init instead.
      try {
        importScripts(m.libraryUrl);
        tameQ5();
        preloaded = m.libraryUrl;
      } catch {
        preloaded = '';
      }
      return;
    }
    if (m.type === 'init') return init(m);
    if (failed) return;
    if (m.type === 'step') return advance(m.frames, true, m.params, m.picture);
    if (m.type === 'params') return setParams(m.params);
    if (m.type === 'redraw') return redraw(m.params);
    if (m.type === 'svg') post({ type: 'svg', ...svgOf() });
    if (m.type === 'loseContext') pixiApp?.renderer?.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  });
});
// A rejected promise counts only if it came from the user's sketch (p5's own housekeeping, such as
// its friendly-error script lookup, can reject harmlessly in a worker).
self.addEventListener('unhandledrejection', e => {
  const stack = e.reason instanceof Error ? (e.reason.stack ?? '') : '';
  if (!stack.includes(SOURCE)) return;
  // The sketch's own error: report it once, and mark it handled so it is not logged a second time.
  e.preventDefault();
  if (!failed) fail('draw', e.reason);
});
})();

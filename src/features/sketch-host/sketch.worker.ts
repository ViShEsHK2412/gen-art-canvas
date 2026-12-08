/// <reference lib="webworker" />
// Sketch worker: runs one unmodified guest library (p5) and one user sketch on an OffscreenCanvas.
// A classic worker on purpose: p5 global mode and user code need sloppy global scope and importScripts.
// No import or export statements at all: even a type import leaves `export {}` behind, which a
// classic worker cannot parse. Types come in through inline import() type references instead.
type HostToWorker = import('./protocol').HostToWorker;
type WorkerToHost = import('./protocol').WorkerToHost;

// Everything lives in this closure: the global scope belongs to p5 global mode and the user's sketch,
// so a sketch that declares `function init()` or `step` never collides with the worker's own names.
(() => {

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the shim decorates globals with untyped DOM look-alikes
const g = self as any;
const post = (m: WorkerToHost, transfer: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(m, transfer);

// ---- 1. Time and randomness belong to the host ------------------------------------------------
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
      createElement: (tag: string) => (tag === 'canvas' ? decorate(new OffscreenCanvas(300, 150), 'canvas') : decorate({}, tag)),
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

function canvas(): OffscreenCanvas | undefined {
  return g.p5?.instance?.canvas ?? g._renderer?.canvas;
}

async function sendFrame() {
  const c = canvas();
  if (!c) return;
  // createImageBitmap copies; transferToImageBitmap would clear a canvas that sketches accumulate on.
  const bitmap = await createImageBitmap(c);
  const inst = g.p5?.instance;
  post({ type: 'frame', bitmap, frameCount: inst?.frameCount ?? 0, millis: Math.round(inst?.millis?.() ?? T), width: c.width, height: c.height }, [bitmap]);
}

async function init(m: Extract<HostToWorker, { type: 'init' }>) {
  frameMs = m.frameMs;
  rngState = m.seed | 0;
  try {
    importScripts(m.libraryUrl);
  } catch (err) {
    failed = true;
    report('load', new Error(`Could not load ${m.libraryUrl.split('/').slice(-2).join('/')}. ${err instanceof Error ? err.message : ''}`.trim()));
    return;
  }
  try {
    // Indirect eval: sloppy, global scope, so `function setup()` becomes a global the way p5 expects.
    // It runs only inside this worker, never in the app.
    // oxlint-disable-next-line no-eval
    (0, eval)(`${m.code}\n//# sourceURL=${SOURCE}`);
  } catch (err) {
    failed = true;
    report('load', err);
    return;
  }
  if (typeof g.setup !== 'function' && typeof g.draw !== 'function') {
    failed = true;
    report('load', new Error('No setup() or draw() found. A p5 sketch defines at least one of them.'));
    return;
  }
  const userSetup = g.setup;
  await new Promise<void>(resolve => {
    g.setup = async function setupWrapper() {
      try {
        if (typeof userSetup === 'function') await userSetup();
        else g.createCanvas(400, 400);
        g.noLoop();
      } catch (err) {
        failed = true;
        report('setup', err);
      }
      resolve();
    };
    try {
      new g.p5(); // global mode
    } catch (err) {
      failed = true;
      report('setup', err);
      resolve();
    }
  });
  if (failed) return;
  // Let p5 finish the first draw it schedules after setup.
  await new Promise(r => setTimeout(r, 0));
  const c = canvas();
  post({ type: 'ready', width: c?.width ?? 0, height: c?.height ?? 0 });
  await sendFrame();
}

async function step(frames: number) {
  if (failed) return;
  const inst = g.p5?.instance;
  if (!inst) return;
  try {
    for (let i = 0; i < frames; i++) {
      T += frameMs;
      await inst.redraw();
    }
  } catch (err) {
    failed = true;
    report('draw', err);
    return;
  }
  await sendFrame();
}

self.addEventListener('message', (e: MessageEvent<HostToWorker>) => {
  const m = e.data;
  if (m.type === 'init') void init(m);
  else if (m.type === 'step') void step(m.frames);
});
// A rejected promise counts only if it came from the user's sketch (p5's own housekeeping, such as
// its friendly-error script lookup, can reject harmlessly in a worker).
self.addEventListener('unhandledrejection', e => {
  const stack = e.reason instanceof Error ? (e.reason.stack ?? '') : '';
  if (failed || !stack.includes(SOURCE)) return;
  failed = true;
  report('draw', e.reason);
});
})();

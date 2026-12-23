import { resolveLegacyParams, resolveLegacyTransform } from '@/features/document/resolve';
import { invertMatrix, isTransformKey, placement, type LayerTransform } from '@/lib/transform';
import { applyMask } from '@/lib/compose';
import { FNL_SCRIPT } from '@/geo/fnl-source';
import { GEO_SCRIPT } from '@/geo/source';
import type { BlendMode } from '@/lib/document';
import type { DocView as DocumentState, LayerView as Layer } from '@/features/document/views';
import { guestUrl } from '@/lib/guests';
import { libraryById, libraryUrls, LIBRARIES } from '@/lib/libraries';
import { renderLayers, renderStack } from '@/lib/render-types';
import { FPS } from '@/lib/sketch-types';

/**
 * A standalone web page that plays the project live: one file, no server, no network. Each layer runs
 * in its own frame (sketches use globals, so they must not share one), with the same fixed 60 fps
 * clock and seeded randomness as the editor, its libraries inlined, unmodified, and the frames stacked
 * with CSS blend modes. It plays like the preview; for a file that matches frame for frame, export a video.
 */
export type PageDocument = Pick<DocumentState, 'layers' | 'tracks' | 'duration' | 'loop'> & Partial<Pick<DocumentState, 'groups'>>;

const CSS_BLEND: Record<BlendMode, string> = {
  normal: 'normal',
  add: 'plus-lighter',
  screen: 'screen',
  multiply: 'multiply',
  overlay: 'overlay',
  difference: 'difference',
  lighten: 'lighten',
  darken: 'darken',
};

/** Text that can sit inside a <script> element: no early </script> and no HTML comment openers. */
const scriptSafe = (js: string) => js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const htmlEscape = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

async function fetchText(url: string): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not read ${url} (${r.status}).`);
  return r.text();
}

/**
 * Runs inside each layer's frame. Mirrors the sketch worker: time and randomness belong to the page,
 * the sketch draws only when stepped, and `params` is one live object the sketch reads.
 */
const PRELUDE = (seed: number, values: unknown) => `
(() => {
  let T = 0, frame = 0, rng = ${seed | 0};
  const EPOCH = Date.UTC(2026, 0, 1);
  performance.now = () => T;
  Date.now = () => EPOCH + T;
  Math.random = () => {
    rng = (rng + 0x6d2b79f5) | 0;
    let t = rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // p5 2.x fetches message translations when it loads; its English is built in, so the page stays offline.
  const realFetch = window.fetch.bind(window);
  const TRANSLATION = { test: u => (u.includes('/npm/p5@') && u.endsWith('/extracted.json')) || (u.startsWith('./') && u.endsWith('.json') && u.length <= 14) };
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return TRANSLATION.test(url) ? Promise.resolve(new Response('{}', { headers: { 'content-type': 'application/json' } })) : realFetch(input, init);
  };
  window.params = ${JSON.stringify(values)};
  window.__clock = { get T() { return T; }, get frame() { return frame; }, tick(ms) { T += ms; frame++; } };
  window.__setParams = v => { for (const k of Object.keys(params)) if (!(k in v)) delete params[k]; Object.assign(params, v); };
})();`;

/** Starts the sketch and defines __step(), which draws the next frame. Resolves __ready when set up. */
const BOOT: Record<Layer['runtime'], string> = {
  p5: `
(() => {
  const Q5 = window.Q5;
  if (Q5) { Q5.online = false; Q5.canvasOptions = { ...Q5.canvasOptions, alpha: true, colorSpace: 'srgb' }; }
  let ready;
  window.__ready = new Promise(r => (ready = r));
  const userSetup = window.setup;
  window.setup = async function () {
    if (typeof userSetup === 'function') await userSetup();
    else createCanvas(400, 400);
    noLoop();
  };
  const inst = () => (window.p5 && p5.instance) || (Q5 && Q5.instances && Q5.instances[0]);
  const wait = async () => { while (!inst() || (inst().frameCount || 0) < 1) await new Promise(r => setTimeout(r, 0)); ready(); };
  window.addEventListener('load', () => { if (!inst() && !Q5) new p5(); wait(); });
  window.__step = async () => { __clock.tick(${1000 / FPS}); await inst().redraw(); };
})();`,
  canvas: `
(() => {
  const s = (typeof size !== 'undefined' && Array.isArray(size)) ? size : [1080, 1080];
  const c = document.createElement('canvas');
  c.width = s[0]; c.height = s[1];
  document.body.appendChild(c);
  const ctx = c.getContext('2d');
  const run = () => draw({ ctx, t: __clock.T / 1000, frame: __clock.frame, width: s[0], height: s[1], params });
  if (typeof setup === 'function') setup({ ctx, width: s[0], height: s[1], params });
  run();
  window.__ready = Promise.resolve();
  window.__step = async () => { __clock.tick(${1000 / FPS}); run(); };
})();`,
  pixi: `
(() => {
  const s = (typeof size !== 'undefined' && Array.isArray(size)) ? size : [1080, 1080];
  const c = document.createElement('canvas');
  document.body.appendChild(c);
  const app = new PIXI.Application();
  window.__ready = (async () => {
    await app.init({ canvas: c, width: s[0], height: s[1], autoStart: false, sharedTicker: false, antialias: true, backgroundAlpha: 0, preserveDrawingBuffer: true });
    app.ticker && app.ticker.stop();
    if (typeof setup === 'function') await setup({ app, PIXI, width: s[0], height: s[1], params });
    draw({ app, PIXI, t: 0, frame: 0, width: s[0], height: s[1], params });
    app.renderer.render(app.stage);
  })();
  window.__step = async () => {
    __clock.tick(${1000 / FPS});
    draw({ app, PIXI, t: __clock.T / 1000, frame: __clock.frame, width: s[0], height: s[1], params });
    app.renderer.render(app.stage);
  };
})();`,
};

async function layerDocument(layer: Layer, tracks: PageDocument['tracks'], duration: number, cache: Map<string, string>): Promise<string> {
  const load = async (url: string) => {
    if (!cache.has(url)) cache.set(url, await fetchText(url));
    return cache.get(url)!;
  };
  const urls = [guestUrl(layer), ...libraryUrls(layer.libraries, layer.runtime, layer.p5)].filter(Boolean);
  const libs = await Promise.all(urls.map(load));
  // Animated values, one entry per frame, only when this layer has keys.
  const own = tracks.filter(t => t.layerId === layer.id && t.keys.length > 0 && !isTransformKey(t.param));
  const animation = own.length ? Array.from({ length: duration }, (_, f) => resolveLegacyParams(layer.params, layer.values, own, f)) : null;
  // geo, the geometry toolkit, defined as in the sketch worker: a global with noise seeded per layer.
  const geo = `(function () {
${FNL_SCRIPT}
${GEO_SCRIPT}
window.geo = createGeo(${layer.seed | 0});
window.nodes = createNodes(window.geo);
})();`;
  const scripts = [PRELUDE(layer.seed, animation?.[0] ?? layer.values), geo, ...libs, layer.runnable, BOOT[layer.runtime], animation ? `window.__frames = ${JSON.stringify(animation)};` : ''];
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}canvas,main{display:block;width:100%!important;height:100%!important;object-fit:contain}</style></head><body>${scripts
    .filter(Boolean)
    .map(js => `<script>${scriptSafe(js)}</script>`)
    .join('')}</body></html>`;
}

/**
 * What the player places each frame: which frame draws where, its transforms (one per frame when
 * animated, else one), and the frame that masks it. Masked layers draw into a canvas; the rest are
 * placed with a CSS matrix on their frame.
 */
interface PagePlacement {
  /** Index of the layer's frame. */
  f: number;
  t: LayerTransform[];
  mask: { f: number; t: LayerTransform[]; inverted: boolean } | null;
}

/** The player around the layer frames: sizes the artboard to the window and drives every layer's clock. */
const PLAYER = (duration: number, loop: boolean, W: number, H: number, placements: PagePlacement[]) => `
(() => {
  const frames = [];
  document.querySelectorAll('iframe').forEach(f => { frames[+f.dataset.i] = f; });
  const placement = (${placement.toString()});
  const invertMatrix = (${invertMatrix.toString()});
  const applyMask = (${applyMask.toString()});
  const PLACES = ${JSON.stringify(placements)};
  const W = ${W}, H = ${H};
  const ID = { x: 0, y: 0, scale: 1, rotation: 0, anchorX: 0.5, anchorY: 0.5 };
  const canvases = [...document.querySelectorAll('canvas.masked')];
  const scratch = [new OffscreenCanvas(W, H), new OffscreenCanvas(W, H)].map(c => c.getContext('2d', { willReadFrequently: true }));
  const art = i => { try { return frames[i].contentDocument.querySelector('canvas'); } catch { return null; } };
  const tAt = (ts, f) => ts[Math.min(f, ts.length - 1)];
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const layout = f => {
    let k = 0;
    for (const p of PLACES) {
      const c = art(p.f);
      if (!p.mask) {
        if (!c || !c.width) continue;
        // The frame shows the sketch fitted and centred; this matrix moves that to where it belongs.
        const m = mul(placement(c.width, c.height, W, H, tAt(p.t, f)), invertMatrix(placement(c.width, c.height, W, H, ID)));
        frames[p.f].style.transform = 'matrix(' + m.join(',') + ')';
        continue;
      }
      const out = canvases[k++];
      const mc = art(p.mask.f);
      if (!c || !mc || !c.width || !mc.width) continue;
      const [a, b] = scratch;
      for (const x of [a, b]) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H); }
      a.setTransform(...placement(c.width, c.height, W, H, tAt(p.t, f)));
      a.drawImage(c, 0, 0);
      b.setTransform(...placement(mc.width, mc.height, W, H, tAt(p.mask.t, f)));
      b.drawImage(mc, 0, 0);
      const px = a.getImageData(0, 0, W, H);
      applyMask(px.data, b.getImageData(0, 0, W, H).data, p.mask.inverted);
      out.getContext('2d').putImageData(px, 0, 0);
    }
  };
  const sources = frames.map(f => f.srcdoc);
  const stage = document.getElementById('stage');
  const fit = () => { const s = Math.min(innerWidth / stage.offsetWidth, innerHeight / stage.offsetHeight); stage.style.transform = 'translate(-50%, -50%) scale(' + s + ')'; };
  addEventListener('resize', fit); fit();
  // Opened with #paused in the address, the page holds the first frame until clicked.
  let frame = 0, playing = !/paused/.test(location.hash), start = 0, at = 0, busy = false, run = 0;
  const step = ${1000 / FPS};
  const ready = () => Promise.all(frames.map(f => new Promise(r => { const go = () => (f.contentWindow.__ready ? f.contentWindow.__ready.then(r, r) : setTimeout(go, 20)); f.contentWindow ? go() : f.addEventListener('load', go, { once: true }); })));
  const restart = async () => {
    const id = ++run;
    frames.forEach((f, i) => { f.srcdoc = sources[i]; });
    await new Promise(r => setTimeout(r, 0));
    await Promise.all(frames.map(f => new Promise(r => f.addEventListener('load', r, { once: true }))));
    await ready();
    if (id !== run) return;
    frame = 0; at = 0; start = performance.now(); layout(0);
  };
  const tick = async now => {
    requestAnimationFrame(tick);
    if (!playing || busy || !start) return;
    const due = at + Math.floor((now - start) / step);
    if (due <= frame) return;
    if (frame + 1 >= ${duration}) {
      ${loop ? 'busy = true; await restart(); busy = false;' : 'playing = false;'}
      return;
    }
    busy = true;
    frame++;
    await Promise.all(frames.map(f => { const w = f.contentWindow; if (w.__frames) w.__setParams(w.__frames[frame]); return w.__step(); }));
    layout(frame);
    // A layer slower than real time sets the pace, as in the editor.
    if (due - frame > 4) { at = frame; start = now; }
    busy = false;
  };
  const toggle = () => {
    if (!playing && frame + 1 >= ${duration}) { busy = true; restart().then(() => { busy = false; playing = true; }); return; }
    playing = !playing;
    if (playing) { at = frame; start = performance.now(); }
  };
  addEventListener('click', toggle);
  addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); toggle(); } });
  ready().then(() => { layout(0); start = performance.now(); requestAnimationFrame(tick); });
})();`;

/** Builds the page. Fetches the vendored libraries from this app, so it runs where the app runs. */
export async function buildHtmlPage(doc: PageDocument, artboard: { width: number; height: number }, title: string): Promise<string> {
  const layers = renderLayers(doc);
  const stack = renderStack(doc);
  const cache = new Map<string, string>();
  const docs = await Promise.all(layers.map(l => layerDocument(l, doc.tracks, doc.duration, cache)));
  const used = new Set(layers.flatMap(l => l.libraries));
  const credits = [
    layers.some(l => l.runtime === 'p5' && l.p5 !== 'q5') && 'p5.js (LGPL-2.1, https://p5js.org)',
    layers.some(l => l.runtime === 'p5' && l.p5 === 'q5') && 'q5.js (LGPL-3.0, https://q5js.org)',
    layers.some(l => l.runtime === 'pixi') && 'PixiJS (MIT, https://pixijs.com)',
    ...LIBRARIES.filter(l => used.has(l.id)).map(l => `${libraryById(l.id)!.name} (${l.license})`),
  ].filter(Boolean);
  // Transforms per frame when keyframed, else the one set.
  const transformsOf = (l: Layer): LayerTransform[] => {
    const own = doc.tracks.filter(t => t.layerId === l.id && isTransformKey(t.param) && t.keys.length);
    return own.length ? Array.from({ length: doc.duration }, (_, f) => resolveLegacyTransform(l.transform, own, f)) : [l.transform];
  };
  const index = new Map(layers.map((l, i) => [l.id, i]));
  const placements: PagePlacement[] = stack.map(s => ({ f: index.get(s.layer.id)!, t: transformsOf(s.layer), mask: s.mask ? { f: index.get(s.mask.layer.id)!, t: transformsOf(s.mask.layer), inverted: s.mask.inverted } : null }));
  const item = new Map(stack.map(s => [s.layer.id, s]));
  // Drawn frames in stack order; a masked layer draws into a canvas, so its frame and its mask's are hidden.
  const hidden = new Set(stack.flatMap(s => (s.mask ? [s.layer.id, s.mask.layer.id] : [])));
  const frameTag = (l: Layer, i: number) => {
    const s = item.get(l.id);
    const style = hidden.has(l.id) || !s ? 'visibility:hidden' : `opacity:${s.opacity};mix-blend-mode:${CSS_BLEND[l.blend]}`;
    return `<iframe data-i="${i}" title="${htmlEscape(l.name)}" sandbox="allow-scripts allow-same-origin" style="${style}" srcdoc="${htmlEscape(docs[i]!)}"></iframe>`;
  };
  const frames = [
    ...layers.map((l, i) => (hidden.has(l.id) || !item.has(l.id) ? frameTag(l, i) : '')),
    ...stack.map(s => (s.mask ? `<canvas class="masked" width="${artboard.width}" height="${artboard.height}" style="opacity:${s.opacity};mix-blend-mode:${CSS_BLEND[s.layer.blend]}" aria-label="${htmlEscape(s.layer.name)}"></canvas>` : frameTag(s.layer, index.get(s.layer.id)!))),
  ]
    .filter(Boolean)
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${htmlEscape(title)}</title>
<!-- Made with gen-art-canvas. Libraries included unmodified: ${credits.length ? credits.join('; ') : 'none'}. Click or press Space to pause. -->
<style>
html,body{margin:0;height:100%;background:#000;overflow:hidden}
#stage{position:absolute;left:50%;top:50%;width:${artboard.width}px;height:${artboard.height}px;transform-origin:center;isolation:isolate;background:#000}
#stage iframe,#stage canvas{position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;color-scheme:normal;transform-origin:0 0}
</style>
</head>
<body>
<div id="stage">
${frames}
</div>
<script>${scriptSafe(PLAYER(doc.duration, doc.loop, artboard.width, artboard.height, placements))}</script>
</body>
</html>
`;
}

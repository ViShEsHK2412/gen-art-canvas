// The SVG document writer (2.18, T §4): the artboard at one frame as an SVG that draws what the PNG
// export draws and carries enough to be read back. Synchronous and pure: the caller hands in each
// shape's compiled style items and placement (the evaluator's), and each sketch layer's markup.
//
// - The artboard is the viewBox. Objects are written bottom to top; each shape is a <g> with its own
//   transform (never baked), holding one element per paint item, stacked, sharing data-gac-shape.
// - A run of shapes sits in an isolated <g>, so their blend modes stay among themselves, as the
//   canvas draws a run on a picture of its own before placing it.
// - Strokes the compile step turned into outlines (dashes, profiles) stay outlines here, so preview
//   equals export; the source stroke rides along in data-gac-stroke.
// - The whole document is in <metadata id="gac-document"> as JSON, for an exact re-import.
import { contextAt } from '@/features/document/resolve';
import type { DocObject, DocumentV2, Id, ShapeObject, StrokeItem } from '@/features/document/types';
import { placementMatrix } from '@/features/evaluator/matrix';
import type { Placement } from '@/features/evaluator/protocol';
import { runsOf } from '@/features/evaluator/settled';
import { unpack } from '@/features/geometry/pack';
import { primitiveValues } from '@/features/geometry/primitives';
import type { CompiledItem, ResolvedPaint } from '@/features/style/compile';
import { isOval, ovalMatrix, renderStops } from '@/features/style/paint';
import { CSS_BLEND } from '@/lib/compose';
import { GAC, INKSCAPE_NS, METADATA_ID } from './gac-attrs';

export interface SvgShape {
  items: readonly CompiledItem[];
  placement: Placement;
}

export interface WriteSvgInput {
  doc: DocumentV2;
  width: number;
  height: number;
  background: 'black' | 'transparent';
  frame: number;
  /** The objects drawn, bottom to top. */
  order: readonly Id[];
  /** A shape's compiled items and placement at `frame`; null leaves it out with a note. */
  shape(id: Id): SvgShape | null;
  /** A sketch layer's placed markup (a <g>), or null to leave it out. */
  sketch(id: Id): string | null;
  /** Extra <defs> content the sketch markup refers to (masks, filters). */
  defs?: readonly string[];
  /** The document as saved, JSON. */
  metadata: string;
}

export interface WriteSvgResult {
  svg: string;
  /** Paint elements written for shapes. */
  elements: number;
  notes: string[];
}

/** Numbers as Paper's formatSVGPath writes them: at most 5 decimals, no trailing zeros, no -0. */
export const num = (v: number) => String(+v.toFixed(5) || 0);
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const matrix = (m: readonly number[]) => `matrix(${m.map(num).join(' ')})`;

/** Cubic path data from packed geometry: absolute M, C and Z. */
export function pathD(item: Pick<CompiledItem, 'paths'>): string {
  let d = '';
  for (const u of unpack(item.paths)) {
    d += `M${num(u.start[0])},${num(u.start[1])}`;
    for (const s of u.segments) d += `C${num(s[0])},${num(s[1])} ${num(s[2])},${num(s[3])} ${num(s[4])},${num(s[5])}`;
    if (u.closed) d += 'Z';
  }
  return d;
}

/** A colour as an SVG attribute pair: the alpha of #rgba / #rrggbbaa goes to its own opacity attribute. */
export function colorAttrs(color: string, prop: 'fill' | 'stroke' | 'stop-color'): string {
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color.trim());
  const opacityProp = prop === 'stop-color' ? 'stop-opacity' : `${prop}-opacity`;
  if (!m) return ` ${prop}="${esc(color)}"`;
  let h = m[1]!;
  if (h.length <= 4) h = [...h].map(x => x + x).join('');
  const rgb = `#${h.slice(0, 6).toLowerCase()}`;
  const a = h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1;
  return ` ${prop}="${rgb}"${a < 1 ? ` ${opacityProp}="${num(a)}"` : ''}`;
}

/** A readable, valid, unique XML id from a name. */
function idMaker() {
  const taken = new Set<string>();
  return (name: string) => {
    let base = name.trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'object';
    if (!/^[A-Za-z_]/.test(base)) base = `o-${base}`;
    let id = base;
    for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
    taken.add(id);
    return id;
  };
}

/** The object's <g> attributes that say what it is made from. */
function sourceAttrs(o: ShapeObject, frame: number): string {
  const s = o.source;
  let out = ` ${GAC.kind}="${s.kind}"`;
  if (s.kind === 'path') {
    const pts = s.paths.map(p => `${p.id}=${p.chunks.flat().map(q => `${q.id}:${q.mode}`).join(',')}`).join(' ');
    out += ` ${GAC.points}="${esc(pts)}"`;
  } else out += ` ${GAC.params}="${esc(JSON.stringify(primitiveValues(s, contextAt(frame, o.id, o.seed))))}"`;
  return out;
}

/** A rectangle with four equal round corners that SVG's own <rect> draws exactly, or null. */
function plainRect(o: ShapeObject, frame: number): { w: number; h: number; r: number } | null {
  if (o.source.kind !== 'rect') return null;
  const v = primitiveValues(o.source, contextAt(frame, o.id, o.seed));
  const w = v.w as number, h = v.h as number, r = v.radius as number;
  if (v.radiusLinked === false || v.cornerKind !== 'round' || !(w > 0 && h > 0) || r < 0 || r > Math.min(w, h) / 2) return null;
  return { w, h, r };
}

export function writeSvg(input: WriteSvgInput): WriteSvgResult {
  const { doc, width, height, frame } = input;
  const notes: string[] = [];
  const defs: string[] = [...(input.defs ?? [])];
  const idOf = idMaker();
  let gradients = 0;
  let elements = 0;

  const paintAttr = (paint: ResolvedPaint, prop: 'fill' | 'stroke', o: ShapeObject): string => {
    if (paint.kind === 'solid') return colorAttrs(paint.color, prop);
    const stops = renderStops(paint);
    if (paint.kind === 'conic') {
      notes.push(`${o.name}: a conic gradient has no SVG form, written as its middle colour`);
      return colorAttrs(stops[Math.floor(stops.length / 2)]?.color ?? '#000000', prop);
    }
    const id = `gac-gradient-${++gradients}`;
    const stopTags = stops.map(s => `<stop offset="${num(s.offset)}"${colorAttrs(s.color, 'stop-color')}/>`).join('');
    const [fx, fy] = paint.from, [tx, ty] = paint.to;
    const common = `id="${id}" gradientUnits="userSpaceOnUse" spreadMethod="pad"`;
    if (paint.kind === 'linear') defs.push(`<linearGradient ${common} x1="${num(fx)}" y1="${num(fy)}" x2="${num(tx)}" y2="${num(ty)}" gradientTransform="matrix(1 0 0 1 0 0)">${stopTags}</linearGradient>`);
    else if (isOval(paint)) defs.push(`<radialGradient ${common} cx="0" cy="0" r="1" fx="0" fy="0" gradientTransform="${matrix(ovalMatrix(paint))}">${stopTags}</radialGradient>`);
    else defs.push(`<radialGradient ${common} cx="${num(fx)}" cy="${num(fy)}" r="${num(Math.hypot(tx - fx, ty - fy))}" fx="${num(fx)}" fy="${num(fy)}" gradientTransform="matrix(1 0 0 1 0 0)">${stopTags}</radialGradient>`);
    return ` ${prop}="url(#${id})"`;
  };

  const writeShape = (o: ShapeObject): string | null => {
    const s = input.shape(o.id);
    if (!s) {
      notes.push(`${o.name}: could not be drawn at this frame, left out`);
      return null;
    }
    const rect = plainRect(o, frame);
    const parts: string[] = [];
    for (const item of s.items) {
      const source = o.style.items.find(x => x.id === item.itemId);
      const outlined = source?.type === 'stroke' && !item.stroke;
      const alpha = s.placement.opacity * item.opacity;
      const blend = CSS_BLEND[item.blend === 'normal' ? o.blend : item.blend];
      let a = ` ${GAC.shape}="${esc(o.id)}" ${GAC.item}="${esc(item.itemId)}"`;
      if (outlined) a += ` ${GAC.stroke}="${esc(JSON.stringify(source as StrokeItem))}"`;
      if (alpha < 1) a += ` opacity="${num(alpha)}"`;
      if (blend) a += ` style="mix-blend-mode:${blend}"`;
      if (item.stroke) {
        const k = item.stroke;
        a += ` fill="none"${paintAttr(item.paint, 'stroke', o)} stroke-width="${num(k.width)}"`;
        if (k.cap !== 'butt') a += ` stroke-linecap="${k.cap}"`;
        if (k.join !== 'miter') a += ` stroke-linejoin="${k.join}"`;
        if (k.miterLimit !== 4) a += ` stroke-miterlimit="${num(k.miterLimit)}"`;
      } else {
        a += paintAttr(item.paint, 'fill', o);
        if (item.fillRule === 'evenodd') a += ' fill-rule="evenodd"';
      }
      // The compile step keeps a fill or a plain stroke on the shape's own outline, so <rect> draws it exactly.
      const own = item.stroke || (!outlined && source?.type === 'fill');
      if (rect && own) parts.push(`<rect width="${num(rect.w)}" height="${num(rect.h)}"${rect.r > 0 ? ` rx="${num(rect.r)}"` : ''}${a}/>`);
      else parts.push(`<path d="${pathD(item)}"${a}/>`);
      elements++;
    }
    return `<g id="${idOf(o.name)}" inkscape:label="${esc(o.name)}" ${GAC.object}="${esc(o.id)}"${sourceAttrs(o, frame)} transform="${matrix(placementMatrix(s.placement))}">${parts.join('')}</g>`;
  };

  const writeOne = (o: DocObject): string | null => {
    if (o.kind === 'shape') return writeShape(o);
    const body = input.sketch(o.id);
    return body === null ? null : `<g id="${idOf(o.name)}" inkscape:label="${esc(o.name)}" ${GAC.object}="${esc(o.id)}">${body}</g>`;
  };

  const runs = runsOf(doc, input.order);
  const runOf = new Map(runs.flatMap((r, i) => r.ids.map(id => [id, i] as const)));
  const body: string[] = [];
  for (let i = 0; i < input.order.length; i++) {
    const id = input.order[i]!;
    const r = runOf.get(id);
    if (r === undefined) {
      const out = writeOne(doc.objects[id]!);
      if (out) body.push(out);
      continue;
    }
    const ids = runs[r]!.ids;
    const inner = ids.map(x => writeShape(doc.objects[x] as ShapeObject)).filter((x): x is string => !!x);
    if (inner.length) body.push(`<g ${GAC.run}="" style="isolation:isolate">${inner.join('')}</g>`);
    i += ids.length - 1;
  }

  const bg = input.background === 'black' ? `<rect width="${num(width)}" height="${num(height)}" fill="#000000"/>` : '';
  const meta = `<metadata id="${METADATA_ID}"><![CDATA[${input.metadata.replaceAll(']]>', ']]]]><![CDATA[>')}]]></metadata>`;
  const svg =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="${INKSCAPE_NS}" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}" style="isolation:isolate">\n` +
    `<!-- Frame ${frame}, written by gen-art-canvas. -->\n` +
    `${meta}\n` +
    (defs.length ? `<defs>${defs.join('')}</defs>\n` : '') +
    bg +
    body.join('\n') +
    `\n</svg>\n`;
  return { svg, elements, notes };
}

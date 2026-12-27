import { describe, expect, it } from 'vitest';
import { primitiveSource } from '@/features/geometry/primitives';
import type { DocumentV2, Paint, PrimitiveKind, ShapeObject } from '@/features/document/types';
import { fill, fixed, shapeDoc, shapeObject, stroke } from '@/test/shape-docs';
import { rect } from '../../../tests/fixtures/shapes/awkward';
import { documentSvg } from './document-svg';
import { GAC, METADATA_ID } from './gac-attrs';
import { colorAttrs, num } from './write';

const live = (id: string, kind: PrimitiveKind, values: Record<string, number | string | boolean>, more: Partial<ShapeObject> = {}): ShapeObject => {
  const o = shapeObject(id, [], [fill('#d62828')], more);
  return { ...o, source: primitiveSource(kind, values), transform: { ...o.transform, x: fixed(200), y: fixed(150) } };
};
const svgOf = async (doc: DocumentV2, background: 'black' | 'transparent' = 'transparent') => (await documentSvg({ doc, frame: 0, width: 1000, height: 1000, background, sketches: {}, defs: [] })).svg;
/** The drawing only: no header comment or metadata, so goldens stay readable. */
const drawing = (svg: string) => svg.replace(/<metadata[\s\S]*?<\/metadata>\n/, '').replace(/<!--.*-->\n/, '');

describe('SVG writer: one golden per shape kind (2.18)', () => {
  const kinds: [string, ShapeObject][] = [
    ['rect with four equal round corners', live('r', 'rect', { w: 120, h: 80, radius: 12 })],
    ['rect with a radius too big for <rect>', live('r', 'rect', { w: 120, h: 80, radius: 50 })],
    ['ellipse', live('e', 'ellipse', { w: 100, h: 60 })],
    ['polygon', live('p', 'polygon', { w: 100, h: 100, sides: 6 })],
    ['star', live('s', 'star', { w: 100, h: 100, sides: 5, inner: 0.5 })],
    ['path', shapeObject('a', [rect(0, 0, 50, 40)], [fill('#003049'), stroke(3, { cap: 'round', join: 'bevel' })])],
  ];
  for (const [name, o] of kinds) {
    it(name, async () => {
      expect(drawing(await svgOf(shapeDoc([o])))).toMatchSnapshot();
    });
  }
});

describe('SVG writer details', () => {
  it('writes the rect as <rect rx> only when SVG draws it the same', async () => {
    expect(await svgOf(shapeDoc([live('r', 'rect', { w: 120, h: 80, radius: 12 })]))).toMatch(/<rect width="120" height="80" rx="12"/);
    expect(await svgOf(shapeDoc([live('r', 'rect', { w: 120, h: 80, radius: 50 })]))).not.toMatch(/<rect width="120"/);
    expect(await svgOf(shapeDoc([live('r', 'rect', { w: 120, h: 80, radius: 12, cornerKind: 'chamfer' })]))).not.toMatch(/<rect width="120"/);
  });

  it('keeps transforms on each object, never baked into the path', async () => {
    const o = live('r', 'rect', { w: 100, h: 100 }, {});
    const turned = { ...o, transform: { ...o.transform, rotation: fixed(90) } };
    const svg = await svgOf(shapeDoc([turned]));
    expect(svg).toMatch(new RegExp(`${GAC.object}="r"[^>]*transform="matrix\\(0 1 -1 0 [^)]*\\)"`));
    expect(svg).toContain('<rect width="100" height="100"');
  });

  it('carries the source: kind and Params on live shapes, point ids and modes on paths', async () => {
    const svg = await svgOf(shapeDoc([live('s', 'star', { w: 100, h: 100, sides: 7 }), shapeObject('a', [rect(0, 0, 10, 10)])]));
    expect(svg).toContain(`${GAC.kind}="star"`);
    expect(svg).toMatch(new RegExp(`${GAC.params}="[^"]*&#34;sides&#34;:7`));
    expect(svg).toMatch(new RegExp(`${GAC.kind}="path" ${GAC.points}="[^"]+=0:corner,1:corner,2:corner,3:corner"`));
  });

  it('one element per paint item, stacked, sharing data-gac-shape', async () => {
    const o = shapeObject('a', [rect(0, 0, 50, 40)], [fill('#ff0000', 'f1'), fill('#00ff0080', 'f2'), stroke(2)]);
    const svg = await svgOf(shapeDoc([o]));
    const tags = [...svg.matchAll(new RegExp(`<(path|rect)[^>]*${GAC.shape}="a" ${GAC.item}="([^"]+)"`, 'g'))].map(m => m[2]);
    expect(tags).toEqual(['f1', 'f2', 's-1']);
    // 8-digit hex: the alpha goes to its own attribute.
    expect(svg).toContain('fill="#00ff00" fill-opacity="0.50196"');
  });

  it('gradients go in <defs> in user space with an explicit transform; an oval radial uses its matrix', async () => {
    const linear: Paint = { kind: 'linear', stops: [{ offset: 0, color: '#000000' }, { offset: 1, color: '#ffffff' }], from: [0, 0], to: [100, 0], spread: 'pad', space: 'srgb', aspect: 1 };
    const oval: Paint = { ...linear, kind: 'radial', from: [50, 50], to: [100, 50], aspect: 0.5 };
    const svg = await svgOf(shapeDoc([shapeObject('a', [rect(0, 0, 100, 100)], [{ ...fill(), paint: linear }]), shapeObject('b', [rect(0, 0, 100, 100)], [{ ...fill(), paint: oval }])]));
    expect(svg).toMatch(/<linearGradient id="gac-gradient-1" gradientUnits="userSpaceOnUse" spreadMethod="pad" x1="0" y1="0" x2="100" y2="0" gradientTransform="matrix\(1 0 0 1 0 0\)">/);
    expect(svg).toMatch(/<radialGradient id="gac-gradient-2" [^>]*cx="0" cy="0" r="1"[^>]*gradientTransform="matrix\(50 0 0 25 50 50\)"/);
    expect(svg).toContain('fill="url(#gac-gradient-2)"');
  });

  it('a dashed stroke is written as its outline, with the source stroke alongside', async () => {
    const dashed = stroke(4, { dash: { array: [10, 5], offset: fixed(0), alignToCorners: false } });
    const svg = await svgOf(shapeDoc([shapeObject('a', [rect(0, 0, 100, 100)], [dashed])]));
    expect(svg).toMatch(new RegExp(`<path d="[^"]+" ${GAC.shape}="a" ${GAC.item}="s-1" ${GAC.stroke}="[^"]*&#34;dash&#34;`));
    expect(svg).not.toContain('stroke-dasharray');
    expect(svg).not.toContain('stroke-width');
  });

  it('blends, opacity and fill rule; shapes in a run share an isolated group', async () => {
    const a = shapeObject('a', [rect(0, 0, 10, 10)], [{ ...fill(), opacity: fixed(0.5), blend: 'multiply' }]);
    const b = shapeObject('b', [rect(0, 0, 10, 10)], [fill()], { blend: 'add', opacity: fixed(0.4) });
    const c = shapeObject('c', [rect(0, 0, 10, 10)], [fill()]);
    c.style.fillRule = 'evenodd';
    const svg = await svgOf(shapeDoc([a, b, c]));
    expect(svg).toMatch(/opacity="0.5" style="mix-blend-mode:multiply"/);
    expect(svg).toMatch(/opacity="0.4" style="mix-blend-mode:plus-lighter"/);
    expect(svg).toContain('fill-rule="evenodd"');
    expect((svg.match(new RegExp(`${GAC.run}=""`, 'g')) ?? []).length).toBe(1);
  });

  it('names: inkscape:label keeps the name, the id is a sanitised unique one', async () => {
    const svg = await svgOf(shapeDoc([shapeObject('a', [rect(0, 0, 10, 10)], undefined, { name: '1 Big "Star" & co' }), shapeObject('b', [rect(0, 0, 10, 10)], undefined, { name: '1 Big "Star" & co' })]));
    expect(svg).toContain('id="o-1-Big-Star-co" inkscape:label="1 Big &#34;Star&#34; &#38; co"');
    expect(svg).toContain('id="o-1-Big-Star-co-2"');
  });

  it('the artboard is the viewBox, with a background rect; the document rides in metadata', async () => {
    const doc = shapeDoc([shapeObject('a', [rect(0, 0, 10, 10)], undefined, { name: 'has ]]> inside' })]);
    const svg = await svgOf(doc, 'black');
    expect(svg).toContain('viewBox="0 0 1000 1000"');
    expect(svg).toContain('<rect width="1000" height="1000" fill="#000000"/>');
    const cdata = new RegExp(`<metadata id="${METADATA_ID}"><!\\[CDATA\\[([\\s\\S]*)\\]\\]></metadata>`).exec(svg)![1]!;
    const back = JSON.parse(cdata.replaceAll(']]]]><![CDATA[>', ']]>')) as DocumentV2;
    expect(back.objects.a!.name).toBe('has ]]> inside');
    expect(back.root).toEqual(['a']);
  });

  it('numbers as Paper writes them', () => {
    expect([num(1), num(0.123456), num(-0.000001), num(1e-7), num(12345.678901)]).toEqual(['1', '0.12346', '0', '0', '12345.6789']);
    expect(colorAttrs('#abc', 'fill')).toBe(' fill="#aabbcc"');
    expect(colorAttrs('#ff000080', 'stop-color')).toBe(' stop-color="#ff0000" stop-opacity="0.50196"');
    expect(colorAttrs('red', 'stroke')).toBe(' stroke="red"');
  });
});

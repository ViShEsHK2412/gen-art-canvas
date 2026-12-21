// fast-check arbitraries for v1 documents (DocumentState): layers made from every preset and the node
// preset, with random fields, groups and tracks (including keys on params the code does not declare).
import fc from 'fast-check';
import type { Track } from '@/lib/animation';
import { BLEND_MODES, layerFromPreset, type DocumentState, type Layer } from '@/lib/document';
import { PRESETS } from '@/lib/presets';
import { NODE_PRESET } from '@/nodes/node-layer';

/** One layer per preset, made once (analysing code is the slow part). */
export const TEMPLATES: Layer[] = [...PRESETS, NODE_PRESET].map((p, i) => ({ ...layerFromPreset(p, [], 1), id: `t${i}` }));
const unit = fc.double({ min: 0, max: 1, noNaN: true });
const finite = (min: number, max: number) => fc.double({ min, max, noNaN: true });
const ease = fc.constantFrom('linear', 'smooth', 'hold' as const);

const v1Layer = (index: number) =>
  fc
    .record({
      template: fc.constantFrom(...TEMPLATES),
      name: fc.string({ minLength: 1, maxLength: 20 }),
      seed: fc.integer({ min: 0, max: 1e6 }),
      visible: fc.boolean(),
      locked: fc.boolean(),
      opacity: unit,
      blend: fc.constantFrom(...BLEND_MODES.map(b => b.value)),
      mask: fc.constantFrom('off', 'mask', 'inverted' as const),
      transform: fc.record({ x: finite(-20000, 20000), y: finite(-20000, 20000), scale: finite(0, 30), rotation: finite(-4000, 4000), anchorX: finite(-12, 12), anchorY: finite(-12, 12) }),
      group: fc.option(fc.constantFrom('g0', 'g1', 'g2'), { nil: null }),
    })
    .map(({ template, ...rest }): Layer => ({ ...template, ...rest, id: `L${index}` }));

export const v1State: fc.Arbitrary<DocumentState> = fc
  .integer({ min: 0, max: 6 })
  .chain(n => fc.tuple(...Array.from({ length: n }, (_, i) => v1Layer(i))))
  .chain(layers => {
    const params = (l: Layer) => ['@x', '@y', '@scale', '@rotation', 'ghost', ...l.params.map(p => p.key).filter(k => k !== 'graph')];
    const track = layers.length
      ? fc.constantFrom(...layers).chain(l =>
          fc.record({
            layerId: fc.constant(l.id),
            param: fc.constantFrom(...params(l)),
            keys: fc.array(fc.record({ id: fc.string({ minLength: 1, maxLength: 6 }), frame: fc.integer({ min: 0, max: 600 }), value: finite(-100, 100), ease }), { minLength: 1, maxLength: 3 }),
          }),
        )
      : fc.constant(null);
    return fc.record({
      layers: fc.constant(layers),
      groups: fc.constant(['g0', 'g1', 'g2'].filter(g => layers.some(l => l.group === g)).map((id, i) => ({ id, name: `Group ${i}`, visible: i !== 1, locked: i === 2, opacity: 0.5 + i / 10, collapsed: i === 0 }))),
      tracks: layers.length ? fc.uniqueArray(track as fc.Arbitrary<Track>, { maxLength: 5, selector: t => `${t.layerId}/${t.param}` }) : fc.constant([]),
      selectedId: fc.constant(layers.at(-1)?.id ?? null),
      artboard: fc.oneof(fc.constant('auto' as const), fc.record({ width: fc.integer({ min: 1, max: 4000 }), height: fc.integer({ min: 1, max: 4000 }) })),
      duration: fc.integer({ min: 1, max: 36_000 }),
      loop: fc.boolean(),
    });
  });

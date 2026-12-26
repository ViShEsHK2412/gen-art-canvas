import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Track } from '@/lib/animation';
import { layerFromPreset, type DocumentState, type Layer, type LayerGroup } from '@/lib/document';
import { fromProjectFile } from '@/lib/project-file';
import { toProjectFile } from '@/test/v1-writer';
import { v1State } from '@/test/v1-arbitrary';
import { PRESETS } from '@/lib/presets';
import { EMPTY_GRAPH, NODE_PRESET } from '@/nodes/node-layer';
import { docView as toLegacy } from './views';
import { withoutSelection } from '@/test/v1-oracle';
import { fromLegacy, migrateV1 } from './migrate';
import { parseDocument } from './schema';

const DIR = 'tests/fixtures/projects';
const noFiles = () => Promise.reject(new Error('inline'));

/** A fixture and how to read its code files. */
function fixture(name: string): { raw: unknown; readCode: (path: string) => Promise<string> } {
  if (!name.startsWith('folder-')) return { raw: JSON.parse(readFileSync(`${DIR}/${name}.json`, 'utf8')), readCode: noFiles };
  return { raw: JSON.parse(readFileSync(`${DIR}/${name}/project.json`, 'utf8')), readCode: async path => readFileSync(`${DIR}/${name}/${path}`, 'utf8') };
}

/** v1's state with tracks and groups in document order (compared here as sets), the one change v2 makes. */
const expected = (v1: DocumentState): DocumentState => canonical(v1);
const byKey = <T>(list: readonly T[], key: (x: T) => string) => [...list].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
const canonical = (s: DocumentState): DocumentState => ({
  ...withoutSelection(s),
  groups: byKey(s.groups, g => g.id),
  tracks: byKey(s.tracks, t => `${t.layerId}\u0000${t.param}`),
});

async function bothWays(raw: unknown, readCode: (path: string) => Promise<string>) {
  const v1 = await fromProjectFile(raw, readCode);
  const v2 = await migrateV1(raw, readCode);
  return { v1, v2, legacy: canonical(toLegacy(v2.doc, v2.session)) };
}

describe('migrating the fixtures', () => {
  const names = JSON.parse(readFileSync(`${DIR}/index.json`, 'utf8')) as string[];
  for (const name of names) {
    it(`${name}: the legacy view equals v1's document, and the v2 document is valid`, async () => {
      const { raw, readCode } = fixture(name);
      const { v1, v2, legacy } = await bothWays(raw, readCode);
      expect(legacy).toEqual(expected(v1.doc));
      expect(v2.problems).toEqual(v1.problems);
      expect(v2.doc.name).toBe(v1.name);
      const parsed = parseDocument(v2.doc);
      expect(parsed.ok ? [] : parsed.problems).toEqual([]);
    });
  }

  it('reports a missing code file with the same words as v1', async () => {
    const { raw, readCode } = fixture('folder-missing-code');
    const { v2 } = await bothWays(raw, readCode);
    expect(v2.problems).toEqual(['Rings: its code file sketches/rings-missing.js is missing. The layer is empty.']);
  });

  it('turns node layers into generators with a structured graph, and groups into pass-through groups', async () => {
    const node = await migrateV1(fixture('composite-node-clipper').raw, noFiles);
    const gen = Object.values(node.doc.objects)[0]!;
    expect(gen.kind).toBe('generator');
    if (gen.kind !== 'generator') return;
    expect(gen.noise).toBe(1);
    expect(gen.graph.nodes.map(n => n.type)).toContain('boolean');
    expect(Object.keys(gen.params)).not.toContain('graph');

    const grouped = await migrateV1(fixture('composite-groups').raw, noFiles);
    const groups = Object.values(grouped.doc.objects).filter(o => o.kind === 'group');
    expect(groups).toHaveLength(1);
    const g = groups[0]!;
    expect(g.kind === 'group' && g.isolate).toBe(false);
    expect(grouped.doc.root).toContain(g.id);
  });

  it('keeps v1 version errors', async () => {
    await expect(migrateV1({ format: 'gen-art-canvas', version: 9, layers: [] }, noFiles)).rejects.toThrow('saved by a newer version');
    await expect(migrateV1({ version: 1 }, noFiles)).rejects.toThrow('not a gen-art-canvas project');
  });
});

describe('the edges v1 never checked', () => {
  const base = layerFromPreset(PRESETS.find(p => p.runtime === 'canvas')!, [], 1);
  const stateOf = (layers: Layer[], groups: LayerGroup[] = [], tracks: Track[] = []): DocumentState => ({ layers, groups, selectedId: null, artboard: 'auto', tracks, duration: 600, loop: true });

  it('gives a new id to an id with a slash, a doubled id and a group id that clashes with a layer', () => {
    const state = stateOf(
      [{ ...base, id: 'a/b' }, { ...base, id: 'dup' }, { ...base, id: 'dup' }, { ...base, id: 'g1', group: 'g1' }],
      [{ id: 'g1', name: 'G', visible: true, locked: false, opacity: 1, collapsed: false }],
    );
    const { doc } = fromLegacy(state, 'Edges');
    const parsed = parseDocument(doc);
    expect(parsed.ok ? [] : parsed.problems).toEqual([]);
    expect(Object.keys(doc.objects)).toHaveLength(5);
    expect(doc.objects.g1?.kind).toBe('sketch'); // the layer keeps its id; the group moves
  });

  it('records a node graph it cannot read and leaves the generator empty', () => {
    const node = layerFromPreset(NODE_PRESET, [], 1);
    const { doc, problems } = fromLegacy(stateOf([{ ...node, name: 'Nodes', values: { ...node.values, graph: '{not json' } }]), 'Broken');
    expect(problems).toEqual(['Nodes: its node graph could not be read. The layer is empty.']);
    const gen = Object.values(doc.objects)[0]!;
    expect(gen.kind === 'generator' && gen.graph).toEqual(EMPTY_GRAPH);
  });

  it('drops keys for a param name no parameter can have, and says so', () => {
    const key = { id: 'k', frame: 0, value: 1, ease: 'linear' as const };
    const state = stateOf([{ ...base, id: 'a', name: 'Waves' }], [], [{ layerId: 'a', param: 'x/y', keys: [key] }, { layerId: 'a', param: 'ghost', keys: [key] }]);
    const { doc, problems } = fromLegacy(state, 'Names');
    expect(problems).toEqual(['Waves: keys for "x/y" were dropped: no parameter can have that name.']);
    const a = doc.objects.a!;
    expect(a.kind === 'sketch' && Object.keys(a.params)).toContain('ghost');
    expect(parseDocument(doc).ok).toBe(true);
  });

  it('keeps unchanged layers identical between two views', () => {
    const state = stateOf([{ ...base, id: 'a' }, { ...base, id: 'b' }]);
    const { doc, session } = fromLegacy(state, 'Memo');
    const first = toLegacy(doc, session);
    const changed = { ...doc, objects: { ...doc.objects, b: { ...doc.objects.b!, name: 'Renamed' } } };
    const second = toLegacy(changed, session);
    expect(second.layers[0]).toBe(first.layers[0]);
    expect(second.layers[1]).not.toBe(first.layers[1]);
    expect(second.layers[1]!.name).toBe('Renamed');
  });
});

describe('random v1 documents', () => {
  it('saved by v1 and opened both ways, give the same document (and a valid v2 one)', { timeout: 60_000 }, async () => {
    await fc.assert(
      fc.asyncProperty(v1State, async state => {
        const file = JSON.parse(JSON.stringify(toProjectFile(state, 'Random', true)));
        const { v1, v2, legacy } = await bothWays(file, noFiles);
        expect(legacy).toEqual(expected(v1.doc));
        const parsed = parseDocument(v2.doc);
        expect(parsed.ok ? [] : parsed.problems).toEqual([]);
      }),
      { numRuns: 150 },
    );
  });
});

import { describe, expect, it } from 'vitest';
import { emptyDocument, type DocumentState } from '@/lib/document';
import { reduce } from '@/test/v1-reduce';
import { createAppStore } from '@/features/document/app-store';
import { fromLegacy } from '@/features/document/migrate';
import { PRESETS } from '@/lib/presets';
import { fromProjectFile, ProjectError } from './project-file';
import { toProjectFile } from '@/test/v1-writer';

const withoutTime = (f: ReturnType<typeof toProjectFile>) => ({ ...f, savedAt: '' });

function starter(): DocumentState {
  let doc = reduce(emptyDocument(), { type: 'add', preset: PRESETS[0]! });
  doc = reduce(doc, { type: 'add', preset: PRESETS[1]! });
  return doc;
}

describe('project file', () => {
  it('round-trips a document saved inline', async () => {
    const doc = starter();
    const file = toProjectFile(doc, 'Test', true);
    const back = await fromProjectFile(JSON.parse(JSON.stringify(file)), () => Promise.reject(new Error('inline')));
    expect(back.problems).toEqual([]);
    expect(back.name).toBe('Test');
    expect(withoutTime(toProjectFile(back.doc, 'Test', true))).toEqual(withoutTime(file));
  });

  it('round-trips groups, masks, transforms and keys', async () => {
    let doc = starter();
    const [a, b] = doc.layers;
    doc = reduce(doc, { type: 'group', ids: [a!.id, b!.id], name: 'Pair' });
    doc = reduce(doc, { type: 'set', id: b!.id, patch: { mask: 'mask', blend: 'screen', opacity: 0.5 } });
    doc = reduce(doc, { type: 'transform', id: a!.id, patch: { x: 12, rotation: 30 } });
    const key = a!.params.find(p => p.kind === 'number')!.key;
    doc = reduce(doc, { type: 'toggleKey', id: a!.id, key, frame: 0 });
    doc = reduce(doc, { type: 'toggleKey', id: a!.id, key, frame: 60 });
    const file = toProjectFile(doc, 'Keys', true);
    const back = await fromProjectFile(JSON.parse(JSON.stringify(file)), () => Promise.reject(new Error('inline')));
    expect(withoutTime(toProjectFile(back.doc, 'Keys', true))).toEqual(withoutTime(file));
    expect(back.doc.tracks.length).toBeGreaterThan(0);
  });

  it('reads code from files for folder saves', async () => {
    const doc = starter();
    const file = toProjectFile(doc, 'Folder', false);
    const codes = new Map(doc.layers.map(l => [file.layers.find(s => s.id === l.id)!.file!, l.code]));
    const back = await fromProjectFile(file, path => Promise.resolve(codes.get(path)!));
    expect(back.doc.layers.map(l => l.code)).toEqual(doc.layers.map(l => l.code));
  });

  it('refuses files that are not projects, and newer formats', async () => {
    await expect(fromProjectFile({ hello: 1 }, () => Promise.resolve(''))).rejects.toBeInstanceOf(ProjectError);
    await expect(fromProjectFile({ format: 'gen-art-canvas', version: 999 }, () => Promise.resolve(''))).rejects.toThrow('newer version');
  });
});

describe('document', () => {
  it('sets the artboard', () => {
    const doc = reduce(emptyDocument(), { type: 'artboard', size: { width: 800, height: 600 } });
    expect(doc.artboard).toEqual({ width: 800, height: 600 });
  });

  it('adds and removes layers', () => {
    const doc = starter();
    expect(doc.layers).toHaveLength(2);
    expect(doc.layers[1]!.name).toBe(PRESETS[1]!.name);
    expect(reduce(doc, { type: 'remove', id: doc.layers[0]!.id }).layers).toHaveLength(1);
  });

  it('undoes and redoes one step at a time', () => {
    const store = createAppStore(fromLegacy(emptyDocument(), ''));
    store.dispatch({ type: 'add', preset: PRESETS[0]! });
    store.dispatch({ type: 'artboard', size: { width: 500, height: 500 } });
    store.undo();
    expect(store.getState().artboard).toBe('auto');
    expect(store.getState().layers).toHaveLength(1);
    store.undo();
    expect(store.getState().layers).toHaveLength(0);
    expect(store.getHistory().canUndo).toBe(false);
    store.redo();
    expect(store.getState().layers).toHaveLength(1);
  });
});

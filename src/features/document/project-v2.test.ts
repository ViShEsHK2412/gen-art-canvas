import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ProjectError } from '@/lib/project-file';
import { documentV2 } from '@/test/document-arbitrary';
import { fromProject, toProjectV2 } from './project-v2';
import { parseDocument } from './schema';

const DIR = 'tests/fixtures/projects';
const noFiles = () => Promise.reject(new Error('inline'));

function fixture(name: string): { raw: unknown; readCode: (path: string) => Promise<string> } {
  if (!name.startsWith('folder-')) return { raw: JSON.parse(readFileSync(`${DIR}/${name}.json`, 'utf8')), readCode: noFiles };
  return { raw: JSON.parse(readFileSync(`${DIR}/${name}/project.json`, 'utf8')), readCode: async path => readFileSync(`${DIR}/${name}/${path}`, 'utf8') };
}

/** Saves as a folder (through JSON text, as on disk) and opens it again. */
async function viaFolder(doc: Parameters<typeof toProjectV2>[0]) {
  const { project, files } = toProjectV2(doc, { inline: false });
  return fromProject(JSON.parse(JSON.stringify(project, null, 2)), async path => {
    if (!(path in files)) throw new Error(`no file ${path}`);
    return files[path]!;
  });
}

describe('v1 fixtures saved as v2', () => {
  const names = JSON.parse(readFileSync(`${DIR}/index.json`, 'utf8')) as string[];
  for (const name of names) {
    it(`${name}: opens, saves as v2 (folder and single file) and reopens equal`, async () => {
      const { raw, readCode } = fixture(name);
      const first = await fromProject(raw, readCode);
      const folder = await viaFolder(first.doc);
      expect(folder.doc).toEqual(first.doc);
      expect(folder.problems).toEqual([]);
      const single = await fromProject(JSON.parse(JSON.stringify(toProjectV2(first.doc, { inline: true }).project)), noFiles);
      expect(single.doc).toEqual(first.doc);
      expect(single.session.selection).toEqual(folder.session.selection);
    });
  }
});

describe('version 2 files', () => {
  it('round-trip random documents, code in files or inline', { timeout: 60_000 }, async () => {
    await fc.assert(
      fc.asyncProperty(documentV2, async doc => {
        expect((await viaFolder(doc)).doc).toEqual(doc);
        expect((await fromProject(JSON.parse(JSON.stringify(toProjectV2(doc, { inline: true }).project)), noFiles)).doc).toEqual(doc);
      }),
      { numRuns: 100 },
    );
  });

  it('a folder save puts each sketch in its own readable file, unique even when names clash', () => {
    const base = fc.sample(documentV2, { numRuns: 50, seed: 7 }).find(d => Object.values(d.objects).some(o => o.kind === 'sketch'))!;
    const sketch = Object.values(base.objects).find(o => o.kind === 'sketch')!;
    const twin = { ...sketch, id: `x${sketch.id.slice(-6).padStart(6, 'a')}`, code: '// twin' };
    const other = { ...sketch, id: `y${twin.id.slice(1)}`, code: '// other' };
    const doc = { ...base, root: [...base.root, twin.id, other.id], objects: { ...base.objects, [twin.id]: twin, [other.id]: other } };
    const { project, files } = toProjectV2(doc, { inline: false });
    const objects = project.objects as Record<string, { file?: string; code?: string }>;
    expect(objects[twin.id]!.code).toBeUndefined();
    expect(objects[twin.id]!.file).toMatch(/^sketches\/.+\.js$/);
    expect(objects[twin.id]!.file).not.toBe(objects[other.id]!.file);
    expect(files[objects[twin.id]!.file!]).toBe('// twin');
    expect(files[objects[other.id]!.file!]).toBe('// other');
  });

  it('a missing code file is a problem, and the layer opens empty', async () => {
    const doc = fc.sample(documentV2, { numRuns: 50, seed: 3 }).find(d => Object.values(d.objects).some(o => o.kind === 'sketch'))!;
    const { project } = toProjectV2(doc, { inline: false });
    const m = await fromProject(JSON.parse(JSON.stringify(project)), () => Promise.reject(new Error('gone')));
    expect(m.problems.length).toBeGreaterThan(0);
    expect(m.problems[0]).toMatch(/its code file sketches\/.+ is missing/);
    expect(Object.values(m.doc.objects).filter(o => o.kind === 'sketch').every(o => o.code === '')).toBe(true);
  });

  it('a newer format, a non-project and a damaged file are refused with a message', async () => {
    await expect(fromProject({ format: 'gen-art-canvas', version: 3 }, noFiles)).rejects.toThrow('saved by a newer version (format 3)');
    await expect(fromProject({ hello: 1 }, noFiles)).rejects.toBeInstanceOf(ProjectError);
    await expect(fromProject({ format: 'gen-art-canvas', version: 2, name: 'x' }, noFiles)).rejects.toThrow('damaged');
  });

  it('a 300,000-object file is refused in 200 ms', async () => {
    const objects: Record<string, unknown> = {};
    for (let i = 0; i < 300_000; i++) objects[`o${i}`] = { id: `o${i}`, kind: 'group' };
    // Parsed from text, as a file arrives.
    const raw: unknown = JSON.parse(JSON.stringify({ format: 'gen-art-canvas', version: 2, name: 'Huge', artboard: 'auto', duration: 60, loop: true, root: [], objects, assets: {}, markers: [] }));
    const t0 = performance.now();
    await expect(fromProject(raw, noFiles)).rejects.toThrow('at most 200,000 objects');
    expect(performance.now() - t0).toBeLessThan(200);
  });

  it('the saved file is valid against the schema once its code is read back', async () => {
    const doc = fc.sample(documentV2, { numRuns: 1, seed: 11 })[0]!;
    expect(parseDocument(toProjectV2(doc, { inline: true }).project).ok).toBe(true);
  });
});

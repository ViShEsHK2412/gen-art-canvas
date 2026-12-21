// The v1 project format: what is saved, and how it becomes a document again. Pure: no browser APIs.
// In src/lib so the v2 migration (src/features/document/migrate.ts) reads v1 files with these exact rules.
import { slug } from '@/lib/text';
import { DEFAULT_DURATION, emptyDocument, MAX_DURATION, tidyLayers, type Artboard, type BlendMode, type DocumentState, type Layer } from '@/lib/document';
import type { Ease, Key, Track } from '@/lib/animation';
import { analyzeSketch, mergeValues, type ParamValues } from '@/lib/params';
import { normalizeLibraries } from '@/lib/libraries';
import type { P5Major, Runtime } from '@/lib/presets';
import { isIdentity, readTransform, type LayerTransform, type MaskMode } from '@/lib/transform';
import type { LayerGroup } from '@/lib/document';

export const FORMAT = 'gen-art-canvas';
export const VERSION = 1;

export interface SavedLayer {
  id: string;
  name: string;
  runtime: Runtime;
  p5: P5Major;
  /** Add-on library ids. Absent in files saved before libraries existed. */
  libraries?: string[];
  /** Path of the sketch's code inside the project folder, or the code itself in a single-file save. */
  file?: string;
  code?: string;
  seed: number;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blend: BlendMode;
  values: ParamValues;
  /** Absent when the layer was never moved. */
  transform?: LayerTransform;
  /** Absent when off. */
  mask?: MaskMode;
  group?: string;
}

export interface ProjectFile {
  format: typeof FORMAT;
  version: number;
  name: string;
  savedAt: string;
  artboard: Artboard;
  duration: number;
  loop: boolean;
  layers: SavedLayer[];
  /** Absent in files saved before layer groups. */
  groups?: LayerGroup[];
  tracks: Track[];
}

/** File name for a layer's code: readable, unique, stable for the layer. */
export function sketchPath(layer: Pick<Layer, 'id' | 'name'>): string {
  return `sketches/${slug(layer.name)}-${layer.id.slice(-6)}.js`;
}

/** The document as a project file. `inline` puts code in the file (autosave, single-file download). */
export function toProjectFile(doc: DocumentState, name: string, inline: boolean): ProjectFile {
  return {
    format: FORMAT,
    version: VERSION,
    name,
    savedAt: new Date().toISOString(),
    artboard: doc.artboard,
    duration: doc.duration,
    loop: doc.loop,
    layers: doc.layers.map(l => ({
      id: l.id,
      name: l.name,
      runtime: l.runtime,
      p5: l.p5,
      ...(l.libraries.length ? { libraries: l.libraries } : {}),
      ...(inline ? { code: l.code } : { file: sketchPath(l) }),
      seed: l.seed,
      visible: l.visible,
      locked: l.locked,
      opacity: l.opacity,
      blend: l.blend,
      values: l.values,
      ...(isIdentity(l.transform) && l.transform.anchorX === 0.5 && l.transform.anchorY === 0.5 ? {} : { transform: l.transform }),
      ...(l.mask !== 'off' ? { mask: l.mask } : {}),
      ...(l.group ? { group: l.group } : {}),
    })),
    ...(doc.groups.length ? { groups: doc.groups } : {}),
    tracks: doc.tracks,
  };
}

export class ProjectError extends Error {}

const BLENDS = new Set<BlendMode>(['normal', 'add', 'screen', 'multiply', 'overlay', 'difference', 'lighten', 'darken']);
const EASES = new Set<Ease>(['linear', 'smooth', 'hold']);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/**
 * A project file back into a document. Tolerant of what it can repair (a missing seed, an unknown blend
 * mode), strict about what it cannot (not a project at all). `readCode` supplies code for folder saves.
 */
export async function fromProjectFile(raw: unknown, readCode: (path: string) => Promise<string>): Promise<{ doc: DocumentState; name: string; problems: string[] }> {
  const p = raw as Partial<ProjectFile> | null;
  if (!p || typeof p !== 'object' || p.format !== FORMAT) throw new ProjectError('This is not a gen-art-canvas project: project.json has no "format": "gen-art-canvas".');
  if (typeof p.version !== 'number' || p.version > VERSION) throw new ProjectError(`This project was saved by a newer version (format ${String(p.version)}). Update the app to open it.`);
  const problems: string[] = [];
  const layers: Layer[] = [];
  for (const [i, s] of (Array.isArray(p.layers) ? p.layers : []).entries()) {
    const name = typeof s?.name === 'string' && s.name.trim() ? s.name.slice(0, 120) : `Layer ${i + 1}`;
    let code = typeof s?.code === 'string' ? s.code : '';
    if (!code && typeof s?.file === 'string') {
      try {
        code = await readCode(s.file);
      } catch {
        problems.push(`${name}: its code file ${s.file} is missing. The layer is empty.`);
      }
    }
    const a = analyzeSketch(code);
    const runtime: Runtime = s?.runtime === 'canvas' || s?.runtime === 'pixi' ? s.runtime : 'p5';
    const values = a.ok ? mergeValues(a.params, (s?.values ?? {}) as ParamValues) : {};
    layers.push({
      id: typeof s?.id === 'string' && s.id ? s.id : `layer-loaded-${i}`,
      name,
      runtime,
      p5: s?.p5 === '1' || s?.p5 === 'q5' ? s.p5 : '2',
      libraries: normalizeLibraries(Array.isArray(s?.libraries) ? s.libraries : []),
      code,
      draft: code,
      runnable: a.ok ? a.runnable : '',
      params: a.ok ? a.params : [],
      values,
      problem: a.ok ? null : a.problem,
      seed: Math.max(0, Math.round(num(s?.seed, 0))),
      visible: s?.visible !== false,
      locked: s?.locked === true,
      opacity: Math.max(0, Math.min(1, num(s?.opacity, 1))),
      blend: BLENDS.has(s?.blend as BlendMode) ? (s!.blend as BlendMode) : 'normal',
      run: 0,
      transform: readTransform(s?.transform),
      mask: s?.mask === 'mask' || s?.mask === 'inverted' ? s.mask : 'off',
      group: typeof s?.group === 'string' && s.group ? s.group : null,
    });
  }
  // Groups: the ones some layer belongs to; a layer naming an unknown group gets one made for it.
  const groups: LayerGroup[] = [];
  const savedGroups = Array.isArray(p.groups) ? p.groups : [];
  for (const id of new Set(layers.map(l => l.group).filter((g): g is string => !!g))) {
    const g = savedGroups.find(x => x && x.id === id);
    groups.push({
      id,
      name: typeof g?.name === 'string' && g.name.trim() ? g.name.slice(0, 120) : `Group ${groups.length + 1}`,
      visible: g?.visible !== false,
      locked: g?.locked === true,
      opacity: Math.max(0, Math.min(1, num(g?.opacity, 1))),
      collapsed: g?.collapsed === true,
    });
  }
  const ids = new Set(layers.map(l => l.id));
  const tracks: Track[] = (Array.isArray(p.tracks) ? p.tracks : [])
    .filter(t => t && ids.has(t.layerId) && typeof t.param === 'string' && Array.isArray(t.keys))
    .map(t => ({
      layerId: t.layerId,
      param: t.param,
      keys: t.keys
        .filter((k: Key) => k && typeof k.frame === 'number' && k.value !== undefined)
        .map((k: Key, j: number) => ({ id: typeof k.id === 'string' ? k.id : `key-loaded-${j}`, frame: Math.max(0, Math.round(k.frame)), value: k.value, ease: EASES.has(k.ease) ? k.ease : 'smooth' }))
        .sort((a: Key, b: Key) => a.frame - b.frame),
    }))
    .filter(t => t.keys.length > 0);
  const art = p.artboard;
  const artboard: Artboard = art && typeof art === 'object' && num(art.width, 0) >= 1 && num(art.height, 0) >= 1 ? { width: Math.round(art.width), height: Math.round(art.height) } : 'auto';
  const doc: DocumentState = {
    ...emptyDocument(),
    layers: tidyLayers(layers),
    groups,
    selectedId: layers.at(-1)?.id ?? null,
    artboard,
    tracks,
    duration: Math.max(1, Math.min(MAX_DURATION, Math.round(num(p.duration, DEFAULT_DURATION)))),
    loop: p.loop !== false,
  };
  return { doc, name: typeof p.name === 'string' && p.name.trim() ? p.name : 'Untitled project', problems };
}

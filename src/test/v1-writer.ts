// v1's project writer, kept so tests can make v1 files for the v1 reader (1.21): the app writes only
// version 2 (project-v2.ts). Moved from src/lib/project-file.ts unchanged.
import type { DocumentState } from '@/lib/document';
import { FORMAT, sketchPath, VERSION, type ProjectFile } from '@/lib/project-file';
import { isIdentity } from '@/lib/transform';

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

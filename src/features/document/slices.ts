// The slices panels subscribe to (Phase 1, 1.5). A layer's shell is everything about it except what a
// slider or the code editor changes many times a second (its values, code and draft), so the panels
// that show layers as rows or pictures do not re-render while a parameter is scrubbed.
import type { DocView as DocumentState, GroupView as LayerGroup, LayerView as Layer } from './views';
import { isTransformKey } from '@/lib/transform';
import type { Track } from '@/lib/animation';
import { isNodeLayer } from '@/nodes/node-layer';
import { linkView } from './views';

export type LayerShell = Omit<Layer, 'values' | 'code' | 'draft'> & {
  /** A node layer (its code is the node template). */
  node: boolean;
};

const SHELL_KEYS = ['id', 'name', 'runtime', 'p5', 'libraries', 'visible', 'locked', 'opacity', 'blend', 'seed', 'transform', 'mask', 'group', 'runnable', 'params', 'problem', 'run'] as const satisfies readonly (keyof LayerShell)[];

/**
 * A function from layers to their shells, each shell kept (same object) while its fields are the
 * same. One per subscriber: it remembers the shells it handed out last.
 */
export function createShells(): (layers: readonly Layer[]) => LayerShell[] {
  let last = new Map<string, LayerShell>();
  return layers => {
    const next = new Map<string, LayerShell>();
    const out = layers.map(l => {
      const was = last.get(l.id);
      const node = isNodeLayer(l);
      const shell = was && was.node === node && SHELL_KEYS.every(k => sameField(was[k], l[k])) ? was : ({ ...pick(l), node } as LayerShell);
      linkView(shell, l); // always: a reused shell must read the newest object (its keys may have changed)
      next.set(l.id, shell);
      return shell;
    });
    last = next;
    return out;
  };
}

/** The legacy view builds a layer's transform and libraries afresh with the layer: compare their contents. */
function sameField(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every(k => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function pick(l: Layer): Omit<LayerShell, 'node'> {
  const out = {} as Record<string, unknown>;
  for (const k of SHELL_KEYS) out[k] = l[k];
  return out as Omit<LayerShell, 'node'>;
}

const NO_TRACKS: readonly Track[] = [];

/** The selected layer whole, with what the inspector shows around it. */
export interface SelectedSlice {
  layer: Layer | null;
  tracks: readonly Track[];
  group: LayerGroup | undefined;
  canMask: boolean;
  groupLocked: boolean;
  artboard: DocumentState['artboard'];
}

export function selectedSlice(s: DocumentState): SelectedSlice {
  const i = s.layers.findIndex(l => l.id === s.selectedId);
  const layer = s.layers[i] ?? null;
  const group = layer?.group ? s.groups.find(g => g.id === layer.group) : undefined;
  return {
    layer,
    tracks: layer ? s.tracks.filter(t => t.layerId === layer.id) : NO_TRACKS,
    group,
    canMask: !!layer && i > 0 && s.layers[i - 1]!.group === layer.group,
    groupLocked: !!group?.locked,
    artboard: s.artboard,
  };
}

/** Keyframed transforms: the canvas follows the playhead only when there is one. */
export const transformTracksOf = (s: DocumentState): Track[] => s.tracks.filter(t => isTransformKey(t.param) && t.keys.length);

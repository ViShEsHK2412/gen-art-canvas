// Align, distribute and tidy as commands (2.16): Ctrl+K finds every one; Alt+A/D/W/S/V are Figma's
// keys. Alt+H stays the HUD (0.12), so Align horizontal centres has no key. Each run is one undo step.
import type { IconName } from '@/design-system/icon-names';
import { display } from '@/features/canvas/display';
import { sceneIndex } from '@/features/canvas/scene';
import type { Adjustable } from '@/features/document/adjust';
import { moveEach, movedBy } from '@/features/document/ops';
import type { DocumentStore } from '@/features/document/store';
import { useCommands, type Command } from '@/features/input/commands';
import { outlineOf } from '../hit-test';
import { align, distribute, evenGap, tidy, unionOf, type AlignOp, type Axis, type Boxed, type Move } from './align';

export type ArrangeOp = AlignOp | 'distribute-x' | 'distribute-y' | 'tidy';

export interface ArrangeDeps {
  store: DocumentStore;
  frame: () => number;
  /** The artboard's size: one object aligns to it. */
  artboard: () => { width: number; height: number };
  /** Offers a distribute's spacing to Adjust last action (2.17). */
  adjust?: (a: Adjustable) => void;
}

export const ARRANGE: readonly { op: ArrangeOp; label: string; icon: IconName; keys?: string[]; keywords: string[]; min: number }[] = [
  { op: 'left', label: 'Align left', icon: 'align-left', keys: ['Alt+KeyA'], keywords: ['edges'], min: 1 },
  { op: 'center', label: 'Align horizontal centres', icon: 'align-center-x', keywords: ['center', 'middle'], min: 1 },
  { op: 'right', label: 'Align right', icon: 'align-right', keys: ['Alt+KeyD'], keywords: ['edges'], min: 1 },
  { op: 'top', label: 'Align top', icon: 'align-top', keys: ['Alt+KeyW'], keywords: ['edges'], min: 1 },
  { op: 'middle', label: 'Align vertical centres', icon: 'align-center-y', keys: ['Alt+KeyV'], keywords: ['center', 'middle'], min: 1 },
  { op: 'bottom', label: 'Align bottom', icon: 'align-bottom', keys: ['Alt+KeyS'], keywords: ['edges'], min: 1 },
  { op: 'distribute-x', label: 'Distribute horizontal spacing', icon: 'distribute-x', keywords: ['space evenly', 'gaps'], min: 3 },
  { op: 'distribute-y', label: 'Distribute vertical spacing', icon: 'distribute-y', keywords: ['space evenly', 'gaps'], min: 3 },
  { op: 'tidy', label: 'Tidy up', icon: 'tidy', keywords: ['grid', 'arrange', 'space evenly'], min: 2 },
];

/** The selection's movable objects with their visible boxes. */
export function arrangeItems({ store, frame }: Pick<ArrangeDeps, 'store' | 'frame'>): Boxed[] {
  const { doc, session } = store.getState();
  const f = frame();
  const out: Boxed[] = [];
  for (const id of session.selection) {
    if (!movedBy(doc, [id]).length) continue;
    const box = outlineOf(doc, id, { frame: f, zoom: 1, mask: i => display.mask(i), box: i => sceneIndex.get(i) })?.bbox;
    if (box) out.push({ id, box });
  }
  return out;
}

/** How many selected objects an arrange op would move: cheap, for enabling buttons on every change. */
export function movableCount(store: DocumentStore): number {
  const { doc, session } = store.getState();
  return session.selection.filter(id => movedBy(doc, [id]).length > 0).length;
}

/** The fewest objects `op` needs. */
export const minFor = (op: ArrangeOp) => ARRANGE.find(a => a.op === op)?.min ?? 1;

/** The moves `op` makes now: aligning one object lines it up on the artboard. */
export function arrangeMoves(op: ArrangeOp, items: readonly Boxed[], artboard: { width: number; height: number }): Move[] {
  if (op === 'tidy') return tidy(items);
  if (op === 'distribute-x' || op === 'distribute-y') return distribute(items, op.slice(-1) as Axis);
  const ref = items.length === 1 ? { x: 0, y: 0, w: artboard.width, h: artboard.height } : unionOf(items.map(i => i.box));
  return ref ? align(items, op, ref) : [];
}

/** Registers the commands and returns how to run one (the Inspector's buttons use the same). */
export function useArrange(deps: ArrangeDeps): { run: (op: ArrangeOp) => void; enabled: (op: ArrangeOp) => boolean } {
  const min = minFor;
  const enabled = (op: ArrangeOp) => movableCount(deps.store) >= min(op);
  const run = (op: ArrangeOp) => {
    const items = arrangeItems(deps);
    if (items.length < min(op)) return;
    const moves = arrangeMoves(op, items, deps.artboard());
    if (!moves.length) return;
    const label = ARRANGE.find(a => a.op === op)!.label;
    const frame = deps.frame();
    deps.store.apply(moveEach(moves, frame), { label });
    if (op === 'distribute-x' || op === 'distribute-y') {
      const axis = op.slice(-1) as Axis;
      deps.adjust?.({
        label,
        params: [{ key: 'spacing', label: 'Spacing', value: evenGap(items, axis), step: 1 }],
        rerun: v => moveEach(distribute(items, axis, v.spacing), frame),
      });
    }
  };
  useCommands(ARRANGE.map((a): Command => ({ id: `arrange.${a.op}`, label: a.label, group: 'Arrange', keywords: a.keywords, keys: a.keys, when: () => enabled(a.op), run: () => run(a.op) })));
  return { run, enabled };
}

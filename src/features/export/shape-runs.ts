// The export's vector art (1.21): the export worker draws the document's Shapes itself, with the
// evaluator core, over the whole artboard at the export's own scale, so a shape is as sharp as the
// output (its curves are drawn as curves, not from a cached picture). Each run of shapes is placed
// in the stack beside the sketch layers' pictures, where it sits in the document.
import type { DocumentV2, Id } from '@/features/document/types';
import { Evaluator } from '@/features/evaluator/core';
import { drawnObjects } from '@/features/evaluator/demand';
import { placementOf } from '@/features/evaluator/service';
import { drawRun, runScale, runsOf, type RunMember } from '@/features/evaluator/settled';
import type { CompiledItem } from '@/features/style/compile';
import type { ComposeItem } from '@/lib/compose';
import { RenderError } from '@/lib/render-types';

export interface ShapeRun {
  /** The run's bottom object: the run goes where it sits in the drawing order. */
  below: Id;
  item: ComposeItem;
}

export class ShapeRuns {
  private readonly evaluator: Evaluator;

  constructor(private readonly doc: DocumentV2) {
    this.evaluator = new Evaluator(doc);
  }

  /**
   * The runs at `frame`, drawn over the artboard (world 0,0 to width,height) at `scale` pixels per
   * unit, and the drawing order they sit in. Strict: a shape that cannot be drawn stops the export.
   */
  async at(frame: number, artboard: { width: number; height: number }, scale: number): Promise<{ runs: ShapeRun[]; order: Id[] }> {
    const { width: AW, height: AH } = artboard;
    const e = await this.evaluator.evaluate({ frame, view: [0, 0, AW, AH], export: true });
    const order = drawnObjects(this.doc, frame);
    const rect = { x: 0, y: 0, w: AW, h: AH };
    const s = runScale(rect, scale);
    const runs: ShapeRun[] = [];
    for (const plan of runsOf(this.doc, order)) {
      const members: RunMember[] = plan.ids.map(id => {
        const res = e.results.get(id);
        const placement = res && placementOf(res);
        if (!res?.styled || !placement) throw new RenderError(`The shape “${this.doc.objects[id]?.name ?? id}” could not be drawn at frame ${frame}.`);
        return { items: res.styled.value as CompiledItem[], placement, blend: this.doc.objects[id]!.blend };
      });
      runs.push({ below: plan.ids[0]!, item: { bitmap: drawRun(members, rect, s).transferToImageBitmap(), opacity: 1, blend: 'normal' } });
    }
    return { runs, order };
  }
}

/**
 * The sketch layers' pictures (`items`, named by `ids`) and the shape runs in one stack, bottom to
 * top, by where each sits in `order`. A picture whose layer is not in `order` keeps its place after
 * the one below it.
 */
export function mergeRuns(items: readonly ComposeItem[], ids: readonly Id[], runs: readonly ShapeRun[], order: readonly Id[]): ComposeItem[] {
  const at = new Map(order.map((id, i) => [id, i]));
  const all: { pos: number; seq: number; item: ComposeItem }[] = [];
  let last = -1;
  items.forEach((item, k) => {
    last = at.get(ids[k]!) ?? last;
    all.push({ pos: last, seq: all.length, item });
  });
  for (const r of runs) all.push({ pos: at.get(r.below) ?? Infinity, seq: all.length, item: r.item });
  return all.sort((a, b) => a.pos - b.pos || a.seq - b.seq).map(x => x.item);
}

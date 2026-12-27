// The whole document SVG at one frame (2.18): the evaluator compiles each shape's style, then the
// writer puts it together with the sketch markup. Runs in the SVG worker (the geometry kernel is
// worker-only on the main thread's side) and in tests.
import { toProjectV2 } from '@/features/document/project-v2';
import { Evaluator } from '@/features/evaluator/core';
import { drawnObjects } from '@/features/evaluator/demand';
import { placementOf } from '@/features/evaluator/service';
import type { CompiledItem } from '@/features/style/compile';
import type { SvgRequest } from './svg-client';
import { writeSvg, type WriteSvgResult } from './write';

export async function documentSvg(r: SvgRequest): Promise<WriteSvgResult> {
  const evaluation = await new Evaluator(r.doc).evaluate({ frame: r.frame, view: [0, 0, r.width, r.height], export: true });
  return writeSvg({
    doc: r.doc,
    width: r.width,
    height: r.height,
    background: r.background,
    frame: r.frame,
    order: drawnObjects(r.doc, r.frame),
    shape: id => {
      const res = evaluation.results.get(id);
      const placement = res && placementOf(res);
      return res?.styled && placement ? { items: res.styled.value as CompiledItem[], placement } : null;
    },
    sketch: id => r.sketches[id] ?? null,
    defs: r.defs,
    metadata: JSON.stringify(toProjectV2(r.doc, { inline: true }).project),
  });
}

// Stage versions (1.12). Every document change bumps one global counter and stamps it on the part of
// the object it touched, so a stage knows its inputs changed by comparing numbers, never contents.
import type { Patch } from 'immer';
import type { Id } from '@/features/document/types';

/** The parts of an object a change can touch. A Param belongs to the part it sits in. */
export type DocStage = 'source' | 'modifiers' | 'style' | 'transform' | 'meta';
export const DOC_STAGES: readonly DocStage[] = ['source', 'modifiers', 'style', 'transform', 'meta'];

/** What an object's fields feed: what it draws, its modifiers, its style, where it sits, the rest. */
const FIELD_STAGE: Readonly<Record<string, DocStage>> = {
  source: 'source',
  code: 'source',
  graph: 'source',
  noise: 'source',
  libraries: 'source',
  runtime: 'source',
  p5: 'source',
  params: 'source',
  seed: 'source',
  modifiers: 'modifiers',
  style: 'style',
  transform: 'transform',
};

export type Touched = { id: Id; stages: readonly DocStage[] } | { doc: true };

/** Which object and part a patch path (inside the document) changes. */
export function touched(path: Patch['path']): Touched {
  if (path[0] !== 'objects') return { doc: true };
  const id = path[1];
  if (typeof id !== 'string') return { doc: true }; // the whole map was replaced
  if (path.length <= 2) return { id, stages: DOC_STAGES }; // added, removed or replaced whole
  return { id, stages: [FIELD_STAGE[String(path[2])] ?? 'meta'] };
}

export class Versions {
  /** The global counter: every bump takes the next number. */
  private counter = 0;
  private readonly byObject = new Map<Id, Record<DocStage, number>>();
  /** Artboard, duration, order and the like: what code objects read besides themselves. */
  doc = 0;

  next(): number {
    return ++this.counter;
  }

  of(id: Id, stage: DocStage): number {
    return this.byObject.get(id)?.[stage] ?? 0;
  }

  bump(t: Touched): void {
    const v = this.next();
    if ('doc' in t) {
      this.doc = v;
      return;
    }
    let row = this.byObject.get(t.id);
    if (!row) this.byObject.set(t.id, (row = { source: 0, modifiers: 0, style: 0, transform: 0, meta: 0 }));
    for (const s of t.stages) row[s] = v;
  }

  /** Everything changed (a load): every object and the document get a new number. */
  bumpAll(ids: Iterable<Id>): void {
    for (const id of ids) this.bump({ id, stages: DOC_STAGES });
    this.bump({ doc: true });
  }

  forget(id: Id): void {
    this.byObject.delete(id);
  }
}

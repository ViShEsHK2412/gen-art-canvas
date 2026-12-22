// The evaluator's copy of the document (1.12): kept in step by the store's patches (its own, never
// patches from elsewhere), each one bumping the versions of what it touched.
import { applyPatches, enablePatches, type Patch } from 'immer';
import type { DocumentV2 } from '@/features/document/types';
import { touched, Versions } from './versions';

enablePatches();

export class Replica {
  readonly versions = new Versions();

  constructor(public doc: DocumentV2) {
    this.versions.bumpAll(Object.keys(doc.objects));
  }

  /** A whole document (a load): everything is new. */
  load(doc: DocumentV2): void {
    this.doc = doc;
    this.versions.bumpAll(Object.keys(doc.objects));
  }

  applyPatches(patches: readonly Patch[]): void {
    if (!patches.length) return;
    this.doc = applyPatches(this.doc, patches as Patch[]);
    for (const p of patches) {
      const t = touched(p.path);
      this.versions.bump(t);
      if ('id' in t && p.path.length === 2 && p.op === 'remove') this.versions.forget(t.id);
    }
  }
}

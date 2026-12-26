// What the app knows about a document that is not saved in it: the selection, and per object the
// code panel's draft, the code as the worker runs it, the declared params (specs), the last code
// problem and the restart counter. Rebuilt from the document on load.
import { analyzeSketch, type CodeProblem, type ParamSpec } from '@/lib/params';
import { nodeLayerCode } from '@/nodes/node-layer';
import type { DocObject, DocumentV2, Id } from './types';

export interface ObjectSession {
  /**
   * A generator's running code: its template, written again only when its exposed inputs change (as
   * v1 does), so editing the graph never restarts its worker. Absent for sketches (their code is saved).
   */
  code?: string;
  /** What the code panel holds; differs from the code until Run. */
  draft: string;
  /** The code with `export` removed, ready for the worker; '' when the code does not parse. */
  runnable: string;
  /** The params the code declares. Their metadata is never saved (D5). */
  specs: ParamSpec[];
  problem: CodeProblem | null;
  /** Bumped by Restart so the same code gets a fresh run. */
  run: number;
}

export interface Session {
  /**
   * The selected objects (2.8), in the order they were picked; the last is the primary one the
   * single-object panels show. View state: never in history.
   */
  selection: Id[];
  /** Sketches and generators only: groups and shapes have no code. */
  objects: Record<Id, ObjectSession>;
}

/** The code an object runs: a sketch's own, or a generator's fixed template around its graph. */
export function codeOf(object: DocObject): string | null {
  if (object.kind === 'sketch') return object.code;
  if (object.kind === 'generator') return nodeLayerCode(object.graph, object.noise);
  return null;
}

/** A fresh session entry for code: draft = code, analysed once. */
export function objectSession(code: string): ObjectSession {
  const a = analyzeSketch(code);
  return { draft: code, runnable: a.ok ? a.runnable : '', specs: a.ok ? a.params : [], problem: a.ok ? null : a.problem, run: 0 };
}

/** A fresh session entry for an object: a generator's also keeps the code it runs. */
export function sessionOf(object: DocObject): ObjectSession | null {
  const code = codeOf(object);
  if (code === null) return null;
  return object.kind === 'generator' ? { code, ...objectSession(code) } : objectSession(code);
}

/** A session for a document just opened: every object with code analysed, nothing selected. */
export function sessionFor(doc: Pick<DocumentV2, 'objects'>, selection: Id[] = []): Session {
  const objects: Record<Id, ObjectSession> = {};
  for (const o of Object.values(doc.objects)) {
    const s = sessionOf(o);
    if (s) objects[o.id] = s;
  }
  return { selection, objects };
}

/** The primary selected object: the last picked, or null with nothing selected. */
export function primaryOf(session: Pick<Session, 'selection'>): Id | null {
  return session.selection.at(-1) ?? null;
}

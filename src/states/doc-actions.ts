// State pages keep a small document in React state: one action on it runs through the v2 actions
// (actions.ts), as the app's store does, and comes back as the panels' view.
import { produce } from 'immer';
import { recipeFor, type DocAction } from '@/features/document/actions';
import { fromLegacy } from '@/features/document/migrate';
import { docView } from '@/features/document/views';
import type { DocumentState } from '@/lib/document';

export function applyDocAction(s: DocumentState, a: DocAction): DocumentState {
  const m = fromLegacy(s, '');
  const recipe = recipeFor({ doc: m.doc, session: m.session }, a);
  if (!recipe) return s;
  const next = produce({ doc: m.doc, session: m.session }, recipe);
  return docView(next.doc, next.session);
}

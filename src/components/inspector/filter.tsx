import { createContext, useContext, type ReactNode } from 'react';

/** The inspector header's filters: Changed only, and the search text. */
export interface InspectorFilter {
  changedOnly: boolean;
  query: string;
}

const Filter = createContext<InspectorFilter>({ changedOnly: false, query: '' });
export const FilterProvider = Filter.Provider;

/** Whether any filter is on: sections then open, and so do the More folds. */
export function useFiltering(): boolean {
  const f = useContext(Filter);
  return f.changedOnly || f.query.trim() !== '';
}

/** Whether a row with this label (and description) passes the filters. */
export function useRowShown(label: string, changed: boolean, description?: string): boolean {
  const f = useContext(Filter);
  if (f.changedOnly && !changed) return false;
  const q = f.query.trim().toLowerCase();
  return q === '' || label.toLowerCase().includes(q) || (description?.toLowerCase().includes(q) ?? false);
}

/** A row the filters can hide: renders its children only when it passes. */
export function Row({ label, changed, description, children }: { label: string; changed: boolean; description?: string; children: ReactNode }) {
  return useRowShown(label, changed, description) ? <>{children}</> : null;
}

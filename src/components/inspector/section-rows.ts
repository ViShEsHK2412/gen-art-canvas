/** What a row says about itself, for deciding where it goes (AD §1–2). */
export interface RowInfo {
  /** Marked as a More row (a Param's `more: true` / tier `more`). */
  more: boolean;
  /** Differs from its default, or is driven (keyed): never hidden under More. */
  changed: boolean;
}

/**
 * A section's rows in display order: at most `cap` core rows, then every More row that is changed
 * (lifted above the fold, so a change is never hidden), then the rest, folded. Core rows past the cap
 * fold like More rows. `lifted` counts the More rows shown above the fold.
 */
export function splitRows<T extends RowInfo>(rows: readonly T[], cap: number): { shown: T[]; folded: T[]; lifted: number } {
  const core = rows.filter(r => !r.more);
  const rest = [...core.slice(cap), ...rows.filter(r => r.more)];
  const lifted = rest.filter(r => r.changed);
  return { shown: [...core.slice(0, cap), ...lifted], folded: rest.filter(r => !r.changed), lifted: lifted.length };
}

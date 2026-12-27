// The Undo History (2.17, D-2g): a popover from the caret beside Undo, and the command "Show undo
// history". Newest first; the current step is selected and steps that can be redone are dimmed.
// Clicking a row, or arrowing onto it, jumps there in one change.
import { IconButton } from '@/design-system/components/button';
import { List, ListRow } from '@/design-system/components/list';
import { Popover } from '@/design-system/components/popover';

export interface HistoryRows {
  entries: readonly { label: string }[];
  /** How many entries are applied: row `index` is the current state. */
  index: number;
}

/** The list itself: row i is the state after i steps, row 0 the start. */
export function HistoryList({ history, onJump }: { history: HistoryRows; onJump: (index: number) => void }) {
  const rows = [{ label: 'Start' }, ...history.entries];
  return (
    <List label="Undo history" scroll>
      {rows
        .map((e, i) => {
          const label = e.label || 'Edit';
          const undone = i > history.index;
          // Dimming alone would not tell a screen reader which steps are undone.
          const name = undone ? (
            <>
              {label}
              <span className="visually-hidden"> (undone)</span>
            </>
          ) : (
            label
          );
          return <ListRow key={i} selected={i === history.index} dimmed={undone} icon={undone ? 'redo' : 'undo'} name={name} title={undone ? `${label} (undone)` : label} onClick={() => onJump(i)} />;
        })
        .reverse()}
    </List>
  );
}

export function UndoHistory({ history, onJump, open, onOpenChange }: { history: HistoryRows; onJump: (index: number) => void; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger render={<IconButton variant="ghost" icon="chevron-down" label="Undo history" disabled={history.entries.length === 0} />} />
      <Popover.Content label="Undo history" className="w-64">
        <HistoryList history={history} onJump={onJump} />
      </Popover.Content>
    </Popover>
  );
}

// The Inspector's align row (2.16): align ×6, distribute ×2 and tidy, for the selection. One object
// aligns to the artboard; distribute needs three, tidy two. Each button runs the same command as its key.
import { useSyncExternalStore } from 'react';
import { IconButton } from '@/design-system/components/button';
import { Toolbar, ToolbarSeparator } from '@/design-system/components/toolbar';
import type { DocumentStore } from '@/features/document/store';
import { ARRANGE, minFor, movableCount, type ArrangeOp } from './use-arrange';

const shown = (keys?: string[]) => keys?.[0]?.replace('Key', '').split('+');

export function AlignRow({ store, run }: { store: DocumentStore; run: (op: ArrangeOp) => void }) {
  // Only the count of movable selected objects decides which buttons work.
  const n = useSyncExternalStore(store.subscribe, () => movableCount(store));
  if (n < 1) return null;
  return (
    <div className="border-b border-line-subtle px-3 py-1">
      <Toolbar label="Align and distribute" className="h-auto flex-wrap">
      {ARRANGE.map(a => (
        <span key={a.op} className="contents">
          {a.op === 'distribute-x' && <ToolbarSeparator />}
          <IconButton variant="ghost" size="sm" icon={a.icon} label={a.label} shortcut={shown(a.keys)} disabled={n < minFor(a.op)} onClick={() => run(a.op)} />
        </span>
      ))}
      </Toolbar>
    </div>
  );
}

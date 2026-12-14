import { useEffect, useState, type ReactNode } from 'react';
import { Skeleton } from '@/design-system/components/feedback';
import { Panel, PanelHeader } from '@/design-system/components/panel';

/**
 * A bottom panel while its code loads: the same panel and header, so nothing moves, and after
 * 300 ms (DESIGN: under 300 ms show nothing) skeleton lines where the content will be.
 */
export function PanelLoading({ label, heading }: { label: string; heading: ReactNode }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLate(true), 300);
    return () => clearTimeout(id);
  }, []);
  return (
    <Panel label={label}>
      <PanelHeader>{heading}</PanelHeader>
      <div role="status" aria-label={`Loading the ${label.toLowerCase()}`} className="grid content-start gap-2 p-3">
        {late && (
          <>
            <Skeleton className="w-1/2" />
            <Skeleton className="w-3/4" />
            <Skeleton className="w-2/3" />
            <Skeleton className="w-1/3" />
          </>
        )}
      </div>
    </Panel>
  );
}

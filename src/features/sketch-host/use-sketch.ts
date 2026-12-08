import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { SketchStatus } from '@/lib/sketch-types';
import { SketchHost } from './host';
import { P5_URL } from './samples';

export interface UseSketch {
  host: SketchHost;
  status: SketchStatus;
}

/**
 * Runs `code` in a SketchHost. A new code string or seed makes a new host (and a new worker).
 * Creating the host is free of side effects; the worker starts in the effect and stops on cleanup,
 * so React's StrictMode double-mount simply starts it twice.
 */
export function useSketch(code: string, seed: number): UseSketch {
  const host = useMemo(() => new SketchHost({ code, seed, libraryUrl: P5_URL }), [code, seed]);
  const status = useSyncExternalStore(host.subscribeStatus, host.getStatus);
  useEffect(() => {
    host.start();
    return () => host.stop();
  }, [host]);
  return { host, status };
}

// A crisp replay (1.16): a layer's picture at `frame`, drawn at `density` pixels per canvas unit by a
// cold worker, replayed from frame 0 so accumulating sketches are exact. Loaded on the first replay.
import type { HostPool } from './host-pool';
import { REPLAY_BATCH } from './host-pool';
import type { SketchHost } from './host';

/** Rejects if the layer is gone, the sketch fails, or `signal` aborts. */
export function replayCrisp(pool: HostPool, layerId: string, frame: number, density: number, signal: AbortSignal): Promise<ImageBitmap> {
  return new Promise<ImageBitmap>((resolve, reject) => {
    let host: SketchHost | null = null;
    // Pictures before `frame` are steps on the way: big batches, as the exact replay does.
    const made = pool.crispHost(layerId, { density, onFrame: () => host && host.frame < frame && host.advanceTo(frame, REPLAY_BATCH) });
    if (!made) return reject(new Error(`No layer ${layerId}`));
    host = made.host;
    const h = host;
    const done = () => {
      offFrame();
      offStatus();
      signal.removeEventListener('abort', abort);
      h.dispose();
    };
    const offFrame = h.subscribe(bitmap => {
      done();
      resolve(bitmap);
    });
    const offStatus = h.subscribeStatus(() => {
      const s = h.getStatus();
      if (s.kind !== 'error' && s.kind !== 'hung') return;
      done();
      reject(new Error(`The crisp replay of ${made.name} stopped: ${s.kind}`));
    });
    const abort = () => {
      done();
      reject(new DOMException('Superseded', 'AbortError'));
    };
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort);
    h.start(frame);
  });
}

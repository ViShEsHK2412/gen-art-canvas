// Starts sketch hosts at most a few at a time (1.14). Doc L booted 50 layers at once and two PixiJS
// layers hit the 10 s setup watchdog while they waited for CPU; a queue keeps each start short. A host
// leaves the running set when it stops booting (ready, failed or disposed). Its watchdog is armed by
// its own start(), so time spent waiting here never counts against it.

export interface Bootable {
  start(hold?: number): void;
  getStatus(): { kind: string };
  subscribeStatus(fn: () => void): () => void;
}

/** How many hosts may boot at once. */
export const BOOT_AT_ONCE = 4;

interface Waiting<H> {
  host: H;
  hold: number;
  /** Lower boots first: on screen, then top to bottom. */
  rank: number;
}

export class BootQueue<H extends Bootable> {
  private waiting: Waiting<H>[] = [];
  private running = new Map<H, () => void>();

  constructor(private readonly limit = BOOT_AT_ONCE) {}

  /** Queue a start. A host already queued keeps one place, with the newer hold and rank. */
  add(host: H, hold = 0, rank?: number): void {
    rank ??= this.waiting.find(w => w.host === host)?.rank ?? 0;
    this.remove(host);
    this.waiting.push({ host, hold, rank });
    this.waiting.sort((a, b) => a.rank - b.rank);
    this.pump();
  }

  /** Forget a host (dropped or restarted directly), freeing its place. */
  remove(host: H): void {
    this.waiting = this.waiting.filter(w => w.host !== host);
    const off = this.running.get(host);
    if (off) {
      off();
      this.running.delete(host);
      this.pump();
    }
  }

  /** True while the host waits for its turn (it shows the booting state meanwhile). */
  queued(host: H): boolean {
    return this.waiting.some(w => w.host === host);
  }

  get size(): { running: number; waiting: number } {
    return { running: this.running.size, waiting: this.waiting.length };
  }

  private pump(): void {
    while (this.running.size < this.limit && this.waiting.length) {
      const { host, hold } = this.waiting.shift()!;
      const done = () => {
        if (host.getStatus().kind === 'booting') return;
        const off = this.running.get(host);
        if (!off) return;
        off();
        this.running.delete(host);
        this.pump();
      };
      this.running.set(host, host.subscribeStatus(done));
      host.start(hold);
      // A start that fails at once (no worker) has already left booting.
      done();
    }
  }
}

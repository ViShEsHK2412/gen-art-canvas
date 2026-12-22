import { describe, expect, it } from 'vitest';
import { BootQueue, type Bootable } from './boot-queue';

class FakeHost implements Bootable {
  status = { kind: 'booting' };
  starts: number[] = [];
  private fns = new Set<() => void>();
  constructor(readonly name: string) {}
  start(hold = 0) {
    this.status = { kind: 'booting' };
    this.starts.push(hold);
  }
  getStatus() {
    return this.status;
  }
  subscribeStatus(fn: () => void) {
    this.fns.add(fn);
    return () => void this.fns.delete(fn);
  }
  set(kind: string) {
    this.status = { kind };
    for (const fn of this.fns) fn();
  }
}

describe('boot queue', () => {
  it('boots at most four at once, by rank, and starts the next as each finishes', () => {
    const q = new BootQueue<FakeHost>();
    const hosts = Array.from({ length: 10 }, (_, i) => new FakeHost(`h${i}`));
    hosts.forEach((h, i) => q.add(h, 0, 10 - i)); // the last added ranks first (top layer)
    expect(hosts.filter(h => h.starts.length).map(h => h.name)).toEqual(['h0', 'h1', 'h2', 'h3']);
    expect(q.size).toEqual({ running: 4, waiting: 6 });
    hosts[1]!.set('ready');
    // The first four started as they were added; the next place goes to the lowest rank waiting: h9.
    expect(hosts.filter(h => h.starts.length).map(h => h.name)).toEqual(['h0', 'h1', 'h2', 'h3', 'h9']);
  });

  it('orders the waiting hosts by rank', () => {
    const q = new BootQueue<FakeHost>(1);
    const [a, b, c] = [new FakeHost('a'), new FakeHost('b'), new FakeHost('c')];
    q.add(a, 0, 0);
    q.add(b, 0, 5);
    q.add(c, 0, 1);
    a.set('error');
    expect(c.starts).toHaveLength(1);
    expect(b.starts).toHaveLength(0);
    c.set('ready');
    expect(b.starts).toHaveLength(1);
  });

  it('a removed host frees its place; a queued restart keeps one place with the new hold', () => {
    const q = new BootQueue<FakeHost>(1);
    const [a, b] = [new FakeHost('a'), new FakeHost('b')];
    q.add(a);
    q.add(b, 0, 3);
    q.add(b, 42);
    expect(q.size.waiting).toBe(1);
    q.remove(a);
    expect(b.starts).toEqual([42]);
  });
});

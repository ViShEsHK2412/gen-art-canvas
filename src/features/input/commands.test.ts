import { describe, expect, it, vi } from 'vitest';
import { createCommandRegistry, keyLabel } from './commands';

describe('command registry', () => {
  it('the newest registration of an id is live; unregistering brings the earlier back', () => {
    const r = createCommandRegistry();
    const a = vi.fn(), b = vi.fn();
    r.register([{ id: 'x', label: 'A', group: 'G', run: a }]);
    const off = r.register([{ id: 'x', label: 'B', group: 'G', run: b }]);
    expect(r.list().map(c => c.label)).toEqual(['B']);
    r.run('x');
    off();
    r.run('x');
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([1, 1]);
  });

  it('a disabled command is listed but does not run', () => {
    const r = createCommandRegistry();
    const run = vi.fn();
    r.register([{ id: 'x', label: 'X', group: 'G', when: () => false, run }]);
    expect(r.run('x')).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it('shows keys by name', () => {
    expect(keyLabel('$mod+Shift+KeyS', false)).toEqual(['Ctrl', 'Shift', 'S']);
    expect(keyLabel('$mod+Shift+KeyS', true)).toEqual(['⌘', '⇧', 'S']);
    expect(keyLabel('Shift+Digit1', false)).toEqual(['Shift', '1']);
    expect(keyLabel('$mod+Backslash', false)).toEqual(['Ctrl', '\\']);
  });
});

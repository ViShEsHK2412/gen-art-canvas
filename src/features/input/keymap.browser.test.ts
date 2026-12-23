import { describe, expect, it, vi } from 'vitest';
import { createCommandRegistry } from './commands';
import { bindKeys } from './keymap';

const press = (target: EventTarget, init: KeyboardEventInit) => {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
};

describe('keymap', () => {
  it('runs a bound command once per press, not in fields unless asked, and not on repeats unless asked', () => {
    const r = createCommandRegistry();
    const save = vi.fn(), undo = vi.fn(), zoom = vi.fn();
    r.register([
      { id: 'save', label: 'Save', group: 'File', keys: ['Control+KeyS'], inFields: true, run: save },
      { id: 'undo', label: 'Undo', group: 'Edit', keys: ['Control+KeyZ'], run: undo },
      { id: 'zoom', label: 'Zoom in', group: 'View', keys: ['Shift+Equal'], repeat: true, run: zoom },
    ]);
    const k = bindKeys(r, window);
    const field = document.createElement('input');
    document.body.append(field);
    press(window, { key: 's', code: 'KeyS', ctrlKey: true });
    press(field, { key: 's', code: 'KeyS', ctrlKey: true });
    press(field, { key: 'z', code: 'KeyZ', ctrlKey: true });
    press(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });
    press(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true, repeat: true });
    // Ctrl+Shift+Z is not Ctrl+Z.
    press(document.body, { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
    press(document.body, { key: '+', code: 'Equal', shiftKey: true });
    press(document.body, { key: '+', code: 'Equal', shiftKey: true, repeat: true });
    expect([save.mock.calls.length, undo.mock.calls.length, zoom.mock.calls.length]).toEqual([2, 1, 2]);
    // A command added later is bound at once.
    const later = vi.fn();
    r.register([{ id: 'later', label: 'Later', group: 'G', keys: ['Alt+KeyH'], run: later }]);
    press(document.body, { key: 'h', code: 'KeyH', altKey: true });
    expect(later).toHaveBeenCalledOnce();
    k.dispose();
    field.remove();
  });
});

// Which modifier keys are held (1.17), from the keys themselves rather than from the last event's
// flags, so a gesture can re-run its recipe the moment Shift, Alt or Ctrl goes down or up (S9) without
// waiting for the pointer to move.

export interface ModifierKeys {
  shift: boolean;
  alt: boolean;
  /** Ctrl, or ⌘ on a Mac. */
  ctrl: boolean;
}

const NONE: ModifierKeys = { shift: false, alt: false, ctrl: false };

const KEY_OF: Record<string, keyof ModifierKeys> = {
  ShiftLeft: 'shift',
  ShiftRight: 'shift',
  AltLeft: 'alt',
  AltRight: 'alt',
  ControlLeft: 'ctrl',
  ControlRight: 'ctrl',
  MetaLeft: 'ctrl',
  MetaRight: 'ctrl',
};

export interface ModifierTracker {
  get(): ModifierKeys;
  /** Called whenever one of the three changes. */
  subscribe(fn: (keys: ModifierKeys) => void): () => void;
  /** Takes the flags of a pointer or key event: a key pressed while the window was not focused shows there first. */
  sync(e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): void;
  dispose(): void;
}

export function createModifierTracker(target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): ModifierTracker {
  let keys = NONE;
  const held = new Set<string>();
  const listeners = new Set<(k: ModifierKeys) => void>();
  const set = (next: ModifierKeys) => {
    if (next.shift === keys.shift && next.alt === keys.alt && next.ctrl === keys.ctrl) return;
    keys = next;
    for (const fn of listeners) fn(keys);
  };
  const fromHeld = (): ModifierKeys => {
    const k = { shift: false, alt: false, ctrl: false };
    for (const code of held) k[KEY_OF[code]!] = true;
    return k;
  };
  const onKey = (e: Event) => {
    const k = e as KeyboardEvent;
    if (KEY_OF[k.code]) {
      if (k.type === 'keydown') held.add(k.code);
      else held.delete(k.code);
    }
    set(fromHeld());
  };
  // Keys released while the window was in the background never send a keyup.
  const onBlur = () => {
    held.clear();
    set(NONE);
  };
  target.addEventListener('keydown', onKey, true);
  target.addEventListener('keyup', onKey, true);
  target.addEventListener('blur', onBlur);
  return {
    get: () => keys,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    sync(e) {
      // The event's flags win: they are the browser's own record of the keys at that moment.
      const next = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
      for (const [code, key] of Object.entries(KEY_OF)) if (!next[key]) held.delete(code);
      set(next);
    },
    dispose() {
      target.removeEventListener('keydown', onKey, true);
      target.removeEventListener('keyup', onKey, true);
      target.removeEventListener('blur', onBlur);
      listeners.clear();
    },
  };
}

let shared: ModifierTracker | null = null;
/** The one tracker for the window, started on first use. */
export function modifierKeys(): ModifierTracker {
  return (shared ??= createModifierTracker());
}

// One registry of every command (1.18): shortcuts (keymap.ts) and command search (command-search.tsx)
// both read it, so a command has one label, one shortcut and one action wherever it is reached.
// Parts of the app register their commands while they are mounted; a later registration of the same
// id replaces the earlier one until it unregisters.
import { useEffect, useLayoutEffect, useRef } from 'react';

export interface Command {
  id: string;
  label: string;
  /** Section in command search. */
  group: string;
  /** More words search matches. */
  keywords?: string[];
  /**
   * Shortcuts, in tinykeys syntax by key position (`$mod+KeyS`, `Shift+Digit1`): Ctrl on Windows and
   * Linux, ⌘ on a Mac. The first is the one shown.
   */
  keys?: string[];
  /** A key handled elsewhere for its timing (Space tap or hold, F5 held), shown but not bound here. */
  shownKeys?: string[];
  /** A setting: whether it is on now (search shows it). */
  checked?: () => boolean;
  /** False: listed, but greyed and not run. */
  when?: () => boolean;
  /** Runs inside text fields too (Save does; Undo leaves the field its own). */
  inFields?: boolean;
  /** A held key repeats it (zoom); otherwise only the first press counts. */
  repeat?: boolean;
  run(): void;
}

type Listener = () => void;

export interface CommandRegistry {
  /** Adds or replaces commands by id; the returned function takes these registrations back. */
  register(commands: readonly Command[]): () => void;
  list(): readonly Command[];
  get(id: string): Command | undefined;
  /** Runs it if it is enabled; returns whether it ran. */
  run(id: string): boolean;
  subscribe(fn: Listener): () => void;
}

export function createCommandRegistry(): CommandRegistry {
  // Each id's registrations, newest last: the newest is the live one.
  const stacks = new Map<string, Command[]>();
  const listeners = new Set<Listener>();
  let cached: Command[] | null = null;
  const changed = () => {
    cached = null;
    for (const fn of listeners) fn();
  };
  const registry: CommandRegistry = {
    register(commands) {
      for (const c of commands) {
        const stack = stacks.get(c.id) ?? [];
        stack.push(c);
        stacks.set(c.id, stack);
      }
      changed();
      return () => {
        for (const c of commands) {
          const stack = stacks.get(c.id);
          if (!stack) continue;
          const i = stack.lastIndexOf(c);
          if (i >= 0) stack.splice(i, 1);
          if (!stack.length) stacks.delete(c.id);
        }
        changed();
      };
    },
    list: () => (cached ??= [...stacks.values()].map(s => s[s.length - 1]!)),
    get: id => {
      const s = stacks.get(id);
      return s?.[s.length - 1];
    },
    run(id) {
      const c = registry.get(id);
      if (!c || (c.when && !c.when())) return false;
      c.run();
      return true;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  return registry;
}

/** The app's registry. */
export const commands = createCommandRegistry();

/**
 * Registers `list` while the component is mounted. The commands' functions may change on every
 * render: each registered command calls the latest, so registration happens once.
 */
export function useCommands(list: readonly Command[], registry: CommandRegistry = commands): void {
  const latest = useRef(list);
  // Before any effect runs: a key pressed right after this render sees these functions.
  useLayoutEffect(() => {
    latest.current = list;
  });
  // Ids and labels: a label that changes (Present → Stop presenting) registers again.
  const ids = list.map(c => `${c.id}\u0000${c.label}`).join('\n');
  useEffect(() => {
    const now = (id: string) => latest.current.find(c => c.id === id);
    const stable = latest.current.map(
      (c): Command => ({
        ...c,
        when: c.when ? () => now(c.id)?.when?.() ?? false : undefined,
        checked: c.checked ? () => now(c.id)?.checked?.() ?? false : undefined,
        run: () => now(c.id)?.run(),
      }),
    );
    return registry.register(stable);
    // Re-registered only when an id or a label changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, registry]);
}

const MAC = typeof navigator === 'object' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);
const NAMES: Record<string, string> = {
  Equal: '=',
  Minus: '−',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num −',
  Backslash: '\\',
  Space: 'Space',
  Escape: 'Esc',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
};

/** A shortcut as the keys to show: `$mod+Shift+KeyS` → ['Ctrl', 'Shift', 'S'] (['⌘', '⇧', 'S'] on a Mac). */
export function keyLabel(binding: string, mac = MAC): string[] {
  return binding.split('+').map(part => {
    if (part === '$mod') return mac ? '⌘' : 'Ctrl';
    if (part === 'Shift') return mac ? '⇧' : 'Shift';
    if (part === 'Alt') return mac ? '⌥' : 'Alt';
    if (part === 'Control') return 'Ctrl';
    if (NAMES[part]) return NAMES[part]!;
    if (/^Key[A-Z]$/.test(part)) return part.slice(3);
    if (/^Digit\d$/.test(part)) return part.slice(5);
    return part;
  });
}

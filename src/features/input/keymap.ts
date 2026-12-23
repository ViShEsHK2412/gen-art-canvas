// The registry's shortcuts on the window (1.18), through tinykeys. One listener for all of them: a
// key runs the one command bound to it, once. Typing in a field never runs a shortcut, except for
// commands marked `inFields` (Save). Keys with their own timing (Space tap or hold, Z held, F5 held)
// stay with the canvas and are only shown here.
import { tinykeys, type KeybindingsMap } from 'tinykeys';
import type { CommandRegistry } from './commands';

/** Typing in a field (the same rule the canvas keys use). */
export const typing = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"], .cm-editor');

export interface Keymap {
  /** How many times each command ran from a key (tests). */
  runs: Map<string, number>;
  /** Tests: count the command a key reaches, enabled or not, without running it. */
  dry: { on: boolean };
  dispose(): void;
}

export function bindKeys(registry: CommandRegistry, target: Window = window): Keymap {
  const runs = new Map<string, number>();
  const dry = { on: false };
  let unbind = () => {};
  const bind = () => {
    unbind();
    const map: KeybindingsMap = {};
    for (const c of registry.list())
      for (const key of c.keys ?? [])
        map[key] = e => {
          if (e.defaultPrevented) return;
          const live = registry.get(c.id);
          if (!live || (!live.inFields && typing(e.target))) return;
          if (e.repeat && !live.repeat) {
            e.preventDefault();
            return;
          }
          if (!dry.on && live.when && !live.when()) return;
          e.preventDefault();
          runs.set(c.id, (runs.get(c.id) ?? 0) + 1);
          if (!dry.on) live.run();
        };
    // Repeats and fields are judged per command above, not by tinykeys' own rule.
    unbind = tinykeys(target, map, { ignore: e => e.isComposing });
  };
  bind();
  const off = registry.subscribe(bind);
  return {
    runs,
    dry,
    dispose() {
      off();
      unbind();
    },
  };
}

// The ? sheet (2.19): every shortcut in the registry, by section. It reads the same list as the keymap
// and command search, so a command shows the key that actually runs it.
import { Fragment, useSyncExternalStore } from 'react';
import { Dialog } from '@/design-system/components/dialog';
import { Kbd } from '@/design-system/components/feedback';
import { commands as appCommands, keyLabel, type Command, type CommandRegistry } from './commands';

/** The shown key, as command search shows it: the first binding (the others are alternates). */
const keyOf = (c: Command) => (c.keys?.[0] ? keyLabel(c.keys[0]) : c.shownKeys?.length ? [...c.shownKeys] : null);

/** Commands with a key, grouped in the order their sections first appear. */
export function shortcutGroups(list: readonly Command[]): [string, Command[]][] {
  const groups = new Map<string, Command[]>();
  for (const c of list) if (keyOf(c)) groups.set(c.group, [...(groups.get(c.group) ?? []), c]);
  return [...groups];
}

export function ShortcutList({ registry = appCommands }: { registry?: CommandRegistry }) {
  const list = useSyncExternalStore(registry.subscribe, registry.list);
  return (
    <div className="grid content-start gap-5">
      {shortcutGroups(list).map(([group, cs]) => (
        <section key={group} aria-label={group}>
          <h3 className="mb-2 text-caption text-fg-tertiary">{group}</h3>
          <dl className="grid grid-cols-[minmax(5rem,1fr)_minmax(0,max-content)] items-center gap-x-4 gap-y-1.5">
            {cs.map(c => (
              <Fragment key={c.id}>
                <dt className="text-ui text-fg-secondary wrap-break-word">{c.label}</dt>
                <dd className="flex justify-end">
                  <Kbd keys={keyOf(c)!} />
                </dd>
              </Fragment>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

export function ShortcutSheet({ open, onClose, registry }: { open: boolean; onClose: () => void; registry?: CommandRegistry }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" size="md">
      <ShortcutList registry={registry} />
    </Dialog>
  );
}

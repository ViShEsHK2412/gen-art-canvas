// Command search (1.18): every registered command, found by its words, run with Enter. cmdk's
// Command primitive only (its filtering and keyboard model), inside the design system's Dialog, so
// focus, Esc and the scrim behave as every other dialog. Loaded the first time it opens.
import { Command } from 'cmdk';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Dialog } from '@/design-system/components/dialog';
import { Kbd } from '@/design-system/components/feedback';
import { Icon } from '@/design-system/components/icon';
import { commands as appCommands, keyLabel, type Command as Cmd, type CommandRegistry } from './commands';

export interface CommandSearchProps {
  open: boolean;
  onClose: () => void;
  registry?: CommandRegistry;
  /** State pages: the query typed in. */
  initialQuery?: string;
}

const shortcut = (c: Cmd) => (c.keys?.[0] ? keyLabel(c.keys[0]) : c.shownKeys);

export interface CommandListProps {
  registry?: CommandRegistry;
  initialQuery?: string;
  /** A command was chosen (after `run` was scheduled). */
  onChosen?: () => void;
}

/** The search field and the list: what the dialog holds (the state page shows it on its own). */
export function CommandList({ registry = appCommands, initialQuery = '', onChosen }: CommandListProps) {
  const list = useSyncExternalStore(registry.subscribe, registry.list);
  const [query, setQuery] = useState(initialQuery);
  const field = useRef<HTMLInputElement>(null);
  // The field takes focus once the dialog has opened: showModal() moves focus to the dialog's first
  // button after this component's own effects run, so React's autoFocus alone loses it.
  useEffect(() => {
    const id = requestAnimationFrame(() => field.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);
  // Grouped in the order the groups first appear, each group sorted by label.
  const groups = useMemo(() => {
    const by = new Map<string, Cmd[]>();
    for (const c of list) by.set(c.group, [...(by.get(c.group) ?? []), c]);
    return [...by].map(([name, cs]) => [name, [...cs].sort((a, b) => a.label.localeCompare(b.label))] as const);
  }, [list]);
  const choose = (c: Cmd) => {
    onChosen?.();
    // After the dialog has closed and given focus back, so the command acts where the user was.
    requestAnimationFrame(() => registry.run(c.id));
  };
  return (
    <Command label="Commands" loop className="command-search">
      <div className="input-wrap">
        <Icon name="search" />
        <Command.Input ref={field} className="input" value={query} onValueChange={setQuery} placeholder="Search commands" autoFocus aria-label="Search commands" />
      </div>
      <Command.List className="command-search__list">
        <Command.Empty className="command-search__empty">No command matches “{query}”.</Command.Empty>
        {groups.map(([name, cs]) => (
          <Command.Group key={name} heading={name} className="command-search__group">
            {cs.map(c => {
              const enabled = !c.when || c.when();
              const keys = shortcut(c);
              return (
                // ds-allow: no-reach-in (cmdk renders the rows; they take the menu row's look on purpose, see components.css "Command search")
                <Command.Item key={c.id} value={c.id} keywords={[c.label, c.group, ...(c.keywords ?? [])]} disabled={!enabled} onSelect={() => choose(c)} className="menu__item command-search__item">
                  {c.checked?.() ? <Icon name="check" size="sm" /> : <span />}
                  <span className="command-search__label">{c.label}</span>
                  {keys?.length ? <Kbd keys={keys} /> : <span />}
                </Command.Item>
              );
            })}
          </Command.Group>
        ))}
      </Command.List>
    </Command>
  );
}

export default function CommandSearch({ open, onClose, registry, initialQuery }: CommandSearchProps) {
  // Focus goes back where it was when the search closes: the dialog leaves the page with this
  // component, which a browser does not count as closing it, so it would not give focus back itself.
  const [back] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    },
    [back],
  );
  return (
    <Dialog open={open} onClose={onClose} title="Commands" size="md">
      <CommandList registry={registry} initialQuery={initialQuery} onChosen={onClose} />
    </Dialog>
  );
}

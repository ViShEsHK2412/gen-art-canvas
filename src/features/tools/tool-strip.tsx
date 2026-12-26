import { useSyncExternalStore } from 'react';
import { Toolbar, ToolButton } from '@/design-system/components/toolbar';
import { useCommands } from '@/features/input/commands';
import { tools as appTools, type ToolState } from '@/features/input/tool-state';
import { TOOLS, type ToolId } from './registry';

/** Each tool as a command (2.7): its key, and its name in command search. Z is held as well as tapped, so the canvas keys own it. */
export function useToolCommands(state: ToolState = appTools): void {
  useCommands([
    ...TOOLS.map(t =>
      t.id === 'zoom'
        ? { id: `tool.${t.id}`, label: `${t.label} tool`, group: 'Tools', keywords: t.keywords, shownKeys: [t.key], checked: () => state.get() === t.id, run: () => state.set(t.id) }
        : { id: `tool.${t.id}`, label: `${t.label} tool`, group: 'Tools', keywords: t.keywords, keys: [t.code], checked: () => state.get() === t.id, run: () => state.set(t.id) },
    ),
    // Esc puts a tool down. Only when another tool is up: otherwise Esc belongs to whatever else uses it.
    { id: 'tool.escape', label: 'Back to Select', group: 'Tools', keys: ['Escape'], when: () => state.get() !== 'select', run: () => state.set('select') },
  ]);
}

/** The vertical tool strip over the canvas's left edge (2.7). */
export function ToolStrip({ state = appTools, className }: { state?: ToolState; className?: string }) {
  const active = useSyncExternalStore(state.subscribe, state.get);
  return (
    <Toolbar label="Tools" orientation="vertical" className={className}>
      {TOOLS.map(t => (
        <ToolButton key={t.id} icon={t.icon} label={t.label} shortcut={[t.key]} pressed={active === t.id} onClick={() => state.set(t.id as ToolId)} />
      ))}
    </Toolbar>
  );
}

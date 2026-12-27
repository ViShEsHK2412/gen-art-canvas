import { useState, useSyncExternalStore } from 'react';
import { Toolbar, ToolButton, ToolMenuButton } from '@/design-system/components/toolbar';
import { useCommands } from '@/features/input/commands';
import { isShapeTool, tools as appTools, type ShapeToolId, type ToolState } from '@/features/input/tool-state';
import { TOOLS, type ToolId } from './registry';
import { selectTool } from './select/machine';

/** Focus in a dialog, menu or list: Esc is theirs. */
const inOverlay = () => !!document.activeElement?.closest('dialog, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]');

/** Each tool as a command (2.7): its key, and its name in command search. Z is held as well as tapped, so the canvas keys own it. */
export function useToolCommands(state: ToolState = appTools): void {
  useCommands([
    ...TOOLS.map(t =>
      t.id === 'zoom'
        ? { id: `tool.${t.id}`, label: `${t.label} tool`, group: 'Tools', keywords: t.keywords, shownKeys: [...(t.shown ?? [t.key])], checked: () => state.get() === t.id, run: () => state.set(t.id) }
        : { id: `tool.${t.id}`, label: `${t.label} tool`, group: 'Tools', keywords: t.keywords, keys: [t.code], checked: () => state.get() === t.id, run: () => state.set(t.id) },
    ),
    // Esc puts a tool down; with Select up it leaves an entered group or clears the selection (2.8). Only
    // then: otherwise Esc belongs to whatever else uses it (a dialog, a menu, focus mode).
    {
      id: 'tool.escape',
      label: 'Back to Select',
      group: 'Tools',
      keys: ['Escape'],
      when: () => !inOverlay() && (state.get() !== 'select' || !!selectTool.current?.canEscape()),
      run: () => (state.get() !== 'select' ? state.set('select') : void selectTool.current?.escape()),
    },
  ]);
}

/** The shape tools as the strip's one Shapes block. */
const SHAPES = TOOLS.filter(t => isShapeTool(t.id)).map(t => ({ id: t.id, icon: t.icon, label: t.label, shortcut: t.shown ?? [t.key] }));

/**
 * The vertical tool strip over the canvas's left edge (2.7): Select, Hand, and the shape tools as one
 * block showing the last shape used. Zoom is a view action, not a tool to keep in hand: it lives in the
 * zoom menu at the canvas's corner, and Z still works.
 */
export function ToolStrip({ state = appTools, className }: { state?: ToolState; className?: string }) {
  const active = useSyncExternalStore(state.subscribe, state.get);
  const [lastShape, setLastShape] = useState<ShapeToolId>('rect');
  // A shape picked by its key shows on the block too.
  if (isShapeTool(active) && active !== lastShape) setLastShape(active);
  return (
    <Toolbar label="Tools" orientation="vertical" className={className}>
      {TOOLS.filter(t => t.id === 'select' || t.id === 'hand').map(t => (
        <ToolButton key={t.id} icon={t.icon} label={t.label} shortcut={t.shown ?? [t.key]} pressed={active === t.id} onClick={() => state.set(t.id as ToolId)} />
      ))}
      <ToolMenuButton items={SHAPES} current={lastShape} label="Shapes" pressed={isShapeTool(active)} onPick={id => state.set(id as ToolId)} />
    </Toolbar>
  );
}

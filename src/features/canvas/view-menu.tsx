import { useState, useSyncExternalStore, type ReactElement } from 'react';
import { Menu } from '@/design-system/components/menu';
import { snapshotLabel, type Snapshot } from './snapshots';
import { CACHE_SIZES, MB, pictureCache, setCacheCap } from './picture-cache';
import { quality, type Quality } from './crisp';

export type Ground = 'dark' | 'grey' | 'light';
export type Outside = 'clip' | 'dim';

/** How the canvas is shown. Saved per project (DN-4); never part of the document, undo or exports. */
export interface ViewOptions {
  checkerboard: boolean;
  ground: Ground;
  outside: Outside;
  hud: boolean;
  /** A 1 px outline on the object under the pointer (2.8). */
  hoverOutline: boolean;
  /** Rotate and scale each selected object about its own centre (2.10, V §2.4). */
  individualOrigins: boolean;
  /** Snap moves and resizes to other objects, the artboard and equal gaps (2.11). Ctrl or ⌘ inverts it while held. */
  snapping: boolean;
}

export const DEFAULT_VIEW: ViewOptions = { checkerboard: true, ground: 'dark', outside: 'clip', hud: false, hoverOutline: true, individualOrigins: false, snapping: true };

/** The token each ground uses, for Pixi (read through the browser) and the CSS around the canvas. */
export const GROUND_TOKEN: Record<Ground, string> = {
  dark: '--color-canvas-ground',
  grey: '--color-canvas-ground-grey',
  light: '--color-canvas-ground-light',
};

/** The camera moves the menu offers: the same ones as the keys. */
export interface ViewCommands {
  zoomIn(): void;
  zoomOut(): void;
  actual(): void;
  fitArtboard(): void;
  fitSelection(): void;
}

/** Reads saved options, keeping only known values (an older or corrupt save falls back per field). */
export function viewOptions(saved: Record<string, unknown>): ViewOptions {
  const v = saved as Partial<ViewOptions>;
  return {
    checkerboard: typeof v.checkerboard === 'boolean' ? v.checkerboard : DEFAULT_VIEW.checkerboard,
    ground: v.ground === 'dark' || v.ground === 'grey' || v.ground === 'light' ? v.ground : DEFAULT_VIEW.ground,
    outside: v.outside === 'clip' || v.outside === 'dim' ? v.outside : DEFAULT_VIEW.outside,
    hud: typeof v.hud === 'boolean' ? v.hud : DEFAULT_VIEW.hud,
    hoverOutline: typeof v.hoverOutline === 'boolean' ? v.hoverOutline : DEFAULT_VIEW.hoverOutline,
    individualOrigins: typeof v.individualOrigins === 'boolean' ? v.individualOrigins : DEFAULT_VIEW.individualOrigins,
    snapping: typeof v.snapping === 'boolean' ? v.snapping : DEFAULT_VIEW.snapping,
  };
}

/** The Compare group: snapshots of the canvas to hold up against the live picture. */
export interface CompareMenu {
  snapshots: readonly Snapshot[];
  /** The snapshot F5 and the split show. */
  activeId: number | null;
  split: boolean;
  artboard: { width: number; height: number };
  onTake: () => void;
  onSelect: (id: number) => void;
  onSplit: (split: boolean) => void;
  onRestore: (id: number) => void;
  onDelete: (id: number) => void;
  onClear: () => void;
}

export function ViewMenu({ options, onChange, commands, compare, trigger }: { options: ViewOptions; onChange: (patch: Partial<ViewOptions>) => void; commands: { readonly current: ViewCommands }; compare?: CompareMenu; trigger: ReactElement<Record<string, unknown>> }) {
  const active = compare?.snapshots.find(s => s.id === compare.activeId) ?? null;
  const [cap, setCap] = useState(pictureCache.cap);
  const q = useSyncExternalStore(quality.subscribe, quality.get);
  return (
    <Menu>
      <Menu.Trigger render={trigger} />
      <Menu.Content side="top" align="end">
        {/* The commands are read when chosen: the canvas sets them up after its first render. */}
        <Menu.Group label="Zoom">
          <Menu.Item icon="zoom-in" label="Zoom in" shortcut={['Ctrl', '=']} onSelect={() => commands.current.zoomIn()} />
          <Menu.Item icon="zoom-out" label="Zoom out" shortcut={['Ctrl', '−']} onSelect={() => commands.current.zoomOut()} />
          <Menu.Item label="100%" shortcut={['Shift', '0']} onSelect={() => commands.current.actual()} />
          <Menu.Item icon="maximize" label="Fit artboard" shortcut={['Shift', '1']} onSelect={() => commands.current.fitArtboard()} />
          <Menu.Item icon="scan" label="Fit selection" shortcut={['Shift', '2']} onSelect={() => commands.current.fitSelection()} />
        </Menu.Group>
        <Menu.Separator />
        <Menu.CheckboxItem label="Checkerboard" checked={options.checkerboard} onCheckedChange={checkerboard => onChange({ checkerboard })} />
        <Menu.CheckboxItem label="HUD" shortcut={['Alt', 'H']} checked={options.hud} onCheckedChange={hud => onChange({ hud })} />
        <Menu.CheckboxItem label="Hover outline" checked={options.hoverOutline} onCheckedChange={hoverOutline => onChange({ hoverOutline })} />
        <Menu.CheckboxItem label="Individual origins" checked={options.individualOrigins} onCheckedChange={individualOrigins => onChange({ individualOrigins })} />
        <Menu.CheckboxItem label="Snapping" checked={options.snapping} onCheckedChange={snapping => onChange({ snapping })} />
        <Menu.Separator />
        <Menu.Group label="Canvas ground">
          <Menu.RadioGroup value={options.ground} onValueChange={v => onChange({ ground: v as Ground })}>
            <Menu.RadioItem value="dark" label="Dark" />
            <Menu.RadioItem value="grey" label="Grey" />
            <Menu.RadioItem value="light" label="Light" />
          </Menu.RadioGroup>
        </Menu.Group>
        <Menu.Separator />
        <Menu.Group label="Outside the artboard">
          <Menu.RadioGroup value={options.outside} onValueChange={v => onChange({ outside: v as Outside })}>
            <Menu.RadioItem value="clip" label="Clip" />
            <Menu.RadioItem value="dim" label="Dim" />
          </Menu.RadioGroup>
        </Menu.Group>
        <Menu.Separator />
        <Menu.Submenu label="Quality" hint="Draft draws the canvas at half resolution; exports are unchanged">
          <Menu.RadioGroup value={q} onValueChange={v => quality.set(v as Quality)}>
            <Menu.RadioItem value="full" label="Full" />
            <Menu.RadioItem value="draft" label="Draft" />
          </Menu.RadioGroup>
        </Menu.Submenu>
        <Menu.Submenu label="Picture cache" hint="Memory for finished vector pictures on this computer">
          <Menu.RadioGroup
            value={String(cap)}
            onValueChange={v => {
              setCacheCap(Number(v));
              setCap(pictureCache.cap);
            }}
          >
            {CACHE_SIZES.map(b => (
              <Menu.RadioItem key={b} value={String(b)} label={b >= 1024 * MB ? '1 GB' : `${b / MB} MB`} />
            ))}
          </Menu.RadioGroup>
        </Menu.Submenu>
        {compare && (
          <>
            <Menu.Separator />
            <Menu.Group label="Compare">
              <Menu.Item icon="camera" label="Take snapshot" shortcut={['Shift', 'F5']} onSelect={compare.onTake} />
              <Menu.CheckboxItem label="Split view" hint={active ? undefined : 'Take a snapshot first'} disabled={!active} checked={compare.split && !!active} onCheckedChange={compare.onSplit} />
              <Menu.Submenu label={`Snapshots (${compare.snapshots.length})`} disabled={!compare.snapshots.length} hint={active ? 'Hold F5 to show the chosen one' : undefined}>
                <Menu.RadioGroup value={String(compare.activeId ?? '')} onValueChange={v => compare.onSelect(Number(v))}>
                  {[...compare.snapshots].reverse().map(s => (
                    <Menu.RadioItem key={s.id} value={String(s.id)} label={snapshotLabel(s)} hint={s.artboard.width === compare.artboard.width && s.artboard.height === compare.artboard.height ? undefined : `Different size: ${s.artboard.width} × ${s.artboard.height}`} />
                  ))}
                </Menu.RadioGroup>
                <Menu.Separator />
                <Menu.Item label="Restore settings" hint="Seeds and values, as one undo step" disabled={!active} onSelect={() => active && compare.onRestore(active.id)} />
                <Menu.Item label="Delete" disabled={!active} onSelect={() => active && compare.onDelete(active.id)} />
                <Menu.Item label="Clear all" onSelect={compare.onClear} />
              </Menu.Submenu>
            </Menu.Group>
          </>
        )}
      </Menu.Content>
    </Menu>
  );
}

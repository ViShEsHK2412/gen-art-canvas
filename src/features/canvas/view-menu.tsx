import { useState, useSyncExternalStore, type ReactElement } from 'react';
import { Menu } from '@/design-system/components/menu';
import { snapshotLabel, type Snapshot } from './snapshots';
import { CACHE_SIZES, MB, pictureCache, setCacheCap } from './picture-cache';
import { quality, type Quality } from './crisp';
import type { LayoutGrid } from '@/features/document/types';
import { tools } from '@/features/input/tool-state';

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
  /** The 2.12 overlays: rulers (Shift+R), guides (Shift+;), the pixel grid from 400% (Ctrl+'), the layout grid (Shift+G), safe areas. */
  rulers: boolean;
  guides: boolean;
  pixelGrid: boolean;
  layoutGrid: boolean;
  safeAreas: boolean;
  /** Alt+O: off hides every overlay above, whatever its own switch says. */
  overlays: boolean;
}

/** The overlay switches, for the commands that toggle them. */
export type OverlayOption = 'rulers' | 'guides' | 'pixelGrid' | 'layoutGrid' | 'safeAreas' | 'overlays';

/** Whether an overlay shows: its own switch, and All overlays. */
export const overlayOn = (v: ViewOptions, key: Exclude<OverlayOption, 'overlays'>) => v.overlays && v[key];

/** The View menu's layout grid choices (stored on the document, so they undo and save with it). */
export const LAYOUT_PRESETS: { id: string; label: string; grid: LayoutGrid | null }[] = [
  { id: 'none', label: 'None', grid: null },
  { id: 'thirds', label: 'Rule of thirds', grid: { columns: 0, rows: 0, margin: 0, gutter: 0, thirds: true, centre: false } },
  { id: 'centre', label: 'Centre cross', grid: { columns: 0, rows: 0, margin: 0, gutter: 0, thirds: false, centre: true } },
  { id: 'columns12', label: '12 columns', grid: { columns: 12, rows: 0, margin: 48, gutter: 24, thirds: false, centre: false } },
  { id: 'grid4', label: '4 × 4', grid: { columns: 4, rows: 4, margin: 32, gutter: 16, thirds: false, centre: false } },
];

const sameGrid = (a: LayoutGrid | null, b: LayoutGrid | null) => JSON.stringify(a) === JSON.stringify(b);
/** Which preset a grid is, or 'custom'. */
export const presetOf = (g: LayoutGrid | null) => LAYOUT_PRESETS.find(p => sameGrid(p.grid, g))?.id ?? 'custom';

export const DEFAULT_VIEW: ViewOptions = { checkerboard: true, ground: 'dark', outside: 'clip', hud: false, hoverOutline: true, individualOrigins: false, snapping: true, rulers: false, guides: true, pixelGrid: false, layoutGrid: true, safeAreas: false, overlays: true };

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
    rulers: typeof v.rulers === 'boolean' ? v.rulers : DEFAULT_VIEW.rulers,
    guides: typeof v.guides === 'boolean' ? v.guides : DEFAULT_VIEW.guides,
    pixelGrid: typeof v.pixelGrid === 'boolean' ? v.pixelGrid : DEFAULT_VIEW.pixelGrid,
    layoutGrid: typeof v.layoutGrid === 'boolean' ? v.layoutGrid : DEFAULT_VIEW.layoutGrid,
    safeAreas: typeof v.safeAreas === 'boolean' ? v.safeAreas : DEFAULT_VIEW.safeAreas,
    overlays: typeof v.overlays === 'boolean' ? v.overlays : DEFAULT_VIEW.overlays,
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

export function ViewMenu({ options, onChange, commands, compare, trigger, layoutGrid, onLayoutGrid }: { options: ViewOptions; onChange: (patch: Partial<ViewOptions>) => void; commands: { readonly current: ViewCommands }; compare?: CompareMenu; trigger: ReactElement<Record<string, unknown>>; layoutGrid?: LayoutGrid | null; onLayoutGrid?: (grid: LayoutGrid | null) => void }) {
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
          {/* The Zoom tool lives here, not in the tool strip: drag a box to zoom into it, Alt to zoom out. */}
          <Menu.Item label="Zoom to area" shortcut={['Z']} onSelect={() => tools.set('zoom')} />
        </Menu.Group>
        <Menu.Separator />
        <Menu.CheckboxItem label="Checkerboard" checked={options.checkerboard} onCheckedChange={checkerboard => onChange({ checkerboard })} />
        <Menu.CheckboxItem label="HUD" shortcut={['Alt', 'H']} checked={options.hud} onCheckedChange={hud => onChange({ hud })} />
        <Menu.CheckboxItem label="Hover outline" checked={options.hoverOutline} onCheckedChange={hoverOutline => onChange({ hoverOutline })} />
        <Menu.CheckboxItem label="Individual origins" checked={options.individualOrigins} onCheckedChange={individualOrigins => onChange({ individualOrigins })} />
        <Menu.CheckboxItem label="Snapping" checked={options.snapping} onCheckedChange={snapping => onChange({ snapping })} />
        <Menu.Separator />
        <Menu.Group label="Overlays">
          <Menu.CheckboxItem label="All overlays" shortcut={['Alt', 'O']} checked={options.overlays} onCheckedChange={overlays => onChange({ overlays })} />
          <Menu.CheckboxItem label="Rulers" shortcut={['Shift', 'R']} disabled={!options.overlays} checked={options.rulers} onCheckedChange={rulers => onChange({ rulers })} />
          <Menu.CheckboxItem label="Guides" shortcut={['Shift', ';']} disabled={!options.overlays} checked={options.guides} onCheckedChange={guides => onChange({ guides })} />
          <Menu.CheckboxItem label="Pixel grid" hint="From 400%" shortcut={['Ctrl', "'"]} disabled={!options.overlays} checked={options.pixelGrid} onCheckedChange={pixelGrid => onChange({ pixelGrid })} />
          <Menu.CheckboxItem label="Layout grid" shortcut={['Shift', 'G']} disabled={!options.overlays} checked={options.layoutGrid} onCheckedChange={v => onChange({ layoutGrid: v })} />
          <Menu.CheckboxItem label="Safe areas" disabled={!options.overlays} checked={options.safeAreas} onCheckedChange={safeAreas => onChange({ safeAreas })} />
          {onLayoutGrid && (
            <Menu.Submenu label="Layout grid style">
              <Menu.RadioGroup value={presetOf(layoutGrid ?? null)} onValueChange={v => onLayoutGrid(LAYOUT_PRESETS.find(p => p.id === v)?.grid ?? null)}>
                {LAYOUT_PRESETS.map(p => (
                  <Menu.RadioItem key={p.id} value={p.id} label={p.label} />
                ))}
              </Menu.RadioGroup>
            </Menu.Submenu>
          )}
        </Menu.Group>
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

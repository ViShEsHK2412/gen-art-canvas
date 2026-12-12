import type { ReactElement } from 'react';
import { Menu } from '@/design-system/components/menu';

export type Ground = 'dark' | 'grey' | 'light';
export type Outside = 'clip' | 'dim';

/** How the canvas is shown. Saved per project (DN-4); never part of the document, undo or exports. */
export interface ViewOptions {
  checkerboard: boolean;
  ground: Ground;
  outside: Outside;
  hud: boolean;
}

export const DEFAULT_VIEW: ViewOptions = { checkerboard: true, ground: 'dark', outside: 'clip', hud: false };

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
  };
}

export function ViewMenu({ options, onChange, commands, trigger }: { options: ViewOptions; onChange: (patch: Partial<ViewOptions>) => void; commands: { readonly current: ViewCommands }; trigger: ReactElement<Record<string, unknown>> }) {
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
      </Menu.Content>
    </Menu>
  );
}

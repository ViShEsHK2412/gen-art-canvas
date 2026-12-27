// Throwaway workbench pages for the state-machine and break-ui passes. Dev only (see main.tsx).
// Delete a page by deleting its file and its line below.
import { CodePanelPage, InspectorPage, LayerListPage, ViewportLayersPage } from './phase1-pages';
import { AddLayerDialogPage, LayoutPage } from './phase1b-pages';
import { DriverPage, ProjectBarPage, TimelinePage } from './phase2-pages';
import { ExportDialogPage } from './phase3-pages';
import { LibrariesInspectorPage, LibrariesPastePage } from './phase4-pages';
import { NodeCodePage } from './code-node-pages';
import { NodeEditorPage, NodePalettePage } from './nodes-pages';
import { SketchViewportStates } from './sketch-viewport/page';
import { StatusBarPage } from './status-bar-pages';
import { MenuPage, PopoverPage, TooltipPage } from './overlay-pages';
import { HudPage } from './hud-page';
import { ArtboardSettingsPage } from './artboard-settings-page';
import { PaletteFieldPage } from './palette-field-page';
import { PresetPickerPage } from './preset-picker-page';
import { CanvasOverlayPage } from './canvas-overlay/page';
import { SelectOverlayPage, TransformHandlesPage } from './select-overlay/page';
import { SnapGuidesPage } from './snap-guides/page';
import { RulersPage } from './rulers/page';
import { LiveShapesPage } from './live-shapes/page';
import { ShapeHandlesPage } from './shape-handles/page';
import { StyleSectionPage } from './style-section/page';
import { AlignRowPage } from './align-row/page';
import { EmptyCanvasPage } from './empty-canvas/page';
import { HistoryPage } from './history/page';
import { CommandSearchPage } from './command-search/page';
import { DsFloatingPage } from './ds-floating-page';
import { NumberFieldPage } from './number-field-page';
import { WidgetsPage } from './widgets-page';
import { InspectorV2Page } from './inspector-v2-page';
import { ToolStripPage } from './tool-strip-page';

const PAGES: Record<string, () => React.ReactNode> = {
  'states/sketch-viewport': () => <SketchViewportStates />,
  'states/layer-list': () => <LayerListPage />,
  'states/inspector': () => <InspectorPage />,
  'states/code-panel': () => <CodePanelPage />,
  'states/viewport-layers': () => <ViewportLayersPage />,
  'states/add-layer-dialog': () => <AddLayerDialogPage />,
  'states/layout': () => <LayoutPage />,
  'states/timeline': () => <TimelinePage />,
  'states/project-bar': () => <ProjectBarPage />,
  'states/keyframe-diamonds': () => <DriverPage />,
  'states/export-dialog': () => <ExportDialogPage />,
  'states/libraries': () => <LibrariesInspectorPage />,
  'states/libraries-paste': () => <LibrariesPastePage />,
  'states/status-bar': () => <StatusBarPage />,
  'states/node-editor': () => <NodeEditorPage />,
  'states/node-palette': () => <NodePalettePage />,
  'states/node-code': () => <NodeCodePage />,
  'states/menu': () => <MenuPage />,
  'states/hud': () => <HudPage />,
  'states/artboard-settings': () => <ArtboardSettingsPage />,
  'states/palette-field': () => <PaletteFieldPage />,
  'states/preset-picker': () => <PresetPickerPage />,
  'states/popover': () => <PopoverPage />,
  'states/tooltip': () => <TooltipPage />,
  'states/canvas-overlay': () => <CanvasOverlayPage />,
  'states/command-search': () => <CommandSearchPage />,
  'states/ds-floating': () => <DsFloatingPage />,
  'states/number-field': () => <NumberFieldPage />,
  'states/widgets': () => <WidgetsPage />,
  'states/inspector-v2': () => <InspectorV2Page />,
  'states/tool-strip': () => <ToolStripPage />,
  'states/select-overlay': () => <SelectOverlayPage />,
  'states/transform-handles': () => <TransformHandlesPage />,
  'states/snap-guides': () => <SnapGuidesPage />,
  'states/rulers': () => <RulersPage />,
  'states/live-shapes': () => <LiveShapesPage />,
  'states/shape-handles': () => <ShapeHandlesPage />,
  'states/style-section': () => <StyleSectionPage />,
  'states/align-row': () => <AlignRowPage />,
  'states/history': () => <HistoryPage />,
  'states/empty-canvas': () => <EmptyCanvasPage />,
};

export default function StatesPage({ page }: { page: string }) {
  const render = PAGES[page];
  return render ? render() : <p className="p-6">No workbench page called {page}. Pages: {Object.keys(PAGES).join(', ')}</p>;
}

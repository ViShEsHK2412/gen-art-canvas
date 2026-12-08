// Throwaway workbench pages for the state-machine and break-ui passes. Dev only (see main.tsx).
// Delete a page by deleting its file and its line below.
import { CodePanelPage, InspectorPage, LayerListPage, ViewportLayersPage } from './phase1-pages';
import { AddLayerDialogPage, LayoutPage } from './phase1b-pages';
import { SketchViewportStates } from './sketch-viewport/page';

const PAGES: Record<string, () => React.ReactNode> = {
  'states/sketch-viewport': () => <SketchViewportStates />,
  'states/layer-list': () => <LayerListPage />,
  'states/inspector': () => <InspectorPage />,
  'states/code-panel': () => <CodePanelPage />,
  'states/viewport-layers': () => <ViewportLayersPage />,
  'states/add-layer-dialog': () => <AddLayerDialogPage />,
  'states/layout': () => <LayoutPage />,
};

export default function StatesPage({ page }: { page: string }) {
  const render = PAGES[page];
  return render ? render() : <p className="p-6">No workbench page called {page}. Pages: {Object.keys(PAGES).join(', ')}</p>;
}

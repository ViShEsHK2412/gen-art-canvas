// Throwaway workbench pages for the state-machine and break-ui passes. Dev only (see main.tsx).
// Delete a page by deleting its folder and its line below.
import { SketchViewportStates } from './sketch-viewport/page';

const PAGES: Record<string, () => React.ReactNode> = {
  'states/sketch-viewport': () => <SketchViewportStates />,
};

export default function StatesPage({ page }: { page: string }) {
  const render = PAGES[page];
  return render ? render() : <p className="p-6">No workbench page called {page}. Pages: {Object.keys(PAGES).join(', ')}</p>;
}

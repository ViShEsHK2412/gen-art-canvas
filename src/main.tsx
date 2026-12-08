import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './app/app';

// Dev-only workbench pages (state-machine and break-ui), never in a production build.
const StatesPage = import.meta.env.DEV ? lazy(() => import('./states/index')) : null;
const page = new URLSearchParams(location.search).get('__page');

const root = document.getElementById('root');
if (!root) throw new Error('index.html is missing <div id="root">');

createRoot(root).render(
  <StrictMode>
    {StatesPage && page ? (
      <Suspense fallback={null}>
        <StatesPage page={page} />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);

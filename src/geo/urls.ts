// oxlint-disable-next-line import/default -- Vite's ?url import is the file's address
import geoUrl from './geo.js?url';
// oxlint-disable-next-line import/default -- Vite's ?url import is the file's address
import nodesUrl from '../nodes/nodes.js?url';

/**
 * Where sketch workers fetch geo.js and nodes.js. The worker turns them into its `geo` and `nodes`
 * globals, so their source stays out of the page's first load (source.ts inlines the same files into
 * exported pages).
 */
export const GEO_URLS: readonly string[] = [geoUrl, nodesUrl];

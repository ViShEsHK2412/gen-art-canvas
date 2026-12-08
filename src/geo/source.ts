// oxlint-disable-next-line import/default -- Vite's ?raw import is the file's text
import raw from './geo.js?raw';

/** geo.js as a classic script that defines createGeo, for sketch workers and exported pages. */
export const GEO_SCRIPT = raw.replace('export function createGeo', 'function createGeo');

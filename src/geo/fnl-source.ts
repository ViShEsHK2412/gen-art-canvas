// oxlint-disable-next-line import/default -- Vite's ?raw import is the file's text
import fnlRaw from 'fastnoise-lite/FastNoiseLite.js?raw';
import { FNL_URL, fnlFromSource } from './fnl-url';

/**
 * FastNoiseLite as a plain class declaration, for exported pages: put before GEO_SCRIPT inside the
 * same function, it is what geo.fnl and new node layers' noise use. (Sketch workers fetch FNL_URL.)
 */
export const FNL_SCRIPT = fnlFromSource(fnlRaw);
export { FNL_URL };

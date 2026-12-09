// oxlint-disable-next-line import/default -- Vite's ?raw import is the file's text
import geoRaw from './geo.js?raw';
// oxlint-disable-next-line import/default -- Vite's ?raw import is the file's text
import nodesRaw from '../nodes/nodes.js?raw';

/**
 * geo.js and nodes.js as one classic script that defines createGeo and createNodes, for sketch
 * workers and exported pages. Both become globals there: `geo`, and `nodes` (the node graph engine
 * that node layers run).
 */
export const GEO_SCRIPT = `${geoRaw.replace('export function createGeo', 'function createGeo')}
${nodesRaw.replace('export function createNodes', 'function createNodes')}`;

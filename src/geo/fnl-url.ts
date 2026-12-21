/** FastNoiseLite's file as scripts/vendor.mjs copies it (the version pinned in package.json). */
export const FNL_URL = '/vendor/fastnoise-lite@1.1.1/FastNoiseLite.js';

/** The package's source as a plain class declaration: it is an ES module, and runs where imports cannot. */
export const fnlFromSource = (source: string): string => source.replace('export default class FastNoiseLite', 'class FastNoiseLite');

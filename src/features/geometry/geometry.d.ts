// Local types for the geometry libraries that ship none: only what the kernel uses.

declare module 'bezier-js' {
  export interface BezierPoint {
    x: number;
    y: number;
  }
  export interface Projection extends BezierPoint {
    t: number;
    /** The distance from the projected point. */
    d: number;
  }
  export class Bezier {
    constructor(x0: number, y0: number, c1x: number, c1y: number, c2x: number, c2y: number, x1: number, y1: number);
    project(point: BezierPoint): Projection;
  }
}

declare module 'rbush' {
  export interface BBox {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }
  export default class RBush<T extends BBox> {
    constructor(maxEntries?: number);
    load(items: readonly T[]): this;
    insert(item: T): this;
    remove(item: T, equals?: (a: T, b: T) => boolean): this;
    search(box: BBox): T[];
    clear(): this;
    all(): T[];
  }
}

// Paper 0.12.18 (dev only, for comparison in kernel.browser.test.ts): typed where the test uses it.
declare module 'paper-legacy/dist/paper-core.js' {
  const paper: unknown;
  export default paper;
}

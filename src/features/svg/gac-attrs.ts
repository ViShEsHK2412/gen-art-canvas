// The names our SVG export writes so a later import (Phase 3) can rebuild what each element came
// from. One list, shared by the writer and the importer, so the two never drift apart.
export const GAC = {
  /** On an object's <g>: its id in the document. */
  object: 'data-gac-object',
  /** On an object's <g>: the shape source kind (rect, ellipse, polygon, star or path). */
  kind: 'data-gac-kind',
  /** On a live shape's <g>: its Params as JSON. */
  params: 'data-gac-params',
  /** On a path shape's <g>: each path's point ids and modes, "path=id:mode,id:mode path2=…". */
  points: 'data-gac-points',
  /** On each paint element: the shape it belongs to (stacked siblings share it). */
  shape: 'data-gac-shape',
  /** On each paint element: the style item it draws. */
  item: 'data-gac-item',
  /** On a stroke written as its outline (dashes, profiles): the source stroke item as JSON. */
  stroke: 'data-gac-stroke',
  /** On a run of shapes drawn together (their blends stay inside it, as on the canvas). */
  run: 'data-gac-run',
} as const;

/** The <metadata> element's id; it holds the whole document as JSON in CDATA. */
export const METADATA_ID = 'gac-document';

export const INKSCAPE_NS = 'http://www.inkscape.org/namespaces/inkscape';


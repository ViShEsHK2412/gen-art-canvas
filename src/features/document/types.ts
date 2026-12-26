// Document v2 (Phase 1, research/20-build-plans/phase-1.md step 1.1): a flat map of objects, every
// animatable value a Param. Nothing uses it yet; 1.2 migrates v1 projects into it, 1.3 stores it.
import type { BlendMode } from '@/lib/document';
import type { Palette } from '@/lib/palettes';
import type { GraphDef } from '@/nodes/nodes';

export type { BlendMode } from '@/lib/document';
export type { Palette } from '@/lib/palettes';

/** Objects keep their v1 ids; new ones are `o-<time36>-<seq36>` (ids.ts). */
export type Id = string;

/** A point is added for Phase 2. A palette is a whole palette object, as in v1, and is never keyed. */
export type ParamValue = number | boolean | string | [number, number] | Palette;

export interface DocumentV2 {
  format: 'gen-art-canvas';
  version: 2;
  name: string;
  artboard: 'auto' | { width: number; height: number };
  /** Frames at 60 fps, as v1. */
  duration: number;
  loop: boolean;
  /** Top-level order, bottom to top. */
  root: Id[];
  /** A flat map; groups list their children. */
  objects: Record<Id, DocObject>;
  /** Key: the asset's sha256 hex. */
  assets: Record<string, AssetRef>;
  /** Empty until Phase 5 (5.16 defines `Marker`). */
  markers: Marker[];
  /** Ruler guides (2.12), art px from the artboard's top-left. On the document, not the artboard, which can be 'auto'. */
  guides: Guide[];
  /** The layout grid drawn over the artboard (2.12), or none. */
  layoutGrid: LayoutGrid | null;
}

/** A ruler guide: `axis` 'x' is a vertical line at x = `at`; 'y' a horizontal one at y = `at`. */
export interface Guide {
  id: Id;
  axis: 'x' | 'y';
  at: number;
}

/** Columns and rows with a margin round the artboard and a gutter between; the thirds; the centre cross. */
export interface LayoutGrid {
  columns: number;
  rows: number;
  /** Art px. */
  margin: number;
  gutter: number;
  thirds: boolean;
  centre: boolean;
}

/** Not defined until 5.16, so a document has none. */
export type Marker = never;

export type ObjectKind = 'sketch' | 'generator' | 'shape' | 'group'; // text and image join in their phases

export interface Transform {
  x: Param<number>;
  y: Param<number>;
  scale: Param<number>;
  rotation: Param<number>;
  /** Default 1, multiplied with scale; negative flips (Phase 2 resize and flip). */
  scaleX: Param<number>;
  scaleY: Param<number>;
  /** The pivot, as a fraction of the object. Never animated, as in v1. */
  anchorX: number;
  anchorY: number;
}

export interface ObjectBase {
  id: Id;
  name: string;
  kind: ObjectKind;
  /** The eye: drawn. */
  visible: boolean;
  /** The check: computed (its UI arrives in Phase 7). Default true. */
  computed: boolean;
  locked: boolean;
  opacity: Param<number>;
  blend: BlendMode;
  transform: Transform;
  /** As in v1: a mask masks the object below it. */
  mask: 'off' | 'mask' | 'inverted';
  seed: number;
  /** Empty until Phase 4. */
  modifiers: Modifier[];
  ui?: { collapsed?: boolean };
}

export interface SketchObject extends ObjectBase {
  kind: 'sketch';
  runtime: 'p5' | 'canvas' | 'pixi';
  p5: '1' | '2' | 'q5';
  libraries: string[];
  code: string;
  params: Record<string, Param>;
}

export interface GeneratorObject extends ObjectBase {
  kind: 'generator';
  /** Structured, no longer a JSON string. */
  graph: GraphDef;
  /** 1: the frozen `geo.noise` (migrated layers). 2: FastNoiseLite (new generators). */
  noise: 1 | 2;
  libraries: string[];
  /** The graph's exposed inputs. */
  params: Record<string, Param>;
}

export interface ShapeObject extends ObjectBase {
  kind: 'shape';
  source: ShapeSource;
  style: StyleStack;
}

/** The live shapes (2.13): their outline is worked out from their Params (geometry/primitives.ts). */
export type PrimitiveKind = 'rect' | 'ellipse' | 'polygon' | 'star';

/** A drawn path, or a live shape's Params (meta-registry.ts PRIMITIVE_META says which each kind has). */
export type ShapeSource = { kind: 'path'; paths: PathData[] } | { kind: PrimitiveKind; params: Record<string, Param> };

export interface GroupObject extends ObjectBase {
  kind: 'group';
  children: Id[];
  /** Migrated groups are pass-through (false), so they composite exactly as in v1. */
  isolate: boolean;
}

export type DocObject = SketchObject | GeneratorObject | ShapeObject | GroupObject;

// ---- Params ---------------------------------------------------------------------------------------

export interface Param<V extends ParamValue = ParamValue> {
  /** The fixed value. */
  value: V;
  /** Exactly one main controller. */
  main: Controller;
  /** Kept, switched off, while main is not 'keys': keys are never lost. */
  keys?: Key<V>[];
  /** At most 3, applied in order on top of main. */
  extras: Extra[];
}

export type Controller =
  | { kind: 'fixed' }
  | { kind: 'keys' }
  /** The minimal Link (from and map) arrives in 4.17; `curve` joins it in Phase 5 with the Curve type. */
  | { kind: 'link'; from: ParamPath; map?: { in: [number, number]; out: [number, number] }; fallback?: number }
  /** Phase 5 (5.2 widens settings to Params). */
  | { kind: 'behaviour'; type: string; settings: Record<string, ParamValue> }
  | { kind: 'formula'; source: string }
  | { kind: 'code'; source: string };

export type ExtraKind = 'noise' | 'loop' | 'steps' | 'limit';
export interface Extra {
  id: string;
  kind: ExtraKind;
  on: boolean;
  settings: Record<string, ParamValue>;
}

export type Ease = 'linear' | 'smooth' | 'hold';
export interface Key<V extends ParamValue = ParamValue> {
  id: string;
  frame: number;
  value: V;
  ease: Ease;
}

/** `o1/params/count`, `o1/transform/x`, `o1/style/<itemId>/width`; `exposed/<id>` from 4.17 (paths.ts). */
export type ParamPath = string;

// ---- Shapes ---------------------------------------------------------------------------------------

/** A path point with a permanent id. Handles are relative to the point (step 1.9 adds the helpers). */
export interface PathPoint {
  id: number;
  x: number;
  y: number;
  in: [number, number] | null;
  out: [number, number] | null;
  mode: 'corner' | 'smooth' | 'symmetric' | 'auto';
}

export interface PathData {
  id: string;
  closed: boolean;
  /** The next point id: ids are never reused. */
  nextId: number;
  /** At most 256 points each, so one edit copies one chunk. */
  chunks: PathPoint[][];
}

export interface StyleStack {
  /** Bottom to top. */
  items: StyleItem[];
  fillRule: 'nonzero' | 'evenodd';
  opacity: Param<number>;
  blend: BlendMode;
  /** Effects arrive in Phase 6. */
  effects: [];
}

export interface ItemBase {
  id: string;
  on: boolean;
  paint: Paint;
  opacity: Param<number>;
  blend: BlendMode;
  clip: 'none' | 'inside' | 'outside';
  feather: Param<number>;
  offset: { x: Param<number>; y: Param<number> };
}

export interface FillItem extends ItemBase {
  type: 'fill';
}

export interface StrokeItem extends ItemBase {
  type: 'stroke';
  width: Param<number>;
  cap: 'butt' | 'round' | 'square';
  join: 'miter' | 'round' | 'bevel';
  miterLimit: number;
  dash: { array: number[]; offset: Param<number>; alignToCorners: boolean } | null;
  profile: WidthProfile | null;
  align: 'center' | 'inside' | 'outside';
  paintAlong: boolean;
}

export type StyleItem = FillItem | StrokeItem;

export interface GradientStop {
  /** 0 to 1 along the gradient. */
  offset: number;
  color: string;
}

export type Paint =
  | { kind: 'solid'; color: Param<string> }
  | {
      kind: 'linear' | 'radial' | 'conic';
      stops: GradientStop[];
      from: [number, number];
      to: [number, number];
      spread: 'pad' | 'repeat' | 'reflect';
      space: 'srgb' | 'oklab';
      /** A radial's height over its width, across the from → to line (1 is a circle). */
      aspect: number;
    };

/** Stroke width along the path (filled in by 6.15). */
export type WidthProfile = { t: number; left: number; right: number }[];

// ---- References -----------------------------------------------------------------------------------

/** Modifier inputs (Phase 4 and 7) store ids, never copies. */
export type ObjectRef = { ref: Id };

export interface Modifier {
  id: string;
  kind: string;
  on: boolean;
  params: Record<string, Param>;
  inputs: Record<string, ObjectRef | null>;
}

export interface AssetRef {
  hash: string;
  name: string;
  mime: string;
  bytes: number;
}

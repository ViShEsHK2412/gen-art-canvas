import type { Geo, Point } from '../geo/geo';

export type PortType = 'shapes' | 'points' | 'number' | 'text' | 'select' | 'color' | 'bool';
export type PortValue = number | string | boolean | Shape[] | Point[];

export interface Shape {
  path: Point[];
  closed: boolean;
  style?: { stroke: string | null; fill: string | null; width: number };
}

export interface InputDef {
  key: string;
  type: PortType;
  value: PortValue;
  label?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
}

export interface OutputDef {
  key: string;
  type: PortType;
}

export interface NodeType {
  type: string;
  label: string;
  category: string;
  help: string;
  inputs: InputDef[];
  outputs: OutputDef[];
  libraries?: string[];
  time?: boolean;
  sink?: boolean;
  run(values: Record<string, PortValue>, env: RunEnv): Record<string, PortValue>;
}

export interface GraphNode {
  id: string;
  type: string;
  x: number;
  y: number;
  values: Record<string, number | string | boolean>;
  /** The group node this node sits in; absent at the top level. */
  group?: string;
  /** A group's name, or a Code node's. */
  label?: string;
  /** A Code node's source, as written. */
  code?: string;
  /** A Code node's source as the worker runs it (exports removed, params blanked); set on Run. */
  runnable?: string;
  /** A Code node's ports, read from its declarations on Run. */
  ports?: { inputs: InputDef[]; outputs: OutputDef[] };
  /** Passes its input straight through instead of running. */
  bypass?: boolean;
  /** Shows a thumbnail of its result inside the node. */
  preview?: boolean;
}

export interface GraphEdge {
  id: string;
  from: string;
  fromPort: string;
  to: string;
  toPort: string;
}

/** A node input shown as a layer parameter (a slider in the inspector, keyframeable). */
export interface ExposedInput {
  /** The layer parameter's key: an identifier unique in the layer. */
  key: string;
  node: string;
  input: string;
  /** The slider's name; defaults to the node and input names. */
  label?: string;
}

export interface GraphDef {
  nodes: GraphNode[];
  edges: GraphEdge[];
  exposed?: ExposedInput[];
}

export interface RunEnv {
  t: number;
  frame: number;
  /** The layer's parameter values, for exposed inputs. */
  params?: Record<string, unknown>;
  width?: number;
  height?: number;
}

/** What each node produced on the last run, by node id: a count of shapes or points, a number, or an error. */
export type NodeInfo = Record<string, { count?: number; value?: number; error?: string; bypassed?: boolean }>;

/** What a run tells the editor besides each node's info. */
export interface NodeReport {
  /** Nodes whose result is new this run: the wires out of them light up. */
  changed: string[];
  /** The Viewer node showing on the canvas, if one is on. */
  viewing: string | null;
  /** New 184 × 72 thumbnails (drawn at 2x) of nodes with their preview on. */
  previews?: Record<string, ImageBitmap>;
}

export interface RunResult {
  output: { shapes: Shape[]; background: string; clear: boolean; stroke: string; width: number } | null;
  info: NodeInfo;
  ran: number;
  changed?: string[];
  previews?: { id: string; version: number; type: 'shapes' | 'points'; data: unknown[] }[];
  viewing?: string | null;
}

export interface Nodes {
  TYPES: NodeType[];
  BY_TYPE: Map<string, NodeType>;
  /** A node's type: built in, or for a Code node made from its code. */
  typeOf(node: GraphNode): NodeType | undefined;
  fits(from: PortType, to: PortType): boolean;
  wouldCycle(graph: GraphDef, from: string, to: string): boolean;
  librariesOf(graph: { nodes: { type: string }[] }): string[];
  /** `noise`: 1 (default), geo.noise, for node layers made before FastNoiseLite; 2, FastNoiseLite. */
  runner(o?: { noise?: 1 | 2; shuffle?: number | null }): { run(graph: GraphDef | string, env: RunEnv): RunResult };
  draw(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, result: RunResult, width: number, height: number): void;
  report(result: RunResult): void;
  /** A previewed node's thumbnail, as the editor shows it. */
  previewOf(preview: NonNullable<RunResult['previews']>[number]): ImageBitmap;
}

export function createNodes(geo: Geo): Nodes;

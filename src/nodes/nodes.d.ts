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
}

export interface GraphEdge {
  id: string;
  from: string;
  fromPort: string;
  to: string;
  toPort: string;
}

export interface GraphDef {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface RunEnv {
  t: number;
  frame: number;
  width?: number;
  height?: number;
}

/** What each node produced on the last run, by node id: a count of shapes or points, a number, or an error. */
export type NodeInfo = Record<string, { count?: number; value?: number; error?: string }>;

export interface RunResult {
  output: { shapes: Shape[]; background: string; clear: boolean; stroke: string; width: number } | null;
  info: NodeInfo;
  ran: number;
}

export interface Nodes {
  TYPES: NodeType[];
  BY_TYPE: Map<string, NodeType>;
  fits(from: PortType, to: PortType): boolean;
  wouldCycle(graph: GraphDef, from: string, to: string): boolean;
  librariesOf(graph: { nodes: { type: string }[] }): string[];
  runner(): { run(graph: GraphDef | string, env: RunEnv): RunResult };
  draw(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, result: RunResult, width: number, height: number): void;
  report(result: RunResult): void;
}

export function createNodes(geo: Geo): Nodes;

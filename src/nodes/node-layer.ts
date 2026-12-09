import { createGeo } from '@/geo/geo';
import type { Layer } from '@/lib/document';
import type { Preset } from '@/lib/presets';
import { createNodes, type GraphDef, type GraphNode, type NodeType } from './nodes';

/**
 * A node layer is a Canvas 2D layer whose code is this fixed template: the graph lives in its `graph`
 * parameter as JSON, so undo, saving, the timeline, exports and live changes all work as for any
 * parameter. The worker's global `nodes` (src/nodes/nodes.js) runs it.
 */
export const NODE_MARKER = '// Node graph:';

/** The engine on the app side: node types, port rules and loop checks for the editor. */
export const NODES = createNodes(createGeo(1));

export const EMPTY_GRAPH: GraphDef = { nodes: [], edges: [] };

export function nodeLayerCode(graph: GraphDef): string {
  return `${NODE_MARKER} this layer is drawn by its nodes. Edit them in the Nodes tab.
// nodes, the graph engine, is a global in every sketch, like geo.
export const params = {
  graph: ${JSON.stringify(JSON.stringify(graph))},
};

export const size = [1080, 1080];

const graph = nodes.runner();

export function draw({ ctx, t, frame, width, height, params }) {
  const result = graph.run(params.graph, { t, frame, width, height });
  nodes.draw(ctx, result, width, height);
  nodes.report(result);
}
`;
}

export function isNodeLayer(layer: Pick<Layer, 'code' | 'runtime'>): boolean {
  return layer.runtime === 'canvas' && layer.code.startsWith(NODE_MARKER);
}

/** The layer's graph, or an empty one when the value is not a graph. */
export function graphOf(layer: Pick<Layer, 'values'>): GraphDef {
  const raw = layer.values.graph;
  if (typeof raw !== 'string') return EMPTY_GRAPH;
  try {
    const g = JSON.parse(raw) as Partial<GraphDef>;
    return { nodes: Array.isArray(g.nodes) ? g.nodes : [], edges: Array.isArray(g.edges) ? g.edges : [] };
  } catch {
    return EMPTY_GRAPH;
  }
}

/**
 * A node's type, or for a type this version does not know (a file from a newer version, a typo in a
 * hand-edited file) a stand-in with the ports its wires use, so it shows up and can be deleted.
 */
export function defOf(node: GraphNode, graph: GraphDef): NodeType {
  const known = NODES.BY_TYPE.get(node.type);
  if (known) return known;
  const ins = [...new Set(graph.edges.filter(e => e.to === node.id).map(e => e.toPort))];
  const outs = [...new Set(graph.edges.filter(e => e.from === node.id).map(e => e.fromPort))];
  return {
    type: node.type,
    label: 'Unknown node',
    category: '',
    help: `“${node.type}” is not a node type in this version. Delete it, or open the file in the version that made it.`,
    inputs: ins.map(key => ({ key, type: 'shapes', value: [] })),
    outputs: outs.map(key => ({ key, type: 'shapes' })),
    run: () => ({}),
  };
}

export const isUnknown = (def: NodeType) => def.category === '';

let counter = 0;
/** A node id unique within its graph. */
export function newNodeId(graph: GraphDef, type: string): string {
  const base = type.replace(/[^a-z0-9]+/gi, '-');
  let id: string;
  do id = `${base}-${(++counter).toString(36)}`;
  while (graph.nodes.some(n => n.id === id));
  return id;
}

export function newEdgeId(): string {
  return `e-${Date.now().toString(36)}-${(++counter).toString(36)}`;
}

/** A node of `type` with no values of its own (so it follows the type's defaults). */
export function makeNode(graph: GraphDef, type: string, x: number, y: number): GraphNode {
  return { id: newNodeId(graph, type), type, x: Math.round(x), y: Math.round(y), values: {} };
}

/** A hexagon, rounded, wobbling with noise over time and repeated around the centre. */
export const STARTER_GRAPH: GraphDef = {
  nodes: [
    { id: 'shape', type: 'polygon', x: 0, y: 0, values: { y: 330, radius: 110, sides: 6 } },
    { id: 'round', type: 'smooth', x: 260, y: 0, values: { passes: 3 } },
    { id: 'time', type: 'time', x: 260, y: 220, values: { speed: 0.25 } },
    { id: 'wobble', type: 'noise-displace', x: 520, y: 40, values: { amount: 40, scale: 0.008 } },
    { id: 'ring', type: 'repeat-radial', x: 780, y: 0, values: { count: 12 } },
    { id: 'out', type: 'output', x: 1040, y: 20, values: {} },
  ],
  edges: [
    { id: 'e1', from: 'shape', fromPort: 'shapes', to: 'round', toPort: 'shapes' },
    { id: 'e2', from: 'round', fromPort: 'shapes', to: 'wobble', toPort: 'shapes' },
    { id: 'e3', from: 'time', fromPort: 'value', to: 'wobble', toPort: 'z' },
    { id: 'e4', from: 'wobble', fromPort: 'shapes', to: 'ring', toPort: 'shapes' },
    { id: 'e5', from: 'ring', fromPort: 'shapes', to: 'out', toPort: 'shapes' },
  ],
};

export const NODE_PRESET: Preset = {
  id: 'node-graph',
  name: 'Node graph',
  runtime: 'canvas',
  description: 'Build a drawing from connected nodes, no code.',
  code: nodeLayerCode(STARTER_GRAPH),
};

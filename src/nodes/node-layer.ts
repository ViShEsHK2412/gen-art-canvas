import { createGeo } from '@/geo/geo';
import type { Layer } from '@/lib/document';
import type { Preset } from '@/lib/presets';
import { labelFromKey, type CodeProblem } from '@/lib/params';
import { analyzeCodeNode, CODE_STARTER, forkCode } from './code-node';
import { createNodes, type ExposedInput, type GraphDef, type GraphNode, type InputDef, type NodeType, type PortType } from './nodes';

/**
 * A node layer is a Canvas 2D layer whose code is this fixed template: the graph lives in its `graph`
 * parameter as JSON, so undo, saving, the timeline, exports and live changes all work as for any
 * parameter. The worker's global `nodes` (src/nodes/nodes.js) runs it.
 */
export const NODE_MARKER = '// Node graph:';

/** The engine on the app side: node types, port rules and loop checks for the editor. */
export const NODES = createNodes(createGeo(1));

export const EMPTY_GRAPH: GraphDef = { nodes: [], edges: [] };

export const inputLabel = (i: InputDef) => i.label ?? labelFromKey(i.key);

/** Input types that can be layer parameters: the ones a slider, switch, colour, choice or text field sets. */
export const EXPOSABLE: ReadonlySet<PortType> = new Set(['number', 'bool', 'color', 'select', 'text']);

/** The node and input an exposed parameter points at, when both still exist. */
export function exposedTarget(graph: GraphDef, x: ExposedInput): { node: GraphNode; def: NodeType; input: InputDef } | null {
  const node = graph.nodes.find(n => n.id === x.node);
  const def = node && NODES.typeOf(node);
  const input = def?.inputs.find(i => i.key === x.input);
  return node && def && input && EXPOSABLE.has(input.type) ? { node, def, input } : null;
}

/** A slider's name: the input's own ("Count"), or with its node's ("Repeat radial count") when two share it. */
export function exposedLabel(graph: GraphDef, x: ExposedInput): string {
  if (x.label?.trim()) return x.label.trim();
  const t = exposedTarget(graph, x);
  if (!t) return x.key;
  const own = inputLabel(t.input);
  const shared = (graph.exposed ?? []).some(o => o !== x && o.key !== x.key && (() => {
    const u = exposedTarget(graph, o);
    return !!u && inputLabel(u.input) === own;
  })());
  return shared ? `${t.def.label} ${own.toLowerCase()}` : own;
}

/** A parameter key for a node input: readable (polygon_radius), an identifier, unique in the layer. */
export function exposeKey(graph: GraphDef, nodeId: string, input: string): string {
  const node = graph.nodes.find(n => n.id === nodeId);
  const base = `${node?.type ?? 'node'}_${input}`.replace(/[^a-z0-9_]+/gi, '_').replace(/^(\d)/, '_$1');
  const taken = new Set([...(graph.exposed ?? []).map(x => x.key), 'graph']);
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;
  return key;
}

/** The `params` lines for a graph's exposed inputs, defaulting to each input's current value. */
function exposedParams(graph: GraphDef): string[] {
  return (graph.exposed ?? []).flatMap(x => {
    const t = exposedTarget(graph, x);
    if (!t) return [];
    const { node, input } = t;
    const value = node.values[input.key] ?? input.value;
    const fields = [`value: ${JSON.stringify(value)}`, `label: ${JSON.stringify(exposedLabel(graph, x))}`];
    if (input.type === 'number') {
      if (input.min !== undefined) fields.push(`min: ${input.min}`);
      if (input.max !== undefined) fields.push(`max: ${input.max}`);
      if (input.step !== undefined) fields.push(`step: ${input.step}`);
    }
    if (input.type === 'select') fields.push(`options: ${JSON.stringify(input.options ?? [])}`);
    return [`  ${x.key}: { ${fields.join(', ')} },`];
  });
}

/** What of a graph shapes the layer's code: only its exposed parameters. */
export const exposureOf = (graph: GraphDef) => exposedParams(graph).join('\n');

/** `noise`: 1, geo.noise (node layers made before FastNoiseLite); 2, FastNoiseLite (new ones). */
export function nodeLayerCode(graph: GraphDef, noise: 1 | 2 = 1): string {
  return `${NODE_MARKER} this layer is drawn by its nodes. Edit them in the Nodes tab.
// nodes, the graph engine, is a global in every sketch, like geo.
export const params = {
  graph: ${JSON.stringify(JSON.stringify(graph))},
${exposedParams(graph).join('\n')}
};

export const size = [1080, 1080];

const graph = nodes.runner(${noise === 2 ? '{ noise: 2 }' : ''});

export function draw({ ctx, t, frame, width, height, params }) {
  const result = graph.run(params.graph, { t, frame, width, height, params });
  nodes.draw(ctx, result, width, height);
  nodes.report(result);
}
`;
}

/** Which noise a node layer's code runs: 2 when it asks for FastNoiseLite, otherwise 1. */
export function noiseOf(code: string): 1 | 2 {
  return code.includes('nodes.runner({ noise: 2 })') ? 2 : 1;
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
    const graph: GraphDef = { nodes: Array.isArray(g.nodes) ? g.nodes : [], edges: Array.isArray(g.edges) ? g.edges : [] };
    if (Array.isArray(g.exposed) && g.exposed.length) graph.exposed = g.exposed;
    return graph;
  } catch {
    return EMPTY_GRAPH;
  }
}

/**
 * A node's type, or for a type this version does not know (a file from a newer version, a typo in a
 * hand-edited file) a stand-in with the ports its wires use, so it shows up and can be deleted.
 */
export function defOf(node: GraphNode, graph: GraphDef): NodeType {
  const known = NODES.typeOf(node);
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
  const node: GraphNode = { id: newNodeId(graph, type), type, x: Math.round(x), y: Math.round(y), values: {} };
  if (type !== 'code') return node;
  const a = analyzeCodeNode(CODE_STARTER);
  return a.ok ? { ...node, code: CODE_STARTER, runnable: a.runnable, ports: a.ports } : { ...node, code: CODE_STARTER };
}

// ---- Code nodes -----------------------------------------------------------------------------------
export const isCodeNode = (n: GraphNode) => n.type === 'code';

/**
 * Runs new code on a Code node: its ports follow the declarations, values and wires for inputs that
 * are gone are dropped, and wires whose type changed are cut. A problem leaves the node as it was.
 */
export function runCodeNode(graph: GraphDef, id: string, code: string): { graph: GraphDef } | { problem: CodeProblem } {
  const a = analyzeCodeNode(code);
  if (!a.ok) return { problem: a.problem };
  const inType = new Map(a.ports.inputs.map(i => [i.key, i.type]));
  const outType = new Map(a.ports.outputs.map(o => [o.key, o.type]));
  const nodes = graph.nodes.map(n => {
    if (n.id !== id) return n;
    const values = Object.fromEntries(Object.entries(n.values).filter(([k]) => inType.has(k)));
    return { ...n, code, runnable: a.runnable, ports: a.ports, values };
  });
  const typeAt = (nodeId: string, port: string, dir: 'in' | 'out') => {
    const n = nodes.find(x => x.id === nodeId);
    const def = n && NODES.typeOf(n);
    return (dir === 'in' ? def?.inputs : def?.outputs)?.find(p => p.key === port)?.type;
  };
  const edges = graph.edges.filter(e => {
    if (e.to === id) return inType.has(e.toPort) && typeAt(e.from, e.fromPort, 'out') === inType.get(e.toPort);
    if (e.from === id) return outType.has(e.fromPort) && typeAt(e.to, e.toPort, 'in') === outType.get(e.fromPort);
    return true;
  });
  return { graph: { ...graph, nodes, edges } };
}

/** A built-in node turned into a Code node doing the same, in place: same id, wires and values. */
export function forkNode(graph: GraphDef, id: string): GraphDef {
  const node = graph.nodes.find(n => n.id === id);
  const def = node && NODES.BY_TYPE.get(node.type);
  if (!node || !def || def.sink || node.type === 'code' || node.type === GROUP_TYPE) return graph;
  const code = forkCode(def, node);
  const a = analyzeCodeNode(code);
  if (!a.ok) return graph;
  return { ...graph, nodes: graph.nodes.map(n => (n.id === id ? { ...n, type: 'code', label: def.label, code, runnable: a.runnable, ports: a.ports } : n)) };
}

// ---- groups ---------------------------------------------------------------------------------------
/**
 * A group is a named frame around nodes: a node of type `group` that the engine never runs. Its members
 * carry its id in `group`; the frame's box follows them, and dragging it moves them together.
 */
export const GROUP_TYPE = 'group';
export const isGroup = (n: GraphNode) => n.type === GROUP_TYPE;
export const membersOf = (graph: GraphDef, groupId: string) => graph.nodes.filter(n => n.group === groupId && !isGroup(n));

/** Puts nodes in a new group (leaving any group they were in) and returns the graph and the group's id. */
export function groupNodes(graph: GraphDef, ids: readonly string[], label = 'Group'): { graph: GraphDef; id: string } {
  const pick = new Set(graph.nodes.filter(n => ids.includes(n.id) && !isGroup(n)).map(n => n.id));
  const id = newNodeId(graph, GROUP_TYPE);
  if (!pick.size) return { graph, id };
  const frame: GraphNode = { id, type: GROUP_TYPE, x: 0, y: 0, values: {}, label };
  const nodes = graph.nodes.map(n => (pick.has(n.id) ? { ...n, group: id } : n));
  return { graph: tidyGroups({ ...graph, nodes: [frame, ...nodes] }), id };
}

/** Takes a group's frame away; its nodes stay where they are. */
export function ungroup(graph: GraphDef, groupId: string): GraphDef {
  return tidyGroups({ ...graph, nodes: graph.nodes.filter(n => n.id !== groupId).map(n => (n.group === groupId ? withoutGroup(n) : n)) });
}

function withoutGroup(n: GraphNode): GraphNode {
  const { group: _, ...rest } = n;
  return rest;
}

/** Drops groups with no nodes left and group marks that point at no group. */
export function tidyGroups(graph: GraphDef): GraphDef {
  const used = new Set(graph.nodes.filter(n => !isGroup(n) && n.group).map(n => n.group));
  const groups = new Set(graph.nodes.filter(n => isGroup(n) && used.has(n.id)).map(n => n.id));
  let changed = false;
  const nodes = graph.nodes.flatMap(n => {
    if (isGroup(n) && !groups.has(n.id)) return (changed = true), [];
    if (n.group && !groups.has(n.group)) return (changed = true), [withoutGroup(n)];
    return [n];
  });
  return changed ? { ...graph, nodes } : graph;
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
  // New node layers use FastNoiseLite (decision 1-A); layers already in documents keep geo.noise.
  code: nodeLayerCode(STARTER_GRAPH, 2),
};

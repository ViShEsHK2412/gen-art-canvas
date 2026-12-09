// State-machine + break-ui workbench for the node phase: the node editor, the inspector's node section
// and the node palette, each in every state, under demo and worst-case data.
import { useMemo, useState } from 'react';
import { Tabs } from '@/design-system/components/tabs';
import { NodeEditor, NodePalette, type NodeLive } from '@/components/node-editor';
import { NodeProperties } from '@/components/node-properties';
import { NODES, STARTER_GRAPH } from '@/nodes/node-layer';
import type { GraphDef, GraphNode, NodeInfo } from '@/nodes/nodes';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

const LONG_ERROR =
  'grid-points failed: 4000 × 4000 is 16000000 points, over the limit of a million. Use fewer columns or rows, or a Poisson points node with a larger spacing, which spreads points evenly without a grid.';

/** The starter graph's results as the worker reports them. */
const STARTER_INFO: NodeInfo = { shape: { count: 1 }, round: { count: 1 }, time: { value: 12.75 }, wobble: { count: 1 }, ring: { count: 12 }, out: { count: 12 } };

/** Every node type once, in a grid, wired in a chain where the types allow. */
function everyType(): GraphDef {
  const nodes: GraphNode[] = NODES.TYPES.map((t, i) => ({ id: `n${i}`, type: t.type, x: (i % 8) * 230, y: Math.floor(i / 8) * 330, values: {} }));
  const edges: GraphDef['edges'] = [];
  for (let i = 1; i < nodes.length; i++) {
    const a = NODES.BY_TYPE.get(nodes[i - 1]!.type)!, b = NODES.BY_TYPE.get(nodes[i]!.type)!;
    const out = a.outputs[0];
    const into = out && b.inputs.find(p => p.type === out.type);
    if (out && into && !edges.some(e => e.to === nodes[i]!.id && e.toPort === into.key)) edges.push({ id: `e${i}`, from: nodes[i - 1]!.id, fromPort: out.key, to: nodes[i]!.id, toPort: into.key });
  }
  return { nodes, edges };
}

/** n nodes in a long chain of transforms, for size and speed. */
function chain(n: number): GraphDef {
  const nodes: GraphNode[] = [{ id: 'c0', type: 'circle', x: 0, y: 0, values: {} }];
  for (let i = 1; i < n - 1; i++) nodes.push({ id: `c${i}`, type: 'transform', x: (i % 20) * 230, y: Math.floor(i / 20) * 260, values: { angle: 3 } });
  nodes.push({ id: 'out', type: 'output', x: (n % 20) * 230, y: Math.floor(n / 20) * 260, values: {} });
  const edges = nodes.slice(1).map((nd, i) => ({ id: `w${i}`, from: nodes[i]!.id, fromPort: 'shapes', to: nd.id, toPort: 'shapes' }));
  return { nodes, edges };
}

function withValues(g: GraphDef, id: string, values: GraphNode['values']): GraphDef {
  return { ...g, nodes: g.nodes.map(n => (n.id === id ? { ...n, values: { ...n.values, ...values } } : n)) };
}

const heading = <Tabs label="Bottom panel" items={[{ value: 'code', label: 'Code' }, { value: 'timeline', label: 'Timeline' }, { value: 'nodes', label: 'Nodes' }]} value="nodes" onChange={() => {}} />;

/**
 * Runs a graph once here, as the worker would, for what the editor shows live: results, thumbnails
 * of previewed nodes, the Viewer on the canvas, and (optionally) every node lit as if playing.
 */
function liveOf(graph: GraphDef, litAll = false): { info: NodeInfo; live: NodeLive } {
  const res = NODES.runner().run(graph, { t: 2, frame: 120, width: 1080, height: 1080 });
  const previews = new Map((res.previews ?? []).map(p => [p.id, NODES.previewOf(p)]));
  return { info: res.info, live: { changed: new Set(litAll ? res.changed : []), viewing: res.viewing ?? null, previews } };
}

function RunningEditor({ initial, select = null, litAll = false, locked = false }: { initial: GraphDef; select?: string | null; litAll?: boolean; locked?: boolean }) {
  const [graph, setGraph] = useState(initial);
  const [selected, setSelected] = useState<string | null>(select);
  const { info, live } = useMemo(() => liveOf(graph, litAll), [graph, litAll]);
  return (
    <div className="grid grid-cols-[1fr_280px] min-h-0">
      <NodeEditor heading={heading} layerId="layer-1" graph={graph} info={info} live={live} locked={locked} selectedNode={selected} onSelectNode={setSelected} onGraph={setGraph} onAddNodeLayer={() => {}} />
      <div className="border-l border-line-subtle overflow-auto">
        <NodeProperties graph={graph} nodeId={selected} info={info} locked={locked} onGraph={setGraph} />
      </div>
    </div>
  );
}

function LiveEditor({ initial, info, locked = false, layer = 'layer-1', select = null, layerValues }: { initial: GraphDef; info?: NodeInfo; locked?: boolean; layer?: string | null; select?: string | null; layerValues?: Record<string, unknown> }) {
  const [graph, setGraph] = useState(initial);
  const [selected, setSelected] = useState<string | null>(select);
  return (
    <div className="grid grid-cols-[1fr_280px] min-h-0">
      <NodeEditor heading={heading} layerId={layer} graph={graph} info={info} layerValues={layerValues} locked={locked} selectedNode={selected} onSelectNode={setSelected} onGraph={setGraph} onAddNodeLayer={() => {}} />
      <div className="border-l border-line-subtle overflow-auto">
        <NodeProperties graph={graph} nodeId={selected} info={info} locked={locked} onGraph={setGraph} />
      </div>
    </div>
  );
}

function editorStates(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const errorGraph: GraphDef = {
    nodes: [
      { id: 'grid', type: 'grid-points', x: 0, y: 0, values: { columns: 4000, rows: 4000 } },
      { id: 'copy', type: 'copy-to-points', x: 260, y: 0, values: {} },
      { id: 'c', type: 'circle', x: 0, y: 260, values: { radius: 12 } },
      { id: 'out', type: 'output', x: 520, y: 0, values: {} },
    ],
    edges: [
      { id: 'e1', from: 'grid', fromPort: 'points', to: 'copy', toPort: 'points' },
      { id: 'e2', from: 'c', fromPort: 'shapes', to: 'copy', toPort: 'shapes' },
      { id: 'e3', from: 'copy', fromPort: 'shapes', to: 'out', toPort: 'shapes' },
    ],
  };
  const errorInfo: NodeInfo = { grid: { error: worst ? LONG_ERROR : '4000 × 4000 is over a million points. Use fewer columns or rows.' }, copy: { count: 0 }, c: { count: 1 }, out: { count: 0 } };
  const big = worst ? chain(200) : everyType();
  const bigInfo: NodeInfo = Object.fromEntries(big.nodes.map((n, i) => [n.id, worst ? { count: 1_234_567 + i } : { count: i * 3 }]));
  const lsys = withValues({ nodes: [{ id: 'l', type: 'l-system', x: 0, y: 0, values: {} }, { id: 'out', type: 'output', x: 260, y: 0, values: {} }], edges: [{ id: 'e', from: 'l', fromPort: 'shapes', to: 'out', toPort: 'shapes' }] }, 'l', {
    rules: worst ? 'F=FF+[+F-F-F]-[-F+F+F]; X=F[+X][-X]FX; Y=YFX[+Y][-Y]; Z=F[-Z]F[+Z]FZ+[[Z]-Z]-F[-FZ]+Z' : 'F=FF+[+F-F-F]-[-F+F+F]',
    axiom: worst ? 'FXYZFXYZFXYZFXYZFXYZFXYZFXYZFXYZ' : 'F',
  });
  // Inputs shown as layer sliders: the node shows the slider's value; the inspector says where it comes from.
  const exposedGraph: GraphDef = {
    ...STARTER_GRAPH,
    exposed: worst
      ? [
          { key: 'repeat_radial_count', node: 'ring', input: 'count' },
          { key: 'polygon_sides', node: 'shape', input: 'sides' },
          { key: 'polygon_radius', node: 'shape', input: 'radius' },
          { key: 'polygon_rotation', node: 'shape', input: 'rotation' },
          { key: 'noise_displace_amount', node: 'wobble', input: 'amount', label: 'How far the outline wanders from its smooth shape' },
        ]
      : [{ key: 'repeat_radial_count', node: 'ring', input: 'count' }],
  };
  const exposedValues = worst ? { repeat_radial_count: 123_456, polygon_sides: 99, polygon_radius: 987_654.321, polygon_rotation: -359.999, noise_displace_amount: 0.00001 } : { repeat_radial_count: 18 };
  // Groups: frames around nodes. Worst case: a long name, a one-node group, groups side by side.
  const grouped: GraphDef = {
    ...STARTER_GRAPH,
    nodes: [
      { id: 'g1', type: 'group', x: 0, y: 0, values: {}, label: worst ? 'The base outline before any wobble, smoothing or repetition is applied to it' : 'Base shape' },
      ...(worst ? [{ id: 'g2', type: 'group', x: 0, y: 0, values: {}, label: 'W' }] : []),
      ...STARTER_GRAPH.nodes.map(n => (n.id === 'shape' || n.id === 'round' ? { ...n, group: 'g1' } : worst && n.id === 'time' ? { ...n, group: 'g2' } : n)),
    ],
  };
  // Part 4: previews, bypass, the Viewer, lit wires.
  const flag = (g: GraphDef, ids: string[], f: Partial<GraphNode>): GraphDef => ({ ...g, nodes: g.nodes.map(n => (ids.includes(n.id) ? { ...n, ...f } : n)) });
  const previewed = worst
    ? {
        nodes: [
          { id: 'many', type: 'random-points', x: 0, y: 0, values: { count: 200000 }, preview: true },
          { id: 'none', type: 'random-points', x: 0, y: 300, values: { count: 0 }, preview: true },
          { id: 'tiny', type: 'circle', x: 260, y: 300, values: { radius: 0.5 }, preview: true },
          { id: 'wide', type: 'line', x: 260, y: 0, values: { x1: -50000, y1: 0, x2: 50000, y2: 1 }, preview: true },
          { id: 'bad', type: 'grid-points', x: 520, y: 0, values: { columns: 4000, rows: 4000 }, preview: true },
          { id: 'out', type: 'output', x: 780, y: 0, values: {} },
        ],
        edges: [{ id: 'e', from: 'tiny', fromPort: 'shapes', to: 'out', toPort: 'shapes' }],
      }
    : flag(STARTER_GRAPH, ['shape', 'wobble', 'ring'], { preview: true });
  const bypassed = worst ? flag(flag(errorGraph, ['grid', 'copy'], { bypass: true }), ['grid'], { preview: true }) : flag(STARTER_GRAPH, ['round', 'wobble'], { bypass: true });
  const viewer: GraphDef = {
    nodes: [...STARTER_GRAPH.nodes, { id: 'view', type: 'viewer', x: 520, y: 300, values: {} }],
    edges: [...STARTER_GRAPH.edges, { id: 'ev', from: 'round', fromPort: 'shapes', to: 'view', toPort: 'shapes' }],
  };
  const unknown: GraphDef = { nodes: [...STARTER_GRAPH.nodes, { id: 'mystery', type: 'from-a-newer-version', x: 260, y: 400, values: {} }], edges: [...STARTER_GRAPH.edges, { id: 'em', from: 'mystery', fromPort: 'shapes', to: 'ring', toPort: 'shapes' }] };
  return [
    { id: 'code-layer', label: 'Selected layer is code', group: 'Layer', render: () => <LiveEditor initial={STARTER_GRAPH} layer={null} /> },
    { id: 'empty', label: 'Node layer, no nodes', group: 'Layer', render: () => <LiveEditor initial={{ nodes: [], edges: [] }} /> },
    { id: 'starter', label: 'Starter graph, reporting', group: 'Graph', render: () => <LiveEditor initial={STARTER_GRAPH} info={STARTER_INFO} /> },
    { id: 'booting', label: 'Starter graph, no results yet', group: 'Graph', render: () => <LiveEditor initial={STARTER_GRAPH} /> },
    { id: 'selected', label: 'A node selected', group: 'Graph', render: () => <LiveEditor initial={STARTER_GRAPH} info={STARTER_INFO} select="wobble" /> },
    { id: 'error', label: 'A node failed', group: 'Graph', render: () => <LiveEditor initial={errorGraph} info={errorInfo} select="grid" /> },
    { id: 'text', label: 'Text inputs (L-system)', group: 'Graph', render: () => <LiveEditor initial={lsys} info={{ l: { count: worst ? 2_000_000 : 1024 }, out: { count: worst ? 2_000_000 : 1024 } }} select="l" /> },
    { id: 'unknown', label: 'Unknown node type in file', group: 'Graph', render: () => <LiveEditor initial={unknown} info={STARTER_INFO} /> },
    { id: 'locked', label: 'Locked layer', group: 'Graph', render: () => <LiveEditor initial={STARTER_GRAPH} info={STARTER_INFO} locked select="shape" /> },
    { id: 'exposed', label: 'Inputs shown as layer sliders', group: 'Part 3', render: () => <LiveEditor initial={exposedGraph} info={STARTER_INFO} layerValues={exposedValues} select="ring" /> },
    { id: 'exposed-other', label: 'Exposed input, other node selected', group: 'Part 3', render: () => <LiveEditor initial={exposedGraph} info={STARTER_INFO} layerValues={exposedValues} select="shape" /> },
    { id: 'group', label: 'Nodes in a group', group: 'Part 3', render: () => <LiveEditor initial={grouped} info={STARTER_INFO} /> },
    { id: 'group-selected', label: 'Group selected', group: 'Part 3', render: () => <LiveEditor initial={grouped} info={STARTER_INFO} select="g1" /> },
    { id: 'group-locked', label: 'Group, locked layer', group: 'Part 3', render: () => <LiveEditor initial={grouped} info={STARTER_INFO} locked select="g1" /> },
    { id: 'preview', label: worst ? 'Previews: 200k points, empty, tiny, huge, failed' : 'Nodes with previews', group: 'Part 4', render: () => <RunningEditor initial={previewed} /> },
    { id: 'bypass', label: worst ? 'Bypassed nodes, one failing' : 'Bypassed nodes', group: 'Part 4', render: () => <RunningEditor initial={bypassed} select={worst ? 'grid' : 'round'} /> },
    { id: 'viewer', label: 'Viewer on the canvas', group: 'Part 4', render: () => <RunningEditor initial={viewer} select="view" /> },
    { id: 'lit', label: 'Playing: changing wires lit', group: 'Part 4', render: () => <RunningEditor initial={STARTER_GRAPH} litAll /> },
    { id: 'big', label: worst ? '200 nodes, huge counts' : 'Every node type', group: 'Size', render: () => <LiveEditor initial={big} info={bigInfo} /> },
  ];
}

function paletteStates(): WorkbenchState[] {
  return [{ id: 'palette', label: 'Add node palette', group: 'Palette', render: () => <NodePalette open onClose={() => {}} onPick={() => {}} /> }];
}

export const NodeEditorPage = () => <WorkbenchPage states={editorStates} widths={[1280, 1024, 720]} height={520} />;
export const NodePalettePage = () => <WorkbenchPage states={paletteStates} widths={[1280, 360]} height={760} />;

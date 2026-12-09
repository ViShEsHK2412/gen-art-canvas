import { useEffect, useMemo, useRef, useState, memo, type ReactNode } from 'react';
import {
  GraphCanvas,
  GraphPort,
  GraphProvider,
  useGraphView,
  type GraphConnection,
  type GraphNodeChanges,
  type GraphNodeProps,
  type GraphNodeView,
  type GraphOnDelete,
  type GraphWire,
  type GraphWireChanges,
} from '@/design-system/components/graph';
import { Button, IconButton } from '@/design-system/components/button';
import { Dialog } from '@/design-system/components/dialog';
import { EmptyState } from '@/design-system/components/feedback';
import { TextField } from '@/design-system/components/fields';
import { Icon } from '@/design-system/components/icon';
import { List, ListGroup, ListRow } from '@/design-system/components/list';
import { Panel, PanelActions, PanelHeader } from '@/design-system/components/panel';
import type { IconName } from '@/design-system/icon-names';
import { labelFromKey } from '@/lib/params';
import { defOf, groupNodes, inputLabel, isGroup, isUnknown, makeNode, membersOf, newEdgeId, NODES, tidyGroups, ungroup } from '@/nodes/node-layer';
import type { GraphDef, GraphNode, NodeInfo, NodeType, PortType } from '@/nodes/nodes';

/** Icons by node category. */
export const CATEGORY_ICON: Record<string, IconName> = {
  Shapes: 'shape',
  Points: 'pen',
  Generate: 'sketch',
  Modify: 'direct',
  Repeat: 'loop',
  Combine: 'layers',
  Values: 'sliders',
  Output: 'export',
};

/** Port types that take wires: the rest (select, colour, text, switch) are set in the inspector. */
const WIRED: ReadonlySet<PortType> = new Set(['shapes', 'points', 'number']);
/** The design system's port shapes (DESIGN.md §6.24): diamond for geometry, triangle for fields, square for values. */
const PORT_SHAPE: Partial<Record<PortType, string>> = { shapes: 'geometry', points: 'field', number: 'value' };

export { inputLabel };

/** A number as a node shows it: up to four significant decimals, no trailing zeros. */
export function formatValue(v: unknown): string {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(4)));
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  return String(v);
}

/** What a node's header says it produced. */
function statusText(def: NodeType, info: NodeInfo[string] | undefined): string {
  if (!info || info.error) return '';
  if (info.count !== undefined) return info.count.toLocaleString('en-US');
  if (info.value !== undefined && def.outputs[0]?.type === 'number') return formatValue(info.value);
  return '';
}

interface GenData extends Record<string, unknown> {
  def: NodeType;
  node: GraphNode;
  info?: NodeInfo[string];
  /** Input keys with a wire. */
  wired: ReadonlySet<string>;
  /** Output keys with a wire. */
  feeding: ReadonlySet<string>;
  /** Inputs set by a layer slider, with the value it has at the playhead. */
  exposed: ReadonlyMap<string, unknown>;
  /** The node's thumbnail, when its preview is on and one has arrived. */
  preview?: ImageBitmap;
  /** This Viewer is what the canvas shows. */
  viewing: boolean;
}

/** A thumbnail drawn into a canvas the size of the node's preview strip. */
function Thumbnail({ bitmap }: { bitmap: ImageBitmap | undefined }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    if (bitmap) ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  }, [bitmap]);
  return <canvas ref={ref} className="node__preview" width={368} height={144} aria-hidden />;
}
type GenNode = GraphNodeView<GenData, 'gen'>;

const GenNodeView = memo(function GenNodeView({ data, selected }: GraphNodeProps<GenNode>) {
  const { def, node, info, wired, feeding, exposed, preview, viewing } = data;
  const error = info?.error;
  const status = viewing ? 'On canvas' : node.bypass ? 'Bypassed' : statusText(def, info);
  return (
    <div className="node" aria-selected={selected} data-state={error ? 'error' : node.bypass ? 'bypassed' : undefined} title={error ?? (node.bypass ? `${def.label} is bypassed: its input passes straight through.` : def.help)}>
      <div className="node__header">
        <Icon name={error || isUnknown(def) ? 'alert' : (CATEGORY_ICON[def.category] ?? 'graph')} size="sm" />
        <span className="truncate">{def.label}</span>
        {status && <span className="status node__count">{status}</span>}
      </div>
      {node.preview && <Thumbnail bitmap={preview} />}
      <div className="node__ports">
        {def.outputs.map(o => (
          <div key={o.key} className="port" data-dir="out" data-type={PORT_SHAPE[o.type]} data-connected={feeding.has(o.key) || undefined}>
            {labelFromKey(o.key)}
            <GraphPort dir="out" id={o.key} />
          </div>
        ))}
        {def.inputs.map(i => {
          const isWired = wired.has(i.key);
          const own = node.values[i.key];
          const fromLayer = !isWired && exposed.has(i.key);
          const shown = isWired ? null : i.type === 'shapes' || i.type === 'points' ? null : fromLayer ? (exposed.get(i.key) ?? own ?? i.value) : (own ?? i.value);
          return (
            <div
              key={i.key}
              className="port"
              data-dir="in"
              data-type={PORT_SHAPE[i.type]}
              data-connected={isWired || undefined}
              data-fixed={WIRED.has(i.type) ? undefined : true}
              data-exposed={fromLayer || undefined}
              title={fromLayer ? `${inputLabel(i)} is set by a layer slider` : undefined}
            >
              {WIRED.has(i.type) && <GraphPort dir="in" id={i.key} />}
              <span className="truncate">{inputLabel(i)}</span>
              {fromLayer && (
                <span className="port__exposed">
                  <Icon name="sliders" size="sm" />
                </span>
              )}
              {shown !== null && <span className="port__value truncate">{i.type === 'color' ? String(shown).toUpperCase() : formatValue(shown)}</span>}
            </div>
          );
        })}
      </div>
      {error && <p className="node__error">{error}</p>}
    </div>
  );
});

interface FrameData extends Record<string, unknown> {
  label: string;
  count: number;
}
type FrameNode = GraphNodeView<FrameData, 'frame'>;
type FlowNode = GenNode | FrameNode;

/** A group's frame: drawn behind its nodes; drag its header or body to move them all. */
const FrameView = memo(function FrameView({ data, selected }: GraphNodeProps<FrameNode>) {
  return (
    <div className="node-frame" aria-selected={selected}>
      <div className="node-frame__header">
        <Icon name="group" size="sm" />
        <span className="truncate">{data.label}</span>
        <span className="status">{data.count === 1 ? '1 node' : `${data.count.toLocaleString('en-US')} nodes`}</span>
      </div>
    </div>
  );
});

const NODE_TYPES = { gen: GenNodeView, frame: FrameView };

/** A node with a flag on or off; off removes the key, so saved graphs stay small. */
export function setFlag(n: GraphNode, flag: 'bypass' | 'preview', on: boolean): GraphNode {
  if (on) return { ...n, [flag]: true };
  const { [flag]: _, ...rest } = n;
  return rest;
}

/** A node's size before xyflow has measured it. */
const NODE_W = 184;
const estimateHeight = (type: string) => 28 + 22 * ((NODES.BY_TYPE.get(type)?.inputs.length ?? 0) + (NODES.BY_TYPE.get(type)?.outputs.length ?? 0)) + 8;
/** A frame's padding around its nodes, and the height of its name bar. */
const FRAME_PAD = 16, FRAME_HEAD = 28;

type Measured = ReadonlyMap<string, { width?: number; height?: number } | undefined>;

/** A group's box around its nodes, placed by `at` (their positions mid-drag, or as saved). */
function frameBox(graph: GraphDef, measured: Measured, groupId: string, at: (n: GraphNode) => { x: number; y: number }) {
  const members = membersOf(graph, groupId);
  if (!members.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of members) {
    const p = at(n), m = measured.get(n.id);
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x + (m?.width ?? NODE_W));
    y1 = Math.max(y1, p.y + (m?.height ?? estimateHeight(n.type)));
  }
  return { x: x0 - FRAME_PAD, y: y0 - FRAME_PAD - FRAME_HEAD, width: x1 - x0 + FRAME_PAD * 2, height: y1 - y0 + FRAME_PAD * 2 + FRAME_HEAD, count: members.length };
}

export interface NodeLive {
  changed: ReadonlySet<string>;
  viewing: string | null;
  previews: ReadonlyMap<string, ImageBitmap>;
}

export interface NodeEditorProps {
  /** Tabs or a title for the panel header. */
  heading: ReactNode;
  /** The node layer being edited; null when the selected layer is not one. */
  layerId: string | null;
  graph: GraphDef;
  info: NodeInfo | undefined;
  /** The layer's parameter values at the playhead: what exposed inputs are set to. */
  layerValues?: Record<string, unknown>;
  /** What the running layer reports: nodes that just changed, the Viewer on the canvas, thumbnails. */
  live?: NodeLive;
  locked: boolean;
  selectedNode: string | null;
  onSelectNode: (id: string | null) => void;
  /** A new graph; `merge` names a continuous gesture so it is one undo step. */
  onGraph: (graph: GraphDef, merge?: string) => void;
  /** Turns the selected layer into... nothing: offers to add a node layer instead. */
  onAddNodeLayer: () => void;
}

export function NodeEditor(props: NodeEditorProps) {
  const { heading, layerId } = props;
  const [adding, setAdding] = useState(false);
  return (
    <Panel label="Nodes">
      <PanelHeader>
        {heading}
        {layerId && (
          <PanelActions>
            <Button size="sm" variant="ghost" icon="plus" disabled={props.locked} onClick={() => setAdding(true)}>
              Add node
            </Button>
          </PanelActions>
        )}
      </PanelHeader>
      {layerId ? (
        <GraphProvider key={layerId}>
          <Flow {...props} adding={adding} setAdding={setAdding} />
        </GraphProvider>
      ) : (
        <EmptyState title="This layer is code" action={<Button onClick={props.onAddNodeLayer}>Add node layer</Button>}>
          Node graphs live in node layers. Add one to build a drawing from connected nodes.
        </EmptyState>
      )}
    </Panel>
  );
}

function Flow({ graph, info, live, layerValues, locked, onSelectNode, onGraph, adding, setAdding }: NodeEditorProps & { adding: boolean; setAdding: (v: boolean) => void }) {
  const flow = useGraphView<FlowNode, GraphWire>();
  const wrap = useRef<HTMLDivElement>(null);

  // The document holds the graph. xyflow's own view state (measured sizes, positions mid-drag,
  // selection) lives here, and the nodes and wires it draws are derived from both on every render.
  const [view, setView] = useState<{ measured: Map<string, FlowNode['measured']>; dragging: Map<string, { x: number; y: number }>; nodes: ReadonlySet<string>; wires: ReadonlySet<string> }>(() => ({
    measured: new Map(),
    dragging: new Map(),
    nodes: new Set(),
    wires: new Set(),
  }));
  const wiredBy = useMemo(() => {
    const wired = new Map<string, Set<string>>(), feeding = new Map<string, Set<string>>();
    for (const e of graph.edges) {
      if (!wired.has(e.to)) wired.set(e.to, new Set());
      wired.get(e.to)!.add(e.toPort);
      if (!feeding.has(e.from)) feeding.set(e.from, new Set());
      feeding.get(e.from)!.add(e.fromPort);
    }
    return { wired, feeding };
  }, [graph.edges]);

  const previews = live?.previews, viewing = live?.viewing ?? null, lit = live?.changed;
  const exposedBy = useMemo(() => {
    const by = new Map<string, Map<string, unknown>>();
    for (const x of graph.exposed ?? []) {
      if (!by.has(x.node)) by.set(x.node, new Map());
      by.get(x.node)!.set(x.input, layerValues?.[x.key]);
    }
    return by;
  }, [graph.exposed, layerValues]);

  const nodes = useMemo<FlowNode[]>(() => {
    const none: ReadonlySet<string> = new Set();
    const noExposed: ReadonlyMap<string, unknown> = new Map();
    const own = (n: GraphNode) => view.dragging.get(n.id) ?? { x: n.x, y: n.y };
    // A frame being dragged carries its nodes: each moves by the frame's offset from where it was.
    const offsets = new Map<string, { x: number; y: number }>();
    const frames: FrameNode[] = graph.nodes.filter(isGroup).flatMap(g => {
      const box = frameBox(graph, view.measured, g.id, own);
      if (!box) return [];
      const moving = view.dragging.get(g.id);
      if (moving) offsets.set(g.id, { x: moving.x - box.x, y: moving.y - box.y });
      return [
        {
          id: g.id,
          type: 'frame' as const,
          position: moving ?? { x: box.x, y: box.y },
          width: box.width,
          height: box.height,
          zIndex: -1,
          measured: view.measured.get(g.id),
          data: { label: g.label?.trim() || 'Group', count: box.count },
          selected: view.nodes.has(g.id),
          dragging: !!moving,
          draggable: !locked,
          deletable: !locked,
        },
      ];
    });
    const gens: GenNode[] = graph.nodes.flatMap(n => {
      if (isGroup(n)) return [];
      const def = defOf(n, graph);
      const moving = view.dragging.get(n.id);
      const carried = !moving && n.group ? offsets.get(n.group) : undefined;
      return [
        {
          id: n.id,
          type: 'gen' as const,
          position: moving ?? (carried ? { x: n.x + carried.x, y: n.y + carried.y } : { x: n.x, y: n.y }),
          data: { def, node: n, info: info?.[n.id], wired: wiredBy.wired.get(n.id) ?? none, feeding: wiredBy.feeding.get(n.id) ?? none, exposed: exposedBy.get(n.id) ?? noExposed, preview: n.preview ? previews?.get(n.id) : undefined, viewing: viewing === n.id },
          selected: view.nodes.has(n.id),
          measured: view.measured.get(n.id),
          dragging: !!moving,
          draggable: !locked,
          deletable: !locked,
        },
      ];
    });
    return [...frames, ...gens];
  }, [graph, info, previews, viewing, wiredBy, exposedBy, view, locked]);

  const edges = useMemo<GraphWire[]>(
    // A wire lights up while the data along it is changing (DESIGN.md §6.24).
    () => graph.edges.map(e => ({ id: e.id, source: e.from, sourceHandle: e.fromPort, target: e.to, targetHandle: e.toPort, selected: view.wires.has(e.id), deletable: !locked, className: lit?.has(e.from) ? 'is-active' : undefined })),
    [graph.edges, view.wires, locked, lit],
  );

  const select = (ids: ReadonlySet<string>) => {
    const same = ids.size === view.nodes.size && [...ids].every(id => view.nodes.has(id));
    if (!same) onSelectNode(ids.size === 1 ? [...ids][0]! : null);
  };

  const onNodesChange = (changes: GraphNodeChanges<FlowNode>) => {
    const next = changes.applyTo(nodes);
    const selected = new Set(next.filter(n => n.selected).map(n => n.id));
    setView(v => ({
      ...v,
      measured: new Map(next.map(n => [n.id, n.measured])),
      dragging: new Map(next.filter(n => n.dragging).map(n => [n.id, n.position])),
      nodes: selected,
    }));
    select(selected);
  };
  const onEdgesChange = (changes: GraphWireChanges<GraphWire>) => {
    const next = changes.applyTo(edges);
    setView(v => ({ ...v, wires: new Set(next.filter(e => e.selected).map(e => e.id)) }));
  };

  /** Puts the selected nodes in a new group and selects its frame. */
  const groupSelected = () => {
    const ids = graph.nodes.filter(n => view.nodes.has(n.id) && !isGroup(n)).map(n => n.id);
    if (locked || !ids.length) return;
    const { graph: g, id } = groupNodes(graph, ids);
    onGraph(g);
    setView(v => ({ ...v, nodes: new Set([id]), wires: new Set() }));
    onSelectNode(id);
  };
  const ungroupSelected = () => {
    const frames = graph.nodes.filter(n => view.nodes.has(n.id) && isGroup(n));
    if (locked || !frames.length) return;
    onGraph(frames.reduce((g, f) => ungroup(g, f.id), graph));
  };
  const canGroup = !locked && graph.nodes.some(n => view.nodes.has(n.id) && !isGroup(n));

  /** Flips a flag (bypass, preview) on the selected nodes: on for all unless all have it. */
  const toggleSelected = (flag: 'bypass' | 'preview') => {
    const picked = graph.nodes.filter(n => view.nodes.has(n.id) && !isGroup(n) && (flag === 'preview' || NODES.BY_TYPE.get(n.type)?.outputs.length));
    if (locked || !picked.length) return;
    const on = !picked.every(n => n[flag]);
    const ids = new Set(picked.map(n => n.id));
    onGraph({ ...graph, nodes: graph.nodes.map(n => (ids.has(n.id) ? setFlag(n, flag, on) : n)) });
  };

  const portType = (nodeId: string, port: string | null | undefined, dir: 'in' | 'out'): PortType | undefined => {
    const n = graph.nodes.find(x => x.id === nodeId);
    const def = n && NODES.BY_TYPE.get(n.type); // never an unknown node: its ports take no new wires
    return (dir === 'in' ? def?.inputs : def?.outputs)?.find(p => p.key === port)?.type;
  };

  const isValidConnection = (c: GraphConnection | GraphWire) => {
    if (locked || !c.source || !c.target || c.source === c.target) return false;
    const from = portType(c.source, c.sourceHandle, 'out'), to = portType(c.target, c.targetHandle, 'in');
    if (!from || !to || !NODES.fits(from, to)) return false;
    return !NODES.wouldCycle(graph, c.source, c.target);
  };

  const onConnect = (c: GraphConnection) => {
    if (!isValidConnection(c) || !c.sourceHandle || !c.targetHandle) return;
    const g = graph;
    // An input takes one wire: a new one replaces the old.
    const kept = g.edges.filter(e => !(e.to === c.target && e.toPort === c.targetHandle));
    onGraph({ ...g, edges: [...kept, { id: newEdgeId(), from: c.source, fromPort: c.sourceHandle, to: c.target, toPort: c.targetHandle }] });
  };

  const onDelete: GraphOnDelete<FlowNode, GraphWire> = ({ nodes: gone, edges: cut }) => {
    // Deleting a frame ungroups: its nodes stay. Deleting every node of a group drops its frame.
    const frames = new Set(gone.filter(n => n.type === 'frame').map(n => n.id));
    const ids = new Set(gone.filter(n => n.type !== 'frame').map(n => n.id)), wires = new Set(cut.map(e => e.id));
    if (!ids.size && !wires.size && !frames.size) return;
    let g: GraphDef = { ...graph, nodes: graph.nodes.filter(n => !ids.has(n.id)), edges: graph.edges.filter(e => !wires.has(e.id) && !ids.has(e.from) && !ids.has(e.to)) };
    for (const f of frames) g = ungroup(g, f);
    onGraph(tidyGroups(g));
    setView(v => ({ ...v, nodes: new Set([...v.nodes].filter(id => !ids.has(id) && !frames.has(id))) }));
  };

  const onNodeDragStop = (_: unknown, __: FlowNode, moved: FlowNode[]) => {
    const g = graph;
    const at = new Map(moved.filter(n => n.type === 'gen').map(n => [n.id, n.position]));
    // A moved frame carries the nodes that were not moved themselves.
    for (const f of moved) {
      if (f.type !== 'frame') continue;
      const box = frameBox(g, view.measured, f.id, n => ({ x: n.x, y: n.y }));
      if (!box) continue;
      const dx = f.position.x - box.x, dy = f.position.y - box.y;
      for (const n of membersOf(g, f.id)) if (!at.has(n.id)) at.set(n.id, { x: n.x + dx, y: n.y + dy });
    }
    const changed = g.nodes.some(n => at.has(n.id) && (Math.round(at.get(n.id)!.x) !== n.x || Math.round(at.get(n.id)!.y) !== n.y));
    if (!changed) return;
    onGraph({ ...g, nodes: g.nodes.map(n => (at.has(n.id) ? { ...n, x: Math.round(at.get(n.id)!.x), y: Math.round(at.get(n.id)!.y) } : n)) });
  };

  const addNode = (type: string) => {
    const g = graph;
    const box = wrap.current?.getBoundingClientRect();
    const centre = box ? flow.screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 }) : { x: 0, y: 0 };
    // Place it at the centre of the view, or the nearest free spot beside it, never on another node.
    const GAP = 24;
    const height = estimateHeight;
    const boxes = g.nodes.filter(n => !isGroup(n)).map(n => {
      const m = view.measured.get(n.id);
      return { x: n.x, y: n.y, w: m?.width ?? NODE_W, h: m?.height ?? height(n.type) };
    });
    const h = height(type);
    const free = (x: number, y: number) => boxes.every(b => x + NODE_W + GAP <= b.x || b.x + b.w + GAP <= x || y + h + GAP <= b.y || b.y + b.h + GAP <= y);
    let x = centre.x - NODE_W / 2, y = centre.y - h / 2;
    search: for (let ring = 1; !free(x, y) && ring < 40; ring++) {
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        const nx = centre.x - NODE_W / 2 + dx * ring * (NODE_W + GAP) * 0.5, ny = centre.y - h / 2 + dy * ring * 60;
        if (free(nx, ny)) {
          x = nx;
          y = ny;
          break search;
        }
      }
    }
    const node = makeNode(g, type, x, y);
    onGraph({ ...g, nodes: [...g.nodes, node] });
    // A spot outside the view: bring it into view at the same zoom.
    if (box) {
      const tl = flow.screenToFlowPosition({ x: box.left, y: box.top }), br = flow.screenToFlowPosition({ x: box.right, y: box.bottom });
      if (x < tl.x || y < tl.y || x + NODE_W > br.x || y + h > br.y) void flow.setCenter(x + NODE_W / 2, y + h / 2, { zoom: flow.getZoom(), duration: 0 });
    }
    setView(v => ({ ...v, nodes: new Set([node.id]), wires: new Set() }));
    onSelectNode(node.id);
  };

  return (
    <div
      ref={wrap}
      className="graph flex-1"
      onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
          e.preventDefault();
          if (e.shiftKey) ungroupSelected();
          else groupSelected();
          return;
        }
        // B bypasses, P previews: plain keys, only on the canvas (never while typing in a field).
        const typing = (e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]');
        if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key.toLowerCase() === 'b') toggleSelected('bypass');
        else if (e.key.toLowerCase() === 'p') toggleSelected('preview');
      }}
    >
      {graph.nodes.length === 0 && (
        <div className="graph__empty">
          <EmptyState title="No nodes yet" action={<Button icon="plus" disabled={locked} onClick={() => setAdding(true)}>Add node</Button>}>
            Start with a shape, then connect it to an Output node to draw it.
          </EmptyState>
        </div>
      )}
      <GraphCanvas<FlowNode, GraphWire>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onDelete={onDelete}
        onNodeDragStop={onNodeDragStop}
        nodesConnectable={!locked}
        // A selected frame stays behind its nodes.
        elevateNodesOnSelect={false}
        onDoubleClick={e => {
          // On empty canvas only: a double-click on a node is for the node.
          if (!locked && (e.target as HTMLElement).classList.contains('react-flow__pane')) setAdding(true);
        }}
        fitView
      />
      {viewing && (
        <p className="graph__notice" role="status">
          <Icon name="eye" size="sm" />
          <span>The canvas shows the Viewer, not the Output. Turn the Viewer off before exporting.</span>
        </p>
      )}
      <div className="graph__tools">
        <IconButton size="sm" variant="ghost" icon="group" label="Group selected nodes (Ctrl+G)" disabled={!canGroup} onClick={groupSelected} />
        <IconButton size="sm" variant="ghost" icon="frame" label="Fit all nodes" onClick={() => void flow.fitView({ padding: '32px', maxZoom: 1, duration: 0 })} />
      </div>
      <NodePalette open={adding} onClose={() => setAdding(false)} onPick={type => { setAdding(false); addNode(type); }} />
    </div>
  );
}

const CATEGORIES = [...new Set(NODES.TYPES.map(t => t.category))];

/** Search every node type by name, category or description; Enter adds the highlighted one. */
export function NodePalette({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (type: string) => void }) {
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const matches = NODES.TYPES.filter(t => !q || `${t.label} ${t.category} ${t.help}`.toLowerCase().includes(q));
  const current = matches.find(t => t.type === choice) ?? matches[0];
  const close = () => {
    setQuery('');
    setChoice(null);
    onClose();
  };
  const pick = (type: string) => {
    setQuery('');
    setChoice(null);
    onPick(type);
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title="Add node"
      size="md"
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" icon="plus" disabled={!current} onClick={() => current && pick(current.type)}>
            {current ? `Add ${current.label}` : 'Add node'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <TextField
          label="Search nodes"
          hideLabel
          placeholder="Search nodes"
          autoFocus
          value={query}
          onChange={setQuery}
          onKeyDown={e => {
            if (e.key === 'Enter' && current) {
              e.preventDefault();
              pick(current.type);
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const i = matches.indexOf(current!);
              const next = matches[Math.max(0, Math.min(matches.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
              if (next) setChoice(next.type);
            }
          }}
        />
        <div className="border border-line-subtle">
          {matches.length === 0 ? (
            <p className="p-4 text-caption text-fg-tertiary">No node matches “{query.trim()}”. Try a shorter word, such as circle or repeat.</p>
          ) : (
            <List label="Node types" scroll>
              {CATEGORIES.map(cat => {
                const items = matches.filter(t => t.category === cat);
                if (!items.length) return null;
                return (
                  <ListGroup key={cat} label={cat}>
                    {items.map(t => (
                      <ListRow
                        key={t.type}
                        selected={t === current}
                        icon={CATEGORY_ICON[t.category] ?? 'graph'}
                        title={t.help}
                        name={t.label}
                        meta={t.libraries?.length ? t.libraries.join(' · ') : undefined}
                        onClick={() => setChoice(t.type)}
                        onDoubleClick={() => pick(t.type)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            pick(t.type);
                          }
                        }}
                      />
                    ))}
                  </ListGroup>
                );
              })}
            </List>
          )}
        </div>
        <p className="text-caption text-fg-tertiary" aria-live="polite">
          {current?.help ?? ''}
        </p>
      </div>
    </Dialog>
  );
}

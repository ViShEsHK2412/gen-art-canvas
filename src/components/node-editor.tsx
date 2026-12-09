import { useMemo, useRef, useState, memo, type ReactNode } from 'react';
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
import { defOf, isUnknown, makeNode, newEdgeId, NODES } from '@/nodes/node-layer';
import type { GraphDef, GraphNode, InputDef, NodeInfo, NodeType, PortType } from '@/nodes/nodes';

/** Icons by node category. */
export const CATEGORY_ICON: Record<string, IconName> = {
  Shapes: 'shape',
  Points: 'pen',
  Generate: 'sketch',
  Modify: 'direct',
  Repeat: 'group',
  Combine: 'layers',
  Values: 'sliders',
  Output: 'export',
};

/** Port types that take wires: the rest (select, colour, text, switch) are set in the inspector. */
const WIRED: ReadonlySet<PortType> = new Set(['shapes', 'points', 'number']);
/** The design system's port shapes (DESIGN.md §6.24): diamond for geometry, triangle for fields, square for values. */
const PORT_SHAPE: Partial<Record<PortType, string>> = { shapes: 'geometry', points: 'field', number: 'value' };

export const inputLabel = (i: InputDef) => i.label ?? labelFromKey(i.key);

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
}
type GenNode = GraphNodeView<GenData, 'gen'>;

const GenNodeView = memo(function GenNodeView({ data, selected }: GraphNodeProps<GenNode>) {
  const { def, node, info, wired, feeding } = data;
  const error = info?.error;
  const status = statusText(def, info);
  return (
    <div className="node" aria-selected={selected} data-state={error ? 'error' : undefined} title={error ?? def.help}>
      <div className="node__header">
        <Icon name={error || isUnknown(def) ? 'alert' : (CATEGORY_ICON[def.category] ?? 'graph')} size="sm" />
        <span className="truncate">{def.label}</span>
        {status && <span className="status node__count">{status}</span>}
      </div>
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
          const shown = isWired ? null : i.type === 'shapes' || i.type === 'points' ? null : (own ?? i.value);
          return (
            <div key={i.key} className="port" data-dir="in" data-type={PORT_SHAPE[i.type]} data-connected={isWired || undefined} data-fixed={WIRED.has(i.type) ? undefined : true}>
              {WIRED.has(i.type) && <GraphPort dir="in" id={i.key} />}
              <span className="truncate">{inputLabel(i)}</span>
              {shown !== null && <span className="port__value truncate">{i.type === 'color' ? String(shown).toUpperCase() : formatValue(shown)}</span>}
            </div>
          );
        })}
      </div>
      {error && <p className="node__error">{error}</p>}
    </div>
  );
});

const NODE_TYPES = { gen: GenNodeView };

export interface NodeEditorProps {
  /** Tabs or a title for the panel header. */
  heading: ReactNode;
  /** The node layer being edited; null when the selected layer is not one. */
  layerId: string | null;
  graph: GraphDef;
  info: NodeInfo | undefined;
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

function Flow({ graph, info, locked, onSelectNode, onGraph, adding, setAdding }: NodeEditorProps & { adding: boolean; setAdding: (v: boolean) => void }) {
  const flow = useGraphView<GenNode, GraphWire>();
  const wrap = useRef<HTMLDivElement>(null);

  // The document holds the graph. xyflow's own view state (measured sizes, positions mid-drag,
  // selection) lives here, and the nodes and wires it draws are derived from both on every render.
  const [view, setView] = useState<{ measured: Map<string, GenNode['measured']>; dragging: Map<string, { x: number; y: number }>; nodes: ReadonlySet<string>; wires: ReadonlySet<string> }>(() => ({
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

  const nodes = useMemo<GenNode[]>(() => {
    const none: ReadonlySet<string> = new Set();
    return graph.nodes.flatMap(n => {
      const def = defOf(n, graph);
      const moving = view.dragging.get(n.id);
      return [
        {
          id: n.id,
          type: 'gen' as const,
          position: moving ?? { x: n.x, y: n.y },
          data: { def, node: n, info: info?.[n.id], wired: wiredBy.wired.get(n.id) ?? none, feeding: wiredBy.feeding.get(n.id) ?? none },
          selected: view.nodes.has(n.id),
          measured: view.measured.get(n.id),
          dragging: !!moving,
          draggable: !locked,
          deletable: !locked,
        },
      ];
    });
  }, [graph, info, wiredBy, view, locked]);

  const edges = useMemo<GraphWire[]>(
    () => graph.edges.map(e => ({ id: e.id, source: e.from, sourceHandle: e.fromPort, target: e.to, targetHandle: e.toPort, selected: view.wires.has(e.id), deletable: !locked })),
    [graph.edges, view.wires, locked],
  );

  const onNodesChange = (changes: GraphNodeChanges<GenNode>) => {
    const next = changes.applyTo(nodes);
    const selected = new Set(next.filter(n => n.selected).map(n => n.id));
    setView(v => ({
      ...v,
      measured: new Map(next.map(n => [n.id, n.measured])),
      dragging: new Map(next.filter(n => n.dragging).map(n => [n.id, n.position])),
      nodes: selected,
    }));
    const sameSelection = selected.size === view.nodes.size && [...selected].every(id => view.nodes.has(id));
    if (!sameSelection) onSelectNode(selected.size === 1 ? [...selected][0]! : null);
  };
  const onEdgesChange = (changes: GraphWireChanges<GraphWire>) => {
    const next = changes.applyTo(edges);
    setView(v => ({ ...v, wires: new Set(next.filter(e => e.selected).map(e => e.id)) }));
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

  const onDelete: GraphOnDelete<GenNode, GraphWire> = ({ nodes: gone, edges: cut }) => {
    const g = graph;
    const ids = new Set(gone.map(n => n.id)), wires = new Set(cut.map(e => e.id));
    if (!ids.size && !wires.size) return;
    onGraph({ nodes: g.nodes.filter(n => !ids.has(n.id)), edges: g.edges.filter(e => !wires.has(e.id) && !ids.has(e.from) && !ids.has(e.to)) });
    setView(v => ({ ...v, nodes: new Set([...v.nodes].filter(id => !ids.has(id))) }));
  };

  const onNodeDragStop = (_: unknown, __: GenNode, moved: GenNode[]) => {
    const g = graph;
    const at = new Map(moved.map(n => [n.id, n.position]));
    const changed = g.nodes.some(n => at.has(n.id) && (Math.round(at.get(n.id)!.x) !== n.x || Math.round(at.get(n.id)!.y) !== n.y));
    if (!changed) return;
    onGraph({ ...g, nodes: g.nodes.map(n => (at.has(n.id) ? { ...n, x: Math.round(at.get(n.id)!.x), y: Math.round(at.get(n.id)!.y) } : n)) });
  };

  const addNode = (type: string) => {
    const g = graph;
    const box = wrap.current?.getBoundingClientRect();
    const centre = box ? flow.screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 }) : { x: 0, y: 0 };
    // Place it at the centre of the view, or the nearest free spot beside it, never on another node.
    const NODE_W = 184, GAP = 24;
    const height = (type: string) => 28 + 22 * ((NODES.BY_TYPE.get(type)?.inputs.length ?? 0) + (NODES.BY_TYPE.get(type)?.outputs.length ?? 0)) + 8;
    const boxes = g.nodes.map(n => {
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
    <div ref={wrap} className="graph flex-1">
      {graph.nodes.length === 0 && (
        <div className="graph__empty">
          <EmptyState title="No nodes yet" action={<Button icon="plus" disabled={locked} onClick={() => setAdding(true)}>Add node</Button>}>
            Start with a shape, then connect it to an Output node to draw it.
          </EmptyState>
        </div>
      )}
      <GraphCanvas<GenNode, GraphWire>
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
        onDoubleClick={e => {
          // On empty canvas only: a double-click on a node is for the node.
          if (!locked && (e.target as HTMLElement).classList.contains('react-flow__pane')) setAdding(true);
        }}
        fitView
      />
      <div className="graph__tools">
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

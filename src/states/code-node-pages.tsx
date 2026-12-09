// State-machine + break-ui workbench for chunk A: a Code node in the Code tab, its inspector section,
// and the console under the code, each in every state, under demo and worst-case data.
import { useMemo, useState } from 'react';
import { Tabs } from '@/design-system/components/tabs';
import { ConsoleLog, type ConsoleLine } from '@/components/console-log';
import { NodeCodePanel } from '@/components/node-code-panel';
import { NodeProperties } from '@/components/node-properties';
import { forkNode, makeNode, NODES, STARTER_GRAPH } from '@/nodes/node-layer';
import type { GraphDef, NodeInfo } from '@/nodes/nodes';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

const heading = <Tabs label="Bottom panel" items={[{ value: 'code', label: 'Code' }, { value: 'timeline', label: 'Timeline' }, { value: 'nodes', label: 'Nodes' }]} value="code" onChange={() => {}} />;

const LONG_NAME = 'Scatter the outlines along the flow field, then thin out the ones that overlap the title';

/** The starter graph with its shape node replaced by a Code node (new, from the palette) or a fork. */
function withCode(kind: 'starter' | 'fork', label?: string): GraphDef {
  if (kind === 'fork') return forkNode(STARTER_GRAPH, 'shape');
  const code = { ...makeNode(STARTER_GRAPH, 'code', 0, 0), id: 'code', label };
  return { nodes: [...STARTER_GRAPH.nodes.filter(n => n.id !== 'shape'), code], edges: STARTER_GRAPH.edges.map(e => (e.from === 'shape' ? { ...e, from: 'code' } : e)) };
}

function lines(data: DataSet): ConsoleLine[] {
  if (data === 'demo') {
    return [
      { level: 'log', text: 'made 12 shapes', source: 'Scatter', frame: 0 },
      { level: 'log', text: '{"x":540,"y":540}', frame: 0 },
      { level: 'warn', text: 'radius is 0: nothing to draw', source: 'Scatter', frame: 12 },
      { level: 'error', text: 'TypeError: Cannot read properties of undefined (reading "path")', frame: 30 },
    ];
  }
  const long = `points: ${JSON.stringify(Array.from({ length: 60 }, (_, i) => [i * 17.25, i * 3.5]))}`.slice(0, 500) + '…';
  return [
    { level: 'log', text: 'a'.repeat(500) + '…', source: LONG_NAME, frame: 999999 },
    { level: 'warn', text: long, frame: 1 },
    { level: 'log', text: 'こんにちは 世界 · مرحبا بالعالم · 🎨🌀✨ emoji and scripts', source: '形', frame: 2 },
    { level: 'error', text: '', frame: 3 },
    ...Array.from({ length: 296 }, (_, i) => ({ level: (i % 17 === 0 ? 'error' : i % 7 === 0 ? 'warn' : 'log') as ConsoleLine['level'], text: `spam ${i}`, source: 'Code', frame: 4 + i })),
  ];
}

function CodeNodeBench({ initial, select, info, locked = false, log }: { initial: GraphDef; select: string; info?: NodeInfo; locked?: boolean; log?: ConsoleLine[] }) {
  const [graph, setGraph] = useState(initial);
  const [shown, setShown] = useState(log ?? []);
  const node = graph.nodes.find(n => n.id === select)!;
  const live = useMemo(() => info ?? NODES.runner().run(graph, { t: 2, frame: 120, width: 1080, height: 1080 }).info, [graph, info]);
  return (
    <div className="grid min-h-0 grid-cols-[1fr_280px]">
      <NodeCodePanel heading={heading} layerId="layer-1" graph={graph} node={node} info={live} locked={locked} onGraph={setGraph} console={<ConsoleLog lines={shown} dropped={log && log.length > 100 ? 1_234_567 : 0} onClear={() => setShown([])} />} />
      <div className="overflow-auto border-l border-line-subtle">
        <NodeProperties graph={graph} nodeId={select} info={live} locked={locked} onGraph={setGraph} onEditCode={() => {}} />
      </div>
    </div>
  );
}

function states(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const fresh = withCode('starter', worst ? LONG_NAME : undefined);
  const failing: GraphDef = { ...fresh, nodes: fresh.nodes.map(n => (n.id === 'code' ? { ...n, code: `${n.code}\n// ...` } : n)) };
  const failInfo: NodeInfo = { code: { error: worst ? `Line 14: ${'shapes.map is not a function because the input was a number, not shapes; '.repeat(4)}` : 'Line 14: shapes.map is not a function' } };
  return [
    { id: 'starter', label: 'New Code node (starter code)', group: 'Code node', render: () => <CodeNodeBench initial={fresh} select="code" /> },
    { id: 'fork', label: 'Forked from a built-in', group: 'Code node', render: () => <CodeNodeBench initial={withCode('fork')} select="shape" /> },
    { id: 'failed', label: 'Code node failed at run time', group: 'Code node', render: () => <CodeNodeBench initial={failing} select="code" info={failInfo} /> },
    { id: 'locked', label: 'Locked layer', group: 'Code node', render: () => <CodeNodeBench initial={fresh} select="code" locked /> },
    { id: 'console', label: worst ? 'Console: 300 lines, long, scripts, flood' : 'Console with logs, warnings, errors', group: 'Console', render: () => <CodeNodeBench initial={fresh} select="code" log={lines(data)} /> },
  ];
}

export const NodeCodePage = () => <WorkbenchPage states={states} widths={[1280, 1024, 720]} height={560} />;

import { useState, type ReactNode } from 'react';
import { Button } from '@/design-system/components/button';
import { CodeEditor } from '@/design-system/components/code-editor';
import { Kbd, Message } from '@/design-system/components/feedback';
import { Panel, PanelActions, PanelHeader } from '@/design-system/components/panel';
import { codeNodeCompletions } from '@/lib/completions';
import type { CodeProblem } from '@/lib/params';
import { runCodeNode } from '@/nodes/node-layer';
import type { GraphDef, GraphNode, NodeInfo } from '@/nodes/nodes';

export interface NodeCodePanelProps {
  heading: ReactNode;
  layerId: string;
  graph: GraphDef;
  node: GraphNode;
  info: NodeInfo | undefined;
  locked: boolean;
  onGraph: (graph: GraphDef, merge?: string) => void;
  console?: ReactNode;
}

/** Edits not yet run, and the last problem, per Code node; kept while you look at other nodes. */
const drafts = new Map<string, string>();
const problems = new Map<string, CodeProblem>();

/**
 * The selected Code node's code, in the Code tab. Like a layer's code, edits are a draft until Run
 * (Ctrl+Enter); a draft with a problem never runs, and the node keeps running its last good code.
 */
export function NodeCodePanel({ heading, layerId, graph, node, info, locked, onGraph, console: log }: NodeCodePanelProps) {
  const key = `${layerId}:${node.id}`;
  const code = node.code ?? '';
  const [, rerender] = useState(0);
  const draft = drafts.get(key) ?? code;
  const problem = problems.get(key) ?? null;
  const edited = draft !== code;
  const name = node.label?.trim() || 'Code';
  // A runtime error names its line: "Line 12: shapes is not iterable".
  const failed = info?.[node.id]?.error;
  const runtimeLine = !edited && failed ? Number(/^Line (\d+):/.exec(failed)?.[1]) || null : null;

  const setDraft = (v: string) => {
    if (v === code) drafts.delete(key);
    else drafts.set(key, v);
    rerender(n => n + 1);
  };
  const run = () => {
    if (locked) return;
    const r = runCodeNode(graph, node.id, draft);
    if ('problem' in r) problems.set(key, r.problem);
    else {
      problems.delete(key);
      drafts.delete(key);
      onGraph(r.graph);
    }
    rerender(n => n + 1);
  };
  const revert = () => {
    drafts.delete(key);
    problems.delete(key);
    rerender(n => n + 1);
  };

  return (
    <Panel label={`Code for the node ${name}`}>
      <PanelHeader>
        {heading}
        <span className="min-w-16 truncate text-caption text-fg-tertiary" title={`Code node ${name}`}>
          Node: {name}
        </span>
        {locked && <span className="shrink-0 text-caption text-fg-secondary">Locked</span>}
        <PanelActions>
          {edited && !locked && (
            <>
              <span className="hidden self-center text-caption whitespace-nowrap text-fg-secondary @2xl:inline">Edited, not running</span>
              <Button variant="ghost" size="sm" onClick={revert}>
                Revert
              </Button>
            </>
          )}
          <Button variant={edited ? 'primary' : 'secondary'} size="sm" icon="play" disabled={locked} onClick={run} aria-label={edited ? 'Run edited code' : 'Run'}>
            Run
          </Button>
          <Kbd keys={['Ctrl', 'Enter']} className="hidden self-center @4xl:inline-flex" />
        </PanelActions>
      </PanelHeader>
      {problem && edited && (
        <div className="border-b border-line-subtle p-2">
          <Message tone="error" announce="status" title={`Not run: ${problem.line ? `line ${problem.line}` : 'the code has a problem'}`}>
            <code className="block max-h-24 overflow-auto text-fg-primary wrap-anywhere">{problem.message}</code>
            <span className="mt-1 block">{node.runnable ? 'The node keeps running its last good code until this is fixed.' : 'The node does nothing until this is fixed.'}</span>
          </Message>
        </div>
      )}
      {!edited && failed && (
        <div className="border-b border-line-subtle p-2">
          <Message tone="error" announce="status" title={`This node failed${runtimeLine ? ` on line ${runtimeLine}` : ''}`}>
            <code className="block max-h-24 overflow-auto text-fg-primary wrap-anywhere">{failed.replace(/^Line \d+: /, '')}</code>
            <span className="mt-1 block">The rest of the graph keeps drawing; this node passes on nothing until it runs.</span>
          </Message>
        </div>
      )}
      <CodeEditor key={key} className="min-h-0 flex-1" label={`Code for the node ${name}`} value={draft} onChange={setDraft} onRun={run} errorLine={problem && edited ? (problem.line ?? null) : runtimeLine} readOnly={locked} completions={codeNodeCompletions} />
      {log}
    </Panel>
  );
}

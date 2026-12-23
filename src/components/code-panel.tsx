import { sketchCompletions } from '@/lib/completions';
import { RUNTIME_LABEL } from '@/lib/presets';
import { memo, type ReactNode } from 'react';
import { Button } from '@/design-system/components/button';
import { CodeEditor } from '@/design-system/components/code-editor';
import { EmptyState, Kbd, Message } from '@/design-system/components/feedback';
import { Panel, PanelActions, PanelHeader, PanelTitle } from '@/design-system/components/panel';
import type { LayerView as Layer } from '@/lib/doc-view';
import type { SketchStatus } from '@/lib/sketch-types';

export interface CodePanelProps {
  /** Replaces the "Code" title, such as the Code and Timeline tabs. */
  heading?: ReactNode;
  layer: Layer | null;
  status: SketchStatus | null;
  onDraft: (code: string) => void;
  onRun: () => void;
  onRevert: () => void;
  /** The console under the editor. */
  console?: ReactNode;
  className?: string;
}

/**
 * The selected layer's code. Edits are a draft until Run (Ctrl+Enter). A draft that does not parse is
 * never run: the layer keeps playing its last good code while the problem is shown here.
 */
const SHOWN: readonly (keyof Layer)[] = ['id', 'name', 'runtime', 'locked', 'code', 'draft', 'problem', 'runnable'];
const same = (a: CodePanelProps, b: CodePanelProps) =>
  a.heading === b.heading &&
  a.status === b.status &&
  a.onDraft === b.onDraft &&
  a.onRun === b.onRun &&
  a.onRevert === b.onRevert &&
  a.console === b.console &&
  a.className === b.className &&
  (a.layer === b.layer || (!!a.layer && !!b.layer && SHOWN.every(k => a.layer![k] === b.layer![k])));

/** Memoized on the fields it shows: a slider move changes the layer's values, not its code. */
export const CodePanel = memo(CodePanelView, same);

function CodePanelView({ heading, layer, status, onDraft, onRun, onRevert, console: log, className }: CodePanelProps) {
  const title = heading ?? <PanelTitle>Code</PanelTitle>;
  if (!layer) {
    return (
      <Panel label="Code" className={className}>
        <PanelHeader>
          {title}
        </PanelHeader>
        <EmptyState title="No layer selected">Select a layer to edit its code.</EmptyState>
      </Panel>
    );
  }
  const edited = layer.draft !== layer.code;
  const runtimeLine = !edited && status?.kind === 'error' ? (status.line ?? null) : null;
  const errorLine = layer.problem?.line ?? runtimeLine;
  return (
    <Panel label={`Code for ${layer.name}`} className={className}>
      <PanelHeader>
        {title}
        <span className="min-w-16 truncate text-caption text-fg-tertiary" title={layer.name}>
          {layer.name}
        </span>
        <span className="hidden shrink-0 text-caption text-fg-tertiary @md:inline">{RUNTIME_LABEL[layer.runtime]}</span>
        {layer.locked && <span className="shrink-0 text-caption text-fg-secondary">Locked</span>}
        <PanelActions>
          {edited && !layer.locked && (
            <>
              <span className="hidden self-center text-caption whitespace-nowrap text-fg-secondary @2xl:inline">Edited, not running</span>
              <Button variant="ghost" size="sm" onClick={onRevert}>
                Revert
              </Button>
            </>
          )}
          <Button variant={edited ? 'primary' : 'secondary'} size="sm" icon="play" disabled={layer.locked} onClick={onRun} aria-label={edited ? 'Run edited code' : 'Run'}>
            Run
          </Button>
          <Kbd keys={['Ctrl', 'Enter']} className="hidden self-center @4xl:inline-flex" />
        </PanelActions>
      </PanelHeader>
      {layer.problem && (
        <div className="border-b border-line-subtle p-2">
          <Message tone="error" announce="status" title={`Not run: ${layer.problem.line ? `line ${layer.problem.line}` : 'the code has a problem'}`}>
            <code className="block text-fg-primary wrap-anywhere">{layer.problem.message}</code>
            <span className="mt-1 block">{layer.runnable ? 'This layer keeps running its last good code until this is fixed.' : 'Nothing runs until this is fixed.'}</span>
          </Message>
        </div>
      )}
      <CodeEditor key={layer.id} className="min-h-0 flex-1" label={`Code for ${layer.name}`} value={layer.draft} onChange={onDraft} onRun={onRun} errorLine={errorLine} readOnly={layer.locked} completions={sketchCompletions(layer.runtime)} />
      {log}
    </Panel>
  );
}

import { useId } from 'react';
import { Button, IconButton } from '@/design-system/components/button';
import { Message } from '@/design-system/components/feedback';
import { ColorField } from '@/design-system/components/color-field';
import { Switch, TextField } from '@/design-system/components/fields';
import { NumberField } from '@/design-system/components/number-field';
import { ParamSlider } from '@/design-system/components/param-slider';
import { PropertyRow, Section } from '@/design-system/components/section';
import { Select } from '@/design-system/components/select';
import { defOf, EXPOSABLE, exposedLabel, exposeKey, forkNode, inputLabel, isCodeNode, isGroup, isUnknown, membersOf, newEdgeId, NODES, tidyGroups, ungroup } from '@/nodes/node-layer';
import type { GraphDef, InputDef, NodeInfo } from '@/nodes/nodes';
import { formatValue, setFlag } from './node-format';
import type { ReactNode } from 'react';

export interface NodePropertiesProps {
  graph: GraphDef;
  nodeId: string | null;
  info: NodeInfo | undefined;
  locked: boolean;
  onGraph: (graph: GraphDef, merge?: string) => void;
  /** Opens the Code tab on the selected Code node. */
  onEditCode?: () => void;
}

/** The inspector's section for a node layer: the selected node's inputs, its result and its error. */
export function NodeProperties({ graph, nodeId, info, locked, onGraph, onEditCode }: NodePropertiesProps) {
  const base = useId();
  const node = nodeId ? graph.nodes.find(n => n.id === nodeId) : undefined;
  if (node && isGroup(node)) return <GroupProperties graph={graph} groupId={node.id} locked={locked} onGraph={onGraph} />;
  const def = node && defOf(node, graph);
  if (!node || !def) {
    return (
      <Section title="Node">
        <p className="text-caption text-fg-tertiary">Select a node in the Nodes tab to edit its inputs. Double-click the node canvas to add one.</p>
      </Section>
    );
  }
  const result = info?.[node.id];
  const own = node.values;
  const set = (key: string, value: number | string | boolean) =>
    onGraph({ ...graph, nodes: graph.nodes.map(n => (n.id === node.id ? { ...n, values: { ...n.values, [key]: value } } : n)) }, `value:${node.id}:${key}`);
  const edited = Object.keys(own).length > 0;
  const reset = () => onGraph({ ...graph, nodes: graph.nodes.map(n => (n.id === node.id ? { ...n, values: {} } : n)) });
  const remove = () => onGraph(tidyGroups({ ...graph, nodes: graph.nodes.filter(n => n.id !== node.id), edges: graph.edges.filter(e => e.from !== node.id && e.to !== node.id) }));
  const exposed = graph.exposed ?? [];
  const exposureOf = (key: string) => exposed.find(x => x.node === node.id && x.input === key);
  const expose = (key: string) => onGraph({ ...graph, exposed: [...exposed, { key: exposeKey(graph, node.id, key), node: node.id, input: key }] });
  const unexpose = (key: string) => onGraph({ ...graph, exposed: exposed.filter(x => !(x.node === node.id && x.input === key)) });
  // The keyboard way to wire an input (dragging a wire is the other, WCAG 2.5.7): every output that
  // fits it and makes no loop, named so two nodes of one kind stay apart ("Circle 2").
  const names = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const n of graph.nodes) {
    if (isGroup(n)) continue;
    const base = (isCodeNode(n) && n.label) || (NODES.typeOf(n)?.label ?? n.type);
    const k = (seen.get(base) ?? 0) + 1;
    seen.set(base, k);
    names.set(n.id, k > 1 ? `${base} ${k}` : base);
  }
  const wireOf = (key: string) => graph.edges.find(x => x.to === node.id && x.toPort === key);
  const sourcesFor = (input: InputDef) =>
    graph.nodes.flatMap(n => {
      if (n.id === node.id || isGroup(n) || NODES.wouldCycle(graph, n.id, node.id)) return [];
      const outs = (NODES.typeOf(n)?.outputs ?? []).filter(o => NODES.fits(o.type, input.type));
      return outs.map(o => ({ value: `${n.id}:${o.key}`, label: outs.length > 1 ? `${names.get(n.id)}, ${o.key}` : names.get(n.id)! }));
    });
  const wire = (key: string, source: string) => {
    const kept = graph.edges.filter(e => !(e.to === node.id && e.toPort === key));
    if (!source) return onGraph({ ...graph, edges: kept });
    const at = source.lastIndexOf(':');
    onGraph({ ...graph, edges: [...kept, { id: newEdgeId(), from: source.slice(0, at), fromPort: source.slice(at + 1), to: node.id, toPort: key }] });
  };
  const inputFrom = (input: InputDef, id: string, nothing: string) => {
    const e = wireOf(input.key);
    const current = e ? `${e.from}:${e.fromPort}` : '';
    const options = [{ value: '', label: nothing }, ...sourcesFor(input)];
    // A wire the list would not offer (it makes a loop the graph already reports) stays shown.
    if (e && !options.some(o => o.value === current)) options.push({ value: current, label: names.get(e.from) ?? e.from });
    return (
      <PropertyRow key={input.key} label={inputLabel(input)} htmlFor={id}>
        <Select id={id} label={`${inputLabel(input)} input from`} hideLabel options={options} value={current} disabled={locked} onChange={v => wire(input.key, v)} />
      </PropertyRow>
    );
  };

  return (
    <Section
      title={def.label}
      action={
        edited && !locked ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => reset()}
          >
            Reset
          </Button>
        ) : undefined
      }
    >
      <p className="text-caption text-fg-tertiary">{def.help}</p>
      {isCodeNode(node) && (
        <>
          <PropertyRow label="Name" htmlFor={`${base}-name`}>
            <TextField id={`${base}-name`} label="Name" hideLabel value={node.label ?? ''} placeholder="Code" disabled={locked} onChange={label => onGraph({ ...graph, nodes: graph.nodes.map(n => (n.id === node.id ? { ...n, label } : n)) }, `label:${node.id}`)} />
          </PropertyRow>
          <div>
            <Button size="sm" icon="code" onClick={onEditCode}>
              Edit code
            </Button>
          </div>
        </>
      )}
      {!isCodeNode(node) && !isUnknown(def) && !def.sink && (
        <div>
          <Button size="sm" variant="ghost" icon="code" disabled={locked} tooltip="Turn this node into a Code node that does the same, to change how it works" onClick={() => { onGraph(forkNode(graph, node.id)); onEditCode?.(); }}>
            Fork to code
          </Button>
        </div>
      )}
      {!isUnknown(def) && def.outputs.length > 0 && (
        <PropertyRow label="Bypass" htmlFor={`${base}-bypass`}>
          <Switch id={`${base}-bypass`} label={`Bypass ${def.label}`} shortcut="B" hideLabel checked={!!node.bypass} disabled={locked} onChange={on => onGraph({ ...graph, nodes: graph.nodes.map(n => (n.id === node.id ? setFlag(n, 'bypass', on) : n)) })} />
        </PropertyRow>
      )}
      {node.bypass && <p className="text-caption text-fg-tertiary">Bypassed: its first {def.outputs[0]?.type === 'number' ? 'number' : 'shapes'} input passes straight through{def.inputs.some(i => i.type === def.outputs[0]?.type) ? '' : ', and as it has none, it gives nothing'}.</p>}
      {(def.outputs[0]?.type === 'shapes' || def.outputs[0]?.type === 'points') && (
        <PropertyRow label="Preview" htmlFor={`${base}-preview`}>
          <Switch id={`${base}-preview`} label={`Show a preview in ${def.label}`} shortcut="P" hideLabel checked={!!node.preview} disabled={locked} onChange={on => onGraph({ ...graph, nodes: graph.nodes.map(n => (n.id === node.id ? setFlag(n, 'preview', on) : n)) })} />
        </PropertyRow>
      )}
      {isUnknown(def) && <Message tone="error" title="Unknown node">{def.help}</Message>}
      {result?.error && !isUnknown(def) && (
        // A Code node's name can be a sentence: its title stays short, and the line goes in the title.
        <Message tone="error" title={isCodeNode(node) ? `Failed${/^Line (\d+):/.exec(result.error) ? ` on line ${/^Line (\d+):/.exec(result.error)![1]}` : ''}` : `${def.label} failed`}>
          <span className="line-clamp-6 wrap-anywhere" title={result.error}>
            {isCodeNode(node) ? result.error.replace(/^Line \d+: /, '') : result.error}
          </span>
        </Message>
      )}
      {def.inputs.map(input => {
        const id = `${base}-${input.key}`;
        // Wired inputs pick their source here; unwired value inputs keep their own control.
        if (input.type === 'shapes' || input.type === 'points') return inputFrom(input, id, 'Not connected');
        if (wireOf(input.key)) return inputFrom(input, id, 'Its own value');
        const x = exposureOf(input.key);
        const label = inputLabel(input);
        const toggle = EXPOSABLE.has(input.type) && (
          <IconButton
            size="sm"
            variant="ghost"
            icon="sliders"
            label={x ? `Stop showing ${label.toLowerCase()} as a layer slider` : `Show ${label.toLowerCase()} as a layer slider`}
            pressed={!!x}
            disabled={locked}
            onClick={() => (x ? unexpose(input.key) : expose(input.key))}
          />
        );
        if (x)
          return (
            <PropertyRow key={input.key} label={label}>
              <Trailing end={toggle}>
                <span className="truncate text-caption text-fg-tertiary" title={`Set by the layer slider ${exposedLabel(graph, x)}`}>
                  Set by the layer slider {exposedLabel(graph, x)}
                </span>
              </Trailing>
            </PropertyRow>
          );
        return <InputControl key={input.key} id={id} input={input} value={own[input.key] ?? (input.value as number | string | boolean)} disabled={locked} onChange={v => set(input.key, v)} end={toggle} />;
      })}
      {result && !result.error && (result.count !== undefined || result.value !== undefined) && (
        <p className="text-caption text-fg-tertiary">
          Makes {result.count !== undefined ? `${result.count.toLocaleString('en-US')} ${def.outputs[0]?.type === 'points' ? 'points' : 'shapes'}` : formatValue(result.value)}.
        </p>
      )}
      <div>
        <Button variant="ghost" size="sm" icon="delete" disabled={locked} onClick={remove}>
          Delete node
        </Button>
      </div>
    </Section>
  );
}

function GroupProperties({ graph, groupId, locked, onGraph }: { graph: GraphDef; groupId: string; locked: boolean; onGraph: NodePropertiesProps['onGraph'] }) {
  const id = useId();
  const group = graph.nodes.find(n => n.id === groupId)!;
  const count = membersOf(graph, groupId).length;
  const rename = (label: string) => onGraph({ ...graph, nodes: graph.nodes.map(n => (n.id === groupId ? { ...n, label } : n)) }, `label:${groupId}`);
  return (
    <Section title="Group">
      <p className="text-caption text-fg-tertiary">
        {count === 1 ? '1 node' : `${count.toLocaleString('en-US')} nodes`} in this frame. Drag the frame to move them together. Ungrouping keeps the nodes.
      </p>
      <PropertyRow label="Name" htmlFor={`${id}-name`}>
        <TextField id={`${id}-name`} label="Name" hideLabel value={group.label ?? ''} placeholder="Group" disabled={locked} onChange={rename} />
      </PropertyRow>
      <div>
        <Button variant="ghost" size="sm" icon="group" disabled={locked} onClick={() => onGraph(ungroup(graph, groupId))}>
          Ungroup
        </Button>
      </div>
    </Section>
  );
}

/** A control with a button after it, like the seed row. */
function Trailing({ end, children }: { end: ReactNode; children: ReactNode }) {
  if (!end) return <>{children}</>;
  return (
    <div className="flex min-w-0 items-center gap-1">
      <div className="flex min-w-0 flex-1 items-center">{children}</div>
      {end}
    </div>
  );
}

function InputControl({ id, input, value, disabled, onChange, end }: { id: string; input: InputDef; value: number | string | boolean; disabled: boolean; onChange: (v: number | string | boolean) => void; end: ReactNode }) {
  const label = inputLabel(input);
  switch (input.type) {
    case 'number': {
      const v = typeof value === 'number' ? value : Number(input.value);
      const step = input.step ?? (Number.isInteger(input.value) ? 1 : 0.01);
      const ranged = input.min !== undefined && input.max !== undefined && input.max > input.min;
      return (
        <PropertyRow label={label} htmlFor={ranged ? undefined : id} focuses={ranged ? id : undefined}>
          <Trailing end={end}>
            {ranged ? (
              <ParamSlider id={id} label={label} value={v} min={input.min!} max={input.max!} step={step} disabled={disabled} onChange={onChange} />
            ) : (
              <NumberField id={id} label={label} letter={[...label][0]?.toUpperCase() ?? '#'} value={v} step={step} min={input.min} max={input.max} disabled={disabled} onChange={onChange} />
            )}
          </Trailing>
        </PropertyRow>
      );
    }
    case 'bool':
      return (
        <PropertyRow label={label} htmlFor={id}>
          <Trailing end={end}>
            <Switch id={id} label={label} hideLabel checked={value === true} disabled={disabled} onChange={onChange} />
          </Trailing>
        </PropertyRow>
      );
    case 'color':
      return (
        <PropertyRow label={label} htmlFor={id}>
          <Trailing end={end}>
            <ColorField id={id} label={label} value={String(value)} disabled={disabled} onChange={onChange} />
          </Trailing>
        </PropertyRow>
      );
    case 'select':
      return (
        <PropertyRow label={label} htmlFor={id}>
          <Trailing end={end}>
            <Select id={id} label={label} hideLabel options={(input.options ?? []).map(o => ({ value: o, label: o }))} value={String(value)} disabled={disabled} onChange={onChange} />
          </Trailing>
        </PropertyRow>
      );
    default:
      return (
        <PropertyRow label={label} htmlFor={id}>
          <Trailing end={end}>
            <TextField id={id} label={label} hideLabel value={String(value)} disabled={disabled} onChange={onChange} />
          </Trailing>
        </PropertyRow>
      );
  }
}

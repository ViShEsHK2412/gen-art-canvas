import { useId } from 'react';
import { Button } from '@/design-system/components/button';
import { Message } from '@/design-system/components/feedback';
import { ColorField, Switch, TextField } from '@/design-system/components/fields';
import { NumberField } from '@/design-system/components/number-field';
import { ParamSlider } from '@/design-system/components/param-slider';
import { PropertyRow, Section } from '@/design-system/components/section';
import { Select } from '@/design-system/components/select';
import { defOf, isUnknown, NODES } from '@/nodes/node-layer';
import type { GraphDef, InputDef, NodeInfo } from '@/nodes/nodes';
import { formatValue, inputLabel } from './node-editor';

export interface NodePropertiesProps {
  graph: GraphDef;
  nodeId: string | null;
  info: NodeInfo | undefined;
  locked: boolean;
  onGraph: (graph: GraphDef, merge?: string) => void;
}

/** The inspector's section for a node layer: the selected node's inputs, its result and its error. */
export function NodeProperties({ graph, nodeId, info, locked, onGraph }: NodePropertiesProps) {
  const base = useId();
  const node = nodeId ? graph.nodes.find(n => n.id === nodeId) : undefined;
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
  const remove = () => onGraph({ nodes: graph.nodes.filter(n => n.id !== node.id), edges: graph.edges.filter(e => e.from !== node.id && e.to !== node.id) });
  const sourceOf = (key: string) => {
    const e = graph.edges.find(x => x.to === node.id && x.toPort === key);
    const from = e && graph.nodes.find(n => n.id === e.from);
    return from ? (NODES.BY_TYPE.get(from.type)?.label ?? from.type) : null;
  };

  return (
    <Section
      title={def.label}
      action={
        edited && !locked ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={e => {
              e.preventDefault(); // inside <summary>: do not toggle the section
              reset();
            }}
          >
            Reset
          </Button>
        ) : undefined
      }
    >
      <p className="text-caption text-fg-tertiary">{def.help}</p>
      {isUnknown(def) && <Message tone="error" title="Unknown node">{def.help}</Message>}
      {result?.error && !isUnknown(def) && (
        <Message tone="error" title={`${def.label} failed`}>
          {result.error}
        </Message>
      )}
      {def.inputs.map(input => {
        const from = sourceOf(input.key);
        const id = `${base}-${input.key}`;
        if (from)
          return (
            <PropertyRow key={input.key} label={inputLabel(input)}>
              <span className="truncate text-caption text-fg-tertiary">From {from}</span>
            </PropertyRow>
          );
        if (input.type === 'shapes' || input.type === 'points')
          return (
            <PropertyRow key={input.key} label={inputLabel(input)}>
              <span className="truncate text-caption text-fg-tertiary">Connect {input.type === 'shapes' ? 'shapes' : 'points'}</span>
            </PropertyRow>
          );
        return <InputControl key={input.key} id={id} input={input} value={own[input.key] ?? (input.value as number | string | boolean)} disabled={locked} onChange={v => set(input.key, v)} />;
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

function InputControl({ id, input, value, disabled, onChange }: { id: string; input: InputDef; value: number | string | boolean; disabled: boolean; onChange: (v: number | string | boolean) => void }) {
  const label = inputLabel(input);
  switch (input.type) {
    case 'number': {
      const v = typeof value === 'number' ? value : Number(input.value);
      const step = input.step ?? (Number.isInteger(input.value) ? 1 : 0.01);
      const ranged = input.min !== undefined && input.max !== undefined && input.max > input.min;
      return (
        <PropertyRow label={label} htmlFor={id}>
          {ranged ? (
            <ParamSlider id={id} label={label} value={v} min={input.min!} max={input.max!} step={step} disabled={disabled} onChange={onChange} />
          ) : (
            <NumberField id={id} label={label} letter={[...label][0]?.toUpperCase() ?? '#'} value={v} step={step} min={input.min} max={input.max} disabled={disabled} onChange={onChange} />
          )}
        </PropertyRow>
      );
    }
    case 'bool':
      return (
        <PropertyRow label={label}>
          <Switch label={label} hideLabel checked={value === true} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
    case 'color':
      return (
        <PropertyRow label={label}>
          <ColorField label={label} value={String(value)} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
    case 'select':
      return (
        <PropertyRow label={label}>
          <Select label={label} hideLabel options={(input.options ?? []).map(o => ({ value: o, label: o }))} value={String(value)} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
    default:
      return (
        <PropertyRow label={label}>
          <TextField label={label} hideLabel value={String(value)} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
  }
}

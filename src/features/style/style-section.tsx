// The inspector's Style section (2.15): a shape's paint items, top of the stack first, as Figma lists
// them. Each row: the paint (its swatch opens the paint popover), the stroke's width, opacity, show
// and remove; drag a row to reorder. The popover holds the kind (solid, linear, radial), the colour or
// gradient, the blend and, for a stroke, caps, joins, miter and dash. Paint items are content, not
// settings, so they do not count toward the section's 5 rows (D-2f); the fill rule sits under More.
import { useId, useState, type DragEvent } from 'react';
import { Button, IconButton } from '@/design-system/components/button';
import { ColorField } from '@/design-system/components/color-field';
import { GradientBar } from '@/design-system/components/gradient-bar';
import { Menu } from '@/design-system/components/menu';
import { NumberField } from '@/design-system/components/number-field';
import { ParamSlider } from '@/design-system/components/param-slider';
import { Popover } from '@/design-system/components/popover';
import { MoreRows, PropertyRow, Section } from '@/design-system/components/section';
import { Segmented } from '@/design-system/components/segmented';
import { Select } from '@/design-system/components/select';
import { TextField } from '@/design-system/components/fields';
import type { Recipe } from '@/features/document/store';
import type { BlendMode, Paint, ShapeObject, StrokeItem, StyleItem } from '@/features/document/types';
import { BLEND_MODES, STYLE_BLENDS } from '@/lib/document';
import { DEFAULT_PALETTES } from '@/lib/palettes';
import { addStyleItem, convertPaint, editStyle, editStyleItem, moveStyleItem, newFill, newStroke, removeStyleItem, type Box } from './style-ops';

/** The palette shown at the top of every colour popover (the document gets its own in Phase 5). */
const PALETTE = DEFAULT_PALETTES.find(p => p.id === 'gac/bauhaus') ?? DEFAULT_PALETTES[0]!;
const SWATCHES = [...PALETTE.accents, PALETTE.ink, PALETTE.background].filter((c, i, all) => c && all.indexOf(c) === i);

export interface StyleSectionProps {
  shape: ShapeObject;
  /** The shape's box in its own units: where a new gradient runs. */
  box: Box;
  /** Applies a change as one undo step; `merge` joins a run of changes (a slider drag) into one. */
  apply: (recipe: Recipe, merge?: string) => void;
}

const paintLabel = (p: Paint) => (p.kind === 'solid' ? p.color.value : p.kind === 'linear' ? 'Linear' : p.kind === 'radial' ? 'Radial' : 'Conic');
const swatchOf = (p: Paint) => (p.kind === 'solid' ? p.color.value : `linear-gradient(90deg, ${[...p.stops].sort((a, b) => a.offset - b.offset).map(s => `${s.color} ${s.offset * 100}%`).join(', ')})`);
const parseDash = (text: string): number[] => text.split(/[\s,]+/).map(Number).filter(v => Number.isFinite(v) && v >= 0);

function Swatches({ onPick }: { onPick: (c: string) => void }) {
  return (
    <div className="style-swatches" role="group" aria-label={`${PALETTE.name} palette`}>
      {SWATCHES.map(c => (
        <Button key={c} variant="ghost" size="sm" aria-label={`Use ${c}`} onClick={() => onPick(c)}>
          <span className="swatch" style={{ '--swatch': c } as React.CSSProperties} />
        </Button>
      ))}
    </div>
  );
}

/** The paint popover's contents for one item. */
function PaintEditor({ item, box, set, locked }: { item: StyleItem; box: Box; set: (edit: (it: StyleItem) => void, merge?: string) => void; locked: boolean }) {
  const id = useId();
  const p = item.paint;
  const kind = p.kind === 'conic' ? 'linear' : p.kind;
  const blends = item.blend === 'add' ? [...STYLE_BLENDS, { value: 'add' as BlendMode, label: 'Add (legacy)' }] : STYLE_BLENDS;
  return (
    <div className="style-popover grid">
      <Segmented
        label="Paint"
        options={[{ value: 'solid', label: 'Solid' }, { value: 'linear', label: 'Linear' }, { value: 'radial', label: 'Radial' }]}
        value={kind}
        disabled={locked}
        onChange={k => set(it => void (it.paint = convertPaint(it.paint, k, box)))}
      />
      {p.kind === 'solid' ? (
        <>
          <Swatches onPick={c => set(it => void (it.paint.kind === 'solid' && (it.paint.color.value = c)))} />
          <ColorField label="Colour" id={`${id}-c`} value={p.color.value} disabled={locked || p.color.main.kind !== 'fixed'} onChange={c => set(it => void (it.paint.kind === 'solid' && (it.paint.color.value = c)), 'colour')} />
        </>
      ) : (
        <>
          <GradientBar label={`${item.type === 'fill' ? 'Fill' : 'Stroke'} gradient`} stops={p.stops} disabled={locked} onChange={stops => set(it => void (it.paint.kind !== 'solid' && (it.paint.stops = stops)), 'stops')} />
          {p.kind === 'radial' && (
            <PropertyRow label="Aspect" focuses={`${id}-a`}>
              <ParamSlider id={`${id}-a`} label="Aspect" value={p.aspect} min={0.05} max={4} step={0.01} disabled={locked} onChange={v => set(it => void (it.paint.kind !== 'solid' && (it.paint.aspect = v)), 'aspect')} />
            </PropertyRow>
          )}
        </>
      )}
      <PropertyRow label="Blend" htmlFor={`${id}-b`}>
        <Select id={`${id}-b`} label="Blend" hideLabel options={blends.map(b => ({ value: b.value, label: b.label }))} value={item.blend} disabled={locked} onChange={v => set(it => void (it.blend = v))} />
      </PropertyRow>
      {item.type === 'stroke' && <StrokeOptions item={item} set={set} locked={locked} />}
    </div>
  );
}

function StrokeOptions({ item, set, locked }: { item: StrokeItem; set: (edit: (it: StyleItem) => void, merge?: string) => void; locked: boolean }) {
  const id = useId();
  const stroke = (edit: (s: StrokeItem) => void, merge?: string) => set(it => void (it.type === 'stroke' && edit(it)), merge);
  const [dashText, setDashText] = useState(item.dash?.array.join(' ') ?? '');
  return (
    <>
      <Segmented label="Cap" options={[{ value: 'butt', label: 'Butt' }, { value: 'round', label: 'Round' }, { value: 'square', label: 'Square' }]} value={item.cap} disabled={locked} onChange={v => stroke(s => void (s.cap = v))} />
      <Segmented label="Join" options={[{ value: 'miter', label: 'Miter' }, { value: 'round', label: 'Round' }, { value: 'bevel', label: 'Bevel' }]} value={item.join} disabled={locked} onChange={v => stroke(s => void (s.join = v))} />
      {item.join === 'miter' && (
        <PropertyRow label="Miter limit" htmlFor={`${id}-m`}>
          <NumberField id={`${id}-m`} label="Miter limit" letter="M" value={item.miterLimit} min={1} max={100} step={0.5} disabled={locked} onChange={v => stroke(s => void (s.miterLimit = v), 'miter')} />
        </PropertyRow>
      )}
      <PropertyRow label="Dash" htmlFor={`${id}-d`}>
        <TextField
          id={`${id}-d`}
          label="Dash"
          hideLabel
          value={dashText}
          placeholder="4 2"
          disabled={locked}
          onChange={text => {
            setDashText(text);
            const array = parseDash(text);
            stroke(s => void (s.dash = array.some(v => v > 0) ? { array, offset: s.dash?.offset ?? { value: 0, main: { kind: 'fixed' }, extras: [] }, alignToCorners: s.dash?.alignToCorners ?? false } : null), 'dash');
          }}
        />
      </PropertyRow>
      {item.dash && (
        <PropertyRow label="Dash offset" htmlFor={`${id}-o`}>
          <NumberField id={`${id}-o`} label="Dash offset" letter="O" value={item.dash.offset.value} step={0.5} disabled={locked || item.dash.offset.main.kind !== 'fixed'} onChange={v => stroke(s => void (s.dash && (s.dash.offset.value = v)), 'dash-offset')} />
        </PropertyRow>
      )}
    </>
  );
}

export function StyleSection({ shape, box, apply }: StyleSectionProps) {
  const id = useId();
  const locked = shape.locked;
  const items = shape.style.items;
  const [drag, setDrag] = useState<{ id: string; over: string | null; edge: 'before' | 'after' | null } | null>(null);
  const set = (itemId: string) => (edit: (it: StyleItem) => void, merge?: string) =>
    apply(editStyleItem(shape.id, itemId, it => edit(it as StyleItem)), merge && `style:${shape.id}:${itemId}:${merge}`);
  // Shown top of the stack first; the stack itself runs bottom to top.
  const shown = [...items].reverse();
  const onDragOver = (e: DragEvent, over: string) => {
    if (!drag) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDrag({ ...drag, over, edge: e.clientY < r.top + r.height / 2 ? 'before' : 'after' });
  };
  const onDrop = (e: DragEvent, target: string) => {
    e.preventDefault();
    if (!drag || drag.id === target) return setDrag(null);
    // Rows run top to bottom, the stack bottom to top: "before" a row is above it in the stack.
    const rest = items.filter(i => i.id !== drag.id);
    const at = rest.findIndex(i => i.id === target);
    apply(moveStyleItem(shape.id, drag.id, drag.edge === 'before' ? at + 1 : at));
    setDrag(null);
  };
  const add = (type: 'fill' | 'stroke') => apply(addStyleItem(shape.id, type === 'fill' ? newFill(PALETTE.accents[0] ?? '#808080') : newStroke(PALETTE.ink, 2)));
  return (
    <Section
      title="Style"
      remember="inspector.style"
      action={
        <Menu>
          <Menu.Trigger render={<IconButton variant="ghost" size="sm" icon="plus" label="Add a fill or stroke" disabled={locked} />} />
          <Menu.Content>
            <Menu.Item label="Add fill" onSelect={() => add('fill')} />
            <Menu.Item label="Add stroke" onSelect={() => add('stroke')} />
          </Menu.Content>
        </Menu>
      }
    >
      {shown.length === 0 && <p className="style-empty">No fill or stroke: the shape draws nothing. Add one with +.</p>}
      <div className="style-items" role="list" aria-label="Fills and strokes">
        {shown.map(item => {
          const name = item.type === 'fill' ? 'Fill' : 'Stroke';
          const edit = set(item.id);
          return (
            <div
              key={item.id}
              role="listitem"
              className="style-item"
              data-item={item.id}
              data-kind={item.type}
              data-off={!item.on || undefined}
              data-drop={drag?.over === item.id && drag.id !== item.id ? drag.edge : undefined}
              draggable={!locked}
              onDragStart={e => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', name);
                setDrag({ id: item.id, over: null, edge: null });
              }}
              onDragOver={e => onDragOver(e, item.id)}
              onDrop={e => onDrop(e, item.id)}
              onDragEnd={() => setDrag(null)}
            >
              <Popover>
                <Popover.Trigger
                  render={
                    <Button variant="ghost" size="sm" className="w-full min-w-0 justify-start" aria-label={`${name} paint: ${paintLabel(item.paint)}`}>
                      <span className="style-item__paint">
                        <span className="swatch" style={{ '--swatch': swatchOf(item.paint) } as React.CSSProperties} />
                        <span>{name}</span>
                        <span className="style-item__value">{paintLabel(item.paint)}</span>
                      </span>
                    </Button>
                  }
                />
                <Popover.Content label={`${name} paint`} side="left">
                  <PaintEditor item={item} box={box} set={edit} locked={locked} />
                </Popover.Content>
              </Popover>
              {item.type === 'stroke' ? (
                <NumberField id={`${id}-${item.id}-w`} label={`${name} width`} letter="W" value={item.width.value} min={0} max={1000} step={0.5} disabled={locked || item.width.main.kind !== 'fixed'} onChange={v => edit(it => void (it.type === 'stroke' && (it.width.value = v)), 'width')} />
              ) : null}
              <NumberField id={`${id}-${item.id}-o`} label={`${name} opacity`} letter="%" value={Math.round(item.opacity.value * 100)} min={0} max={100} step={1} disabled={locked || item.opacity.main.kind !== 'fixed'} onChange={v => edit(it => void (it.opacity.value = Math.min(1, Math.max(0, v / 100))), 'opacity')} />
              <IconButton variant="ghost" size="sm" icon={item.on ? 'eye' : 'eye-off'} label={item.on ? `Hide ${name.toLowerCase()}` : `Show ${name.toLowerCase()}`} pressed={!item.on} disabled={locked} onClick={() => edit(it => void (it.on = !it.on))} />
              <IconButton variant="ghost" size="sm" icon="delete" label={`Remove ${name.toLowerCase()}`} disabled={locked} onClick={() => apply(removeStyleItem(shape.id, item.id))} />
            </div>
          );
        })}
      </div>
      <MoreRows show={0}>
        <PropertyRow label="Fill rule" htmlFor={`${id}-rule`}>
          <Select
            id={`${id}-rule`}
            label="Fill rule"
            hideLabel
            options={[{ value: 'nonzero', label: 'Non-zero' }, { value: 'evenodd', label: 'Even-odd' }]}
            value={shape.style.fillRule}
            disabled={locked}
            onChange={v => apply(editStyle(shape.id, st => void (st.fillRule = v)))}
          />
        </PropertyRow>
      </MoreRows>
    </Section>
  );
}

/** Every mode a blend menu can show, for labels. */
export const blendLabel = (b: BlendMode) => BLEND_MODES.find(m => m.value === b)?.label ?? b;

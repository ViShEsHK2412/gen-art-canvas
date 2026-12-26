import { InlineField } from '@/design-system/components/inline-field';
import { memo, useState, type DragEvent, type KeyboardEvent } from 'react';
import { Button, IconButton } from '@/design-system/components/button';
import { Icon } from '@/design-system/components/icon';
import { EmptyState, Status } from '@/design-system/components/feedback';
import { List, ListRow, type DropEdge } from '@/design-system/components/list';
import { Panel, PanelActions, PanelBody, PanelHeader, PanelTitle } from '@/design-system/components/panel';
import type { GroupView as LayerGroup, LayerView as Layer } from '@/lib/doc-view';

/** What a row shows of a layer (the editor passes a slim view of it, without its values or code). */
export type LayerRow = Pick<Layer, 'id' | 'name' | 'locked' | 'visible' | 'group' | 'mask' | 'runtime' | 'p5'>;
import type { SketchStatus } from '@/lib/sketch-types';

export interface LayerListProps {
  /** Bottom to top, as the document stores them. Shown top first. */
  layers: readonly LayerRow[];
  groups?: readonly LayerGroup[];
  selectedId: string | null;
  /** Every selected object (2.8); without it, only `selectedId` shows selected. */
  selection?: readonly string[];
  statuses: Readonly<Record<string, SketchStatus>>;
  /** Milliseconds a layer takes per frame; a row shows its time only above COST_BADGE_MS. */
  costs?: Readonly<Record<string, number>>;
  /** `toggle`: Shift, Ctrl or ⌘ held, to add the layer to the selection or take it out (2.8). */
  onSelect: (id: string, toggle?: boolean) => void;
  onRename: (id: string, name: string) => void;
  /** Move to an index in the bottom-to-top order; `group` also moves it into (or out of) a group. */
  onMove: (id: string, to: number, group?: string | null) => void;
  /** Puts the layer in a new group (Ctrl+G). */
  onGroup?: (id: string) => void;
  onUngroup?: (group: string) => void;
  onGroupSet?: (group: string, patch: Partial<Omit<LayerGroup, 'id'>>) => void;
  onToggle: (id: string, field: 'visible' | 'locked') => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
  className?: string;
}

/** A layer that takes longer than this per frame shows its time in the list (AD §9): quiet otherwise. */
export const COST_BADGE_MS = 8;

/** 12 ms, or 8.0 s from a second up. */
const formatCost = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);

/** Row meta: the runtime, with the p5 major version when it is not the current one. */
const runtimeLabel = (l: LayerRow) => (l.runtime === 'canvas' ? 'canvas' : l.runtime === 'pixi' ? 'pixi' : l.p5 === '1' ? 'p5 1' : l.p5 === 'q5' ? 'q5' : 'p5');

/** The Layers panel. Drag, or Alt+Up and Alt+Down, to reorder; F2 or Enter renames; Delete removes. */
/** Memoized: playback and other panels' changes do not re-render the list. */
export const LayerList = memo(LayerListView);

function LayerListView({ layers, groups = [], selectedId, selection, statuses, costs, onSelect, onRename, onMove, onGroup, onUngroup, onGroupSet, onToggle, onRemove, onAdd, className }: LayerListProps) {
  const [renaming, setRenaming] = useState<{ id: string; text: string } | null>(null);
  const [drag, setDrag] = useState<{ id: string; over: string | null; edge: DropEdge } | null>(null);
  // Polite note for actions the panel refused (Delete on a locked layer).
  const [note, setNote] = useState('');
  const focusRow = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-layer="${id}"]`)?.focus());
  const shown = [...layers].reverse();
  const indexOf = (id: string) => layers.findIndex(l => l.id === id);

  const groupOf = (id: string | null) => (id ? groups.find(g => g.id === id) : undefined);
  const commitRename = () => {
    if (!renaming) return;
    if (groupOf(renaming.id)) onGroupSet?.(renaming.id, { name: renaming.text });
    else onRename(renaming.id, renaming.text);
    focusRow(renaming.id); // keyboard work continues on the row, not lost to the page
    setRenaming(null);
  };
  const cancelRename = () => {
    if (!renaming) return;
    focusRow(renaming.id);
    setRenaming(null);
  };

  const onRowKey = (e: KeyboardEvent<HTMLDivElement>, layer: LayerRow) => {
    if (renaming) return;
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      // Up in the list is up the stack: a higher index.
      onMove(layer.id, indexOf(layer.id) + (e.key === 'ArrowUp' ? 1 : -1));
      focusRow(layer.id);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
      e.preventDefault();
      if (e.shiftKey) {
        if (layer.group) onUngroup?.(layer.group);
      } else onGroup?.(layer.id);
      focusRow(layer.id);
    } else if (e.altKey && e.key === 'ArrowLeft' && layer.group) {
      // Out of its group, just above it.
      e.preventDefault();
      onMove(layer.id, indexOf(layer.id), null);
      focusRow(layer.id);
    } else if (e.key === 'F2' || e.key === 'Enter') {
      e.preventDefault();
      setRenaming({ id: layer.id, text: layer.name });
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (layer.locked) setNote(`${layer.name} is locked. Unlock it to delete it.`);
      else {
        setNote('');
        onRemove(layer.id);
      }
    }
  };

  const onDragOver = (e: DragEvent<HTMLDivElement>, id: string) => {
    if (!drag) return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const edge: DropEdge = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
    if (drag.over !== id || drag.edge !== edge) setDrag({ ...drag, over: id, edge });
  };

  const onDrop = (e: DragEvent<HTMLDivElement>, target: LayerRow) => {
    e.preventDefault();
    if (!drag || drag.id === target.id) return setDrag(null);
    const from = indexOf(drag.id);
    let to = indexOf(target.id);
    // "before" in the list means above the target: one higher in bottom-to-top order.
    if (drag.edge === 'before') to += 1;
    if (from < to) to -= 1;
    // Dropped next to a group's layer, it joins that group; next to an ungrouped one, it leaves its group.
    onMove(drag.id, to, target.group);
    setDrag(null);
  };

  const renderLayer = (layer: LayerRow, g: LayerGroup | undefined) => {
    const status = statuses[layer.id];
    const broken = status?.kind === 'error' || status?.kind === 'hung';
    const isRenaming = renaming?.id === layer.id;
    return (
      <ListRow
        key={layer.id}
        depth={g ? 1 : 0}
        data-layer={layer.id}
        selected={selection ? selection.includes(layer.id) : layer.id === selectedId}
        icon="sketch"
        title={layer.name}
        dimmed={!layer.visible || g?.visible === false}
        draggable={!isRenaming}
        drop={drag?.over === layer.id && drag.id !== layer.id ? drag.edge : null}
        onClick={e => onSelect(layer.id, e.shiftKey || e.ctrlKey || e.metaKey)}
        onDoubleClick={() => setRenaming({ id: layer.id, text: layer.name })}
        onKeyDown={e => onRowKey(e, layer)}
        onDragStart={e => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', layer.name);
          setDrag({ id: layer.id, over: null, edge: null });
        }}
        onDragOver={e => onDragOver(e, layer.id)}
        onDrop={e => onDrop(e, layer)}
        onDragEnd={() => setDrag(null)}
        name={
          isRenaming ? (
            <InlineField label="Layer name" value={renaming.text} onChange={text => setRenaming({ id: layer.id, text })} onCommit={commitRename} onCancel={cancelRename} />
          ) : (
            layer.name
          )
        }
        meta={
          broken ? (
            <Status state="error" hideLabel>
              Has a problem
            </Status>
          ) : (
            (() => {
              const label = layer.mask !== 'off' ? (layer.mask === 'inverted' ? 'mask, inverted' : 'mask') : runtimeLabel(layer);
              const ms = costs?.[layer.id] ?? 0;
              // A slow layer shows its time in place of the label (the name keeps its room); the label is in the tooltip.
              return ms > COST_BADGE_MS ? (
                <span data-cost title={`${label}: takes about ${formatCost(ms)} per frame, which slows playback`}>
                  {formatCost(ms)}
                </span>
              ) : (
                label
              );
            })()
          )
        }
        actions={
          <>
            <IconButton
              variant="ghost"
              size="sm"
              icon="delete"
              label={`Delete ${layer.name}`}
              disabled={layer.locked}
              tabIndex={-1}
              onClick={e => {
                e.stopPropagation();
                onRemove(layer.id);
              }}
            />
            <IconButton
              variant="ghost"
              size="sm"
              icon={layer.locked ? 'lock' : 'unlock'}
              label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
              pressed={layer.locked}
              tabIndex={-1}
              onClick={e => {
                e.stopPropagation();
                onToggle(layer.id, 'locked');
              }}
            />
            <IconButton
              variant="ghost"
              size="sm"
              icon={layer.visible ? 'eye' : 'eye-off'}
              label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
              pressed={!layer.visible}
              tabIndex={-1}
              onClick={e => {
                e.stopPropagation();
                onToggle(layer.id, 'visible');
              }}
            />
          </>
        }
      />
    );
  };

  return (
    <Panel label="Layers" className={className}>
      <PanelHeader>
        <PanelTitle>Layers</PanelTitle>
        <span className="text-caption tabular-nums text-fg-tertiary">{layers.length || ''}</span>
        <PanelActions>
          <IconButton variant="ghost" size="sm" icon="plus" label="Add layer" onClick={onAdd} />
        </PanelActions>
      </PanelHeader>
      <PanelBody>
        {layers.length === 0 ? (
          <EmptyState
            title="No layers yet"
            action={
              <Button size="sm" icon="plus" onClick={onAdd}>
                Add layer
              </Button>
            }
          >
            Each layer is a sketch. Start from a preset and shape it with sliders.
          </EmptyState>
        ) : (
          <List label="Layers, top first" tree>
            {shown.flatMap((layer, i) => {
              const g = groupOf(layer.group);
              // A group's header goes above its topmost layer; a folded group shows only the header.
              const header = g && shown[i - 1]?.group !== g.id ? [<GroupRow key={g.id} group={g} count={layers.filter(l => l.group === g.id).length} renaming={renaming?.id === g.id ? renaming.text : null} onRenameStart={() => setRenaming({ id: g.id, text: g.name })} onRenameChange={text => setRenaming({ id: g.id, text })} onRenameCommit={commitRename} onRenameCancel={() => setRenaming(null)} onSet={patch => onGroupSet?.(g.id, patch)} onUngroup={() => onUngroup?.(g.id)} />] : [];
              if (g?.collapsed) return header;
              return [...header, renderLayer(layer, g)];
            })}
          </List>
        )}
      </PanelBody>
      <p className="truncate px-3 pb-2 text-caption text-fg-secondary empty:hidden" role="status" title={note}>
        {note}
      </p>
    </Panel>
  );
}

/** A group's header row: fold, rename, ungroup, lock and hide its layers together. */
function GroupRow({ group, count, renaming, onRenameStart, onRenameChange, onRenameCommit, onRenameCancel, onSet, onUngroup }: { group: LayerGroup; count: number; renaming: string | null; onRenameStart: () => void; onRenameChange: (t: string) => void; onRenameCommit: () => void; onRenameCancel: () => void; onSet: (patch: Partial<Omit<LayerGroup, 'id'>>) => void; onUngroup: () => void }) {
  const fold = () => onSet({ collapsed: !group.collapsed });
  return (
    <ListRow
      data-group={group.id}
      selected={false}
      icon="group"
      aria-expanded={!group.collapsed}
      title={`${group.name}, a group of ${count} ${count === 1 ? 'layer' : 'layers'}`}
      dimmed={!group.visible}
      onClick={fold}
      onDoubleClick={onRenameStart}
      onKeyDown={e => {
        if (renaming !== null) return;
        if (e.key === 'ArrowRight' && group.collapsed) onSet({ collapsed: false });
        else if (e.key === 'ArrowLeft' && !group.collapsed) onSet({ collapsed: true });
        else if (e.key === 'F2' || e.key === 'Enter') onRenameStart();
        else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') onUngroup();
        else return;
        e.preventDefault();
      }}
      name={renaming !== null ? <InlineField label="Group name" value={renaming} onChange={onRenameChange} onCommit={onRenameCommit} onCancel={onRenameCancel} /> : group.name}
      meta={
        <span className="flex items-center gap-1">
          {count}
          <span className="layer-group__fold" data-open={!group.collapsed || undefined}>
            <Icon name="chevron-right" size="sm" />
          </span>
        </span>
      }
      actions={
        <>
          <IconButton
            variant="ghost"
            size="sm"
            icon="layers"
            label={`Ungroup ${group.name} (Ctrl+Shift+G)`}
            disabled={group.locked}
            tabIndex={-1}
            onClick={e => {
              e.stopPropagation();
              onUngroup();
            }}
          />
          <IconButton
            variant="ghost"
            size="sm"
            icon={group.locked ? 'lock' : 'unlock'}
            label={group.locked ? `Unlock ${group.name}` : `Lock ${group.name}`}
            pressed={group.locked}
            tabIndex={-1}
            onClick={e => {
              e.stopPropagation();
              onSet({ locked: !group.locked });
            }}
          />
          <IconButton
            variant="ghost"
            size="sm"
            icon={group.visible ? 'eye' : 'eye-off'}
            label={group.visible ? `Hide ${group.name}` : `Show ${group.name}`}
            pressed={!group.visible}
            tabIndex={-1}
            onClick={e => {
              e.stopPropagation();
              onSet({ visible: !group.visible });
            }}
          />
        </>
      }
    />
  );
}

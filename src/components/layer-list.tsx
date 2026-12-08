import { useState, type DragEvent, type KeyboardEvent } from 'react';
import { IconButton } from '@/design-system/components/button';
import { EmptyState } from '@/design-system/components/feedback';
import { List, ListRow, type DropEdge } from '@/design-system/components/list';
import { Panel, PanelActions, PanelBody, PanelHeader, PanelTitle } from '@/design-system/components/panel';
import type { Layer } from '@/lib/document';
import type { SketchStatus } from '@/lib/sketch-types';

export interface LayerListProps {
  /** Bottom to top, as the document stores them. Shown top first. */
  layers: readonly Layer[];
  selectedId: string | null;
  statuses: Readonly<Record<string, SketchStatus>>;
  onSelect: (id: string) => void;
  onRename: (id: string, name: string) => void;
  /** Move to an index in the bottom-to-top order. */
  onMove: (id: string, to: number) => void;
  onToggle: (id: string, field: 'visible' | 'locked') => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
  className?: string;
}

/** Row meta: the runtime, with the p5 major version when it is not the current one. */
const runtimeLabel = (l: Layer) => (l.runtime === 'canvas' ? 'canvas' : l.p5 === '1' ? 'p5 1' : 'p5');

/** The Layers panel. Drag, or Alt+Up and Alt+Down, to reorder; F2 or Enter renames; Delete removes. */
export function LayerList({ layers, selectedId, statuses, onSelect, onRename, onMove, onToggle, onRemove, onAdd, className }: LayerListProps) {
  const [renaming, setRenaming] = useState<{ id: string; text: string } | null>(null);
  const [drag, setDrag] = useState<{ id: string; over: string | null; edge: DropEdge } | null>(null);
  // Polite note for actions the panel refused (Delete on a locked layer).
  const [note, setNote] = useState('');
  const focusRow = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-layer="${id}"]`)?.focus());
  const shown = [...layers].reverse();
  const indexOf = (id: string) => layers.findIndex(l => l.id === id);

  const commitRename = () => {
    if (!renaming) return;
    onRename(renaming.id, renaming.text);
    focusRow(renaming.id); // keyboard work continues on the row, not lost to the page
    setRenaming(null);
  };
  const cancelRename = () => {
    if (!renaming) return;
    focusRow(renaming.id);
    setRenaming(null);
  };

  const onRowKey = (e: KeyboardEvent<HTMLDivElement>, layer: Layer) => {
    if (renaming) return;
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      // Up in the list is up the stack: a higher index.
      onMove(layer.id, indexOf(layer.id) + (e.key === 'ArrowUp' ? 1 : -1));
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

  const onDrop = (e: DragEvent<HTMLDivElement>, target: Layer) => {
    e.preventDefault();
    if (!drag || drag.id === target.id) return setDrag(null);
    const from = indexOf(drag.id);
    let to = indexOf(target.id);
    // "before" in the list means above the target: one higher in bottom-to-top order.
    if (drag.edge === 'before') to += 1;
    if (from < to) to -= 1;
    onMove(drag.id, to);
    setDrag(null);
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
          <EmptyState title="No layers yet">Each layer is a sketch. Add one from a preset and shape it with sliders.</EmptyState>
        ) : (
          <List label="Layers, top first">
            {shown.map(layer => {
              const status = statuses[layer.id];
              const broken = status?.kind === 'error' || status?.kind === 'hung';
              const isRenaming = renaming?.id === layer.id;
              return (
                <ListRow
                  key={layer.id}
                  data-layer={layer.id}
                  selected={layer.id === selectedId}
                  icon="sketch"
                  title={layer.name}
                  dimmed={!layer.visible}
                  draggable={!isRenaming}
                  drop={drag?.over === layer.id && drag.id !== layer.id ? drag.edge : null}
                  onClick={() => onSelect(layer.id)}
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
                      <input
                        className="w-full min-w-0 border border-line-selected bg-control-rest px-1 text-ui text-fg-primary outline-none"
                        aria-label="Layer name"
                        autoFocus
                        maxLength={120}
                        value={renaming.text}
                        onChange={e => setRenaming({ id: layer.id, text: e.target.value })}
                        onFocus={e => e.currentTarget.select()}
                        onBlur={commitRename}
                        onClick={e => e.stopPropagation()}
                        onKeyDown={e => {
                          e.stopPropagation();
                          if (e.key === 'Enter') commitRename();
                          if (e.key === 'Escape') cancelRename();
                        }}
                      />
                    ) : (
                      layer.name
                    )
                  }
                  meta={
                    broken ? (
                      <span className="status" data-state="error">
                        <span className="status__mark" aria-hidden="true" />
                        <span className="visually-hidden">Has a problem</span>
                      </span>
                    ) : (
                      runtimeLabel(layer)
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

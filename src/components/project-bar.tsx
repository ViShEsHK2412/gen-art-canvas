import { InlineField } from '@/design-system/components/inline-field';
import { useState } from 'react';
import { Button } from '@/design-system/components/button';

export interface ProjectNote {
  tone: 'info' | 'error';
  text: string;
}

export interface ProjectBarProps {
  name: string;
  /** The folder it was saved to or opened from, if any. */
  folder: string | null;
  dirty: boolean;
  canUseFolders: boolean;
  onRename: (name: string) => void;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
}

/**
 * The project's name (click to rename), whether its changes are saved to a folder, and the file
 * actions. Changes are always autosaved in the browser; "Not saved to a folder" means only there.
 */
export function ProjectBar({ name, folder, dirty, canUseFolders, onRename, onNew, onOpen, onSave, onSaveAs }: ProjectBarProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const commit = () => {
    const v = (editing ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (v) onRename(v);
    setEditing(null);
  };
  const state = !folder ? (canUseFolders ? 'Not saved to a folder' : 'Autosaved in this browser') : dirty ? 'Unsaved changes' : 'Saved';
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-1">
      {editing !== null ? (
        <InlineField className="w-48" size="toolbar" label="Project name" maxLength={80} value={editing} onChange={setEditing} onCommit={commit} onCancel={() => setEditing(null)} />
      ) : (
        <Button variant="ghost" size="sm" className="max-w-56" onClick={() => setEditing(name)} aria-label={`Project ${name}. Rename`}>
          <span className="block max-w-48 truncate" title={name}>
            {name}
          </span>
        </Button>
      )}
      <span className="shrink-0 px-1 text-caption whitespace-nowrap text-fg-tertiary" title={folder ? `Folder: ${folder}` : undefined}>
        {state}
      </span>
      <Button variant="ghost" size="sm" onClick={onNew}>
        New
      </Button>
      <Button variant="ghost" size="sm" onClick={onOpen}>
        Open
      </Button>
      <Button variant={dirty || !folder ? 'secondary' : 'ghost'} size="sm" onClick={onSave}>
        Save
      </Button>
      {folder && (
        <Button variant="ghost" size="sm" onClick={onSaveAs}>
          Save as
        </Button>
      )}
    </div>
  );
}

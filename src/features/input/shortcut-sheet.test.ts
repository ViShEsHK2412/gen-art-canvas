import { describe, expect, it } from 'vitest';
import type { Command } from './commands';
import { shortcutGroups } from './shortcut-sheet';

const cmd = (id: string, group: string, more: Partial<Command> = {}): Command => ({ id, label: id, group, run: () => {}, ...more });

describe('shortcut sheet (2.19)', () => {
  it('lists only commands with a key, grouped in the order sections first appear', () => {
    const groups = shortcutGroups([
      cmd('undo', 'Edit', { keys: ['$mod+KeyZ'] }),
      cmd('history', 'Edit'),
      cmd('rect', 'Tools', { keys: ['KeyR'] }),
      cmd('play', 'Playback', { shownKeys: ['Space'] }),
      cmd('redo', 'Edit', { keys: ['$mod+Shift+KeyZ', '$mod+KeyY'] }),
    ]);
    expect(groups.map(([g, cs]) => [g, cs.map(c => c.id)])).toEqual([
      ['Edit', ['undo', 'redo']],
      ['Tools', ['rect']],
      ['Playback', ['play']],
    ]);
  });
});

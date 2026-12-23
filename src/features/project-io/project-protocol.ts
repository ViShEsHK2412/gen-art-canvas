// What the page and the project worker say to each other (1.20).
import type { PatchEvent } from '@/features/document/store';
import type { Opened } from './project-load';

/** Names a document the worker opened, so the page can hand it back without sending it. */
export type Token = number;

/** The store's patch events, with a load of a document the worker opened sent by its token. */
export type FeedEvent = PatchEvent | { docVersion: number; adopt: Token };

export type OpenedHere = Opened & { token: Token };

export interface ProjectApi {
  /** The last autosave (an old one migrated once), or null. */
  boot(): Promise<OpenedHere | null>;
  openFolder(dir: FileSystemDirectoryHandle): Promise<OpenedHere>;
  openFile(file: File): Promise<OpenedHere>;
  /** A project file's text (the test hook's open). */
  openRaw(text: string): Promise<OpenedHere>;
  feed(events: FeedEvent[]): void;
  /** Writes the worker's copy of the document; false when it has none yet. */
  autosave(name: string): Promise<boolean>;
}

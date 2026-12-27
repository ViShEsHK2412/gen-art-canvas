/** The test hooks the app puts on window.__gac in dev and perf builds (src/lib/dev-hook.ts). */
export interface GacLayer {
  id: string;
  name: string;
  visible: boolean;
  runnable: string;
  seed: number;
  locked: boolean;
  transform?: { x: number; y: number; scale: number; rotation: number };
}

type GacParam = { value: unknown; main: { kind: string } };
/** A v2 object as the tests read it: its transform and, for a live shape, its source Params. */
export interface GacObject {
  id: string;
  name: string;
  kind: string;
  transform: Record<string, GacParam | number>;
  source?: { kind: string; params?: Record<string, GacParam> };
  style?: { items: { type: string; on: boolean; paint?: { color?: GacParam } }[] };
}

export type GacTool = 'select' | 'hand' | 'zoom' | 'rect' | 'ellipse' | 'polygon' | 'star';

export interface Gac {
  store: {
    getState(): { layers: GacLayer[]; selectedId: string | null; selection: string[] };
    dispatch(action: { type: string; [k: string]: unknown }): void;
    getHistory(): { canUndo: boolean; canRedo: boolean; revision: number };
    undo(): void;
    /** The v2 store underneath (Phase 1): its patch events, one per applied change. */
    doc: { onPatches(fn: (e: unknown) => void): () => void; getHistory(): { entries: { label: string }[]; index: number }; jumpTo(index: number): void; getState(): { doc: { guides: { id: string; axis: 'x' | 'y'; at: number }[]; root: string[]; objects: Record<string, GacObject> }; session: { selection: string[] } } };
  };
  transport: { play(): void; pause(): void; seek(frame: number): void; getState(): { playing: boolean; frame: number; fps: number } };
  snapshot(): { statuses: Record<string, { kind: string }>; hosts: Map<string, unknown>; refining: Set<string> };
  readComposite(): { png: string; zoom: number; width: number; height: number; artboard: { width: number; height: number }; whole: boolean } | null;
  viewFlags: { mipmaps: boolean };
  readScreenPixel(x: number, y: number): number[];
  glContext: { lose(): void; restore(): void; lost(): boolean };
  loseLayerContext(id: string): void;
  layerStarts(id: string): number;
  /** The transform handles as last laid out on screen (CSS px), or null when none show (1.15). */
  handles(): { dpr: number; box: [number, number][]; corners: { x: number; y: number; size: number }[]; knob: { x: number; y: number; r: number }; anchor: [number, number]; locked: boolean } | null;
  hudCost: { percentile(p: number): number; clear(): void; length: number };
  hudRenders: { count: number };
  thumbnails: { renders: number; hits: number };
  prefetch: { requested?: number; started?: number };
  snapshots: { count(): number; alive(): number; clear(): void; gpuTextures(): number; leakedGpu(): number };
  /** The Select tool's entered group and hover outline (2.8). */
  select: { entered: string | null; hover: string | null };
  /** The active canvas tool (2.7). */
  tools: { get(): GacTool; set(id: GacTool): void };
  camera: { get(): { x: number; y: number; k: number }; set(t: { x: number; y: number; k: number }): void; subscribe(fn: (t: { x: number; y: number; k: number }) => void): () => void };
  openProject(raw: unknown): Promise<void>;
  /** Loads the Flow lines example as a new project (a first open is empty since 2.19). */
  loadStarter(): void;
  commands: { registry: { list(): { id: string; label: string; group: string }[] } };
  exportFile(format: string, settings: Record<string, unknown>): Promise<string>;
  exportWorkers(): Promise<number>;
  exportSvg(width: number, height: number): Promise<string>;
  exportHtml(width: number, height: number): Promise<string>;
  firstVideoFrame(url: string): Promise<string>;
  perf: {
    contexts: { live(kind?: string): number; peak(): number; lostCount(): number };
    frameStats(): { fps: number; p95: number };
    frameDeltas: { percentile(p: number): number; clear(): void; length: number };
    frameWork: { percentile(p: number): number; clear(): void; length: number };
    owned: { bytes: number };
    commits: Record<string, number>;
    autosaveMs: { mean(): number; percentile(p: number): number; length: number };
    scrubWork: { percentile(p: number): number; clear(): void; length: number };
  };
}

declare global {
  interface Window {
    __gac: Gac;
  }
}

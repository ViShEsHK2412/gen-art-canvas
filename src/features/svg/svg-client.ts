// The main thread's way to the SVG writer worker (2.18): one worker per export, closed after.
import type { DocumentV2 } from '@/features/document/types';
import type { SvgDocumentRequest, WriteSvgDocument } from '@/lib/render-types';
import type { WriteSvgResult } from './write';

export type SvgRequest = SvgDocumentRequest & { doc: DocumentV2 };

export type SvgResponse = ({ ok: true } & WriteSvgResult) | { ok: false; message: string };

export const writeDocumentSvg: WriteSvgDocument = (request, signal) => {
  const worker = new Worker(new URL('./svg.worker.ts', import.meta.url), { type: 'module', name: 'svg writer' });
  return new Promise<WriteSvgResult>((resolve, reject) => {
    const stop = () => {
      worker.terminate();
      signal?.removeEventListener('abort', cancel);
    };
    const cancel = () => {
      stop();
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    signal?.addEventListener('abort', cancel);
    worker.onmessage = (e: MessageEvent<SvgResponse>) => {
      stop();
      const r = e.data;
      if (r.ok) resolve({ svg: r.svg, elements: r.elements, notes: r.notes });
      else reject(new Error(r.message));
    };
    worker.onerror = e => {
      stop();
      reject(new Error(e.message || 'The SVG writer stopped.'));
    };
    worker.postMessage(request);
  });
};

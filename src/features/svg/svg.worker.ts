/// <reference lib="webworker" />
// Writes the document SVG (2.18) off the main thread.
import type { SvgRequest, SvgResponse } from './svg-client';
import { documentSvg } from './document-svg';

const post = (m: SvgResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = async (e: MessageEvent<SvgRequest>) => {
  try {
    post({ ok: true, ...(await documentSvg(e.data)) });
  } catch (err) {
    post({ ok: false, message: err instanceof Error ? err.message : String(err) });
  }
};

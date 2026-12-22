// The evaluator worker (1.14): a module worker that runs the evaluator off the main thread. Comlink
// carries the calls; results go back with their bitmaps and typed arrays transferred.
import * as Comlink from 'comlink';
import type { EvalRequest, EvaluatorApi } from './protocol';
import { EvaluatorService, transferablesOf } from './service';

const service = new EvaluatorService();

const api: EvaluatorApi = {
  open: (snap, o) => service.open(snap, o),
  patch: b => service.patch(b),
  supersede: gen => service.supersede(gen),
  async evaluate(r: EvalRequest) {
    const result = await service.evaluate(r);
    return Comlink.transfer(result, transferablesOf(result));
  },
};

Comlink.expose(api);

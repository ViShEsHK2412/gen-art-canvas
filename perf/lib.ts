import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { expect, type CDPSession, type Page } from '@playwright/test';
import '../e2e/gac';

/** Speed-test helpers: Chrome DevTools Protocol access, measurement recording and baselines. */

const BASELINES = 'perf/baselines.json';
const RESULTS = 'perf/results';
const UPDATE = process.env.PERF_UPDATE === '1';
/** A value over its baseline by more than this fails (AB §10). */
const REGRESSION = 1.2;
/** On CI, budgets get this much headroom (shared machines are slower). */
const CI_SLACK = process.env.CI ? 1.5 : 1;

export async function cdp(page: Page): Promise<CDPSession> {
  const s = await page.context().newCDPSession(page);
  await s.send('Performance.enable');
  return s;
}

export const throttle = (s: CDPSession, rate: number) => s.send('Emulation.setCPUThrottlingRate', { rate });

export async function heapUsed(s: CDPSession): Promise<number> {
  await s.send('HeapProfiler.collectGarbage');
  await s.send('HeapProfiler.collectGarbage');
  const { metrics } = await s.send('Performance.getMetrics');
  return metrics.find(m => m.name === 'JSHeapUsedSize')!.value;
}

/** Live dedicated workers in the page. */
export async function workerCount(page: Page): Promise<number> {
  return page.workers().length;
}

type Baselines = Record<string, number>;
const readBaselines = (): Baselines => (existsSync(BASELINES) ? (JSON.parse(readFileSync(BASELINES, 'utf8')) as Baselines) : {});

/**
 * Records a measurement (lower is better). Fails when it is past its budget, or more than 20% over
 * its committed baseline. With PERF_UPDATE=1 (npm run perf -- --update-baseline) it writes the baseline.
 */
/** The median of `n` runs: single timings on a shared machine vary by 20–50%. */
export async function median(n: number, run: (i: number) => Promise<number>): Promise<number> {
  const xs: number[] = [];
  for (let i = 0; i < n; i++) xs.push(await run(i));
  xs.sort((a, b) => a - b);
  return xs[Math.floor(xs.length / 2)]!;
}

/** Recorded for information only: no baseline check (a single long run, such as a video export). */
export function note(name: string, value: number, unit: 'ms' | 'count'): void {
  mkdirSync(RESULTS, { recursive: true });
  console.log(`[perf] ${name}: ${value.toFixed(2)} ${unit} (recorded only)`);
  writeFileSync(`${RESULTS}/${name.replace(/[^a-z0-9@.-]+/gi, '_')}.json`, JSON.stringify({ name, value, unit, at: new Date().toISOString() }));
}

export function record(metric: string, value: number, unit: 'ms' | 'MB' | '%' | 'count', budget?: number, fixedIn?: string): void {
  // The real-GPU run (perf/gpu.config.ts) keeps its own results and baselines.
  const name = process.env.PERF_GPU === '1' ? `${metric}@gpu` : metric;
  mkdirSync(RESULTS, { recursive: true });
  const line = `${name}: ${value.toFixed(unit === 'count' ? 0 : 2)} ${unit}${budget !== undefined ? ` (budget ${budget} ${unit})` : ''}`;
  console.log(`[perf] ${line}`);
  writeFileSync(`${RESULTS}/${name.replace(/[^a-z0-9@.-]+/gi, '_')}.json`, JSON.stringify({ name, value, unit, budget, at: new Date().toISOString() }));
  const baselines = readBaselines();
  if (UPDATE || baselines[name] === undefined) {
    baselines[name] = Number(value.toFixed(3));
    writeFileSync(BASELINES, `${JSON.stringify(Object.fromEntries(Object.entries(baselines).sort()), null, 2)}\n`);
  } else {
    // A floor so tiny values do not fail on noise: 5 ms, or a tenth of the budget when that is more.
    // A panel that opens in ~10 ms against 150 ms read 4–21 ms across runs (Phase 0 gate), all noise.
    const floor = unit === 'ms' ? Math.max(5, (budget ?? 0) * 0.1) : unit === 'MB' ? 0.5 : 0;
    expect.soft(value, `${name} regressed: ${value.toFixed(2)} vs baseline ${baselines[name]}`).toBeLessThanOrEqual(Math.max(baselines[name] * REGRESSION, baselines[name] + floor));
  }
  if (budget === undefined || value <= budget * CI_SLACK) return;
  // A budget whose fix the plan schedules later is recorded as a breach, not failed, until then.
  if (fixedIn) {
    console.log(`[perf] BREACH ${name}: ${value.toFixed(2)} ${unit} over the ${budget} ${unit} budget; the plan fixes it in ${fixedIn}`);
    const file = `${RESULTS}/breaches.json`;
    const all = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>) : {};
    all[name] = { value, unit, budget, fixedIn };
    writeFileSync(file, JSON.stringify(all, null, 2));
    return;
  }
  expect.soft(value, `${name} is over budget`).toBeLessThanOrEqual(budget * CI_SLACK);
}

export async function waitForHooks(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const g = (window as unknown as { __gac?: Record<string, unknown> }).__gac;
    return !!g?.store && !!g.openProject && !!g.readComposite;
  });
}

/** Waits until every layer of the open document has drawn its first picture (none booting). */
export async function waitForPictures(page: Page, timeout = 120_000): Promise<void> {
  await page.waitForFunction(
    () => {
      const g = window.__gac;
      const want = g.store.getState().layers.filter(l => l.visible && l.runnable);
      const st = g.snapshot().statuses;
      return want.every(l => st[l.id] && st[l.id]!.kind !== 'booting');
    },
    undefined,
    { timeout, polling: 'raf' },
  );
}

export const loadDoc = (name: 's' | 'm' | 'l') => JSON.parse(readFileSync(`tests/fixtures/reference-docs/${name}.json`, 'utf8')) as unknown;

/**
 * Resolves once 30 display frames in a row each took under 20 ms. Paused sketch layers can still be
 * delivering their last pictures after opening (frames of up to a second on L): what follows is
 * measured, not the end of opening.
 */
export async function waitForCalm(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>(resolve => {
        let calm = 0, last = 0;
        const tick = (now: number) => {
          calm = last && now - last < 20 ? calm + 1 : 0;
          last = now;
          if (calm >= 30) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

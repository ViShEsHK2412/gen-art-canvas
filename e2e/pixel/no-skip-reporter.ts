import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';

// Pixel tests must run: a skipped pixel test fails the whole run (README §3, "fails if skipped").
export default class NoSkipReporter implements Reporter {
  private skipped: string[] = [];

  onTestEnd(test: TestCase, result: TestResult): void {
    if (result.status === 'skipped' && test.parent.project()?.name === 'pixel') this.skipped.push(test.title);
  }

  async onEnd(): Promise<{ status?: FullResult['status'] } | undefined> {
    if (!this.skipped.length) return undefined;
    console.error(`Pixel tests were skipped, which fails the run: ${this.skipped.join(', ')}`);
    return { status: 'failed' };
  }
}

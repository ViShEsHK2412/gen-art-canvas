import { describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { layerFromPreset } from '@/lib/document';
import { PRESETS } from '@/lib/presets';
import { repeatCheck, type RepeatRow } from './repeat-check';

/**
 * Every preset must repeat exactly: same picture however its frame is reached. Presets that do not yet
 * are listed here with the check that fails; step 0.16 fixes them and empties this list.
 */
const KNOWN_FAILURES: Record<string, ReadonlyArray<'seek' | 'fresh' | 'changeBack' | 'error'>> = {
  // Keep state built from earlier values (a flock, bodies, particles, chains) across a redraw.
  'geo-boids': ['changeBack'],
  'falling-bodies': ['changeBack'],
  'flow-field': ['changeBack'],
  'swinging-chains': ['changeBack'],
  // Changing Count rebuilds the particles and destroys a texture the container still uses.
  'pixi-swarm': ['error'],
};

const CHECKS = ['seek', 'fresh', 'changeBack'] as const;
const failing = (rows: RepeatRow[], check: (typeof CHECKS)[number]) =>
  rows.filter(r => (check === 'changeBack' ? r.changeBack !== r.redraw : r[check] !== r.sequential)).map(r => r.frame);

// Stipple and Contours take 3–5 minutes each on SwiftShader.
describe('presets repeat exactly', { timeout: 420_000 }, () => {
  const report: string[] = [];

  for (const preset of PRESETS) {
    it(preset.id, async () => {
      let rows: RepeatRow[];
      try {
        rows = await repeatCheck(layerFromPreset(preset, [], 4127));
      } catch (e) {
        // A sketch that crashes under the check (for example on changed values) is a result too.
        const message = (e as Error).message.replace(/\s+/g, ' ');
        report.push(`| ${preset.name} | \`${preset.id}\` | error: ${message} | | |`);
        const known = KNOWN_FAILURES[preset.id]?.includes('error') ?? false;
        expect.soft(true, `${preset.id}: error: ${message}`).toBe(known);
        return;
      }
      const cells = CHECKS.map(c => {
        const bad = failing(rows, c);
        return bad.length ? `fail (frames ${bad.join(', ')})` : 'pass';
      });
      report.push(`| ${preset.name} | \`${preset.id}\` | ${cells.join(' | ')} |`);
      for (const c of CHECKS) {
        const known = KNOWN_FAILURES[preset.id]?.includes(c) ?? false;
        expect.soft(failing(rows, c).length > 0, `${preset.id}: ${c}${known ? ' (listed as known, but now passes: remove it from KNOWN_FAILURES)' : ''}`).toBe(known);
      }
    });
  }

  it('writes the report', async () => {
    await commands.writeFile(
      'tests/reports/repeat-baseline.md',
      [
        '# Repeat baseline',
        '',
        'Written by `src/features/sketch-host/repeat.slow.browser.test.ts` (seed 4127, frames 0, 1, 30, 90, density 1).',
        '',
        '- **seek**: jumping ahead in batches (preview after a seek, and export) gives the same picture as stepping one frame at a time.',
        '- **fresh**: a new worker drawing only that frame gives the same picture.',
        '- **changeBack**: at the frame, redrawing with other values and then the original ones gives the original picture.',
        '',
        '| Preset | id | seek | fresh | changeBack |',
        '|---|---|---|---|---|',
        ...report.sort(),
        '',
      ].join('\n'),
    );
  });
});

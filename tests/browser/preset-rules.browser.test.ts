import { describe, expect, it } from 'vitest';
import { frameHashes, redrawMs } from '@/features/sketch-host/repeat-check';
import { layerFromPreset } from '@/lib/document';
import { PRESET_SEED, PRESETS } from '@/lib/presets';
import { FPS } from '@/lib/sketch-types';
import { EVOLVING, LOOP_VALUES, REBUILT_PRESETS } from '../rebuilt-presets';

/** The preset rules (phase-0.md, steps 0.16–0.23), checked for every rebuilt preset. */
const loopOf = (code: string) => Number(/export const loop\s*=\s*([\d.]+)/.exec(code)?.[1] ?? 0);

describe('rebuilt presets follow the preset rules', () => {
  for (const id of REBUILT_PRESETS) {
    const preset = PRESETS.find(p => p.id === id)!;
    const layer = () => layerFromPreset(preset, [], PRESET_SEED);

    it(`${id}: palette, margin and no fixed colours`, () => {
      const l = layer();
      expect(l.params.some(p => p.kind === 'palette'), 'a palette setting').toBe(true);
      const margin = l.params.find(p => p.key === 'margin');
      expect(margin?.kind, 'a margin setting').toBe('number');
      expect(margin!.value as number).toBeGreaterThanOrEqual(0.06);
      expect(margin!.value as number).toBeLessThanOrEqual(0.1);
      expect(preset.code, 'background and ink come from the palette').not.toMatch(/#070707|#f5f5f5/i);
    });

    it(`${id}: a full first frame in under 300 ms at 1080²`, { timeout: 60_000 }, async () => {
      const l = layer();
      const m = l.values.margin as number;
      // Each margin change rebuilds everything, as a first frame does.
      const ms = await redrawMs(l, [m + 0.01, m + 0.02, m - 0.01].map(margin => ({ ...l.values, margin })));
      console.log(`[preset rules] ${id} first frame ${ms.toFixed(0)} ms`);
      expect(ms).toBeLessThan(300);
    });

    it(`${id}: complete at frame 0, loops back to it, or seeks as it plays`, { timeout: 180_000 }, async () => {
      const loop = loopOf(preset.code);
      const l = layer();
      const far = EVOLVING[id];
      if (far) {
        // Played in steps of 5 frames, against two straight jumps from frame 0.
        const played = await frameHashes(l, Array.from({ length: far / 5 + 1 }, (_, i) => i * 5));
        const jumped = await frameHashes(l, [0, 100, far]);
        expect(played[20], 'it moves').not.toBe(played[0]);
        expect(jumped, `frames 0, 100 and ${far} are the same jumped to as played`).toEqual([played[0], played[20], played[far / 5]]);
      } else if (loop > 0) {
        const moving = { ...l, values: { ...l.values, ...LOOP_VALUES[id] } };
        const [a, b, end] = await frameHashes(moving, [0, Math.round((loop * FPS) / 2), loop * FPS]);
        expect(b, 'it moves').not.toBe(a);
        expect(end, `frame ${loop * FPS} (${loop} s) is frame 0 again`).toBe(a);
      } else {
        const [a, b] = await frameHashes(l, [0, 60]);
        expect(b, 'a still preset shows its whole picture at frame 0').toBe(a);
      }
    });

    it(`${id}: the seed changes the picture`, { timeout: 60_000 }, async () => {
      const [a] = await frameHashes(layerFromPreset(preset, [], PRESET_SEED), [0]);
      const [b] = await frameHashes(layerFromPreset(preset, [], PRESET_SEED + 1), [0]);
      expect(b).not.toBe(a);
    });
  }
});

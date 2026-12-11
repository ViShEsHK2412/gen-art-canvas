import { describe, expect, it } from 'vitest';
import { checkSupport, FORMATS, isAnimated, isVideo, RATES, sampleFrames } from './encode';

describe('export formats', () => {
  it('lists the 7 formats', () => {
    expect(FORMATS.map(f => f.value)).toEqual(['mp4', 'webm', 'gif', 'png', 'png-sequence', 'svg', 'html']);
  });

  it('knows which are video and which are animated', () => {
    expect(FORMATS.filter(f => isVideo(f.value)).map(f => f.value)).toEqual(['mp4', 'webm']);
    expect(FORMATS.filter(f => !isAnimated(f.value)).map(f => f.value)).toEqual(['png', 'svg', 'html']);
  });

  it('only offers frame rates that divide 60', () => {
    for (const r of [...RATES.video, ...RATES.gif]) expect(60 % r).toBe(0);
  });
});

describe('sampleFrames', () => {
  it('takes every document frame at 60 fps and every third at 20 fps', () => {
    expect(sampleFrames(0, 5, 60)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(sampleFrames(0, 9, 20)).toEqual([0, 3, 6, 9]);
  });

  it('includes the start even when the range is one frame', () => {
    expect(sampleFrames(7, 7, 30)).toEqual([7]);
  });
});

describe('checkSupport', () => {
  it('needs nothing for still formats', async () => {
    expect(await checkSupport('png', 100, 100, 'high')).toBeNull();
  });

  it('explains when the browser has no WebCodecs', async () => {
    expect(await checkSupport('mp4', 100, 100, 'high')).toContain('no WebCodecs');
  });
});

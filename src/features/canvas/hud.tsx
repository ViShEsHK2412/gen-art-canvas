import { memo, useEffect, useRef } from 'react';
import { Ring } from '@/lib/perf';
import { hudLines, type HudInput } from './hud-format';

/** How often the HUD text is refreshed: often enough to read, rare enough to cost nothing. */
const HZ = 4;
/** Each refresh's cost (gathering plus DOM writes), ms: the speed test reads it. */
export const hudCost = new Ring(60);
/** Times the HUD has rendered through React (tests check it stays put while it updates). */
export const hudRenders = { count: 0 };

/**
 * Live speed and pixel facts, top-left on the canvas. The text is written straight into the DOM four
 * times a second; React renders it once, when it is shown. Never exported, never interactive.
 */
export const Hud = memo(function Hud({ read }: { read: () => HudInput }) {
  const list = useRef<HTMLDListElement>(null);
  useEffect(() => {
    hudRenders.count++;
  });
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const tick = () => {
      const t0 = performance.now();
      const lines = hudLines(read());
      // Build once, then only change text and the warning flag.
      if (el.children.length !== lines.length * 2) {
        el.replaceChildren(...lines.flatMap(() => [document.createElement('dt'), document.createElement('dd')]));
      }
      lines.forEach((l, i) => {
        const dt = el.children[i * 2] as HTMLElement;
        const dd = el.children[i * 2 + 1] as HTMLElement;
        if (dt.textContent !== l.label) dt.textContent = l.label;
        if (dd.textContent !== l.value) dd.textContent = l.value;
        if (dd.title !== l.value) dd.title = l.value;
        dd.toggleAttribute('data-warn', !!l.warn);
      });
      hudCost.push(performance.now() - t0);
    };
    tick();
    const id = setInterval(tick, 1000 / HZ);
    return () => clearInterval(id);
  }, [read]);
  return (
    <div className="hud" aria-hidden="true">
      <dl ref={list} className="hud__list" />
    </div>
  );
});

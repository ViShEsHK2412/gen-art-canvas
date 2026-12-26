// Distance pills (2.11): a small label at the middle of each distance mark, in canvas px, as DOM over
// the canvas like the angle pill. The value is art px, rounded to two places and shown without zeros.
export interface DistancePills {
  show(marks: readonly { from: readonly [number, number]; to: readonly [number, number]; value: number }[]): void;
  destroy(): void;
}

export const formatDistance = (v: number) => String(Number(v.toFixed(2)));

export function createDistancePills(host: HTMLElement): DistancePills {
  const pills: HTMLDivElement[] = [];
  return {
    show(marks) {
      while (pills.length < marks.length) {
        const p = document.createElement('div');
        p.className = 'distance-pill';
        host.appendChild(p);
        pills.push(p);
      }
      pills.forEach((p, i) => {
        const m = marks[i];
        p.hidden = !m;
        if (!m) return;
        p.textContent = formatDistance(m.value);
        const x = (m.from[0] + m.to[0]) / 2, y = (m.from[1] + m.to[1]) / 2;
        p.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
      });
    },
    destroy() {
      for (const p of pills) p.remove();
      pills.length = 0;
    },
  };
}

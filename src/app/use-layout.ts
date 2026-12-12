import { useEffect, useState, useSyncExternalStore } from 'react';

export interface PanelSizes {
  left: number;
  right: number;
  bottom: number;
}

/** Each panel's size when shown: what a toggle or a reset gives it. */
export const OPEN_SIZES: PanelSizes = { left: 248, right: 280, bottom: 240 };
/** A fresh start: the code and timeline panel closed, so the canvas gets the room (19 §3.4). */
export const DEFAULT_SIZES: PanelSizes = { ...OPEN_SIZES, bottom: 0 };
const CLOSED: PanelSizes = { left: 0, right: 0, bottom: 0 };
export const LIMITS: Record<keyof PanelSizes, { min: number; max: number }> = {
  left: { min: 200, max: 480 },
  right: { min: 240, max: 560 },
  bottom: { min: 120, max: 720 },
};

const KEY = 'gen-art-canvas.layout.v1';

/** The viewport never gets smaller than this, whatever the panels ask for. */
export const VIEWPORT_MIN = { width: 320, height: 200 };
/** Toolbar (40) + footer (24) + the 1px seams. */
const CHROME_HEIGHT = 40 + 24 + 2;

const subscribeResize = (fn: () => void) => {
  window.addEventListener('resize', fn);
  return () => window.removeEventListener('resize', fn);
};
const windowSize = () => `${window.innerWidth}x${window.innerHeight}`;

function load(): PanelSizes {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<PanelSizes> | null;
    if (!raw) return DEFAULT_SIZES;
    const clean = (k: keyof PanelSizes) => {
      const v = Number(raw[k]);
      return v === 0 ? 0 : Number.isFinite(v) ? Math.min(LIMITS[k].max, Math.max(LIMITS[k].min, v)) : DEFAULT_SIZES[k];
    };
    return { left: clean('left'), right: clean('right'), bottom: clean('bottom') };
  } catch {
    return DEFAULT_SIZES;
  }
}

/** Panel sizes in px (0 = collapsed), kept between sessions. */
export function useLayout() {
  const [sizes, setSizes] = useState<PanelSizes>(load);
  // The size each panel returns to when shown again from the toolbar.
  const [last, setLast] = useState<PanelSizes>(() => ({ ...OPEN_SIZES, ...Object.fromEntries(Object.entries(load()).filter(([, v]) => v > 0)) }));
  // Focus mode (Ctrl+\): every panel hidden, the stored sizes untouched. Not kept between sessions.
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(sizes));
  }, [sizes]);

  const set = (k: keyof PanelSizes, v: number) => {
    setSizes(s => ({ ...s, [k]: v }));
    if (v > 0) setLast(l => ({ ...l, [k]: v }));
  };
  const reset = (k: keyof PanelSizes) => set(k, OPEN_SIZES[k]);
  // In focus mode, showing a panel leaves focus mode with that panel shown.
  const toggle = (k: keyof PanelSizes) => {
    if (focus) {
      setFocus(false);
      if (sizes[k] === 0) set(k, last[k]);
    } else set(k, sizes[k] > 0 ? 0 : last[k]);
  };
  const toggleFocus = () => setFocus(f => !f);

  // What actually fits this window: side panels and the code panel give way so the viewport keeps
  // at least VIEWPORT_MIN. Stored sizes are kept, so a bigger window gives the room back.
  const [w, h] = useSyncExternalStore(subscribeResize, windowSize).split('x').map(Number) as [number, number];
  const sideRoom = Math.max(0, w - VIEWPORT_MIN.width - 2);
  let left = sizes.left;
  let right = sizes.right;
  if (left + right > sideRoom) {
    const scale = sideRoom / (left + right);
    left = Math.floor(left * scale);
    right = Math.floor(right * scale);
    // Too narrow to be usable: collapse instead, inspector first, and give its room back.
    if (right > 0 && right < LIMITS.right.min) {
      right = 0;
      left = Math.min(sizes.left, sideRoom);
    }
    if (left > 0 && left < LIMITS.left.min) left = 0;
  }
  const bottom = Math.min(sizes.bottom, Math.max(0, h - CHROME_HEIGHT - VIEWPORT_MIN.height));
  const fitted: PanelSizes = focus ? CLOSED : { left, right, bottom };
  const max: PanelSizes = {
    left: Math.max(0, Math.min(LIMITS.left.max, sideRoom - right)),
    right: Math.max(0, Math.min(LIMITS.right.max, sideRoom - left)),
    bottom: Math.max(0, Math.min(LIMITS.bottom.max, h - CHROME_HEIGHT - VIEWPORT_MIN.height)),
  };
  return { sizes: fitted, max, set, reset, toggle, focus, toggleFocus };
}

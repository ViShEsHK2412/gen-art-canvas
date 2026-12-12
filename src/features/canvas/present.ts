/** How long the pointer must rest before the cursor and the transport hide in Present mode. */
export const IDLE_MS = 2000;

/** fullscreen: the canvas fills the screen. window: fullscreen was refused, so it fills the window. */
export type PresentMode = 'fullscreen' | 'window';

/** Asks for fullscreen; a refusal (no permission, an iframe, an old browser) falls back to the window. */
export async function requestPresent(el: HTMLElement): Promise<PresentMode> {
  if (typeof el.requestFullscreen !== 'function') return 'window';
  try {
    await el.requestFullscreen({ navigationUI: 'hide' });
    return document.fullscreenElement === el ? 'fullscreen' : 'window';
  } catch {
    return 'window';
  }
}

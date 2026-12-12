import { useEffect, useState } from 'react';
import { IconButton } from '@/design-system/components/button';
import { IDLE_MS } from './present';

/**
 * Present mode's only controls: play or pause, a new seed, and exit. Shown when the pointer moves and
 * hidden with the cursor after it rests for 2 s (kept while the pointer is over them). `demo` pins a
 * state for the state page.
 */
export function PresentTransport({ root, playing, onTogglePlay, onReseed, onExit, demo }: { root: HTMLElement | null; playing: boolean; onTogglePlay?: () => void; onReseed?: () => void; onExit: () => void; demo?: 'idle' | 'moved' }) {
  const [shown, setShown] = useState(demo === 'moved');
  useEffect(() => {
    if (!root) return;
    if (demo) {
      root.toggleAttribute('data-idle', demo === 'idle');
      return () => root.removeAttribute('data-idle');
    }
    let timer = 0;
    const rest = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (root.querySelector('.present-transport:hover, .present-transport:focus-within')) return rest();
        setShown(false);
        root.setAttribute('data-idle', '');
      }, IDLE_MS);
    };
    const wake = () => {
      setShown(true);
      root.removeAttribute('data-idle');
      rest();
    };
    rest();
    root.addEventListener('pointermove', wake);
    root.addEventListener('pointerdown', wake);
    return () => {
      clearTimeout(timer);
      root.removeEventListener('pointermove', wake);
      root.removeEventListener('pointerdown', wake);
      root.removeAttribute('data-idle');
    };
  }, [root, demo]);
  return (
    <div className="present-transport" data-shown={shown || undefined}>
      {onTogglePlay && <IconButton variant="ghost" icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} shortcut={['Space']} onClick={onTogglePlay} />}
      {onReseed && <IconButton variant="ghost" icon="dices" label="New seed for every unlocked layer" shortcut={['R']} onClick={onReseed} />}
      <IconButton variant="ghost" icon="close" label="Exit Present" shortcut={['Esc']} onClick={onExit} />
    </div>
  );
}

import { useRef, type RefObject } from 'react';

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function pointerMotion() {
  return document.documentElement.dataset.input === 'pointer' && !reduceMotion();
}

// Keep shortcuts and keyboard navigation immediate, including Escape on a native dialog.
document.addEventListener(
  'pointerdown',
  () => {
    document.documentElement.dataset.input = 'pointer';
  },
  true,
);
document.addEventListener(
  'keydown',
  () => {
    document.documentElement.dataset.input = 'keyboard';
  },
  true,
);

export function useDismissPanel(ref: RefObject<HTMLDialogElement | null>, close: () => void) {
  const leaving = useRef<Animation | null>(null);
  return () => {
    const panel = ref.current;
    if (!panel || !pointerMotion()) {
      leaving.current?.cancel();
      close();
      return;
    }
    if (leaving.current?.playState === 'running') return;
    const inspector = panel.classList.contains('inspector');
    leaving.current = panel.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: inspector ? 'translateX(12px)' : 'scale(.985)' },
      ],
      { duration: 115, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'forwards' },
    );
    leaving.current.onfinish = () => {
      if (panel.isConnected) close();
    };
  };
}

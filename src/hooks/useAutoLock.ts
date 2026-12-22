import { useLayoutEffect, useRef } from 'react';

/** How long an open space may sit untouched before it seals itself. */
export const IDLE_LIMIT_MS = 120_000;

/**
 * Seals an open space the moment the page is hidden (the phone is locked,
 * the app is switched away from, or the tab changes) and after a period of
 * no interaction. Sealing drops the keys from memory; nothing is persisted.
 */
export function useAutoLock(active: boolean, seal: (reason: 'hidden' | 'idle') => void) {
  const sealRef = useRef(seal);
  sealRef.current = seal;

  // useLayoutEffect, not useEffect: the guards must be attached before the
  // browser paints the open space, or there is a frame in which the space is
  // visible and switching apps would not seal it.
  useLayoutEffect(() => {
    if (!active) return;
    let timer = window.setTimeout(() => sealRef.current('idle'), IDLE_LIMIT_MS);

    const touch = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => sealRef.current('idle'), IDLE_LIMIT_MS);
    };
    // Synchronous: hides the content in this same frame, so the picture the
    // phone takes for its app switcher never shows an open space.
    const sealNow = () => {
      document.documentElement.classList.add('sealing');
      sealRef.current('hidden');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') sealNow();
    };

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', sealNow);

    document.documentElement.classList.remove('sealing');
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, touch));
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', sealNow);
    };
  }, [active]);
}

import { useEffect, useRef } from 'react';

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

  useEffect(() => {
    if (!active) return;
    let timer = window.setTimeout(() => sealRef.current('idle'), IDLE_LIMIT_MS);

    const touch = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => sealRef.current('idle'), IDLE_LIMIT_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') sealRef.current('hidden');
    };

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onVisibility);

    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, touch));
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onVisibility);
    };
  }, [active]);
}

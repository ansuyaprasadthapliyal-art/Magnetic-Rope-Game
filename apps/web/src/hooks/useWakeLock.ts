import { useEffect } from 'react';

/**
 * Keeps mobile/tablet screens awake during active matches via the Screen Wake Lock API.
 * Silently no-ops on unsupported browsers or when the tab is hidden.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined') return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock) return;

    let sentinel: { release: () => Promise<void> } | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        if (document.visibilityState !== 'visible' || cancelled) return;
        sentinel = await nav.wakeLock!.request('screen');
      } catch {
        // Battery saver or denied — safe to ignore.
      }
    };

    const onVisChange = () => {
      if (document.visibilityState === 'visible') void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisChange);
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, [active]);
}

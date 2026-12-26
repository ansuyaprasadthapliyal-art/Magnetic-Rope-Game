// The tension cue is a short browser pulse. Other effects use Capacitor.
export function pulseTension(enabled: boolean, coarsePointer?: boolean): void {
  if (enabled && coarsePointer && typeof navigator !== 'undefined') navigator.vibrate?.(10);
}

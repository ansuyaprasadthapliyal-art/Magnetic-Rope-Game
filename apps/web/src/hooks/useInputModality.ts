import { useEffect, useState } from 'react';

export interface InputModalityState {
  isCoarsePointer: boolean;
  canHover: boolean;
  isLandscapeDesktop: boolean;
}

function readModality(): InputModalityState {
  if (typeof window === 'undefined') {
    return { isCoarsePointer: false, canHover: true, isLandscapeDesktop: true };
  }
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const hover = window.matchMedia('(hover: hover)').matches;
  const isCoarsePointer = coarse || (navigator.maxTouchPoints > 0 && !hover);
  const isLandscapeDesktop = window.innerWidth >= 900 && window.innerWidth > window.innerHeight;
  return { isCoarsePointer, canHover: hover, isLandscapeDesktop };
}

/**
 * Capability-based detection of touch/mobile vs. mouse/desktop modality
 * using matchMedia('(pointer: coarse)'), (hover: hover), and viewport aspect ratio.
 */
export function useInputModality(): InputModalityState {
  const [state, setState] = useState<InputModalityState>(readModality);

  useEffect(() => {
    const update = () => setState(readModality());
    const mqCoarse = window.matchMedia('(pointer: coarse)');
    const mqHover = window.matchMedia('(hover: hover)');
    window.addEventListener('resize', update);
    mqCoarse.addEventListener?.('change', update);
    mqHover.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      mqCoarse.removeEventListener?.('change', update);
      mqHover.removeEventListener?.('change', update);
    };
  }, []);

  return state;
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { pulseTension } from '../src/audio/tensionHaptic';

describe('tension feedback', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([
    [false, true, 0], [true, false, 0], [true, true, 1],
  ] as const)('enabled %s, coarse pointer %s', (enabled, coarse, calls) => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    pulseTension(enabled, coarse);
    expect(vibrate).toHaveBeenCalledTimes(calls);
    if (calls) expect(vibrate).toHaveBeenCalledWith(10);
  });
  it('does nothing on phones without the vibration API', () => {
    vi.stubGlobal('navigator', {});
    expect(() => pulseTension(true, true)).not.toThrow();
  });
});

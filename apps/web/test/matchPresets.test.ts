import { describe, expect, it } from 'vitest';
import {
  capacityFor,
  estimateMagnetCapacity,
  suggestMatchSetup,
} from '../src/engine/matchPresets';

describe('matchPresets', () => {
  it('suggests a bigger arena and fewer magnets as players are added', () => {
    expect(suggestMatchSetup(2)).toEqual({ ropeSize: 'MEDIUM', magnetsPerPlayer: 9 });
    expect(suggestMatchSetup(4)).toEqual({ ropeSize: 'XLARGE', magnetsPerPlayer: 8 });
    expect(suggestMatchSetup(6)).toEqual({ ropeSize: 'XLARGE', magnetsPerPlayer: 6 });
  });

  it('clamps out-of-range player counts', () => {
    expect(suggestMatchSetup(1)).toEqual(suggestMatchSetup(2));
    expect(suggestMatchSetup(9)).toEqual(suggestMatchSetup(6));
  });

  it('orders arena capacity SMALL < FIGURE8 < MEDIUM < LARGE < XLARGE', () => {
    expect(estimateMagnetCapacity('SMALL')).toBeLessThan(estimateMagnetCapacity('FIGURE8'));
    expect(estimateMagnetCapacity('FIGURE8')).toBeLessThan(estimateMagnetCapacity('MEDIUM'));
    expect(estimateMagnetCapacity('MEDIUM')).toBeLessThan(estimateMagnetCapacity('LARGE'));
    expect(estimateMagnetCapacity('LARGE')).toBeLessThan(estimateMagnetCapacity('XLARGE'));
  });

  it('flags a crowded 4-player small-arena setup but accepts the suggested one', () => {
    expect(capacityFor(4, 10, 'SMALL').crowded).toBe(true);
    const suggestion = suggestMatchSetup(4);
    expect(
      capacityFor(4, suggestion.magnetsPerPlayer, suggestion.ropeSize).crowded
    ).toBe(false);
  });
});

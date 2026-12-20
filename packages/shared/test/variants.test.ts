import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VARIANT_USES,
  canUseVariant,
  consumeVariant,
  getVariantUses,
  parseMagnetVariantId,
} from '../src/index.js';

describe('variant loadout', () => {
  it('defaults to one of each special magnet', () => {
    expect(getVariantUses({})).toEqual(DEFAULT_VARIANT_USES);
  });

  it('merges partial saved uses', () => {
    expect(getVariantUses({ variantUses: { REPULSOR: 0 } })).toEqual({
      ...DEFAULT_VARIANT_USES,
      REPULSOR: 0,
    });
  });

  it('consumes only available variants and never mutates the defaults', () => {
    const player: { variantUses?: Record<string, number> | null } = {};
    expect(canUseVariant(player, 'REPULSOR')).toBe(true);
    expect(consumeVariant(player, 'REPULSOR')).toBe(true);
    expect(canUseVariant(player, 'REPULSOR')).toBe(false);
    expect(consumeVariant(player, 'REPULSOR')).toBe(false);
    expect(player.variantUses?.REPULSOR).toBe(0);
    expect(DEFAULT_VARIANT_USES.REPULSOR).toBe(1);
  });

  it('always allows STANDARD', () => {
    expect(canUseVariant({}, 'STANDARD')).toBe(true);
    expect(consumeVariant({}, 'STANDARD')).toBe(true);
  });

  it('parses untrusted variant ids', () => {
    expect(parseMagnetVariantId('REPULSOR')).toBe('REPULSOR');
    expect(parseMagnetVariantId('HEAVY_PULL')).toBe('HEAVY_PULL');
    expect(parseMagnetVariantId('nope')).toBe('STANDARD');
    expect(parseMagnetVariantId(undefined)).toBe('STANDARD');
  });
});

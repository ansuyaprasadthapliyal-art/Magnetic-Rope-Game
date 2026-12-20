import { describe, expect, it } from 'vitest';
import { DEFAULT_MATCH_SKINS, resolvePlayerSkin } from '../src/engine/playerSkins';

describe('resolvePlayerSkin', () => {
  it('uses a valid saved skin', () => {
    expect(resolvePlayerSkin({ skinId: 'void' }, 3)).toBe('void');
  });

  it('ignores unknown or empty skin ids', () => {
    expect(resolvePlayerSkin({ skinId: 'not-a-skin' }, 0)).toBe(DEFAULT_MATCH_SKINS[0]);
    expect(resolvePlayerSkin({ skinId: null }, 1)).toBe(DEFAULT_MATCH_SKINS[1]);
    expect(resolvePlayerSkin({}, 2)).toBe(DEFAULT_MATCH_SKINS[2]);
  });

  it('gives every seat a different skin for up to 6 players', () => {
    const skins = Array.from({ length: 6 }, (_, i) => resolvePlayerSkin({}, i));
    expect(new Set(skins).size).toBe(6);
  });

  it('wraps safely for larger indexes and negative input', () => {
    expect(resolvePlayerSkin({}, 6)).toBe(DEFAULT_MATCH_SKINS[0]);
    expect(resolvePlayerSkin({}, -1)).toBe(DEFAULT_MATCH_SKINS[DEFAULT_MATCH_SKINS.length - 1]);
  });
});

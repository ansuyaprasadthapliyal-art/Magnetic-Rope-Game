import { describe, it, expect } from 'vitest';
import type { PlayerSlot, RoomConfig } from '@mrg/shared';
import { LocalMatchEngine } from '../src/engine/LocalMatchEngine';
import { resetLocalGameProgress } from '../src/engine/resetLocalGameProgress';

describe('match and local progress reset', () => {
  it('restores the match reserve and per-match variants', () => {
    const config: RoomConfig = { ropeSize: 'MEDIUM', surface: 'WOOD', magnetsPerPlayer: 10, turnTimerSec: 25, playerCap: 2, allowSpectators: false };
    const players: PlayerSlot[] = ['a', 'b'].map(id => ({ id, name: id, color: 'blue', isBot: false, mmr: 1000, remainingMagnets: 10, connected: true, ready: true, isHost: id === 'a' }));
    const engine = new LocalMatchEngine(config, players);
    engine.players[0].remainingMagnets = 2;
    engine.players[0].variantUses = { HEAVY_PULL: 0 };
    engine.activePlayerIndex = 1;
    engine.resetRematch();
    expect(engine.activePlayerIndex).toBe(0);
    expect(engine.players.map(p => p.remainingMagnets)).toEqual([10, 10]);
    expect(engine.players[0].variantUses).toBeUndefined();
    expect(engine.world.magnets).toEqual([]);
  });

  it('removes only local game progress, leaving unrelated storage and logout to their owners', () => {
    const stored = new Map(['mrg_progression_v2', 'mrg_progression_owner', 'mrg_profile_extras_v1', 'mrg_magnet_skins_v1', 'mrg_auth_session', 'unrelated'].map(key => [key, 'value']));
    resetLocalGameProgress({ removeItem: key => { stored.delete(key); } });
    expect([...stored.keys()]).toEqual(['mrg_auth_session', 'unrelated']);
  });
});

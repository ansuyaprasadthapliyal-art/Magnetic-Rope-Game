import { describe, expect, it } from 'vitest';
import {
  ALL_RANKS,
  getCurrentRank,
  getNextRank,
  getRankProgress,
  getRankVideoUrl,
} from '../src/engine/ranks';

describe('41-Rank System (ranks.json)', () => {
  it('loads all 41 ranks in ascending order from Lv.1 to Lv.200 with 18 AI videos', () => {
    expect(ALL_RANKS).toHaveLength(41);
    expect(ALL_RANKS[0].level).toBe(1);
    expect(ALL_RANKS[0].name).toBe('Novice Magnet');
    expect(ALL_RANKS[40].level).toBe(200);
    expect(ALL_RANKS[40].name).toBe('Magnetic Deity');
    expect(ALL_RANKS.filter((r) => r.hasVideo)).toHaveLength(18);
  });

  it('resolves Lv.1 correctly', () => {
    const p = getRankProgress(1);
    expect(p.current.name).toBe('Novice Magnet');
    expect(p.current.level).toBe(1);
    expect(p.next?.name).toBe('Apprentice');
    expect(p.next?.level).toBe(5);
    expect(p.levelsRemaining).toBe(4);
    expect(p.isMaxRank).toBe(false);
  });

  it('resolves Lv.7 to Apprentice (Lv.5) -> Field Tactician (Lv.10)', () => {
    const p = getRankProgress(7);
    expect(p.current.name).toBe('Apprentice');
    expect(p.current.level).toBe(5);
    expect(p.next?.name).toBe('Field Tactician');
    expect(p.next?.level).toBe(10);
    expect(p.levelsRemaining).toBe(3);
    expect(p.progressPct).toBe(40);
  });

  it('resolves Lv.20 to Chain Binder -> Dipole Specialist (Lv.25)', () => {
    const p = getRankProgress(20);
    expect(p.current.name).toBe('Chain Binder');
    expect(p.current.level).toBe(20);
    expect(p.next?.name).toBe('Dipole Specialist');
    expect(p.levelsRemaining).toBe(5);
    expect(p.progressPct).toBe(0);
  });

  it('resolves Lv.95 to Eternal Legend (with AI video) -> Cosmic Warlord (Lv.100)', () => {
    const cur = getCurrentRank(95);
    const next = getNextRank(95);
    expect(cur.name).toBe('Eternal Legend');
    expect(cur.hasVideo).toBe(true);
    expect(getRankVideoUrl(cur)).toBe('/assets/ranks/videos/Lv095-Eternal-Legend.mp4?v=w1');
    expect(next?.name).toBe('Cosmic Warlord');
    expect(next?.hasVideo).toBe(false);
    expect(getRankVideoUrl(next!)).toBeNull();
  });

  it('resolves Lv.199 to Eternal Deity -> Magnetic Deity (Lv.200)', () => {
    const p = getRankProgress(199);
    expect(p.current.name).toBe('Eternal Deity');
    expect(p.current.level).toBe(195);
    expect(p.next?.name).toBe('Magnetic Deity');
    expect(p.next?.level).toBe(200);
    expect(p.levelsRemaining).toBe(1);
    expect(p.isMaxRank).toBe(false);
  });

  it('resolves Lv.200 to Magnetic Deity with MAX RANK and no next rank', () => {
    const p = getRankProgress(200);
    expect(p.current.name).toBe('Magnetic Deity');
    expect(p.current.level).toBe(200);
    expect(p.next).toBeNull();
    expect(p.levelsRemaining).toBe(0);
    expect(p.progressPct).toBe(100);
    expect(p.isMaxRank).toBe(true);
  });
});

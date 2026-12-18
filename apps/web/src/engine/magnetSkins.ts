export type MagnetSkinId = 'hematite' | 'gold' | 'neon' | 'lava' | 'ice' | 'rose';

export interface MagnetSkinDef {
  id: MagnetSkinId;
  name: string;
  subtitle: string;
  spriteUrl: string;
  costGold: number;
  costDiamonds: number;
}

export const MAGNET_SKINS: MagnetSkinDef[] = [
  {
    id: 'hematite',
    name: 'Classic Hematite',
    subtitle: 'Default Glossy Stone',
    spriteUrl: '/assets/magnets/hematite.png',
    costGold: 0,
    costDiamonds: 0,
  },
  {
    id: 'gold',
    name: 'Brushed Royal Gold',
    subtitle: 'Warm Metallic Finish',
    spriteUrl: '/assets/magnets/gold.png',
    costGold: 300,
    costDiamonds: 0,
  },
  {
    id: 'neon',
    name: 'Neon Electric Cyan',
    subtitle: 'Cyber Plasma Glow',
    spriteUrl: '/assets/magnets/neon.png',
    costGold: 550,
    costDiamonds: 0,
  },
  {
    id: 'lava',
    name: 'Molten Obsidian',
    subtitle: 'Volcanic Ember Core',
    spriteUrl: '/assets/magnets/lava.png',
    costGold: 0,
    costDiamonds: 25,
  },
  {
    id: 'ice',
    name: 'Frosted Ice Crystal',
    subtitle: 'Faceted Glacial Prism',
    spriteUrl: '/assets/magnets/ice.png',
    costGold: 0,
    costDiamonds: 40,
  },
  {
    id: 'rose',
    name: 'Rose Quartz & Copper',
    subtitle: 'Royal Collector Edition',
    spriteUrl: '/assets/magnets/rose.png',
    costGold: 0,
    costDiamonds: 60,
  },
];

const SKINS_STORAGE_KEY = 'mrg_magnet_skins_v1';

export interface MagnetSkinsState {
  equipped: MagnetSkinId;
  unlocked: MagnetSkinId[];
}

export function loadMagnetSkinsState(): MagnetSkinsState {
  try {
    const raw = localStorage.getItem(SKINS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MagnetSkinsState>;
      const validIds = new Set<MagnetSkinId>(MAGNET_SKINS.map((s) => s.id));
      const unlocked = Array.isArray(parsed.unlocked)
        ? parsed.unlocked.filter((id): id is MagnetSkinId => validIds.has(id))
        : ['hematite' as MagnetSkinId];
      if (!unlocked.includes('hematite')) unlocked.unshift('hematite');
      const equipped =
        parsed.equipped && unlocked.includes(parsed.equipped) ? parsed.equipped : 'hematite';
      return { equipped, unlocked };
    }
  } catch {
    // Ignore storage errors
  }
  return { equipped: 'hematite', unlocked: ['hematite'] };
}

export function saveMagnetSkinsState(state: MagnetSkinsState): void {
  try {
    localStorage.setItem(SKINS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

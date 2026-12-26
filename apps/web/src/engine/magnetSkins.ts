export type MagnetSkinCategory =
  | 'Core'
  | 'Cosmic'
  | 'Luxury'
  | 'Neon'
  | 'Nature'
  | 'Candy'
  | 'Mythic';

export type MagnetSkinId =
  | 'hematite'
  | 'gold'
  | 'neon'
  | 'lava'
  | 'ice'
  | 'rose'
  | 'galaxy'
  | 'solar'
  | 'lightning'
  | 'venom'
  | 'abyss'
  | 'aurora'
  | 'platinum'
  | 'emerald'
  | 'ruby'
  | 'amethyst'
  | 'blackdiamond'
  | 'bronze'
  | 'synthwave'
  | 'matrix'
  | 'holo'
  | 'laser'
  | 'carbon'
  | 'ultraviolet'
  | 'jade'
  | 'amber'
  | 'tigerseye'
  | 'pearl'
  | 'goldmarble'
  | 'turquoise'
  | 'berry'
  | 'caramel'
  | 'mint'
  | 'cottoncandy'
  | 'bubblegum'
  | 'tangerine'
  | 'dragonscale'
  | 'phantom'
  | 'bloodmoon'
  | 'frostbite'
  | 'pharaoh'
  | 'void';

export interface MagnetSkinDef {
  id: MagnetSkinId;
  category: MagnetSkinCategory;
  name: string;
  subtitle: string;
  spriteUrl: string;
  costGold: number;
  costDiamonds: number;
}

export const MAGNET_SKIN_CATEGORIES: MagnetSkinCategory[] = [
  'Core',
  'Cosmic',
  'Luxury',
  'Neon',
  'Nature',
  'Candy',
  'Mythic',
];

export function formatCompactCurrency(value: number): string {
  const n = Math.max(0, Math.floor(value));
  if (n >= 10_000_000) {
    const cr = n / 10_000_000;
    return `${cr % 1 === 0 ? cr.toFixed(0) : cr.toFixed(1)} Cr`;
  }
  if (n >= 100_000) {
    const l = n / 100_000;
    return `${l % 1 === 0 ? l.toFixed(0) : l.toFixed(1)}L`;
  }
  if (n >= 1_000) {
    const k = n / 1_000;
    return `${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}K`;
  }
  return String(n);
}

export const MAGNET_SKINS: MagnetSkinDef[] = [
  // Core (6) — Entry: 2.5L–5L Gold or 10K–45K Diamonds
  { id: 'hematite', category: 'Core', name: 'Classic Hematite', subtitle: 'Default Glossy Stone', spriteUrl: '/assets/magnets/hematite.png', costGold: 0, costDiamonds: 0 },
  { id: 'gold', category: 'Core', name: 'Brushed Royal Gold', subtitle: 'Warm Metallic Finish', spriteUrl: '/assets/magnets/gold.png', costGold: 250_000, costDiamonds: 0 },
  { id: 'neon', category: 'Core', name: 'Neon Electric Cyan', subtitle: 'Cyber Plasma Glow', spriteUrl: '/assets/magnets/neon.png', costGold: 500_000, costDiamonds: 0 },
  { id: 'lava', category: 'Core', name: 'Molten Obsidian', subtitle: 'Volcanic Ember Core', spriteUrl: '/assets/magnets/lava.png', costGold: 0, costDiamonds: 15_000 },
  { id: 'ice', category: 'Core', name: 'Frosted Ice Crystal', subtitle: 'Faceted Glacial Prism', spriteUrl: '/assets/magnets/ice.png', costGold: 0, costDiamonds: 30_000 },
  { id: 'rose', category: 'Core', name: 'Rose Quartz & Copper', subtitle: 'Royal Collector Edition', spriteUrl: '/assets/magnets/rose.png', costGold: 0, costDiamonds: 50_000 },

  // Cosmic (6) — Rare/Epic: 15L–30L Gold or 35K–1.2L Diamonds
  { id: 'galaxy', category: 'Cosmic', name: 'Galaxy Nebula', subtitle: 'Deep Space Spiral', spriteUrl: '/assets/magnets/galaxy.png', costGold: 0, costDiamonds: 65_000 },
  { id: 'solar', category: 'Cosmic', name: 'Solar Flare', subtitle: 'Blazing Sun Plasma', spriteUrl: '/assets/magnets/solar.png', costGold: 1_500_000, costDiamonds: 0 },
  { id: 'lightning', category: 'Cosmic', name: 'Lightning Storm', subtitle: 'Electric Cyan Arcs', spriteUrl: '/assets/magnets/lightning.png', costGold: 2_000_000, costDiamonds: 0 },
  { id: 'venom', category: 'Cosmic', name: 'Toxic Venom', subtitle: 'Acid Emerald Veins', spriteUrl: '/assets/magnets/venom.png', costGold: 2_500_000, costDiamonds: 0 },
  { id: 'abyss', category: 'Cosmic', name: 'Ocean Abyss', subtitle: 'Bioluminescent Teal', spriteUrl: '/assets/magnets/abyss.png', costGold: 0, costDiamonds: 45_000 },
  { id: 'aurora', category: 'Cosmic', name: 'Aurora Borealis', subtitle: 'Northern Lights Shimmer', spriteUrl: '/assets/magnets/aurora.png', costGold: 0, costDiamonds: 120_000 },

  // Luxury (6) — Prestige: 10L–50L Gold or 50K–2L Diamonds
  { id: 'platinum', category: 'Luxury', name: 'Platinum Chrome', subtitle: 'Mirror Liquid Silver', spriteUrl: '/assets/magnets/platinum.png', costGold: 2_500_000, costDiamonds: 0 },
  { id: 'emerald', category: 'Luxury', name: 'Emerald Jewel', subtitle: 'Faceted Green Gem', spriteUrl: '/assets/magnets/emerald.png', costGold: 0, costDiamonds: 55_000 },
  { id: 'ruby', category: 'Luxury', name: 'Crimson Ruby', subtitle: 'Deep Red Gemstone', spriteUrl: '/assets/magnets/ruby.png', costGold: 0, costDiamonds: 75_000 },
  { id: 'amethyst', category: 'Luxury', name: 'Royal Amethyst', subtitle: 'Glowing Violet Facets', spriteUrl: '/assets/magnets/amethyst.png', costGold: 0, costDiamonds: 100_000 },
  { id: 'blackdiamond', category: 'Luxury', name: 'Black Diamond', subtitle: 'Obsidian Jewel Core', spriteUrl: '/assets/magnets/blackdiamond.png', costGold: 0, costDiamonds: 200_000 },
  { id: 'bronze', category: 'Luxury', name: 'Steampunk Bronze', subtitle: 'Brushed Antique Copper', spriteUrl: '/assets/magnets/bronze.png', costGold: 1_000_000, costDiamonds: 0 },

  // Neon (6) — 10L–25L Gold or 60K–1L Diamonds
  { id: 'synthwave', category: 'Neon', name: 'Synthwave Magenta', subtitle: 'Hot Pink Rim Glow', spriteUrl: '/assets/magnets/synthwave.png', costGold: 1_000_000, costDiamonds: 0 },
  { id: 'matrix', category: 'Neon', name: 'Matrix Cyber Lime', subtitle: 'Digital Circuit Glow', spriteUrl: '/assets/magnets/matrix.png', costGold: 1_500_000, costDiamonds: 0 },
  { id: 'holo', category: 'Neon', name: 'Holographic Pearl', subtitle: 'Rainbow Oil-Slick', spriteUrl: '/assets/magnets/holo.png', costGold: 0, costDiamonds: 110_000 },
  { id: 'laser', category: 'Neon', name: 'Laser Crimson', subtitle: 'Black Titanium Edge', spriteUrl: '/assets/magnets/laser.png', costGold: 2_000_000, costDiamonds: 0 },
  { id: 'carbon', category: 'Neon', name: 'Woven Carbon', subtitle: 'Gloss Clear-Coat', spriteUrl: '/assets/magnets/carbon.png', costGold: 800_000, costDiamonds: 0 },
  { id: 'ultraviolet', category: 'Neon', name: 'Electric Violet', subtitle: 'Ultraviolet Surge', spriteUrl: '/assets/magnets/ultraviolet.png', costGold: 0, costDiamonds: 65_000 },

  // Nature (6) — 4L–15L Gold or 25K–45K Diamonds
  { id: 'jade', category: 'Nature', name: 'Imperial Jade', subtitle: 'Polished Green Stone', spriteUrl: '/assets/magnets/jade.png', costGold: 400_000, costDiamonds: 0 },
  { id: 'amber', category: 'Nature', name: 'Golden Amber', subtitle: 'Warm Honey Resin', spriteUrl: '/assets/magnets/amber.png', costGold: 500_000, costDiamonds: 0 },
  { id: 'tigerseye', category: 'Nature', name: "Tiger's Eye", subtitle: 'Silky Golden Bands', spriteUrl: '/assets/magnets/tigerseye.png', costGold: 750_000, costDiamonds: 0 },
  { id: 'pearl', category: 'Nature', name: 'Ocean Pearl', subtitle: 'Mother-of-Pearl Sheen', spriteUrl: '/assets/magnets/pearl.png', costGold: 0, costDiamonds: 25_000 },
  { id: 'goldmarble', category: 'Nature', name: 'White & Gold Marble', subtitle: 'Kintsugi Gold Veins', spriteUrl: '/assets/magnets/goldmarble.png', costGold: 0, costDiamonds: 45_000 },
  { id: 'turquoise', category: 'Nature', name: 'Turquoise & Silver', subtitle: 'Robin-Egg Mineral', spriteUrl: '/assets/magnets/turquoise.png', costGold: 1_200_000, costDiamonds: 0 },

  // Candy (6) — 3L–7.5L Gold
  { id: 'berry', category: 'Candy', name: 'Berry Gummy', subtitle: 'Cherry Candy Gloss', spriteUrl: '/assets/magnets/berry.png', costGold: 300_000, costDiamonds: 0 },
  { id: 'caramel', category: 'Candy', name: 'Caramel Swirl', subtitle: 'Butterscotch Cream', spriteUrl: '/assets/magnets/caramel.png', costGold: 350_000, costDiamonds: 0 },
  { id: 'mint', category: 'Candy', name: 'Mint Frosting', subtitle: 'Pastel Mint Enamel', spriteUrl: '/assets/magnets/mint.png', costGold: 350_000, costDiamonds: 0 },
  { id: 'cottoncandy', category: 'Candy', name: 'Cotton Candy', subtitle: 'Pastel Sky Gradient', spriteUrl: '/assets/magnets/cottoncandy.png', costGold: 750_000, costDiamonds: 0 },
  { id: 'bubblegum', category: 'Candy', name: 'Bubblegum Pink', subtitle: 'Pop Enamel Shine', spriteUrl: '/assets/magnets/bubblegum.png', costGold: 500_000, costDiamonds: 0 },
  { id: 'tangerine', category: 'Candy', name: 'Tangerine Citrus', subtitle: 'Juicy Amber Candy', spriteUrl: '/assets/magnets/tangerine.png', costGold: 500_000, costDiamonds: 0 },

  // Mythic (6) — Endgame Flex: 1 Cr–5 Cr Gold or 1.5L–5L Diamonds
  { id: 'dragonscale', category: 'Mythic', name: 'Crimson Dragon', subtitle: 'Embossed Scale Armor', spriteUrl: '/assets/magnets/dragonscale.png', costGold: 10_000_000, costDiamonds: 0 },
  { id: 'phantom', category: 'Mythic', name: 'Phantom Spirit', subtitle: 'Ghostly Cyan Wisp', spriteUrl: '/assets/magnets/phantom.png', costGold: 0, costDiamonds: 150_000 },
  { id: 'bloodmoon', category: 'Mythic', name: 'Blood Moon Eclipse', subtitle: 'Obsidian Eclipse Ring', spriteUrl: '/assets/magnets/bloodmoon.png', costGold: 25_000_000, costDiamonds: 0 },
  { id: 'frostbite', category: 'Mythic', name: 'Frostbite Sapphire', subtitle: 'Frozen Steel Crystal', spriteUrl: '/assets/magnets/frostbite.png', costGold: 0, costDiamonds: 250_000 },
  { id: 'pharaoh', category: 'Mythic', name: 'Golden Pharaoh', subtitle: 'Lapis & Royal Gold', spriteUrl: '/assets/magnets/pharaoh.png', costGold: 0, costDiamonds: 350_000 },
  { id: 'void', category: 'Mythic', name: 'Void Dark Matter', subtitle: 'Abyssal Violet Core', spriteUrl: '/assets/magnets/void.png', costGold: 50_000_000, costDiamonds: 500_000 },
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

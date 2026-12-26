import React, { useState } from 'react';
import type { SurfaceTheme } from '@mrg/physics';
import {
  MAGNET_SKINS,
  MAGNET_SKIN_CATEGORIES,
  formatCompactCurrency,
  type MagnetSkinCategory,
  type MagnetSkinId,
} from '../engine/magnetSkins';

export const CollectionScreen: React.FC<{
  surface: SurfaceTheme;
  onSelectSurface: (s: SurfaceTheme) => void;
  equippedSkin: MagnetSkinId;
  unlockedSkins: MagnetSkinId[];
  gold: number;
  diamonds: number;
  onEquipSkin: (skinId: MagnetSkinId) => void;
  onUnlockSkin: (skinId: MagnetSkinId) => void;
}> = ({
  surface,
  onSelectSurface,
  equippedSkin,
  unlockedSkins,
  gold,
  diamonds,
  onEquipSkin,
  onUnlockSkin,
}) => {
  const [skinFilter, setSkinFilter] = useState<'ALL' | MagnetSkinCategory>('ALL');
  const visibleSkins =
    skinFilter === 'ALL'
      ? MAGNET_SKINS
      : MAGNET_SKINS.filter((s) => s.category === skinFilter);

  return (
    <div className="mrg-container">
      <h1 className="hero-title-gold" style={{ fontSize: '1.5rem', textAlign: 'center' }}>
        CUSTOMIZE TABLE
      </h1>
      <div className="parchment-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>Tabletop Surfaces</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
          {(
            [
              { id: 'WOOD', label: 'Warm Oak', desc: 'Balanced' },
              { id: 'FELT', label: 'Green Felt', desc: 'High Grip' },
              { id: 'ICE', label: 'Frosted Ice', desc: 'Slippery' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={surface === item.id ? 'btn-emerald' : 'btn-cream'}
              style={{
                padding: '12px 6px',
                flexDirection: 'column',
                borderRadius: '14px',
              }}
              onClick={() => onSelectSurface(item.id)}
            >
              <div style={{ fontSize: '0.82rem', fontWeight: 800 }}>{item.label}</div>
              <div style={{ fontSize: '0.68rem', opacity: 0.85 }}>{item.desc}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="parchment-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
            Magnet Skins ({unlockedSkins.length}/{MAGNET_SKINS.length})
          </div>
          <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <img src="/icons/coin.svg" alt="" width={16} height={16} className="coin-ic" /> {gold} &nbsp;•&nbsp;{' '}
            <img src="/icons/diamond.svg" alt="" width={16} height={16} className="gem-ic" /> {diamonds}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px' }}>
          {(['ALL', ...MAGNET_SKIN_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              className={skinFilter === cat ? 'btn-emerald' : 'btn-cream'}
              style={{
                padding: '6px 12px',
                fontSize: '0.72rem',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
              onClick={() => setSkinFilter(cat)}
            >
              {cat === 'ALL' ? `All (${MAGNET_SKINS.length})` : cat}
            </button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '10px' }}>
          {visibleSkins.map((skin) => {
            const isUnlocked = unlockedSkins.includes(skin.id);
            const isEquipped = equippedSkin === skin.id;
            const canAfford = gold >= skin.costGold && diamonds >= skin.costDiamonds;

            return (
              <div
                key={skin.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '12px 10px',
                  borderRadius: '16px',
                  background: isEquipped ? 'rgba(22, 199, 132, 0.12)' : 'rgba(255, 255, 255, 0.55)',
                  border: isEquipped ? '2px solid #16C784' : '1px solid rgba(18, 48, 58, 0.12)',
                  textAlign: 'center',
                }}
              >
                <img
                  src={skin.spriteUrl}
                  alt={skin.name}
                  loading="lazy"
                  style={{ width: '64px', height: '64px', objectFit: 'contain' }}
                />
                <div style={{ fontSize: '0.82rem', fontWeight: 800, lineHeight: 1.2 }}>{skin.name}</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--ink-muted)', lineHeight: 1.2 }}>{skin.subtitle}</div>
                {isUnlocked ? (
                  <button
                    type="button"
                    className={isEquipped ? 'btn-emerald' : 'btn-cream'}
                    style={{ width: '100%', padding: '7px 10px', fontSize: '0.74rem', marginTop: 'auto' }}
                    onClick={() => onEquipSkin(skin.id)}
                  >
                    {isEquipped ? 'Equipped' : 'Equip'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={canAfford ? 'btn-gold' : 'btn-cream'}
                    disabled={!canAfford}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      fontSize: '0.74rem',
                      marginTop: 'auto',
                      opacity: canAfford ? 1 : 0.6,
                    }}
                    onClick={() => onUnlockSkin(skin.id)}
                  >
                    Unlock{' '}
                    {skin.costGold > 0 ? (
                      <>
                        <img src="/icons/coin.svg" alt="" width={14} height={14} className="coin-ic" /> {formatCompactCurrency(skin.costGold)}
                      </>
                    ) : skin.costDiamonds > 0 ? (
                      <>
                        <img src="/icons/diamond.svg" alt="" width={14} height={14} className="gem-ic" /> {formatCompactCurrency(skin.costDiamonds)}
                      </>
                    ) : (
                      'Free'
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

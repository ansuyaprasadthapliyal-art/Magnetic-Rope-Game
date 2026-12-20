import React from 'react';
import type { MagnetVariantId } from '@mrg/physics';

interface VariantOption {
  id: MagnetVariantId;
  label: string;
  color: string;
}

const VARIANTS: VariantOption[] = [
  { id: 'STANDARD', label: 'Standard', color: '#c69a53' },
  { id: 'HEAVY_PULL', label: 'Heavy', color: '#fb923c' },
  { id: 'REPULSOR', label: 'Repulsor', color: '#38bdf8' },
  { id: 'MINI_LOW_PULL', label: 'Mini', color: '#a3e635' },
];

interface VariantSelectorProps {
  uses: Record<string, number>;
  selected: MagnetVariantId;
  onSelect: (variant: MagnetVariantId) => void;
  disabled?: boolean;
}

/**
 * Compact magnet-type picker for the active match. STANDARD is unlimited; the
 * special types show how many are left this match.
 */
export const VariantSelector: React.FC<VariantSelectorProps> = ({
  uses,
  selected,
  onSelect,
  disabled = false,
}) => {
  return (
    <div
      role="group"
      aria-label="Magnet type"
      style={{
        display: 'flex',
        gap: '6px',
        alignItems: 'center',
        justifyContent: 'center',
        flexWrap: 'wrap',
        pointerEvents: 'auto',
      }}
    >
      {VARIANTS.map((variant) => {
        const left = variant.id === 'STANDARD' ? Infinity : uses[variant.id] ?? 0;
        const isActive = selected === variant.id;
        const unavailable = disabled || (left <= 0 && !isActive);
        return (
          <button
            key={variant.id}
            type="button"
            className={isActive ? 'btn-gold' : 'btn-cream'}
            disabled={unavailable}
            onClick={() => onSelect(variant.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              padding: '5px 9px',
              fontSize: '0.68rem',
              fontWeight: 800,
              borderRadius: '999px',
              opacity: left <= 0 && !isActive ? 0.45 : 1,
            }}
            title={
              variant.id === 'STANDARD'
                ? 'Standard magnet (unlimited)'
                : `${variant.label} magnet - ${left} left this match`
            }
          >
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: variant.color,
                flexShrink: 0,
              }}
            />
            <span>{variant.label}</span>
            {variant.id !== 'STANDARD' && (
              <span style={{ opacity: 0.8 }}>x{left}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};

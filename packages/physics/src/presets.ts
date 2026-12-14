import { toFp } from './math/fixedPoint.js';
import type {
  MagnetProfile,
  MagnetVariantId,
  RopeSize,
  SurfaceProfile,
  SurfaceTheme,
  WorldConfig,
} from './types.js';

export const MAGNET_PROFILES: Record<MagnetVariantId, MagnetProfile> = {
  STANDARD: {
    id: 'STANDARD',
    radiusFp: toFp(14),
    massFp: toFp(1.0),
    dipoleStrengthFp: toFp(1.0),
    polarity: 1,
  },
  HEAVY_PULL: {
    id: 'HEAVY_PULL',
    radiusFp: toFp(18),
    massFp: toFp(2.0),
    dipoleStrengthFp: toFp(1.8),
    polarity: 1,
  },
  REPULSOR: {
    id: 'REPULSOR',
    radiusFp: toFp(14),
    massFp: toFp(1.1),
    dipoleStrengthFp: toFp(1.2),
    polarity: -1,
  },
  MINI_LOW_PULL: {
    id: 'MINI_LOW_PULL',
    radiusFp: toFp(10),
    massFp: toFp(0.6),
    dipoleStrengthFp: toFp(0.55),
    polarity: 1,
  },
};

export const SURFACE_PROFILES: Record<SurfaceTheme, SurfaceProfile> = {
  FELT: {
    id: 'FELT',
    viscousDampingFp: toFp(4.2),
    staticFrictionThresholdFp: toFp(165),
    stopVelocityThresholdFp: toFp(8),
  },
  WOOD: {
    id: 'WOOD',
    viscousDampingFp: toFp(2.5),
    staticFrictionThresholdFp: toFp(95),
    stopVelocityThresholdFp: toFp(6),
  },
  ICE: {
    id: 'ICE',
    viscousDampingFp: toFp(0.85),
    staticFrictionThresholdFp: toFp(32),
    stopVelocityThresholdFp: toFp(3),
  },
};

export interface RopePreset {
  nodeCount: number;
  radiusXFp: number;
  radiusYFp: number;
  ropeRadiusFp: number;
  shapeStiffnessFp: number;
  isFigure8?: boolean;
}

export const ROPE_PRESETS: Record<RopeSize, RopePreset> = {
  SMALL: {
    nodeCount: 48,
    radiusXFp: toFp(150),
    radiusYFp: toFp(150),
    ropeRadiusFp: toFp(6),
    shapeStiffnessFp: toFp(0.06),
  },
  MEDIUM: {
    nodeCount: 64,
    radiusXFp: toFp(210),
    radiusYFp: toFp(210),
    ropeRadiusFp: toFp(6),
    shapeStiffnessFp: toFp(0.05),
  },
  LARGE: {
    nodeCount: 80,
    radiusXFp: toFp(275),
    radiusYFp: toFp(275),
    ropeRadiusFp: toFp(6),
    shapeStiffnessFp: toFp(0.045),
  },
  FIGURE8: {
    nodeCount: 72,
    radiusXFp: toFp(240),
    radiusYFp: toFp(145),
    ropeRadiusFp: toFp(6),
    shapeStiffnessFp: toFp(0.065),
    isFigure8: true,
  },
};

export function createDefaultWorldConfig(
  ropeSize: RopeSize = 'MEDIUM',
  surface: SurfaceTheme = 'FELT'
): WorldConfig {
  return {
    ropeSize,
    surface,
    magneticConstantFp: toFp(4200000),
    snapGapFp: toFp(2.5),
    maxInfluenceRadiusFp: toFp(80),
  };
}

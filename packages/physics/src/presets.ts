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
    viscousDampingFp: toFp(3.8),
    staticFrictionThresholdFp: toFp(120),
    stopVelocityThresholdFp: toFp(7),
  },
  WOOD: {
    id: 'WOOD',
    viscousDampingFp: toFp(2.3),
    staticFrictionThresholdFp: toFp(70),
    stopVelocityThresholdFp: toFp(5),
  },
  ICE: {
    id: 'ICE',
    viscousDampingFp: toFp(0.8),
    staticFrictionThresholdFp: toFp(24),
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
  XLARGE: {
    nodeCount: 92,
    radiusXFp: toFp(330),
    radiusYFp: toFp(330),
    ropeRadiusFp: toFp(6),
    shapeStiffnessFp: toFp(0.04),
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
    magneticConstantFp: toFp(12000000),
    snapGapFp: toFp(3.0),
    maxInfluenceRadiusFp: toFp(132),
  };
}

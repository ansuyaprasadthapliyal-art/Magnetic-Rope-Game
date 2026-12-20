import type { Vec2Fp } from './math/vec2Fp.js';

export type RopeSize = 'SMALL' | 'MEDIUM' | 'LARGE' | 'XLARGE' | 'FIGURE8';
export type SurfaceTheme = 'FELT' | 'WOOD' | 'ICE';
export type MagnetVariantId = 'STANDARD' | 'HEAVY_PULL' | 'REPULSOR' | 'MINI_LOW_PULL';

export interface MagnetProfile {
  id: MagnetVariantId;
  radiusFp: number;
  massFp: number;
  dipoleStrengthFp: number;
  /** +1 attracts other +1 magnets (standard tabletop vertical dipole); -1 repels +1. */
  polarity: 1 | -1;
}

export interface SurfaceProfile {
  id: SurfaceTheme;
  /** Viscous damping per tick in Q16.16 (applied as v *= (1 - damping * dt)). */
  viscousDampingFp: number;
  /** Coulomb static friction force threshold in Q16.16. */
  staticFrictionThresholdFp: number;
  /** Velocity snap-to-zero threshold when force is below static friction. */
  stopVelocityThresholdFp: number;
}

export interface MagnetEntity {
  id: number;
  ownerId: string;
  variantId: MagnetVariantId;
  pos: Vec2Fp;
  vel: Vec2Fp;
  force: Vec2Fp;
  radiusFp: number;
  massFp: number;
  dipoleStrengthFp: number;
  polarity: 1 | -1;
  /** Cluster ID assigned during snap resolution (-1 if unclustered). */
  clusterId: number;
}

export interface RopeNode {
  pos: Vec2Fp;
  prevPos: Vec2Fp;
  restPos: Vec2Fp;
}

export interface RopeState {
  nodes: RopeNode[];
  restSegmentLengthFp: number;
  ropeRadiusFp: number;
  /** Soft restoring force pulling nodes gently toward restPos. */
  shapeStiffnessFp: number;
}

export interface WorldConfig {
  ropeSize: RopeSize;
  surface: SurfaceTheme;
  /** Magnetic force constant k_mag in Q16.16. */
  magneticConstantFp: number;
  /** Extra capture gap for snap detection in Q16.16. */
  snapGapFp: number;
  /** Max influence radius beyond which dipole force is 0 (for performance & feel). */
  maxInfluenceRadiusFp: number;
}

export interface WorldState {
  config: WorldConfig;
  surfaceProfile: SurfaceProfile;
  rope: RopeState;
  /** Always kept sorted by ascending magnet.id for deterministic iteration. */
  magnets: MagnetEntity[];
  nextMagnetId: number;
  turnNumber: number;
}

export interface PhysicsKeyframe {
  tick: number;
  magnets: Array<{ id: number; xFp: number; yFp: number; clusterId: number }>;
  rope: Array<{ xFp: number; yFp: number }>;
  snapEvents?: number[][];
}

export interface SimResult {
  settledReason: 'EQUILIBRIUM' | 'TIMEOUT_FORCED';
  totalTicks: number;
  keyframes: PhysicsKeyframe[];
  snappedClusters: number[][];
  finalState: WorldState;
}

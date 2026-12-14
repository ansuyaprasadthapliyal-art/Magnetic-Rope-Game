import { FP_ONE, FP_TWO_PI, fpDiv, fpMul } from './math/fixedPoint.js';
import { fpCos, fpSin } from './math/trigLut.js';
import { vec2Dist } from './math/vec2Fp.js';
import { ROPE_PRESETS, SURFACE_PROFILES, createDefaultWorldConfig } from './presets.js';
import type { RopeNode, RopeSize, RopeState, SurfaceTheme, WorldState } from './types.js';

/**
 * Creates a closed cyclic Verlet rope centered at (0, 0).
 */
export function createRopeState(ropeSize: RopeSize): RopeState {
  const preset = ROPE_PRESETS[ropeSize];
  const nodes: RopeNode[] = [];
  const stepAngleFp = Math.trunc(FP_TWO_PI / preset.nodeCount);

  for (let i = 0; i < preset.nodeCount; i++) {
    const thetaFp = i * stepAngleFp;
    const cosT = fpCos(thetaFp);
    const sinT = fpSin(thetaFp);

    let xFp = fpMul(preset.radiusXFp, cosT);
    let yFp = fpMul(preset.radiusYFp, sinT);

    // Pinched waist for Figure-8 arena
    if (preset.isFigure8) {
      const pinchFactor = FP_ONE - fpMul(fpMul(cosT, cosT), Math.trunc(FP_ONE * 0.42));
      yFp = fpMul(yFp, pinchFactor);
    }

    nodes.push({
      pos: { x: xFp, y: yFp },
      prevPos: { x: xFp, y: yFp },
      restPos: { x: xFp, y: yFp },
    });
  }

  // Average segment length around the loop
  let totalLen = 0;
  for (let i = 0; i < nodes.length; i++) {
    const next = nodes[(i + 1) % nodes.length];
    totalLen += vec2Dist(nodes[i].pos, next.pos);
  }
  const restSegmentLengthFp = fpDiv(totalLen, preset.nodeCount * FP_ONE);

  return {
    nodes,
    restSegmentLengthFp,
    ropeRadiusFp: preset.ropeRadiusFp,
    shapeStiffnessFp: preset.shapeStiffnessFp,
  };
}

/**
 * Resamples a user-drawn closed polyline (in Q16.16 coordinates) into a uniform
 * 64-node closed Verlet rope so any custom drawn arena works deterministically.
 */
export function createCustomRopeState(
  rawPointsFp: Array<{ x: number; y: number }>,
  baseSize: RopeSize = 'MEDIUM'
): RopeState {
  if (rawPointsFp.length < 6) {
    return createRopeState(baseSize);
  }

  const preset = ROPE_PRESETS[baseSize];
  const targetCount = 64;

  // Close loop and compute cumulative arc lengths
  const closed = [...rawPointsFp, rawPointsFp[0]];
  const cumLen: number[] = [0];
  let totalPerimeter = 0;
  for (let i = 1; i < closed.length; i++) {
    const seg = vec2Dist(closed[i - 1], closed[i]);
    totalPerimeter += seg;
    cumLen.push(totalPerimeter);
  }

  if (totalPerimeter < 220 * FP_ONE) {
    return createRopeState(baseSize);
  }

  const nodes: RopeNode[] = [];
  const step = totalPerimeter / targetCount;
  let segIdx = 0;

  for (let k = 0; k < targetCount; k++) {
    const targetDist = k * step;
    while (segIdx < closed.length - 2 && cumLen[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const segLen = Math.max(1, segEnd - segStart);
    const t = Math.max(0, Math.min(1, (targetDist - segStart) / segLen));
    const p0 = closed[segIdx];
    const p1 = closed[segIdx + 1];
    const xFp = Math.round(p0.x + (p1.x - p0.x) * t);
    const yFp = Math.round(p0.y + (p1.y - p0.y) * t);
    nodes.push({
      pos: { x: xFp, y: yFp },
      prevPos: { x: xFp, y: yFp },
      restPos: { x: xFp, y: yFp },
    });
  }

  let actualLen = 0;
  for (let i = 0; i < nodes.length; i++) {
    actualLen += vec2Dist(nodes[i].pos, nodes[(i + 1) % nodes.length].pos);
  }

  return {
    nodes,
    restSegmentLengthFp: fpDiv(actualLen, targetCount * FP_ONE),
    ropeRadiusFp: preset.ropeRadiusFp,
    shapeStiffnessFp: preset.shapeStiffnessFp,
  };
}

/**
 * Initializes a fresh deterministic WorldState centered at (0, 0).
 */
export function createInitialWorldState(
  ropeSize: RopeSize = 'MEDIUM',
  surface: SurfaceTheme = 'FELT'
): WorldState {
  return {
    config: createDefaultWorldConfig(ropeSize, surface),
    surfaceProfile: SURFACE_PROFILES[surface],
    rope: createRopeState(ropeSize),
    magnets: [],
    nextMagnetId: 1,
    turnNumber: 1,
  };
}

/**
 * Deep-clones a WorldState for lookahead AI or client-side preview without mutation.
 */
export function cloneWorldState(world: WorldState): WorldState {
  return {
    config: { ...world.config },
    surfaceProfile: { ...world.surfaceProfile },
    rope: {
      ...world.rope,
      nodes: world.rope.nodes.map((n) => ({
        pos: { ...n.pos },
        prevPos: { ...n.prevPos },
        restPos: { ...n.restPos },
      })),
    },
    magnets: world.magnets.map((m) => ({
      ...m,
      pos: { ...m.pos },
      vel: { ...m.vel },
      force: { ...m.force },
    })),
    nextMagnetId: world.nextMagnetId,
    turnNumber: world.turnNumber,
  };
}

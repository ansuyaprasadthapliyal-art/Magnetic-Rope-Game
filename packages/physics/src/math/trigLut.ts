import { FP_HALF_PI, FP_ONE, FP_PI, FP_TWO_PI, fpDiv, fpMul } from './fixedPoint.js';

const LUT_SIZE = 4096;
const LUT_MASK = LUT_SIZE - 1;

/**
 * Pure fixed-point Taylor series sine for [0, pi/2] so the LUT itself
 * is 100% deterministic across all CPU architectures without Math.sin.
 */
function fpSinQuarter(thetaFp: number): number {
  // sin(x) ≈ x - x^3/6 + x^5/120 - x^7/5040
  const x = thetaFp;
  const x2 = fpMul(x, x);
  const x3 = fpMul(x2, x);
  const x5 = fpMul(x3, x2);
  const x7 = fpMul(x5, x2);

  const term3 = fpDiv(x3, 6 * FP_ONE);
  const term5 = fpDiv(x5, 120 * FP_ONE);
  const term7 = fpDiv(x7, 5040 * FP_ONE);
  return x - term3 + term5 - term7;
}

function computeSinExactFp(angleFp: number): number {
  let a = angleFp % FP_TWO_PI;
  if (a < 0) a += FP_TWO_PI;

  if (a <= FP_HALF_PI) {
    return fpSinQuarter(a);
  }
  if (a <= FP_PI) {
    return fpSinQuarter(FP_PI - a);
  }
  if (a <= FP_PI + FP_HALF_PI) {
    return -fpSinQuarter(a - FP_PI);
  }
  return -fpSinQuarter(FP_TWO_PI - a);
}

const SIN_LUT = new Int32Array(LUT_SIZE);
for (let i = 0; i < LUT_SIZE; i++) {
  const angleFp = Number((BigInt(i) * BigInt(FP_TWO_PI)) / BigInt(LUT_SIZE));
  SIN_LUT[i] = computeSinExactFp(angleFp);
}

/** Deterministic fixed-point sine using 4096-entry LUT. */
export function fpSin(angleFp: number): number {
  let a = angleFp % FP_TWO_PI;
  if (a < 0) a += FP_TWO_PI;
  const idx = Number((BigInt(a) * BigInt(LUT_SIZE)) / BigInt(FP_TWO_PI)) & LUT_MASK;
  return SIN_LUT[idx];
}

/** Deterministic fixed-point cosine using 4096-entry LUT. */
export function fpCos(angleFp: number): number {
  return fpSin(angleFp + FP_HALF_PI);
}

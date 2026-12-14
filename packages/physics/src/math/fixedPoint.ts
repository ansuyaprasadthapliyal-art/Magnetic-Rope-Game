/**
 * Deterministic Q16.16 Fixed-Point Math Primitives.
 *
 * Uses exact 53-bit integer fast-path where safe (zero BigInt allocation)
 * and BigInt fallback for large intermediates, plus exact integer sqrt
 * verified against (g^2 <= target < (g+1)^2) so results are 100%
 * bit-identical across x86_64, ARM64, V8, and JSC.
 */

export const FP_SHIFT = 16;
export const FP_ONE = 1 << FP_SHIFT; // 65536
export const FP_HALF = FP_ONE >> 1; // 32768
export const FP_PI = 205887; // round(pi * 65536)
export const FP_TWO_PI = 411775; // round(2 * pi * 65536)
export const FP_HALF_PI = 102944; // round(pi/2 * 65536)

const BIG_SHIFT = 16n;
const FAST_MUL_LIMIT = 67_108_864; // 1024 in Q16.16 -> product <= 4.5e15 < MAX_SAFE_INTEGER

/** Convert a JS number (constants/UI input only) to Q16.16 fixed-point integer. */
export function toFp(n: number): number {
  return Math.round(n * FP_ONE);
}

/** Convert a Q16.16 fixed-point integer back to a JS number (for rendering only). */
export function fromFp(fp: number): number {
  return fp / FP_ONE;
}

/** Deterministic fixed-point multiplication: (a * b) >> 16 (truncating toward zero). */
export function fpMul(a: number, b: number): number {
  const ia = Math.trunc(a);
  const ib = Math.trunc(b);
  if (
    ia > -FAST_MUL_LIMIT &&
    ia < FAST_MUL_LIMIT &&
    ib > -FAST_MUL_LIMIT &&
    ib < FAST_MUL_LIMIT
  ) {
    return Math.trunc((ia * ib) / FP_ONE);
  }
  return Number((BigInt(ia) * BigInt(ib)) >> BIG_SHIFT);
}

/** Deterministic fixed-point division: (a << 16) / b (truncating toward zero). */
export function fpDiv(a: number, b: number): number {
  const ia = Math.trunc(a);
  const ib = Math.trunc(b);
  if (ib === 0) return 0;
  if (ia > -134_217_728 && ia < 134_217_728) {
    return Math.trunc((ia * FP_ONE) / ib);
  }
  return Number((BigInt(ia) << BIG_SHIFT) / BigInt(ib));
}

/**
 * Deterministic fixed-point square root: exact floor(sqrt(x << 16)).
 * Uses float sqrt only as an initial seed, then refines with BigInt Newton-Raphson
 * and verifies exact floor(sqrt(target)) bounds for 100% cross-platform determinism.
 */
export function fpSqrt(x: number): number {
  const n = Math.trunc(x);
  if (n <= 0) return 0;
  const target = BigInt(n) << BIG_SHIFT;
  let g = BigInt(Math.max(1, Math.trunc(Math.sqrt(n) * 256)));

  // Newton-Raphson converges in 1-2 iterations from the 53-bit seed
  for (let i = 0; i < 6; i++) {
    const next = (g + target / g) >> 1n;
    if (next === g) break;
    g = next;
  }

  // Exact mathematical floor(sqrt(target)) adjustment (guarantees uniqueness)
  while (g * g > target) g -= 1n;
  while ((g + 1n) * (g + 1n) <= target) g += 1n;

  return Number(g);
}

export function fpAbs(a: number): number {
  return a < 0 ? -a : a;
}

export function fpMin(a: number, b: number): number {
  return a < b ? a : b;
}

export function fpMax(a: number, b: number): number {
  return a > b ? a : b;
}

export function fpClamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

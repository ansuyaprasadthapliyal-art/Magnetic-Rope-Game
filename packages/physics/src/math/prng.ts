/**
 * Deterministic 32-bit Mulberry32 PRNG.
 * Produces identical sequences across all platforms for a given integer seed.
 */
export class DeterministicRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed | 0;
  }

  /** Returns an unsigned 32-bit integer. */
  nextUint32(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Returns a deterministic integer in [min, max] inclusive. */
  nextInt(min: number, max: number): number {
    const span = max - min + 1;
    return min + (this.nextUint32() % span);
  }
}

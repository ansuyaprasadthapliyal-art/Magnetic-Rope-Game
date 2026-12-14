import { fpDiv, fpMul, fpSqrt, toFp } from '../math/fixedPoint.js';
import type { MagnetEntity } from '../types.js';

/**
 * Union-Find (Disjoint Set) for deterministic magnet snap clustering.
 */
class UnionFind {
  private parent: Int32Array;

  constructor(size: number) {
    this.parent = new Int32Array(size);
    for (let i = 0; i < size; i++) {
      this.parent[i] = i;
    }
  }

  find(i: number): number {
    while (this.parent[i] !== i) {
      this.parent[i] = this.parent[this.parent[i]];
      i = this.parent[i];
    }
    return i;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      // Deterministic root: smaller index always wins
      if (ra < rb) {
        this.parent[rb] = ra;
      } else {
        this.parent[ra] = rb;
      }
    }
  }
}

/**
 * Detects magnet pairs within snap distance, resolves hard-body separation
 * and inelastic momentum transfer on snap, and updates clusterIds.
 *
 * Returns newly formed snap pairs (as [idA, idB][]) for keyframe events.
 */
export function detectAndBindSnaps(
  magnets: MagnetEntity[],
  snapGapFp: number
): number[][] {
  const n = magnets.length;
  if (n < 2) return [];

  const uf = new UnionFind(n);
  const newSnapPairs: number[][] = [];

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = magnets[i];
      const b = magnets[j];

      // Repelling pairs do not snap unless both have same attractive polarity
      if (a.polarity !== b.polarity) continue;

      const dx = b.pos.x - a.pos.x;
      const dy = b.pos.y - a.pos.y;
      const distSq = fpMul(dx, dx) + fpMul(dy, dy);
      const snapDist = a.radiusFp + b.radiusFp + snapGapFp;
      const snapDistSq = fpMul(snapDist, snapDist);

      if (distSq <= snapDistSq) {
        const wasSameCluster =
          a.clusterId !== -1 && a.clusterId === b.clusterId;
        if (!wasSameCluster) {
          newSnapPairs.push([a.id, b.id]);
        }

        uf.union(i, j);

        // Inelastic velocity averaging (clump momentum conservation)
        const totalMass = a.massFp + b.massFp;
        const avgVx = fpDiv(fpMul(a.vel.x, a.massFp) + fpMul(b.vel.x, b.massFp), totalMass);
        const avgVy = fpDiv(fpMul(a.vel.y, a.massFp) + fpMul(b.vel.y, b.massFp), totalMass);
        a.vel.x = avgVx;
        a.vel.y = avgVy;
        b.vel.x = avgVx;
        b.vel.y = avgVy;
      }
    }
  }

  // Multi-iteration rigid-body separation so 3+ magnet clusters rest flush without overlap
  for (let iter = 0; iter < 3; iter++) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = magnets[i];
        const b = magnets[j];
        if (a.polarity !== b.polarity) continue;
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const distSq = fpMul(dx, dx) + fpMul(dy, dy);
        const minDist = a.radiusFp + b.radiusFp;
        const minDistSq = fpMul(minDist, minDist);
        if (distSq > 0 && distSq < minDistSq) {
          const dist = fpSqrt(distSq);
          const overlap = minDist - dist;
          const nx = fpDiv(dx, dist);
          const ny = fpDiv(dy, dist);
          const halfOverlap = fpMul(overlap, toFp(0.5));
          a.pos.x -= fpMul(nx, halfOverlap);
          a.pos.y -= fpMul(ny, halfOverlap);
          b.pos.x += fpMul(nx, halfOverlap);
          b.pos.y += fpMul(ny, halfOverlap);
        }
      }
    }
  }

  // Assign deterministic clusterId (lowest magnet.id in the component, or -1 if singleton)
  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = uf.find(i);
    let list = groups.get(root);
    if (!list) {
      list = [];
      groups.set(root, list);
    }
    list.push(i);
  }

  for (const indices of groups.values()) {
    if (indices.length < 2) {
      magnets[indices[0]].clusterId = -1;
    } else {
      const clusterId = magnets[indices[0]].id; // sorted ascending
      for (const idx of indices) {
        magnets[idx].clusterId = clusterId;
      }
    }
  }

  return newSnapPairs;
}

/**
 * Returns all clusters of size >= 2, sorted by clusterId ascending.
 */
export function extractSnappedClusters(magnets: MagnetEntity[]): number[][] {
  const map = new Map<number, number[]>();
  for (const m of magnets) {
    if (m.clusterId !== -1) {
      let arr = map.get(m.clusterId);
      if (!arr) {
        arr = [];
        map.set(m.clusterId, arr);
      }
      arr.push(m.id);
    }
  }
  return Array.from(map.values()).filter((c) => c.length >= 2);
}

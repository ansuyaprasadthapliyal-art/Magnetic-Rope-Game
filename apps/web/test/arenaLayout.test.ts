import { describe, expect, it } from 'vitest';
import { createInitialWorldState, type RopeSize } from '@mrg/physics';
import { computeArenaLayout, describeArenaLayout } from '../src/renderer/arenaLayout';

const Y_SCALE = 0.88;

/** Real device and window sizes, portrait + landscape, phone through 1440p. */
const DEVICES: Array<[number, number]> = [
  [320, 568],
  [360, 640],
  [375, 667],
  [390, 844],
  [412, 915],
  [430, 932],
  [768, 1024],
  [820, 1180],
  [844, 390],
  [932, 430],
  [1024, 768],
  [1280, 800],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
];

const ROPES: RopeSize[] = ['SMALL', 'MEDIUM', 'LARGE', 'FIGURE8'];

function layoutFor(width: number, height: number, rope: RopeSize, playerCount: number) {
  const world = createInitialWorldState(rope, 'WOOD');
  const layout = computeArenaLayout({ width, height, world, playerCount, yScale: Y_SCALE });
  return { world, layout, info: describeArenaLayout(layout, width, height) };
}

describe('computeArenaLayout', () => {
  for (const [width, height] of DEVICES) {
    for (const rope of ROPES) {
      it(`fits the ${rope} rope on ${width}x${height}`, () => {
        const { layout, info } = layoutFor(width, height, rope, 2);
        expect(Number.isFinite(layout.scale)).toBe(true);
        expect(layout.scale).toBeGreaterThan(0);
        // The limiting axis is always filled exactly; the other axis keeps
        // whatever space the arena shape leaves over.
        expect(Math.max(info.coverageX, info.coverageY)).toBeGreaterThan(0.999);
        expect(Math.min(info.coverageX, info.coverageY)).toBeLessThanOrEqual(1.0001);
        expect(info.rope.left).toBeGreaterThanOrEqual(info.playArea.x - 1e-6);
        expect(info.rope.right).toBeLessThanOrEqual(info.playArea.x + info.playArea.width + 1e-6);
        expect(info.rope.top).toBeGreaterThanOrEqual(info.playArea.y - 1e-6);
        expect(info.rope.bottom).toBeLessThanOrEqual(info.playArea.y + info.playArea.height + 1e-6);
      });
    }
  }

  it('keeps every reserve anchor on-canvas and outside the rope for 2-6 players', () => {
    for (const [width, height] of DEVICES) {
      for (const rope of ROPES) {
        for (const count of [2, 3, 4, 5, 6]) {
          const { info } = layoutFor(width, height, rope, count);
          expect(info.reserveAnchors).toHaveLength(count);
          const cx = (info.rope.left + info.rope.right) / 2;
          const cy = (info.rope.top + info.rope.bottom) / 2;
          const rx = (info.rope.right - info.rope.left) / 2;
          const ry = (info.rope.bottom - info.rope.top) / 2;
          for (const anchor of info.reserveAnchors) {
            expect(anchor.x).toBeGreaterThan(0);
            expect(anchor.x).toBeLessThan(width);
            expect(anchor.y).toBeGreaterThan(0);
            expect(anchor.y).toBeLessThan(height);
            const nx = (anchor.x - cx) / rx;
            const ny = (anchor.y - cy) / ry;
            expect(Math.hypot(nx, ny)).toBeGreaterThan(1.02);
          }
        }
      }
    }
  });

  it('round-trips world <-> screen coordinates', () => {
    const { layout } = layoutFor(390, 844, 'MEDIUM', 2);
    for (const point of [
      { x: 0, y: 0 },
      { x: 120, y: -80 },
      { x: -190, y: 150 },
    ]) {
      const back = layout.screenToWorld(layout.worldToScreen(point));
      expect(back.x).toBeCloseTo(point.x, 6);
      expect(back.y).toBeCloseTo(point.y, 6);
    }
  });

  it('is deterministic and centers off-center custom ropes', () => {
    const world = createInitialWorldState('MEDIUM', 'WOOD');
    const a = computeArenaLayout({ width: 390, height: 844, world, playerCount: 2, yScale: Y_SCALE });
    const b = computeArenaLayout({ width: 390, height: 844, world, playerCount: 2, yScale: Y_SCALE });
    expect(a.scale).toBe(b.scale);
    expect(a.worldCenter).toEqual(b.worldCenter);

    const shifted = createInitialWorldState('MEDIUM', 'WOOD');
    shifted.rope.nodes = shifted.rope.nodes.map((node) => ({
      ...node,
      restPos: { x: (node.restPos ?? node.pos).x + 50 * 65536, y: (node.restPos ?? node.pos).y },
      pos: { x: node.pos.x + 50 * 65536, y: node.pos.y },
    }));
    const c = computeArenaLayout({ width: 390, height: 844, world: shifted, playerCount: 2, yScale: Y_SCALE });
    expect(c.worldCenter.x).toBeCloseTo(a.worldCenter.x + 50, 4);
    expect(c.worldCenter.y).toBeCloseTo(a.worldCenter.y, 4);
  });
});

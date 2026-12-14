import { fpDiv, fpMul, fpSqrt } from './fixedPoint.js';

export interface Vec2Fp {
  x: number;
  y: number;
}

export function vec2(x: number, y: number): Vec2Fp {
  return { x, y };
}

export function vec2Add(a: Vec2Fp, b: Vec2Fp): Vec2Fp {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function vec2Sub(a: Vec2Fp, b: Vec2Fp): Vec2Fp {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function vec2Scale(v: Vec2Fp, sFp: number): Vec2Fp {
  return { x: fpMul(v.x, sFp), y: fpMul(v.y, sFp) };
}

export function vec2Dot(a: Vec2Fp, b: Vec2Fp): number {
  return fpMul(a.x, b.x) + fpMul(a.y, b.y);
}

export function vec2LenSq(v: Vec2Fp): number {
  return fpMul(v.x, v.x) + fpMul(v.y, v.y);
}

export function vec2Len(v: Vec2Fp): number {
  return fpSqrt(vec2LenSq(v));
}

export function vec2DistSq(a: Vec2Fp, b: Vec2Fp): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return fpMul(dx, dx) + fpMul(dy, dy);
}

export function vec2Dist(a: Vec2Fp, b: Vec2Fp): number {
  return fpSqrt(vec2DistSq(a, b));
}

export function vec2Normalize(v: Vec2Fp): Vec2Fp {
  const len = vec2Len(v);
  if (len === 0) return { x: 0, y: 0 };
  return { x: fpDiv(v.x, len), y: fpDiv(v.y, len) };
}

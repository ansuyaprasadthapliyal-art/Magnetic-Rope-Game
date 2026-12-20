import { describe, expect, it } from 'vitest';
import { isEmoteStale, parseEmoteFrame } from '../src/engine/emoteSync';

describe('parseEmoteFrame', () => {
  it('prefers the server id as the dedupe key', () => {
    const frame = parseEmoteFrame({ id: 'abc', playerId: 'p1', emoteId: 'wave', ts: 1000 });
    expect(frame?.key).toBe('abc');
  });

  it('allows the same emote twice when ids differ', () => {
    const a = parseEmoteFrame({ id: 'a', playerId: 'p1', emoteId: 'wave', ts: 1000 });
    const b = parseEmoteFrame({ id: 'b', playerId: 'p1', emoteId: 'wave', ts: 1100 });
    expect(a?.key).not.toBe(b?.key);
  });

  it('falls back to a content key for legacy payloads', () => {
    expect(parseEmoteFrame({ playerId: 'p1', emoteId: 'wave' })?.key).toBe('p1:wave:');
  });

  it('reads serverTs when ts is missing', () => {
    expect(parseEmoteFrame({ playerId: 'p1', emoteId: 'wave', serverTs: 5 })?.ts).toBe(5);
  });

  it('rejects malformed payloads', () => {
    expect(parseEmoteFrame(null)).toBeNull();
    expect(parseEmoteFrame({ playerId: 'p1' })).toBeNull();
  });
});

describe('isEmoteStale', () => {
  const frame = parseEmoteFrame({ id: 'a', playerId: 'p1', emoteId: 'wave', ts: 10_000 })!;

  it('never drops anything when the server clock is unknown', () => {
    expect(isEmoteStale(frame, 999_999, false)).toBe(false);
  });

  it('drops far-past or far-future frames once the clock is known', () => {
    expect(isEmoteStale(frame, 100_000, true)).toBe(true);
    expect(isEmoteStale(frame, 12_000, true)).toBe(false);
  });

  it('keeps frames without a timestamp', () => {
    const legacy = parseEmoteFrame({ playerId: 'p1', emoteId: 'wave' })!;
    expect(isEmoteStale(legacy, 123_456, true)).toBe(false);
  });
});

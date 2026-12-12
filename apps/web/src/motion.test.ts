import { describe, expect, it } from 'vitest';
import { rubber, settle, Speed } from './motion';

describe('motion', () => {
  it('reads how fast the finger went lately, and nothing when it rested', () => {
    const speed = new Speed();
    speed.add(0, 0);
    speed.add(20, 16);
    speed.add(40, 32);
    expect(speed.read(40)).toBeCloseTo(1.25);
    expect(speed.read(200)).toBe(0);
  });

  it('settles as a page slides, quicker as the finger was, starting at its speed', () => {
    expect(settle(200, 0).ms).toBe(320);
    expect(settle(200, -1).ms).toBe(320);
    // the curve starts at four times its average speed: 4 × 100 px / 200 ms = 2 px/ms
    expect(settle(100, 2).ms).toBe(200);
    expect(settle(200, 2).ms).toBe(320);
    expect(settle(100, 10).ms).toBe(160);
    expect(settle(0.5, 1).ms).toBe(0);
  });

  it('gives less and less past an end, never more than the box', () => {
    expect(rubber(0, 375)).toBe(0);
    expect(rubber(50, 375)).toBeLessThan(50);
    expect(rubber(100, 375) - rubber(50, 375)).toBeLessThan(rubber(50, 375));
    expect(rubber(10_000, 375)).toBeLessThan(375);
  });
});

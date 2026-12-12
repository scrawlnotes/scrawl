import { describe, expect, it, vi } from 'vitest';
import { rubber, Speed, spring } from './motion';

// Settings › Logs is in the browser's storage.
vi.mock('./log', () => ({ log: () => undefined }));

describe('motion', () => {
  it('reads how fast the finger went lately, and nothing when it rested', () => {
    const speed = new Speed();
    speed.add(0, 0);
    speed.add(20, 16);
    speed.add(40, 32);
    expect(speed.read(40)).toBeCloseTo(1.25);
    expect(speed.read(200)).toBe(0);
  });

  it('springs to its end and stays there, quicker at speed', () => {
    const still = spring(200, 0);
    const flung = spring(200, 2);
    expect(still.ms).toBeGreaterThan(300);
    expect(still.ms).toBeLessThan(700);
    expect(flung.ms).toBeLessThanOrEqual(still.ms);
    expect(spring(0.5, 1).ms).toBe(0);
  });

  it('gives less and less past an end, never more than the box', () => {
    expect(rubber(0, 375)).toBe(0);
    expect(rubber(50, 375)).toBeLessThan(50);
    expect(rubber(100, 375) - rubber(50, 375)).toBeLessThan(rubber(50, 375));
    expect(rubber(10_000, 375)).toBeLessThan(375);
  });
});

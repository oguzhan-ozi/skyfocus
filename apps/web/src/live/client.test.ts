import { describe, expect, it } from 'vitest';
import { Backoff, RateLimited } from './client';

describe('Backoff', () => {
  it('doubles on errors up to a cap, honours Retry-After, resets on success', () => {
    const b = new Backoff(30_000, 10 * 60_000);
    expect(b.failed(new Error('x'))).toBe(60_000);
    expect(b.failed(new Error('x'))).toBe(120_000);
    expect(b.failed(new RateLimited(900))).toBe(900_000);
    for (let i = 0; i < 10; i++) b.failed(new Error('x'));
    expect(b.failed(new Error('x'))).toBe(600_000);
    b.succeeded();
    expect(b.failed(new Error('x'))).toBe(60_000);
  });
});

describe('aircraftForType', () => {
  it('maps ADS-B type codes onto our five modelled types', async () => {
    const { aircraftForType } = await import('./client');
    expect(aircraftForType('A20N')).toBe('A320N');
    expect(aircraftForType('A21N')).toBe('A321N');
    expect(aircraftForType('B38M')).toBe('B738');
    expect(aircraftForType('B77W')).toBe('B789');
    expect(aircraftForType('A359')).toBe('B789');
    expect(aircraftForType('AT76')).toBe('ATR72');
    expect(aircraftForType('')).toBe('A320N');
  });
});

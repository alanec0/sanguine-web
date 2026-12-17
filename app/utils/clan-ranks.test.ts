import { describe, expect, it } from 'vitest';
import { capeClimbPoints, capeRanksReached } from './clan-ranks';

describe('a climb through the cape ranks', () => {
  it('names the ranks passed into, lowest first', () => {
    expect(capeRanksReached(40, 250)).toEqual(['sage', 'destroyer', 'legend']);
    expect(capeRanksReached(2454, 3885)).toEqual([]);
    // The rank held at the start is not one reached
    expect(capeRanksReached(50, 99)).toEqual([]);
  });

  it('gives every rank the same share of the climb', () => {
    // 40 to 250 crosses 50, 100 and 200: four legs
    expect(capeClimbPoints(40, 250, 0)).toBe(40);
    expect(capeClimbPoints(40, 250, 0.25)).toBe(50);
    expect(capeClimbPoints(40, 250, 0.5)).toBe(100);
    expect(capeClimbPoints(40, 250, 0.625)).toBe(150);
    expect(capeClimbPoints(40, 250, 0.75)).toBe(200);
    expect(capeClimbPoints(40, 250, 1)).toBe(250);
  });

  it('ends on a rank line without a leg of no length', () => {
    expect(capeClimbPoints(0, 100, 0.5)).toBe(50);
    expect(capeClimbPoints(0, 100, 1)).toBe(100);
  });

  it('counts evenly where no rank is crossed', () => {
    expect(capeClimbPoints(2000, 3000, 0.5)).toBe(2500);
  });
});

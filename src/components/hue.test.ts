import { describe, it, expect } from 'vitest';
import { mostDistinctHue, HUES } from './AddPersonDialog';

describe('default colour for a new person', () => {
  it('starts with the first colour on an empty phone', () => {
    expect(mostDistinctHue([])).toBe(HUES[0]!.hue);
  });
  it('picks a colour far from the one already taken', () => {
    const picked = mostDistinctHue([18]);
    const d = Math.min(Math.abs(picked - 18), 360 - Math.abs(picked - 18));
    expect(d).toBeGreaterThanOrEqual(150);
  });
  it('never repeats a colour while unused ones remain', () => {
    const used: number[] = [];
    for (let i = 0; i < HUES.length; i++) used.push(mostDistinctHue(used));
    expect(new Set(used).size).toBe(HUES.length);
  });
});

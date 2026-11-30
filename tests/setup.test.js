import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

describe('test tooling', () => {
  it('runs vitest with fast-check', () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer(), (a, b) => a + b === b + a),
      { numRuns: 20 }
    );
    expect(true).toBe(true);
  });
});

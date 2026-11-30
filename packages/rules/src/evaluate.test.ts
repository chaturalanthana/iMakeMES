import { describe, expect, it } from 'vitest';
import { RuleError, conformanceVectors, evaluateRule } from './index.js';

describe('rule conformance', () => {
  for (const vector of conformanceVectors()) {
    it(vector.name, () => {
      if (vector.error) {
        expect(() => evaluateRule(vector.expr, vector.ctx)).toThrow(RuleError);
        try {
          evaluateRule(vector.expr, vector.ctx);
        } catch (error) {
          expect(error).toBeInstanceOf(RuleError);
          expect((error as RuleError).code).toBe(vector.error);
        }
        return;
      }
      expect(evaluateRule(vector.expr, vector.ctx)).toEqual(vector.result);
    });
  }
});

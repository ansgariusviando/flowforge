import { describe, expect, it } from 'vitest';
import {
  AiSummaryOutputSchema,
  SchemaValidationError,
  validateNodeOutput,
} from './contracts';

describe('validateNodeOutput (Zod Schema Contracts)', () => {
  it('accepts valid AI summary output and returns typed data', () => {
    const output = validateNodeOutput('ai-summary', AiSummaryOutputSchema, {
      summary: 'Invoice dispute requesting $500 refund.',
      riskScore: 82,
      requiresApproval: true,
    });

    expect(output.riskScore).toBe(82);
    expect(output.requiresApproval).toBe(true);
  });

  it('rejects hallucinated AI output with clear field issues', () => {
    expect(() =>
      validateNodeOutput('ai-summary', AiSummaryOutputSchema, {
        summary: 'ok',
        riskScore: 'very high',
        requiresApproval: true,
      }),
    ).toThrow(SchemaValidationError);
  });

  it('rejects out-of-range riskScore above 100', () => {
    expect(() =>
      validateNodeOutput('ai-summary', AiSummaryOutputSchema, {
        summary: 'Valid length summary here.',
        riskScore: 999,
        requiresApproval: false,
      }),
    ).toThrow(/riskScore/);
  });
});
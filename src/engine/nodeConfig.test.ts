import { describe, expect, it } from 'vitest';
import { createDefaultNodeConfig, evaluateNodeConfig } from './nodeConfig';

describe('Node Config Engine (Discriminated Unions)', () => {
  it('parses JSON samplePayload in webhook_trigger and falls back safely on invalid JSON', () => {
    const valid = evaluateNodeConfig(
      { kind: 'webhook_trigger', path: '/hooks/refund', samplePayload: '{"amountUsd":500}' },
      {},
    );
    expect(valid).toEqual({ path: '/hooks/refund', payload: { amountUsd: 500 } });

    const invalid = evaluateNodeConfig(
      { kind: 'webhook_trigger', path: '/hooks/raw', samplePayload: 'plain text' },
      {},
    );
    expect(invalid).toEqual({ path: '/hooks/raw', payload: { raw: 'plain text' } });
  });

  it('throws on HTTP 4xx/5xx simulatedStatus and returns metadata on 200', () => {
    expect(() =>
      evaluateNodeConfig(
        { kind: 'http_request', method: 'POST', url: 'https://api.test/pay', simulatedStatus: 503 },
        {},
      ),
    ).toThrow(/HTTP 503/);

    const ok = evaluateNodeConfig(createDefaultNodeConfig('http_request'), { ai: { ok: true } });
    expect(ok).toMatchObject({ status: 200, method: 'POST', sentKeys: ['ai'] });
  });

  it('evaluates condition branch against nested upstream numeric fields', () => {
    const config = createDefaultNodeConfig('condition');
    const result = evaluateNodeConfig(config, { ai: { riskScore: 88 } });
    expect(result).toEqual({
      field: 'riskScore',
      operator: 'gt',
      threshold: 50,
      actual: 88,
      passed: true,
    });
  });

  it('respects ai_extract riskThreshold and flaky retry attempts', () => {
    const flaky = {
      kind: 'ai_extract' as const,
      prompt: 'Check risk',
      riskThreshold: 70,
      mode: 'flaky' as const,
    };
    expect(() => evaluateNodeConfig(flaky, {}, 1)).toThrow(/504 AI Hiccup/);
    expect(evaluateNodeConfig(flaky, {}, 3)).toMatchObject({ riskScore: 15, requiresApproval: false });

    const highThreshold = {
      kind: 'ai_extract' as const,
      prompt: 'Check risk',
      riskThreshold: 95,
      mode: 'approval' as const,
    };
    expect(evaluateNodeConfig(highThreshold, {}, 1)).toMatchObject({
      riskScore: 92,
      requiresApproval: false,
    });
  });
});
import { describe, expect, it } from 'vitest';
import type { WorkflowEdge } from './dag';
import {
    appendTraceEvent,
    createInitialTrace,
    getUpstreamInput,
    summarizeTrace,
} from './trace'

describe('Execution Trace Helpers', () => {
  it('scopes upstream inputs strictly to incoming edges and preserves falsy values', () => {
    const edges: WorkflowEdge[] = [
      { from: 'email', to: 'ai' },
      { from: 'email', to: 'spam' },
      { from: 'ai', to: 'save' },
      { from: 'spam', to: 'save' },
    ];
    const outputs = {
      email: { subject: 'Refund #91' },
      ai: { riskScore: 20 },
      spam: false,
    };

    expect(getUpstreamInput('save', edges, outputs)).toEqual({
      ai: { riskScore: 20 },
      spam: false,
    });
  });

  it('appends trace events immutably without mutating earlier snapshots', () => {
    const initial = createInitialTrace('run-1', 'ai', 1, { email: 'hello' });
    const retrying = appendTraceEvent(initial, 'retrying', 'Retry 1/2', { attempts: 1 }, '2026-12-28T00:00:01Z');
    const done = appendTraceEvent(retrying, 'success', 'Completed', { attempts: 2, durationMs: 420 }, '2026-12-28T00:00:02Z');

    expect(initial.events).toHaveLength(0);
    expect(retrying.events).toHaveLength(1);
    expect(done.events).toHaveLength(2);
    expect(done.idempotencyKey).toBe('run-1:ai');
    expect(done.durationMs).toBe(420);
  });

  it('summarizes succeeded, failed, active, and cached node traces', () => {
    const email = appendTraceEvent(createInitialTrace('run-1', 'email', 0, {}), 'success', 'Cached', { cached: true });
    const ai = appendTraceEvent(createInitialTrace('run-1', 'ai', 1, {}), 'retrying', 'Retry 1/2', { attempts: 1 });
    const spam = appendTraceEvent(createInitialTrace('run-1', 'spam', 1, {}), 'failed', 'Timeout');

    expect(summarizeTrace({ email, ai, spam })).toEqual({
      total: 3,
      succeeded: 1,
      failed: 1,
      active: 1,
      cached: 1,
    });
  });
});
import { describe, expect, it } from 'vitest';
import { runWorkflow } from './runner';
import type { NodeStatus } from './runner';
import { AiSummaryOutputSchema } from './contracts';
import type { NodeTrace } from './trace';

describe('Workflow Runner', () => {
  it('executes parallel branches in the same wave before running downstream nodes', async () => {
    const nodes = [
      { id: 'email', label: 'Email In' },
      { id: 'ai', label: 'AI Summary' },
      { id: 'spam', label: 'Spam Check' },
      { id: 'save', label: 'Save Report' },
    ];
    const edges = [
      { from: 'email', to: 'ai' },
      { from: 'email', to: 'spam' },
      { from: 'ai', to: 'save' },
      { from: 'spam', to: 'save' },
    ];

    const events: string[] = [];

    await runWorkflow({
      nodes,
      edges,
      executeNode: async (node) => {
        events.push(`start:${node.id}`);
        await new Promise((resolve) => setTimeout(resolve, 10));
        events.push(`done:${node.id}`);
      },
    });

    const aiStart = events.indexOf('start:ai');
    const spamStart = events.indexOf('start:spam');
    const aiDone = events.indexOf('done:ai');
    const saveStart = events.indexOf('start:save');

    expect(aiStart).toBeLessThan(aiDone);
    expect(spamStart).toBeLessThan(aiDone);
    expect(aiDone).toBeLessThan(saveStart);
  });

  it('marks a node as failed and stops downstream waves on error', async () => {
    const nodes = [
      { id: 'email', label: 'Email In' },
      { id: 'ai', label: 'AI Summary' },
      { id: 'save', label: 'Save Report' },
    ];
    const edges = [
      { from: 'email', to: 'ai' },
      { from: 'ai', to: 'save' },
    ];

    const history: Array<{ id: string; status: NodeStatus }> = [];
    const executed: string[] = [];

    await expect(
      runWorkflow({
        nodes,
        edges,
        executeNode: async (node) => {
          executed.push(node.id);
          if (node.id === 'ai') {
            throw new Error('AI API timeout');
          }
        },
        onStatusChange: (id, status) => {
          history.push({ id, status });
        },
      }),
    ).rejects.toThrow('AI API timeout');

    expect(executed).toEqual(['email', 'ai']);
    expect(history).toContainEqual({ id: 'ai', status: 'failed' });
  });

  it('retries flaky nodes and skips already-completed idempotency keys', async () => {
    const nodes = [
        { id: 'email', label: 'Email In'},
        { id: 'ai', label: 'AI Summary'},
    ];
    const edges = [{ from: 'email', to: 'ai'}];

    const completedKeys = new Set<string>();
    const statuses: string[] = [];
    let emailRuns = 0;
    let aiRuns = 0;

    await runWorkflow({
        nodes, 
        edges,
        runId: 'run-42',
        completedKeys,
        retryPolicy: { maxRetries: 2, baseDelayMs: 5, timeoutMs: 200, jitterMs: 0},
        onStatusChange: (id, status) => statuses.push(`${id}:${status}`),
        executeNode: async (node) => {
            if (node.id === 'email') emailRuns++;
            if (node.id === 'ai') {
                aiRuns++;
                if (aiRuns === 1) throw new Error('Glitch 504');
            }
        },
    });

    await runWorkflow({
        nodes, 
        edges,
        runId: 'run-42',
        completedKeys,
     
        executeNode: async (node) => {
            if (node.id === 'email') emailRuns++;
            if (node.id === 'ai') aiRuns++;
        },
    });

    expect(statuses).toContain('ai:retrying');
    expect(emailRuns).toBe(1);
    expect(aiRuns).toBe(2);
  });

  it('records a dead-letter entry when a node exhaust all retries', async () => {
    const nodes = [{ id: 'ai', label: 'AI Summary'}];
    const deadLetters : Array<{ nodeId: string; error: string }> = [];

    await expect(
        runWorkflow({
        nodes, 
        edges: [],
        runId: 'run-99',
         retryPolicy: { maxRetries: 2, baseDelayMs: 5, timeoutMs: 200, jitterMs: 0},
         onDeadLetter: (entry) => deadLetters.push({ nodeId: entry.nodeId, error : entry.error}),
         executeNode: async () => {
            throw new Error('Permanent 500');
         },
        }),
    ).rejects.toThrow('Permanent 500');

    expect(deadLetters).toEqual([{ nodeId: 'ai', error: 'Permanent 500'}]);
 })
 it('blocks hallucinated output using Zod schema and logs dead-letter', async () => {
    const nodes = [
        { id: 'ai', label: 'AI Summary'},
        { id: 'save', label: 'Save Report'},
    ];
    const edges = [{ from: 'ai', to: 'save' }];
    const executed: string[] = [];
    const deadLetters: string[] = [];
    
    await expect(
        runWorkflow({
            nodes,
            edges,
            outputSchemas: { ai: AiSummaryOutputSchema },
        executeNode: async (node) => {
          executed.push(node.id);
          if (node.id === 'ai') return { summary: 'bad', riskScore: 'high' };
          return { saved: true };
        },
        onDeadLetter: (entry) => deadLetters.push(entry.error),
      }),
    ).rejects.toThrow(/Schema contract failed/);

    expect(executed).toEqual(['ai']);
    expect(deadLetters).toHaveLength(1);
  });

  it('pauses for human approval and continues when approved', async () => {
    const nodes = [
      { id: 'ai', label: 'AI Summary' },
      { id: 'save', label: 'Save Report' },
    ];
    const edges = [{ from: 'ai', to: 'save' }];
    const statuses: string[] = [];

    await runWorkflow({
      nodes,
      edges,
      requiresApproval: (node) => node.id === 'save',
      onApprovalRequired: async () => true,
      onStatusChange: (id, status) => statuses.push(`${id}:${status}`),
      executeNode: async () => ({ ok: true }),
    });

    expect(statuses).toContain('save:waiting_approval');
    expect(statuses).toContain('save:success');
  });

  it('halts workflow and records dead-letter when human rejects', async () => {
    const nodes = [
      { id: 'ai', label: 'AI Summary' },
      { id: 'save', label: 'Save Report' },
    ];
    const edges = [{ from: 'ai', to: 'save' }];
    const executed: string[] = [];

    await expect(
      runWorkflow({
        nodes,
        edges,
        requiresApproval: (node) => node.id === 'save',
        onApprovalRequired: async () => false,
        executeNode: async (node) => {
          executed.push(node.id);
        },
      }),
    ).rejects.toThrow(/Rejected by human reviewer/);

    expect(executed).toEqual(['ai']);
  });

      it('emits live NodeTrace snapshots with scoped inputs, attempts, and durationMs', async () => {
    const nodes = [
      { id: 'email', label: 'Email In' },
      { id: 'ai', label: 'AI Summary' },
      { id: 'save', label: 'Save Report' },
    ];
    const edges = [
      { from: 'email', to: 'ai' },
      { from: 'ai', to: 'save' },
    ];

    const latestTraces: Record<string, NodeTrace> = {};
    let aiTries = 0;

    await runWorkflow({
      nodes,
      edges,
      runId: 'run-55',
      retryPolicy: { maxRetries: 2, baseDelayMs: 5, timeoutMs: 200, jitterMs: 0 },
      onTraceUpdate: (trace) => {
        latestTraces[trace.nodeId] = trace;
      },
      executeNode: async (node) => {
        if (node.id === 'email') return { subject: 'VIP' };
        if (node.id === 'ai') {
          aiTries += 1;
          if (aiTries === 1) throw new Error('Transient 503');
          return { riskScore: 15 };
        }
        return { saved: true };
      },
    });

    expect(latestTraces.ai.waveIndex).toBe(1);
    expect(latestTraces.ai.attempts).toBe(2);
    expect(latestTraces.ai.input).toEqual({ email: { subject: 'VIP' } });
    expect(latestTraces.ai.output).toEqual({ riskScore: 15 });
    expect(latestTraces.ai.durationMs).toBeGreaterThanOrEqual(0);
    expect(latestTraces.ai.events.map((e) => e.status)).toEqual(['running', 'retrying', 'success']);

    expect(latestTraces.save.waveIndex).toBe(2);
    expect(latestTraces.save.input).toEqual({ ai: { riskScore: 15 } });
  });

  it('marks idempotent resumed nodes as cached with 0 attempts and 0ms duration', async () => {
    const nodes = [{ id: 'email', label: 'Email In' }];
    const completedKeys = new Set(['run-7:email']);
    let captured: NodeTrace | undefined;

    await runWorkflow({
      nodes,
      edges: [],
      runId: 'run-7',
      completedKeys,
      onTraceUpdate: (trace) => {
        captured = trace;
      },
      executeNode: async () => ({ fresh: true }),
    });

    expect(captured?.cached).toBe(true);
    expect(captured?.attempts).toBe(0);
    expect(captured?.durationMs).toBe(0);
    expect(captured?.status).toBe('success');
  });
});
import { describe, expect, it } from 'vitest';
import { runWorkflow } from './runner';
import type { NodeStatus } from './runner';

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
});
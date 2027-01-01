import { describe, expect, it } from 'vitest';
import type { CanvasNode } from '../canvas/geometry';
import { createDefaultNodeConfig } from './nodeConfig';
import { parseWorkflowJson, serializeWorkflow } from './workflowStore';

describe('Workflow Export/Import Store (Zod Validation)', () => {
  it('round-trips a valid workflow document with node configs intact', () => {
    const nodes: CanvasNode[] = [
      { id: 'n1', label: 'Trigger', x: 20, y: 40, config: createDefaultNodeConfig('webhook_trigger') },
      { id: 'n2', label: 'AI Check', x: 260, y: 40, config: createDefaultNodeConfig('ai_extract') },
    ];
    const edges = [{ from: 'n1', to: 'n2' }];

    const json = serializeWorkflow('Refund Guard', nodes, edges);
    const restored = parseWorkflowJson(json);

    expect(restored.version).toBe(1);
    expect(restored.name).toBe('Refund Guard');
    expect(restored.nodes).toEqual(nodes);
    expect(restored.edges).toEqual(edges);
  });

  it('rejects malformed JSON syntax cleanly', () => {
    expect(() => parseWorkflowJson('{ broken json')).toThrow(/Invalid JSON file/);
  });

  it('rejects unknown node config kind or out-of-range riskThreshold via Zod', () => {
    const badKind = JSON.stringify({
      version: 1,
      name: 'Bad',
      nodes: [{ id: 'a', label: 'A', x: 0, y: 0, config: { kind: 'magic_hack' } }],
      edges: [],
    });
    expect(() => parseWorkflowJson(badKind)).toThrow(/Invalid workflow file/);

    const badThreshold = JSON.stringify({
      version: 1,
      name: 'Bad Range',
      nodes: [
        {
          id: 'a',
          label: 'AI',
          x: 0,
          y: 0,
          config: { kind: 'ai_extract', prompt: 'hi', riskThreshold: 999, mode: 'healthy' },
        },
      ],
      edges: [],
    });
    expect(() => parseWorkflowJson(badThreshold)).toThrow(/riskThreshold/);
  });
});
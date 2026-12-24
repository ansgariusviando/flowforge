import { getExecutionWaves } from './dag';
import type { WorkflowEdge, WorkflowNode } from './dag';
import { executeWithRetry } from './resilience';
import type { RetryPolicy } from './resilience';

export type NodeStatus = 'idle' | 'running' | 'retrying' | 'success' | 'failed';

export interface DeadLetterEntry {
  runId: string;
  nodeId: string;
  error: string;
  failedAt: string;
}

export interface RunWorkflowOptions {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  executeNode: (node: WorkflowNode) => Promise<void>;
  retryPolicy?: RetryPolicy;
  runId?: string;
  completedKeys?: Set<string>;
  onStatusChange?: (nodeId: string, status: NodeStatus, detail?: string) => void;
  onDeadLetter?: (entry: DeadLetterEntry) => void;
}

const DEFAULT_POLICY: RetryPolicy = {
  maxRetries: 0,
  baseDelayMs: 0,
  timeoutMs: 30_000,
};

export async function runWorkflow({
  nodes,
  edges,
  executeNode,
  retryPolicy = DEFAULT_POLICY,
  runId = 'default-run',
  completedKeys,
  onStatusChange,
  onDeadLetter,
}: RunWorkflowOptions): Promise<string[][]> {
  const waves = getExecutionWaves(nodes, edges);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));

  for (const wave of waves) {
    await Promise.all(
      wave.map(async (nodeId) => {
        const node = nodeById.get(nodeId);
        if (!node) return;

        const idempotencyKey = `${runId}:${nodeId}`;
        if (completedKeys?.has(idempotencyKey)) {
          onStatusChange?.(nodeId, 'success', 'Cached (idempotent)');
          return;
        }

        onStatusChange?.(nodeId, 'running');
        try {
          await executeWithRetry(
            () => executeNode(node),
            retryPolicy,
            (info) => {
              onStatusChange?.(
                nodeId,
                'retrying',
                `Retry ${info.attempt}/${info.maxRetries} (${info.delayMs}ms)`,
              );
            },
          );
          completedKeys?.add(idempotencyKey);
          onStatusChange?.(nodeId, 'success');
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Node execution failed';
          onStatusChange?.(nodeId, 'failed', message);
          onDeadLetter?.({
            runId,
            nodeId,
            error: message,
            failedAt: new Date().toISOString(),
          });
          throw err;
        }
      }),
    );
  }

  return waves;
}
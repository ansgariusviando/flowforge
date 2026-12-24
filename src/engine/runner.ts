import type { ZodType } from 'zod';
import { validateNodeOutput } from './contracts';
import { getExecutionWaves } from './dag';
import type { WorkflowEdge, WorkflowNode } from './dag';
import { executeWithRetry } from './resilience';
import type { RetryPolicy } from './resilience';



export type NodeStatus =
  | 'idle'
  | 'running'
  | 'retrying'
  | 'waiting_approval'
  | 'success'
  | 'failed';

export interface DeadLetterEntry {
  runId: string;
  nodeId: string;
  error: string;
  failedAt: string;
}

export interface ApprovalRequest {
  runId: string;
  node: WorkflowNode;
  outputs: Record<string, unknown>;
}

export interface RunWorkflowOptions {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  executeNode: (node: WorkflowNode, outputs: Record<string, unknown>) => Promise<unknown>;
  retryPolicy?: RetryPolicy;
  runId?: string;
  completedKeys?: Set<string>;
  outputSchemas?: Record<string, ZodType<unknown>>;
  requiresApproval?: (node: WorkflowNode, outputs: Record<string, unknown>) => boolean;
  onApprovalRequired?: (request: ApprovalRequest) => Promise<boolean>;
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
  outputSchemas,
  requiresApproval,
  onApprovalRequired,
  onStatusChange,
  onDeadLetter,
}: RunWorkflowOptions): Promise<string[][]> {
  const waves = getExecutionWaves(nodes, edges);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const outputs: Record<string, unknown> = {};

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

        if (requiresApproval?.(node, outputs)) {
          onStatusChange?.(nodeId, 'waiting_approval', 'Awaiting human approval');
          const approved = onApprovalRequired
            ? await onApprovalRequired({ runId, node, outputs: { ...outputs } })
            : false;

          if (!approved) {
            const rejectionMsg = `Rejected by human reviewer at "${nodeId}"`;
            onStatusChange?.(nodeId, 'failed', rejectionMsg);
            onDeadLetter?.({
              runId,
              nodeId,
              error: rejectionMsg,
              failedAt: new Date().toISOString(),
            });
            throw new Error(rejectionMsg);
          }
        }

        onStatusChange?.(nodeId, 'running');
        try {
          const rawOutput = await executeWithRetry(
            () => executeNode(node, outputs),
            retryPolicy,
            (info) => {
              onStatusChange?.(
                nodeId,
                'retrying',
                `Retry ${info.attempt}/${info.maxRetries} (${info.delayMs}ms)`,
              );
            },
          );

          const schema = outputSchemas?.[nodeId];
          const validated = schema ? validateNodeOutput(nodeId, schema, rawOutput) : rawOutput;

          outputs[nodeId] = validated;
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
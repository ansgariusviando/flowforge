import type { ZodType } from 'zod';
import { validateNodeOutput } from './contracts';
import { getExecutionWaves } from './dag';
import type { WorkflowEdge, WorkflowNode } from './dag';
import { executeWithRetry } from './resilience';
import type { RetryPolicy } from './resilience';
import { appendTraceEvent, createInitialTrace, getUpstreamInput } from './trace';
import type { NodeTrace, TracePatch } from './trace';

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
  onTraceUpdate?: (trace: NodeTrace) => void;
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
  onTraceUpdate,
  onDeadLetter,
}: RunWorkflowOptions): Promise<string[][]> {
  const waves = getExecutionWaves(nodes, edges);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const outputs: Record<string, unknown> = {};

  for (const [waveIndex, wave] of waves.entries()) {
    await Promise.all(
      wave.map(async (nodeId) => {
        const node = nodeById.get(nodeId);
        if (!node) return;

        const idempotencyKey = `${runId}:${nodeId}`;
        const input = getUpstreamInput(nodeId, edges, outputs);
        let trace = createInitialTrace(runId, nodeId, waveIndex, input);
        const emitTrace = (status: NodeStatus, message: string, patch?: TracePatch) => {
          trace = appendTraceEvent(trace, status, message, patch);
          onTraceUpdate?.(trace);
        };

        if (completedKeys?.has(idempotencyKey)) {
          onStatusChange?.(nodeId, 'success', 'Cached (idempotent)');
          emitTrace('success', 'Cached (idempotent)', {
            cached: true,
            durationMs: 0,
            endedAt: new Date().toISOString(),
          });
          return;
        }

        if (requiresApproval?.(node, outputs)) {
          onStatusChange?.(nodeId, 'waiting_approval', 'Awaiting human approval');
          emitTrace('waiting_approval', 'Awaiting human approval');
          const approved = onApprovalRequired
            ? await onApprovalRequired({ runId, node, outputs: { ...outputs } })
            : false;

          if (!approved) {
            const rejectionMsg = `Rejected by human reviewer at "${nodeId}"`;
            const failedAt = new Date().toISOString();
            onStatusChange?.(nodeId, 'failed', rejectionMsg);
            emitTrace('failed', rejectionMsg, { error: rejectionMsg, endedAt: failedAt });
            onDeadLetter?.({ runId, nodeId, error: rejectionMsg, failedAt });
            throw new Error(rejectionMsg);
          }
        }

        const startedPerf = performance.now();
        const startedAt = new Date().toISOString();
        let attempts = 0;

        onStatusChange?.(nodeId, 'running');
        emitTrace('running', 'Execution started', { startedAt, attempts: 1 });

        try {
          const rawOutput = await executeWithRetry(
            () => {
              attempts += 1;
              return executeNode(node, outputs);
            },
            retryPolicy,
            (info) => {
              const retryMsg = `Retry ${info.attempt}/${info.maxRetries} (${info.delayMs}ms)`;
              onStatusChange?.(nodeId, 'retrying', retryMsg);
              emitTrace('retrying', retryMsg, { attempts });
            },
          );

          const schema = outputSchemas?.[nodeId];
          const validated = schema ? validateNodeOutput(nodeId, schema, rawOutput) : rawOutput;
          const durationMs = Math.max(0, Math.round(performance.now() - startedPerf));

          outputs[nodeId] = validated;
          completedKeys?.add(idempotencyKey);
          onStatusChange?.(nodeId, 'success');
          emitTrace('success', 'Completed', {
            attempts,
            durationMs,
            endedAt: new Date().toISOString(),
            output: validated,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Node execution failed';
          const durationMs = Math.max(0, Math.round(performance.now() - startedPerf));
          const failedAt = new Date().toISOString();

          onStatusChange?.(nodeId, 'failed', message);
          emitTrace('failed', message, {
            attempts,
            durationMs,
            endedAt: failedAt,
            error: message,
          });
          onDeadLetter?.({ runId, nodeId, error: message, failedAt });
          throw err;
        }
      }),
    );
  }

  return waves;
}
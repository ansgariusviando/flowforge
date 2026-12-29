
import type { WorkflowEdge } from "./dag";
import type { NodeStatus } from "./runner";

export interface TraceEvent {
    at: string;
    status: NodeStatus;
    message: string;
}

export interface NodeTrace {
    runId: string;
    nodeId: string;
    waveIndex: number;
    idempotencyKey: string;
    status: NodeStatus;
    attempts: number;
    cached: boolean;
    startedAt?: string;
    endedAt?: string;
    durationMs?: number;
    input: Record<string, unknown>;
    output?: unknown;
    error?: string;
    events: TraceEvent[];
}

export type TracePatch = Partial<Omit<NodeTrace, 'events' | 'status'>>;

export interface TraceSummary {
    total: number;
    succeeded: number;
    failed: number;
    active: number;
    cached: number;
}

export function getUpstreamInput(
    nodeId: string,
    edges: WorkflowEdge[],
    outputs: Record<string, unknown>,
): Record<string, unknown> {
    const scoped: Record<string, unknown> = {};
    for (const edge of edges) {
        if (edge.to === nodeId && edge.from in outputs) {
            scoped[edge.from] = outputs[edge.from]
        }
    }
    return scoped;
}

export function createInitialTrace(
    runId: string,
    nodeId: string,
    waveIndex: number,
    input: Record<string, unknown>,
): NodeTrace {
    return {
        runId,
        nodeId,
        waveIndex,
        idempotencyKey: `${runId}:${nodeId}`,
        status: 'idle',
        attempts: 0,
        cached: false,
        input: { ...input },
        events: [],
    };
}

export function appendTraceEvent(
    trace: NodeTrace,
    status: NodeStatus,
    message: string,
    patch: TracePatch = {},
    at: string = new Date().toISOString(),
): NodeTrace {
    const event: TraceEvent = { at, status, message };
    return {
        ...trace,
        ...patch,
        status,
        events: [...trace.events, event],
    };
}

export function summarizeTrace(traces: Record<string,
    NodeTrace>): TraceSummary {
        const list = Object.values(traces);
        let succeeded = 0;
        let failed = 0;
        let active = 0;
        let cached = 0;

        for (const trace of list) {
            if (trace.cached) cached +=1;
            if (trace.status === 'success') succeeded += 1;
            else if (trace.status === 'failed') failed += 1;
            else if (
                trace.status === 'running' ||
                trace.status === 'retrying' ||
                trace.status === 'waiting_approval'
            ) {
                active += 1;
        }
    }

    return { total: list.length, succeeded, failed, active, cached };
}


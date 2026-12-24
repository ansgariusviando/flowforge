import { getExecutionWaves } from "./dag";
import type { WorkflowEdge, WorkflowNode } from "./dag";

export type NodeStatus = 'idle' | 'running' | 'success' | 'failed';

export interface RunWorkflowOption {
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
    executeNode: (node: WorkflowNode) => Promise<void>;
    onStatusChange?:(nodeId: string, status: NodeStatus, error?: string) => void;    
}

export async function runWorkflow ({
    nodes,
    edges,
    executeNode,
    onStatusChange,
}: RunWorkflowOption): Promise<string[][]> {
    const waves = getExecutionWaves(nodes, edges);
    const nodeById = new Map(nodes.map((node) => [node.id, node]));

    for (const wave of waves) {
        await Promise.all(
            wave.map(async (nodeId) => {
                const node = nodeById.get(nodeId);
                if (!node) return;

                onStatusChange?.(nodeId, 'running');
                try{
                    await executeNode(node);
                    onStatusChange?.(nodeId, 'success');
                } catch (err) {
                    const message = err instanceof Error ? err.message : 'Node execution failed';
                    onStatusChange?.(nodeId, 'failed', message);
                    throw err;
                }
            }),
        );
    }
    return waves;
}
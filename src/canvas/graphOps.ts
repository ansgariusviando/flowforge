import type { WorkflowEdge } from "../engine/dag";
import type { CanvasNode } from './geometry';

export function connectEdge (
    edges: WorkflowEdge[],
    from: string,
    to: string,
): WorkflowEdge[]{
    if (from === to) return edges;
    const exists = edges.some((edge) => edge.from === from && edge.to === to);
    if (exists) return edges;
    return [...edges, { from, to }];
}

export function disconnectEdge(
    edges: WorkflowEdge[],
    from: string,
    to: string,
): WorkflowEdge[] {
    return edges.filter((edge) => !(edge.from === from && edge.to === to));
}

export function removeNodeAndEdges(
    nodes: CanvasNode[],
    edges: WorkflowEdge[],
    nodeId: string,
): { nodes: CanvasNode[]; edges: WorkflowEdge[] } {
    return {
        nodes: nodes.filter((node) => node.id !== nodeId),
        edges: edges.filter((edge) => edge.from !== nodeId && edge.to !== nodeId),
    };
}
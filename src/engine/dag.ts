export interface WorkflowNode {
    id: string;
    label: string;
}

export interface WorkflowEdge {
    from: string;
    to: string;
}

export function getExecutionOrder(
    nodes: WorkflowNode[],
    edges: WorkflowEdge[],
): string[] {
    const inDegree = new Map<string, number>();
    const nextNodes =new Map<string, string[]>();

    for (const node of nodes) {
        inDegree.set(node.id, 0);
        nextNodes.set(node.id, []);
    }

    for (const edge of edges) {
        nextNodes.get(edge.from)?.push(edge.to);
        inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
    }

    const queue: string[] =[];
    for (const[id, degree] of inDegree) {
        if(degree === 0) queue.push(id);
    }

    const order: string[] = [];
    while (queue.length > 0) {
        const current = queue.shift()!;
        order.push(current);
        
        for (const neighbor of nextNodes.get(current) ?? []) {
            const updated = (inDegree.get(neighbor) ?? 0) - 1;
            inDegree.set(neighbor, updated);
            if (updated === 0) queue.push(neighbor);
        }
    }

    if (order.length !== nodes.length) {
        throw new Error('Cycle detected: workflow cannot loop back to itself');
    }
    return order;
}
export interface WorkflowNode {
    id: string;
    label: string;
}

export interface WorkflowEdge {
    from: string;
    to: string;
}

export function getExecutionWaves(
    nodes: WorkflowNode[],
    edges: WorkflowEdge[],
): string[][] {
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

    let currentWave: string[] = [];
    for (const[id, degree] of inDegree) {
        if(degree === 0) currentWave.push(id);
    }

    const waves: string[][] = [];
    let processedCount = 0;

    while (currentWave.length > 0) {
        waves.push(currentWave);
        processedCount += currentWave.length;
        
        const nextWave: string[] = [];
        for (const current of currentWave) {
        for (const neighbor of nextNodes.get(current) ?? []) {
            const updated = (inDegree.get(neighbor) ?? 0) - 1;
            inDegree.set(neighbor, updated);
            if (updated === 0) nextWave.push(neighbor);
         }
        }
        currentWave = nextWave;
    }

    if (processedCount !== nodes.length) {
        throw new Error('Cycle detected: workflow cannot loop back to itself');
    }
    return waves;
}

export function getExecutionOrder (
    nodes: WorkflowNode[],
    edges: WorkflowEdge[],
): string[] {
    return getExecutionWaves(nodes, edges).flat();
}
import type { WorkflowEdge } from "../engine/dag";
import type { CanvasNode } from "./geometry";

export function generateStressGraph(
    cols = 20,
    rows = 25,
): { nodes: CanvasNode[]; edges: WorkflowEdge[] } {
    const nodes: CanvasNode[] = [];
    const edges: WorkflowEdge[] = [];

    for (let col = 0; col < cols; col++) {
        for(let row = 0; row < rows; row++) {
            const id = `n-${col}-${row}`;
            nodes.push ({
                id,
                label: `Worker ${col + 1}.${row + 1}`,
                x: col * 260 + 24,
                y: row * 124 + 24,
            });
            if (col > 0) {
                edges.push({ from: `n-${col - 1}-${row}`, to: id });
            }
        }
    }
    
    return { nodes, edges};
}
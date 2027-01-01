import type { WorkflowNode } from "../engine/dag";
import type { Point } from './viewport'
import type { NodeConfig } from "../engine/nodeConfig";

export interface CanvasNode extends WorkflowNode { 
    x: number;
    y: number;
    config?: NodeConfig;
}

export const NODE_WIDTH = 192;
export const NODE_HEIGHT = 88;

export function getOutputPort (node: CanvasNode): Point {
    return { x: node.x + NODE_WIDTH, y: node.y + NODE_HEIGHT / 2 };
}

export function getInputPort (node: CanvasNode): Point { 
    return { x: node.x, y: node.y + NODE_HEIGHT / 2};
}

export function getCubicBezierPath(from: Point, to: Point): string {
    const curveOffset = Math.max(54, Math.abs(to.x - from.x) * 0.450);
    return `M ${from.x} ${from.y} C ${from.x + curveOffset} ${from.y}, ${to.x - curveOffset} ${to.y}, ${to.x} ${to.y}`;
}
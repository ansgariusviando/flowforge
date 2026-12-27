import type { WorkflowEdge } from "../engine/dag";
import { NODE_HEIGHT, NODE_WIDTH } from "./geometry";
import type { CanvasNode } from "./geometry";
import { screenToWorld } from "./viewport";
import type { Viewport } from "./viewport";

export interface WorldRect {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

export function getVisibleWorldRect (
    viewport: Viewport,
    screenWidth: number,
    screenHeight: number,
    padding = 120,
): WorldRect {
    const topLeft = screenToWorld({ x: 0 - padding, y: 0 - padding }, viewport);
    const bottomRight = screenToWorld(
        { x: screenWidth + padding, y: screenHeight + padding },
        viewport,
    );
    return {
        minX: topLeft.x,
        minY: topLeft.y,
        maxX: bottomRight.x,
        maxY: bottomRight.y,
    };
}

export function isNodeVisible(node: CanvasNode, rect: WorldRect): boolean {
    return (
        node.x + NODE_WIDTH >= rect.minX &&
        node.x <= rect.maxX &&
        node.y + NODE_HEIGHT >= rect.minY &&
        node.y <= rect.maxY
    ); 
}

export function filterVisibleGraph(
    nodes: CanvasNode[],
    edges: WorkflowEdge[],
    rect: WorldRect,
): { visibleNodes: CanvasNode[]; visibleEdges: WorkflowEdge[] } {
    const visibleNodes = nodes.filter((node) => isNodeVisible(node, rect));
    const visibleIds = new Set(visibleNodes.map((node) => node.id));
    const visibleEdges = edges.filter(
        (edge) => visibleIds.has(edge.from) || visibleIds.has(edge.to),
    );
    return { visibleNodes, visibleEdges};
}
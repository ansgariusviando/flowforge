import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import {
  getCubicBezierPath,
  getInputPort,
  getOutputPort,
  NODE_HEIGHT,
  NODE_WIDTH,
} from '../canvas/geometry';
import type { CanvasNode } from '../canvas/geometry';
import { screenToWorld, zoomAtPoint } from '../canvas/viewport';
import type { Viewport } from '../canvas/viewport';
import type { WorkflowEdge } from '../engine/dag';
import type { NodeStatus } from '../engine/runner';
import './WorkflowCanvas.css';

interface WorkflowCanvasProps {
  nodes: CanvasNode[];
  edges: WorkflowEdge[];
  statuses: Record<string, NodeStatus>;
  details: Record<string, string>;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onResetLayout: () => void;
}

type DragState =
  | { type: 'pan'; startX: number; startY: number; originX: number; originY: number }
  | { type: 'node'; id: string; offsetX: number; offsetY: number }
  | null;

const INITIAL_VIEWPORT: Viewport = { x: 32, y: 24, scale: 1 };

export function WorkflowCanvas({
  nodes,
  edges,
  statuses,
  details,
  onMoveNode,
  onResetLayout,
}: WorkflowCanvasProps) {
  const [viewport, setViewport] = useState<Viewport>(INITIAL_VIEWPORT);
  const [isDragging, setIsDragging] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState>(null);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;

    function handleWheel(e: WheelEvent) {
      e.preventDefault();
      const target = shellRef.current;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const cursor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      setViewport((prev) => zoomAtPoint(prev, cursor, factor));
    }

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  function zoomCenter(factor: number) {
    const el = shellRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setViewport((prev) =>
      zoomAtPoint(prev, { x: rect.width / 2, y: rect.height / 2 }, factor),
    );
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('.canvas-hud')) return;

    const el = shellRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const screenPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };

    const nodeGroup = (e.target as Element).closest('[data-node-id]');
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);

    if (nodeGroup) {
      const id = nodeGroup.getAttribute('data-node-id');
      const node = nodes.find((item) => item.id === id);
      if (node) {
        const worldPt = screenToWorld(screenPt, viewport);
        dragRef.current = {
          type: 'node',
          id: node.id,
          offsetX: worldPt.x - node.x,
          offsetY: worldPt.y - node.y,
        };
        return;
      }
    }

    dragRef.current = {
      type: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      originX: viewport.x,
      originY: viewport.y,
    };
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.type === 'pan') {
      setViewport((prev) => ({
        ...prev,
        x: drag.originX + (e.clientX - drag.startX),
        y: drag.originY + (e.clientY - drag.startY),
      }));
      return;
    }

    const el = shellRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const worldPt = screenToWorld(
      { x: e.clientX - rect.left, y: e.clientY - rect.top },
      viewport,
    );
    onMoveNode(drag.id, Math.round(worldPt.x - drag.offsetX), Math.round(worldPt.y - drag.offsetY));
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setIsDragging(false);
  }

  function handleResetAll() {
    setViewport(INITIAL_VIEWPORT);
    onResetLayout();
  }

  const nodeMap = new Map(nodes.map((node) => [node.id, node]));

  return (
    <section
      ref={shellRef}
      className={`canvas-shell ${isDragging ? 'is-dragging' : ''}`}
      aria-label="Interactive workflow node canvas"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div className="canvas-hud">
        <button type="button" className="btn btn-secondary btn-compact" onClick={() => zoomCenter(0.88)}>
          -
        </button>
        <span className="canvas-zoom-readout">{Math.round(viewport.scale * 100)}%</span>
        <button type="button" className="btn btn-secondary btn-compact" onClick={() => zoomCenter(1.14)}>
          +
        </button>
        <button type="button" className="btn btn-secondary btn-compact" onClick={handleResetAll}>
          Reset View
        </button>
      </div>

      <p className="canvas-hint">Drag node to move · Drag canvas to pan · Wheel to zoom</p>

      <svg className="canvas-svg">
        <defs>
          <pattern
            id="flowforge-grid"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}
          >
            <circle cx="2" cy="2" r="1.2" className="canvas-grid-dot" />
          </pattern>
        </defs>

        <rect width="100%" height="100%" fill="url(#flowforge-grid)" />

        <g transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.scale})`}>
          {edges.map((edge, idx) => {
            const fromNode = nodeMap.get(edge.from);
            const toNode = nodeMap.get(edge.to);
            if (!fromNode || !toNode) return null;
            const isBackward = fromNode.x > toNode.x;
            return (
              <path
                key={`${edge.from}-${edge.to}-${idx}`}
                d={getCubicBezierPath(getOutputPort(fromNode), getInputPort(toNode))}
                className={`canvas-edge ${isBackward ? 'canvas-edge-cycle' : ''}`}
              />
            );
          })}

          {nodes.map((node) => {
            const status = statuses[node.id] ?? 'idle';
            const rawDetail = details[node.id] ?? '';
            const shortDetail =
              rawDetail.length > 26 ? `${rawDetail.slice(0, 25)}…` : rawDetail;

            return (
              <g
                key={node.id}
                data-node-id={node.id}
                className={`canvas-node status-${status}`}
                transform={`translate(${node.x}, ${node.y})`}
              >
                <rect
                  width={NODE_WIDTH}
                  height={NODE_HEIGHT}
                  rx="10"
                  className="canvas-node-rect"
                />
                <circle cx="0" cy={NODE_HEIGHT / 2} r="5" className="canvas-port-in" />
                <circle cx={NODE_WIDTH} cy={NODE_HEIGHT / 2} r="5" className="canvas-port-out" />

                <text x="14" y="22" className="canvas-node-id">
                  {node.id}
                </text>
                <text x="14" y="44" className="canvas-node-title">
                  {node.label}
                </text>
                <text x="14" y="64" className="canvas-node-status">
                  {status}
                </text>
                {shortDetail && (
                  <text x="14" y="79" className="canvas-node-detail">
                    {shortDetail}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </section>
  );
}
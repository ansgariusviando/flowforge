import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { filterVisibleGraph, getVisibleWorldRect } from '../canvas/culling';
import {
  getCubicBezierPath,
  getInputPort,
  getOutputPort,
  NODE_HEIGHT,
  NODE_WIDTH,
} from '../canvas/geometry';
import type { CanvasNode } from '../canvas/geometry';
import { screenToWorld, zoomAtPoint } from '../canvas/viewport';
import type { Point, Viewport } from '../canvas/viewport';
import type { WorkflowEdge } from '../engine/dag';
import type { NodeStatus } from '../engine/runner';
import type { NodeTrace } from '../engine/trace';
import './WorkflowCanvas.css';

interface WorkflowCanvasProps {
  nodes: CanvasNode[];
  edges: WorkflowEdge[];
  statuses: Record<string, NodeStatus>;
  details: Record<string, string>;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onNodeDragStart: () => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onNodeDragEnd: (moved: boolean) => void;
  onConnectEdge: (from: string, to: string) => void;
  onDisconnectEdge: (from: string, to: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onResetLayout: () => void;
  traces?: Record<string, NodeTrace>;
}

type DragState =
  | { type: 'pan'; startX: number; startY: number; originX: number; originY: number }
  | { type: 'node'; id: string; offsetX: number; offsetY: number; moved: boolean }
  | { type: 'connect'; fromId: string }
  | null;

const INITIAL_VIEWPORT: Viewport = { x: 32, y: 24, scale: 1 };

export function WorkflowCanvas({
  nodes,
  edges,
  statuses,
  details,
  selectedNodeId,
  onSelectNode,
  onNodeDragStart,
  onMoveNode,
  onNodeDragEnd,
  onConnectEdge,
  onDisconnectEdge,
  onDeleteNode,
  onResetLayout,
  traces = {},
}: WorkflowCanvasProps) {
  const [viewport, setViewport] = useState<Viewport>(INITIAL_VIEWPORT);
  const [canvasSize, setCanvasSize] = useState({ width: 900, height: 432 });
  const [cullingEnabled, setCullingEnabled] = useState(true);
  const [fps, setFps] = useState(60);
  const [isDragging, setIsDragging] = useState(false);
  const [wirePreview, setWirePreview] = useState<{ fromId: string; to: Point } | null>(null);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState>(null);


  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;

    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box && box.width > 0 && box.height > 0) {
        setCanvasSize({ width: box.width, height: box.height });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let frames = 0;
    let lastTime = performance.now();
    let rafId = 0;

    function tick(now: number) {
      frames += 1;
      if (now - lastTime >= 500) {
        setFps(Math.round((frames * 1000) / (now - lastTime)));
        frames = 0;
        lastTime = now;
      }
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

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
    const targetEl = e.target as Element;
    if (
      targetEl.closest('.canvas-hud') ||
      targetEl.closest('.canvas-perf-hud') ||
      targetEl.closest('[data-delete-node]') ||
      targetEl.closest('[data-edge-key]')
    ) {
      return;
    }

    const el = shellRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const screenPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const worldPt = screenToWorld(screenPt, viewport);

    const outPort = targetEl.closest('[data-port-out]');
    if (outPort) {
      const fromId = outPort.getAttribute('data-port-out');
      if (fromId) {
        e.currentTarget.setPointerCapture(e.pointerId);
        setIsDragging(true);
        dragRef.current = { type: 'connect', fromId };
        setWirePreview({ fromId, to: worldPt });
        return;
      }
    }

    const nodeGroup = targetEl.closest('[data-node-id]');
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);

    if (nodeGroup) {
      const id = nodeGroup.getAttribute('data-node-id');
      const node = nodes.find((item) => item.id === id);
      if (node) {
        onSelectNode(node.id);
        onNodeDragStart();
        dragRef.current = {
          type: 'node',
          id: node.id,
          offsetX: worldPt.x - node.x,
          offsetY: worldPt.y - node.y,
          moved: false,
        };
        return;
      }
    }

    onSelectNode(null);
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

    if (drag.type === 'connect') {
      setWirePreview({ fromId: drag.fromId, to: worldPt });
      return;
    }

    drag.moved = true;
    onMoveNode(
      drag.id,
      Math.round(worldPt.x - drag.offsetX),
      Math.round(worldPt.y - drag.offsetY),
    );
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag?.type === 'node') {
      onNodeDragEnd(drag.moved);
    }

    if (drag?.type === 'connect' && shellRef.current) {
      const rect = shellRef.current.getBoundingClientRect();
      const worldPt = screenToWorld(
        { x: e.clientX - rect.left, y: e.clientY - rect.top },
        viewport,
      );
      const targetNode = nodes.find(
        (node) =>
          node.id !== drag.fromId &&
          worldPt.x >= node.x - 18 &&
          worldPt.x <= node.x + NODE_WIDTH + 6 &&
          worldPt.y >= node.y - 8 &&
          worldPt.y <= node.y + NODE_HEIGHT + 8,
      );
      if (targetNode) {
        onConnectEdge(drag.fromId, targetNode.id);
      }
    }

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setWirePreview(null);
    setIsDragging(false);
  }

  function handleResetAll() {
    setViewport(INITIAL_VIEWPORT);
    onResetLayout();
  }

  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const { visibleNodes, visibleEdges } = cullingEnabled
    ? filterVisibleGraph(
        nodes,
        edges,
        getVisibleWorldRect(viewport, canvasSize.width, canvasSize.height),
      )
    : { visibleNodes: nodes, visibleEdges: edges };

  const previewFromNode = wirePreview ? nodeMap.get(wirePreview.fromId) : undefined;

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
      <div className="canvas-perf-hud">
        <span className={fps >= 50 ? 'canvas-fps-good' : 'canvas-fps-low'}>{fps} FPS</span>
        <span>
          Rendered: {visibleNodes.length}/{nodes.length}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-compact"
          onClick={() => setCullingEnabled((prev) => !prev)}
        >
          Culling: {cullingEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="canvas-hud">
        <button type="button" className="btn btn-secondary btn-compact" onClick={() => zoomCenter(0.88)}>
          -
        </button>
        <span className="canvas-zoom-readout">{Math.round(viewport.scale * 100)}%</span>
        <button type="button" className="btn btn-secondary btn-compact" onClick={() => zoomCenter(1.14)}>
          +
        </button>
        <button type="button" className="btn btn-secondary btn-compact" onClick={handleResetAll}>
          Reset Graph
        </button>
      </div>

      <p className="canvas-hint">
        Drag green port to connect · Click cable to cut · Ctrl+Z Undo · Tab + Arrows/Del
      </p>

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
          {visibleEdges.map((edge, idx) => {
            const fromNode = nodeMap.get(edge.from);
            const toNode = nodeMap.get(edge.to);
            if (!fromNode || !toNode) return null;
            const isBackward = fromNode.x > toNode.x;
            const isUpstream = selectedNodeId !== null && edge.to === selectedNodeId;
            const pathD = getCubicBezierPath(getOutputPort(fromNode), getInputPort(toNode));
            const edgeKey = `${edge.from}-${edge.to}-${idx}`;

            return (
              <g
                key={edgeKey}
                data-edge-key={edgeKey}
                className="canvas-edge-group"
                onClick={() => onDisconnectEdge(edge.from, edge.to)}
              >
                <title>Click to disconnect {edge.from} -&gt; {edge.to}</title>
                <path
                  d={pathD}
                  className={`canvas-edge ${isBackward ? 'canvas-edge-cycle' : ''}`}
                />
                <path d={pathD} className={`canvas-edge ${isBackward ? 'cavas-edge-cycle' : ''} ${isUpstream ? 'canvas-edge-upstream' : ''}`} />
              </g>
            );
          })}

          {wirePreview && previewFromNode && (
            <path
              d={getCubicBezierPath(getOutputPort(previewFromNode), wirePreview.to)}
              className="canvas-edge-preview"
            />
          )}

          {visibleNodes.map((node) => {
            const status = statuses[node.id] ?? 'idle';
            const rawDetail = details[node.id] ?? '';
            const shortDetail =
              rawDetail.length > 26 ? `${rawDetail.slice(0, 25)}…` : rawDetail;
            const isSelected = selectedNodeId === node.id;
            const trace = traces[node.id];
            const metricLabel = trace?.cached
            ? 'cached'
            : trace?.durationMs !== undefined
            ? trace.attempts > 1
            ? `${trace.durationMs}ms · ${trace.attempts}x`
            : `${trace.durationMs}ms`
            : '';

            return (
              <g
                key={node.id}
                role="button"
                tabIndex={0}
                aria-label={`${node.label}, status ${status}`}
                aria-pressed={isSelected}
                data-node-id={node.id}
                className={`canvas-node status-${status} ${isSelected ? 'is-selected' : ''}`}
                transform={`translate(${node.x}, ${node.y})`}
                onFocus={() => onSelectNode(node.id)}
              >
                <rect
                  width={NODE_WIDTH}
                  height={NODE_HEIGHT}
                  rx="10"
                  className="canvas-node-rect"
                />
                <circle cx="0" cy={NODE_HEIGHT / 2} r="5.5" className="canvas-port-in" />
                <circle
                  cx={NODE_WIDTH}
                  cy={NODE_HEIGHT / 2}
                  r="6.5"
                  data-port-out={node.id}
                  className="canvas-port-out"
                >
                  <title>Drag from output port to connect</title>
                </circle>

                <text x="14" y="22" className="canvas-node-id">
                  {node.id}
                </text>
                <text
                  x={NODE_WIDTH - 18}
                  y="22"
                  data-delete-node={node.id}
                  className="canvas-node-delete"
                  onClick={() => onDeleteNode(node.id)}
                >
                  ×
                </text>
                <text x="14" y="44" className="canvas-node-title">
                  {node.label}
                </text>
                <text x="14" y="64" className="canvas-node-status">
                  {status}
                </text>
                {metricLabel && (
                  <text x={NODE_WIDTH - 14} y='64' textAnchor='end'
                  className='canvas-node-metric'>
                {metricLabel}
                  </text>
                )}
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
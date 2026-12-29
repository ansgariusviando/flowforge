import type { CanvasNode } from '../canvas/geometry';
import { summarizeTrace } from '../engine/trace';
import type { NodeTrace } from '../engine/trace';
import './TraceInspector.css';

interface TraceInspectorProps {
    runId: string | null;
    nodes: CanvasNode[];
    traces: Record<string, NodeTrace>;
    selectedNodeId: string | null;
    onSelectNode: (nodeId: string | null) => void;
}

function formatPayload(value: unknown): string {
    if (value === undefined) return '-';
    try {
        return JSON.stringify(value, null, 2);
    } catch {
        return String(value);
    }
}

function formatDuration(trace?: NodeTrace): string {
    if (!trace) return 'idle';
    if (trace.cached) return 'cached · 0ms';
  if (trace.durationMs === undefined) return trace.status;
  return `${trace.durationMs}ms`;
}

export function TraceInspector({
  runId,
  nodes,
  traces,
  selectedNodeId,
  onSelectNode,
}: TraceInspectorProps) {
  const summary = summarizeTrace(traces);
  const selectedNode = selectedNodeId
    ? nodes.find((node) => node.id === selectedNodeId) ?? null
    : null;
  const selectedTrace = selectedNodeId ? traces[selectedNodeId] : undefined;

  return (
    <aside className="inspector" aria-label="Live execution trace inspector">
      <div className="inspector-header">
        <div className="inspector-heading">
          <h2>{selectedNode ? selectedNode.label : 'Trace Inspector'}</h2>
          <span className="inspector-run">{runId ?? 'No active run'}</span>
        </div>
        {selectedNode && (
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={() => onSelectNode(null)}
          >
            All Nodes
          </button>
        )}
      </div>

      {!selectedNode ? (
        <div className="inspector-body">
          <div className="inspector-stats">
            <div className="stat-box">
              <span className="stat-label">Done</span>
              <strong className="stat-value stat-success">{summary.succeeded}</strong>
            </div>
            <div className="stat-box">
              <span className="stat-label">Active</span>
              <strong className="stat-value stat-active">{summary.active}</strong>
            </div>
            <div className="stat-box">
              <span className="stat-label">Failed</span>
              <strong className="stat-value stat-failed">{summary.failed}</strong>
            </div>
            <div className="stat-box">
              <span className="stat-label">Cached</span>
              <strong className="stat-value">{summary.cached}</strong>
            </div>
          </div>

          <p className="inspector-hint">
            Click a node on the canvas or pick one below to inspect payloads and latency.
          </p>

          <ul className="inspector-node-list">
            {nodes.slice(0, 20).map((node) => {
              const trace = traces[node.id];
              const status = trace?.status ?? 'idle';
              return (
                <li key={node.id}>
                  <button
                    type="button"
                    className="inspector-node-row"
                    onClick={() => onSelectNode(node.id)}
                  >
                    <span className="node-row-label">{node.label}</span>
                    <span className={`trace-pill pill-${status}`}>
                      {formatDuration(trace)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {nodes.length > 20 && (
            <p className="inspector-hint">
              Showing first 20 of {nodes.length} nodes. Click any node on the canvas to inspect it.
            </p>
          )}
        </div>
      ) : !selectedTrace ? (
        <div className="inspector-body">
          <p className="inspector-hint">
            No trace captured yet for <strong>{selectedNode.id}</strong>. Click{' '}
            <strong>Run New Workflow</strong> to record live inputs, outputs, and latency.
          </p>
        </div>
      ) : (
        <div className="inspector-body">
          <div className="inspector-meta-row">
            <span className={`trace-pill pill-${selectedTrace.status}`}>
              {selectedTrace.cached ? 'cached' : selectedTrace.status}
            </span>
            <span className="inspector-key">{selectedTrace.idempotencyKey}</span>
          </div>

          <div className="inspector-metrics">
            <div className="stat-box">
              <span className="stat-label">Wave</span>
              <strong className="stat-value">#{selectedTrace.waveIndex}</strong>
            </div>
            <div className="stat-box">
              <span className="stat-label">Latency</span>
              <strong className="stat-value">
                {selectedTrace.durationMs !== undefined ? `${selectedTrace.durationMs}ms` : '…'}
              </strong>
            </div>
            <div className="stat-box">
              <span className="stat-label">Attempts</span>
              <strong className="stat-value">
                {selectedTrace.cached ? '0 (hit)' : `${selectedTrace.attempts}x`}
              </strong>
            </div>
          </div>

          <section className="trace-section">
            <h3>Upstream Input</h3>
            <pre className="trace-json">
              {Object.keys(selectedTrace.input).length > 0
                ? formatPayload(selectedTrace.input)
                : '(trigger / no upstream inputs)'}
            </pre>
          </section>

          {selectedTrace.error ? (
            <section className="trace-section">
              <h3>Error (Dead-Letter)</h3>
              <pre className="trace-json trace-json-error">{selectedTrace.error}</pre>
            </section>
          ) : (
            <section className="trace-section">
              <h3>Output</h3>
              <pre className="trace-json">{formatPayload(selectedTrace.output)}</pre>
            </section>
          )}

          <section className="trace-section">
            <h3>Timeline ({selectedTrace.events.length})</h3>
            <ul className="trace-timeline">
              {selectedTrace.events.map((ev, idx) => (
                <li key={`${ev.at}-${idx}`} className="timeline-item">
                  <span className={`trace-pill pill-${ev.status}`}>{ev.status}</span>
                  <span>{ev.message}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </aside>
  );
}
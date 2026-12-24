import { useState } from 'react';
import { getExecutionWaves } from './engine/dag';
import type { WorkflowEdge, WorkflowNode } from './engine/dag';
import { runWorkflow } from './engine/runner';
import type { NodeStatus } from './engine/runner';
import './App.css';

const NODES: WorkflowNode[] = [
  { id: 'email', label: 'Email In' },
  { id: 'ai', label: 'AI Summary' },
  { id: 'spam', label: 'Spam Check' },
  { id: 'save', label: 'Save Report' },
];

const VALID_EDGES: WorkflowEdge[] = [
  { from: 'email', to: 'ai' },
  { from: 'email', to: 'spam' },
  { from: 'ai', to: 'save' },
  { from: 'spam', to: 'save' },
];

const WAVES = getExecutionWaves(NODES, VALID_EDGES);
const NODE_MAP = new Map(NODES.map((node) => [node.id, node]));

const NODE_DELAY_MS: Record<string, number> = {
  email: 500,
  ai: 1100,
  spam: 550,
  save: 600,
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function App() {
  const [statuses, setStatuses] = useState<Record<string, NodeStatus>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [hasCycleBug, setHasCycleBug] = useState(false);
  const [failAiNode, setFailAiNode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleRun() {
    setIsRunning(true);
    setErrorMessage(null);
    setStatuses({});

    const edges: WorkflowEdge[] = hasCycleBug
      ? [...VALID_EDGES, { from: 'save', to: 'email' }]
      : VALID_EDGES;

    try {
      await runWorkflow({
        nodes: NODES,
        edges,
        onStatusChange: (nodeId, status) => {
          setStatuses((prev) => ({ ...prev, [nodeId]: status }));
        },
        executeNode: async (node) => {
          await wait(NODE_DELAY_MS[node.id] ?? 600);
          if (failAiNode && node.id === 'ai') {
            throw new Error('AI Summary timed out (504 Gateway Timeout)');
          }
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown workflow error';
      setErrorMessage(message);
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <main className="studio">
      <header className="studio-header">
        <span className="badge">FlowForge v0.2 · Parallel Waves</span>
        <h1>Workflow Execution Runner</h1>
        <p className="subtitle">
          DAG waves + Promise.all runner — watch parallel branches fire simultaneously.
        </p>
      </header>

      <section className="controls">
        <button className="btn btn-primary" onClick={handleRun} disabled={isRunning}>
          {isRunning ? 'Running...' : 'Run Workflow'}
        </button>

        <button
          className={`btn ${hasCycleBug ? 'btn-danger-active' : 'btn-secondary'}`}
          onClick={() => setHasCycleBug((prev) => !prev)}
          disabled={isRunning}
        >
          {hasCycleBug ? 'Cycle Bug: ON (Save → Email)' : 'Inject Cycle Bug'}
        </button>

        <button
          className={`btn ${failAiNode ? 'btn-danger-active' : 'btn-secondary'}`}
          onClick={() => setFailAiNode((prev) => !prev)}
          disabled={isRunning}
        >
          {failAiNode ? 'AI Crash: ON' : 'Simulate AI Crash'}
        </button>
      </section>

      {errorMessage && (
        <div className="error-banner" role="alert">
          <strong>Execution Halted:</strong> {errorMessage}
        </div>
      )}

      <section className="canvas" aria-label="Parallel workflow graph">
        {WAVES.map((wave, waveIndex) => (
          <div className="wave-group" key={waveIndex}>
            <div className="wave-column">
              <span className="wave-label">
                Wave {waveIndex + 1}
                {wave.length > 1 ? ' · Parallel' : ''}
              </span>
              {wave.map((nodeId) => {
                const node = NODE_MAP.get(nodeId);
                if (!node) return null;
                const status = statuses[node.id] ?? 'idle';
                return (
                  <article className={`node-card status-${status}`} key={node.id}>
                    <span className="node-id">{node.id}</span>
                    <h2 className="node-title">{node.label}</h2>
                    <span className="node-status">{status}</span>
                  </article>
                );
              })}
            </div>
            {waveIndex < WAVES.length - 1 && (
              <span className="edge-arrow" aria-hidden="true">→</span>
            )}
          </div>
        ))}
      </section>

      {hasCycleBug && (
        <p className="cycle-note">
          Active loop injected: Save Report (save) → Email In (email)
        </p>
      )}
    </main>
  );
}
import { useState } from "react";
import { getExecutionOrder } from "./engine/dag";
import type { WorkflowNode, WorkflowEdge } from "./engine/dag";
import './App.css';

type NodeStatus = 'idle' | 'running' | 'success';

const NODES: WorkflowNode[] = [
  { id: 'a', label: 'Email In'},
  { id: 'b', label: 'AI Summary'},
  { id: 'c', label: 'Send Slack'},
];

const VALID_EDGES: WorkflowEdge [] = [
  { from: 'a', to: 'b'},
  { from: 'b', to: 'c'},
];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function App() {
  const [statuses, setStatuses] = useState<Record<string, NodeStatus>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [hasCycleBug, setHasCyclebug] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleRun () {
    setIsRunning(true);
    setErrorMessage(null);
    setStatuses({});

    const edges: WorkflowEdge[] = hasCycleBug
    ? [...VALID_EDGES, { from: 'c', to: 'a'}]
    : VALID_EDGES;

    try {
      const order = getExecutionOrder(NODES, edges);

      for (const nodeId of order) {
        setStatuses((prev) => ({ ...prev, [nodeId]: 'running'}));
        await wait(650);
        setStatuses((prev) => ({ ...prev, [nodeId]: 'success'}));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unkown workflow error';
      setErrorMessage(message);
    } finally {
      setIsRunning(false);
    }
  }
return (
    <main className="studio">
      <header className="studio-header">
        <span className="badge">FlowForge v0.1</span>
        <h1>Workflow Execution Runner</h1>
        <p className="subtitle">
          Powered by your Kahn&apos;s DAG engine — watch nodes execute in topological order.
        </p>
      </header>

      <section className="controls">
        <button className="btn btn-primary" onClick={handleRun} disabled={isRunning}>
          {isRunning ? 'Running...' : 'Run Workflow'}
        </button>

        <button
          className={`btn ${hasCycleBug ? 'btn-danger-active' : 'btn-secondary'}`}
          onClick={() => setHasCyclebug((prev) => !prev)}
          disabled={isRunning}
        >
          {hasCycleBug ? 'Cycle Bug: ON (C → A)' : 'Inject Cycle Bug (C → A)'}
        </button>
      </section>

      {errorMessage && (
        <div className="error-banner" role="alert">
          <strong>Engine Blocked Execution:</strong> {errorMessage}
        </div>
      )}

      <section className="canvas" aria-label="Workflow graph">
        {NODES.map((node, index) => {
          const status = statuses[node.id] ?? 'idle';
          return (
            <div className="node-group" key={node.id}>
              <article className={`node-card status-${status}`}>
                <span className="node-id">Step {index + 1}</span>
                <h2 className="node-title">{node.label}</h2>
                <span className="node-status">{status}</span>
              </article>
              {index < NODES.length - 1 && (
                <span className="edge-arrow" aria-hidden="true">→</span>
              )}
            </div>
          );
        })}
      </section>

      {hasCycleBug && (
        <p className="cycle-note">
          Active loop injected: Send Slack (c) → Email In (a)
        </p>
      )}
    </main>
  );
}
import { useRef, useState } from 'react';
import { AiSummaryOutputSchema } from './engine/contracts';
import type { AiSummaryOutput } from './engine/contracts';
import { getExecutionWaves } from './engine/dag';
import type { WorkflowEdge, WorkflowNode } from './engine/dag';
import { runWorkflow } from './engine/runner';
import type { DeadLetterEntry, NodeStatus } from './engine/runner';
import './App.css';

type AiMode = 'approval' | 'hallucinate' | 'healthy' | 'flaky' | 'crash';

interface PendingApproval {
  nodeLabel: string;
  summary: string;
  riskScore: number;
  resolve: (approved: boolean) => void;
}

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
  email: 350,
  ai: 600,
  spam: 400,
  save: 400,
};

const NEXT_AI_MODE: Record<AiMode, AiMode> = {
  approval: 'hallucinate',
  hallucinate: 'flaky',
  flaky: 'crash',
  crash: 'healthy',
  healthy: 'approval',
};

const AI_MODE_LABEL: Record<AiMode, string> = {
  approval: 'AI Mode: High-Risk $500 (Human Approval)',
  hallucinate: 'AI Mode: Hallucination (Zod Reject)',
  flaky: 'AI Mode: Flaky (2x Hiccup -> Auto-Retry)',
  crash: 'AI Mode: Hard Crash (Dead-Letter)',
  healthy: 'AI Mode: Healthy (Auto-Pass)',
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function App() {
  const [statuses, setStatuses] = useState<Record<string, NodeStatus>>({});
  const [details, setDetails] = useState<Record<string, string>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [hasCycleBug, setHasCycleBug] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode>('approval');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deadLetters, setDeadLetters] = useState<DeadLetterEntry[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);

  const completedKeysRef = useRef<Set<string>>(new Set());

  function handleDecision(approved: boolean) {
    if (!pendingApproval) return;
    pendingApproval.resolve(approved);
    setPendingApproval(null);
  }

  async function executeRun(resumePrevious: boolean) {
    setIsRunning(true);
    setErrorMessage(null);
    setPendingApproval(null);
    setStatuses({});
    setDetails({});

    const runId =
      resumePrevious && activeRunId
        ? activeRunId
        : `run-${String(Date.now()).slice(-4)}`;

    if (!resumePrevious) {
      completedKeysRef.current = new Set();
      setActiveRunId(runId);
    }

    const edges: WorkflowEdge[] = hasCycleBug
      ? [...VALID_EDGES, { from: 'save', to: 'email' }]
      : VALID_EDGES;

    let aiAttempts = 0;

    try {
      await runWorkflow({
        nodes: NODES,
        edges,
        runId,
        completedKeys: completedKeysRef.current,
        outputSchemas: { ai: AiSummaryOutputSchema },
        retryPolicy: {
          maxRetries: 2,
          baseDelayMs: 400,
          timeoutMs: 3000,
          jitterMs: 80,
        },
        requiresApproval: (node, outputs) => {
          const aiOutput = outputs.ai as AiSummaryOutput | undefined;
          return node.id === 'save' && Boolean(aiOutput?.requiresApproval);
        },
        onApprovalRequired: ({ node, outputs }) =>
          new Promise<boolean>((resolve) => {
            const aiOutput = outputs.ai as AiSummaryOutput | undefined;
            setPendingApproval({
              nodeLabel: node.label,
              summary: aiOutput?.summary ?? 'High-risk action requires approval',
              riskScore: aiOutput?.riskScore ?? 0,
              resolve,
            });
          }),
        onStatusChange: (nodeId, status, detail) => {
          setStatuses((prev) => ({ ...prev, [nodeId]: status }));
          setDetails((prev) => ({ ...prev, [nodeId]: detail ?? '' }));
        },
        onDeadLetter: (entry) => {
          setDeadLetters((prev) => [entry, ...prev].slice(0, 5));
        },
        executeNode: async (node) => {
          await wait(NODE_DELAY_MS[node.id] ?? 450);
          if (node.id === 'ai') {
            aiAttempts++;
            if (aiMode === 'flaky' && aiAttempts <= 2) {
              throw new Error(`504 AI Hiccup (#${aiAttempts})`);
            }
            if (aiMode === 'crash') {
              throw new Error('503 AI Service Unavailable');
            }
            if (aiMode === 'hallucinate') {
              return {
                summary: 'ok',
                riskScore: 'super high',
                requiresApproval: false,
              };
            }
            if (aiMode === 'approval') {
              return {
                summary: 'Customer demands $500 refund on invoice #402.',
                riskScore: 92,
                requiresApproval: true,
              };
            }
            return {
              summary: 'Routine support inquiry handled normally.',
              riskScore: 15,
              requiresApproval: false,
            };
          }
          return { ok: true };
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown workflow error';
      setErrorMessage(message);
    } finally {
      setPendingApproval(null);
      setIsRunning(false);
    }
  }

  return (
    <main className="studio">
      <header className="studio-header">
        <span className="badge">FlowForge v0.4 · Zod Contracts + Human-in-the-Loop</span>
        <h1>Workflow Execution Runner</h1>
        <p className="subtitle">
          Parallel DAG + Resilience + Idempotency + Zod Schema Guard + Human Approval Gate.
        </p>
      </header>

      <section className="controls">
        <button className="btn btn-primary" onClick={() => executeRun(false)} disabled={isRunning}>
          {isRunning ? 'Running...' : 'Run New Workflow'}
        </button>

        {activeRunId && (
          <button
            className="btn btn-secondary"
            onClick={() => executeRun(true)}
            disabled={isRunning}
          >
            Resume {activeRunId} (Idempotent)
          </button>
        )}

        <button
          className={`btn ${
            aiMode === 'crash' || aiMode === 'hallucinate'
              ? 'btn-danger-active'
              : aiMode === 'flaky' || aiMode === 'approval'
                ? 'btn-warn-active'
                : 'btn-secondary'
          }`}
          onClick={() => setAiMode((prev) => NEXT_AI_MODE[prev])}
          disabled={isRunning}
        >
          {AI_MODE_LABEL[aiMode]}
        </button>

        <button
          className={`btn ${hasCycleBug ? 'btn-danger-active' : 'btn-secondary'}`}
          onClick={() => setHasCycleBug((prev) => !prev)}
          disabled={isRunning}
        >
          {hasCycleBug ? 'Cycle Bug: ON' : 'Inject Cycle Bug'}
        </button>
      </section>

      {pendingApproval && (
        <section className="approval-panel" role="dialog" aria-label="Human approval required">
          <h2>Human Approval Gate · {pendingApproval.nodeLabel}</h2>
          <p className="approval-meta">
            <strong>Risk Score: {pendingApproval.riskScore}/100</strong> — {pendingApproval.summary}
          </p>
          <div className="approval-actions">
            <button className="btn btn-approve" onClick={() => handleDecision(true)}>
              Approve &amp; Continue
            </button>
            <button className="btn btn-reject" onClick={() => handleDecision(false)}>
              Reject &amp; Halt
            </button>
          </div>
        </section>
      )}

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
                const detail = details[node.id];
                return (
                  <article className={`node-card status-${status}`} key={node.id}>
                    <span className="node-id">{node.id}</span>
                    <h2 className="node-title">{node.label}</h2>
                    <span className="node-status">{status}</span>
                    {detail && <p className="node-detail">{detail}</p>}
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

      {deadLetters.length > 0 && (
        <section className="dlq-panel" aria-label="Dead-letter trace">
          <div className="dlq-header">
            <h2>Dead-Letter Trace (Black Box)</h2>
            <button className="btn btn-secondary" onClick={() => setDeadLetters([])}>
              Clear
            </button>
          </div>
          <ul className="dlq-list">
            {deadLetters.map((item, idx) => (
              <li key={`${item.runId}-${item.nodeId}-${idx}`} className="dlq-item">
                <span className="dlq-meta">
                  [{item.runId}] node:{item.nodeId}
                </span>
                <span>{item.error}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
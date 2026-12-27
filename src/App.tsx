import { useEffect, useRef, useState } from 'react';
import type { CanvasNode } from './canvas/geometry';
import { connectEdge, disconnectEdge, removeNodeAndEdges } from './canvas/graphOps';
import { WorkflowCanvas } from './components/WorkflowCanvas';
import { AiSummaryOutputSchema } from './engine/contracts';
import type { AiSummaryOutput } from './engine/contracts';
import type { WorkflowEdge } from './engine/dag';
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

const INITIAL_NODES: CanvasNode[] = [
  { id: 'email', label: 'Email In', x: 24, y: 145 },
  { id: 'ai', label: 'AI Summary', x: 300, y: 55 },
  { id: 'spam', label: 'Spam Check', x: 300, y: 235 },
  { id: 'save', label: 'Save Report', x: 580, y: 145 },
];

const INITIAL_EDGES: WorkflowEdge[] = [
  { from: 'email', to: 'ai' },
  { from: 'email', to: 'spam' },
  { from: 'ai', to: 'save' },
  { from: 'spam', to: 'save' },
];

const NODE_PRESETS = ['Slack Notify', 'Webhook Out', 'HTTP Fetch', 'Audit Log', 'DB Write'];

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
  const [nodes, setNodes] = useState<CanvasNode[]>(INITIAL_NODES);
  const [edges, setEdges] = useState<WorkflowEdge[]>(INITIAL_EDGES);
  const [statuses, setStatuses] = useState<Record<string, NodeStatus>>({});
  const [details, setDetails] = useState<Record<string, string>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode>('approval');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deadLetters, setDeadLetters] = useState<DeadLetterEntry[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const completedKeysRef = useRef<Set<string>>(new Set());
  const nextStepRef = useRef(1);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const hasCycleEdge = edges.some((edge) => edge.from === 'save' && edge.to === 'email');

  function handleMoveNode(nodeId: string, x: number, y: number) {
    setNodes((prev) =>
      prev.map((node) => (node.id === nodeId ? { ...node, x, y } : node)),
    );
  }

  function handleConnectEdge(from: string, to: string) {
    setEdges((prev) => connectEdge(prev, from, to));
  }

  function handleDisconnectEdge(from: string, to: string) {
    setEdges((prev) => disconnectEdge(prev, from, to));
  }

  function handleDeleteNode(nodeId: string) {
    const result = removeNodeAndEdges(nodes, edges, nodeId);
    setNodes(result.nodes);
    setEdges(result.edges);
  }

  function handleAddNode() {
    const num = nextStepRef.current;
    nextStepRef.current += 1;
    const label = NODE_PRESETS[(num - 1) % NODE_PRESETS.length];
    const newNode: CanvasNode = {
      id: `step-${num}`,
      label,
      x: 580 + ((num - 1) % 3) * 40,
      y: 265 + ((num - 1) % 3) * 32,
    };
    setNodes((prev) => [...prev, newNode]);
  }

  function handleToggleCycleBug() {
    setEdges((prev) =>
      hasCycleEdge
        ? disconnectEdge(prev, 'save', 'email')
        : connectEdge(prev, 'save', 'email'),
    );
  }

  function handleResetLayout() {
    nextStepRef.current = 1;
    setNodes(INITIAL_NODES);
    setEdges(INITIAL_EDGES);
    setStatuses({});
    setDetails({});
    setErrorMessage(null);
  }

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

    let aiAttempts = 0;

    try {
      await runWorkflow({
        nodes,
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
        <div className="header-top">
          <span className="badge">FlowForge v0.6 · Interactive Graph Editor</span>
          <button
            className="btn btn-secondary btn-compact"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? 'Light Matte' : 'Dark Matte'}
          </button>
        </div>
        <h1>Visual Workflow Studio</h1>
        <p className="subtitle">
          Add nodes, wire ports with Bezier cables, cut edges, and run your custom DAG live.
        </p>
      </header>

      <section className="controls">
        <button className="btn btn-primary" onClick={() => executeRun(false)} disabled={isRunning}>
          {isRunning ? 'Running...' : 'Run New Workflow'}
        </button>

        <button className="btn btn-secondary" onClick={handleAddNode} disabled={isRunning}>
          + Add Node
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
          className={`btn ${hasCycleEdge ? 'btn-danger-active' : 'btn-secondary'}`}
          onClick={handleToggleCycleBug}
          disabled={isRunning}
        >
          {hasCycleEdge ? 'Cycle Bug: ON' : 'Inject Cycle Bug'}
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

      <WorkflowCanvas
        nodes={nodes}
        edges={edges}
        statuses={statuses}
        details={details}
        onMoveNode={handleMoveNode}
        onConnectEdge={handleConnectEdge}
        onDisconnectEdge={handleDisconnectEdge}
        onDeleteNode={handleDeleteNode}
        onResetLayout={handleResetLayout}
      />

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
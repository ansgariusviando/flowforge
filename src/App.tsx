import { useEffect, useRef, useState } from 'react';
import type { CanvasNode } from './canvas/geometry';
import { generateStressGraph } from './canvas/stressGraph';
import { connectEdge, disconnectEdge, removeNodeAndEdges } from './canvas/graphOps';
import {
  canRedo,
  canUndo,
  createHistory,
  DEFAULT_MAX_HISTORY,
  pushHistory,
  redoHistory,
  undoHistory,
} from './canvas/history';
import type { HistoryState } from './canvas/history';
import { WorkflowCanvas } from './components/WorkflowCanvas';
import { AiSummaryOutputSchema } from './engine/contracts';
import type { AiSummaryOutput } from './engine/contracts';
import type { WorkflowEdge } from './engine/dag';
import { runWorkflow } from './engine/runner';
import type { DeadLetterEntry, NodeStatus } from './engine/runner';
import './App.css';
import { TraceInspector } from './components/TraceInspector';
import type { NodeTrace } from './engine/trace';
import { NodeConfigPanel } from './components/NodeConfigPanel';
import { createDefaultNodeConfig, evaluateNodeConfig } from './engine/nodeConfig';
import type { NodeConfig } from './engine/nodeConfig';
import { getUpstreamInput } from './engine/trace';
import { WorkflowPersistenceBar } from './components/WorkflowPersistenceBar';
import { DEFAULT_PRESET } from './engine/presets';
import type { WorkflowPreset } from './engine/presets';
import type { WorkflowDocument } from './engine/workflowStore';
import { loadWorkflowDraft, saveWorkflowDraft } from './storage/indexedDb';
import { CloudWorkspaceBar } from './components/CloudWorkspaceBar';


interface GraphSnapshot {
  nodes: CanvasNode[];
  edges: WorkflowEdge[];
}

interface PendingApproval {
  nodeLabel: string;
  summary: string;
  riskScore: number;
  resolve: (approved: boolean) => void;
}

const INITIAL_GRAPH: GraphSnapshot = {
  nodes: DEFAULT_PRESET.nodes,
  edges: DEFAULT_PRESET.edges,
};

const NODE_PRESETS = ['Slack Notify', 'Webhook Out', 'HTTP Fetch', 'Audit Log', 'DB Write'];

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function App() {
  const [history, setHistory] = useState<HistoryState<GraphSnapshot>>(() =>
    createHistory(INITIAL_GRAPH),
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, NodeStatus>>({});
  const [details, setDetails] = useState<Record<string, string>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deadLetters, setDeadLetters] = useState<DeadLetterEntry[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const completedKeysRef = useRef<Set<string>>(new Set());
  const nextStepRef = useRef(1);
  const dragStartGraphRef = useRef<GraphSnapshot | null>(null);
  const [traces, setTraces] = useState<Record<string,NodeTrace>>({});

  const [sidebarTab, setSidebarTab] = useState<'config' | 'trace'> ('config');

  const { nodes, edges } = history.present;

  const [workflowName, setWorkflowName] = useState(DEFAULT_PRESET.name);
  const [saveStatus, setSaveStatus] = useState('Local draft ready');
  const hydratedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void loadWorkflowDraft()
      .then((draft) => {
        if (cancelled) return;
        if (draft) {
          setWorkflowName(draft.name);
          setHistory(createHistory({ nodes: draft.nodes, edges: draft.edges }));
          setSaveStatus('Restored from IndexedDB');
        }
        hydratedRef.current = true;
      })
      .catch(() => {
        hydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveWorkflowDraft({
        version: 1,
        name: workflowName,
        nodes,
        edges,
        savedAt: new Date().toISOString(),
      })
        .then(() => setSaveStatus('Saved to IndexedDB'))
        .catch(() => setSaveStatus('Save failed'));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [workflowName, nodes, edges]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isRunning) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setHistory((prev) => (e.shiftKey ? redoHistory(prev) : undoHistory(prev)));
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        setHistory((prev) => redoHistory(prev));
        return;
      }

      if (!selectedNodeId) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        setHistory((prev) =>
          pushHistory(prev, removeNodeAndEdges(prev.present.nodes, prev.present.edges, selectedNodeId)),
        );
        setSelectedNodeId(null);
        return;
      }

      const step = e.shiftKey ? 48 : 16;
      const deltaMap: Record<string, [number, number]> = {
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
      };
      const delta = deltaMap[e.key];
      if (delta) {
        e.preventDefault();
        const [dx, dy] = delta;
        setHistory((prev) =>
          pushHistory(prev, {
            ...prev.present,
            nodes: prev.present.nodes.map((node) =>
              node.id === selectedNodeId ? { ...node, x: node.x + dx, y: node.y + dy } : node,
            ),
          }),
        );
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRunning, selectedNodeId]);

  const hasCycleEdge = edges.some((edge) => edge.from === 'save' && edge.to === 'email');

  function commitGraph(updater: (current: GraphSnapshot) => GraphSnapshot) {
    setHistory((prev) => {
      const next = updater(prev.present);
      return next === prev.present ? prev : pushHistory(prev, next);
    });
  }

  function handleNodeDragStart() {
    dragStartGraphRef.current = history.present;
  }

  function handleMoveNode(nodeId: string, x: number, y: number) {
    setHistory((prev) => ({
      ...prev,
      present: {
        ...prev.present,
        nodes: prev.present.nodes.map((node) =>
          node.id === nodeId ? { ...node, x, y } : node,
        ),
      },
    }));
  }

  function handleNodeDragEnd(moved: boolean) {
    const beforeDrag = dragStartGraphRef.current;
    dragStartGraphRef.current = null;
    if (!moved || !beforeDrag) return;
    setHistory((prev) => ({
      past: [...prev.past, beforeDrag].slice(-DEFAULT_MAX_HISTORY),
      present: prev.present,
      future: [],
    }));
  }

  function handleConnectEdge(from: string, to: string) {
    commitGraph((cur) => {
      const nextEdges = connectEdge(cur.edges, from, to);
      return nextEdges === cur.edges ? cur : { ...cur, edges: nextEdges };
    });
  }

  function handleDisconnectEdge(from: string, to: string) {
    commitGraph((cur) => ({ ...cur, edges: disconnectEdge(cur.edges, from, to) }));
  }

  function handleDeleteNode(nodeId: string) {
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
    commitGraph((cur) => removeNodeAndEdges(cur.nodes, cur.edges, nodeId));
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
      config: createDefaultNodeConfig('condition'),
    };
    commitGraph((cur) => ({ ...cur, nodes: [...cur.nodes, newNode] }));
    setSelectedNodeId(newNode.id);
    setSidebarTab('config');
  }

  function handleUpdateLabel(nodeId: string, label: string) {
  commitGraph((cur) => ({
    ...cur,
    nodes: cur.nodes.map((node) => (node.id === nodeId ? { ...node, label } : node)),
  }));
}

function handleUpdateConfig(nodeId: string, config: NodeConfig) {
  commitGraph((cur) => ({
    ...cur,
    nodes: cur.nodes.map((node) => (node.id === nodeId ? { ...node, config } : node)),
  }));
}

  function handleToggleCycleBug() {
    commitGraph((cur) => ({
      ...cur,
      edges: hasCycleEdge
        ? disconnectEdge(cur.edges, 'save', 'email')
        : connectEdge(cur.edges, 'save', 'email'),
    }));
  }

  function handleResetLayout() {
    nextStepRef.current = 1;
    setSelectedNodeId(null);
    commitGraph(() => INITIAL_GRAPH);
    setStatuses({});
    setDetails({});
    setErrorMessage(null);
    setTraces({});
  }
  function handleSelectPreset(preset: WorkflowPreset) {
    nextStepRef.current = 1;
    setWorkflowName(preset.name);
    setSelectedNodeId(null);
    setStatuses({});
    setDetails({});
    setTraces({});
    setErrorMessage(null);
    commitGraph(() => ({ nodes: preset.nodes, edges: preset.edges}));
  }

  function handleImportWorkflow(doc: WorkflowDocument) {
    nextStepRef.current = 1;
    setWorkflowName(doc.name);
    setSelectedNodeId(null);
    setStatuses({});
    setDetails({});
    setTraces({});
    setErrorMessage(null);
    commitGraph(() => ({ nodes: doc.nodes, edges: doc.edges}));
    setSaveStatus('imported JSON');
  } 
  
  function handleStressTest() {
  setSelectedNodeId(null);
  setStatuses({});
  setDetails({});
  setErrorMessage(null);
  commitGraph(() => generateStressGraph(20, 25));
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
    setSidebarTab('trace');

    const runId =
      resumePrevious && activeRunId
        ? activeRunId
        : `run-${String(Date.now()).slice(-4)}`;

    if (!resumePrevious) {
      completedKeysRef.current = new Set();
      setActiveRunId(runId);
    }

    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    const attemptsByNode = new Map<string, number>();
    const outputSchemas = Object.fromEntries(
      nodes
        .filter((n) => n.config?.kind === 'ai_extract')
        .map((n) => [n.id, AiSummaryOutputSchema]),
    );

    const findApprovalTrigger = (
      nodeId: string,
      outputs: Record<string, unknown>,
    ): Partial<AiSummaryOutput> | undefined => {
      const upstream = getUpstreamInput(nodeId, edges, outputs);
      for (const val of Object.values(upstream)) {
        const candidate = val as Partial<AiSummaryOutput> | undefined;
        if (candidate?.requiresApproval) return candidate;
      }
      return undefined;
    };

    try {
      await runWorkflow({
        nodes,
        edges,
        runId,
        completedKeys: completedKeysRef.current,
        outputSchemas,
        retryPolicy: {
          maxRetries: 2,
          baseDelayMs: 400,
          timeoutMs: 3000,
          jitterMs: 80,
        },
       requiresApproval: (node, outputs) => Boolean(findApprovalTrigger(node.id, outputs)),
        onApprovalRequired: ({ node, outputs }) =>
          new Promise<boolean>((resolve) => {
            const trigger = findApprovalTrigger(node.id, outputs);
            setPendingApproval({
              nodeLabel: node.label,
              summary: trigger?.summary ?? 'High-risk action requires approval',
              riskScore: trigger?.riskScore ?? 0,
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
        onTraceUpdate: (trace) => {
          setTraces((prev) => ({ ...prev, [trace.nodeId]: trace }));
        },
        executeNode: async (node, outputs) => {
          await wait(350);
          const canvasNode = nodeById.get(node.id);
          const config = canvasNode?.config ?? createDefaultNodeConfig('transform');
          const upstream = getUpstreamInput(node.id, edges, outputs);
          const attempt = (attemptsByNode.get(node.id) ?? 0) + 1;
          attemptsByNode.set(node.id, attempt);
          return evaluateNodeConfig(config, upstream, attempt);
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

  const selectedNode = selectedNodeId
    ? nodes.find((node) => node.id === selectedNodeId) ?? null
    : null;

 

  return (
    <main className="studio">
      <header className="studio-header">
        <div className="header-top">
          <span className="badge">FlowForge v0.13 · Multi-Tenant Postgres Studio</span>
          <button
            className="btn btn-secondary btn-compact"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? 'Light Matte' : 'Dark Matte'}
          </button>
        </div>
        <h1>Visual Workflow Studio</h1>
        <p className="subtitle">
          Figma-grade Undo/Redo (Ctrl+Z / Ctrl+Shift+Z), keyboard navigation, and live DAG execution.
        </p>
      </header>

      <CloudWorkspaceBar
      workflowName={workflowName}
      nodes={nodes}
      edges={edges}
      disabled={isRunning}
      onRenameWorkflow={setWorkflowName}
      onLoadWorkflow={handleImportWorkflow}
      onCloudError={(msg) => setErrorMessage(msg)}
      />

      <WorkflowPersistenceBar
        workflowName={workflowName}
        nodes={nodes}
        edges={edges}
        saveStatus={saveStatus}
        disabled={isRunning}
        onSelectPreset={handleSelectPreset}
        onImportWorkflow={handleImportWorkflow}
        onImportError={(msg) => setErrorMessage(msg)}
      />

      <section className="controls">
        <button className="btn btn-primary" onClick={() => executeRun(false)} disabled={isRunning}>
          {isRunning ? 'Running...' : 'Run New Workflow'}
        </button>

        <button className='btn btn-secondary' onClick={handleStressTest} disabled=
        {isRunning}>
           Stress Test: 500 Nodes
        </button>

        <button className="btn btn-secondary" onClick={handleAddNode} disabled={isRunning}>
          + Add Node
        </button>

        <button
          className="btn btn-secondary"
          onClick={() => setHistory((prev) => undoHistory(prev))}
          disabled={isRunning || !canUndo(history)}
          title="Undo (Ctrl+Z)"
        >
          Undo{history.past.length > 0 ? ` (${history.past.length})` : ''}
        </button>

        <button
          className="btn btn-secondary"
          onClick={() => setHistory((prev) => redoHistory(prev))}
          disabled={isRunning || !canRedo(history)}
          title="Redo (Ctrl+Shift+Z)"
        >
          Redo{history.future.length > 0 ? ` (${history.future.length})` : ''}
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

      <div className='studio-workspace'>
      <WorkflowCanvas
        nodes={nodes}
        edges={edges}
        statuses={statuses}
        details={details}
        traces={traces}
        selectedNodeId={selectedNodeId}
        onSelectNode={setSelectedNodeId}
        onNodeDragStart={handleNodeDragStart}
        onMoveNode={handleMoveNode}
        onNodeDragEnd={handleNodeDragEnd}
        onConnectEdge={handleConnectEdge}
        onDisconnectEdge={handleDisconnectEdge}
        onDeleteNode={handleDeleteNode}
        onResetLayout={handleResetLayout}
      />

       <section className="sidebar-panel" aria-label="Node configuration and trace panel">
          <div className="sidebar-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === 'config'}
              className={`sidebar-tab ${sidebarTab === 'config' ? 'is-active' : ''}`}
              onClick={() => setSidebarTab('config')}
            >
              Config
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === 'trace'}
              className={`sidebar-tab ${sidebarTab === 'trace' ? 'is-active' : ''}`}
              onClick={() => setSidebarTab('trace')}
            >
              Trace
            </button>
          </div>

          {sidebarTab === 'config' ? (
            <div className="sidebar-content">
              <NodeConfigPanel
                node={selectedNode}
                disabled={isRunning}
                onUpdateLabel={handleUpdateLabel}
                onUpdateConfig={handleUpdateConfig}
              />
            </div>
          ) : (
            <TraceInspector
              runId={activeRunId}
              nodes={nodes}
              traces={traces}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
            />
          )}
        </section>
        </div>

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
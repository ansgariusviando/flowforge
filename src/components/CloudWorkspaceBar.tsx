import { useEffect, useState } from 'react';
import type { CanvasNode } from '../canvas/geometry';
import type { WorkflowEdge } from '../engine/dag';
import type { WorkflowDocument } from '../engine/workflowStore';
import {
  deleteCloudWorkflow,
  listCloudWorkflows,
  saveCloudWorkflow,
  type CloudWorkflowRecord,
} from '../storage/cloudApi';
import './CloudWorkspaceBar.css';

const WORKSPACES = [
  { id: 'ws_alpha', label: 'Alpha Team (ws_alpha)' },
  { id: 'ws_beta', label: 'Beta Team (ws_beta)' },
  { id: 'ws_sandbox', label: 'Public Sandbox (ws_sandbox)' },
] as const;

interface CloudWorkspaceBarProps {
  workflowName: string;
  nodes: CanvasNode[];
  edges: WorkflowEdge[];
  disabled: boolean;
  onRenameWorkflow: (name: string) => void;
  onLoadWorkflow: (doc: WorkflowDocument) => void;
  onCloudError: (message: string) => void;
}

export function CloudWorkspaceBar({
  workflowName,
  nodes,
  edges,
  disabled,
  onRenameWorkflow,
  onLoadWorkflow,
  onCloudError,
}: CloudWorkspaceBarProps) {
  const [workspaceId, setWorkspaceId] = useState<string>(WORKSPACES[0].id);
  const [records, setRecords] = useState<CloudWorkflowRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeCloudId, setActiveCloudId] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<string>('Postgres ready');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void listCloudWorkflows(workspaceId)
      .then((items) => {
        if (cancelled) return;
        setRecords(items);
        setSelectedId(items[0]?.id ?? '');
        setCloudStatus(`${items.length} saved in ${workspaceId}`);
      })
      .catch(() => {
        if (cancelled) return;
        setRecords([]);
        setSelectedId('');
        setCloudStatus('API offline (local mode)');
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  function handleWorkspaceChange(nextWorkspaceId: string) {
    setWorkspaceId(nextWorkspaceId);
    setActiveCloudId(null);
    setSelectedId('');
    setCloudStatus(`Switching to ${nextWorkspaceId}...`);
  }

  async function handleSaveCloud() {
    setBusy(true);
    try {
      const doc: WorkflowDocument = {
        version: 1,
        name: workflowName.trim() || 'Untitled Workflow',
        nodes,
        edges,
        savedAt: new Date().toISOString(),
      };
      const saved = await saveCloudWorkflow(workspaceId, doc, activeCloudId);
      const items = await listCloudWorkflows(workspaceId);
      setRecords(items);
      setActiveCloudId(saved.id);
      setSelectedId(saved.id);
      setCloudStatus(`Synced to Postgres (${workspaceId})`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Cloud save failed';
      onCloudError(message);
    } finally {
      setBusy(false);
    }
  }

  function handleLoadSelected() {
    const target = records.find((item) => item.id === selectedId);
    if (!target) return;
    setActiveCloudId(target.id);
    onLoadWorkflow(target.definition);
    setCloudStatus(`Loaded "${target.name}"`);
  }

  async function handleDeleteSelected() {
    if (!selectedId) return;
    setBusy(true);
    try {
      await deleteCloudWorkflow(workspaceId, selectedId);
      if (activeCloudId === selectedId) {
        setActiveCloudId(null);
      }
      const items = await listCloudWorkflows(workspaceId);
      setRecords(items);
      setSelectedId(items[0]?.id ?? '');
      setCloudStatus(`${items.length} saved in ${workspaceId}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Cloud delete failed';
      onCloudError(message);
    } finally {
      setBusy(false);
    }
  }

  const controlsDisabled = disabled || busy;

  return (
    <section className="cloud-bar" aria-label="PostgreSQL workspace sync">
      <div className="cloud-group">
        <label className="cloud-field">
          <span>Workspace</span>
          <select
            aria-label="Active workspace"
            value={workspaceId}
            disabled={controlsDisabled}
            onChange={(e) => handleWorkspaceChange(e.target.value)}
          >
            {WORKSPACES.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.label}
              </option>
            ))}
          </select>
        </label>

        <label className="cloud-field">
          <span>Workflow</span>
          <input
            type="text"
            aria-label="Workflow name"
            value={workflowName}
            disabled={controlsDisabled}
            onChange={(e) => onRenameWorkflow(e.target.value)}
          />
        </label>

        <button
          type="button"
          className="btn btn-primary btn-compact"
          disabled={controlsDisabled}
          onClick={() => void handleSaveCloud()}
        >
          {activeCloudId ? 'Update in Postgres' : 'Save to Postgres'}
        </button>
      </div>

      <div className="cloud-group">
        <select
          className="cloud-select"
          aria-label="Cloud workflows"
          value={selectedId}
          disabled={controlsDisabled || records.length === 0}
          onChange={(e) => setSelectedId(e.target.value)}
        >
          {records.length === 0 ? (
            <option value="">No cloud workflows</option>
          ) : (
            records.map((rec) => (
              <option key={rec.id} value={rec.id}>
                {rec.name}
              </option>
            ))
          )}
        </select>

        <button
          type="button"
          className="btn btn-secondary btn-compact"
          disabled={controlsDisabled || !selectedId}
          onClick={handleLoadSelected}
        >
          Load Cloud
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-compact"
          disabled={controlsDisabled || !selectedId}
          onClick={() => void handleDeleteSelected()}
        >
          Delete Cloud
        </button>

        <span className="cloud-pill">{cloudStatus}</span>
      </div>
    </section>
  );
}
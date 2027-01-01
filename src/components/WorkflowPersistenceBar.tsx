import { useRef } from 'react';
import type { ChangeEvent } from 'react';
import type { CanvasNode } from '../canvas/geometry';
import type { WorkflowEdge } from '../engine/dag';
import { WORKFLOW_PRESETS } from '../engine/presets';
import type { WorkflowPreset } from '../engine/presets';
import { parseWorkflowJson, serializeWorkflow } from '../engine/workflowStore';
import type { WorkflowDocument } from '../engine/workflowStore';
import './workflowPersistenceBar.css';

interface WorkflowPersistenceBarProps {
  workflowName: string;
  nodes: CanvasNode[];
  edges: WorkflowEdge[];
  saveStatus: string;
  disabled: boolean;
  onSelectPreset: (preset: WorkflowPreset) => void;
  onImportWorkflow: (doc: WorkflowDocument) => void;
  onImportError: (message: string) => void;
}

export function WorkflowPersistenceBar({
  workflowName,
  nodes,
  edges,
  saveStatus,
  disabled,
  onSelectPreset,
  onImportWorkflow,
  onImportError,
}: WorkflowPersistenceBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function handleExport() {
    const json = serializeWorkflow(workflowName, nodes, edges);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = workflowName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.href = url;
    link.download = `${safeName || 'flowforge-workflow'}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const doc = parseWorkflowJson(text);
      onImportWorkflow(doc);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to import JSON';
      onImportError(message);
    }
  }

  return (
    <section className="persistence-bar" aria-label="Workflow templates and storage">
      <div className="persistence-group">
        <label className="preset-label">
          <span>Demo Preset</span>
          <select
            aria-label="Load demo preset"
            disabled={disabled}
            value=""
            onChange={(e) => {
              const found = WORKFLOW_PRESETS.find((p) => p.id === e.target.value);
              if (found) onSelectPreset(found);
            }}
          >
            <option value="" disabled>
              {workflowName}
            </option>
            {WORKFLOW_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="btn btn-secondary btn-compact"
          onClick={handleExport}
          disabled={disabled}
        >
          Export JSON
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-compact"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
        >
          Import JSON
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="visually-hidden"
          onChange={(e) => void handleFileChange(e)}
        />
      </div>

      <span className="save-pill" role="status" aria-live="polite">
        {saveStatus}
      </span>
    </section>
  );
}
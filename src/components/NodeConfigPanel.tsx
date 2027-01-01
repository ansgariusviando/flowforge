import type { CanvasNode } from '../canvas/geometry';
import { createDefaultNodeConfig, NODE_KIND_LABELS } from '../engine/nodeConfig';
import type { AiSimMode, NodeConfig, NodeKind } from '../engine/nodeConfig';
import './NodeConfigPanel.css';

interface NodeConfigPanelProps {
  node: CanvasNode | null;
  disabled: boolean;
  onUpdateLabel: (nodeId: string, label: string) => void;
  onUpdateConfig: (nodeId: string, config: NodeConfig) => void;
}

const NODE_KINDS = Object.keys(NODE_KIND_LABELS) as NodeKind[];

export function NodeConfigPanel({
  node,
  disabled,
  onUpdateLabel,
  onUpdateConfig,
}: NodeConfigPanelProps) {
  if (!node) {
    return (
      <div className="config-empty">
        <p>Select any node on the canvas to edit its label, type, and runtime settings.</p>
      </div>
    );
  }

  const config = node.config ?? createDefaultNodeConfig('transform');

  function handleKindChange(nextKind: NodeKind) {
    if (!node) return;
    onUpdateConfig(node.id, createDefaultNodeConfig(nextKind));
  }

  return (
    <form className="config-form" onSubmit={(e) => e.preventDefault()}>
      <label className="config-field">
        <span>Node Label</span>
        <input
          type="text"
          value={node.label}
          disabled={disabled}
          onChange={(e) => onUpdateLabel(node.id, e.target.value)}
        />
      </label>

      <label className="config-field">
        <span>Node Type</span>
        <select
          value={config.kind}
          disabled={disabled}
          onChange={(e) => handleKindChange(e.target.value as NodeKind)}
        >
          {NODE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {NODE_KIND_LABELS[kind]}
            </option>
          ))}
        </select>
      </label>

      {config.kind === 'webhook_trigger' && (
        <>
          <label className="config-field">
            <span>Webhook Path</span>
            <input
              type="text"
              value={config.path}
              disabled={disabled}
              onChange={(e) => onUpdateConfig(node.id, { ...config, path: e.target.value })}
            />
          </label>
          <label className="config-field">
            <span>Sample JSON Payload</span>
            <textarea
              rows={3}
              value={config.samplePayload}
              disabled={disabled}
              onChange={(e) =>
                onUpdateConfig(node.id, { ...config, samplePayload: e.target.value })
              }
            />
          </label>
        </>
      )}

      {config.kind === 'http_request' && (
        <>
          <label className="config-field">
            <span>HTTP Method</span>
            <select
              value={config.method}
              disabled={disabled}
              onChange={(e) =>
                onUpdateConfig(node.id, {
                  ...config,
                  method: e.target.value as 'GET' | 'POST',
                })
              }
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
            </select>
          </label>
          <label className="config-field">
            <span>Endpoint URL</span>
            <input
              type="text"
              value={config.url}
              disabled={disabled}
              onChange={(e) => onUpdateConfig(node.id, { ...config, url: e.target.value })}
            />
          </label>
          <label className="config-field">
            <span>Simulated HTTP Status</span>
            <select
              value={config.simulatedStatus}
              disabled={disabled}
              onChange={(e) =>
                onUpdateConfig(node.id, {
                  ...config,
                  simulatedStatus: Number(e.target.value),
                })
              }
            >
              <option value={200}>200 OK</option>
              <option value={201}>201 Created</option>
              <option value={401}>401 Unauthorized</option>
              <option value={503}>503 Service Unavailable</option>
            </select>
          </label>
        </>
      )}

      {config.kind === 'transform' && (
        <>
          <label className="config-field">
            <span>Output Key</span>
            <input
              type="text"
              value={config.outputKey}
              disabled={disabled}
              onChange={(e) =>
                onUpdateConfig(node.id, { ...config, outputKey: e.target.value })
              }
            />
          </label>
          <label className="config-field">
            <span>Output Value / Template</span>
            <input
              type="text"
              value={config.template}
              disabled={disabled}
              onChange={(e) =>
                onUpdateConfig(node.id, { ...config, template: e.target.value })
              }
            />
          </label>
        </>
      )}

      {config.kind === 'condition' && (
        <>
          <label className="config-field">
            <span>Upstream Numeric Field</span>
            <input
              type="text"
              value={config.field}
              disabled={disabled}
              onChange={(e) => onUpdateConfig(node.id, { ...config, field: e.target.value })}
            />
          </label>
          <div className="config-row">
            <label className="config-field">
              <span>Operator</span>
              <select
                value={config.operator}
                disabled={disabled}
                onChange={(e) =>
                  onUpdateConfig(node.id, {
                    ...config,
                    operator: e.target.value as 'gt' | 'lt' | 'eq',
                  })
                }
              >
                <option value="gt">&gt; Greater</option>
                <option value="lt">&lt; Less</option>
                <option value="eq">= Equal</option>
              </select>
            </label>
            <label className="config-field">
              <span>Threshold</span>
              <input
                type="number"
                value={config.threshold}
                disabled={disabled}
                onChange={(e) =>
                  onUpdateConfig(node.id, {
                    ...config,
                    threshold: Number(e.target.value),
                  })
                }
              />
            </label>
          </div>
        </>
      )}

      {config.kind === 'ai_extract' && (
        <>
          <label className="config-field">
            <span>Prompt Instruction</span>
            <textarea
              rows={3}
              value={config.prompt}
              disabled={disabled}
              onChange={(e) => onUpdateConfig(node.id, { ...config, prompt: e.target.value })}
            />
          </label>
          <label className="config-field">
            <span>Approval Risk Threshold (0–100)</span>
            <input
              type="number"
              min={0}
              max={100}
              value={config.riskThreshold}
              disabled={disabled}
              onChange={(e) =>
                onUpdateConfig(node.id, {
                  ...config,
                  riskThreshold: Number(e.target.value),
                })
              }
            />
          </label>
          <label className="config-field">
            <span>Simulation Mode</span>
            <select
              value={config.mode}
              disabled={disabled}
              onChange={(e) =>
                onUpdateConfig(node.id, {
                  ...config,
                  mode: e.target.value as AiSimMode,
                })
              }
            >
              <option value="approval">High-Risk $500 (Human Approval)</option>
              <option value="healthy">Healthy (Auto-Pass)</option>
              <option value="flaky">Flaky (2x Hiccup -&gt; Retry)</option>
              <option value="hallucinate">Hallucination (Zod Reject)</option>
              <option value="crash">Hard Crash (Dead-Letter)</option>
            </select>
          </label>
        </>
      )}
    </form>
  );
}
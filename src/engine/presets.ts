import type { CanvasNode } from '../canvas/geometry';
import type { WorkflowEdge } from './dag';
import { createDefaultNodeConfig } from './nodeConfig';

export interface WorkflowPreset {
  id: string;
  name: string;
  nodes: CanvasNode[];
  edges: WorkflowEdge[];
}

export const WORKFLOW_PRESETS: WorkflowPreset[] = [
  {
    id: 'refund-guard',
    name: 'AI Refund Guard (Human Approval)',
    nodes: [
      {
        id: 'email',
        label: 'Email In',
        x: 24,
        y: 145,
        config: {
          kind: 'webhook_trigger',
          path: '/hooks/refund',
          samplePayload: '{"from":"vip@acme.io","subject":"Invoice #402","amountUsd":500}',
        },
      },
      {
        id: 'ai',
        label: 'AI Summary',
        x: 300,
        y: 55,
        config: createDefaultNodeConfig('ai_extract'),
      },
      {
        id: 'spam',
        label: 'Spam Check',
        x: 300,
        y: 235,
        config: { kind: 'transform', outputKey: 'spamCheck', template: 'Clean (score 0.04)' },
      },
      {
        id: 'save',
        label: 'Save Report',
        x: 580,
        y: 145,
        config: createDefaultNodeConfig('http_request'),
      },
    ],
    edges: [
      { from: 'email', to: 'ai' },
      { from: 'email', to: 'spam' },
      { from: 'ai', to: 'save' },
      { from: 'spam', to: 'save' },
    ],
  },
  {
    id: 'flaky-recovery',
    name: 'Flaky AI Auto-Retry + Condition',
    nodes: [
      {
        id: 'webhook',
        label: 'Order Webhook',
        x: 24,
        y: 145,
        config: {
          kind: 'webhook_trigger',
          path: '/hooks/orders',
          samplePayload: '{"orderId":"ord_88","amountUsd":120}',
        },
      },
      {
        id: 'ai',
        label: 'Flaky AI Scorer',
        x: 280,
        y: 145,
        config: {
          kind: 'ai_extract',
          prompt: 'Score order risk (recovers after 2 transient 504 hiccups).',
          riskThreshold: 70,
          mode: 'flaky',
        },
      },
      {
        id: 'gate',
        label: 'Low-Risk Check',
        x: 536,
        y: 145,
        config: { kind: 'condition', field: 'riskScore', operator: 'lt', threshold: 50 },
      },
      {
        id: 'notify',
        label: 'Slack Dispatch',
        x: 792,
        y: 145,
        config: {
          kind: 'http_request',
          method: 'POST',
          url: 'https://hooks.slack.com/services/demo',
          simulatedStatus: 200,
        },
      },
    ],
    edges: [
      { from: 'webhook', to: 'ai' },
      { from: 'ai', to: 'gate' },
      { from: 'gate', to: 'notify' },
    ],
  },
  {
    id: 'zod-firewall',
    name: 'AI Hallucination Firewall (Zod DLQ)',
    nodes: [
      {
        id: 'webhook',
        label: 'Ticket Trigger',
        x: 24,
        y: 145,
        config: {
          kind: 'webhook_trigger',
          path: '/hooks/support',
          samplePayload: '{"ticketId":"tkt_19","priority":"urgent"}',
        },
      },
      {
        id: 'ai',
        label: 'Hallucinating AI',
        x: 300,
        y: 145,
        config: {
          kind: 'ai_extract',
          prompt: 'Simulates malformed AI JSON rejected by Zod contract.',
          riskThreshold: 70,
          mode: 'hallucinate',
        },
      },
      {
        id: 'save',
        label: 'Write Database',
        x: 580,
        y: 145,
        config: createDefaultNodeConfig('http_request'),
      },
    ],
    edges: [
      { from: 'webhook', to: 'ai' },
      { from: 'ai', to: 'save' },
    ],
  },
];

export const DEFAULT_PRESET = WORKFLOW_PRESETS[0];
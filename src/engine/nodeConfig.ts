export type NodeKind =
  | 'webhook_trigger'
  | 'http_request'
  | 'transform'
  | 'condition'
  | 'ai_extract';

export type AiSimMode = 'healthy' | 'approval' | 'flaky' | 'hallucinate' | 'crash';

export type NodeConfig =
  | { kind: 'webhook_trigger'; path: string; samplePayload: string }
  | { kind: 'http_request'; method: 'GET' | 'POST'; url: string; simulatedStatus: number }
  | { kind: 'transform'; outputKey: string; template: string }
  | { kind: 'condition'; field: string; operator: 'gt' | 'lt' | 'eq'; threshold: number }
  | { kind: 'ai_extract'; prompt: string; riskThreshold: number; mode: AiSimMode };

export const NODE_KIND_LABELS: Record<NodeKind, string> = {
  webhook_trigger: 'Webhook Trigger',
  http_request: 'HTTP Request',
  transform: 'Transform',
  condition: 'Condition Branch',
  ai_extract: 'AI Structured Extract',
};

export function createDefaultNodeConfig(kind: NodeKind): NodeConfig {
  switch (kind) {
    case 'webhook_trigger':
      return {
        kind: 'webhook_trigger',
        path: '/hooks/incoming',
        samplePayload: '{"from":"vip@acme.io","amountUsd":500}',
      };
    case 'http_request':
      return {
        kind: 'http_request',
        method: 'POST',
        url: 'https://api.example.com/reports',
        simulatedStatus: 200,
      };
    case 'transform':
      return {
        kind: 'transform',
        outputKey: 'normalized',
        template: 'Enriched payload ready',
      };
    case 'condition':
      return {
        kind: 'condition',
        field: 'riskScore',
        operator: 'gt',
        threshold: 50,
      };
    case 'ai_extract':
      return {
        kind: 'ai_extract',
        prompt: 'Summarize refund request and score fraud risk (0-100).',
        riskThreshold: 70,
        mode: 'approval',
      };
  }
}

function findNumericField(input: Record<string, unknown>, field: string): number | null {
  if (typeof input[field] === 'number') return input[field];
  for (const val of Object.values(input)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const nested = (val as Record<string, unknown>)[field];
      if (typeof nested === 'number') return nested;
    }
  }
  return null;
}

export function evaluateNodeConfig(
  config: NodeConfig,
  upstreamInput: Record<string, unknown>,
  attempt = 1,
): unknown {
  switch (config.kind) {
    case 'webhook_trigger': {
      let parsed: unknown;
      try {
        parsed = JSON.parse(config.samplePayload);
      } catch {
        parsed = { raw: config.samplePayload };
      }
      return { path: config.path, payload: parsed };
    }
    case 'http_request': {
      if (config.simulatedStatus >= 400) {
        throw new Error(`HTTP ${config.simulatedStatus} from ${config.url}`);
      }
      return {
        status: config.simulatedStatus,
        method: config.method,
        url: config.url,
        sentKeys: Object.keys(upstreamInput),
      };
    }
    case 'transform':
      return {
        [config.outputKey]: config.template,
        upstreamKeys: Object.keys(upstreamInput),
      };
    case 'condition': {
      const actual = findNumericField(upstreamInput, config.field);
      const passed =
        actual !== null &&
        (config.operator === 'gt'
          ? actual > config.threshold
          : config.operator === 'lt'
            ? actual < config.threshold
            : actual === config.threshold);
      return {
        field: config.field,
        operator: config.operator,
        threshold: config.threshold,
        actual,
        passed,
      };
    }
    case 'ai_extract': {
      if (config.mode === 'flaky' && attempt <= 2) {
        throw new Error(`504 AI Hiccup (#${attempt})`);
      }
      if (config.mode === 'crash') {
        throw new Error('503 AI Service Unavailable');
      }
      if (config.mode === 'hallucinate') {
        return { summary: 'ok', riskScore: 'super high', requiresApproval: false };
      }
      const riskScore = config.mode === 'approval' ? 92 : 15;
      return {
        summary:
          config.mode === 'approval'
            ? 'Customer demands $500 refund on invoice #402.'
            : 'Routine support inquiry handled normally.',
        riskScore,
        requiresApproval: riskScore >= config.riskThreshold,
      };
    }
  }
}
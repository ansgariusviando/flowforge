import { z } from 'zod';
import type { CanvasNode } from '../canvas/geometry';
import type { WorkflowEdge } from './dag';

const NodeConfigSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('webhook_trigger'),
    path: z.string(),
    samplePayload: z.string(),
  }),
  z.object({
    kind: z.literal('http_request'),
    method: z.enum(['GET', 'POST']),
    url: z.string(),
    simulatedStatus: z.number(),
  }),
  z.object({
    kind: z.literal('transform'),
    outputKey: z.string(),
    template: z.string(),
  }),
  z.object({
    kind: z.literal('condition'),
    field: z.string(),
    operator: z.enum(['gt', 'lt', 'eq']),
    threshold: z.number(),
  }),
  z.object({
    kind: z.literal('ai_extract'),
    prompt: z.string(),
    riskThreshold: z.number().min(0).max(100),
    mode: z.enum(['healthy', 'approval', 'flaky', 'hallucinate', 'crash']),
  }),
]);

const CanvasNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  config: NodeConfigSchema.optional(),
});

const WorkflowEdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
});

export const WorkflowDocumentSchema = z.object({
  version: z.literal(1),
  name: z.string().min(1),
  nodes: z.array(CanvasNodeSchema).min(1),
  edges: z.array(WorkflowEdgeSchema),
  savedAt: z.string().optional(),
});

export interface WorkflowDocument {
  version: 1;
  name: string;
  nodes: CanvasNode[];
  edges: WorkflowEdge[];
  savedAt?: string;
}

export function serializeWorkflow(
    name: string,
    nodes: CanvasNode[],
    edges: WorkflowEdge[],
): string {
    const doc: WorkflowDocument = {
        version: 1,
        name,
        nodes,
        edges,
        savedAt: new Date().toISOString(),
    };
    return JSON.stringify(doc,null,2);
}

export function parseWorkflowJson(rawJson: string):
WorkflowDocument {
    let parsed: unknown;
    try {
        parsed = JSON.parse(rawJson);
    } catch {
        throw new Error('Invalid JSON file: syntax error');
    }

    const result = WorkflowDocumentSchema.safeParse(parsed);
    if (!result.success) {
        const issues = result.error.issues.map((issue) => {
            const path = issue.path.length > 0 ? issue.path.join('.')
            : 'root';
            return `${path}: ${issue.message}`;
        });
        throw new Error(`Invalid workflow file: ${issues.join(';')}`);
    }
    return result.data;
}
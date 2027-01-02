import type { WorkflowDocument } from '../engine/workflowStore';

export interface CloudWorkflowRecord {
  id: string;
  workspaceId: string;
  name: string;
  definition: WorkflowDocument;
  createdAt: string;
  updatedAt: string;
}

export async function listCloudWorkflows(workspaceId: string): Promise<CloudWorkflowRecord[]> {
  const res = await fetch('/api/workflows', {
    headers: { 'x-workspace-id': workspaceId },
  });
  if (!res.ok) {
    throw new Error(`Failed to load cloud workflows (${res.status})`);
  }
  const data = (await res.json()) as { workflows: CloudWorkflowRecord[] };
  return data.workflows;
}

export async function saveCloudWorkflow(
  workspaceId: string,
  doc: WorkflowDocument,
  existingId?: string | null,
): Promise<CloudWorkflowRecord> {
  const url = existingId ? `/api/workflows/${existingId}` : '/api/workflows';
  const method = existingId ? 'PUT' : 'POST';

  const res = await fetch(url, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-workspace-id': workspaceId,
    },
    body: JSON.stringify(doc),
  });

  if (!res.ok) {
    throw new Error(`Failed to save workflow (${res.status})`);
  }
  const data = (await res.json()) as { workflow: CloudWorkflowRecord };
  return data.workflow;
}

export async function deleteCloudWorkflow(workspaceId: string, id: string): Promise<void> {
  const res = await fetch(`/api/workflows/${id}`, {
    method: 'DELETE',
    headers: { 'x-workspace-id': workspaceId },
  });
  if (!res.ok) {
    throw new Error(`Failed to delete workflow (${res.status})`);
  }
}
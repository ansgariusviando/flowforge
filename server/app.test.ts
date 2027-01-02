import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { WorkflowDocument } from '../src/engine/workflowStore';
import { createApp } from './app';
import { createDatabase, type DatabaseConnection } from './db/client';

const VALID_DOC: WorkflowDocument = {
  version: 1,
  name: 'Stripe Refund Guard',
  nodes: [{ id: 'n1', label: 'Webhook Trigger', x: 100, y: 120 }],
  edges: [],
};

describe('Hono Multi-Tenant Workflows API', () => {
  let conn: DatabaseConnection;

  beforeEach(async () => {
    conn = await createDatabase({ inMemory: true });
  });

  afterEach(async () => {
    await conn.close();
  });

  it('responds on /api/health and rejects missing x-workspace-id on protected routes', async () => {
    const app = createApp(conn.db);

    const health = await app.request('/api/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });

    const unauth = await app.request('/api/workflows');
    expect(unauth.status).toBe(400);
  });

  it('rejects malformed workflow payloads via Zod WorkflowDocumentSchema', async () => {
    const app = createApp(conn.db);

    const res = await app.request('/api/workflows', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-workspace-id': 'ws_alpha',
      },
      body: JSON.stringify({ version: 1, name: '', nodes: [], edges: [] }),
    });

    expect(res.status).toBe(400);
  });

  it('enforces strict multi-tenant isolation across GET, PUT, and DELETE', async () => {
    const app = createApp(conn.db);

    const createRes = await app.request('/api/workflows', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-workspace-id': 'ws_alpha',
      },
      body: JSON.stringify(VALID_DOC),
    });
    expect(createRes.status).toBe(201);
    const { workflow } = (await createRes.json()) as { workflow: { id: string; name: string } };

    // Beta cannot list Alpha's workflows
    const betaList = await app.request('/api/workflows', {
      headers: { 'x-workspace-id': 'ws_beta' },
    });
    expect(await betaList.json()).toEqual({ workflows: [] });

    // Beta cannot read, overwrite, or delete Alpha's workflow even knowing its exact UUID
    const betaGet = await app.request(`/api/workflows/${workflow.id}`, {
      headers: { 'x-workspace-id': 'ws_beta' },
    });
    expect(betaGet.status).toBe(404);

    const betaPut = await app.request(`/api/workflows/${workflow.id}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        'x-workspace-id': 'ws_beta',
      },
      body: JSON.stringify({ ...VALID_DOC, name: 'Hacked by Beta' }),
    });
    expect(betaPut.status).toBe(404);

    const betaDel = await app.request(`/api/workflows/${workflow.id}`, {
      method: 'DELETE',
      headers: { 'x-workspace-id': 'ws_beta' },
    });
    expect(betaDel.status).toBe(404);

    // Alpha still owns and updates its workflow cleanly
    const alphaPut = await app.request(`/api/workflows/${workflow.id}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        'x-workspace-id': 'ws_alpha',
      },
      body: JSON.stringify({ ...VALID_DOC, name: 'Stripe Refund Guard v2' }),
    });
    expect(alphaPut.status).toBe(200);
    const updated = (await alphaPut.json()) as { workflow: { name: string } };
    expect(updated.workflow.name).toBe('Stripe Refund Guard v2');
  });
});
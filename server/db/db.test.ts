import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { WorkflowDocument } from '../../src/engine/workflowStore';
import { createDatabase, type DatabaseConnection } from './client';
import { workflows, workspaces } from './schema';

const SAMPLE_DOC: WorkflowDocument = {
  version: 1,
  name: 'Refund Triage',
  nodes: [{ id: 'trigger-1', label: 'Webhook', x: 80, y: 120 }],
  edges: [],
};

describe('PostgreSQL Drizzle schema & tenant cascade', () => {
  let conn: DatabaseConnection;

  beforeEach(async () => {
    conn = await createDatabase({ inMemory: true });
  });

  afterEach(async () => {
    await conn.close();
  });

  it('stores typed JSONB workflow definitions scoped to a workspace', async () => {
    await conn.db.insert(workspaces).values({ id: 'ws_alpha', name: 'Alpha Team' });
    await conn.db.insert(workflows).values({
      id: 'wf_1',
      workspaceId: 'ws_alpha',
      name: SAMPLE_DOC.name,
      definition: SAMPLE_DOC,
    });

    const rows = await conn.db
      .select()
      .from(workflows)
      .where(eq(workflows.workspaceId, 'ws_alpha'));

    expect(rows).toHaveLength(1);
    expect(rows[0].definition.nodes[0].label).toBe('Webhook');
  });

  it('cascades workspace deletion without touching another tenant workspace', async () => {
    await conn.db.insert(workspaces).values([
      { id: 'ws_alpha', name: 'Alpha Team' },
      { id: 'ws_beta', name: 'Beta Team' },
    ]);

    await conn.db.insert(workflows).values([
      { id: 'wf_a', workspaceId: 'ws_alpha', name: 'Alpha Flow', definition: SAMPLE_DOC },
      { id: 'wf_b', workspaceId: 'ws_beta', name: 'Beta Flow', definition: SAMPLE_DOC },
    ]);

    await conn.db.delete(workspaces).where(eq(workspaces.id, 'ws_alpha'));

    const remaining = await conn.db.select().from(workflows);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].workspaceId).toBe('ws_beta');
  });
});
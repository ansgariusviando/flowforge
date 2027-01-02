import { index, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import type { WorkflowDocument } from '../../src/engine/workflowStore';

export type RunStatus = 'running' | 'succeeded' | 'failed' | 'waiting_approval';

export const workspaces = pgTable('workspaces', {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const workflows = pgTable(
    'workflows',
    {
        id: text('id').primaryKey(),
        workspaceId: text ('workspace_id')
        .notNull()
        .references(() => workspaces.id, { onDelete: 'cascade'
        }),
        name: text('name').notNull(),
        definition: jsonb('definition').$type<WorkflowDocument>().notNull(),
        createdAt: timestamp('created_at', {withTimezone: true}).defaultNow().notNull(),
         updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) =>
    [index('workflows_workspace_idx').on(table.workspaceId)],

);

export const workflowRuns = pgTable(
    'workflow_runs',
    {
        id: text('id').primaryKey(),
        workspaceId: text('workspace_id')
        .notNull()
        .references(() => workspaces.id, { onDelete: 'cascade' 
        }),
        workflowId: text('workflow_id')
        .notNull()
        .references(() => workflows.id, { onDelete: 'cascade'}),
        status: text('status').$type<RunStatus>().notNull(),
        trace: jsonb('trace').$type<Record<string, unknown>>().notNull(),
        createdAt: timestamp('created_at', { withTimezone: true}).defaultNow().notNull(),       
       
    },  
    (table) =>
    [index('workflow_runs_workspace_idx').on(table.workspaceId)],
);
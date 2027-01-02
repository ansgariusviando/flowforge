import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { Hono, type MiddlewareHandler } from 'hono';
import { WorkflowDocumentSchema } from '../src/engine/workflowStore';
import type { AppDatabase } from './db/client';
import { workflows, workspaces } from './db/schema';


type AppEnv = {
    Variables: {
        workspaceId: string;
    };
};

const WORKSPACE_ID_PATTERN = /^[a-zA-Z0-9_-]{3,40}$/;

const requireWorkspace: MiddlewareHandler<AppEnv> = async (c, next) => {
    const raw = c.req.header('x-workspace-id')?.trim() ?? '';
    if (!WORKSPACE_ID_PATTERN.test(raw)) {
        return c.json({ error: 'Missing or invalid x-workspace-id header'}, 400);
    }
    c.set('workspaceId', raw);
    await next();
};

export function createApp(db: AppDatabase): Hono<AppEnv> {
    const app = new Hono<AppEnv>();

    app.get('/api/health', (c) => c.json({ ok: true }));

    app.use('/api/workflows', requireWorkspace);
    app.use('/api/workflows/*', requireWorkspace);

    app.get('/api/workflows', async (c) => {
        const workspaceId = c.get('workspaceId');
        const items = await db
        .select()
        .from(workflows)
        .where(eq(workflows.workspaceId, workspaceId))
        .orderBy(desc(workflows.updatedAt));

        return c.json({ workflows: items});
    });

    app.get('/api/workflows/:id', async (c) => {
        const workspaceId = c.get('workspaceId');
        const [item] = await db
        .select()
        .from(workflows)
        .where(and(eq(workflows.id, c.req.param('id')), eq(workflows.workspaceId, workspaceId)));

        if (!item) {
            return c.json({ error: 'Workflow not found'}, 404);
        }
        return c.json({ workflow: item });
    });

    app.post('/api/workflows', async (c) => {
        const workspaceId = c.get('workspaceId');
        const body: unknown = await c.req.json().catch(() => null);
        const parsed = WorkflowDocumentSchema.safeParse(body);
        if (!parsed.success) {
            return c.json({ error: 'Invalid workflow payload'}, 400);
        }

        await db
        .insert(workspaces)
        .values({ id: workspaceId, name: workspaceId})
        .onConflictDoNothing();

        const [created] = await db
        .insert(workflows)
        .values({
            id: randomUUID(),
            workspaceId,
            name: parsed.data.name,
            definition: parsed.data,
        })
        .returning();

        return c.json({ workflow: created }, 201)
    });

    app.put('/api/workflows/:id', async (c) => {
        const workspaceId = c.get('workspaceId');
        const body: unknown = await c.req.json().catch(() => null);
        const parsed = WorkflowDocumentSchema.safeParse(body);
        if (!parsed.success) {
            return c.json({ error: 'Invalid workflow payload'}, 400);
        }

        const [updated] = await db
        .update(workflows)
        .set({
            name: parsed.data.name,
            definition: parsed.data,
            updatedAt: new Date(),
        })
        .where(and(eq(workflows.id, c.req.param('id')), eq(workflows.workspaceId, workspaceId))).returning();
        
        if(!updated) {
            return c.json({ error: 'Workflow not found'}, 404);
        }
        return c.json({ workflow: updated});
    });

    app.delete('/api/workflows/:id', async (c) => {
        const workspaceId = c.get('workspaceId');
        const deleted = await db
        .delete (workflows)
        .where(and(eq(workflows.id, c.req.param('id')), eq(workflows.workspaceId, workspaceId))).returning();

        if (deleted.length === 0) {
            return c.json({ error: 'Workflow not found'}, 404);
        }
        return c.json({ deletedId: deleted[0].id});
    })

    return app;

}
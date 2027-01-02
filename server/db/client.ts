import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import pg from 'pg';
import * as schema from './schema';

export type AppDatabase = PgliteDatabase<typeof schema>;

export interface DatabaseConnection {
  db: AppDatabase;
  close: () => Promise<void>;
}

const INIT_SQL = `
  CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS workflows (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    definition JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS workflows_workspace_idx ON workflows(workspace_id);

  CREATE TABLE IF NOT EXISTS workflow_runs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    workflow_id TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    trace JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS workflow_runs_workspace_idx ON workflow_runs(workspace_id);
`;

export interface CreateDatabaseOptions {
  connectionString?: string;
  dataDir?: string;
  inMemory?: boolean;
}

export async function createDatabase(
  options: CreateDatabaseOptions = {},
): Promise<DatabaseConnection> {
  const connectionString = options.inMemory
    ? undefined
    : (options.connectionString ?? process.env.DATABASE_URL);

  if (connectionString) {
    const pool = new pg.Pool({ connectionString });
    await pool.query(INIT_SQL);
    const db = drizzleNodePg(pool, { schema }) as unknown as AppDatabase;
    return {
      db,
      close: () => pool.end(),
    };
  }

  const pglite = options.dataDir ? new PGlite(options.dataDir) : new PGlite();
  await pglite.exec(INIT_SQL);
  const db = drizzlePglite(pglite, { schema });

  return {
    db,
    close: () => pglite.close(),
  };
}
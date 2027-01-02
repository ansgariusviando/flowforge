import { mkdirSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { createDatabase } from './db/client';

async function startServer() {
  const port = Number(process.env.PORT ?? 3001);
  const inMemory = process.env.IN_MEMORY_DB === '1';

  if (!inMemory && !process.env.DATABASE_URL) {
    mkdirSync('./.data', { recursive: true });
  }

  const conn = await createDatabase(
    inMemory ? { inMemory: true } : { dataDir: './.data/postgres' },
  );
  const app = createApp(conn.db);

  const server = serve(
    {
      fetch: app.fetch,
      port,
      hostname: '127.0.0.1',
    },
    (info) => {
      console.log(`FlowForge API listening on http://127.0.0.1:${info.port}`);
    },
  );

  const shutdown = async () => {
    server.close();
    await conn.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void startServer();
import { configFromEnv } from './config';
import { createLogger } from './logger';
import { createServer } from './server';

const SHUTDOWN_LIMIT_MS = 10_000;

async function main(): Promise<void> {
  const config = configFromEnv();
  const log = createLogger(config.logLevel);
  const server = await createServer(config, { log });
  log.info({
    url: server.url, database: server.db.kind, web: config.webDir !== null, production: config.production,
  }, 'Ludo Ultra server is ready');

  let stopping = false;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info({ signal }, 'shutting down');
    setTimeout(() => { log.error('shutdown took too long'); process.exit(1); }, SHUTDOWN_LIMIT_MS).unref();
    server.close().then(() => process.exit(0), (err: unknown) => { log.error({ err }, 'shutdown failed'); process.exit(1); });
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  process.on('unhandledRejection', (err) => log.error({ err }, 'unhandled rejection'));
  process.on('uncaughtException', (err) => { log.fatal({ err }, 'uncaught exception'); stop('uncaughtException'); });
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

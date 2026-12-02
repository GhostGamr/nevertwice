import { app } from './app';
import { startDb, stopDb } from './db';
import { env, dbMode, safeError } from './config';
import { recoverInterrupted } from './workflow';

async function serve() {
  await startDb();
  await recoverInterrupted();
  const port = Number(env.PORT || 4310);
  const server = app().listen(port, '127.0.0.1', () =>
    console.log(JSON.stringify({ event: 'listening', port, database: dbMode })),
  );
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    server.closeAllConnections();
    server.close(async () => {
      await stopDb();
      process.exit(0);
    });
  };
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
}
serve().catch(async (e) => {
  console.error(
    JSON.stringify({
      event: 'startup_failed',
      message: safeError(e),
      hint: 'Check database configuration and run make seed.',
    }),
  );
  await stopDb();
  process.exitCode = 1;
});

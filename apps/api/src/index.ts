import './loadEnv.js';
import { assertJwtSecretConfigured } from './lib/auth.js';
import { startKeepAlive, type KeepAliveHandle } from './lib/keepAlive.js';
import { createRealtimeServer } from './server.js';

assertJwtSecretConfigured();

const port = Number(process.env.PORT ?? 4000);
const { httpServer } = createRealtimeServer();
let keepAlive: KeepAliveHandle | null = null;

httpServer.listen(port, '0.0.0.0', () => {
  console.log(`ResolveAI API listening on http://localhost:${port}`);
  keepAlive = startKeepAlive();
});

function shutdown(): void {
  keepAlive?.stop();
  keepAlive = null;
  httpServer.close(() => {
    process.exit(0);
  });
}

process.once('SIGTERM', shutdown);

import './loadEnv.js';
import { assertJwtSecretConfigured } from './lib/auth.js';
import { createRealtimeServer } from './server.js';

assertJwtSecretConfigured();

const port = Number(process.env.PORT ?? 4000);
const { httpServer } = createRealtimeServer();

httpServer.listen(port, () => {
  console.log(`ResolveAI API listening on http://localhost:${port}`);
});

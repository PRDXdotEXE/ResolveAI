import { config } from 'dotenv';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { createApp } from './app.js';

const apiRoot = fileURLToPath(new URL('..', import.meta.url));

config({ path: resolve(apiRoot, '../../.env') });
config({ path: resolve(apiRoot, '.env') });

const port = Number(process.env.PORT ?? 4000);
const app = createApp();
const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
  },
});

io.on('connection', (socket) => {
  // TODO(pratik): emit and listen for inbox / chat events here.
  socket.emit('ready', { ok: true });
});

httpServer.listen(port, () => {
  console.log(`ResolveAI API listening on http://localhost:${port}`);
});

import './loadEnv.js';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.js';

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

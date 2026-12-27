import cors from 'cors';
import express, { type Express } from 'express';
import { healthRouter } from './routes/health.js';

export function createApp(): Express {
  const app = express();

  app.use(
    cors({
      origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
    }),
  );
  app.use(express.json());
  app.use(healthRouter);

  return app;
}

import express from 'express';
import type { Express } from 'express';
import { healthRouter } from './routes/health.routes.js';

export function createApp(): Express {
  const app: Express = express();

  app.use(express.json());
  app.use('/health', healthRouter);

  return app;
}

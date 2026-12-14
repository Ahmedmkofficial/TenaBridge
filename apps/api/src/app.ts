import express from 'express';
import type { Express } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import 'dotenv/config';
import { healthRouter } from './routes/health.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { inventoryRouter } from './modules/inventory/inventory.routes.js';
import { reservationRouter } from './modules/reservation/reservation.routes.js';
import { requestId } from './middleware/request-id.js';
import { errorHandler } from './middleware/error-handler.js';
import { getEnv, parseAllowedOrigins, parseNormalizedHttpOrigin } from './config/env.js';

export function createApp(): Express {
  const app: Express = express();
  const env = getEnv();
  const allowedOrigins = parseAllowedOrigins(env.CORS_ORIGIN);

  app.use(helmet());
  app.use(
    cors({
      origin(requestOrigin, callback) {
        if (requestOrigin === undefined) {
          callback(null, true);
          return;
        }
        const normalized = parseNormalizedHttpOrigin(requestOrigin);
        if (normalized && normalized === requestOrigin && allowedOrigins.has(normalized)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());
  app.use(requestId);
  app.use('/health', healthRouter);
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1', inventoryRouter);
  app.use('/api/v1', reservationRouter);
  app.use(errorHandler);

  return app;
}

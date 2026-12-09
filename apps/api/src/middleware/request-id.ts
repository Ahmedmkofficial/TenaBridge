import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      auth?: {
        userId: string;
        role: string;
        status: string;
      };
    }
  }
}

export function requestId(req: Request, res: Response, next: NextFunction): void {
  const supplied = req.header('x-request-id');
  const id = supplied && supplied.length <= 128 ? supplied : randomUUID();
  req.requestId = id;
  res.setHeader('x-request-id', id);
  next();
}

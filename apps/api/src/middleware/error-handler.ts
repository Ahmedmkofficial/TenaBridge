import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../lib/http.js';

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  void _next;
  const apiError =
    error instanceof ApiError
      ? error
      : new ApiError(500, 'INTERNAL_ERROR', 'errors.internal');

  if (!(error instanceof ApiError)) {
    console.error('Unhandled API error', { requestId: req.requestId });
  }

  res.status(apiError.status).json({
    error: {
      code: apiError.code,
      messageKey: apiError.messageKey,
      details: apiError.details,
      requestId: req.requestId,
    },
  });
}

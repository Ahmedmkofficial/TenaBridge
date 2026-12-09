import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly messageKey: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

export function asyncHandler(handler: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function validateBody(schema: ZodType): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(
        new ApiError(400, 'VALIDATION_ERROR', 'errors.validation', {
          issues: result.error.issues.map((issue) => ({
            path: issue.path,
            code: issue.code,
          })),
        }),
      );
      return;
    }
    req.body = result.data;
    next();
  };
}

import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ErrorCode, type ApiErrorBody } from '@imake/shared';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export function correlation(req: Request, res: Response, next: NextFunction) {
  const id = (req.header('x-correlation-id') || randomUUID()).slice(0, 80);
  res.locals.correlationId = id;
  res.setHeader('x-correlation-id', id);
  next();
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  const correlationId = String(res.locals.correlationId ?? '');
  if (error instanceof AppError) {
    const body: ApiErrorBody = {
      code: error.code,
      message: error.message,
      correlationId,
      ...(error.fields ? { fields: error.fields } : {}),
    };
    res.status(error.status).json(body);
    return;
  }
  const body: ApiErrorBody = {
    code: ErrorCode.INTERNAL,
    message: 'Unexpected error',
    correlationId,
  };
  console.error(error);
  res.status(500).json(body);
}

export function asyncRoute(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };
}

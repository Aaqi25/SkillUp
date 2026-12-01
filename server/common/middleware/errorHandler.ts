import { Request, Response, NextFunction } from 'express';
import { sendError } from '../utils/response.js';

export function errorHandler(
  err: Error & { statusCode?: number; code?: string; details?: unknown },
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const statusCode = err.statusCode || 500;
  const errorCode = err.code || 'INTERNAL_SERVER_ERROR';
  const isProd = process.env.NODE_ENV === 'production';

  console.error(`[Error] [${req.method} ${req.url}]`, err);

  const safeMessage =
    isProd && statusCode >= 500
      ? 'An unexpected internal error occurred. Please try again later.'
      : err.message || 'An unexpected server error occurred';

  const safeDetails = isProd ? undefined : err.details;

  return sendError(res, safeMessage, statusCode, errorCode, safeDetails, 'server');
}

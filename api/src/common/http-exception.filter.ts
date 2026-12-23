import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  /** Machine-readable reason, for errors a client handles specially. */
  code?: string;
  details?: string[];
  path: string;
  timestamp: string;
}

/**
 * Every error leaves the API in one shape. Unknown errors are logged in full
 * but reported as a generic 500, so internals (SQL, stack traces) never leak.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const body = this.toBody(exception, request.url);
    if (body.statusCode >= 500) this.logger.error(exception);
    response.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown, path: string): ErrorBody {
    const timestamp = new Date().toISOString();
    if (!(exception instanceof HttpException)) {
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        error: 'Internal Server Error',
        message: 'Something went wrong on our side. Please try again.',
        path,
        timestamp,
      };
    }

    const statusCode = exception.getStatus();
    const raw = exception.getResponse();
    const payload = typeof raw === 'string' ? { message: raw } : (raw as { message?: string | string[]; error?: string; code?: string });
    const messages = Array.isArray(payload.message) ? payload.message : [payload.message ?? exception.message];

    return {
      statusCode,
      error: payload.error ?? HttpStatus[statusCode] ?? 'Error',
      message: messages.length > 1 ? 'Validation failed' : messages[0],
      ...(payload.code && { code: payload.code }),
      ...(messages.length > 1 && { details: messages }),
      path,
      timestamp,
    };
  }
}

import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

const DB_UNAVAILABLE_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024']);

function isDatabaseUnavailableError(exception: unknown): boolean {
  if (!exception || typeof exception !== 'object') return false;
  const err = exception as { code?: unknown; message?: unknown };
  if (typeof err.code === 'string' && DB_UNAVAILABLE_CODES.has(err.code)) {
    return true;
  }
  if (
    typeof err.message === 'string' &&
    err.message.toLowerCase().includes('operation has timed out')
  ) {
    return true;
  }
  return false;
}

function mapPrismaError(exception: unknown): { status: number; message: string } | null {
  if (!exception || typeof exception !== 'object') return null;
  const code = (exception as { code?: unknown }).code;
  if (typeof code !== 'string') return null;

  switch (code) {
    case 'P2002':
      return {
        status: HttpStatus.CONFLICT,
        message: 'A record with this unique value already exists.',
      };
    case 'P2003':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Referenced record does not exist.',
      };
    case 'P2025':
      return {
        status: HttpStatus.NOT_FOUND,
        message: 'Requested record was not found.',
      };
    case 'P2023':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Invalid identifier or input format.',
      };
    default:
      return null;
  }
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        response.status(status).json({ statusCode: status, message: body, error: body });
        return;
      }
      if (body && typeof body === 'object') {
        const obj = body as Record<string, unknown>;
        const msg = obj.message;
        const errorText = Array.isArray(msg)
          ? msg.join(', ')
          : typeof msg === 'string'
            ? msg
            : typeof obj.error === 'string'
              ? obj.error
              : 'Request failed';
        response.status(status).json({
          ...obj,
          statusCode: status,
          error: errorText,
        });
        return;
      }
      response.status(status).json({ statusCode: status, message: 'Request failed', error: 'Request failed' });
      return;
    }

    if (isDatabaseUnavailableError(exception)) {
      this.logger.error(
        'Database unavailable or timed out',
        exception instanceof Error ? exception.stack : String(exception),
      );
      const msg = 'Database is temporarily unavailable. Please try again shortly.';
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: msg,
        error: msg,
      });
      return;
    }

    const prismaMapped = mapPrismaError(exception);
    if (prismaMapped) {
      const err = exception as { code?: unknown; meta?: unknown };
      this.logger.warn(
        `Prisma error ${String(err.code ?? 'unknown')} mapped to ${prismaMapped.status}: ${prismaMapped.message} meta=${JSON.stringify(err.meta ?? {})}`,
      );
      response.status(prismaMapped.status).json({
        statusCode: prismaMapped.status,
        message: prismaMapped.message,
        error: prismaMapped.message,
      });
      return;
    }

    this.logger.error(
      'Unhandled exception',
      exception instanceof Error ? exception.stack : String(exception),
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      error: 'Internal server error',
    });
  }
}

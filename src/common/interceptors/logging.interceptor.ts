import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Response } from 'express';
import { Observable, tap } from 'rxjs';
import { RequestWithContext } from '../interfaces/api-response.interface';

const CORRELATION_HEADER = 'x-correlation-id';

/**
 * Attaches a correlation ID to every request/response and emits structured JSON logs.
 * Explicitly avoids logging message content, secrets, or raw authorization headers.
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithContext>();
    const response = http.getResponse<Response>();

    const incoming = request.headers[CORRELATION_HEADER];
    const correlationId =
      typeof incoming === 'string' && incoming.trim().length > 0
        ? incoming.trim().slice(0, 128)
        : randomUUID();

    request.correlationId = correlationId;
    response.setHeader(CORRELATION_HEADER, correlationId);

    const startTime = Date.now();
    const path = request.originalUrl ?? request.url;
    const rawTenant = request.headers['x-tenant-id'];
    const tenantId = typeof rawTenant === 'string' ? rawTenant.trim() : undefined;

    return next.handle().pipe(
      tap({
        next: () => {
          this.logger.log(
            JSON.stringify({
              event: 'http_request',
              correlationId,
              method: request.method,
              path,
              statusCode: response.statusCode,
              durationMs: Date.now() - startTime,
              tenantId: request.tenantId ?? tenantId,
            }),
          );
        },
        error: (err: { status?: number }) => {
          this.logger.warn(
            JSON.stringify({
              event: 'http_request_error',
              correlationId,
              method: request.method,
              path,
              statusCode: err?.status ?? 500,
              durationMs: Date.now() - startTime,
              tenantId: request.tenantId ?? tenantId,
            }),
          );
        },
      }),
    );
  }
}

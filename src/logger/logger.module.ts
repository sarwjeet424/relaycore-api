import { Global, Logger, Module } from '@nestjs/common';

export interface StructuredLogEntry {
  event: string;
  correlationId?: string;
  [key: string]: unknown;
}

const REDACTED_KEYS = new Set([
  'text',
  'body',
  'password',
  'secret',
  'token',
  'authorization',
  'database_url',
  'databaseUrl',
]);

export function redactSensitive(obj: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (REDACTED_KEYS.has(key)) {
      sanitized[key] = '[REDACTED]';
    } else if (key === 'to' && typeof value === 'string') {
      sanitized[key] = value.length > 4 ? `***${value.slice(-4)}` : '****';
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export class AppLoggerService extends Logger {
  logStructured(entry: StructuredLogEntry): void {
    this.log(JSON.stringify(redactSensitive(entry)));
  }

  warnStructured(entry: StructuredLogEntry): void {
    this.warn(JSON.stringify(redactSensitive(entry)));
  }

  errorStructured(entry: StructuredLogEntry): void {
    this.error(JSON.stringify(redactSensitive(entry)));
  }
}

@Global()
@Module({
  providers: [AppLoggerService],
  exports: [AppLoggerService],
})
export class LoggerModule {}

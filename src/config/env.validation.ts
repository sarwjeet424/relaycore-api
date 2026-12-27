const VALID_NODE_ENVS = ['development', 'production', 'test'] as const;
const VALID_LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;

export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];

  if (config.NODE_ENV !== undefined && !VALID_NODE_ENVS.includes(String(config.NODE_ENV) as never)) {
    errors.push(`NODE_ENV must be one of: ${VALID_NODE_ENVS.join(', ')}`);
  }

  if (config.PORT !== undefined) {
    const port = Number(config.PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      errors.push('PORT must be an integer between 1 and 65535');
    }
  }

  if (config.LOG_LEVEL !== undefined && !VALID_LOG_LEVELS.includes(String(config.LOG_LEVEL) as never)) {
    errors.push(`LOG_LEVEL must be one of: ${VALID_LOG_LEVELS.join(', ')}`);
  }

  if (!config.DATABASE_URL || typeof config.DATABASE_URL !== 'string' || !config.DATABASE_URL.trim()) {
    errors.push('DATABASE_URL is required');
  }

  if (config.WEBHOOK_MAX_RETRIES !== undefined) {
    const retries = Number(config.WEBHOOK_MAX_RETRIES);
    if (!Number.isInteger(retries) || retries < 1 || retries > 20) {
      errors.push('WEBHOOK_MAX_RETRIES must be an integer between 1 and 20');
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration: ${errors.join('; ')}`);
  }

  return config;
}

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface HealthReport {
  status: 'ok' | 'degraded';
  service: string;
  uptimeSeconds: number;
  database: 'up' | 'down';
  timestamp: string;
  metrics: {
    webhooksReceived: number;
    webhooksApplied: number;
    webhooksDuplicate: number;
    webhooksIgnoredOutOfOrder: number;
    webhooksUnmatched: number;
  };
}

@Injectable()
export class HealthService {
  private readonly metrics = {
    webhooksReceived: 0,
    webhooksApplied: 0,
    webhooksDuplicate: 0,
    webhooksIgnoredOutOfOrder: 0,
    webhooksUnmatched: 0,
  };

  constructor(private readonly prisma: PrismaService) {}

  recordWebhook(
    kind: 'applied' | 'duplicate' | 'ignored' | 'unmatched',
  ): void {
    this.metrics.webhooksReceived += 1;
    if (kind === 'applied') this.metrics.webhooksApplied += 1;
    if (kind === 'duplicate') this.metrics.webhooksDuplicate += 1;
    if (kind === 'ignored') this.metrics.webhooksIgnoredOutOfOrder += 1;
    if (kind === 'unmatched') this.metrics.webhooksUnmatched += 1;
  }

  async check(): Promise<HealthReport> {
    const dbUp = await this.prisma.ping();

    return {
      status: dbUp ? 'ok' : 'degraded',
      service: 'relaycore-api',
      uptimeSeconds: Math.floor(process.uptime()),
      database: dbUp ? 'up' : 'down',
      timestamp: new Date().toISOString(),
      metrics: { ...this.metrics },
    };
  }
}

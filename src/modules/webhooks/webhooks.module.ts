import { Module } from '@nestjs/common';
import { StatusTransitionService } from './status-transition.service';
import { WebhooksController } from './webhooks.controller';
import { WebhooksRepository } from './webhooks.repository';
import { WebhooksService } from './webhooks.service';

@Module({
  controllers: [WebhooksController],
  providers: [WebhooksService, WebhooksRepository, StatusTransitionService],
  exports: [WebhooksService, StatusTransitionService],
})
export class WebhooksModule {}

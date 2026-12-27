import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ProviderWebhookDto } from './dto/provider-webhook.dto';
import { WebhooksService } from './webhooks.service';

@ApiTags('Webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Post('provider')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Receive an idempotent provider delivery-status webhook event',
  })
  @ApiResponse({
    status: 200,
    description: 'Event persisted and handled (applied, duplicate, or ignored out-of-order)',
  })
  @ApiResponse({ status: 400, description: 'Invalid webhook payload' })
  @ApiResponse({
    status: 404,
    description: 'Unknown messageId (unmatched event persisted for auditing)',
  })
  @ApiResponse({
    status: 409,
    description: 'Concurrent update conflict exhausted retries',
  })
  async handleProviderWebhook(@Body() dto: ProviderWebhookDto) {
    return this.webhooksService.processProviderWebhook(dto);
  }
}

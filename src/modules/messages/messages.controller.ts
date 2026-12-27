import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CreateMessageDto } from './dto/create-message.dto';
import { PaginationDto } from './dto/pagination.dto';
import { MessagesService } from './messages.service';

@ApiTags('Messages')
@Controller()
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Post('messages')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create and persist a new message with status QUEUED' })
  @ApiHeader({
    name: 'x-tenant-id',
    required: false,
    description: 'Optional tenant header; if provided, must match body tenantId',
  })
  @ApiResponse({ status: 201, description: 'Message queued and persisted' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 403, description: 'Header tenantId does not match body tenantId' })
  async createMessage(
    @Body() dto: CreateMessageDto,
    @Headers('x-tenant-id') headerTenantId?: string,
  ) {
    return this.messagesService.createMessage(dto, headerTenantId);
  }

  @Get('messages/:messageId')
  @UseGuards(TenantGuard)
  @ApiOperation({ summary: 'Get message details, current status, and timestamps' })
  @ApiHeader({
    name: 'x-tenant-id',
    required: true,
    description: 'Authenticated tenant identifier',
  })
  @ApiResponse({ status: 200, description: 'Message found' })
  @ApiResponse({ status: 401, description: 'Missing x-tenant-id header' })
  @ApiResponse({ status: 404, description: 'Message not found for this tenant' })
  async getMessageById(
    @Param('messageId') messageId: string,
    @TenantId() tenantId: string,
  ) {
    return this.messagesService.getMessageById(messageId, tenantId);
  }

  @Get('conversations/:conversationId/messages')
  @UseGuards(TenantGuard)
  @ApiOperation({
    summary: 'List conversation messages in stable chronological order with cursor pagination',
  })
  @ApiHeader({
    name: 'x-tenant-id',
    required: true,
    description: 'Authenticated tenant identifier',
  })
  @ApiResponse({ status: 200, description: 'Paginated list of messages' })
  @ApiResponse({ status: 400, description: 'Invalid limit or cursor' })
  @ApiResponse({ status: 401, description: 'Missing x-tenant-id header' })
  async getConversationMessages(
    @Param('conversationId') conversationId: string,
    @TenantId() tenantId: string,
    @Query() query: PaginationDto,
  ) {
    return this.messagesService.getConversationMessages(
      conversationId,
      tenantId,
      query,
    );
  }
}

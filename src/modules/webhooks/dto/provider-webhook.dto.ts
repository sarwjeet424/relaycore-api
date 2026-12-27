import { ApiProperty } from '@nestjs/swagger';
import {
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export enum ProviderMessageStatus {
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  READ = 'READ',
  FAILED = 'FAILED',
}

export class ProviderWebhookDto {
  @ApiProperty({ example: 'evt-001', maxLength: 128 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  eventId!: string;

  @ApiProperty({ example: 'msg-123', maxLength: 128 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  messageId!: string;

  @ApiProperty({ enum: ProviderMessageStatus, example: ProviderMessageStatus.DELIVERED })
  @IsEnum(ProviderMessageStatus, {
    message: 'status must be one of: SENT, DELIVERED, READ, FAILED',
  })
  status!: ProviderMessageStatus;

  @ApiProperty({ example: '2026-10-16T08:30:00.000Z' })
  @IsISO8601({ strict: true }, { message: 'occurredAt must be a valid ISO-8601 timestamp' })
  occurredAt!: string;
}

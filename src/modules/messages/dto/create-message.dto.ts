import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateMessageDto {
  @ApiProperty({ example: 'tenant-a', maxLength: 64 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, {
    message:
      'tenantId must start with alphanumeric and contain only alphanumeric, hyphen, or underscore characters',
  })
  tenantId!: string;

  @ApiProperty({ example: 'conv-100', maxLength: 128 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  conversationId!: string;

  @ApiProperty({ example: '+919876543210', maxLength: 20 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  @Matches(/^\+?[1-9]\d{6,15}$/, {
    message: 'to must be a valid E.164-like phone number (7-16 digits, optional leading +)',
  })
  to!: string;

  @ApiProperty({ example: 'Your Order has shipped', maxLength: 4096 })
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  @MaxLength(4096)
  text!: string;
}

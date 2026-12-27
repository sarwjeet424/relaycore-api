import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { RequestWithContext } from '../interfaces/api-response.interface';

export const TenantId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<RequestWithContext>();
    return request.tenantId ?? '';
  },
);

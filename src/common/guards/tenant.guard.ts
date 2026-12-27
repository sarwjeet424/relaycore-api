import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { RequestWithContext } from '../interfaces/api-response.interface';

const TENANT_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

/**
 * Simulated tenant authentication guard.
 *
 * Assumption: For this exercise, the `x-tenant-id` header represents the
 * authenticated tenant identity. In production, this must be replaced by a
 * verified JWT/API-key/mTLS claim issued by an identity provider.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    const rawHeader = request.headers['x-tenant-id'];
    const tenantId = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

    if (!tenantId || !tenantId.trim()) {
      throw new UnauthorizedException('Missing required x-tenant-id header');
    }

    const trimmed = tenantId.trim();
    if (!TENANT_ID_REGEX.test(trimmed)) {
      throw new BadRequestException(
        'Invalid x-tenant-id header format (1-64 alphanumeric, hyphen, or underscore characters)',
      );
    }

    request.tenantId = trimmed;
    return true;
  }
}

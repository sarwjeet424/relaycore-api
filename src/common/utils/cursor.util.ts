import { BadRequestException } from '@nestjs/common';

export interface MessageCursorPayload {
  createdAt: string;
  id: string;
}

/**
 * Encodes a stable keyset pagination cursor (createdAt + id) as base64url.
 */
export function encodeCursor(payload: MessageCursorPayload): string {
  const json = JSON.stringify(payload);
  return Buffer.from(json, 'utf8').toString('base64url');
}

/**
 * Decodes and validates a base64url pagination cursor.
 * Throws BadRequestException on malformed or tampered cursors.
 */
export function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as Partial<MessageCursorPayload>;

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.createdAt !== 'string' ||
      typeof parsed.id !== 'string' ||
      !parsed.id.trim()
    ) {
      throw new Error('Missing cursor fields');
    }

    const createdAt = new Date(parsed.createdAt);
    if (Number.isNaN(createdAt.getTime())) {
      throw new Error('Invalid cursor timestamp');
    }

    return { createdAt, id: parsed.id };
  } catch {
    throw new BadRequestException('Invalid pagination cursor');
  }
}

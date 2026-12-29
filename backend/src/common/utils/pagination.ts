import { BadRequestException } from '@nestjs/common';

export const DEFAULT_MAX_PAGE_LIMIT = 100;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ParsedCursorPagination {
  limit?: number;
  cursor?: string;
}

export interface CursorPageMeta {
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

/**
 * Parses optional cursor pagination query params.
 * - Rejects malformed limits (non-integer or <= 0) and invalid UUID cursors with 400.
 * - Clamps limit to [1, maxLimit] to prevent unbounded/DoS page sizes.
 */
export function parseCursorPagination(
  rawLimit?: string,
  rawCursor?: string,
  maxLimit = DEFAULT_MAX_PAGE_LIMIT,
): ParsedCursorPagination {
  const result: ParsedCursorPagination = {};

  if (rawLimit !== undefined && rawLimit !== '') {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new BadRequestException('limit must be a positive integer');
    }
    result.limit = Math.min(parsed, maxLimit);
  }

  if (rawCursor !== undefined && rawCursor !== '') {
    if (!UUID_REGEX.test(rawCursor)) {
      throw new BadRequestException('cursor must be a valid UUID');
    }
    result.cursor = rawCursor;
    // Cursor without explicit limit uses a safe default page size
    if (result.limit === undefined) {
      result.limit = 30;
    }
  }

  return result;
}

/**
 * Slices a `take: limit + 1` query result into a page + nextCursor metadata.
 */
export function buildCursorPage<T extends { id: string }>(
  rows: T[],
  limit: number,
): { items: T[]; pagination: CursorPageMeta } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].id : null;
  return {
    items,
    pagination: {
      limit,
      hasMore,
      nextCursor,
    },
  };
}

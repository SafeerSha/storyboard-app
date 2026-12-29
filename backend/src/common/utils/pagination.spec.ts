import { BadRequestException } from '@nestjs/common';
import {
  buildCursorPage,
  parseCursorPagination,
} from './pagination.js';

describe('cursor pagination utility', () => {
  const validUuid = '11111111-2222-4333-8444-555555555555';

  it('returns empty object when neither limit nor cursor is provided', () => {
    expect(parseCursorPagination(undefined, undefined)).toEqual({});
    expect(parseCursorPagination('', '')).toEqual({});
  });

  it('parses valid limit and clamps values above maxLimit', () => {
    expect(parseCursorPagination('25', undefined)).toEqual({ limit: 25 });
    expect(parseCursorPagination('500', undefined)).toEqual({ limit: 100 });
  });

  it('defaults limit to 30 when cursor is provided without limit', () => {
    expect(parseCursorPagination(undefined, validUuid)).toEqual({
      limit: 30,
      cursor: validUuid,
    });
  });

  it('rejects malformed limits and non-UUID cursors', () => {
    expect(() => parseCursorPagination('0', undefined)).toThrow(BadRequestException);
    expect(() => parseCursorPagination('-5', undefined)).toThrow(BadRequestException);
    expect(() => parseCursorPagination('abc', undefined)).toThrow(BadRequestException);
    expect(() => parseCursorPagination('10.5', undefined)).toThrow(BadRequestException);
    expect(() => parseCursorPagination('10', 'not-a-uuid')).toThrow(BadRequestException);
  });

  it('builds cursor page metadata accurately when more rows exist', () => {
    const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(buildCursorPage(rows, 2)).toEqual({
      items: [{ id: 'a' }, { id: 'b' }],
      pagination: { limit: 2, hasMore: true, nextCursor: 'b' },
    });
  });

  it('builds cursor page metadata accurately on the last page', () => {
    const rows = [{ id: 'a' }, { id: 'b' }];
    expect(buildCursorPage(rows, 2)).toEqual({
      items: [{ id: 'a' }, { id: 'b' }],
      pagination: { limit: 2, hasMore: false, nextCursor: null },
    });
  });
});

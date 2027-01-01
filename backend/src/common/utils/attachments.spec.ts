import { BadRequestException } from '@nestjs/common';
import {
  buildAsciiDownloadFilename,
  MAX_ATTACHMENT_BYTES,
  sanitizeAttachmentFileName,
  validateAttachmentUrl,
  validateUploadedAttachment,
} from './attachments.js';

describe('attachments utils', () => {
  it('accepts valid PDF and detects magic MIME', () => {
    const buf = Buffer.from('%PDF-1.7\nhello');
    const result = validateUploadedAttachment({
      originalname: 'spec.bin',
      mimetype: 'application/octet-stream',
      size: buf.length,
      buffer: buf,
    });
    expect(result.ext).toBe('pdf');
    expect(result.mimeType).toBe('application/pdf');
    expect(result.fileName).toBe('spec.bin');
  });

  it('rejects PE/MZ executables regardless of extension', () => {
    const buf = Buffer.from([0x4d, 0x5a, 0x90, 0x00]);
    expect(() =>
      validateUploadedAttachment({
        originalname: 'invoice.pdf',
        mimetype: 'application/pdf',
        size: buf.length,
        buffer: buf,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects blocked script/active-content extensions like .html and .svg', () => {
    const buf = Buffer.from('<script>alert(1)</script>');
    expect(() =>
      validateUploadedAttachment({
        originalname: 'evil.html',
        mimetype: 'text/html',
        size: buf.length,
        buffer: buf,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateUploadedAttachment({
        originalname: 'icon.svg',
        mimetype: 'image/svg+xml',
        size: buf.length,
        buffer: buf,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects files larger than 25 MB', () => {
    const buf = Buffer.alloc(MAX_ATTACHMENT_BYTES + 1, 0x20);
    expect(() =>
      validateUploadedAttachment({
        originalname: 'huge.txt',
        mimetype: 'text/plain',
        size: buf.length,
        buffer: buf,
      }),
    ).toThrow(BadRequestException);
  });

  it('sanitizes filenames against path traversal and header injection', () => {
    expect(sanitizeAttachmentFileName('../../etc/passwd\r\n.txt', 'txt')).toBe(
      'passwd__.txt',
    );
    expect(buildAsciiDownloadFilename('my "file"name.pdf')).toBe(
      'my _file_name.pdf',
    );
  });

  it('validates attachment URLs and blocks javascript:/data: schemes', () => {
    expect(validateAttachmentUrl('/api/tasks/1/attachments/2/download')).toBe(
      '/api/tasks/1/attachments/2/download',
    );
    expect(validateAttachmentUrl('https://example.com/file.pdf')).toBe(
      'https://example.com/file.pdf',
    );
    expect(() => validateAttachmentUrl('javascript:alert(1)')).toThrow(
      BadRequestException,
    );
    expect(() => validateAttachmentUrl('data:text/html,hi')).toThrow(
      BadRequestException,
    );
  });
});

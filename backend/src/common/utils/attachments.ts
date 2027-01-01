import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { StorageService } from '../services/storage.service.js';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB

const LOCAL_ATTACHMENTS_BASE_DIR = path.resolve(
  process.cwd(),
  'uploads',
  'attachments',
);

const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'dll',
  'so',
  'dylib',
  'msi',
  'bat',
  'cmd',
  'com',
  'scr',
  'pif',
  'vbs',
  'vbe',
  'js',
  'mjs',
  'cjs',
  'jse',
  'wsf',
  'wsh',
  'ps1',
  'psm1',
  'sh',
  'bash',
  'zsh',
  'php',
  'py',
  'rb',
  'pl',
  'jar',
  'html',
  'htm',
  'xhtml',
  'svg',
  'hta',
  'reg',
]);

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
  md: 'text/markdown',
  json: 'application/json',
  xml: 'application/xml',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  eml: 'message/rfc822',
  fig: 'application/octet-stream',
  sketch: 'application/octet-stream',
  xd: 'application/octet-stream',
};

export interface UploadedAttachmentFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

function isExecutableBinary(buf: Buffer): boolean {
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return true; // PE / MZ
  if (
    buf.length >= 4 &&
    buf[0] === 0x7f &&
    buf[1] === 0x45 &&
    buf[2] === 0x4c &&
    buf[3] === 0x46
  ) {
    return true; // ELF
  }
  if (buf.length >= 4) {
    const magic = buf.readUInt32BE(0);
    // Mach-O 32/64 and fat binaries
    if (
      magic === 0xfeedface ||
      magic === 0xcefaedfe ||
      magic === 0xfeedfacf ||
      magic === 0xcffaedfe ||
      magic === 0xcafebabe
    ) {
      return true;
    }
  }
  if (buf.length >= 2 && buf[0] === 0x23 && buf[1] === 0x21) return true; // #! shebang
  return false;
}

function detectMagicMime(buf: Buffer): { ext: string; mimeType: string } | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { ext: 'pdf', mimeType: 'application/pdf' };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }
  if (
    buf.length >= 6 &&
    (buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buf.subarray(0, 6).toString('ascii') === 'GIF89a')
  ) {
    return { ext: 'gif', mimeType: 'image/gif' };
  }
  return null;
}

export function sanitizeAttachmentFileName(
  rawName: string | undefined,
  fallbackExt: string,
): string {
  const base = path
    .basename(rawName || '')
    .replace(/[\r\n\x00-\x1f\x7f"\\/:*?<>|]/g, '_')
    .trim()
    .slice(0, 180);
  return base || `attachment.${fallbackExt}`;
}

export function validateAttachmentUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new BadRequestException('fileUrl is required');
  }
  if (trimmed.startsWith('/api/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    // fall through
  }
  throw new BadRequestException('Invalid fileUrl protocol');
}

export function validateUploadedAttachment(
  file: UploadedAttachmentFile | undefined,
): { fileName: string; ext: string; mimeType: string; buffer: Buffer } {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new BadRequestException('Please select a file to upload');
  }
  if (file.buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new BadRequestException('Attachment must be 25 MB or smaller');
  }
  if (isExecutableBinary(file.buffer)) {
    throw new BadRequestException('Executable or script files are not allowed');
  }

  const rawExt = path.extname(file.originalname || '').replace(/^\./, '').toLowerCase();
  if (rawExt && BLOCKED_EXTENSIONS.has(rawExt)) {
    throw new BadRequestException(`File type ".${rawExt}" is not allowed`);
  }

  const magic = detectMagicMime(file.buffer);
  const ext = magic?.ext || (/^[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : 'bin');
  const mimeType =
    magic?.mimeType || MIME_BY_EXT[ext] || 'application/octet-stream';
  const fileName = sanitizeAttachmentFileName(file.originalname, ext);

  return { fileName, ext, mimeType, buffer: file.buffer };
}

function resolveLocalPath(storageKey: string): string | null {
  if (!storageKey || storageKey.includes('..') || storageKey.startsWith('/')) {
    return null;
  }
  const normalized = storageKey.replace(/^attachments\//, '');
  const resolved = path.resolve(LOCAL_ATTACHMENTS_BASE_DIR, normalized);
  if (
    resolved !== LOCAL_ATTACHMENTS_BASE_DIR &&
    !resolved.startsWith(LOCAL_ATTACHMENTS_BASE_DIR + path.sep)
  ) {
    return null;
  }
  return resolved;
}

export async function storeAttachmentFile(
  scope: 'tasks' | 'stories',
  entityId: string,
  ext: string,
  buffer: Buffer,
  mimeType: string,
  storage?: StorageService,
): Promise<string> {
  const storageKey = `attachments/${scope}/${entityId}/${randomUUID()}.${ext}`;
  if (storage?.isConfigured()) {
    const uploaded = await storage.uploadObject(storageKey, buffer, mimeType);
    if (uploaded) {
      return storageKey;
    }
  }

  const localPath = resolveLocalPath(storageKey);
  if (!localPath) {
    throw new BadRequestException('Invalid storage path');
  }
  await fs.mkdir(path.dirname(localPath), { recursive: true });
  await fs.writeFile(localPath, buffer);
  return storageKey;
}

export async function readAttachmentFile(
  storageKey: string,
  fallbackMime: string | null,
  storage?: StorageService,
): Promise<{ body: Buffer; contentType: string }> {
  const mime = fallbackMime || 'application/octet-stream';
  if (storage?.isConfigured()) {
    const obj = await storage.getObject(storageKey);
    if (obj) {
      return {
        body: Buffer.from(obj.body),
        contentType: fallbackMime || obj.contentType || mime,
      };
    }
  }

  const localPath = resolveLocalPath(storageKey);
  if (localPath) {
    try {
      const body = await fs.readFile(localPath);
      return { body, contentType: mime };
    } catch {
      // fall through
    }
  }

  throw new NotFoundException('Attachment file could not be found');
}

export async function deleteAttachmentFile(
  storageKey: string | null | undefined,
  storage?: StorageService,
): Promise<void> {
  if (!storageKey) return;
  if (storage?.isConfigured()) {
    try {
      await storage.deleteObject(storageKey);
    } catch {
      // best effort cleanup
    }
  }
  const localPath = resolveLocalPath(storageKey);
  if (localPath) {
    try {
      await fs.unlink(localPath);
    } catch {
      // file may not exist locally
    }
  }
}

export function buildAsciiDownloadFilename(rawName: string): string {
  return sanitizeAttachmentFileName(rawName, 'bin').replace(
    /[^\x20-\x7e]|["\\]/g,
    '_',
  );
}

export function serializeAttachment<
  T extends {
    id: string;
    name: string;
    fileUrl: string;
    fileKey: string | null;
    fileType: string | null;
    fileSize: bigint | null;
    uploadedById: string | null;
    uploadedByName: string | null;
    createdAt: Date;
    taskId?: string;
    storyId?: string;
  },
>(a: T) {
  return {
    id: a.id,
    ...(a.taskId ? { taskId: a.taskId, task_id: a.taskId } : {}),
    ...(a.storyId ? { storyId: a.storyId, story_id: a.storyId } : {}),
    name: a.name,
    fileUrl: a.fileUrl,
    file_url: a.fileUrl,
    fileKey: a.fileKey,
    file_key: a.fileKey,
    fileType: a.fileType,
    file_type: a.fileType,
    fileSize: a.fileSize !== null ? Number(a.fileSize) : null,
    file_size: a.fileSize !== null ? Number(a.fileSize) : null,
    uploadedById: a.uploadedById,
    uploaded_by_id: a.uploadedById,
    uploadedByName: a.uploadedByName,
    uploaded_by_name: a.uploadedByName,
    createdAt: a.createdAt,
    created_at: a.createdAt,
  };
}

export interface ParsedEmlAttachment {
  fileName: string;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';
  data: Buffer;
}

export interface ParsedEml {
  subject: string;
  from: string;
  date: string;
  textBody: string;
  attachment: ParsedEmlAttachment | null;
}

const MAX_BODY_CHARS = 16_000;
const MAX_MIME_DEPTH = 5;
const MAX_MIME_PARTS = 30;
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;

function splitHeaderAndBody(raw: string): { headers: string; body: string } {
  const crlfIdx = raw.indexOf('\r\n\r\n');
  if (crlfIdx !== -1) {
    return { headers: raw.slice(0, crlfIdx), body: raw.slice(crlfIdx + 4) };
  }
  const lfIdx = raw.indexOf('\n\n');
  if (lfIdx !== -1) {
    return { headers: raw.slice(0, lfIdx), body: raw.slice(lfIdx + 2) };
  }
  return { headers: raw, body: '' };
}

function parseHeaders(rawHeaders: string): Map<string, string> {
  const unfolded = rawHeaders.replace(/\r?\n[ \t]+/g, ' ');
  const map = new Map<string, string>();
  for (const line of unfolded.split(/\r?\n/)) {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();
    if (!map.has(key)) {
      map.set(key, val);
    }
  }
  return map;
}

function decodeQuotedPrintable(input: string): Buffer {
  const normalized = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]!;
    if (ch === '=' && /^[0-9A-Fa-f]{2}$/.test(normalized.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(normalized.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(ch.charCodeAt(0) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

function decodeEncodedWords(value: string): string {
  return value.replace(
    /=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g,
    (_m, _charset: string, encoding: string, text: string) => {
      try {
        if (encoding.toUpperCase() === 'B') {
          return Buffer.from(text, 'base64').toString('utf8');
        }
        return decodeQuotedPrintable(text.replace(/_/g, ' ')).toString('utf8');
      } catch {
        return text;
      }
    },
  );
}

function getHeaderParam(headerValue: string | undefined, param: string): string | null {
  if (!headerValue) return null;
  const escaped = param.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const quoted = new RegExp(`${escaped}\\s*=\\s*"([^"]*)"`, 'i').exec(headerValue);
  if (quoted?.[1]) return quoted[1].trim();
  const bare = new RegExp(`${escaped}\\s*=\\s*([^;\\s]+)`, 'i').exec(headerValue);
  return bare?.[1]?.trim() || null;
}

function decodePartBuffer(rawBody: string, encoding: string): Buffer {
  const enc = encoding.toLowerCase().trim();
  if (enc === 'base64') {
    const cleaned = rawBody.replace(/[^A-Za-z0-9+/=]/g, '');
    return Buffer.from(cleaned, 'base64');
  }
  if (enc === 'quoted-printable') {
    return decodeQuotedPrintable(rawBody);
  }
  return Buffer.from(rawBody, 'utf8');
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#8377;/gi, '₹')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function detectSupportedAttachmentMime(
  data: Buffer,
  declaredMime: string,
): ParsedEmlAttachment['mimeType'] | null {
  if (data.length < 12 || data.length > MAX_ATTACHMENT_BYTES) return null;
  // PDF: %PDF-
  if (data.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  // PNG: 89 50 4E 47
  if (data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return 'image/jpeg';
  }
  // WEBP: RIFF....WEBP
  if (
    data.subarray(0, 4).toString('ascii') === 'RIFF' &&
    data.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  void declaredMime;
  return null;
}

export function parseEmlBuffer(buffer: Buffer): ParsedEml {
  const raw = buffer.toString('utf8');
  const { headers: topHeadersRaw, body: topBody } = splitHeaderAndBody(raw);
  const topHeaders = parseHeaders(topHeadersRaw);

  const subject = decodeEncodedWords(topHeaders.get('subject') ?? '').slice(0, 300);
  const from = decodeEncodedWords(topHeaders.get('from') ?? '').slice(0, 300);
  const date = (topHeaders.get('date') ?? '').slice(0, 120);

  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  let attachment: ParsedEmlAttachment | null = null;
  let seenParts = 0;

  const walk = (headers: Map<string, string>, body: string, depth: number) => {
    if (depth > MAX_MIME_DEPTH || seenParts >= MAX_MIME_PARTS) return;
    seenParts++;

    const contentType = headers.get('content-type') ?? 'text/plain';
    const mime = contentType.split(';')[0]?.trim().toLowerCase() ?? 'text/plain';
    const encoding = headers.get('content-transfer-encoding') ?? '7bit';
    const disposition = (headers.get('content-disposition') ?? '').toLowerCase();

    if (mime.startsWith('multipart/')) {
      const boundary = getHeaderParam(contentType, 'boundary');
      if (!boundary) return;
      const marker = `--${boundary}`;
      const segments = body.split(marker);
      for (let i = 1; i < segments.length; i++) {
        const seg = segments[i]!;
        if (seg.startsWith('--')) break;
        const trimmed = seg.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
        if (!trimmed) continue;
        const child = splitHeaderAndBody(trimmed);
        walk(parseHeaders(child.headers), child.body, depth + 1);
      }
      return;
    }

    const fileNameRaw =
      getHeaderParam(headers.get('content-disposition'), 'filename') ||
      getHeaderParam(contentType, 'name') ||
      '';
    const fileName = decodeEncodedWords(fileNameRaw).slice(0, 160);
    const isAttachment =
      disposition.startsWith('attachment') ||
      mime === 'application/pdf' ||
      mime.startsWith('image/');

    if (isAttachment) {
      if (!attachment && (mime === 'application/pdf' || mime.startsWith('image/') || /\.pdf$/i.test(fileName))) {
        const decoded = decodePartBuffer(body, encoding);
        const verifiedMime = detectSupportedAttachmentMime(decoded, mime);
        if (verifiedMime) {
          attachment = {
            fileName: fileName || (verifiedMime === 'application/pdf' ? 'invoice.pdf' : 'receipt'),
            mimeType: verifiedMime,
            data: decoded,
          };
        }
      }
      return;
    }

    if (mime === 'text/plain') {
      const text = decodePartBuffer(body, encoding).toString('utf8').replace(/\r/g, '').trim();
      if (text) plainParts.push(text);
    } else if (mime === 'text/html') {
      const html = decodePartBuffer(body, encoding).toString('utf8');
      const text = htmlToPlainText(html);
      if (text) htmlParts.push(text);
    }
  };

  walk(topHeaders, topBody, 0);

  const combinedBody = (plainParts.length > 0 ? plainParts.join('\n\n') : htmlParts.join('\n\n'))
    .slice(0, MAX_BODY_CHARS)
    .trim();

  return {
    subject,
    from,
    date,
    textBody: combinedBody,
    attachment,
  };
}

import { NextFunction, Request, Response } from 'express';
import * as zlib from 'zlib';

const MIN_COMPRESS_BYTES = 1024;
const COMPRESSIBLE_CONTENT_TYPE_RE =
  /^(text\/|application\/(json|javascript|xml|xhtml\+xml)|image\/svg\+xml)/i;

function selectEncoding(acceptEncodingHeader: string | string[] | undefined): 'br' | 'gzip' | null {
  if (!acceptEncodingHeader) return null;
  const raw = Array.isArray(acceptEncodingHeader)
    ? acceptEncodingHeader.join(',')
    : acceptEncodingHeader;
  const lower = raw.toLowerCase();
  if (/\bbr\b/.test(lower)) return 'br';
  if (/\bgzip\b/.test(lower)) return 'gzip';
  return null;
}

function appendVary(res: Response, value: string): void {
  const existing = res.getHeader('Vary');
  if (!existing) {
    res.setHeader('Vary', value);
    return;
  }
  const str = Array.isArray(existing) ? existing.join(', ') : String(existing);
  if (
    !str
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .includes(value.toLowerCase())
  ) {
    res.setHeader('Vary', `${str}, ${value}`);
  }
}

function isCompressibleContentType(contentType: unknown): boolean {
  if (!contentType) return false;
  const str = Array.isArray(contentType)
    ? String(contentType[0])
    : String(contentType);
  return COMPRESSIBLE_CONTENT_TYPE_RE.test(str.split(';')[0].trim());
}

/**
 * Zero-dependency Express HTTP compression middleware using Node's built-in zlib.
 * Intercepts buffered responses (res.json / res.send) >= 1 KB when the client
 * supports Brotli (`br`) or `gzip`, skipping streams, HEAD/204/304, already-encoded
 * payloads, and `Cache-Control: no-transform`.
 */
export function httpCompressionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const encoding = selectEncoding(req.headers['accept-encoding']);
  if (!encoding || req.method === 'HEAD') {
    next();
    return;
  }

  appendVary(res, 'Accept-Encoding');

  const originalSend = res.send.bind(res);

  res.send = ((body?: any): Response => {
    if (res.headersSent) {
      return originalSend(body);
    }

    if (res.statusCode === 204 || res.statusCode === 304) {
      return originalSend(body);
    }

    const cacheControl = String(res.getHeader('Cache-Control') || '');
    if (/\bno-transform\b/i.test(cacheControl)) {
      return originalSend(body);
    }

    if (res.getHeader('Content-Encoding')) {
      return originalSend(body);
    }

    let buffer: Buffer;
    if (Buffer.isBuffer(body)) {
      buffer = body;
      if (!res.getHeader('Content-Type')) {
        return originalSend(body);
      }
    } else if (typeof body === 'string') {
      buffer = Buffer.from(body, 'utf8');
      if (!res.getHeader('Content-Type')) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
      }
    } else if (body !== undefined && body !== null && typeof body === 'object') {
      const serialized = JSON.stringify(body);
      buffer = Buffer.from(serialized, 'utf8');
      if (!res.getHeader('Content-Type')) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
      }
    } else {
      return originalSend(body);
    }

    const contentType = res.getHeader('Content-Type');
    if (
      buffer.length < MIN_COMPRESS_BYTES ||
      !isCompressibleContentType(contentType)
    ) {
      return originalSend(body);
    }

    const onCompressed = (err: Error | null, compressed: Buffer) => {
      if (err || res.headersSent) {
        originalSend(buffer);
        return;
      }
      res.removeHeader('Content-Length');
      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Content-Length', compressed.length);
      originalSend(compressed);
    };

    if (encoding === 'br') {
      zlib.brotliCompress(
        buffer,
        {
          params: {
            [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
          },
        },
        onCompressed,
      );
    } else {
      zlib.gzip(buffer, { level: 6 }, onCompressed);
    }

    return res;
  }) as Response['send'];

  next();
}

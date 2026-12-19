/**
 * Vercel Standalone Raw-Body Webhook Handler: Razorpay (TEST MODE ONLY)
 *
 * `bodyParser: false` guarantees exact raw bytes reach HMAC-SHA256 verification.
 * Hard stream cap: 1 MB (HTTP 413). Non-POST requests return HTTP 405.
 */

import { PLATFORM_MAX_WEBHOOK_BYTES } from '../../../src/server/services/platformConfig.js';
import {
  processRazorpayWebhookRaw,
  type WebhookServiceDeps,
} from '../../../src/server/services/platformWebhookService.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

function sendJson(res: any, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readRawBodyCapped(req: any, maxBytes: number): Promise<Buffer> {
  if (Buffer.isBuffer(req.rawBody)) {
    if (req.rawBody.length > maxBytes) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    return req.rawBody;
  }

  return await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer | string) => {
      if (aborted) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        aborted = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (aborted) return;
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err: unknown) => {
      if (aborted) return;
      reject(err);
    });
  });
}

export async function handleRazorpayWebhookRequest(
  req: any,
  res: any,
  deps?: WebhookServiceDeps
): Promise<void> {
  if (String(req.method || '').toUpperCase() !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { received: false, code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' });
    return;
  }

  let rawBody: Buffer;
  try {
    rawBody = await readRawBodyCapped(req, PLATFORM_MAX_WEBHOOK_BYTES);
  } catch (err) {
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      sendJson(res, 413, {
        received: false,
        code: 'WEBHOOK_PAYLOAD_TOO_LARGE',
        error: 'Webhook payload exceeds 1 MB maximum size.',
      });
      return;
    }
    sendJson(res, 400, {
      received: false,
      code: 'STREAM_READ_ERROR',
      error: 'Unable to read request body.',
    });
    return;
  }

  const sigHeader = req.headers?.['x-razorpay-signature'];
  const eventIdHeader = req.headers?.['x-razorpay-event-id'];

  const result = await processRazorpayWebhookRaw(
    {
      rawBody,
      signatureHeader: typeof sigHeader === 'string' ? sigHeader : undefined,
      eventIdHeader: typeof eventIdHeader === 'string' ? eventIdHeader : undefined,
    },
    deps
  );

  sendJson(res, result.httpStatus, result.body);
}

export default async function handler(req: any, res: any): Promise<void> {
  await handleRazorpayWebhookRequest(req, res);
}

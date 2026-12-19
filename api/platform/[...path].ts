/**
 * Vercel Serverless Function Adapter: Global Paid Learning Platform API (`/api/platform/*`)
 *
 * Excludes `/api/platform/webhooks/*` (handled by standalone raw-body functions
 * `api/platform/webhooks/razorpay.ts` and `api/platform/webhooks/stripe.ts`).
 */

import express from 'express';
import { platformRouter } from '../../src/server/routes/platformRoutes.js';

const app = express();
app.set('trust proxy', 1);

const jsonParser = express.json({ limit: '2mb' });
const urlencodedParser = express.urlencoded({ extended: true, limit: '2mb' });

app.use((req, res, next) => {
  if ((req as any)._body || req.body !== undefined) {
    (req as any)._body = true;
    next();
    return;
  }
  jsonParser(req, res, next);
});

app.use((req, res, next) => {
  if ((req as any)._body || req.body !== undefined) {
    (req as any)._body = true;
    next();
    return;
  }
  urlencodedParser(req, res, next);
});

app.use((err: any, _req: any, res: any, next: any) => {
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    res.status(400).json({
      success: false,
      code: 'INVALID_JSON',
      error: 'Bad Request: Request body contains invalid JSON.',
    });
    return;
  }
  next(err);
});

// Defense-in-depth: webhooks must never pass through the JSON catch-all adapter
app.use('/api/platform/webhooks', (_req, res) => {
  res.status(404).json({
    success: false,
    code: 'WEBHOOK_ROUTE_ISOLATED',
    error: 'Webhook endpoints are served directly by raw-body handlers.',
  });
});

app.use('/api/platform', platformRouter);

app.use('/api/platform', (_req, res) => {
  res.status(404).json({
    success: false,
    code: 'NOT_FOUND',
    error: 'Platform API endpoint not found.',
  });
});

function normalizeCatchAllRequest(req: any): void {
  const rawUrl = typeof req.url === 'string' && req.url.length > 0 ? req.url : '/api/platform';
  const parsed = new URL(rawUrl, 'http://localhost');

  const rawQueryPath =
    parsed.searchParams.getAll('path').length > 0
      ? parsed.searchParams.getAll('path')
      : req.query && typeof req.query === 'object' && 'path' in req.query
        ? Array.isArray(req.query.path)
          ? req.query.path.map(String)
          : req.query.path !== undefined
            ? [String(req.query.path)]
            : []
        : [];

  const isCatchAllPlaceholder =
    parsed.pathname === '/api/platform/[...path]' ||
    parsed.pathname === '/api/platform/%5B...path%5D' ||
    parsed.pathname === '/[...path]' ||
    parsed.pathname === '/%5B...path%5D';

  const cleanSegments = rawQueryPath
    .flatMap((part) => part.split('/'))
    .map((seg) => seg.trim())
    .filter(Boolean);

  let normalizedPathname = parsed.pathname;
  let stripSyntheticPath = false;

  if (isCatchAllPlaceholder) {
    normalizedPathname =
      cleanSegments.length > 0 ? `/api/platform/${cleanSegments.join('/')}` : '/api/platform';
    stripSyntheticPath = true;
  } else if (!normalizedPathname.startsWith('/api/platform')) {
    const trimmed = normalizedPathname.replace(/^\/+/, '');
    normalizedPathname = trimmed ? `/api/platform/${trimmed}` : '/api/platform';
  } else if (parsed.searchParams.has('path') && cleanSegments.length > 0) {
    const expectedTail = `/api/platform/${cleanSegments.join('/')}`;
    if (normalizedPathname === expectedTail || normalizedPathname === `${expectedTail}/`) {
      stripSyntheticPath = true;
    }
  }

  if (stripSyntheticPath) {
    parsed.searchParams.delete('path');
    if (
      req.query &&
      typeof req.query === 'object' &&
      Object.prototype.hasOwnProperty.call(req.query, 'path')
    ) {
      delete req.query.path;
    }
  }

  const search = parsed.searchParams.toString();
  const finalUrl = `${normalizedPathname}${search ? `?${search}` : ''}`;
  req.url = finalUrl;
  req.originalUrl = finalUrl;
}

export default async function handler(req: any, res: any): Promise<void> {
  normalizeCatchAllRequest(req);

  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      const contentType = String(req.headers?.['content-type'] || '').toLowerCase();
      if (contentType.includes('application/x-www-form-urlencoded')) {
        req.body = Object.fromEntries(new URLSearchParams(req.body));
      } else if (!contentType || contentType.includes('application/json')) {
        const trimmed = req.body.trim();
        if (!trimmed) {
          req.body = {};
        } else {
          try {
            req.body = JSON.parse(trimmed);
          } catch {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                success: false,
                code: 'INVALID_JSON',
                error: 'Bad Request: Request body contains invalid JSON.',
              })
            );
            return;
          }
        }
      }
    }
    (req as any)._body = true;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      res.off('finish', done);
      res.off('close', done);
      resolve();
    };

    res.once('finish', done);
    res.once('close', done);

    app(req, res, (err?: unknown) => {
      if (!res.headersSent) {
        const status = typeof (err as any)?.status === 'number' ? (err as any).status : 500;
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : 'Unexpected server error.';
        res.status(status).json({ success: false, error: message });
      }
      done();
    });
  });
}

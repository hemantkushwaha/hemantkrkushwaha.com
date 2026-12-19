import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { ingestRouter } from './src/server/routes/ingestRoutes.js';
import storageRouter from './src/server/routes/storageRoutes.js';
import automationRouter from './src/server/routes/automationRoutes.js';
import { googleAuthRouter } from './src/server/routes/googleAuthRoutes.js';
import googleDriveRouter from './src/server/routes/googleDriveRoutes.js';
import { visitorRouter } from './src/server/routes/visitorRoutes.js';
import { lmsRouter } from './src/server/routes/lmsRoutes.js';
import { platformRouter } from './src/server/routes/platformRoutes.js';
import {
  processRazorpayWebhookRaw,
  processStripeWebhookRaw,
} from './src/server/services/platformWebhookService.js';

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Global Paid Learning Platform raw-body webhooks MUST precede express.json()
  app.post(
    '/api/platform/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '1mb' }),
    async (req, res) => {
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const result = await processRazorpayWebhookRaw({
        rawBody,
        signatureHeader:
          typeof req.headers['x-razorpay-signature'] === 'string'
            ? req.headers['x-razorpay-signature']
            : undefined,
        eventIdHeader:
          typeof req.headers['x-razorpay-event-id'] === 'string'
            ? req.headers['x-razorpay-event-id']
            : undefined,
      });
      res.status(result.httpStatus).json(result.body);
    }
  );

  app.post(
    '/api/platform/webhooks/stripe',
    express.raw({ type: 'application/json', limit: '1mb' }),
    async (req, res) => {
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const result = await processStripeWebhookRaw({
        rawBody,
        signatureHeader:
          typeof req.headers['stripe-signature'] === 'string'
            ? req.headers['stripe-signature']
            : undefined,
      });
      res.status(result.httpStatus).json(result.body);
    }
  );

  app.use(express.json({ limit: '60mb' }));
  app.use(express.urlencoded({ extended: true, limit: '60mb' }));

  // API routes FIRST
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || 'development'
    });
  });

  // Step 3: Database Connection Status API (safe diagnostics, zero secret leakage)
  app.get('/api/database/status', (req, res) => {
    const hasUrl = Boolean(process.env.VITE_SUPABASE_URL);
    const hasPublishableKey = Boolean(process.env.VITE_SUPABASE_PUBLISHABLE_KEY);
    const hasSecretKey = Boolean(process.env.SUPABASE_SECRET_KEY);

    res.json({
      database: 'PostgreSQL (Supabase)',
      architecture: 'Unified Content Model',
      tables: ['content', 'tags', 'content_tags', 'content_relationships'],
      configured: hasUrl && hasPublishableKey,
      connectionDetails: {
        hasSupabaseUrl: hasUrl,
        hasSupabasePublishableKey: hasPublishableKey,
        hasSecretKey: hasSecretKey,
      },
      message: (hasUrl && hasPublishableKey)
        ? 'Supabase connection parameters detected in environment.'
        : 'Supabase credentials not yet supplied in environment. System is ready to connect upon credentials entry.'
    });
  });

  // Step 10: Secure Server-Side Content Ingestion API
  app.use('/api/ingest', ingestRouter);

  // Step 16: External Automation Gateway API
  app.use('/api/automation', automationRouter);

  // Step 22: Google Drive OAuth 2.0 Foundation API
  app.use('/api/auth/google', googleAuthRouter);

  // Step 23: Google Drive Read-Only File Listing API
  app.use('/api/google-drive', googleDriveRouter);

  // Step 12: Secure Storage & Signed URL API
  app.use('/api/storage', storageRouter);
  app.use('/api/content', storageRouter);

  // Step 28: Real Website Visitor Counter API
  app.use('/api/visits', visitorRouter);

  // Secure Generative AI Learning Hub LMS API (Auth, RBAC, Calendar, View-Only Resources, Assessments)
  app.use('/api/lms', lmsRouter);

  // Global Paid Learning & Certification Platform API (isolated platform_* tables, test mode)
  app.use('/api/platform', platformRouter);

  // Vite middleware for development or static serving for production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

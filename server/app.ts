import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import authRouter from './routes/auth.js';
import mediaRouter from './routes/media.js';
import platformConfigRouter from './routes/platformConfig.js';
import publishRouter from './routes/publish.js';
import oauthCallbackRouter from './routes/oauthCallback.js';
import campaignsRouter from './routes/campaigns.js';
import aiPrefsRouter from './routes/aiPrefs.js';
import linkedInRouter from './routes/linkedin.js';
import blueskyRouter from './routes/bluesky.js';
import { ready } from './routes/ready.js';
import { createTynhubAuthRouter } from './routes/tynhubAuth.js';
import { tynhubOidcConfig } from './utils/tynhubOidc.js';

/**
 * Factory function that creates and configures the Express application.
 * Exporting this separately from the HTTP listener makes the app trivially
 * testable with Supertest without binding to a real port.
 */
export function createApp(): express.Application {
  const app = express();

  // ── Proxy trust ─────────────────────────────────────────────────────────────
  // App Platform's ingress (and the Vite dev proxy) forward requests with an
  // X-Forwarded-For header. Trust a bounded number of proxy hops so
  // express-rate-limit can identify clients by their real IP instead of
  // throwing ERR_ERL_UNEXPECTED_X_FORWARDED_FOR. A fixed hop count (default 1)
  // is used rather than `true` so a client cannot spoof the whole header chain.
  // Override with TRUST_PROXY for topologies with more proxies in front.
  const trustProxy = Number(process.env.TRUST_PROXY ?? 1);
  app.set('trust proxy', Number.isFinite(trustProxy) ? trustProxy : 1);

  // ── CORS ───────────────────────────────────────────────────────────────────
  // credentials: true is required for the browser to send/receive cookies
  // cross-origin. The allowed origin must be explicit (not '*') when
  // credentials are enabled.
  const frontendUrl = process.env.FRONTEND_URL;
  if (!frontendUrl && process.env.NODE_ENV === 'production') {
    throw new Error(
      'FRONTEND_URL environment variable must be set in production to restrict CORS. ' +
        'Example: FRONTEND_URL=https://app.example.com',
    );
  }

  // ── TynHub sign-in (hosted only) ───────────────────────────────────────────
  // Throws on bad AUTOMARKETER_MODE, partial TYNHUB_OIDC_* vars, or TynHub
  // configured on a selfhost install: fail fast before accepting traffic.
  const tynhubOidc = tynhubOidcConfig();

  app.use(
    cors({
      origin: frontendUrl ?? 'http://localhost:5173',
      credentials: true, // required for cross-origin cookie exchange
    }),
  );

  // ── Cookie parsing ──────────────────────────────────────────────────────────
  app.use(cookieParser());

  // ── Media ─────────────────────────────────────────────────────────────────
  // Mounted before the global JSON parser so its upload route can use its own
  // raised body limit for base64 images, while every other route keeps the
  // small default below. Needs cookies (above) for the authenticated upload.
  app.use('/api/media', mediaRouter);

  // ── Body parsing ────────────────────────────────────────────────────────────
  app.use(express.json());

  // ── Routes ────────────────────────────────────────────────────────────────
  // The authRouter applies its own rate limiter (20 req / 15 min per IP) to
  // all auth endpoints before any handler runs — see server/routes/auth.ts.
  app.use('/api/auth', authRouter);

  // "Continue with TynHub" + linked identities (/providers, /tynhub/*,
  // /identities). Mounted after authRouter on the same prefix, so requests
  // pass through authRouter's rate limiter first and are counted once.
  app.use('/api/auth', createTynhubAuthRouter(tynhubOidc));

  // Per-user OAuth client IDs (GET/PUT/DELETE) — every endpoint requires
  // authentication; each account owns its own set of client IDs.
  app.use('/api/platform-config', platformConfigRouter);

  // Publish posts to social platforms
  app.use('/api/publish', publishRouter);

  // OAuth callback handler
  app.use('/api/oauth', oauthCallbackRouter);

  // Per-user campaigns (CRUD + bulk import for client migration)
  app.use('/api/campaigns', campaignsRouter);

  // Per-user AI generation preferences (non-sensitive defaults only)
  app.use('/api/ai-prefs', aiPrefsRouter);

  // LinkedIn-specific routes (page/org listing for the page switcher)
  app.use('/api/linkedin', linkedInRouter);

  // Bluesky / AT Protocol OAuth routes (initiation + client metadata)
  app.use('/api/bluesky', blueskyRouter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });
  app.get('/api/ready', ready);

  // ── Global error handler ─────────────────────────────────────────────────
  // Must have exactly four parameters for Express to treat it as an error handler.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
    const isProduction = process.env.NODE_ENV === 'production';

    if (err instanceof Error) {
      // In production: log only the error name and a sanitised message — never
      // stack traces or raw field values which may contain PII or secrets.
      // In development: include the stack for fast debugging.
      console.error('[server] Unhandled error:', {
        name: err.name,
        message: isProduction ? 'Internal server error' : err.message,
        ...(isProduction ? {} : { stack: err.stack }),
      });
    } else {
      console.error('[server] Unhandled non-Error thrown');
    }

    res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
  });

  return app;
}

// Pre-instantiated app for convenience (used by the dev server entry point)
export const app = createApp();

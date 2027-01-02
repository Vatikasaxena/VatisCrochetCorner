import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { env } from './config/env.js';
import { UPLOADS_ROOT } from './middleware/upload.js';
import authRoutes from './routes/auth.routes.js';
import publicRoutes from './routes/public.routes.js';
import adminRoutes from './routes/admin.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const configuredOrigins = [
    env.clientUrl,
    process.env.ALLOWED_ORIGINS,
    'https://vatiscraftlab.in',
    'https://www.vatiscraftlab.in',
    'https://vatiscrochetcorner.vercel.app',
    'https://vati-scrochetcorner.vercel.app',
    'http://localhost:5173',
  ]
    .filter(Boolean)
    .join(',')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const allowedOrigins = Array.from(new Set(configuredOrigins));
  const vercelPreviewPattern = /^https:\/\/vati-?scrochetcorner(?:-[a-z0-9-]+)?\.vercel\.app$/i;

  const corsOptions = {
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.trim().replace(/\/+$/, '');
      if (
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(normalized) ||
        (process.env.CORS_STRICT !== 'true' && vercelPreviewPattern.test(normalized))
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-session-id'],
    credentials: true,
    optionsSuccessStatus: 204,
  };

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  const apiLimiter = rateLimit({
    windowMs: env.security.rateLimitWindowMs,
    max: env.security.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const authLimiter = rateLimit({
    windowMs: env.security.rateLimitWindowMs,
    max: env.security.authRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many login attempts. Please wait a few minutes.' },
  });

  app.use('/uploads', express.static(path.resolve(UPLOADS_ROOT), { maxAge: '7d' }));

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/admin', apiLimiter, adminRoutes);
  app.use('/api', apiLimiter, publicRoutes);
  app.use('/', publicRoutes); // Serves /sitemap.xml

  app.use((err, _req, res, _next) => {
    if (err?.name === 'MulterError') {
      return res.status(400).json({ message: err.message });
    }
    const status = err.status || 500;
    const message = status >= 500 && env.nodeEnv === 'production'
      ? 'Something went wrong on our end. Please try again.'
      : err.message || 'Internal server error';
    return res.status(status).json({ message });
  });

  return app;
}

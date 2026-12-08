import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || 'dev_secret_change_before_production_use';

if (nodeEnv === 'production' && (!process.env.JWT_SECRET || jwtSecret.length < 32)) {
  throw new Error('SECURITY ERROR: JWT_SECRET must be set to at least 32 characters in production.');
}

export const env = {
  nodeEnv,
  port: Number(process.env.PORT || 5000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  publicApiUrl: process.env.PUBLIC_API_URL || 'http://localhost:5000',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    name: process.env.DB_NAME || 'vatis_crochet_corner',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    allowPublicKeyRetrieval:
      process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== undefined
        ? process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true'
        : ['127.0.0.1', 'localhost'].includes(process.env.DB_HOST || '127.0.0.1'),
  },
  jwt: {
    secret: jwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  security: {
    bcryptSaltRounds: Math.max(10, Number(process.env.BCRYPT_SALT_ROUNDS || 12)),
    rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
    rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 600),
    authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX || 30),
  },
  admin: {
    name: process.env.ADMIN_NAME || 'Vati Saxena',
    email: process.env.ADMIN_EMAIL || 'saxenavati@gmail.com',
    password: process.env.ADMIN_PASSWORD || 'ChangeMe@123!',
  },
  store: {
    whatsappNumber:
      process.env.BUSINESS_WHATSAPP_NUMBER ||
      process.env.STORE_WHATSAPP_NUMBER ||
      '919310917731',
    upiId: process.env.BUSINESS_UPI_ID || '7983312467@ybl',
    upiPayeeName: process.env.BUSINESS_UPI_NAME || "Vati's Crochet Corner",
    defaultDeliveryChargeInr: Number(process.env.DEFAULT_DELIVERY_CHARGE_INR || 60),
    freeDeliveryThresholdInr: Number(process.env.FREE_DELIVERY_THRESHOLD_INR || 799),
    enableOnlinePayment: process.env.ENABLE_ONLINE_PAYMENT !== 'false',
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
  },
  whatsappCloud: {
    token: process.env.WHATSAPP_CLOUD_API_TOKEN || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v21.0',
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || "Vati's Crochet Corner <saxenavati@gmail.com>",
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
};

export const isCloudinaryConfigured = () =>
  Boolean(env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret);

export const isWhatsAppCloudConfigured = () =>
  Boolean(env.whatsappCloud.token && env.whatsappCloud.phoneNumberId);

export const isEmailConfigured = () =>
  Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);

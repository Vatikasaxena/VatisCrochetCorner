import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { fileURLToPath } from 'url';
import { env, isCloudinaryConfigured } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');
export const PRODUCT_UPLOADS_DIR = path.join(UPLOADS_ROOT, 'products');

fs.mkdirSync(PRODUCT_UPLOADS_DIR, { recursive: true });

if (isCloudinaryConfigured()) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
  });
}

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, PRODUCT_UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const base = path
      .basename(file.originalname || 'crochet-item', ext)
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .slice(0, 40);
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    cb(null, `${base || 'crochet'}-${unique}${ext}`);
  },
});

export const uploadProductPhotos = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(new Error('Only JPG, PNG, WebP, and AVIF product photographs are allowed.'));
    }
    return cb(null, true);
  },
});

/**
 * Persists an uploaded file either to Cloudinary (if configured) or local /uploads/products/.
 */
export async function resolveUploadedFile(file) {
  if (isCloudinaryConfigured()) {
    try {
      const result = await cloudinary.uploader.upload(file.path, {
        folder: 'vatis-crochet-corner/products',
        resource_type: 'image',
        transformation: [{ quality: 'auto:good', fetch_format: 'auto' }],
      });
      // Remove local temp file after successful cloud upload
      fs.unlink(file.path, () => {});
      return {
        image_url: result.secure_url,
        public_id: result.public_id,
      };
    } catch (err) {
      console.warn('Cloudinary upload failed, falling back to local file:', err.message);
    }
  }

  return {
    image_url: `/uploads/products/${file.filename}`,
    public_id: `local:${file.filename}`,
  };
}

export async function removeStoredImage(imageRecord) {
  if (!imageRecord) return { deleted: false, reason: 'missing_record' };
  if (imageRecord.public_id && imageRecord.public_id.startsWith('local:')) {
    const filename = imageRecord.public_id.replace('local:', '');
    const fullPath = path.join(PRODUCT_UPLOADS_DIR, path.basename(filename));
    fs.unlink(fullPath, () => {});
    return { deleted: true, provider: 'local' };
  }
  if (imageRecord.public_id && isCloudinaryConfigured()) {
    try {
      const result = await cloudinary.uploader.destroy(imageRecord.public_id, {
        invalidate: true,
        resource_type: 'image',
      });
      return { deleted: result?.result === 'ok', provider: 'cloudinary', result: result?.result };
    } catch (err) {
      console.warn('Cloudinary image delete failed:', imageRecord.public_id, err.message);
      return { deleted: false, provider: 'cloudinary', error: err.message };
    }
  }
  return { deleted: false, reason: 'not_configured_or_no_public_id' };
}

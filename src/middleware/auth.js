import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Admin } from '../models/index.js';

export function signToken(payload) {
  return jwt.sign(payload, env.jwt.secret, { expiresIn: env.jwt.expiresIn });
}

export function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

export async function requireAdmin(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ message: 'Admin authentication required.' });
    }
    const decoded = jwt.verify(token, env.jwt.secret);
    if (decoded.type !== 'admin') {
      return res.status(403).json({ message: 'Admin privileges required.' });
    }
    const admin = await Admin.findByPk(decoded.id, {
      attributes: ['id', 'name', 'email', 'role', 'is_active', 'last_login_at'],
    });
    if (!admin || !admin.is_active) {
      return res.status(401).json({ message: 'Invalid or disabled admin account.' });
    }
    req.admin = admin;
    return next();
  } catch {
    return res.status(401).json({ message: 'Session expired or invalid token.' });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.admin || !allowedRoles.includes(req.admin.role)) {
      return res.status(403).json({ message: 'Insufficient role permissions.' });
    }
    return next();
  };
}

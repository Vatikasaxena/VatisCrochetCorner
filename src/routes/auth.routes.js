import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { body } from 'express-validator';
import { Admin } from '../models/index.js';
import { signToken, requireAdmin } from '../middleware/auth.js';
import { handleValidation } from '../middleware/validate.js';

const router = Router();

// Admin Login (Mandatory; no public admin registration route)
router.post(
  '/admin/login',
  [
    body('email').isEmail().normalizeEmail().withMessage('Valid admin email is required.'),
    body('password').isString().isLength({ min: 6 }).withMessage('Password is required.'),
    handleValidation,
  ],
  async (req, res, next) => {
    try {
      const { email, password } = req.body;
      const admin = await Admin.findOne({ where: { email } });
      if (!admin || !admin.is_active) {
        return res.status(401).json({ message: 'Invalid email or password.' });
      }
      const valid = await bcrypt.compare(password, admin.password_hash);
      if (!valid) {
        return res.status(401).json({ message: 'Invalid email or password.' });
      }
      await admin.update({ last_login_at: new Date() });

      const token = signToken({ id: admin.id, type: 'admin', role: admin.role });
      return res.json({
        token,
        admin: {
          id: admin.id,
          name: admin.name,
          email: admin.email,
          role: admin.role,
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/admin/me', requireAdmin, (req, res) => {
  res.json({ admin: req.admin });
});

export default router;

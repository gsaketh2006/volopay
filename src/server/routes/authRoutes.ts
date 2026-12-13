import { Router } from 'express';
import { loginSchema } from '../../shared/schemas.js';
import {
  authenticateUser,
  clearSessionCookie,
  createSessionToken,
  requireAuth,
  setSessionCookie,
  type AuthenticatedRequest,
} from '../services/authService.js';
import { AppError } from '../errors.js';

export const authRouter = Router();

authRouter.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'Please enter a valid email and password.');
    }

    const user = await authenticateUser(parsed.data.email, parsed.data.password);
    if (!user) {
      throw new AppError(401, 'Invalid email or password.');
    }

    const token = createSessionToken(user.id);
    setSessionCookie(res, token);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import type { DatabaseClient } from '../db/client.js';

export interface AuthUser {
  id: string;
  email: string;
  role: 'member' | 'moderator' | 'admin';
  isDemo?: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function signAccessToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    config.jwtAccessSecret,
    { expiresIn: config.jwtAccessExpiresIn as jwt.SignOptions['expiresIn'] },
  );
}

export function hashOpaqueToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function verifyAccessToken(token: string): AuthUser {
  const payload = jwt.verify(token, config.jwtAccessSecret) as {
    sub: string;
    email: string;
    role: 'member' | 'moderator' | 'admin';
  };
  return {
    id: payload.sub,
    email: payload.email,
    role: payload.role,
  };
}

export function createAuthMiddleware(db: DatabaseClient) {
  const requireAuth = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      const cookieToken =
        typeof req.cookies?.sh_access === 'string' ? req.cookies.sh_access : null;

      const token = bearerToken || cookieToken;
      if (!token) {
        return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } });
      }

      const decoded = verifyAccessToken(token);
      const userRes = await db.query<{
        id: string;
        email: string;
        role: 'member' | 'moderator' | 'admin';
        is_suspended: boolean;
        is_demo: boolean;
      }>('SELECT id, email, role, is_suspended, is_demo FROM users WHERE id = $1', [decoded.id]);

      const userRow = userRes.rows[0];
      if (!userRow) {
        return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Account not found.' } });
      }
      if (userRow.is_suspended) {
        return res.status(403).json({
          error: { code: 'ACCOUNT_SUSPENDED', message: 'This account has been suspended by moderation.' },
        });
      }

      req.user = {
        id: userRow.id,
        email: userRow.email,
        role: userRow.role,
        isDemo: Boolean(userRow.is_demo),
      };
      next();
    } catch {
      return res.status(401).json({
        error: { code: 'INVALID_TOKEN', message: 'Session expired or invalid token.' },
      });
    }
  };

  const optionalAuth = async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      const cookieToken =
        typeof req.cookies?.sh_access === 'string' ? req.cookies.sh_access : null;
      const token = bearerToken || cookieToken;
      if (token) {
        const decoded = verifyAccessToken(token);
        req.user = decoded;
      }
    } catch {
      // Ignore invalid token for optional auth routes
    }
    next();
  };

  const requireAdminOrMod = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } });
    }
    if (req.user.isDemo || (req.user.role !== 'admin' && req.user.role !== 'moderator')) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Moderator or admin role required. Public demo accounts cannot access moderation tools.',
        },
      });
    }
    next();
  };

  return { requireAuth, optionalAuth, requireAdminOrMod };
}

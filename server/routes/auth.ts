import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import type { DatabaseClient } from '../db/client.js';
import {
  type AuthenticatedRequest,
  createAuthMiddleware,
  hashOpaqueToken,
  signAccessToken,
} from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { sendPasswordResetEmailPlaceholder } from '../services/notifications.js';
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
} from '../../shared/validation.js';

export async function fetchUserWithSkills(db: DatabaseClient, userId: string) {
  const userRes = await db.query<{
    id: string;
    email: string;
    display_name: string;
    headline: string;
    bio: string;
    avatar_tone: string;
    primary_field_id: string | null;
    primary_field_name: string | null;
    timezone: string;
    availability_hours_per_week: number;
    looking_for_cofounder: boolean;
    role: 'member' | 'moderator' | 'admin';
    trust_score: number;
    is_demo: boolean;
    created_at: string;
  }>(
    `SELECT u.id, u.email, u.display_name, u.headline, u.bio, u.avatar_tone,
            u.primary_field_id, sf.name AS primary_field_name, u.timezone,
            u.availability_hours_per_week, u.looking_for_cofounder,
            u.role, u.trust_score, u.is_demo, u.created_at::text
     FROM users u
     LEFT JOIN skill_fields sf ON sf.id = u.primary_field_id
     WHERE u.id = $1`,
    [userId],
  );

  const user = userRes.rows[0];
  if (!user) return null;

  const skillsRes = await db.query<{
    sub_skill_id: string;
    sub_skill_name: string;
    field_id: string;
    field_name: string;
    proficiency: number;
    is_learning_goal: boolean;
    target_proficiency: number;
    years_experience: number;
  }>(
    `SELECT us.sub_skill_id, ss.name AS sub_skill_name, ss.field_id,
            sf.name AS field_name, us.proficiency, us.is_learning_goal,
            us.target_proficiency, us.years_experience
     FROM user_skills us
     JOIN sub_skills ss ON ss.id = us.sub_skill_id
     JOIN skill_fields sf ON sf.id = ss.field_id
     WHERE us.user_id = $1
     ORDER BY sf.sort_order ASC, ss.sort_order ASC`,
    [userId],
  );

  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    headline: user.headline,
    bio: user.bio,
    avatarTone: user.avatar_tone,
    primaryFieldId: user.primary_field_id,
    primaryFieldName: user.primary_field_name,
    timezone: user.timezone,
    availabilityHoursPerWeek: Number(user.availability_hours_per_week),
    lookingForCofounder: Boolean(user.looking_for_cofounder),
    role: user.role,
    trustScore: Number(user.trust_score),
    isDemo: Boolean(user.is_demo),
    createdAt: user.created_at,
    skills: skillsRes.rows.map((s) => ({
      subSkillId: s.sub_skill_id,
      subSkillName: s.sub_skill_name,
      fieldId: s.field_id,
      fieldName: s.field_name,
      proficiency: Number(s.proficiency),
      isLearningGoal: Boolean(s.is_learning_goal),
      targetProficiency: Number(s.target_proficiency),
      yearsExperience: Number(s.years_experience),
    })),
  };
}

async function issueSessionTokens(
  db: DatabaseClient,
  res: express.Response,
  user: { id: string; email: string; role: 'member' | 'moderator' | 'admin' },
) {
  const accessToken = signAccessToken(user);
  const rawRefreshToken = crypto.randomBytes(40).toString('hex');
  const tokenHash = hashOpaqueToken(rawRefreshToken);
  const expiresAt = new Date(Date.now() + config.jwtRefreshExpiresDays * 86_400_000).toISOString();

  await db.query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, $4::timestamptz)`,
    [crypto.randomUUID(), user.id, tokenHash, expiresAt],
  );

  res.cookie('sh_refresh', rawRefreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: config.jwtRefreshExpiresDays * 86_400_000,
    path: '/api/auth',
  });

  return { accessToken, refreshToken: rawRefreshToken };
}

export function createAuthRouter(db: DatabaseClient) {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware(db);

  const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.isTest ? 500 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please wait a few minutes and try again.',
      },
    },
  });

  router.post('/signup', authRateLimiter, async (req, res, next) => {
    try {
      const input = signupSchema.parse(req.body);
      const email = input.email.toLowerCase();

      const existing = await db.query('SELECT id FROM users WHERE lower(email) = $1', [email]);
      if (existing.rows.length > 0) {
        throw new HttpError(409, 'EMAIL_EXISTS', 'An account with that email already exists.');
      }

      if (input.primaryFieldId) {
        const fieldCheck = await db.query('SELECT id FROM skill_fields WHERE id = $1', [
          input.primaryFieldId,
        ]);
        if (fieldCheck.rows.length === 0) {
          throw new HttpError(400, 'INVALID_FIELD', 'Selected primary field does not exist.');
        }
      }

      const passwordHash = await bcrypt.hash(input.password, 12);
      const userId = `user-${crypto.randomUUID()}`;

      await db.query(
        `INSERT INTO users (
          id, email, password_hash, display_name, headline, bio, avatar_tone,
          primary_field_id, timezone, availability_hours_per_week, looking_for_cofounder,
          role, trust_score, is_demo
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'member',10,FALSE)`,
        [
          userId,
          email,
          passwordHash,
          input.displayName,
          input.headline,
          input.bio,
          input.avatarTone,
          input.primaryFieldId ?? null,
          input.timezone,
          input.availabilityHoursPerWeek,
          input.lookingForCofounder,
        ],
      );

      await db.query(
        `INSERT INTO notifications (id, user_id, type, title, body, link_tab, is_read)
         VALUES ($1, $2, 'welcome', 'Welcome to SkillHive!', 'Add your strengths and what you want to learn next to unlock complementary matches.', 'profile', FALSE)`,
        [crypto.randomUUID(), userId],
      );

      const tokens = await issueSessionTokens(db, res, { id: userId, email, role: 'member' });
      const profile = await fetchUserWithSkills(db, userId);

      return res.status(201).json({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        user: profile,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', authRateLimiter, async (req, res, next) => {
    try {
      const input = loginSchema.parse(req.body);
      const email = input.email.toLowerCase();

      const userRes = await db.query<{
        id: string;
        email: string;
        password_hash: string;
        role: 'member' | 'moderator' | 'admin';
        is_suspended: boolean;
      }>('SELECT id, email, password_hash, role, is_suspended FROM users WHERE lower(email) = $1', [
        email,
      ]);

      const userRow = userRes.rows[0];
      if (!userRow) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      const validPassword = await bcrypt.compare(input.password, userRow.password_hash);
      if (!validPassword) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      if (userRow.is_suspended) {
        throw new HttpError(403, 'ACCOUNT_SUSPENDED', 'Your account is currently suspended.');
      }

      const tokens = await issueSessionTokens(db, res, {
        id: userRow.id,
        email: userRow.email,
        role: userRow.role,
      });
      const profile = await fetchUserWithSkills(db, userRow.id);

      return res.json({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        user: profile,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', async (req, res, next) => {
    try {
      const rawToken =
        (typeof req.body?.refreshToken === 'string' && req.body.refreshToken.trim()) ||
        (typeof req.cookies?.sh_refresh === 'string' && req.cookies.sh_refresh.trim()) ||
        null;

      if (!rawToken) {
        throw new HttpError(401, 'MISSING_REFRESH_TOKEN', 'Refresh token is required.');
      }

      const tokenHash = hashOpaqueToken(rawToken);
      const tokenRes = await db.query<{
        id: string;
        user_id: string;
        expires_at: string;
        revoked_at: string | null;
      }>(
        `SELECT id, user_id, expires_at::text, revoked_at::text
         FROM refresh_tokens
         WHERE token_hash = $1`,
        [tokenHash],
      );

      const record = tokenRes.rows[0];
      if (!record || record.revoked_at || new Date(record.expires_at).getTime() <= Date.now()) {
        throw new HttpError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is expired or revoked.');
      }

      const userRes = await db.query<{
        id: string;
        email: string;
        role: 'member' | 'moderator' | 'admin';
        is_suspended: boolean;
      }>('SELECT id, email, role, is_suspended FROM users WHERE id = $1', [record.user_id]);

      const userRow = userRes.rows[0];
      if (!userRow || userRow.is_suspended) {
        throw new HttpError(401, 'UNAUTHORIZED', 'Account unavailable.');
      }

      // Rotate refresh token
      await db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1', [record.id]);
      const tokens = await issueSessionTokens(db, res, {
        id: userRow.id,
        email: userRow.email,
        role: userRow.role,
      });

      return res.json({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const rawToken =
        (typeof req.body?.refreshToken === 'string' && req.body.refreshToken.trim()) ||
        (typeof req.cookies?.sh_refresh === 'string' && req.cookies.sh_refresh.trim()) ||
        null;

      if (rawToken) {
        await db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1', [
          hashOpaqueToken(rawToken),
        ]);
      }

      res.clearCookie('sh_refresh', { path: '/api/auth' });
      return res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/forgot-password', authRateLimiter, async (req, res, next) => {
    try {
      const input = forgotPasswordSchema.parse(req.body);
      const email = input.email.toLowerCase();

      const userRes = await db.query<{ id: string; email: string }>(
        'SELECT id, email FROM users WHERE lower(email) = $1',
        [email],
      );
      const userRow = userRes.rows[0];

      let devResetToken: string | undefined;

      if (userRow) {
        const rawResetToken = crypto.randomBytes(24).toString('hex');
        const tokenHash = hashOpaqueToken(rawResetToken);
        const expiresAt = new Date(Date.now() + 60 * 60_000).toISOString();

        await db.query(
          `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
           VALUES ($1, $2, $3, $4::timestamptz)`,
          [crypto.randomUUID(), userRow.id, tokenHash, expiresAt],
        );

        const resetUrl = `${config.appUrl}/?resetToken=${rawResetToken}`;
        await sendPasswordResetEmailPlaceholder({
          toEmail: userRow.email,
          resetUrl,
          resetToken: rawResetToken,
        });

        // PLACEHOLDER: Return devResetToken only when not running with SMTP in production
        if (!config.isProduction) {
          devResetToken = rawResetToken;
        }
      }

      return res.json({
        message: 'If that email exists in SkillHive, password reset instructions have been issued.',
        ...(devResetToken ? { devResetToken } : {}),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reset-password', authRateLimiter, async (req, res, next) => {
    try {
      const input = resetPasswordSchema.parse(req.body);
      const tokenHash = hashOpaqueToken(input.token);

      const tokenRes = await db.query<{
        id: string;
        user_id: string;
        expires_at: string;
        used_at: string | null;
      }>(
        `SELECT id, user_id, expires_at::text, used_at::text
         FROM password_reset_tokens
         WHERE token_hash = $1`,
        [tokenHash],
      );

      const record = tokenRes.rows[0];
      if (!record || record.used_at || new Date(record.expires_at).getTime() <= Date.now()) {
        throw new HttpError(400, 'INVALID_RESET_TOKEN', 'Password reset token is invalid or expired.');
      }

      const newHash = await bcrypt.hash(input.newPassword, 12);
      await db.transaction(async (tx) => {
        await tx.query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [
          newHash,
          record.user_id,
        ]);
        await tx.query('UPDATE password_reset_tokens SET used_at = now() WHERE id = $1', [record.id]);
        await tx.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1', [
          record.user_id,
        ]);
      });

      return res.json({ ok: true, message: 'Password updated. You can now sign in.' });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const profile = await fetchUserWithSkills(db, req.user!.id);
      if (!profile) {
        throw new HttpError(404, 'NOT_FOUND', 'User profile not found.');
      }
      return res.json({ user: profile });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

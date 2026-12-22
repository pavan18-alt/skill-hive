import crypto from 'node:crypto';
import express from 'express';
import type { DatabaseClient } from '../db/client.js';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { getMatchesForUser, invalidateMatchCacheForUser } from '../services/matching.js';
import { updateProfileSchema, updateSkillsSchema } from '../../shared/validation.js';
import { fetchUserWithSkills } from './auth.js';

export function createProfileRouter(db: DatabaseClient) {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware(db);

  // Public structured taxonomy (Fields -> Sub-skills)
  router.get('/taxonomy', async (_req, res, next) => {
    try {
      const fieldsRes = await db.query<{
        id: string;
        slug: string;
        name: string;
        description: string;
        accent_tone: string;
        sort_order: number;
      }>('SELECT id, slug, name, description, accent_tone, sort_order FROM skill_fields ORDER BY sort_order ASC');

      const subSkillsRes = await db.query<{
        id: string;
        field_id: string;
        slug: string;
        name: string;
        description: string;
        sort_order: number;
      }>('SELECT id, field_id, slug, name, description, sort_order FROM sub_skills ORDER BY sort_order ASC');

      const byField = new Map<string, typeof subSkillsRes.rows>();
      for (const ss of subSkillsRes.rows) {
        const list = byField.get(ss.field_id) || [];
        list.push(ss);
        byField.set(ss.field_id, list);
      }

      const fields = fieldsRes.rows.map((f) => ({
        id: f.id,
        slug: f.slug,
        name: f.name,
        description: f.description,
        accentTone: f.accent_tone,
        subSkills: (byField.get(f.id) || []).map((s) => ({
          id: s.id,
          fieldId: s.field_id,
          slug: s.slug,
          name: s.name,
          description: s.description,
        })),
      }));

      return res.json({ fields });
    } catch (err) {
      next(err);
    }
  });

  router.get('/profile', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const profile = await fetchUserWithSkills(db, req.user!.id);
      if (!profile) throw new HttpError(404, 'NOT_FOUND', 'Profile not found.');
      return res.json({ user: profile });
    } catch (err) {
      next(err);
    }
  });

  router.put('/profile', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = updateProfileSchema.parse(req.body);
      if (input.primaryFieldId) {
        const fieldRes = await db.query('SELECT id FROM skill_fields WHERE id = $1', [
          input.primaryFieldId,
        ]);
        if (fieldRes.rows.length === 0) {
          throw new HttpError(400, 'INVALID_FIELD', 'Selected field does not exist.');
        }
      }

      await db.query(
        `UPDATE users
         SET display_name = $1,
             headline = $2,
             bio = $3,
             primary_field_id = $4,
             avatar_tone = $5,
             timezone = $6,
             availability_hours_per_week = $7,
             looking_for_cofounder = $8,
             updated_at = now()
         WHERE id = $9`,
        [
          input.displayName,
          input.headline,
          input.bio,
          input.primaryFieldId ?? null,
          input.avatarTone,
          input.timezone,
          input.availabilityHoursPerWeek,
          input.lookingForCofounder,
          req.user!.id,
        ],
      );

      await invalidateMatchCacheForUser(db, req.user!.id);
      const updated = await fetchUserWithSkills(db, req.user!.id);
      return res.json({ user: updated });
    } catch (err) {
      next(err);
    }
  });

  router.put('/profile/skills', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = updateSkillsSchema.parse(req.body);

      // Deduplicate by subSkillId keeping last entry
      const deduped = new Map<string, (typeof input.skills)[number]>();
      for (const s of input.skills) {
        deduped.set(s.subSkillId, s);
      }

      const validIdsRes = await db.query<{ id: string }>('SELECT id FROM sub_skills');
      const validSet = new Set(validIdsRes.rows.map((r) => r.id));

      for (const subSkillId of deduped.keys()) {
        if (!validSet.has(subSkillId)) {
          throw new HttpError(400, 'INVALID_SUB_SKILL', `Unknown sub-skill: ${subSkillId}`);
        }
      }

      await db.transaction(async (tx) => {
        await tx.query('DELETE FROM user_skills WHERE user_id = $1', [req.user!.id]);
        for (const s of deduped.values()) {
          await tx.query(
            `INSERT INTO user_skills (
              id, user_id, sub_skill_id, proficiency, is_learning_goal, target_proficiency, years_experience
            ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [
              crypto.randomUUID(),
              req.user!.id,
              s.subSkillId,
              s.proficiency,
              s.isLearningGoal,
              s.targetProficiency,
              s.yearsExperience,
            ],
          );
        }
      });

      await invalidateMatchCacheForUser(db, req.user!.id);
      const updated = await fetchUserWithSkills(db, req.user!.id);
      return res.json({ user: updated });
    } catch (err) {
      next(err);
    }
  });

  router.get('/users/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const profile = await fetchUserWithSkills(db, String(req.params.id));
      if (!profile) {
        throw new HttpError(404, 'NOT_FOUND', 'Member not found.');
      }
      // Never expose private email of another user
      const publicProfile = {
        id: profile.id,
        displayName: profile.displayName,
        headline: profile.headline,
        bio: profile.bio,
        avatarTone: profile.avatarTone,
        primaryFieldId: profile.primaryFieldId,
        primaryFieldName: profile.primaryFieldName,
        timezone: profile.timezone,
        availabilityHoursPerWeek: profile.availabilityHoursPerWeek,
        lookingForCofounder: profile.lookingForCofounder,
        role: profile.role,
        trustScore: profile.trustScore,
        isDemo: profile.isDemo,
        createdAt: profile.createdAt,
        skills: profile.skills,
      };

      const endorsementsRes = await db.query<{
        id: string;
        from_user_id: string;
        from_name: string;
        sub_skill_id: string;
        sub_skill_name: string;
        interaction_type: string;
        note: string;
        created_at: string;
      }>(
        `SELECT e.id, e.from_user_id, u.display_name AS from_name,
                e.sub_skill_id, ss.name AS sub_skill_name,
                e.interaction_type, e.note, e.created_at::text
         FROM upskill_endorsements e
         JOIN users u ON u.id = e.from_user_id
         JOIN sub_skills ss ON ss.id = e.sub_skill_id
         WHERE e.to_user_id = $1
         ORDER BY e.created_at DESC
         LIMIT 20`,
        [profile.id],
      );

      return res.json({
        user: publicProfile,
        endorsements: endorsementsRes.rows.map((e) => ({
          id: e.id,
          fromUserId: e.from_user_id,
          fromUserName: e.from_name,
          subSkillId: e.sub_skill_id,
          subSkillName: e.sub_skill_name,
          interactionType: e.interaction_type,
          note: e.note,
          createdAt: e.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/matches', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const fieldId = typeof req.query.fieldId === 'string' && req.query.fieldId ? req.query.fieldId : undefined;
      const refresh = req.query.refresh === 'true';
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || '20')));
      const offset = Math.max(0, Number(req.query.offset || '0'));

      const result = await getMatchesForUser(db, req.user!.id, {
        fieldId,
        refresh,
        limit,
        offset,
      });

      return res.json({
        matches: result.matches,
        pagination: {
          total: result.total,
          limit,
          offset,
        },
        cached: result.cached,
        aiProvider: result.aiProvider,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

import crypto from 'node:crypto';
import express from 'express';
import type { DatabaseClient } from '../db/client.js';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { invalidateMatchCacheForUser } from '../services/matching.js';
import { createNotification } from '../services/notifications.js';
import { createEndorsementSchema } from '../../shared/validation.js';

const TRUST_POINTS_BY_INTERACTION: Record<string, number> = {
  taught_me: 6,
  pair_session: 5,
  code_review: 4,
  resource_help: 3,
};

export function createEndorsementsRouter(db: DatabaseClient) {
  const router = express.Router();
  const { requireAuth } = createAuthMiddleware(db);

  router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const targetUserId =
        typeof req.query.userId === 'string' && req.query.userId ? req.query.userId : req.user!.id;

      const receivedRes = await db.query<{
        id: string;
        from_user_id: string;
        from_name: string;
        from_tone: string;
        sub_skill_id: string;
        sub_skill_name: string;
        community_id: string | null;
        community_name: string | null;
        interaction_type: string;
        note: string;
        created_at: string;
      }>(
        `SELECT e.id, e.from_user_id, u.display_name AS from_name, u.avatar_tone AS from_tone,
                e.sub_skill_id, ss.name AS sub_skill_name,
                e.community_id, c.name AS community_name,
                e.interaction_type, e.note, e.created_at::text
         FROM upskill_endorsements e
         JOIN users u ON u.id = e.from_user_id
         JOIN sub_skills ss ON ss.id = e.sub_skill_id
         LEFT JOIN communities c ON c.id = e.community_id
         WHERE e.to_user_id = $1
         ORDER BY e.created_at DESC
         LIMIT 50`,
        [targetUserId],
      );

      const givenRes = await db.query<{
        id: string;
        to_user_id: string;
        to_name: string;
        sub_skill_id: string;
        sub_skill_name: string;
        interaction_type: string;
        note: string;
        created_at: string;
      }>(
        `SELECT e.id, e.to_user_id, u.display_name AS to_name,
                e.sub_skill_id, ss.name AS sub_skill_name,
                e.interaction_type, e.note, e.created_at::text
         FROM upskill_endorsements e
         JOIN users u ON u.id = e.to_user_id
         JOIN sub_skills ss ON ss.id = e.sub_skill_id
         WHERE e.from_user_id = $1
         ORDER BY e.created_at DESC
         LIMIT 50`,
        [targetUserId],
      );

      return res.json({
        received: receivedRes.rows.map((r) => ({
          id: r.id,
          fromUserId: r.from_user_id,
          fromUserName: r.from_name,
          fromUserTone: r.from_tone,
          subSkillId: r.sub_skill_id,
          subSkillName: r.sub_skill_name,
          communityId: r.community_id,
          communityName: r.community_name,
          interactionType: r.interaction_type,
          note: r.note,
          createdAt: r.created_at,
        })),
        given: givenRes.rows.map((g) => ({
          id: g.id,
          toUserId: g.to_user_id,
          toUserName: g.to_name,
          subSkillId: g.sub_skill_id,
          subSkillName: g.sub_skill_name,
          interactionType: g.interaction_type,
          note: g.note,
          createdAt: g.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = createEndorsementSchema.parse(req.body);
      if (input.toUserId === req.user!.id) {
        throw new HttpError(400, 'SELF_ENDORSEMENT_NOT_ALLOWED', 'You cannot endorse yourself.');
      }

      const recipientRes = await db.query<{ id: string; display_name: string; trust_score: number }>(
        'SELECT id, display_name, trust_score FROM users WHERE id = $1 AND is_suspended = FALSE',
        [input.toUserId],
      );
      const recipient = recipientRes.rows[0];
      if (!recipient) {
        throw new HttpError(404, 'USER_NOT_FOUND', 'Recipient user not found.');
      }

      const skillRes = await db.query<{ id: string; name: string }>(
        'SELECT id, name FROM sub_skills WHERE id = $1',
        [input.subSkillId],
      );
      const skill = skillRes.rows[0];
      if (!skill) {
        throw new HttpError(400, 'INVALID_SUB_SKILL', 'Sub-skill not found.');
      }

      const senderRes = await db.query<{ display_name: string }>(
        'SELECT display_name FROM users WHERE id = $1',
        [req.user!.id],
      );
      const senderName = senderRes.rows[0]?.display_name || 'A peer';

      const trustDelta = TRUST_POINTS_BY_INTERACTION[input.interactionType] ?? 4;
      const endorsementId = `end-${crypto.randomUUID()}`;

      const updatedTrustScore = await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO upskill_endorsements (
            id, from_user_id, to_user_id, sub_skill_id, community_id, interaction_type, note
          ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            endorsementId,
            req.user!.id,
            input.toUserId,
            input.subSkillId,
            input.communityId ?? null,
            input.interactionType,
            input.note,
          ],
        );

        const nextTrust = Math.min(100, Number(recipient.trust_score) + trustDelta);
        await tx.query('UPDATE users SET trust_score = $1, updated_at = now() WHERE id = $2', [
          nextTrust,
          input.toUserId,
        ]);
        return nextTrust;
      });

      await createNotification(db, {
        userId: input.toUserId,
        type: 'endorsement',
        title: `${senderName} marked "${input.interactionType.replace('_', ' ')}" for ${skill.name}`,
        body: `Your trust score increased to ${updatedTrustScore}.`,
        linkTab: 'profile',
      });

      await invalidateMatchCacheForUser(db, input.toUserId);

      return res.status(201).json({
        endorsement: {
          id: endorsementId,
          fromUserId: req.user!.id,
          toUserId: input.toUserId,
          subSkillId: input.subSkillId,
          subSkillName: skill.name,
          interactionType: input.interactionType,
          note: input.note,
        },
        trustScore: updatedTrustScore,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

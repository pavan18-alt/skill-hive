import crypto from 'node:crypto';
import express from 'express';
import type { DatabaseClient } from '../db/client.js';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import {
  getSuggestedTeammatesForProject,
  loadMatchUserProfiles,
} from '../services/matching.js';
import { createNotification } from '../services/notifications.js';
import {
  createCollaborationRequestSchema,
  createProjectSchema,
  respondCollaborationRequestSchema,
} from '../../shared/validation.js';

export function createProjectsRouter(db: DatabaseClient) {
  const router = express.Router();
  const { requireAuth, optionalAuth } = createAuthMiddleware(db);

  // List projects
  router.get('/projects', optionalAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const fieldId = typeof req.query.fieldId === 'string' && req.query.fieldId ? req.query.fieldId : null;
      const stage = typeof req.query.stage === 'string' && req.query.stage ? req.query.stage : null;
      const search = typeof req.query.q === 'string' && req.query.q.trim() ? `%${req.query.q.trim()}%` : null;
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || '20')));
      const offset = Math.max(0, Number(req.query.offset || '0'));

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (fieldId) {
        params.push(fieldId);
        conditions.push(`p.field_id = $${params.length}`);
      }
      if (stage) {
        params.push(stage);
        conditions.push(`p.stage = $${params.length}`);
      }
      if (search) {
        params.push(search);
        conditions.push(
          `(p.title ILIKE $${params.length} OR p.tagline ILIKE $${params.length} OR p.looking_for_role ILIKE $${params.length})`,
        );
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const rowsRes = await db.query<{
        id: string;
        creator_id: string;
        creator_name: string;
        creator_tone: string;
        creator_trust: number;
        title: string;
        tagline: string;
        description: string;
        field_id: string;
        field_name: string;
        stage: string;
        looking_for_role: string;
        required_sub_skills: string[] | string;
        commitment_hours: number;
        status: string;
        is_demo: boolean;
        created_at: string;
      }>(
        `SELECT p.id, p.creator_id, u.display_name AS creator_name,
                u.avatar_tone AS creator_tone, u.trust_score AS creator_trust,
                p.title, p.tagline, p.description, p.field_id, sf.name AS field_name,
                p.stage, p.looking_for_role, p.required_sub_skills,
                p.commitment_hours, p.status, p.is_demo, p.created_at::text
         FROM projects p
         JOIN users u ON u.id = p.creator_id
         JOIN skill_fields sf ON sf.id = p.field_id
         ${whereClause}
         ORDER BY p.created_at DESC`,
        params,
      );

      const subSkillsRes = await db.query<{ id: string; name: string }>('SELECT id, name FROM sub_skills');
      const skillNameMap = new Map(subSkillsRes.rows.map((s) => [s.id, s.name]));

      const total = rowsRes.rows.length;
      const paged = rowsRes.rows.slice(offset, offset + limit).map((p) => {
        const reqIds = Array.isArray(p.required_sub_skills)
          ? p.required_sub_skills
          : (JSON.parse(p.required_sub_skills || '[]') as string[]);

        return {
          id: p.id,
          creatorId: p.creator_id,
          creatorName: p.creator_name,
          creatorTone: p.creator_tone,
          creatorTrustScore: Number(p.creator_trust),
          title: p.title,
          tagline: p.tagline,
          description: p.description,
          fieldId: p.field_id,
          fieldName: p.field_name,
          stage: p.stage,
          lookingForRole: p.looking_for_role,
          requiredSubSkills: reqIds.map((id) => ({
            id,
            name: skillNameMap.get(id) || id,
          })),
          commitmentHours: Number(p.commitment_hours),
          status: p.status,
          isDemo: Boolean(p.is_demo),
          createdAt: p.created_at,
        };
      });

      return res.json({ projects: paged, pagination: { total, limit, offset } });
    } catch (err) {
      next(err);
    }
  });

  // Create project / startup idea
  router.post('/projects', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = createProjectSchema.parse(req.body);
      const fieldRes = await db.query('SELECT id, name FROM skill_fields WHERE id = $1', [input.fieldId]);
      if (!fieldRes.rows[0]) {
        throw new HttpError(400, 'INVALID_FIELD', 'Skill field does not exist.');
      }

      const validSkillsRes = await db.query<{ id: string; name: string }>('SELECT id, name FROM sub_skills');
      const validMap = new Map(validSkillsRes.rows.map((s) => [s.id, s.name]));
      for (const sid of input.requiredSubSkills) {
        if (!validMap.has(sid)) {
          throw new HttpError(400, 'INVALID_SUB_SKILL', `Unknown required sub-skill: ${sid}`);
        }
      }

      const id = `proj-${crypto.randomUUID()}`;
      await db.query(
        `INSERT INTO projects (
          id, creator_id, title, tagline, description, field_id, stage,
          looking_for_role, required_sub_skills, commitment_hours, status, is_demo
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,'open',FALSE)`,
        [
          id,
          req.user!.id,
          input.title,
          input.tagline,
          input.description,
          input.fieldId,
          input.stage,
          input.lookingForRole,
          JSON.stringify(input.requiredSubSkills),
          input.commitmentHours,
        ],
      );

      const userRes = await db.query<{ display_name: string; avatar_tone: string; trust_score: number }>(
        'SELECT display_name, avatar_tone, trust_score FROM users WHERE id = $1',
        [req.user!.id],
      );
      const u = userRes.rows[0];

      return res.status(201).json({
        project: {
          id,
          creatorId: req.user!.id,
          creatorName: u?.display_name || 'Creator',
          creatorTone: u?.avatar_tone || 'peach',
          creatorTrustScore: Number(u?.trust_score ?? 10),
          title: input.title,
          tagline: input.tagline,
          description: input.description,
          fieldId: input.fieldId,
          fieldName: (fieldRes.rows[0] as { name: string }).name,
          stage: input.stage,
          lookingForRole: input.lookingForRole,
          requiredSubSkills: input.requiredSubSkills.map((sid) => ({
            id: sid,
            name: validMap.get(sid) || sid,
          })),
          commitmentHours: input.commitmentHours,
          status: 'open',
          isDemo: false,
          createdAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Suggest complementary teammates / co-founders for a project
  router.get('/projects/:id/suggested-teammates', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const projectRes = await db.query<{
        id: string;
        creator_id: string;
        field_id: string;
        required_sub_skills: string[] | string;
        commitment_hours: number;
      }>(
        'SELECT id, creator_id, field_id, required_sub_skills, commitment_hours FROM projects WHERE id = $1',
        [String(req.params.id)],
      );

      const project = projectRes.rows[0];
      if (!project) {
        throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }

      const requiredSubSkills = Array.isArray(project.required_sub_skills)
        ? project.required_sub_skills
        : (JSON.parse(project.required_sub_skills || '[]') as string[]);

      const candidates = await loadMatchUserProfiles(db, true);
      const suggestions = getSuggestedTeammatesForProject(
        {
          id: project.id,
          creatorId: project.creator_id,
          fieldId: project.field_id,
          requiredSubSkills,
          commitmentHours: Number(project.commitment_hours),
        },
        candidates,
      ).slice(0, 10);

      return res.json({ suggestions });
    } catch (err) {
      next(err);
    }
  });

  // Send a collaboration request (either applying to join or owner inviting a candidate)
  router.post('/projects/:id/requests', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const projectId = String(req.params.id);
      const input = createCollaborationRequestSchema.parse(req.body);

      const projectRes = await db.query<{ id: string; creator_id: string; title: string }>(
        'SELECT id, creator_id, title FROM projects WHERE id = $1',
        [projectId],
      );
      const project = projectRes.rows[0];
      if (!project) {
        throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }

      let recipientId: string;
      let direction: 'applicant_to_owner' | 'owner_to_candidate';

      if (project.creator_id === req.user!.id) {
        if (!input.recipientId) {
          throw new HttpError(400, 'RECIPIENT_REQUIRED', 'Specify which teammate you want to invite.');
        }
        if (input.recipientId === req.user!.id) {
          throw new HttpError(400, 'INVALID_RECIPIENT', 'You cannot invite yourself.');
        }
        recipientId = input.recipientId;
        direction = 'owner_to_candidate';
      } else {
        recipientId = project.creator_id;
        direction = 'applicant_to_owner';
      }

      const existing = await db.query<{ id: string }>(
        `SELECT id FROM collaboration_requests
         WHERE project_id = $1 AND sender_id = $2 AND recipient_id = $3 AND status = 'pending'`,
        [projectId, req.user!.id, recipientId],
      );
      if (existing.rows.length > 0) {
        throw new HttpError(409, 'REQUEST_EXISTS', 'A pending collaboration request already exists.');
      }

      const id = `creq-${crypto.randomUUID()}`;
      await db.query(
        `INSERT INTO collaboration_requests (
          id, project_id, sender_id, recipient_id, direction, pitch_message, status
        ) VALUES ($1,$2,$3,$4,$5,$6,'pending')`,
        [id, projectId, req.user!.id, recipientId, direction, input.pitchMessage],
      );

      const senderRes = await db.query<{ display_name: string }>(
        'SELECT display_name FROM users WHERE id = $1',
        [req.user!.id],
      );
      const senderName = senderRes.rows[0]?.display_name || 'A peer';

      await createNotification(db, {
        userId: recipientId,
        type: 'collaboration_request',
        title:
          direction === 'owner_to_candidate'
            ? `${senderName} invited you to co-found ${project.title}`
            : `New collaborator request for ${project.title}`,
        body: input.pitchMessage.slice(0, 140),
        linkTab: 'projects',
      });

      return res.status(201).json({
        request: {
          id,
          projectId,
          senderId: req.user!.id,
          recipientId,
          direction,
          pitchMessage: input.pitchMessage,
          status: 'pending',
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // List incoming and outgoing collaboration requests for current user
  router.get('/collaboration-requests', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const rowsRes = await db.query<{
        id: string;
        project_id: string;
        project_title: string;
        sender_id: string;
        sender_name: string;
        sender_tone: string;
        sender_trust: number;
        recipient_id: string;
        recipient_name: string;
        direction: string;
        pitch_message: string;
        status: string;
        created_at: string;
      }>(
        `SELECT cr.id, cr.project_id, p.title AS project_title,
                cr.sender_id, us.display_name AS sender_name, us.avatar_tone AS sender_tone, us.trust_score AS sender_trust,
                cr.recipient_id, ur.display_name AS recipient_name,
                cr.direction, cr.pitch_message, cr.status, cr.created_at::text
         FROM collaboration_requests cr
         JOIN projects p ON p.id = cr.project_id
         JOIN users us ON us.id = cr.sender_id
         JOIN users ur ON ur.id = cr.recipient_id
         WHERE cr.sender_id = $1 OR cr.recipient_id = $1
         ORDER BY cr.created_at DESC`,
        [req.user!.id],
      );

      const mapped = rowsRes.rows.map((r) => ({
        id: r.id,
        projectId: r.project_id,
        projectTitle: r.project_title,
        senderId: r.sender_id,
        senderName: r.sender_name,
        senderTone: r.sender_tone,
        senderTrustScore: Number(r.sender_trust),
        recipientId: r.recipient_id,
        recipientName: r.recipient_name,
        direction: r.direction,
        pitchMessage: r.pitch_message,
        status: r.status,
        createdAt: r.created_at,
      }));

      return res.json({
        incoming: mapped.filter((m) => m.recipientId === req.user!.id),
        outgoing: mapped.filter((m) => m.senderId === req.user!.id),
      });
    } catch (err) {
      next(err);
    }
  });

  // Accept or decline a collaboration request (recipient only)
  router.patch('/collaboration-requests/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const requestId = String(req.params.id);
      const input = respondCollaborationRequestSchema.parse(req.body);

      const existingRes = await db.query<{
        id: string;
        project_id: string;
        sender_id: string;
        recipient_id: string;
        status: string;
      }>('SELECT id, project_id, sender_id, recipient_id, status FROM collaboration_requests WHERE id = $1', [
        requestId,
      ]);

      const existing = existingRes.rows[0];
      if (!existing) {
        throw new HttpError(404, 'REQUEST_NOT_FOUND', 'Collaboration request not found.');
      }
      if (existing.recipient_id !== req.user!.id) {
        throw new HttpError(403, 'FORBIDDEN', 'Only the recipient can respond to this collaboration request.');
      }

      await db.query(
        'UPDATE collaboration_requests SET status = $1, updated_at = now() WHERE id = $2',
        [input.status, requestId],
      );

      const projectRes = await db.query<{ title: string }>('SELECT title FROM projects WHERE id = $1', [
        existing.project_id,
      ]);
      const responderRes = await db.query<{ display_name: string }>(
        'SELECT display_name FROM users WHERE id = $1',
        [req.user!.id],
      );

      await createNotification(db, {
        userId: existing.sender_id,
        type: 'collaboration_response',
        title: `${responderRes.rows[0]?.display_name || 'Teammate'} ${input.status} your request`,
        body: `Project: ${projectRes.rows[0]?.title || 'Collaboration'}`,
        linkTab: 'projects',
      });

      return res.json({ id: requestId, status: input.status });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { config } from '../config.js';
import type { DatabaseClient } from '../db/client.js';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { createNotification } from '../services/notifications.js';
import { isAllowedUploadMime, storeUploadedFile } from '../services/storage.js';
import { realtimeHub } from '../ws.js';
import {
  createCommunitySchema,
  createMessageSchema,
  createResourceSchema,
  inviteToCommunitySchema,
} from '../../shared/validation.js';

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'hive'}-${crypto.randomBytes(3).toString('hex')}`;
}

export function createCommunitiesRouter(db: DatabaseClient) {
  const router = express.Router();
  const { requireAuth, optionalAuth } = createAuthMiddleware(db);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxUploadBytes },
  });

  async function assertCommunityExists(communityId: string) {
    const res = await db.query<{
      id: string;
      name: string;
      slug: string;
      field_id: string;
      field_name: string;
      topic: string;
      learning_goal: string;
      description: string;
      max_members: number;
      visibility: 'public' | 'invite_only';
      created_by: string;
      is_demo: boolean;
      created_at: string;
    }>(
      `SELECT c.id, c.name, c.slug, c.field_id, sf.name AS field_name,
              c.topic, c.learning_goal, c.description, c.max_members,
              c.visibility, c.created_by, c.is_demo, c.created_at::text
       FROM communities c
       JOIN skill_fields sf ON sf.id = c.field_id
       WHERE c.id = $1`,
      [communityId],
    );
    const community = res.rows[0];
    if (!community) {
      throw new HttpError(404, 'COMMUNITY_NOT_FOUND', 'Micro-community not found.');
    }
    return community;
  }

  async function getMembership(communityId: string, userId: string) {
    const res = await db.query<{ id: string; role: string }>(
      'SELECT id, role FROM community_members WHERE community_id = $1 AND user_id = $2',
      [communityId, userId],
    );
    return res.rows[0] ?? null;
  }

  // List communities with member count, joined status, filtering & pagination
  router.get('/', optionalAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const fieldId = typeof req.query.fieldId === 'string' && req.query.fieldId ? req.query.fieldId : null;
      const search = typeof req.query.q === 'string' && req.query.q.trim() ? `%${req.query.q.trim()}%` : null;
      const joinedOnly = req.query.mine === 'true' && Boolean(req.user);
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || '20')));
      const offset = Math.max(0, Number(req.query.offset || '0'));

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (fieldId) {
        params.push(fieldId);
        conditions.push(`c.field_id = $${params.length}`);
      }
      if (search) {
        params.push(search);
        conditions.push(
          `(c.name ILIKE $${params.length} OR c.topic ILIKE $${params.length} OR c.learning_goal ILIKE $${params.length})`,
        );
      }
      if (joinedOnly && req.user) {
        params.push(req.user.id);
        conditions.push(
          `EXISTS (SELECT 1 FROM community_members cm2 WHERE cm2.community_id = c.id AND cm2.user_id = $${params.length})`,
        );
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const viewerIdParam = req.user ? req.user.id : '';
      params.push(viewerIdParam);
      const viewerIdx = params.length;

      const listRes = await db.query<{
        id: string;
        name: string;
        slug: string;
        field_id: string;
        field_name: string;
        topic: string;
        learning_goal: string;
        description: string;
        max_members: number;
        visibility: string;
        created_by: string;
        is_demo: boolean;
        created_at: string;
        member_count: string;
        my_role: string | null;
      }>(
        `SELECT c.id, c.name, c.slug, c.field_id, sf.name AS field_name,
                c.topic, c.learning_goal, c.description, c.max_members,
                c.visibility, c.created_by, c.is_demo, c.created_at::text,
                (SELECT COUNT(*)::text FROM community_members cm WHERE cm.community_id = c.id) AS member_count,
                (SELECT cm.role FROM community_members cm WHERE cm.community_id = c.id AND cm.user_id = $${viewerIdx}) AS my_role
         FROM communities c
         JOIN skill_fields sf ON sf.id = c.field_id
         ${whereClause}
         ORDER BY c.created_at DESC`,
        params,
      );

      const total = listRes.rows.length;
      const paged = listRes.rows.slice(offset, offset + limit).map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        fieldId: c.field_id,
        fieldName: c.field_name,
        topic: c.topic,
        learningGoal: c.learning_goal,
        description: c.description,
        maxMembers: Number(c.max_members),
        visibility: c.visibility,
        createdBy: c.created_by,
        isDemo: Boolean(c.is_demo),
        createdAt: c.created_at,
        memberCount: Number(c.member_count),
        isMember: Boolean(c.my_role),
        myRole: c.my_role,
      }));

      return res.json({
        communities: paged,
        pagination: { total, limit, offset },
      });
    } catch (err) {
      next(err);
    }
  });

  // Create micro-community
  router.post('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = createCommunitySchema.parse(req.body);
      const fieldRes = await db.query('SELECT id FROM skill_fields WHERE id = $1', [input.fieldId]);
      if (fieldRes.rows.length === 0) {
        throw new HttpError(400, 'INVALID_FIELD', 'Selected skill field does not exist.');
      }

      const id = `comm-${crypto.randomUUID()}`;
      const slug = slugify(input.name);

      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO communities (
            id, name, slug, field_id, topic, learning_goal, description, max_members, visibility, created_by, is_demo
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,FALSE)`,
          [
            id,
            input.name,
            slug,
            input.fieldId,
            input.topic,
            input.learningGoal,
            input.description,
            input.maxMembers,
            input.visibility,
            req.user!.id,
          ],
        );
        await tx.query(
          `INSERT INTO community_members (id, community_id, user_id, role)
           VALUES ($1,$2,$3,'host')`,
          [crypto.randomUUID(), id, req.user!.id],
        );
      });

      const community = await assertCommunityExists(id);
      return res.status(201).json({
        community: {
          id: community.id,
          name: community.name,
          slug: community.slug,
          fieldId: community.field_id,
          fieldName: community.field_name,
          topic: community.topic,
          learningGoal: community.learning_goal,
          description: community.description,
          maxMembers: Number(community.max_members),
          visibility: community.visibility,
          createdBy: community.created_by,
          isDemo: Boolean(community.is_demo),
          createdAt: community.created_at,
          memberCount: 1,
          isMember: true,
          myRole: 'host',
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Get community detail & member roster
  router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const communityId = String(req.params.id);
      const community = await assertCommunityExists(communityId);
      const membership = await getMembership(communityId, req.user!.id);

      if (community.visibility === 'invite_only' && !membership && req.user!.role !== 'admin') {
        throw new HttpError(403, 'INVITE_ONLY', 'This micro-community is invite-only.');
      }

      const membersRes = await db.query<{
        user_id: string;
        role: string;
        joined_at: string;
        display_name: string;
        headline: string;
        avatar_tone: string;
        trust_score: number;
      }>(
        `SELECT cm.user_id, cm.role, cm.joined_at::text,
                u.display_name, u.headline, u.avatar_tone, u.trust_score
         FROM community_members cm
         JOIN users u ON u.id = cm.user_id
         WHERE cm.community_id = $1
         ORDER BY CASE cm.role WHEN 'host' THEN 1 WHEN 'mentor' THEN 2 ELSE 3 END, cm.joined_at ASC`,
        [communityId],
      );

      const skillsRes = await db.query<{
        user_id: string;
        sub_skill_id: string;
        sub_skill_name: string;
        proficiency: number;
        is_learning_goal: boolean;
      }>(
        `SELECT us.user_id, us.sub_skill_id, ss.name AS sub_skill_name, us.proficiency, us.is_learning_goal
         FROM user_skills us
         JOIN sub_skills ss ON ss.id = us.sub_skill_id
         JOIN community_members cm ON cm.user_id = us.user_id
         WHERE cm.community_id = $1`,
        [communityId],
      );

      const skillsByUser = new Map<
        string,
        Array<{ subSkillId: string; subSkillName: string; proficiency: number; isLearningGoal: boolean }>
      >();
      for (const s of skillsRes.rows) {
        const list = skillsByUser.get(s.user_id) || [];
        list.push({
          subSkillId: s.sub_skill_id,
          subSkillName: s.sub_skill_name,
          proficiency: Number(s.proficiency),
          isLearningGoal: Boolean(s.is_learning_goal),
        });
        skillsByUser.set(s.user_id, list);
      }

      return res.json({
        community: {
          id: community.id,
          name: community.name,
          slug: community.slug,
          fieldId: community.field_id,
          fieldName: community.field_name,
          topic: community.topic,
          learningGoal: community.learning_goal,
          description: community.description,
          maxMembers: Number(community.max_members),
          visibility: community.visibility,
          createdBy: community.created_by,
          isDemo: Boolean(community.is_demo),
          createdAt: community.created_at,
          memberCount: membersRes.rows.length,
          isMember: Boolean(membership),
          myRole: membership?.role ?? null,
        },
        members: membersRes.rows.map((m) => ({
          userId: m.user_id,
          role: m.role,
          joinedAt: m.joined_at,
          displayName: m.display_name,
          headline: m.headline,
          avatarTone: m.avatar_tone,
          trustScore: Number(m.trust_score),
          skills: skillsByUser.get(m.user_id) || [],
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // Join community (respects size limit)
  router.post('/:id/join', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const communityId = String(req.params.id);
      const community = await assertCommunityExists(communityId);

      const existing = await getMembership(communityId, req.user!.id);
      if (existing) {
        return res.json({ joined: true, role: existing.role });
      }

      if (community.visibility === 'invite_only') {
        throw new HttpError(403, 'INVITE_ONLY', 'You need an invitation from a member to join this hive.');
      }

      await db.transaction(async (tx) => {
        const countRes = await tx.query<{ count: string }>(
          'SELECT COUNT(*)::text AS count FROM community_members WHERE community_id = $1',
          [communityId],
        );
        const currentCount = Number(countRes.rows[0]?.count ?? '0');
        if (currentCount >= Number(community.max_members)) {
          throw new HttpError(
            409,
            'COMMUNITY_FULL',
            `This micro-community is at capacity (${community.max_members} members).`,
          );
        }

        await tx.query(
          `INSERT INTO community_members (id, community_id, user_id, role)
           VALUES ($1,$2,$3,'member')`,
          [crypto.randomUUID(), communityId, req.user!.id],
        );
      });

      realtimeHub.broadcast({
        type: 'member_joined',
        communityId,
        payload: { userId: req.user!.id },
      });

      return res.status(201).json({ joined: true, role: 'member' });
    } catch (err) {
      next(err);
    }
  });

  // Leave community
  router.post('/:id/leave', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const communityId = String(req.params.id);
      await assertCommunityExists(communityId);
      const membership = await getMembership(communityId, req.user!.id);
      if (!membership) {
        throw new HttpError(400, 'NOT_A_MEMBER', 'You are not a member of this micro-community.');
      }

      await db.transaction(async (tx) => {
        await tx.query('DELETE FROM community_members WHERE community_id = $1 AND user_id = $2', [
          communityId,
          req.user!.id,
        ]);

        if (membership.role === 'host') {
          const nextMember = await tx.query<{ id: string }>(
            'SELECT id FROM community_members WHERE community_id = $1 ORDER BY joined_at ASC LIMIT 1',
            [communityId],
          );
          if (nextMember.rows[0]) {
            await tx.query("UPDATE community_members SET role = 'host' WHERE id = $1", [
              nextMember.rows[0].id,
            ]);
          }
        }
      });

      return res.json({ left: true });
    } catch (err) {
      next(err);
    }
  });

  // Invite a matched peer into community
  router.post('/:id/invite', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const communityId = String(req.params.id);
      const community = await assertCommunityExists(communityId);
      const membership = await getMembership(communityId, req.user!.id);
      if (!membership) {
        throw new HttpError(403, 'NOT_A_MEMBER', 'Only community members can invite peers.');
      }

      const input = inviteToCommunitySchema.parse(req.body);
      const userRes = await db.query<{ id: string; display_name: string }>(
        'SELECT id, display_name FROM users WHERE id = $1 AND is_suspended = FALSE',
        [input.userId],
      );
      if (!userRes.rows[0]) {
        throw new HttpError(404, 'USER_NOT_FOUND', 'Invited user not found.');
      }

      const alreadyMember = await getMembership(communityId, input.userId);
      if (alreadyMember) {
        return res.json({ invited: false, message: 'User is already a member of this community.' });
      }

      const countRes = await db.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM community_members WHERE community_id = $1',
        [communityId],
      );
      if (Number(countRes.rows[0]?.count ?? '0') >= Number(community.max_members)) {
        throw new HttpError(409, 'COMMUNITY_FULL', 'This micro-community is already at capacity.');
      }

      await db.query(
        `INSERT INTO community_members (id, community_id, user_id, role)
         VALUES ($1,$2,$3,$4)`,
        [crypto.randomUUID(), communityId, input.userId, input.role],
      );

      await createNotification(db, {
        userId: input.userId,
        type: 'community_invite',
        title: `Added to ${community.name}`,
        body: `You were invited to collaborate on "${community.learning_goal}".`,
        linkTab: 'communities',
      });

      return res.status(201).json({
        invited: true,
        memberName: userRes.rows[0].display_name,
      });
    } catch (err) {
      next(err);
    }
  });

  // List community messages & threaded discussions
  router.get('/:id/messages', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const communityId = String(req.params.id);
      const community = await assertCommunityExists(communityId);
      const membership = await getMembership(communityId, req.user!.id);
      if (community.visibility === 'invite_only' && !membership && req.user!.role !== 'admin') {
        throw new HttpError(403, 'FORBIDDEN', 'Join or get invited to read messages in this community.');
      }

      const limit = Math.min(100, Math.max(1, Number(req.query.limit || '60')));
      const offset = Math.max(0, Number(req.query.offset || '0'));

      const rowsRes = await db.query<{
        id: string;
        community_id: string;
        author_id: string;
        author_name: string;
        author_tone: string;
        parent_id: string | null;
        thread_title: string | null;
        content: string;
        created_at: string;
      }>(
        `SELECT m.id, m.community_id, m.author_id, u.display_name AS author_name,
                u.avatar_tone AS author_tone, m.parent_id, m.thread_title,
                m.content, m.created_at::text
         FROM community_messages m
         JOIN users u ON u.id = m.author_id
         WHERE m.community_id = $1
         ORDER BY m.created_at ASC`,
        [communityId],
      );

      const total = rowsRes.rows.length;
      const messages = rowsRes.rows.slice(offset, offset + limit).map((m) => ({
        id: m.id,
        communityId: m.community_id,
        authorId: m.author_id,
        authorName: m.author_name,
        authorTone: m.author_tone,
        parentId: m.parent_id,
        threadTitle: m.thread_title,
        content: m.content,
        createdAt: m.created_at,
      }));

      return res.json({ messages, pagination: { total, limit, offset } });
    } catch (err) {
      next(err);
    }
  });

  // Post chat message or threaded discussion/reply
  router.post('/:id/messages', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const communityId = String(req.params.id);
      await assertCommunityExists(communityId);
      const membership = await getMembership(communityId, req.user!.id);
      if (!membership) {
        throw new HttpError(403, 'NOT_A_MEMBER', 'Join this micro-community before posting messages.');
      }

      const input = createMessageSchema.parse(req.body);
      if (input.parentId) {
        const parentRes = await db.query(
          'SELECT id FROM community_messages WHERE id = $1 AND community_id = $2',
          [input.parentId, communityId],
        );
        if (parentRes.rows.length === 0) {
          throw new HttpError(400, 'INVALID_PARENT', 'Parent discussion thread not found in this community.');
        }
      }

      const id = `msg-${crypto.randomUUID()}`;
      await db.query(
        `INSERT INTO community_messages (id, community_id, author_id, parent_id, thread_title, content)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          id,
          communityId,
          req.user!.id,
          input.parentId ?? null,
          input.threadTitle ?? null,
          input.content,
        ],
      );

      const msgRes = await db.query<{
        id: string;
        community_id: string;
        author_id: string;
        author_name: string;
        author_tone: string;
        parent_id: string | null;
        thread_title: string | null;
        content: string;
        created_at: string;
      }>(
        `SELECT m.id, m.community_id, m.author_id, u.display_name AS author_name,
                u.avatar_tone AS author_tone, m.parent_id, m.thread_title,
                m.content, m.created_at::text
         FROM community_messages m
         JOIN users u ON u.id = m.author_id
         WHERE m.id = $1`,
        [id],
      );

      const m = msgRes.rows[0];
      const message = {
        id: m.id,
        communityId: m.community_id,
        authorId: m.author_id,
        authorName: m.author_name,
        authorTone: m.author_tone,
        parentId: m.parent_id,
        threadTitle: m.thread_title,
        content: m.content,
        createdAt: m.created_at,
      };

      realtimeHub.broadcast({
        type: 'message_created',
        communityId,
        payload: message,
      });

      return res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  });

  // SSE stream for real-time community updates (alongside /ws WebSocket server)
  router.get('/:id/stream', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const communityId = String(req.params.id);
      const community = await assertCommunityExists(communityId);
      const membership = await getMembership(communityId, req.user!.id);
      if (community.visibility === 'invite_only' && !membership && req.user!.role !== 'admin') {
        throw new HttpError(403, 'FORBIDDEN', 'Access denied.');
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();
      res.write(`event: connected\ndata: ${JSON.stringify({ communityId })}\n\n`);

      const unregister = realtimeHub.registerSseClient(communityId, res);
      const heartbeat = setInterval(() => {
        res.write(': keepalive\n\n');
      }, 25_000);

      req.on('close', () => {
        clearInterval(heartbeat);
        unregister();
      });
    } catch (err) {
      next(err);
    }
  });

  // List shared resources with tag filter and sorting
  router.get('/:id/resources', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const communityId = String(req.params.id);
      const community = await assertCommunityExists(communityId);
      const membership = await getMembership(communityId, req.user!.id);
      if (community.visibility === 'invite_only' && !membership && req.user!.role !== 'admin') {
        throw new HttpError(403, 'FORBIDDEN', 'Access denied.');
      }

      const sort = req.query.sort === 'newest' ? 'r.created_at DESC' : 'r.upvote_count DESC, r.created_at DESC';
      const tagFilter = typeof req.query.tag === 'string' && req.query.tag.trim() ? req.query.tag.trim().toLowerCase() : null;
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || '30')));
      const offset = Math.max(0, Number(req.query.offset || '0'));

      const rowsRes = await db.query<{
        id: string;
        community_id: string;
        author_id: string;
        author_name: string;
        author_tone: string;
        title: string;
        resource_type: 'link' | 'note' | 'file';
        url: string | null;
        content: string | null;
        file_name: string | null;
        file_size: number | null;
        file_mime_type: string | null;
        storage_key: string | null;
        tags: string[] | string;
        upvote_count: number;
        created_at: string;
        upvoted_by_me: boolean;
      }>(
        `SELECT r.id, r.community_id, r.author_id, u.display_name AS author_name,
                u.avatar_tone AS author_tone, r.title, r.resource_type, r.url,
                r.content, r.file_name, r.file_size, r.file_mime_type, r.storage_key,
                r.tags, r.upvote_count, r.created_at::text,
                EXISTS (
                  SELECT 1 FROM resource_upvotes ru
                  WHERE ru.resource_id = r.id AND ru.user_id = $2
                ) AS upvoted_by_me
         FROM community_resources r
         JOIN users u ON u.id = r.author_id
         WHERE r.community_id = $1
         ORDER BY ${sort}`,
        [communityId, req.user!.id],
      );

      const normalized = rowsRes.rows
        .map((r) => {
          const parsedTags = Array.isArray(r.tags) ? r.tags : (JSON.parse(r.tags || '[]') as string[]);
          return {
            id: r.id,
            communityId: r.community_id,
            authorId: r.author_id,
            authorName: r.author_name,
            authorTone: r.author_tone,
            title: r.title,
            resourceType: r.resource_type,
            url: r.url,
            content: r.content,
            fileName: r.file_name,
            fileSize: r.file_size ? Number(r.file_size) : null,
            fileMimeType: r.file_mime_type,
            tags: parsedTags,
            upvoteCount: Number(r.upvote_count),
            upvotedByMe: Boolean(r.upvoted_by_me),
            createdAt: r.created_at,
          };
        })
        .filter((r) => !tagFilter || r.tags.some((t) => t.toLowerCase() === tagFilter));

      return res.json({
        resources: normalized.slice(offset, offset + limit),
        pagination: { total: normalized.length, limit, offset },
      });
    } catch (err) {
      next(err);
    }
  });

  // Share resource (link, note, or uploaded file -> S3 / local fallback)
  router.post(
    '/:id/resources',
    requireAuth,
    upload.single('file'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const communityId = String(req.params.id);
        await assertCommunityExists(communityId);
        const membership = await getMembership(communityId, req.user!.id);
        if (!membership) {
          throw new HttpError(403, 'NOT_A_MEMBER', 'Join this micro-community before sharing resources.');
        }

        const file = req.file;
        const bodyInput = createResourceSchema.parse({
          title: req.body.title,
          resourceType: file ? 'file' : req.body.resourceType || 'link',
          url: req.body.url || null,
          content: req.body.content || null,
          tags: req.body.tags,
        });

        let finalUrl = bodyInput.url ?? null;
        let fileName: string | null = null;
        let fileSize: number | null = null;
        let fileMimeType: string | null = null;
        let storageKey: string | null = null;

        if (file) {
          if (!isAllowedUploadMime(file.mimetype)) {
            throw new HttpError(
              400,
              'INVALID_FILE_TYPE',
              'Unsupported file type. Allowed: PDF, PNG, JPG, WEBP, TXT, MD, CSV, JSON.',
            );
          }

          const stored = await storeUploadedFile({
            buffer: file.buffer,
            originalName: file.originalname,
            mimeType: file.mimetype,
          });
          finalUrl = stored.publicUrl;
          fileName = file.originalname;
          fileSize = file.size;
          fileMimeType = file.mimetype;
          storageKey = stored.storageKey;
        } else if (bodyInput.resourceType === 'link' && !finalUrl) {
          throw new HttpError(400, 'URL_REQUIRED', 'Please provide a valid URL for link resources.');
        } else if (bodyInput.resourceType === 'note' && !bodyInput.content) {
          throw new HttpError(400, 'CONTENT_REQUIRED', 'Please enter note content.');
        }

        const id = `res-${crypto.randomUUID()}`;
        await db.query(
          `INSERT INTO community_resources (
            id, community_id, author_id, title, resource_type, url, content,
            file_name, file_size, file_mime_type, storage_key, tags, upvote_count
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,0)`,
          [
            id,
            communityId,
            req.user!.id,
            bodyInput.title,
            bodyInput.resourceType,
            finalUrl,
            bodyInput.content ?? null,
            fileName,
            fileSize,
            fileMimeType,
            storageKey,
            JSON.stringify(bodyInput.tags),
          ],
        );

        const createdRes = await db.query<{
          id: string;
          community_id: string;
          author_id: string;
          author_name: string;
          author_tone: string;
          title: string;
          resource_type: 'link' | 'note' | 'file';
          url: string | null;
          content: string | null;
          file_name: string | null;
          file_size: number | null;
          file_mime_type: string | null;
          tags: string[] | string;
          upvote_count: number;
          created_at: string;
        }>(
          `SELECT r.id, r.community_id, r.author_id, u.display_name AS author_name,
                  u.avatar_tone AS author_tone, r.title, r.resource_type, r.url,
                  r.content, r.file_name, r.file_size, r.file_mime_type, r.tags,
                  r.upvote_count, r.created_at::text
           FROM community_resources r
           JOIN users u ON u.id = r.author_id
           WHERE r.id = $1`,
          [id],
        );

        const row = createdRes.rows[0];
        const resource = {
          id: row.id,
          communityId: row.community_id,
          authorId: row.author_id,
          authorName: row.author_name,
          authorTone: row.author_tone,
          title: row.title,
          resourceType: row.resource_type,
          url: row.url,
          content: row.content,
          fileName: row.file_name,
          fileSize: row.file_size ? Number(row.file_size) : null,
          fileMimeType: row.file_mime_type,
          tags: Array.isArray(row.tags) ? row.tags : (JSON.parse(row.tags || '[]') as string[]),
          upvoteCount: Number(row.upvote_count),
          upvotedByMe: false,
          createdAt: row.created_at,
        };

        realtimeHub.broadcast({
          type: 'resource_created',
          communityId,
          payload: resource,
        });

        return res.status(201).json({ resource });
      } catch (err) {
        next(err);
      }
    },
  );

  // Toggle upvote on a resource
  router.post(
    '/:id/resources/:resourceId/upvote',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const communityId = String(req.params.id);
        const resourceId = String(req.params.resourceId);

        const membership = await getMembership(communityId, req.user!.id);
        if (!membership) {
          throw new HttpError(403, 'NOT_A_MEMBER', 'Join the community to upvote curated resources.');
        }

        const resCheck = await db.query<{ id: string }>(
          'SELECT id FROM community_resources WHERE id = $1 AND community_id = $2',
          [resourceId, communityId],
        );
        if (resCheck.rows.length === 0) {
          throw new HttpError(404, 'RESOURCE_NOT_FOUND', 'Resource not found.');
        }

        const result = await db.transaction(async (tx) => {
          const existing = await tx.query<{ id: string }>(
            'SELECT id FROM resource_upvotes WHERE resource_id = $1 AND user_id = $2',
            [resourceId, req.user!.id],
          );

          let upvotedByMe: boolean;
          if (existing.rows[0]) {
            await tx.query('DELETE FROM resource_upvotes WHERE id = $1', [existing.rows[0].id]);
            await tx.query(
              'UPDATE community_resources SET upvote_count = GREATEST(0, upvote_count - 1) WHERE id = $1',
              [resourceId],
            );
            upvotedByMe = false;
          } else {
            await tx.query(
              'INSERT INTO resource_upvotes (id, resource_id, user_id) VALUES ($1, $2, $3)',
              [crypto.randomUUID(), resourceId, req.user!.id],
            );
            await tx.query(
              'UPDATE community_resources SET upvote_count = upvote_count + 1 WHERE id = $1',
              [resourceId],
            );
            upvotedByMe = true;
          }

          const countRow = await tx.query<{ upvote_count: number }>(
            'SELECT upvote_count FROM community_resources WHERE id = $1',
            [resourceId],
          );

          return {
            upvoteCount: Number(countRow.rows[0]?.upvote_count ?? 0),
            upvotedByMe,
          };
        });

        return res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

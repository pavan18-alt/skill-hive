import crypto from 'node:crypto';
import express from 'express';
import { config } from '../config.js';
import type { DatabaseClient } from '../db/client.js';
import { waitlistSchema } from '../../shared/validation.js';

export function createPublicRouter(db: DatabaseClient) {
  const router = express.Router();

  router.get('/health', async (_req, res) => {
    try {
      await db.query('SELECT 1');
      return res.json({
        status: 'ok',
        service: 'skillhive-api',
        database: db.driver,
        aiProvider: config.aiApiKey ? config.aiProvider : 'baseline',
        storageDriver: config.s3AccessKeyId && config.s3Endpoint ? 's3' : 'local-fallback',
        timestamp: new Date().toISOString(),
      });
    } catch {
      return res.status(503).json({
        status: 'error',
        service: 'skillhive-api',
        message: 'Database unreachable',
      });
    }
  });

  // Live public platform metrics & featured peers for the landing page (no hardcoded mocks)
  router.get('/api/stats', async (_req, res, next) => {
    try {
      const [usersCount, skillsCount, communitiesCount, projectsCount, endorsementsCount, featuredRes] =
        await Promise.all([
          db.query<{ count: string }>(
            "SELECT COUNT(*)::text AS count FROM users WHERE is_suspended = FALSE AND role = 'member'",
          ),
          db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM sub_skills'),
          db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM communities'),
          db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM projects'),
          db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM upskill_endorsements'),
          db.query<{
            id: string;
            display_name: string;
            headline: string;
            avatar_tone: string;
            trust_score: number;
            is_demo: boolean;
            field_name: string | null;
          }>(
            `SELECT u.id, u.display_name, u.headline, u.avatar_tone, u.trust_score, u.is_demo,
                    sf.name AS field_name
             FROM users u
             LEFT JOIN skill_fields sf ON sf.id = u.primary_field_id
             WHERE u.is_suspended = FALSE AND u.role = 'member'
             ORDER BY u.trust_score DESC, u.created_at ASC
             LIMIT 3`,
          ),
        ]);

      const featuredIds = featuredRes.rows.map((u) => u.id);
      const skillsByUser = new Map<string, string[]>();
      if (featuredIds.length > 0) {
        const userSkillsRes = await db.query<{ user_id: string; name: string }>(
          `SELECT us.user_id, ss.name
           FROM user_skills us
           JOIN sub_skills ss ON ss.id = us.sub_skill_id
           WHERE us.is_learning_goal = FALSE AND us.proficiency >= 4
           ORDER BY us.proficiency DESC`,
        );
        for (const row of userSkillsRes.rows) {
          const list = skillsByUser.get(row.user_id) || [];
          if (list.length < 2) {
            list.push(row.name.split('&')[0].trim());
            skillsByUser.set(row.user_id, list);
          }
        }
      }

      const featuredPeople = featuredRes.rows.map((u) => {
        const cleanName = u.display_name.replace(/\s*\[DEMO\]\s*/i, '').trim();
        const initials = cleanName
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase() || '')
          .join('');
        return {
          id: u.id,
          initials: initials || 'SH',
          name: u.display_name,
          role: u.headline || u.field_name || 'Community builder',
          skills: skillsByUser.get(u.id) || [u.field_name || 'SkillHive'],
          tone: u.avatar_tone,
          trustScore: Number(u.trust_score),
          isDemo: Boolean(u.is_demo),
        };
      });

      return res.json({
        counts: {
          members: Number(usersCount.rows[0]?.count ?? '0'),
          subSkills: Number(skillsCount.rows[0]?.count ?? '0'),
          communities: Number(communitiesCount.rows[0]?.count ?? '0'),
          projects: Number(projectsCount.rows[0]?.count ?? '0'),
          endorsements: Number(endorsementsCount.rows[0]?.count ?? '0'),
        },
        featuredPeople,
      });
    } catch (err) {
      next(err);
    }
  });

  // Public waitlist signup
  router.post('/api/waitlist', async (req, res, next) => {
    try {
      const input = waitlistSchema.parse(req.body);
      const email = input.email.toLowerCase();

      await db.query(
        `INSERT INTO waitlist_signups (id, email, source)
         VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING`,
        [crypto.randomUUID(), email, input.source],
      );

      return res.status(201).json({
        ok: true,
        message: 'You are on the list. We will be in touch.',
      });
    } catch (err) {
      next(err);
    }
  });

  const openApiSpec = {
    openapi: '3.0.3',
    info: {
      title: 'SkillHive API',
      version: '1.0.0',
      description:
        'Connect, Upskill, Co-Found: Complementary skill matching, micro-communities, real-time collaboration, trust endorsements, and co-founder discovery.',
    },
    paths: {
      '/health': { get: { summary: 'Health & subsystem readiness check' } },
      '/api/stats': { get: { summary: 'Live public counts and featured peer previews' } },
      '/api/waitlist': { post: { summary: 'Join early-access waitlist' } },
      '/api/auth/signup': { post: { summary: 'Create a new account' } },
      '/api/auth/login': { post: { summary: 'Authenticate and obtain JWT + refresh cookie' } },
      '/api/auth/refresh': { post: { summary: 'Rotate refresh token and issue new access JWT' } },
      '/api/auth/logout': { post: { summary: 'Revoke refresh token and clear session cookie' } },
      '/api/auth/forgot-password': { post: { summary: 'Request password reset token' } },
      '/api/auth/reset-password': { post: { summary: 'Complete password reset with token' } },
      '/api/auth/me': { get: { summary: 'Get authenticated user profile and skills' } },
      '/api/taxonomy': { get: { summary: 'Get structured Skill Fields -> Sub-skills taxonomy' } },
      '/api/profile': { get: { summary: 'Get own profile' }, put: { summary: 'Update profile' } },
      '/api/profile/skills': { put: { summary: 'Replace self-rated proficiencies & learning goals' } },
      '/api/matches': { get: { summary: 'Compute/fetch cached complementary peer matches' } },
      '/api/communities': { get: { summary: 'List micro-communities' }, post: { summary: 'Create micro-community' } },
      '/api/communities/{id}': { get: { summary: 'Community details and member roster' } },
      '/api/communities/{id}/join': { post: { summary: 'Join a public micro-community' } },
      '/api/communities/{id}/leave': { post: { summary: 'Leave a micro-community' } },
      '/api/communities/{id}/invite': { post: { summary: 'Invite a matched peer into community' } },
      '/api/communities/{id}/messages': { get: { summary: 'List chat & discussion threads' }, post: { summary: 'Post chat message or thread reply' } },
      '/api/communities/{id}/stream': { get: { summary: 'SSE stream for live community updates' } },
      '/api/communities/{id}/resources': { get: { summary: 'List shared resources' }, post: { summary: 'Share link, note, or uploaded file' } },
      '/api/communities/{id}/resources/{resourceId}/upvote': { post: { summary: 'Toggle upvote on resource' } },
      '/api/endorsements': { get: { summary: 'List received and given upskill endorsements' }, post: { summary: 'Record taught_me or peer endorsement' } },
      '/api/projects': { get: { summary: 'List co-founder project ideas' }, post: { summary: 'Post a new project or startup idea' } },
      '/api/projects/{id}/suggested-teammates': { get: { summary: 'Suggest complementary high-trust teammates' } },
      '/api/projects/{id}/requests': { post: { summary: 'Send collaboration request or teammate invite' } },
      '/api/collaboration-requests': { get: { summary: 'List incoming and outgoing collaboration requests' } },
      '/api/collaboration-requests/{id}': { patch: { summary: 'Accept or decline collaboration request' } },
      '/api/notifications': { get: { summary: 'List in-app notifications' } },
      '/api/reports': { post: { summary: 'Report abusive content or users' } },
      '/api/admin/reports': { get: { summary: 'Moderator/Admin report queue' } },
      '/api/admin/reports/{id}': { patch: { summary: 'Resolve or dismiss moderation report' } },
    },
  };

  router.get('/api/docs/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  router.get('/api/docs', (_req, res) => {
    const rows = Object.entries(openApiSpec.paths)
      .map(([p, methods]) => {
        const list = Object.entries(methods)
          .map(
            ([m, info]) =>
              `<tr><td><code>${m.toUpperCase()}</code></td><td><code>${p}</code></td><td>${(info as { summary: string }).summary}</td></tr>`,
          )
          .join('');
        return list;
      })
      .join('');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>SkillHive API Docs</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #f8f6f0; color: #262621; max-width: 960px; margin: 40px auto; padding: 0 20px; }
    h1 { margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 12px; overflow: hidden; border: 1px solid #e4e1d8; }
    th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid #e4e1d8; font-size: 14px; }
    th { background: #262621; color: #f8f6f0; }
    code { background: #f1eee5; padding: 2px 6px; border-radius: 6px; }
  </style>
</head>
<body>
  <h1>SkillHive API Reference</h1>
  <p>OpenAPI 3.0 spec JSON: <a href="/api/docs/openapi.json">/api/docs/openapi.json</a></p>
  <table>
    <thead><tr><th>Method</th><th>Path</th><th>Summary</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`);
  });

  return router;
}

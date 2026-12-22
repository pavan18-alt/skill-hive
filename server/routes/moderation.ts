import crypto from 'node:crypto';
import express from 'express';
import type { DatabaseClient } from '../db/client.js';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { createReportSchema, resolveReportSchema } from '../../shared/validation.js';

export function createModerationRouter(db: DatabaseClient) {
  const router = express.Router();
  const { requireAuth, requireAdminOrMod } = createAuthMiddleware(db);

  // Notifications
  router.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const limit = Math.min(50, Math.max(1, Number(req.query.limit || '25')));
      const offset = Math.max(0, Number(req.query.offset || '0'));

      const rowsRes = await db.query<{
        id: string;
        type: string;
        title: string;
        body: string;
        link_tab: string;
        is_read: boolean;
        created_at: string;
      }>(
        `SELECT id, type, title, body, link_tab, is_read, created_at::text
         FROM notifications
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [req.user!.id],
      );

      const unreadCount = rowsRes.rows.filter((n) => !n.is_read).length;
      const notifications = rowsRes.rows.slice(offset, offset + limit).map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        linkTab: n.link_tab,
        isRead: Boolean(n.is_read),
        createdAt: n.created_at,
      }));

      return res.json({
        notifications,
        unreadCount,
        pagination: { total: rowsRes.rows.length, limit, offset },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = await db.query(
        'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2 RETURNING id',
        [String(req.params.id), req.user!.id],
      );
      if (updated.rows.length === 0) {
        throw new HttpError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
      }
      return res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      await db.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1', [req.user!.id]);
      return res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Submit moderation report
  router.post('/reports', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = createReportSchema.parse(req.body);
      const id = `rep-${crypto.randomUUID()}`;

      await db.query(
        `INSERT INTO moderation_reports (id, reporter_id, target_type, target_id, reason, details, status)
         VALUES ($1,$2,$3,$4,$5,$6,'open')`,
        [id, req.user!.id, input.targetType, input.targetId, input.reason, input.details],
      );

      return res.status(201).json({
        report: {
          id,
          targetType: input.targetType,
          targetId: input.targetId,
          reason: input.reason,
          status: 'open',
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Admin / Moderator queue
  router.get('/admin/reports', requireAuth, requireAdminOrMod, async (req: AuthenticatedRequest, res, next) => {
    try {
      const statusFilter =
        typeof req.query.status === 'string' && req.query.status ? req.query.status : null;

      const params: unknown[] = [];
      let whereClause = '';
      if (statusFilter) {
        params.push(statusFilter);
        whereClause = 'WHERE r.status = $1';
      }

      const rowsRes = await db.query<{
        id: string;
        reporter_id: string;
        reporter_name: string;
        target_type: string;
        target_id: string;
        reason: string;
        details: string;
        status: string;
        resolution_note: string | null;
        created_at: string;
        resolved_at: string | null;
      }>(
        `SELECT r.id, r.reporter_id, u.display_name AS reporter_name,
                r.target_type, r.target_id, r.reason, r.details,
                r.status, r.resolution_note, r.created_at::text, r.resolved_at::text
         FROM moderation_reports r
         JOIN users u ON u.id = r.reporter_id
         ${whereClause}
         ORDER BY CASE r.status WHEN 'open' THEN 1 ELSE 2 END, r.created_at DESC
         LIMIT 50`,
        params,
      );

      return res.json({
        reports: rowsRes.rows.map((r) => ({
          id: r.id,
          reporterId: r.reporter_id,
          reporterName: r.reporter_name,
          targetType: r.target_type,
          targetId: r.target_id,
          reason: r.reason,
          details: r.details,
          status: r.status,
          resolutionNote: r.resolution_note,
          createdAt: r.created_at,
          resolvedAt: r.resolved_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/admin/reports/:id',
    requireAuth,
    requireAdminOrMod,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const reportId = String(req.params.id);
        const input = resolveReportSchema.parse(req.body);

        const existingRes = await db.query<{
          id: string;
          target_type: string;
          target_id: string;
        }>('SELECT id, target_type, target_id FROM moderation_reports WHERE id = $1', [reportId]);

        const report = existingRes.rows[0];
        if (!report) {
          throw new HttpError(404, 'REPORT_NOT_FOUND', 'Moderation report not found.');
        }

        await db.transaction(async (tx) => {
          await tx.query(
            `UPDATE moderation_reports
             SET status = $1, resolution_note = $2, resolved_by = $3, resolved_at = now()
             WHERE id = $4`,
            [input.status, input.resolutionNote, req.user!.id, reportId],
          );

          if (input.status === 'resolved' && input.suspendUser && report.target_type === 'user') {
            await tx.query('UPDATE users SET is_suspended = TRUE WHERE id = $1', [report.target_id]);
          }

          if (input.status === 'resolved' && input.deleteContent) {
            if (report.target_type === 'message') {
              await tx.query('DELETE FROM community_messages WHERE id = $1', [report.target_id]);
            } else if (report.target_type === 'resource') {
              await tx.query('DELETE FROM community_resources WHERE id = $1', [report.target_id]);
            } else if (report.target_type === 'project') {
              await tx.query("UPDATE projects SET status = 'closed' WHERE id = $1", [report.target_id]);
            }
          }
        });

        return res.json({ id: reportId, status: input.status });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

import crypto from 'node:crypto';
import { config } from '../config.js';
import type { DatabaseClient } from '../db/client.js';

export async function createNotification(
  db: DatabaseClient,
  params: {
    userId: string;
    type: string;
    title: string;
    body: string;
    linkTab?: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO notifications (id, user_id, type, title, body, link_tab, is_read)
     VALUES ($1, $2, $3, $4, $5, $6, FALSE)`,
    [
      crypto.randomUUID(),
      params.userId,
      params.type,
      params.title,
      params.body,
      params.linkTab || 'matches',
    ],
  );
}

/**
 * Sends a password reset email if SMTP is configured; otherwise logs a clear
 * placeholder message for local/demo testing.
 */
export async function sendPasswordResetEmailPlaceholder(params: {
  toEmail: string;
  resetUrl: string;
  resetToken: string;
}): Promise<{ delivered: boolean; mode: 'smtp' | 'console-placeholder' }> {
  if (config.smtpHost && config.smtpUser && config.smtpPass) {
    // PLACEHOLDER: Wire nodemailer SMTP transport here once SMTP_* credentials are provisioned in production
    console.info(`[email:smtp-placeholder] Would send reset email to ${params.toEmail}: ${params.resetUrl}`);
    return { delivered: false, mode: 'console-placeholder' };
  }

  // PLACEHOLDER: Email delivery is not configured (SMTP_HOST unset). Logging reset link for local demo.
  if (!config.isTest) {
    console.info(`[email:placeholder] Password reset link for ${params.toEmail}: ${params.resetUrl}`);
  }
  return { delivered: false, mode: 'console-placeholder' };
}

import http from 'node:http';
import { Duplex } from 'node:stream';
import type express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import type { DatabaseClient } from '../server/db/client.js';
import { createDatabaseClient } from '../server/db/client.js';
import { runMigrations } from '../server/db/migrate.js';
import { seedDatabase } from '../server/db/seed.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DynamicBody = Record<string, any>;

interface TestResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  body: DynamicBody;
}

/**
 * Dispatches an HTTP request directly through the Express application pipeline
 * in-memory without binding an ephemeral TCP port (works reliably inside sandboxes).
 */
function dispatchApp(app: express.Express, method: string, url: string) {
  const customHeaders: Record<string, string> = {};
  let jsonBody: unknown = undefined;

  const execute = (): Promise<TestResponse> =>
    new Promise((resolve, reject) => {
      const socket = new Duplex({
        read() {},
        write(_chunk, _enc, cb) {
          cb();
        },
      }) as Duplex & {
        remoteAddress?: string;
        encrypted?: boolean;
      };
      socket.remoteAddress = '127.0.0.1';
      socket.encrypted = false;

      const req = new http.IncomingMessage(socket as never);
      req.method = method.toUpperCase();
      req.url = url;
      req.headers = { host: 'localhost', ...customHeaders };

      let bodyBuffer: Buffer | null = null;
      if (jsonBody !== undefined) {
        bodyBuffer = Buffer.from(JSON.stringify(jsonBody), 'utf8');
        if (!req.headers['content-type']) {
          req.headers['content-type'] = 'application/json';
        }
        req.headers['content-length'] = String(bodyBuffer.byteLength);
      }

      const res = new http.ServerResponse(req);
      const chunks: Buffer[] = [];

      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);

      res.write = ((chunk: unknown, encodingOrCb?: unknown, cb?: unknown) => {
        if (chunk !== undefined && chunk !== null) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
        }
        if (typeof encodingOrCb === 'function') {
          (encodingOrCb as () => void)();
        } else if (typeof cb === 'function') {
          (cb as () => void)();
        }
        return true;
      }) as typeof res.write;

      res.end = ((chunk?: unknown, encodingOrCb?: unknown, cb?: unknown) => {
        if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
        }
        const text = Buffer.concat(chunks).toString('utf8');
        let parsed: DynamicBody = {};
        if (text) {
          try {
            parsed = JSON.parse(text) as DynamicBody;
          } catch {
            parsed = {};
          }
        }

        if (typeof chunk === 'function') chunk();
        else if (typeof encodingOrCb === 'function') (encodingOrCb as () => void)();
        else if (typeof cb === 'function') (cb as () => void)();

        resolve({
          status: res.statusCode,
          headers: res.getHeaders() as Record<string, string | string[] | undefined>,
          text,
          body: parsed,
        });
        return res;
      }) as typeof res.end;

      // Unused references avoided
      void origWrite;
      void origEnd;

      res.on('error', reject);

      app(req, res, (err?: unknown) => {
        if (err) reject(err);
      });

      if (bodyBuffer) {
        req.push(bodyBuffer);
      }
      req.push(null);
    });

  const builder = {
    set(name: string, value: string) {
      customHeaders[name.toLowerCase()] = value;
      return builder;
    },
    send(payload: unknown) {
      jsonBody = payload;
      return execute();
    },
    then<TResult1 = TestResponse, TResult2 = never>(
      onfulfilled?: ((value: TestResponse) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ) {
      return execute().then(onfulfilled, onrejected);
    },
  };

  return builder;
}

function request(app: express.Express) {
  return {
    get: (url: string) => dispatchApp(app, 'GET', url),
    post: (url: string) => dispatchApp(app, 'POST', url),
    put: (url: string) => dispatchApp(app, 'PUT', url),
    patch: (url: string) => dispatchApp(app, 'PATCH', url),
    delete: (url: string) => dispatchApp(app, 'DELETE', url),
  };
}

describe('SkillHive Full API Integration Flows', () => {
  let db: DatabaseClient;
  let app: express.Express;

  beforeAll(async () => {
    db = await createDatabaseClient('pglite://memory');
    await runMigrations(db);
    await seedDatabase(db);
    app = createApp(db);
  });

  afterAll(async () => {
    await db.close();
  });

  it('returns healthy status, live stats, and structured taxonomy', async () => {
    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const stats = await request(app).get('/api/stats');
    expect(stats.status).toBe(200);
    expect(stats.body.counts.members).toBeGreaterThanOrEqual(10);
    expect(stats.body.counts.subSkills).toBeGreaterThanOrEqual(20);

    const tax = await request(app).get('/api/taxonomy');
    expect(tax.status).toBe(200);
    expect(tax.body.fields.length).toBeGreaterThanOrEqual(2);
    const fieldSlugs = tax.body.fields.map((f: { slug: string }) => f.slug);
    expect(fieldSlugs).toContain('cybersecurity');
    expect(fieldSlugs).toContain('artificial-intelligence');
  });

  it('supports waitlist signup and enforces validation errors', async () => {
    const bad = await request(app).post('/api/waitlist').send({ email: 'not-an-email' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    const ok = await request(app).post('/api/waitlist').send({ email: 'newcomer@example.org' });
    expect(ok.status).toBe(201);
    expect(ok.body.ok).toBe(true);
  });

  it('runs the full end-to-end user journey: signup -> skills -> matches -> community -> chat -> resource -> endorsement -> project -> moderation', async () => {
    // 1. Signup a brand new user
    const signupRes = await request(app).post('/api/auth/signup').send({
      email: 'jordan.test@example.org',
      password: 'StrongPassword123!',
      displayName: 'Jordan Test',
      headline: 'AppSec Specialist learning Applied Crypto',
      primaryFieldId: 'field-cybersecurity',
      availabilityHoursPerWeek: 8,
      lookingForCofounder: true,
    });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.accessToken).toBeTruthy();
    expect(signupRes.body.refreshToken).toBeTruthy();

    let accessToken = signupRes.body.accessToken as string;
    const refreshToken = signupRes.body.refreshToken as string;
    const jordanId = signupRes.body.user.id as string;

    // Protected route rejects unauthenticated access
    const unauth = await request(app).get('/api/matches');
    expect(unauth.status).toBe(401);

    // 2. Refresh token rotation works
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken });
    expect(refreshRes.status).toBe(200);
    accessToken = refreshRes.body.accessToken as string;

    // 3. Configure sub-skills (strong in Network Defense, wants to learn Applied Crypto)
    const skillsRes = await request(app)
      .put('/api/profile/skills')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        skills: [
          {
            subSkillId: 'skill-net-defense',
            proficiency: 5,
            isLearningGoal: false,
            targetProficiency: 5,
            yearsExperience: 4,
          },
          {
            subSkillId: 'skill-applied-crypto',
            proficiency: 1,
            isLearningGoal: true,
            targetProficiency: 4,
            yearsExperience: 0,
          },
        ],
      });
    expect(skillsRes.status).toBe(200);
    expect(skillsRes.body.user.skills).toHaveLength(2);

    // 4. Fetch complementary matches -> Dr. Elena Rostova [DEMO] should rank #1
    const matchesRes = await request(app)
      .get('/api/matches?fieldId=field-cybersecurity')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.matches.length).toBeGreaterThan(0);
    expect(matchesRes.body.matches[0].candidate.id).toBe('user-elena');
    expect(matchesRes.body.matches[0].finalScore).toBeGreaterThan(75);

    // 5. Create a micro-community with maxMembers = 2, verify capacity enforcement
    const commCreate = await request(app)
      .post('/api/communities')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name: 'Test Crypto Pairing Pod',
        fieldId: 'field-cybersecurity',
        topic: 'Pairing network security with applied cryptography',
        learningGoal: 'Build an encrypted packet analyzer in 2 weeks',
        maxMembers: 2,
      });
    expect(commCreate.status).toBe(201);
    const commId = commCreate.body.community.id as string;

    // 6. Post a threaded discussion message and reply
    const msgRes = await request(app)
      .post(`/api/communities/${commId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        threadTitle: 'Kickoff Questions',
        content: 'How should we handle key rotation?',
      });
    expect(msgRes.status).toBe(201);
    const parentMsgId = msgRes.body.message.id as string;

    const replyRes = await request(app)
      .post(`/api/communities/${commId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        parentId: parentMsgId,
        content: 'Let us rotate HKDF keys hourly.',
      });
    expect(replyRes.status).toBe(201);

    // 7. Share a resource link & upvote it
    const resCreate = await request(app)
      .post(`/api/communities/${commId}/resources`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Applied Crypto Study Sheet',
        resourceType: 'link',
        url: 'https://cryptohack.org/',
        content: 'Interactive challenges',
        tags: ['crypto', 'labs'],
      });
    expect(resCreate.status).toBe(201);
    const resourceId = resCreate.body.resource.id as string;

    const upvoteRes = await request(app)
      .post(`/api/communities/${commId}/resources/${resourceId}/upvote`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(upvoteRes.status).toBe(200);
    expect(upvoteRes.body.upvoteCount).toBe(1);
    expect(upvoteRes.body.upvotedByMe).toBe(true);

    // 8. Record a "taught_me" endorsement for Elena and verify her trust score rises
    const elenaBefore = await request(app)
      .get('/api/users/user-elena')
      .set('Authorization', `Bearer ${accessToken}`);
    const trustBefore = elenaBefore.body.user.trustScore as number;

    const endorseRes = await request(app)
      .post('/api/endorsements')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        toUserId: 'user-elena',
        subSkillId: 'skill-applied-crypto',
        communityId: commId,
        interactionType: 'taught_me',
        note: 'Explained HKDF key schedules clearly!',
      });
    expect(endorseRes.status).toBe(201);
    expect(endorseRes.body.trustScore).toBeGreaterThan(trustBefore);

    // 9. Create a co-founder project and get suggested teammates
    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'ShieldMesh',
        tagline: 'Zero-trust edge telemetry for nonprofits',
        description: 'Open-source network telemetry collector protected by ZK verification.',
        fieldId: 'field-cybersecurity',
        stage: 'idea',
        lookingForRole: 'Applied Cryptographer',
        requiredSubSkills: ['skill-applied-crypto', 'skill-iam-zerotrust'],
        commitmentHours: 8,
      });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.project.id as string;

    const suggestRes = await request(app)
      .get(`/api/projects/${projectId}/suggested-teammates`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(suggestRes.status).toBe(200);
    expect(suggestRes.body.suggestions[0].userId).toBe('user-elena');

    // Invite Elena to co-found
    const inviteRes = await request(app)
      .post(`/api/projects/${projectId}/requests`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        recipientId: 'user-elena',
        direction: 'owner_to_candidate',
        pitchMessage: 'Would love to partner on ShieldMesh!',
      });
    expect(inviteRes.status).toBe(201);
    const reqId = inviteRes.body.request.id as string;

    // Jordan (non-recipient) cannot accept his own outgoing request
    const forbiddenAccept = await request(app)
      .patch(`/api/collaboration-requests/${reqId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'accepted' });
    expect(forbiddenAccept.status).toBe(403);

    // Elena signs in, joins the max-2 community, and accepts the collaboration request
    const elenaLogin = await request(app).post('/api/auth/login').send({
      email: 'elena@demo.skillhive.dev',
      password: 'DemoPassword123!',
    });
    expect(elenaLogin.status).toBe(200);
    const elenaToken = elenaLogin.body.accessToken as string;

    const elenaJoin = await request(app)
      .post(`/api/communities/${commId}/join`)
      .set('Authorization', `Bearer ${elenaToken}`);
    expect(elenaJoin.status).toBe(201);

    // 3rd user cannot join max-2 community once full
    const alexLogin = await request(app).post('/api/auth/login').send({
      email: 'alex@demo.skillhive.dev',
      password: 'DemoPassword123!',
    });
    const alexJoin = await request(app)
      .post(`/api/communities/${commId}/join`)
      .set('Authorization', `Bearer ${alexLogin.body.accessToken as string}`);
    expect(alexJoin.status).toBe(409);
    expect(alexJoin.body.error.code).toBe('COMMUNITY_FULL');

    const acceptRes = await request(app)
      .patch(`/api/collaboration-requests/${reqId}`)
      .set('Authorization', `Bearer ${elenaToken}`)
      .send({ status: 'accepted' });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.status).toBe('accepted');

    // 10. Submit a moderation report, verify neither regular members nor [DEMO] accounts can access admin queue,
    //     then promote a non-demo account to moderator and resolve the report.
    const reportRes = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        targetType: 'message',
        targetId: parentMsgId,
        reason: 'Test moderation check',
        details: 'Integration verification',
      });
    expect(reportRes.status).toBe(201);
    const reportId = reportRes.body.report.id as string;

    const nonAdminQueue = await request(app)
      .get('/api/admin/reports')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(nonAdminQueue.status).toBe(403);

    // Security check: [DEMO] account maya@demo.skillhive.dev must NOT have admin privileges
    const mayaLogin = await request(app).post('/api/auth/login').send({
      email: 'maya@demo.skillhive.dev',
      password: 'DemoPassword123!',
    });
    expect(mayaLogin.status).toBe(200);
    expect(mayaLogin.body.user.role).toBe('member');
    expect(mayaLogin.body.user.isDemo).toBe(true);
    const mayaQueueAttempt = await request(app)
      .get('/api/admin/reports')
      .set('Authorization', `Bearer ${mayaLogin.body.accessToken as string}`);
    expect(mayaQueueAttempt.status).toBe(403);

    // Promote non-demo user Jordan to moderator and verify report resolution
    await db.query("UPDATE users SET role = 'moderator' WHERE id = $1", [jordanId]);
    const resolveRes = await request(app)
      .patch(`/api/admin/reports/${reportId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'dismissed', resolutionNote: 'Verified benign.' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.status).toBe('dismissed');

    // 11. Password reset flow works end to end
    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'jordan.test@example.org' });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.devResetToken).toBeTruthy();

    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: forgotRes.body.devResetToken, newPassword: 'NewStrongPassword123!' });
    expect(resetRes.status).toBe(200);

    const loginNew = await request(app).post('/api/auth/login').send({
      email: 'jordan.test@example.org',
      password: 'NewStrongPassword123!',
    });
    expect(loginNew.status).toBe(200);
    expect(loginNew.body.user.id).toBe(jordanId);
  });
});

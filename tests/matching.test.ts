import { describe, expect, it } from 'vitest';
import { loadConfig } from '../server/config.js';
import {
  computeBaselineMatch,
  getMatchesForUser,
  getSuggestedTeammatesForProject,
  type MatchUserInput,
} from '../server/services/matching.js';
import { createDatabaseClient } from '../server/db/client.js';
import { runMigrations } from '../server/db/migrate.js';
import { seedDatabase } from '../server/db/seed.js';

function makeUser(overrides: Partial<MatchUserInput>): MatchUserInput {
  return {
    id: 'u-default',
    displayName: 'Default User',
    headline: 'Builder',
    avatarTone: 'peach',
    primaryFieldId: 'field-cybersecurity',
    availabilityHoursPerWeek: 8,
    lookingForCofounder: true,
    trustScore: 70,
    skills: [],
    ...overrides,
  };
}

describe('AI Complementarity Matching Engine', () => {
  it('scores mutually complementary peers dramatically higher than identical peers', () => {
    const netDefender = makeUser({
      id: 'u-net',
      displayName: 'Network Defender',
      skills: [
        {
          subSkillId: 'skill-net-defense',
          subSkillName: 'Network Defense & IDS/IPS',
          fieldId: 'field-cybersecurity',
          proficiency: 5,
          isLearningGoal: false,
          targetProficiency: 5,
        },
        {
          subSkillId: 'skill-applied-crypto',
          subSkillName: 'Applied Cryptography & ZK Proofs',
          fieldId: 'field-cybersecurity',
          proficiency: 1,
          isLearningGoal: true,
          targetProficiency: 4,
        },
      ],
    });

    const cryptographer = makeUser({
      id: 'u-crypto',
      displayName: 'Cryptographer',
      skills: [
        {
          subSkillId: 'skill-applied-crypto',
          subSkillName: 'Applied Cryptography & ZK Proofs',
          fieldId: 'field-cybersecurity',
          proficiency: 5,
          isLearningGoal: false,
          targetProficiency: 5,
        },
        {
          subSkillId: 'skill-net-defense',
          subSkillName: 'Network Defense & IDS/IPS',
          fieldId: 'field-cybersecurity',
          proficiency: 1,
          isLearningGoal: true,
          targetProficiency: 4,
        },
      ],
    });

    const identicalTwin = makeUser({
      id: 'u-twin',
      displayName: 'Another Network Defender',
      skills: [...netDefender.skills],
    });

    const complementaryScore = computeBaselineMatch(netDefender, cryptographer);
    const similarityScore = computeBaselineMatch(netDefender, identicalTwin);

    expect(complementaryScore.baselineScore).toBeGreaterThanOrEqual(80);
    expect(complementaryScore.breakdown.canTeachMe.length).toBe(1);
    expect(complementaryScore.breakdown.iCanTeachThem.length).toBe(1);
    expect(complementaryScore.breakdown.reciprocityBonus).toBe(10);

    // Identical profiles with zero skill exchange must be capped <= 25
    expect(similarityScore.baselineScore).toBeLessThanOrEqual(25);
    expect(complementaryScore.baselineScore).toBeGreaterThan(similarityScore.baselineScore + 50);
  });

  it('scores one-way mentorship moderately without full reciprocity bonus', () => {
    const learner = makeUser({
      id: 'u-learner',
      skills: [
        {
          subSkillId: 'skill-ai-evals',
          subSkillName: 'AI Safety & Automated Evals',
          fieldId: 'field-ai',
          proficiency: 1,
          isLearningGoal: true,
          targetProficiency: 4,
        },
      ],
    });

    const mentor = makeUser({
      id: 'u-mentor',
      skills: [
        {
          subSkillId: 'skill-ai-evals',
          subSkillName: 'AI Safety & Automated Evals',
          fieldId: 'field-ai',
          proficiency: 5,
          isLearningGoal: false,
          targetProficiency: 5,
        },
      ],
    });

    const result = computeBaselineMatch(learner, mentor);
    expect(result.breakdown.canTeachMe).toHaveLength(1);
    expect(result.breakdown.iCanTeachThem).toHaveLength(0);
    expect(result.breakdown.reciprocityBonus).toBe(0);
    expect(result.baselineScore).toBeGreaterThan(35);
    expect(result.baselineScore).toBeLessThan(70);
  });

  it('ranks project teammate suggestions by required skill coverage and trust score', () => {
    const candidates = [
      makeUser({
        id: 'c-1',
        displayName: 'High Coverage High Trust',
        trustScore: 90,
        availabilityHoursPerWeek: 12,
        skills: [
          {
            subSkillId: 'skill-applied-crypto',
            subSkillName: 'Applied Cryptography & ZK Proofs',
            fieldId: 'field-cybersecurity',
            proficiency: 5,
            isLearningGoal: false,
            targetProficiency: 5,
          },
          {
            subSkillId: 'skill-rust-systems',
            subSkillName: 'Systems Programming (Rust / Go)',
            fieldId: 'field-systems',
            proficiency: 4,
            isLearningGoal: false,
            targetProficiency: 5,
          },
        ],
      }),
      makeUser({
        id: 'c-2',
        displayName: 'Low Trust Partial Coverage',
        trustScore: 15,
        availabilityHoursPerWeek: 4,
        skills: [
          {
            subSkillId: 'skill-applied-crypto',
            subSkillName: 'Applied Cryptography & ZK Proofs',
            fieldId: 'field-cybersecurity',
            proficiency: 3,
            isLearningGoal: false,
            targetProficiency: 5,
          },
        ],
      }),
    ];

    const ranked = getSuggestedTeammatesForProject(
      {
        id: 'proj-test',
        creatorId: 'u-owner',
        fieldId: 'field-cybersecurity',
        requiredSubSkills: ['skill-applied-crypto', 'skill-rust-systems'],
        commitmentHours: 10,
      },
      candidates,
    );

    expect(ranked).toHaveLength(2);
    expect(ranked[0].userId).toBe('c-1');
    expect(ranked[0].fitScore).toBeGreaterThan(ranked[1].fitScore);
  });

  it('serves cached matches and degrades cleanly to baseline on seeded Postgres data', async () => {
    const db = await createDatabaseClient('pglite://memory');
    try {
      await runMigrations(db);
      await seedDatabase(db);

      const firstRun = await getMatchesForUser(db, 'user-alex', { refresh: true });
      expect(firstRun.cached).toBe(false);
      expect(firstRun.matches.length).toBeGreaterThan(0);
      expect(firstRun.matches[0].candidate.id).toBe('user-elena');

      const secondRun = await getMatchesForUser(db, 'user-alex');
      expect(secondRun.cached).toBe(true);
      expect(secondRun.matches[0].candidate.id).toBe('user-elena');
    } finally {
      await db.close();
    }
  });

  it('refuses to boot in production when default or weak JWT secrets are used', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVitest = process.env.VITEST;
    const prevAccess = process.env.JWT_ACCESS_SECRET;
    const prevRefresh = process.env.JWT_REFRESH_SECRET;
    const prevCookieSecure = process.env.COOKIE_SECURE;

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.VITEST;
      delete process.env.JWT_ACCESS_SECRET;
      delete process.env.JWT_REFRESH_SECRET;
      delete process.env.COOKIE_SECURE;

      expect(() => loadConfig()).toThrow(/Production environment requires strong, non-default/);

      process.env.JWT_ACCESS_SECRET = 'strong-production-access-secret-key-64-bytes';
      process.env.JWT_REFRESH_SECRET = 'strong-production-refresh-secret-key-64-bytes';
      const prodCfg = loadConfig();
      expect(prodCfg.isProduction).toBe(true);
      expect(prodCfg.cookieSecure).toBe(true);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevVitest !== undefined) process.env.VITEST = prevVitest;
      if (prevAccess !== undefined) process.env.JWT_ACCESS_SECRET = prevAccess;
      else delete process.env.JWT_ACCESS_SECRET;
      if (prevRefresh !== undefined) process.env.JWT_REFRESH_SECRET = prevRefresh;
      else delete process.env.JWT_REFRESH_SECRET;
      if (prevCookieSecure !== undefined) process.env.COOKIE_SECURE = prevCookieSecure;
      else delete process.env.COOKIE_SECURE;
    }
  });
});

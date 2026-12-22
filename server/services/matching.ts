import crypto from 'node:crypto';
import { config } from '../config.js';
import type { DatabaseClient } from '../db/client.js';

export interface UserSkillProfileItem {
  subSkillId: string;
  subSkillName: string;
  fieldId: string;
  proficiency: number;
  isLearningGoal: boolean;
  targetProficiency: number;
}

export interface MatchUserInput {
  id: string;
  displayName: string;
  headline: string;
  avatarTone: string;
  primaryFieldId: string | null;
  primaryFieldName?: string | null;
  availabilityHoursPerWeek: number;
  lookingForCofounder: boolean;
  trustScore: number;
  skills: UserSkillProfileItem[];
}

export interface ComplementarySkillLink {
  subSkillId: string;
  subSkillName: string;
  teacherProficiency: number;
  learnerProficiency: number;
}

export interface ComplementarityBreakdown {
  forwardScore: number;
  reverseScore: number;
  reciprocityBonus: number;
  fieldScore: number;
  trustBonus: number;
  availabilityScore: number;
  canTeachMe: ComplementarySkillLink[];
  iCanTeachThem: ComplementarySkillLink[];
}

export interface BaselineMatchResult {
  candidateId: string;
  baselineScore: number;
  breakdown: ComplementarityBreakdown;
  explanation: string;
}

function computeDirectionalLinks(
  learner: MatchUserInput,
  teacher: MatchUserInput,
): { links: ComplementarySkillLink[]; linkWeight: number } {
  const teacherMap = new Map(teacher.skills.map((s) => [s.subSkillId, s]));
  const links: ComplementarySkillLink[] = [];
  let linkWeight = 0;

  for (const goal of learner.skills) {
    const wantsSkill = goal.isLearningGoal || goal.proficiency <= 2;
    if (!wantsSkill) continue;

    const candidateSkill = teacherMap.get(goal.subSkillId);
    if (!candidateSkill) continue;

    // Teacher must have real capability (>= 3) and meaningfully exceed learner
    if (candidateSkill.proficiency >= 3 && candidateSkill.proficiency > goal.proficiency) {
      const gap = candidateSkill.proficiency - goal.proficiency;
      const priorityMultiplier = goal.isLearningGoal ? 1.0 : 0.55;
      linkWeight += (gap / 4) * (candidateSkill.proficiency / 5) * priorityMultiplier;

      links.push({
        subSkillId: goal.subSkillId,
        subSkillName: goal.subSkillName,
        teacherProficiency: candidateSkill.proficiency,
        learnerProficiency: goal.proficiency,
      });
    }
  }

  links.sort((a, b) => b.teacherProficiency - a.teacherProficiency);
  return { links, linkWeight };
}

/**
 * Pure deterministic complementarity scorer (works with zero external API keys).
 * Rewards complementary skill coverage (A's strengths cover B's gaps and vice versa)
 * and penalizes pure similarity when neither user can teach the other.
 */
export function computeBaselineMatch(
  viewer: MatchUserInput,
  candidate: MatchUserInput,
): BaselineMatchResult {
  const forward = computeDirectionalLinks(viewer, candidate);
  const reverse = computeDirectionalLinks(candidate, viewer);

  const forwardScore = Math.min(36, Math.round(forward.linkWeight * 30));
  const reverseScore = Math.min(32, Math.round(reverse.linkWeight * 28));
  const reciprocityBonus = forward.links.length > 0 && reverse.links.length > 0 ? 10 : 0;

  let fieldScore = 0;
  if (viewer.primaryFieldId && candidate.primaryFieldId && viewer.primaryFieldId === candidate.primaryFieldId) {
    fieldScore = 10;
  } else {
    const viewerFields = new Set(viewer.skills.map((s) => s.fieldId));
    const sharesAnyField = candidate.skills.some((s) => viewerFields.has(s.fieldId));
    fieldScore = sharesAnyField ? 4 : 0;
  }

  const trustBonus = Math.min(7, Math.round((Math.min(100, candidate.trustScore) / 100) * 7));

  const availDiff = Math.abs(viewer.availabilityHoursPerWeek - candidate.availabilityHoursPerWeek);
  const availabilityScore = availDiff <= 4 ? 5 : availDiff <= 8 ? 3 : 1;

  const hasComplementarity = forward.links.length > 0 || reverse.links.length > 0;
  const rawTotal = forwardScore + reverseScore + reciprocityBonus + fieldScore + trustBonus + availabilityScore;
  const baselineScore = hasComplementarity
    ? Math.min(100, rawTotal)
    : Math.min(25, fieldScore + trustBonus + availabilityScore);

  let explanation: string;
  if (forward.links.length > 0 && reverse.links.length > 0) {
    const teachNames = forward.links.slice(0, 2).map((l) => l.subSkillName).join(' & ');
    const learnNames = reverse.links.slice(0, 2).map((l) => l.subSkillName).join(' & ');
    explanation = `Mutual skill unlock: ${candidate.displayName} is strong in ${teachNames}, while you can help them level up in ${learnNames}.`;
  } else if (forward.links.length > 0) {
    const teachNames = forward.links.slice(0, 2).map((l) => l.subSkillName).join(' & ');
    explanation = `${candidate.displayName} brings deep experience in ${teachNames}, directly matching what you want to learn next.`;
  } else if (reverse.links.length > 0) {
    const learnNames = reverse.links.slice(0, 2).map((l) => l.subSkillName).join(' & ');
    explanation = `You can mentor ${candidate.displayName} in ${learnNames}, building trust toward future co-founded projects.`;
  } else {
    explanation = `Shared broad field interest, though your current sub-skills overlap heavily. Add learning goals to sharpen complementary matches.`;
  }

  return {
    candidateId: candidate.id,
    baselineScore,
    breakdown: {
      forwardScore,
      reverseScore,
      reciprocityBonus,
      fieldScore,
      trustBonus,
      availabilityScore,
      canTeachMe: forward.links,
      iCanTeachThem: reverse.links,
    },
    explanation,
  };
}

export interface ProjectInput {
  id: string;
  creatorId: string;
  fieldId: string;
  requiredSubSkills: string[];
  commitmentHours: number;
}

export interface ProjectTeammateSuggestion {
  userId: string;
  displayName: string;
  headline: string;
  avatarTone: string;
  trustScore: number;
  availabilityHoursPerWeek: number;
  fitScore: number;
  matchedSubSkills: Array<{ subSkillId: string; subSkillName: string; proficiency: number }>;
  reason: string;
}

/**
 * Suggests co-founders/teammates for a project by ranking required sub-skill coverage,
 * trust score, and weekly commitment fit.
 */
export function getSuggestedTeammatesForProject(
  project: ProjectInput,
  candidates: MatchUserInput[],
): ProjectTeammateSuggestion[] {
  const requiredSet = new Set(project.requiredSubSkills);
  const results: ProjectTeammateSuggestion[] = [];

  for (const candidate of candidates) {
    if (candidate.id === project.creatorId) continue;

    const matchedSubSkills = candidate.skills
      .filter((s) => requiredSet.has(s.subSkillId) && s.proficiency >= 3)
      .map((s) => ({
        subSkillId: s.subSkillId,
        subSkillName: s.subSkillName,
        proficiency: s.proficiency,
      }))
      .sort((a, b) => b.proficiency - a.proficiency);

    if (matchedSubSkills.length === 0 && candidate.primaryFieldId !== project.fieldId) {
      continue;
    }

    const coverageRatio = requiredSet.size > 0 ? matchedSubSkills.length / requiredSet.size : 0;
    const skillScore = Math.round(coverageRatio * 60);
    const trustComponent = Math.min(25, Math.round((Math.min(100, candidate.trustScore) / 100) * 25));
    const availabilityComponent =
      candidate.availabilityHoursPerWeek >= project.commitmentHours
        ? 10
        : Math.max(2, Math.round((candidate.availabilityHoursPerWeek / Math.max(1, project.commitmentHours)) * 10));
    const cofounderIntentBonus = candidate.lookingForCofounder ? 5 : 0;

    const fitScore = Math.min(100, skillScore + trustComponent + availabilityComponent + cofounderIntentBonus);

    const skillText =
      matchedSubSkills.length > 0
        ? `Covers ${matchedSubSkills.map((m) => m.subSkillName).join(', ')}`
        : 'Shares primary domain background';

    results.push({
      userId: candidate.id,
      displayName: candidate.displayName,
      headline: candidate.headline,
      avatarTone: candidate.avatarTone,
      trustScore: candidate.trustScore,
      availabilityHoursPerWeek: candidate.availabilityHoursPerWeek,
      fitScore,
      matchedSubSkills,
      reason: `${skillText} • Trust score ${candidate.trustScore} • ${candidate.availabilityHoursPerWeek}h/wk available`,
    });
  }

  return results.sort((a, b) => b.fitScore - a.fitScore);
}

interface AiRerankItem {
  candidateId: string;
  adjustment: number;
  explanation: string;
}

async function enhanceMatchesWithAI(
  viewer: MatchUserInput,
  topCandidates: Array<{ candidate: MatchUserInput; baseline: BaselineMatchResult }>,
): Promise<{ items: Map<string, AiRerankItem>; provider: string }> {
  if (config.aiProvider === 'none' || !config.aiApiKey || topCandidates.length === 0) {
    return { items: new Map(), provider: 'baseline' };
  }

  const endpoint = `${config.aiApiUrl.replace(/\/+$/, '')}/chat/completions`;
  const payload = {
    model: config.aiModel,
    temperature: 0.2,
    max_tokens: 600,
    messages: [
      {
        role: 'system',
        content:
          'You are SkillHive’s complementarity matching assistant. Given a user and candidate matches with deterministic scores, return strict JSON: {"matches":[{"candidateId":"...","adjustment":-5..5,"explanation":"1 concise sentence explaining why their complementary skills click"}]}.',
      },
      {
        role: 'user',
        content: JSON.stringify({
          viewer: {
            displayName: viewer.displayName,
            headline: viewer.headline,
            skills: viewer.skills.map((s) => ({
              name: s.subSkillName,
              proficiency: s.proficiency,
              wantsToLearn: s.isLearningGoal,
            })),
          },
          candidates: topCandidates.map(({ candidate, baseline }) => ({
            candidateId: candidate.id,
            displayName: candidate.displayName,
            baselineScore: baseline.baselineScore,
            canTeachMe: baseline.breakdown.canTeachMe.map((l) => l.subSkillName),
            iCanTeachThem: baseline.breakdown.iCanTeachThem.map((l) => l.subSkillName),
          })),
        }),
      },
    ],
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.aiTimeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.aiApiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { items: new Map(), provider: 'baseline-fallback' };
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = data.choices?.[0]?.message?.content?.trim() || '';
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { items: new Map(), provider: 'baseline-fallback' };
    }

    const parsed = JSON.parse(jsonMatch[0]) as { matches?: AiRerankItem[] };
    const map = new Map<string, AiRerankItem>();
    for (const item of parsed.matches || []) {
      if (item.candidateId && typeof item.explanation === 'string') {
        const clampedAdj = Math.max(-8, Math.min(8, Number(item.adjustment) || 0));
        map.set(item.candidateId, {
          candidateId: item.candidateId,
          adjustment: clampedAdj,
          explanation: item.explanation.slice(0, 280),
        });
      }
    }
    return { items: map, provider: config.aiProvider };
  } catch {
    // Graceful degradation to deterministic baseline when external AI is down/unreachable
    return { items: new Map(), provider: 'baseline-fallback' };
  } finally {
    clearTimeout(timer);
  }
}

export async function loadMatchUserProfiles(
  db: DatabaseClient,
  excludeSuspended = true,
): Promise<MatchUserInput[]> {
  const usersRes = await db.query<{
    id: string;
    display_name: string;
    headline: string;
    avatar_tone: string;
    primary_field_id: string | null;
    primary_field_name: string | null;
    availability_hours_per_week: number;
    looking_for_cofounder: boolean;
    trust_score: number;
    is_suspended: boolean;
  }>(
    `SELECT u.id, u.display_name, u.headline, u.avatar_tone, u.primary_field_id,
            sf.name AS primary_field_name, u.availability_hours_per_week,
            u.looking_for_cofounder, u.trust_score, u.is_suspended
     FROM users u
     LEFT JOIN skill_fields sf ON sf.id = u.primary_field_id
     ${excludeSuspended ? 'WHERE u.is_suspended = FALSE' : ''}`,
  );

  const skillsRes = await db.query<{
    user_id: string;
    sub_skill_id: string;
    sub_skill_name: string;
    field_id: string;
    proficiency: number;
    is_learning_goal: boolean;
    target_proficiency: number;
  }>(
    `SELECT us.user_id, us.sub_skill_id, ss.name AS sub_skill_name, ss.field_id,
            us.proficiency, us.is_learning_goal, us.target_proficiency
     FROM user_skills us
     JOIN sub_skills ss ON ss.id = us.sub_skill_id`,
  );

  const skillsByUser = new Map<string, UserSkillProfileItem[]>();
  for (const row of skillsRes.rows) {
    const arr = skillsByUser.get(row.user_id) || [];
    arr.push({
      subSkillId: row.sub_skill_id,
      subSkillName: row.sub_skill_name,
      fieldId: row.field_id,
      proficiency: Number(row.proficiency),
      isLearningGoal: Boolean(row.is_learning_goal),
      targetProficiency: Number(row.target_proficiency),
    });
    skillsByUser.set(row.user_id, arr);
  }

  return usersRes.rows.map((u) => ({
    id: u.id,
    displayName: u.display_name,
    headline: u.headline,
    avatarTone: u.avatar_tone,
    primaryFieldId: u.primary_field_id,
    primaryFieldName: u.primary_field_name,
    availabilityHoursPerWeek: Number(u.availability_hours_per_week),
    lookingForCofounder: Boolean(u.looking_for_cofounder),
    trustScore: Number(u.trust_score),
    skills: skillsByUser.get(u.id) || [],
  }));
}

export interface HydratedMatch {
  candidate: {
    id: string;
    displayName: string;
    headline: string;
    avatarTone: string;
    primaryFieldId: string | null;
    primaryFieldName: string | null;
    availabilityHoursPerWeek: number;
    lookingForCofounder: boolean;
    trustScore: number;
  };
  baselineScore: number;
  finalScore: number;
  breakdown: ComplementarityBreakdown;
  explanation: string;
  aiProvider: string;
  computedAt: string;
}

export async function getMatchesForUser(
  db: DatabaseClient,
  userId: string,
  options: { fieldId?: string; refresh?: boolean; limit?: number; offset?: number } = {},
): Promise<{ matches: HydratedMatch[]; total: number; cached: boolean; aiProvider: string }> {
  const allUsers = await loadMatchUserProfiles(db, true);
  const viewer = allUsers.find((u) => u.id === userId);
  if (!viewer) {
    return { matches: [], total: 0, cached: false, aiProvider: 'baseline' };
  }

  const limit = Math.min(50, Math.max(1, options.limit ?? 20));
  const offset = Math.max(0, options.offset ?? 0);

  if (!options.refresh) {
    const ttlCutoff = new Date(Date.now() - config.matchCacheTtlMinutes * 60_000).toISOString();
    const cachedRows = await db.query<{
      candidate_id: string;
      baseline_score: number;
      final_score: number;
      complementarity_breakdown: ComplementarityBreakdown;
      explanation: string;
      ai_provider: string;
      computed_at: string;
    }>(
      `SELECT candidate_id, baseline_score, final_score, complementarity_breakdown,
              explanation, ai_provider, computed_at::text
       FROM match_cache
       WHERE user_id = $1 AND computed_at >= $2::timestamptz
       ORDER BY final_score DESC`,
      [userId, ttlCutoff],
    );

    if (cachedRows.rows.length > 0) {
      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const filtered = cachedRows.rows
        .map((row) => {
          const candidate = userMap.get(row.candidate_id);
          if (!candidate) return null;
          if (options.fieldId && candidate.primaryFieldId !== options.fieldId) return null;
          return {
            candidate: {
              id: candidate.id,
              displayName: candidate.displayName,
              headline: candidate.headline,
              avatarTone: candidate.avatarTone,
              primaryFieldId: candidate.primaryFieldId,
              primaryFieldName: candidate.primaryFieldName ?? null,
              availabilityHoursPerWeek: candidate.availabilityHoursPerWeek,
              lookingForCofounder: candidate.lookingForCofounder,
              trustScore: candidate.trustScore,
            },
            baselineScore: Number(row.baseline_score),
            finalScore: Number(row.final_score),
            breakdown:
              typeof row.complementarity_breakdown === 'string'
                ? (JSON.parse(row.complementarity_breakdown) as ComplementarityBreakdown)
                : row.complementarity_breakdown,
            explanation: row.explanation,
            aiProvider: row.ai_provider,
            computedAt: row.computed_at,
          };
        })
        .filter((x): x is HydratedMatch => x !== null);

      if (filtered.length > 0 || options.fieldId) {
        return {
          matches: filtered.slice(offset, offset + limit),
          total: filtered.length,
          cached: true,
          aiProvider: filtered[0]?.aiProvider ?? 'baseline',
        };
      }
    }
  }

  // Recompute deterministic baseline matches for all non-suspended peers
  const candidates = allUsers.filter((u) => u.id !== userId);
  const scored = candidates
    .map((candidate) => ({
      candidate,
      baseline: computeBaselineMatch(viewer, candidate),
    }))
    .sort((a, b) => b.baseline.baselineScore - a.baseline.baselineScore);

  const topForAi = scored.slice(0, 6);
  const aiResult = await enhanceMatchesWithAI(viewer, topForAi);
  const nowIso = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx.query('DELETE FROM match_cache WHERE user_id = $1', [userId]);

    for (const item of scored) {
      const aiOverride = aiResult.items.get(item.candidate.id);
      const finalScore = aiOverride
        ? Math.max(0, Math.min(100, item.baseline.baselineScore + aiOverride.adjustment))
        : item.baseline.baselineScore;
      const explanation = aiOverride ? aiOverride.explanation : item.baseline.explanation;
      const provider = aiOverride ? aiResult.provider : 'baseline';

      await tx.query(
        `INSERT INTO match_cache (
          id, user_id, candidate_id, field_id, baseline_score, final_score,
          complementarity_breakdown, explanation, ai_provider, computed_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10::timestamptz)`,
        [
          crypto.randomUUID(),
          userId,
          item.candidate.id,
          item.candidate.primaryFieldId,
          item.baseline.baselineScore,
          finalScore,
          JSON.stringify(item.baseline.breakdown),
          explanation,
          provider,
          nowIso,
        ],
      );
    }
  });

  const hydrated: HydratedMatch[] = scored
    .filter(({ candidate }) => !options.fieldId || candidate.primaryFieldId === options.fieldId)
    .map(({ candidate, baseline }) => {
      const aiOverride = aiResult.items.get(candidate.id);
      const finalScore = aiOverride
        ? Math.max(0, Math.min(100, baseline.baselineScore + aiOverride.adjustment))
        : baseline.baselineScore;
      return {
        candidate: {
          id: candidate.id,
          displayName: candidate.displayName,
          headline: candidate.headline,
          avatarTone: candidate.avatarTone,
          primaryFieldId: candidate.primaryFieldId,
          primaryFieldName: candidate.primaryFieldName ?? null,
          availabilityHoursPerWeek: candidate.availabilityHoursPerWeek,
          lookingForCofounder: candidate.lookingForCofounder,
          trustScore: candidate.trustScore,
        },
        baselineScore: baseline.baselineScore,
        finalScore,
        breakdown: baseline.breakdown,
        explanation: aiOverride ? aiOverride.explanation : baseline.explanation,
        aiProvider: aiOverride ? aiResult.provider : 'baseline',
        computedAt: nowIso,
      };
    })
    .sort((a, b) => b.finalScore - a.finalScore);

  return {
    matches: hydrated.slice(offset, offset + limit),
    total: hydrated.length,
    cached: false,
    aiProvider: aiResult.provider,
  };
}

export async function invalidateMatchCacheForUser(db: DatabaseClient, userId: string): Promise<void> {
  await db.query('DELETE FROM match_cache WHERE user_id = $1 OR candidate_id = $1', [userId]);
}

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  Flag,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiRequest, getInitials, toneClass } from '@/lib/api';
import { useModalBehavior } from '@/lib/useModalBehavior';
import type { CommunitySummary, MatchResult, SkillField, UserProfile } from '@/types';

interface MatchesViewProps {
  currentUser: UserProfile;
  fields: SkillField[];
  onOpenSkills: () => void;
  onReport: (targetType: 'user', targetId: string, label: string) => void;
}

export function MatchesView({
  currentUser,
  fields,
  onOpenSkills,
  onReport,
}: MatchesViewProps) {
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [communities, setCommunities] = useState<CommunitySummary[]>([]);
  const [fieldFilter, setFieldFilter] = useState<string>('');
  const [aiProvider, setAiProvider] = useState<string>('baseline');
  const [cached, setCached] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  // Invite / Endorse modal states
  const [inviteTarget, setInviteTarget] = useState<MatchResult | null>(null);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string>('');
  const [endorseTarget, setEndorseTarget] = useState<MatchResult | null>(null);
  const [endorseSkillId, setEndorseSkillId] = useState<string>('');
  const [endorseNote, setEndorseNote] = useState<string>('');
  const [actionMessage, setActionMessage] = useState<string>('');

  useModalBehavior(Boolean(inviteTarget || endorseTarget), () => {
    setInviteTarget(null);
    setEndorseTarget(null);
  });

  const loadMatches = async (forceRefresh = false) => {
    setError('');
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const qs = new URLSearchParams();
      if (fieldFilter) qs.set('fieldId', fieldFilter);
      if (forceRefresh) qs.set('refresh', 'true');

      const [matchRes, commRes] = await Promise.all([
        apiRequest<{
          matches: MatchResult[];
          cached: boolean;
          aiProvider: string;
        }>(`/api/matches?${qs.toString()}`),
        apiRequest<{ communities: CommunitySummary[] }>('/api/communities?mine=true'),
      ]);

      setMatches(matchRes.matches);
      setCached(matchRes.cached);
      setAiProvider(matchRes.aiProvider);
      setCommunities(commRes.communities);
      if (commRes.communities[0] && !selectedCommunityId) {
        setSelectedCommunityId(commRes.communities[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load matches.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadMatches(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldFilter]);

  const handleInviteToCommunity = async () => {
    if (!inviteTarget || !selectedCommunityId) return;
    try {
      await apiRequest(`/api/communities/${selectedCommunityId}/invite`, {
        method: 'POST',
        body: JSON.stringify({ userId: inviteTarget.candidate.id }),
      });
      setActionMessage(`Invited ${inviteTarget.candidate.displayName} to your micro-community.`);
      setInviteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send invite.');
    }
  };

  const handleEndorse = async () => {
    if (!endorseTarget || !endorseSkillId) return;
    try {
      await apiRequest('/api/endorsements', {
        method: 'POST',
        body: JSON.stringify({
          toUserId: endorseTarget.candidate.id,
          subSkillId: endorseSkillId,
          interactionType: 'taught_me',
          note: endorseNote || 'Helped me understand a challenging sub-skill.',
        }),
      });
      setActionMessage(`Recorded "taught me" endorsement for ${endorseTarget.candidate.displayName}.`);
      setEndorseTarget(null);
      setEndorseNote('');
      loadMatches(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record endorsement.');
    }
  };

  const needsSkillsSetup = currentUser.skills.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-6 py-10 lg:px-10">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-coral">
            Complementary AI Matching
          </p>
          <h1 className="font-display text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
            Peers who complete your skill graph
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            SkillHive pairs strengths with learning gaps—not clones. Engine mode:{' '}
            <span className="font-bold text-ink">{aiProvider}</span>
            {cached ? ' (served from match cache)' : ' (freshly computed)'}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={fieldFilter}
            onChange={(e) => setFieldFilter(e.target.value)}
            aria-label="Filter matches by field"
            className="rounded-full border border-line bg-white px-4 py-2.5 text-xs font-bold text-ink outline-none focus:border-ink"
          >
            <option value="">All broad fields</option>
            {fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => loadMatches(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-xs font-bold text-cream shadow-[0_4px_0_#d4cfc4] transition-all hover:-translate-y-0.5 disabled:opacity-60"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            {refreshing ? 'Recomputing…' : 'Refresh matches'}
          </button>
        </div>
      </div>

      {needsSkillsSetup && (
        <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-[26px] border border-lime-dark/25 bg-lime/40 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <Sparkles size={20} className="mt-0.5 shrink-0 text-ink" />
            <div>
              <p className="text-sm font-bold text-ink">
                Add your strengths and learning goals to unlock high-precision matches
              </p>
              <p className="mt-1 text-xs text-muted">
                Rate 2–3 skills you already know and toggle at least one sub-skill you want to learn.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSkills}
            className="shrink-0 rounded-full bg-ink px-5 py-2.5 text-xs font-bold text-cream"
          >
            Configure my skills
          </button>
        </div>
      )}

      {actionMessage && (
        <div className="mt-6 flex items-center justify-between rounded-2xl border border-lime-dark/25 bg-lime/40 px-4 py-3 text-xs font-bold text-ink">
          <span className="flex items-center gap-2">
            <Check size={15} /> {actionMessage}
          </span>
          <button type="button" onClick={() => setActionMessage('')} className="text-muted hover:text-ink">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="mt-6 flex items-center gap-2 rounded-2xl border border-coral/30 bg-coral/10 px-4 py-3 text-xs font-bold text-coral">
          <AlertTriangle size={15} /> {error}
        </div>
      )}

      {loading ? (
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-64 animate-pulse rounded-[26px] border border-line bg-white/70 p-6" />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <div className="mt-8 rounded-[26px] border border-line bg-white p-10 text-center shadow-sm">
          <Users className="mx-auto mb-3 text-muted" size={28} />
          <h3 className="font-display text-xl font-bold">No complementary peers in this filter yet</h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            Try clearing the field filter or adding more learning goals in your skill profile.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 lg:grid-cols-2">
          {matches.map((m) => (
            <article
              key={m.candidate.id}
              className="flex flex-col justify-between rounded-[26px] border border-line bg-white p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-card"
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-sm font-bold text-ink ${toneClass(
                        m.candidate.avatarTone,
                      )}`}
                    >
                      {getInitials(m.candidate.displayName)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg font-bold tracking-tight text-ink">
                          {m.candidate.displayName}
                        </h3>
                        <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-0.5 text-[11px] font-bold text-ink">
                          <ShieldCheck size={12} className="text-lime-dark" /> Trust {m.candidate.trustScore}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">{m.candidate.headline}</p>
                    </div>
                  </div>

                  <div className="shrink-0 rounded-2xl bg-lime px-3 py-1.5 text-center">
                    <p className="font-display text-xl font-bold leading-none text-ink">
                      {m.finalScore}%
                    </p>
                    <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-ink/70">
                      Match
                    </p>
                  </div>
                </div>

                <div className="mt-4 rounded-2xl bg-cream px-4 py-3 text-xs leading-5 text-ink">
                  <span className="font-bold text-coral">Why you click: </span>
                  {m.explanation}
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
                      Can mentor you in
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {m.breakdown.canTeachMe.length > 0 ? (
                        m.breakdown.canTeachMe.slice(0, 3).map((link) => (
                          <span
                            key={link.subSkillId}
                            className="rounded-full bg-blue/60 px-2.5 py-1 text-[11px] font-bold text-ink"
                          >
                            {link.subSkillName} ({link.teacherProficiency}/5)
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-muted">Add matching learning goals</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
                      You can help them with
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {m.breakdown.iCanTeachThem.length > 0 ? (
                        m.breakdown.iCanTeachThem.slice(0, 3).map((link) => (
                          <span
                            key={link.subSkillId}
                            className="rounded-full bg-mint px-2.5 py-1 text-[11px] font-bold text-ink"
                          >
                            {link.subSkillName}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-muted">General field exchange</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-muted">
                  <span>{m.candidate.primaryFieldName || 'Multi-field'}</span>
                  <span>•</span>
                  <span>{m.candidate.availabilityHoursPerWeek}h/wk</span>
                  {m.candidate.lookingForCofounder && (
                    <span className="rounded-full bg-peach px-2 py-0.5 font-bold text-ink">
                      Open to co-found
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onReport('user', m.candidate.id, m.candidate.displayName)}
                    title="Report user"
                    aria-label={`Report ${m.candidate.displayName}`}
                    className="grid h-9 w-9 place-items-center rounded-full border border-line text-muted transition-colors hover:border-coral hover:text-coral"
                  >
                    <Flag size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEndorseTarget(m);
                      setEndorseSkillId(
                        m.breakdown.canTeachMe[0]?.subSkillId ||
                          fields.flatMap((f) => f.subSkills)[0]?.id ||
                          '',
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-cream"
                  >
                    <Award size={13} className="text-coral" /> Taught me
                  </button>
                  <button
                    type="button"
                    onClick={() => setInviteTarget(m)}
                    className="inline-flex items-center gap-1 rounded-full bg-ink px-4 py-2 text-xs font-bold text-cream transition-transform hover:-translate-y-0.5"
                  >
                    <UserPlus size={13} /> Invite to Hive
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {inviteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Invite ${inviteTarget.candidate.displayName}`}
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[26px] border border-line bg-cream p-6 shadow-card">
            <h3 className="font-display text-xl font-bold">
              Invite {inviteTarget.candidate.displayName}
            </h3>
            <p className="mt-1 text-xs text-muted">
              Choose one of your micro-communities to invite this complementary peer into.
            </p>
            {communities.length === 0 ? (
              <p className="mt-4 rounded-2xl bg-white p-4 text-xs text-muted">
                You haven’t joined or created a micro-community yet. Join or start one in the
                Micro-Communities tab first!
              </p>
            ) : (
              <select
                value={selectedCommunityId}
                onChange={(e) => setSelectedCommunityId(e.target.value)}
                className="mt-4 w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none"
              >
                {communities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.memberCount}/{c.maxMembers})
                  </option>
                ))}
              </select>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInviteTarget(null)}
                className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-muted"
              >
                Cancel
              </button>
              {communities.length > 0 && (
                <button
                  type="button"
                  onClick={handleInviteToCommunity}
                  className="rounded-full bg-coral px-5 py-2 text-xs font-bold text-white"
                >
                  Send invitation
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {endorseTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Endorse ${endorseTarget.candidate.displayName}`}
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[26px] border border-line bg-cream p-6 shadow-card">
            <h3 className="font-display text-xl font-bold">
              Endorse {endorseTarget.candidate.displayName}
            </h3>
            <p className="mt-1 text-xs text-muted">
              Marking “Taught me” rewards proven peer help and boosts their community trust score.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted">
                  Sub-skill
                </label>
                <select
                  value={endorseSkillId}
                  onChange={(e) => setEndorseSkillId(e.target.value)}
                  className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                >
                  {fields.flatMap((f) =>
                    f.subSkills.map((s) => (
                      <option key={s.id} value={s.id}>
                        {f.name}: {s.name}
                      </option>
                    )),
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted">
                  What clicked?
                </label>
                <textarea
                  rows={3}
                  value={endorseNote}
                  onChange={(e) => setEndorseNote(e.target.value)}
                  placeholder="Walked me through threat modeling / eval design…"
                  className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEndorseTarget(null)}
                className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleEndorse}
                className="rounded-full bg-coral px-5 py-2 text-xs font-bold text-white"
              >
                Record endorsement
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

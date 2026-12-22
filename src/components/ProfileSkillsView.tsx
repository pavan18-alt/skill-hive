import { FormEvent, useEffect, useState } from 'react';
import { Award, Check, Save, ShieldCheck, Sparkles } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import type { EndorsementItem, SkillField, UserProfile } from '@/types';

interface ProfileSkillsViewProps {
  currentUser: UserProfile;
  fields: SkillField[];
  onUserUpdated: (user: UserProfile) => void;
}

interface EditableSkillState {
  enabled: boolean;
  proficiency: number;
  isLearningGoal: boolean;
  targetProficiency: number;
}

const TONE_OPTIONS = ['peach', 'sky', 'mint', 'lavender', 'lime', 'coral'] as const;

export function ProfileSkillsView({
  currentUser,
  fields,
  onUserUpdated,
}: ProfileSkillsViewProps) {
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [headline, setHeadline] = useState(currentUser.headline);
  const [bio, setBio] = useState(currentUser.bio);
  const [primaryFieldId, setPrimaryFieldId] = useState(currentUser.primaryFieldId || '');
  const [avatarTone, setAvatarTone] = useState(currentUser.avatarTone || 'peach');
  const [availabilityHoursPerWeek, setAvailabilityHoursPerWeek] = useState(
    currentUser.availabilityHoursPerWeek,
  );
  const [lookingForCofounder, setLookingForCofounder] = useState(
    currentUser.lookingForCofounder,
  );

  const [skillMap, setSkillMap] = useState<Record<string, EditableSkillState>>(() => {
    const initial: Record<string, EditableSkillState> = {};
    for (const sk of currentUser.skills) {
      initial[sk.subSkillId] = {
        enabled: true,
        proficiency: sk.proficiency,
        isLearningGoal: sk.isLearningGoal,
        targetProficiency: sk.targetProficiency,
      };
    }
    return initial;
  });

  const [activeFieldTab, setActiveFieldTab] = useState(fields[0]?.id || 'field-cybersecurity');
  const [receivedEndorsements, setReceivedEndorsements] = useState<EndorsementItem[]>([]);
  const [givenEndorsements, setGivenEndorsements] = useState<EndorsementItem[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSkills, setSavingSkills] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setDisplayName(currentUser.displayName);
    setHeadline(currentUser.headline);
    setBio(currentUser.bio);
    setPrimaryFieldId(currentUser.primaryFieldId || '');
    setAvatarTone(currentUser.avatarTone || 'peach');
    setAvailabilityHoursPerWeek(currentUser.availabilityHoursPerWeek);
    setLookingForCofounder(currentUser.lookingForCofounder);

    const nextMap: Record<string, EditableSkillState> = {};
    for (const sk of currentUser.skills) {
      nextMap[sk.subSkillId] = {
        enabled: true,
        proficiency: sk.proficiency,
        isLearningGoal: sk.isLearningGoal,
        targetProficiency: sk.targetProficiency,
      };
    }
    setSkillMap(nextMap);
  }, [currentUser]);

  useEffect(() => {
    apiRequest<{ received: EndorsementItem[]; given: EndorsementItem[] }>('/api/endorsements')
      .then((res) => {
        setReceivedEndorsements(res.received);
        setGivenEndorsements(res.given);
      })
      .catch(() => {
        // non-blocking
      });
  }, [currentUser.id]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName,
          headline,
          bio,
          primaryFieldId: primaryFieldId || null,
          avatarTone,
          timezone: currentUser.timezone || 'UTC',
          availabilityHoursPerWeek,
          lookingForCofounder,
        }),
      });
      onUserUpdated(res.user);
      setFeedback('Profile details saved. Your complementarity cache has been refreshed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const toggleSkill = (subSkillId: string) => {
    setSkillMap((prev) => {
      const existing = prev[subSkillId];
      if (existing?.enabled) {
        return { ...prev, [subSkillId]: { ...existing, enabled: false } };
      }
      return {
        ...prev,
        [subSkillId]: {
          enabled: true,
          proficiency: existing?.proficiency ?? 3,
          isLearningGoal: existing?.isLearningGoal ?? false,
          targetProficiency: existing?.targetProficiency ?? 4,
        },
      };
    });
  };

  const updateSkillField = (
    subSkillId: string,
    patch: Partial<EditableSkillState>,
  ) => {
    setSkillMap((prev) => {
      const current = prev[subSkillId] ?? {
        enabled: true,
        proficiency: 3,
        isLearningGoal: false,
        targetProficiency: 4,
      };
      return {
        ...prev,
        [subSkillId]: {
          ...current,
          enabled: true,
          ...patch,
        },
      };
    });
  };

  const handleSaveSkills = async () => {
    setSavingSkills(true);
    setError('');
    setFeedback('');
    try {
      const payload = Object.entries(skillMap)
        .filter(([, state]) => state.enabled)
        .map(([subSkillId, state]) => ({
          subSkillId,
          proficiency: state.proficiency,
          isLearningGoal: state.isLearningGoal,
          targetProficiency: state.targetProficiency,
          yearsExperience: state.isLearningGoal ? 0 : Math.max(1, state.proficiency),
        }));

      const res = await apiRequest<{ user: UserProfile }>('/api/profile/skills', {
        method: 'PUT',
        body: JSON.stringify({ skills: payload }),
      });
      onUserUpdated(res.user);
      setFeedback(
        `Saved ${payload.length} skill signals! Head to Discover Matches to see updated peers.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save skills.');
    } finally {
      setSavingSkills(false);
    }
  };

  const selectedField = fields.find((f) => f.id === activeFieldTab) || fields[0];

  return (
    <div className="mx-auto max-w-7xl px-6 py-10 lg:px-10">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-coral">
            Skill Graph & Reputation
          </p>
          <h1 className="font-display text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
            What you teach, what you’re learning
          </h1>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white px-5 py-3 shadow-sm">
          <ShieldCheck size={22} className="text-lime-dark" />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
              Community Trust Score
            </p>
            <p className="font-display text-2xl font-bold leading-none text-ink">
              {currentUser.trustScore}{' '}
              <span className="text-xs font-semibold text-muted">/ 100</span>
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="mt-6 flex items-center gap-2 rounded-2xl border border-lime-dark/25 bg-lime/40 px-4 py-3 text-xs font-bold text-ink">
          <Check size={15} /> {feedback}
        </div>
      )}
      {error && (
        <div className="mt-6 rounded-2xl border border-coral/30 bg-coral/10 px-4 py-3 text-xs font-bold text-coral">
          {error}
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[.9fr_1.1fr]">
        {/* Left column: Profile form + Endorsements */}
        <div className="space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-[26px] border border-line bg-white p-6 shadow-sm"
          >
            <h2 className="font-display text-xl font-bold">Member profile</h2>
            <div className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted">
                  Display name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-2xl border border-line bg-cream/60 px-4 py-2.5 text-sm outline-none focus:border-ink"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted">
                  Headline
                </label>
                <input
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="e.g. Network engineer learning Applied Cryptography"
                  className="w-full rounded-2xl border border-line bg-cream/60 px-4 py-2.5 text-sm outline-none focus:border-ink"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted">
                  Bio & collaboration goals
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full rounded-2xl border border-line bg-cream/60 px-4 py-2.5 text-sm outline-none focus:border-ink"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted">
                    Primary broad field
                  </label>
                  <select
                    value={primaryFieldId}
                    onChange={(e) => setPrimaryFieldId(e.target.value)}
                    className="w-full rounded-2xl border border-line bg-cream/60 px-3 py-2.5 text-sm outline-none"
                  >
                    <option value="">Select field</option>
                    {fields.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted">
                    Weekly hours
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={80}
                    value={availabilityHoursPerWeek}
                    onChange={(e) => setAvailabilityHoursPerWeek(Number(e.target.value))}
                    className="w-full rounded-2xl border border-line bg-cream/60 px-4 py-2.5 text-sm outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-muted">
                  Badge tone
                </label>
                <div className="flex flex-wrap gap-2">
                  {TONE_OPTIONS.map((tone) => (
                    <button
                      key={tone}
                      type="button"
                      onClick={() => setAvatarTone(tone)}
                      className={`rounded-full border px-3 py-1 text-xs font-bold capitalize bg-${tone} ${
                        avatarTone === tone ? 'border-ink ring-2 ring-ink/20' : 'border-line'
                      }`}
                    >
                      {tone}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl bg-cream p-3 text-xs font-bold text-ink">
                <input
                  type="checkbox"
                  checked={lookingForCofounder}
                  onChange={(e) => setLookingForCofounder(e.target.checked)}
                  className="h-4 w-4 accent-[#e96850]"
                />
                Open to co-founding a project or startup
              </label>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-xs font-bold text-cream shadow-[0_4px_0_#d4cfc4]"
            >
              <Save size={14} /> {savingProfile ? 'Saving…' : 'Save profile'}
            </button>
          </form>

          {/* Upskill Endorsements */}
          <div className="rounded-[26px] border border-line bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <Award size={18} className="text-coral" />
              <h2 className="font-display text-xl font-bold">
                Upskill endorsements ({receivedEndorsements.length})
              </h2>
            </div>
            <p className="mt-1 text-xs text-muted">
              Verified peer help builds your trust score for co-founder recommendations.
            </p>

            <div className="mt-4 space-y-3">
              {receivedEndorsements.length === 0 ? (
                <p className="rounded-2xl bg-cream p-4 text-xs text-muted">
                  No endorsements received yet. Help peers in a micro-community to earn your first!
                </p>
              ) : (
                receivedEndorsements.map((end) => (
                  <div key={end.id} className="rounded-2xl border border-line bg-cream/60 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">{end.fromUserName}</span>
                      <span className="rounded-full bg-lime px-2.5 py-0.5 text-[10px] font-bold uppercase text-ink">
                        {end.interactionType.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-coral">{end.subSkillName}</p>
                    {end.note && <p className="mt-1 text-xs text-muted">{end.note}</p>}
                  </div>
                ))
              )}

              {givenEndorsements.length > 0 && (
                <p className="pt-2 text-[11px] font-semibold text-muted">
                  You’ve thanked {givenEndorsements.length} peer
                  {givenEndorsements.length === 1 ? '' : 's'} for teaching you.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right column: Structured Skill Taxonomy Matrix */}
        <div className="rounded-[26px] border border-line bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold">Structured Skill Taxonomy</h2>
              <p className="mt-1 text-xs text-muted">
                Rate skills you already practice (4–5) and mark skills you want to learn (1–2 + goal).
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveSkills}
              disabled={savingSkills}
              className="inline-flex items-center gap-1.5 rounded-full bg-coral px-5 py-2.5 text-xs font-bold text-white shadow-[0_4px_0_#cc553f]"
            >
              <Sparkles size={14} /> {savingSkills ? 'Updating…' : 'Save skill graph'}
            </button>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {fields.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFieldTab(f.id)}
                className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                  selectedField?.id === f.id
                    ? 'bg-ink text-cream'
                    : 'border border-line bg-cream text-muted hover:text-ink'
                }`}
              >
                {f.name}
              </button>
            ))}
          </div>

          {selectedField && (
            <div className="mt-5 space-y-3">
              {selectedField.subSkills.map((sk) => {
                const state = skillMap[sk.id];
                const enabled = Boolean(state?.enabled);
                return (
                  <div
                    key={sk.id}
                    className={`rounded-2xl border p-4 transition-colors ${
                      enabled ? 'border-ink/20 bg-cream/70' : 'border-line bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => toggleSkill(sk.id)}
                          className="mt-1 h-4 w-4 accent-[#262621]"
                        />
                        <div>
                          <p className="text-sm font-bold text-ink">{sk.name}</p>
                          <p className="mt-0.5 text-xs text-muted">{sk.description}</p>
                        </div>
                      </label>
                    </div>

                    {enabled && (
                      <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-line/70 pl-7 pt-3">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-bold text-muted">Proficiency:</span>
                          {[1, 2, 3, 4, 5].map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => updateSkillField(sk.id, { proficiency: lvl })}
                              aria-label={`Proficiency level ${lvl}`}
                              className={`h-9 w-9 rounded-full text-xs font-bold transition-colors ${
                                state.proficiency === lvl
                                  ? 'bg-ink text-cream'
                                  : 'border border-line bg-white text-muted hover:text-ink'
                              }`}
                            >
                              {lvl}
                            </button>
                          ))}
                        </div>

                        <label className="flex cursor-pointer items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-bold text-ink">
                          <input
                            type="checkbox"
                            checked={state.isLearningGoal}
                            onChange={(e) =>
                              updateSkillField(sk.id, {
                                isLearningGoal: e.target.checked,
                                proficiency: e.target.checked ? Math.min(state.proficiency, 2) : state.proficiency,
                              })
                            }
                            className="h-3.5 w-3.5 accent-[#e96850]"
                          />
                          Want to learn
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

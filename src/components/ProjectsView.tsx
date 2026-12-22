import { FormEvent, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Flag,
  Plus,
  Rocket,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { apiRequest, getInitials, toneClass } from '@/lib/api';
import { useModalBehavior } from '@/lib/useModalBehavior';
import type {
  CollaborationRequest,
  ProjectItem,
  SkillField,
  SuggestedTeammate,
  UserProfile,
} from '@/types';

interface ProjectsViewProps {
  currentUser: UserProfile;
  fields: SkillField[];
  onReport: (targetType: 'project', targetId: string, label: string) => void;
}

export function ProjectsView({ currentUser, fields, onReport }: ProjectsViewProps) {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [incoming, setIncoming] = useState<CollaborationRequest[]>([]);
  const [outgoing, setOutgoing] = useState<CollaborationRequest[]>([]);
  const [fieldFilter, setFieldFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Create project modal
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [fieldId, setFieldId] = useState(fields[0]?.id || 'field-cybersecurity');
  const [stage, setStage] = useState<'idea' | 'prototype' | 'mvp' | 'launched'>('idea');
  const [lookingForRole, setLookingForRole] = useState('');
  const [commitmentHours, setCommitmentHours] = useState(10);
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);

  // Suggested teammates drawer/modal
  const [suggestProject, setSuggestProject] = useState<ProjectItem | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestedTeammate[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  // Apply modal
  const [applyProject, setApplyProject] = useState<ProjectItem | null>(null);
  const [pitchMessage, setPitchMessage] = useState('');

  useModalBehavior(Boolean(showCreate || suggestProject || applyProject), () => {
    setShowCreate(false);
    setSuggestProject(null);
    setApplyProject(null);
  });

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = fieldFilter ? `?fieldId=${encodeURIComponent(fieldFilter)}` : '';
      const [projRes, reqRes] = await Promise.all([
        apiRequest<{ projects: ProjectItem[] }>(`/api/projects${qs}`),
        apiRequest<{ incoming: CollaborationRequest[]; outgoing: CollaborationRequest[] }>(
          '/api/collaboration-requests',
        ),
      ]);
      setProjects(projRes.projects);
      setIncoming(reqRes.incoming);
      setOutgoing(reqRes.outgoing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load co-founder board.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldFilter]);

  const toggleSkillSelection = (skillId: string) => {
    setSelectedSkills((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId].slice(0, 8),
    );
  };

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          title,
          tagline,
          description,
          fieldId,
          stage,
          lookingForRole,
          requiredSubSkills: selectedSkills,
          commitmentHours,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setTagline('');
      setDescription('');
      setLookingForRole('');
      setSelectedSkills([]);
      setStatusMessage('Published your startup / project idea to the Co-Founder board.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project.');
    }
  };

  const openSuggestions = async (project: ProjectItem) => {
    setSuggestProject(project);
    setLoadingSuggestions(true);
    setSuggestions([]);
    try {
      const res = await apiRequest<{ suggestions: SuggestedTeammate[] }>(
        `/api/projects/${project.id}/suggested-teammates`,
      );
      setSuggestions(res.suggestions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch suggested teammates.');
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleInviteTeammate = async (projectId: string, candidate: SuggestedTeammate) => {
    try {
      await apiRequest(`/api/projects/${projectId}/requests`, {
        method: 'POST',
        body: JSON.stringify({
          recipientId: candidate.userId,
          direction: 'owner_to_candidate',
          pitchMessage: `Your strengths in ${candidate.matchedSubSkills
            .map((s) => s.subSkillName)
            .join(', ')} are a great fit for our project. Want to team up?`,
        }),
      });
      setStatusMessage(`Sent co-founder invite to ${candidate.displayName}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send invite.');
    }
  };

  const handleApply = async (e: FormEvent) => {
    e.preventDefault();
    if (!applyProject) return;
    try {
      await apiRequest(`/api/projects/${applyProject.id}/requests`, {
        method: 'POST',
        body: JSON.stringify({
          direction: 'applicant_to_owner',
          pitchMessage,
        }),
      });
      setStatusMessage(`Sent collaboration pitch to ${applyProject.creatorName}.`);
      setApplyProject(null);
      setPitchMessage('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit collaboration request.');
    }
  };

  const handleRespond = async (requestId: string, status: 'accepted' | 'declined') => {
    try {
      await apiRequest(`/api/collaboration-requests/${requestId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setStatusMessage(`Collaboration request ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update request.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-10 lg:px-10">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-coral">
            Co-Founder & Team Finder
          </p>
          <h1 className="font-display text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
            Turn proven trust into real ventures
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Post a startup or social-impact project, inspect AI-suggested complementary teammates
            ranked by skill coverage & trust score, and form teams.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={fieldFilter}
            onChange={(e) => setFieldFilter(e.target.value)}
            className="rounded-full border border-line bg-white px-4 py-2.5 text-xs font-bold outline-none"
          >
            <option value="">All fields</option>
            {fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-coral px-5 py-3 text-xs font-bold text-white shadow-[0_4px_0_#cc553f] transition-all hover:-translate-y-0.5"
          >
            <Plus size={15} /> Post project idea
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="mt-6 flex items-center justify-between rounded-2xl border border-lime-dark/25 bg-lime/40 px-4 py-3 text-xs font-bold text-ink">
          <span className="flex items-center gap-2">
            <Check size={15} /> {statusMessage}
          </span>
          <button type="button" onClick={() => setStatusMessage('')} className="text-muted">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-2xl border border-coral/30 bg-coral/10 px-4 py-3 text-xs font-bold text-coral">
          {error}
        </div>
      )}

      {/* Collaboration requests inbox/outbox */}
      {(incoming.length > 0 || outgoing.length > 0) && (
        <section className="mt-8 grid gap-4 lg:grid-cols-2">
          <div className="rounded-[24px] border border-line bg-white p-5 shadow-sm">
            <h2 className="font-display text-lg font-bold">Incoming requests ({incoming.length})</h2>
            <div className="mt-3 space-y-3">
              {incoming.length === 0 ? (
                <p className="text-xs text-muted">No incoming requests yet.</p>
              ) : (
                incoming.map((req) => (
                  <div key={req.id} className="rounded-2xl border border-line bg-cream/60 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-ink">
                        {req.senderName} → {req.projectTitle}
                      </p>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase text-ink">
                        {req.status}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-muted">{req.pitchMessage}</p>
                    {req.status === 'pending' && (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleRespond(req.id, 'accepted')}
                          className="rounded-full bg-ink px-4 py-1.5 text-xs font-bold text-cream"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespond(req.id, 'declined')}
                          className="rounded-full border border-line bg-white px-4 py-1.5 text-xs font-bold text-muted"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-[24px] border border-line bg-white p-5 shadow-sm">
            <h2 className="font-display text-lg font-bold">Sent requests ({outgoing.length})</h2>
            <div className="mt-3 space-y-3">
              {outgoing.length === 0 ? (
                <p className="text-xs text-muted">You haven’t sent any collaboration requests yet.</p>
              ) : (
                outgoing.map((req) => (
                  <div key={req.id} className="rounded-2xl border border-line bg-cream/60 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-ink">
                        {req.projectTitle} (to {req.recipientName})
                      </p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          req.status === 'accepted'
                            ? 'bg-lime text-ink'
                            : req.status === 'declined'
                              ? 'bg-coral/20 text-coral'
                              : 'bg-white text-muted'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-muted">{req.pitchMessage}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {/* Project Ideas */}
      {loading ? (
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-60 animate-pulse rounded-[26px] border border-line bg-white/70" />
          ))}
        </div>
      ) : (
        <div className="mt-8 grid gap-5 lg:grid-cols-2">
          {projects.map((p) => {
            const isOwner = p.creatorId === currentUser.id;
            return (
              <article
                key={p.id}
                className="flex flex-col justify-between rounded-[26px] border border-line bg-white p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-card"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-blue/60 px-3 py-1 text-[11px] font-bold text-ink">
                        {p.fieldName}
                      </span>
                      <span className="rounded-full bg-lime px-3 py-1 text-[11px] font-bold uppercase text-ink">
                        {p.stage}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onReport('project', p.id, p.title)}
                      className="text-muted hover:text-coral"
                      aria-label="Report project"
                    >
                      <Flag size={14} />
                    </button>
                  </div>

                  <h3 className="mt-3 font-display text-2xl font-bold tracking-tight">{p.title}</h3>
                  <p className="mt-1 text-sm font-semibold text-coral">{p.tagline}</p>
                  <p className="mt-3 text-xs leading-5 text-muted">{p.description}</p>

                  <div className="mt-4 rounded-2xl bg-cream p-3.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      Seeking: <span className="text-ink">{p.lookingForRole}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {p.requiredSubSkills.map((sk) => (
                        <span
                          key={sk.id}
                          className="rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-ink"
                        >
                          {sk.name}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`grid h-8 w-8 place-items-center rounded-full text-[11px] font-bold text-ink ${toneClass(
                        p.creatorTone,
                      )}`}
                    >
                      {getInitials(p.creatorName)}
                    </span>
                    <div className="text-xs">
                      <p className="font-bold text-ink">{p.creatorName}</p>
                      <p className="flex items-center gap-2 text-[11px] text-muted">
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck size={11} className="text-lime-dark" /> Trust{' '}
                          {p.creatorTrustScore}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock size={11} /> {p.commitmentHours}h/wk
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openSuggestions(p)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-cream px-3.5 py-2 text-xs font-bold text-ink hover:bg-lime/50"
                    >
                      <Sparkles size={13} className="text-coral" /> Suggested teammates
                    </button>
                    {!isOwner && (
                      <button
                        type="button"
                        onClick={() => setApplyProject(p)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold text-cream"
                      >
                        <Rocket size={13} /> Collaborate
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create Project Modal */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Post project or startup idea"
        >
          <div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[28px] border border-line bg-cream p-6 shadow-card">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              aria-label="Close post project modal"
              className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-muted hover:text-ink"
            >
              <X size={15} />
            </button>
            <h3 className="font-display text-2xl font-bold">Post project or startup idea</h3>
            <form onSubmit={handleCreateProject} className="mt-4 space-y-3">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Project name"
                className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
              />
              <input
                type="text"
                required
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="One-line pitch"
                className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
              />
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What impact are you building, and what problem does it solve?"
                className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
              />
              <div className="grid gap-3 sm:grid-cols-3">
                <select
                  value={fieldId}
                  onChange={(e) => setFieldId(e.target.value)}
                  className="rounded-2xl border border-line bg-white px-3 py-2.5 text-xs font-bold outline-none"
                >
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <select
                  value={stage}
                  onChange={(e) =>
                    setStage(e.target.value as 'idea' | 'prototype' | 'mvp' | 'launched')
                  }
                  className="rounded-2xl border border-line bg-white px-3 py-2.5 text-xs font-bold outline-none"
                >
                  <option value="idea">Stage: Idea</option>
                  <option value="prototype">Stage: Prototype</option>
                  <option value="mvp">Stage: MVP</option>
                  <option value="launched">Stage: Launched</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={80}
                  value={commitmentHours}
                  onChange={(e) => setCommitmentHours(Number(e.target.value))}
                  placeholder="Hours/wk"
                  className="rounded-2xl border border-line bg-white px-3 py-2.5 text-xs font-bold outline-none"
                />
              </div>
              <input
                type="text"
                required
                value={lookingForRole}
                onChange={(e) => setLookingForRole(e.target.value)}
                placeholder="Role needed (e.g. Cryptography Co-Founder)"
                className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
              />
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
                  Required sub-skills ({selectedSkills.length} selected)
                </p>
                <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-2xl border border-line bg-white p-3">
                  {fields.flatMap((f) =>
                    f.subSkills.map((sk) => {
                      const active = selectedSkills.includes(sk.id);
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() => toggleSkillSelection(sk.id)}
                          className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                            active
                              ? 'bg-coral text-white'
                              : 'bg-cream text-muted hover:text-ink'
                          }`}
                        >
                          {sk.name}
                        </button>
                      );
                    }),
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={selectedSkills.length === 0}
                  className="rounded-full bg-coral px-5 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  Publish project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Suggested Teammates Modal */}
      {suggestProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Suggested teammates for ${suggestProject.title}`}
        >
          <div className="relative max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-[28px] border border-line bg-cream p-6 shadow-card">
            <button
              type="button"
              onClick={() => setSuggestProject(null)}
              aria-label="Close suggested teammates modal"
              className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-muted hover:text-ink"
            >
              <X size={15} />
            </button>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">
              AI Co-Founder Suggestions
            </p>
            <h3 className="mt-1 font-display text-xl font-bold">{suggestProject.title}</h3>
            <p className="mt-1 text-xs text-muted">
              Ranked by required sub-skill coverage, community trust score, and weekly availability.
            </p>

            <div className="mt-4 space-y-3">
              {loadingSuggestions ? (
                <div className="h-32 animate-pulse rounded-2xl bg-white" />
              ) : suggestions.length === 0 ? (
                <p className="rounded-2xl bg-white p-6 text-center text-xs text-muted">
                  No matching teammates found yet.
                </p>
              ) : (
                suggestions.map((s) => (
                  <div
                    key={s.userId}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-white p-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-xs font-bold text-ink ${toneClass(
                          s.avatarTone,
                        )}`}
                      >
                        {getInitials(s.displayName)}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-ink">{s.displayName}</p>
                          <span className="rounded-full bg-lime px-2 py-0.5 text-[10px] font-bold text-ink">
                            {s.fitScore}% fit
                          </span>
                        </div>
                        <p className="text-xs text-muted">{s.reason}</p>
                      </div>
                    </div>

                    {suggestProject.creatorId === currentUser.id && (
                      <button
                        type="button"
                        onClick={() => handleInviteTeammate(suggestProject.id, s)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-ink px-4 py-2 text-xs font-bold text-cream"
                      >
                        <UserCheck size={13} /> Invite
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Apply to Collaborate Modal */}
      {applyProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Collaborate on ${applyProject.title}`}
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[26px] border border-line bg-cream p-6 shadow-card">
            <h3 className="font-display text-xl font-bold">Collaborate on {applyProject.title}</h3>
            <p className="mt-1 text-xs text-muted">
              Introduce your complementary strengths to {applyProject.creatorName}.
            </p>
            <form onSubmit={handleApply} className="mt-4 space-y-3">
              <textarea
                rows={4}
                required
                value={pitchMessage}
                onChange={(e) => setPitchMessage(e.target.value)}
                placeholder="Share what you bring to this role and how many hours/week you can commit…"
                className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setApplyProject(null)}
                  className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-coral px-5 py-2 text-xs font-bold text-white"
                >
                  Send pitch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Award,
  BookOpen,
  FileUp,
  Flag,
  Link as LinkIcon,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { apiRequest, getAccessToken, getInitials, toneClass } from '@/lib/api';
import { useModalBehavior } from '@/lib/useModalBehavior';
import type {
  CommunityMember,
  CommunityMessage,
  CommunityResource,
  CommunitySummary,
  SkillField,
  UserProfile,
} from '@/types';

interface CommunitiesViewProps {
  currentUser: UserProfile;
  fields: SkillField[];
  onReport: (
    targetType: 'message' | 'resource' | 'community' | 'user',
    targetId: string,
    label: string,
  ) => void;
}

export function CommunitiesView({ currentUser, fields, onReport }: CommunitiesViewProps) {
  const [communities, setCommunities] = useState<CommunitySummary[]>([]);
  const [fieldFilter, setFieldFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeCommunity, setActiveCommunity] = useState<CommunitySummary | null>(null);
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [resources, setResources] = useState<CommunityResource[]>([]);
  const [workspaceTab, setWorkspaceTab] = useState<'chat' | 'resources' | 'members'>('chat');
  const [wsConnected, setWsConnected] = useState(false);

  // Create community modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newFieldId, setNewFieldId] = useState(fields[0]?.id || 'field-cybersecurity');
  const [newTopic, setNewTopic] = useState('');
  const [newLearningGoal, setNewLearningGoal] = useState('');
  const [newMaxMembers, setNewMaxMembers] = useState(10);

  // Message composer
  const [chatText, setChatText] = useState('');
  const [threadTitle, setThreadTitle] = useState('');
  const [showThreadTitleInput, setShowThreadTitleInput] = useState(false);
  const [replyTarget, setReplyTarget] = useState<CommunityMessage | null>(null);

  // Resource modal & filter
  const [tagFilter, setTagFilter] = useState('');
  const [sortBy, setSortBy] = useState<'upvotes' | 'newest'>('upvotes');
  const [showResourceModal, setShowResourceModal] = useState(false);
  const [resTitle, setResTitle] = useState('');
  const [resType, setResType] = useState<'link' | 'note' | 'file'>('link');
  const [resUrl, setResUrl] = useState('');
  const [resContent, setResContent] = useState('');
  const [resTags, setResTags] = useState('');
  const [resFile, setResFile] = useState<File | null>(null);
  const [resourceSubmitting, setResourceSubmitting] = useState(false);

  // Endorse modal inside community
  const [endorseMember, setEndorseMember] = useState<CommunityMember | null>(null);
  const [endorseSkillId, setEndorseSkillId] = useState('');
  const [endorseType, setEndorseType] = useState<'taught_me' | 'pair_session' | 'code_review'>('taught_me');
  const [endorseNote, setEndorseNote] = useState('');
  const [statusBanner, setStatusBanner] = useState('');

  useModalBehavior(Boolean(showCreateModal || showResourceModal || endorseMember), () => {
    setShowCreateModal(false);
    setShowResourceModal(false);
    setEndorseMember(null);
  });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadDirectory = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (fieldFilter) qs.set('fieldId', fieldFilter);
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());
      const res = await apiRequest<{ communities: CommunitySummary[] }>(
        `/api/communities?${qs.toString()}`,
      );
      setCommunities(res.communities);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load micro-communities.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldFilter]);

  const loadWorkspace = async (communityId: string) => {
    setError('');
    try {
      const [detailRes, msgRes, resData] = await Promise.all([
        apiRequest<{ community: CommunitySummary; members: CommunityMember[] }>(
          `/api/communities/${communityId}`,
        ),
        apiRequest<{ messages: CommunityMessage[] }>(`/api/communities/${communityId}/messages`),
        apiRequest<{ resources: CommunityResource[] }>(
          `/api/communities/${communityId}/resources?sort=${sortBy}${
            tagFilter ? `&tag=${encodeURIComponent(tagFilter)}` : ''
          }`,
        ),
      ]);
      setActiveCommunity(detailRes.community);
      setMembers(detailRes.members);
      setMessages(msgRes.messages);
      setResources(resData.resources);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open micro-community.');
    }
  };

  useEffect(() => {
    if (!selectedId) return;
    loadWorkspace(selectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, sortBy, tagFilter]);

  // Real-time WebSocket subscription with polling fallback
  useEffect(() => {
    if (!selectedId) return;
    let closed = false;
    let ws: WebSocket | null = null;

    const token = getAccessToken();
    if (token) {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws?communityId=${encodeURIComponent(
        selectedId,
      )}&token=${encodeURIComponent(token)}`;
      try {
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          if (!closed) setWsConnected(true);
        };
        ws.onmessage = (evt) => {
          try {
            const data = JSON.parse(evt.data) as {
              type: string;
              payload?: CommunityMessage | CommunityResource;
            };
            if (data.type === 'message_created' && data.payload) {
              const incoming = data.payload as CommunityMessage;
              setMessages((prev) =>
                prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
              );
            } else if (data.type === 'resource_created' && data.payload) {
              const incomingRes = data.payload as CommunityResource;
              setResources((prev) =>
                prev.some((r) => r.id === incomingRes.id) ? prev : [incomingRes, ...prev],
              );
            } else if (data.type === 'member_joined') {
              loadWorkspace(selectedId);
            }
          } catch {
            // ignore malformed event
          }
        };
        ws.onclose = () => {
          if (!closed) setWsConnected(false);
        };
        ws.onerror = () => {
          if (!closed) setWsConnected(false);
        };
      } catch {
        setWsConnected(false);
      }
    }

    // Polling fallback every 5 seconds ensures messages sync even if WS proxies drop
    const poll = setInterval(async () => {
      if (closed) return;
      try {
        const msgRes = await apiRequest<{ messages: CommunityMessage[] }>(
          `/api/communities/${selectedId}/messages`,
        );
        setMessages(msgRes.messages);
      } catch {
        // silent background poll error
      }
    }, 5000);

    return () => {
      closed = true;
      clearInterval(poll);
      if (ws && ws.readyState <= WebSocket.OPEN) {
        ws.close();
      }
      setWsConnected(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const handleCreateCommunity = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiRequest<{ community: CommunitySummary }>('/api/communities', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          fieldId: newFieldId,
          topic: newTopic,
          learningGoal: newLearningGoal,
          maxMembers: newMaxMembers,
          visibility: 'public',
        }),
      });
      setShowCreateModal(false);
      setNewName('');
      setNewTopic('');
      setNewLearningGoal('');
      await loadDirectory();
      setSelectedId(res.community.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create micro-community.');
    }
  };

  const handleJoin = async (communityId: string) => {
    setError('');
    try {
      await apiRequest(`/api/communities/${communityId}/join`, { method: 'POST' });
      await loadDirectory();
      if (selectedId === communityId) {
        await loadWorkspace(communityId);
      } else {
        setSelectedId(communityId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join community.');
    }
  };

  const handleLeave = async (communityId: string) => {
    setError('');
    try {
      await apiRequest(`/api/communities/${communityId}/leave`, { method: 'POST' });
      await loadDirectory();
      await loadWorkspace(communityId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to leave community.');
    }
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId || !chatText.trim()) return;
    setError('');
    try {
      const res = await apiRequest<{ message: CommunityMessage }>(
        `/api/communities/${selectedId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            content: chatText.trim(),
            parentId: replyTarget ? replyTarget.id : null,
            threadTitle: !replyTarget && showThreadTitleInput && threadTitle.trim() ? threadTitle.trim() : null,
          }),
        },
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      setChatText('');
      setThreadTitle('');
      setShowThreadTitleInput(false);
      setReplyTarget(null);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    }
  };

  const handleCreateResource = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setError('');
    setResourceSubmitting(true);
    try {
      if (resType === 'file') {
        if (!resFile) {
          setError('Please pick a file to upload.');
          setResourceSubmitting(false);
          return;
        }
        const formData = new FormData();
        formData.append('title', resTitle);
        formData.append('resourceType', 'file');
        formData.append('tags', resTags);
        if (resContent) formData.append('content', resContent);
        formData.append('file', resFile);

        const res = await apiRequest<{ resource: CommunityResource }>(
          `/api/communities/${selectedId}/resources`,
          {
            method: 'POST',
            body: formData,
          },
        );
        setResources((prev) =>
          prev.some((r) => r.id === res.resource.id) ? prev : [res.resource, ...prev],
        );
      } else {
        const res = await apiRequest<{ resource: CommunityResource }>(
          `/api/communities/${selectedId}/resources`,
          {
            method: 'POST',
            body: JSON.stringify({
              title: resTitle,
              resourceType: resType,
              url: resType === 'link' ? resUrl : null,
              content: resContent || null,
              tags: resTags,
            }),
          },
        );
        setResources((prev) =>
          prev.some((r) => r.id === res.resource.id) ? prev : [res.resource, ...prev],
        );
      }

      setShowResourceModal(false);
      setResTitle('');
      setResUrl('');
      setResContent('');
      setResTags('');
      setResFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to share resource.');
    } finally {
      setResourceSubmitting(false);
    }
  };

  const handleToggleUpvote = async (resourceId: string) => {
    if (!selectedId) return;
    try {
      const res = await apiRequest<{ upvoteCount: number; upvotedByMe: boolean }>(
        `/api/communities/${selectedId}/resources/${resourceId}/upvote`,
        { method: 'POST' },
      );
      setResources((prev) =>
        prev.map((r) =>
          r.id === resourceId
            ? { ...r, upvoteCount: res.upvoteCount, upvotedByMe: res.upvotedByMe }
            : r,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update upvote.');
    }
  };

  const handleEndorseMember = async () => {
    if (!endorseMember || !endorseSkillId || !selectedId) return;
    try {
      await apiRequest('/api/endorsements', {
        method: 'POST',
        body: JSON.stringify({
          toUserId: endorseMember.userId,
          subSkillId: endorseSkillId,
          communityId: selectedId,
          interactionType: endorseType,
          note: endorseNote || 'Helpful peer mentoring inside our micro-community.',
        }),
      });
      setStatusBanner(`Endorsed ${endorseMember.displayName} and boosted their trust score!`);
      setEndorseMember(null);
      setEndorseNote('');
      await loadWorkspace(selectedId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record endorsement.');
    }
  };

  const { rootMessages, repliesByParent } = useMemo(() => {
    const roots: CommunityMessage[] = [];
    const byParent = new Map<string, CommunityMessage[]>();
    for (const msg of messages) {
      if (msg.parentId) {
        const list = byParent.get(msg.parentId) || [];
        list.push(msg);
        byParent.set(msg.parentId, list);
      } else {
        roots.push(msg);
      }
    }
    return { rootMessages: roots, repliesByParent: byParent };
  }, [messages]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const r of resources) {
      for (const t of r.tags) set.add(t);
    }
    return Array.from(set);
  }, [resources]);

  // Workspace view for a selected micro-community
  if (selectedId && activeCommunity) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-8 lg:px-10">
        <button
          type="button"
          onClick={() => {
            setSelectedId(null);
            setActiveCommunity(null);
          }}
          className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-cream"
        >
          <ArrowLeft size={14} /> All micro-communities
        </button>

        <div className="rounded-[28px] border border-line bg-white p-6 shadow-card">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-blue/60 px-3 py-1 text-[11px] font-bold text-ink">
                  {activeCommunity.fieldName}
                </span>
                <span className="rounded-full bg-cream px-3 py-1 text-[11px] font-bold text-muted">
                  {activeCommunity.memberCount}/{activeCommunity.maxMembers} members
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    wsConnected ? 'bg-lime text-ink' : 'bg-cream text-muted'
                  }`}
                >
                  <Wifi size={11} /> {wsConnected ? 'Live WS' : 'Sync polling'}
                </span>
              </div>
              <h1 className="mt-3 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                {activeCommunity.name}
              </h1>
              <p className="mt-1 text-sm text-muted">{activeCommunity.topic}</p>
              <p className="mt-3 inline-block rounded-2xl bg-cream px-4 py-2 text-xs font-semibold text-ink">
                <span className="font-bold text-coral">Shared learning goal:</span>{' '}
                {activeCommunity.learningGoal}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {activeCommunity.isMember ? (
                <button
                  type="button"
                  onClick={() => handleLeave(activeCommunity.id)}
                  className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-muted hover:border-coral hover:text-coral"
                >
                  Leave pod
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleJoin(activeCommunity.id)}
                  className="rounded-full bg-coral px-5 py-2.5 text-xs font-bold text-white shadow-[0_4px_0_#cc553f]"
                >
                  Join pod
                </button>
              )}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-4">
            <button
              type="button"
              onClick={() => setWorkspaceTab('chat')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                workspaceTab === 'chat'
                  ? 'bg-ink text-cream'
                  : 'border border-line bg-cream text-ink'
              }`}
            >
              <MessageSquare size={14} /> Chat & Threads ({messages.length})
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('resources')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                workspaceTab === 'resources'
                  ? 'bg-ink text-cream'
                  : 'border border-line bg-cream text-ink'
              }`}
            >
              <BookOpen size={14} /> Curated Resources ({resources.length})
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('members')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                workspaceTab === 'members'
                  ? 'bg-ink text-cream'
                  : 'border border-line bg-cream text-ink'
              }`}
            >
              <Users size={14} /> Members & Upskill ({members.length})
            </button>
          </div>
        </div>

        {statusBanner && (
          <div className="mt-4 rounded-2xl border border-lime-dark/25 bg-lime/40 px-4 py-3 text-xs font-bold text-ink">
            {statusBanner}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-2xl border border-coral/30 bg-coral/10 px-4 py-3 text-xs font-bold text-coral">
            {error}
          </div>
        )}

        {workspaceTab === 'chat' && (
          <div className="mt-6 rounded-[26px] border border-line bg-white p-5 shadow-sm sm:p-6">
            <div className="max-h-[480px] space-y-4 overflow-y-auto pr-1">
              {rootMessages.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted">
                  No messages yet. Start a thread or share what you are working on!
                </p>
              ) : (
                rootMessages.map((msg) => {
                  const replies = repliesByParent.get(msg.id) || [];
                  return (
                    <div key={msg.id} className="rounded-2xl border border-line bg-cream/60 p-4">
                      {msg.threadTitle && (
                        <div className="mb-2 inline-block rounded-full bg-lime px-3 py-0.5 text-[11px] font-bold text-ink">
                          Thread: {msg.threadTitle}
                        </div>
                      )}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold text-ink ${toneClass(
                              msg.authorTone,
                            )}`}
                          >
                            {getInitials(msg.authorName)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-ink">{msg.authorName}</p>
                            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-ink">
                              {msg.content}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {activeCommunity.isMember && (
                            <button
                              type="button"
                              onClick={() => setReplyTarget(msg)}
                              className="rounded-full border border-line bg-white px-3 py-1.5 text-[11px] font-bold text-muted hover:text-ink"
                            >
                              Reply
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onReport('message', msg.id, `message by ${msg.authorName}`)}
                            aria-label="Report message"
                            className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-white hover:text-coral"
                          >
                            <Flag size={13} />
                          </button>
                        </div>
                      </div>

                      {replies.length > 0 && (
                        <div className="ml-4 mt-3 space-y-2 border-l-2 border-line pl-3 sm:ml-8 sm:pl-4">
                          {replies.map((rep) => (
                            <div key={rep.id} className="rounded-xl bg-white p-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-xs font-bold text-ink">{rep.authorName}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onReport('message', rep.id, `reply by ${rep.authorName}`)
                                  }
                                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:bg-cream hover:text-coral"
                                  aria-label="Report reply"
                                >
                                  <Flag size={12} />
                                </button>
                              </div>
                              <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-ink">
                                {rep.content}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {activeCommunity.isMember ? (
              <form onSubmit={handleSendMessage} className="mt-5 border-t border-line pt-4">
                {replyTarget && (
                  <div className="mb-2 flex items-center justify-between rounded-xl bg-blue/40 px-3 py-2 text-xs">
                    <span>
                      Replying to <strong>{replyTarget.authorName}</strong>:{' '}
                      {replyTarget.content.slice(0, 60)}…
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTarget(null)}
                      className="font-bold text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {!replyTarget && (
                  <div className="mb-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowThreadTitleInput(!showThreadTitleInput)}
                      className="rounded-full border border-line bg-cream px-3 py-1 text-[11px] font-bold text-ink"
                    >
                      {showThreadTitleInput ? 'Hide thread title' : '+ Start named thread'}
                    </button>
                  </div>
                )}

                {showThreadTitleInput && !replyTarget && (
                  <input
                    type="text"
                    value={threadTitle}
                    onChange={(e) => setThreadTitle(e.target.value)}
                    placeholder="Discussion thread title (optional)…"
                    className="mb-2 w-full rounded-2xl border border-line bg-cream px-4 py-2.5 text-sm outline-none focus:border-ink"
                  />
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder={
                      replyTarget
                        ? 'Write a threaded reply…'
                        : 'Message the pod or ask a question…'
                    }
                    className="min-w-0 flex-1 rounded-full border border-line bg-cream px-5 py-3 text-sm outline-none focus:border-ink"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-full bg-coral px-5 py-3 text-xs font-bold text-white shadow-[0_3px_0_#cc553f]"
                  >
                    Send <Send size={14} />
                  </button>
                </div>
              </form>
            ) : (
              <p className="mt-4 rounded-2xl bg-cream p-4 text-center text-xs font-semibold text-muted">
                Join this micro-community to participate in live chat and discussion threads.
              </p>
            )}
          </div>
        )}

        {workspaceTab === 'resources' && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'upvotes' | 'newest')}
                  className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold outline-none"
                >
                  <option value="upvotes">Top upvoted</option>
                  <option value="newest">Newest first</option>
                </select>
                <select
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold outline-none"
                >
                  <option value="">All tags</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      #{t}
                    </option>
                  ))}
                </select>
              </div>

              {activeCommunity.isMember && (
                <button
                  type="button"
                  onClick={() => setShowResourceModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-coral px-5 py-2.5 text-xs font-bold text-white shadow-[0_4px_0_#cc553f]"
                >
                  <Plus size={14} /> Share resource
                </button>
              )}
            </div>

            {resources.length === 0 ? (
              <div className="rounded-[26px] border border-line bg-white p-8 text-center text-sm text-muted">
                No shared resources match this filter yet.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {resources.map((res) => (
                  <article
                    key={res.id}
                    className="flex flex-col justify-between rounded-[24px] border border-line bg-white p-5 shadow-sm"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                          {res.resourceType === 'link' ? (
                            <LinkIcon size={11} />
                          ) : res.resourceType === 'file' ? (
                            <FileUp size={11} />
                          ) : (
                            <BookOpen size={11} />
                          )}
                          {res.resourceType}
                        </span>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onReport('resource', res.id, res.title)}
                            className="text-muted hover:text-coral"
                            aria-label="Report resource"
                          >
                            <Flag size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleUpvote(res.id)}
                            disabled={!activeCommunity.isMember}
                            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
                              res.upvotedByMe
                                ? 'border-coral bg-coral text-white'
                                : 'border-line bg-cream text-ink hover:bg-lime/50'
                            }`}
                          >
                            <ArrowUp size={13} /> {res.upvoteCount}
                          </button>
                        </div>
                      </div>

                      <h3 className="mt-3 font-display text-lg font-bold text-ink">{res.title}</h3>
                      {res.content && (
                        <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-muted">
                          {res.content}
                        </p>
                      )}
                      {res.url && (
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-coral underline"
                        >
                          {res.fileName ? `Download ${res.fileName}` : 'Open reference link'}
                        </a>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                      <div className="flex flex-wrap gap-1">
                        {res.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-cream px-2.5 py-0.5 text-[10px] font-bold text-muted"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                      <span className="text-[11px] text-muted">by {res.authorName}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {workspaceTab === 'members' && (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {members.map((m) => (
              <div
                key={m.userId}
                className="flex flex-col justify-between rounded-[24px] border border-line bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-xs font-bold text-ink ${toneClass(
                          m.avatarTone,
                        )}`}
                      >
                        {getInitials(m.displayName)}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-base font-bold">{m.displayName}</h3>
                          <span className="rounded-full bg-lime px-2 py-0.5 text-[10px] font-bold uppercase text-ink">
                            {m.role}
                          </span>
                        </div>
                        <p className="text-xs text-muted">{m.headline}</p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-ink">
                      <ShieldCheck size={14} className="text-lime-dark" /> {m.trustScore}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {m.skills
                      .filter((s) => !s.isLearningGoal && s.proficiency >= 3)
                      .slice(0, 3)
                      .map((s) => (
                        <span
                          key={s.subSkillId}
                          className="rounded-full bg-blue/50 px-2.5 py-0.5 text-[11px] font-bold text-ink"
                        >
                          Strong: {s.subSkillName}
                        </span>
                      ))}
                    {m.skills
                      .filter((s) => s.isLearningGoal)
                      .slice(0, 2)
                      .map((s) => (
                        <span
                          key={s.subSkillId}
                          className="rounded-full bg-cream px-2.5 py-0.5 text-[11px] font-bold text-muted"
                        >
                          Learning: {s.subSkillName}
                        </span>
                      ))}
                  </div>
                </div>

                {m.userId !== currentUser.id && (
                  <div className="mt-4 flex justify-end gap-2 border-t border-line pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEndorseMember(m);
                        setEndorseSkillId(
                          m.skills[0]?.subSkillId || fields.flatMap((f) => f.subSkills)[0]?.id || '',
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-1.5 text-xs font-bold text-cream"
                    >
                      <Award size={13} /> Mark taught / endorse
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {showResourceModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Share curated resource"
          >
            <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[26px] border border-line bg-cream p-6 shadow-card">
              <button
                type="button"
                onClick={() => setShowResourceModal(false)}
                aria-label="Close share resource modal"
                className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-muted hover:text-ink"
              >
                <X size={15} />
              </button>
              <h3 className="font-display text-xl font-bold">Share curated resource</h3>
              <form onSubmit={handleCreateResource} className="mt-4 space-y-3">
                <div className="flex gap-2">
                  {(['link', 'note', 'file'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setResType(t)}
                      className={`flex-1 rounded-full py-2 text-xs font-bold capitalize ${
                        resType === t
                          ? 'bg-ink text-cream'
                          : 'border border-line bg-white text-muted'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  placeholder="Resource title"
                  className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                />
                {resType === 'link' && (
                  <input
                    type="url"
                    required
                    value={resUrl}
                    onChange={(e) => setResUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                  />
                )}
                {resType === 'file' && (
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,.json"
                    onChange={(e) => setResFile(e.target.files?.[0] || null)}
                    className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-xs"
                  />
                )}
                <textarea
                  rows={3}
                  required={resType === 'note'}
                  value={resContent}
                  onChange={(e) => setResContent(e.target.value)}
                  placeholder={
                    resType === 'note'
                      ? 'Write study notes or checklist…'
                      : 'Short summary why this resource helps…'
                  }
                  className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                />
                <input
                  type="text"
                  value={resTags}
                  onChange={(e) => setResTags(e.target.value)}
                  placeholder="Tags (comma-separated, e.g. tls13, playbook)"
                  className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                />
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowResourceModal(false)}
                    className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-muted"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resourceSubmitting}
                    className="rounded-full bg-coral px-5 py-2 text-xs font-bold text-white"
                  >
                    {resourceSubmitting ? 'Uploading…' : 'Publish resource'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {endorseMember && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={`Endorse ${endorseMember.displayName}`}
          >
            <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[26px] border border-line bg-cream p-6 shadow-card">
              <h3 className="font-display text-xl font-bold">
                Endorse {endorseMember.displayName}
              </h3>
              <div className="mt-4 space-y-3">
                <select
                  value={endorseType}
                  onChange={(e) =>
                    setEndorseType(e.target.value as 'taught_me' | 'pair_session' | 'code_review')
                  }
                  className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                >
                  <option value="taught_me">Taught me something new (+6 trust)</option>
                  <option value="pair_session">Helpful pairing session (+5 trust)</option>
                  <option value="code_review">Thorough code/design review (+4 trust)</option>
                </select>
                <select
                  value={endorseSkillId}
                  onChange={(e) => setEndorseSkillId(e.target.value)}
                  className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                >
                  {fields.flatMap((f) =>
                    f.subSkills.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    )),
                  )}
                </select>
                <textarea
                  rows={3}
                  value={endorseNote}
                  onChange={(e) => setEndorseNote(e.target.value)}
                  placeholder="Share a quick thank-you note…"
                  className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                />
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEndorseMember(null)}
                  className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleEndorseMember}
                  className="rounded-full bg-coral px-5 py-2 text-xs font-bold text-white"
                >
                  Confirm endorsement
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Directory view of micro-communities
  return (
    <div className="mx-auto max-w-7xl px-6 py-10 lg:px-10">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-coral">
            Focused Micro-Communities
          </p>
          <h1 className="font-display text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
            Small pods built for deep exchange
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Capped learning pods where complementary peers chat live, curate study material, and
            track real upskilling milestones.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-coral px-5 py-3 text-xs font-bold text-white shadow-[0_4px_0_#cc553f] transition-all hover:-translate-y-0.5"
        >
          <Plus size={15} /> Create micro-community
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadDirectory();
          }}
          className="flex flex-1 gap-2 sm:max-w-sm"
        >
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search topics or learning goals…"
            className="min-w-0 flex-1 rounded-full border border-line bg-white px-4 py-2 text-xs outline-none focus:border-ink"
          />
          <button
            type="submit"
            className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-ink"
          >
            Search
          </button>
        </form>

        <select
          value={fieldFilter}
          onChange={(e) => setFieldFilter(e.target.value)}
          className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold outline-none"
        >
          <option value="">All fields</option>
          {fields.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="mt-5 rounded-2xl border border-coral/30 bg-coral/10 px-4 py-3 text-xs font-bold text-coral">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-52 animate-pulse rounded-[26px] border border-line bg-white/70" />
          ))}
        </div>
      ) : communities.length === 0 ? (
        <div className="mt-8 rounded-[26px] border border-line bg-white p-10 text-center text-sm text-muted">
          No micro-communities found. Create the first pod for your learning goal!
        </div>
      ) : (
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          {communities.map((c) => (
            <article
              key={c.id}
              className="flex flex-col justify-between rounded-[26px] border border-line bg-white p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-card"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-blue/60 px-3 py-1 text-[11px] font-bold text-ink">
                    {c.fieldName}
                  </span>
                  <span className="text-xs font-bold text-muted">
                    {c.memberCount}/{c.maxMembers} seats
                  </span>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold tracking-tight">{c.name}</h3>
                <p className="mt-1 text-xs text-muted">{c.topic}</p>
                <div className="mt-4 rounded-2xl bg-cream px-4 py-3 text-xs leading-5 text-ink">
                  <span className="font-bold text-coral">Goal: </span>
                  {c.learningGoal}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-line pt-4">
                <button
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className="text-xs font-bold text-ink underline-offset-4 hover:text-coral hover:underline"
                >
                  Open workspace →
                </button>
                {c.isMember ? (
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className="rounded-full bg-lime px-4 py-1.5 text-xs font-bold text-ink"
                  >
                    Joined ({c.myRole})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleJoin(c.id)}
                    disabled={c.memberCount >= c.maxMembers}
                    className="rounded-full bg-ink px-4 py-1.5 text-xs font-bold text-cream disabled:opacity-40"
                  >
                    {c.memberCount >= c.maxMembers ? 'Pod full' : 'Join pod'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Start a micro-community"
        >
          <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[26px] border border-line bg-cream p-6 shadow-card">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              aria-label="Close create community modal"
              className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-muted hover:text-ink"
            >
              <X size={15} />
            </button>
            <h3 className="font-display text-xl font-bold">Start a micro-community</h3>
            <form onSubmit={handleCreateCommunity} className="mt-4 space-y-3">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Pod name (e.g. Zero-Knowledge Threat Lab)"
                className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={newFieldId}
                  onChange={(e) => setNewFieldId(e.target.value)}
                  className="rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                >
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={2}
                  max={50}
                  value={newMaxMembers}
                  onChange={(e) => setNewMaxMembers(Number(e.target.value))}
                  placeholder="Max members"
                  className="rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
                />
              </div>
              <input
                type="text"
                required
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                placeholder="Core topic (e.g. Pairing network defense with cryptography)"
                className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
              />
              <textarea
                rows={3}
                required
                value={newLearningGoal}
                onChange={(e) => setNewLearningGoal(e.target.value)}
                placeholder="Shared 4-week learning goal…"
                className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-coral px-5 py-2 text-xs font-bold text-white"
                >
                  Create pod
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

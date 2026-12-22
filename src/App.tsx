import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BookOpen,
  Check,
  ChevronDown,
  Compass,
  Github,
  GraduationCap,
  LogOut,
  Menu,
  MessageCircle,
  Network,
  Play,
  Rocket,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { AdminModerationView } from '@/components/AdminModerationView';
import { AuthModal } from '@/components/AuthModal';
import { CommunitiesView } from '@/components/CommunitiesView';
import { MatchesView } from '@/components/MatchesView';
import { NotificationsSlideOver } from '@/components/NotificationsSlideOver';
import { ProfileSkillsView } from '@/components/ProfileSkillsView';
import { ProjectsView } from '@/components/ProjectsView';
import { ReportModal } from '@/components/ReportModal';
import { apiRequest, clearSessionTokens, getAccessToken, getInitials, toneClass } from '@/lib/api';
import { useModalBehavior } from '@/lib/useModalBehavior';
import type { NotificationItem, PublicStats, SkillField, UserProfile } from '@/types';

type AppTab = 'matches' | 'communities' | 'projects' | 'profile' | 'moderation';

const skillCards = [
  {
    icon: Compass,
    eyebrow: 'Discover',
    title: 'Find your next unlock',
    description:
      'Tell us what you know and what you want to learn next—our complementarity scorer pairs gaps with mentors.',
    color: 'coral',
    targetTab: 'matches' as AppTab,
  },
  {
    icon: MessageCircle,
    eyebrow: 'Connect',
    title: 'Join a focused pod',
    description:
      'Step into small micro-communities with live chat, threaded discussions, and curated resources.',
    color: 'blue',
    targetTab: 'communities' as AppTab,
  },
  {
    icon: Zap,
    eyebrow: 'Make progress',
    title: 'Co-found something real',
    description:
      'Earn peer “taught me” endorsements, build trust over time, and launch projects with complementary teammates.',
    color: 'lime',
    targetTab: 'projects' as AppTab,
  },
];

function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [joined, setJoined] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Live backend state
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [fields, setFields] = useState<SkillField[]>([]);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authBooting, setAuthBooting] = useState(true);

  // App navigation & modals
  const [activeTab, setActiveTab] = useState<AppTab>('matches');
  const [showLanding, setShowLanding] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup'>('login');
  const [heroSearchQuery, setHeroSearchQuery] = useState('');
  const [legalDialog, setLegalDialog] = useState<'privacy' | 'terms' | null>(null);
  const [notFoundPath, setNotFoundPath] = useState<string | null>(() => {
    const p = window.location.pathname;
    const valid = new Set(['/', '/matches', '/communities', '/projects', '/profile', '/moderation']);
    return valid.has(p) ? null : p;
  });

  useModalBehavior(Boolean(legalDialog), () => setLegalDialog(null));

  // Notifications & Reporting
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    targetType: 'user' | 'message' | 'resource' | 'project' | 'community';
    targetId: string;
    label: string;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState('');

  const loadNotifications = useCallback(async () => {
    if (!getAccessToken()) return;
    try {
      const res = await apiRequest<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/api/notifications',
      );
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    Promise.all([
      apiRequest<PublicStats>('/api/stats').catch(() => null),
      apiRequest<{ fields: SkillField[] }>('/api/taxonomy').catch(() => ({ fields: [] })),
    ]).then(([statsRes, taxRes]) => {
      if (statsRes) setStats(statsRes);
      if (taxRes) setFields(taxRes.fields);
      setStatsLoading(false);
    });

    if (getAccessToken()) {
      apiRequest<{ user: UserProfile }>('/api/auth/me')
        .then((res) => {
          setCurrentUser(res.user);
          setShowLanding(false);
          loadNotifications();
        })
        .catch(() => {
          clearSessionTokens();
        })
        .finally(() => setAuthBooting(false));
    } else {
      setAuthBooting(false);
    }
  }, [loadNotifications]);

  const handleWaitlistSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError('');
    setIsSubmitting(true);

    try {
      await apiRequest('/api/waitlist', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase(), source: 'landing_page' }),
      });
      setJoined(true);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'We couldn’t save that just yet. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearSessionTokens();
    setCurrentUser(null);
    setNotifications([]);
    setUnreadCount(0);
    setShowLanding(false);
  };

  const openAuth = (mode: 'login' | 'signup', targetTab?: AppTab) => {
    if (currentUser) {
      setShowLanding(false);
      if (targetTab) setActiveTab(targetTab);
      return;
    }
    if (targetTab) setActiveTab(targetTab);
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  };

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    setMenuOpen(false);
  };

  const showWorkspace = Boolean(currentUser && !showLanding);

  if (authBooting) {
    return (
      <div className="grid min-h-screen place-items-center bg-cream text-ink">
        <div className="flex items-center gap-3 rounded-full border border-line bg-white px-6 py-3 shadow-card">
          <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-ink text-cream">
            <Network size={16} />
          </span>
          <span className="font-display text-sm font-bold">Loading SkillHive…</span>
        </div>
      </div>
    );
  }

  if (notFoundPath) {
    return (
      <div className="grid min-h-screen place-items-center bg-cream px-6 text-ink">
        <div className="w-full max-w-md rounded-[28px] border border-line bg-white p-8 text-center shadow-card">
          <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-ink text-cream">
            <Network size={22} />
          </span>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-coral">404 • Not Found</p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">
            This node isn’t on the hive map
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted">
            We couldn’t find <code className="rounded bg-cream px-1.5 py-0.5 text-xs text-ink">{notFoundPath}</code>.
            Head back to the main workspace or landing page.
          </p>
          <button
            type="button"
            onClick={() => {
              window.history.pushState({}, '', '/');
              setNotFoundPath(null);
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-coral px-6 py-3 text-sm font-bold text-white shadow-[0_4px_0_#cc553f]"
          >
            Return to SkillHive <ArrowRight size={15} />
          </button>
        </div>
      </div>
    );
  }

  // Authenticated Application Workspace
  if (showWorkspace && currentUser) {
    const isAdminOrMod =
      !currentUser.isDemo && (currentUser.role === 'admin' || currentUser.role === 'moderator');

    return (
      <div className="min-h-screen overflow-x-clip bg-cream text-ink">
        <header className="sticky top-0 z-40 border-b border-line bg-cream/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-10">
            <div className="flex min-w-0 items-center gap-3 2xl:gap-5">
              <button
                type="button"
                onClick={() => setActiveTab('matches')}
                className="flex shrink-0 items-center gap-2.5"
              >
                <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-ink text-cream shadow-[0_4px_0_#d4cfc4]">
                  <Network size={19} strokeWidth={2.3} />
                </span>
                <span className="font-display text-xl font-bold tracking-tight">
                  SkillHive<span className="text-coral">.</span>
                </span>
              </button>

              <nav className="hidden items-center gap-0.5 xl:flex 2xl:gap-1" aria-label="Primary workspace navigation">
                {(
                  [
                    { id: 'matches', label: 'Discover Matches', icon: Sparkles },
                    { id: 'communities', label: 'Micro-Communities', icon: Users },
                    { id: 'projects', label: 'Co-Founders', icon: Rocket },
                    { id: 'profile', label: 'My Skills & Trust', icon: UserCheck },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-bold transition-colors 2xl:px-3.5 ${
                        active ? 'bg-ink text-cream' : 'text-muted hover:bg-white hover:text-ink'
                      }`}
                    >
                      <Icon size={14} /> {item.label}
                    </button>
                  );
                })}
                {isAdminOrMod && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('moderation')}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-bold transition-colors 2xl:px-3.5 ${
                      activeTab === 'moderation'
                        ? 'bg-coral text-white'
                        : 'text-muted hover:bg-white hover:text-ink'
                    }`}
                  >
                    <ShieldAlert size={14} /> Moderation
                  </button>
                )}
              </nav>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setShowLanding(true)}
                className="hidden shrink-0 whitespace-nowrap rounded-full border border-line bg-white px-3 py-2 text-xs font-bold text-muted hover:text-ink sm:inline-block"
              >
                Landing
              </button>

              <button
                type="button"
                onClick={() => {
                  loadNotifications();
                  setNotifOpen(true);
                }}
                aria-label="Open notifications"
                className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line bg-white text-ink hover:bg-lime/40"
              >
                <Bell size={16} />
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-[16px] place-items-center rounded-full bg-coral px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="hidden shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-line bg-white py-1.5 pl-1.5 pr-3 sm:flex"
              >
                <span
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold text-ink ${toneClass(
                    currentUser.avatarTone,
                  )}`}
                >
                  {getInitials(currentUser.displayName)}
                </span>
                <span className="max-w-[100px] truncate text-xs font-bold text-ink 2xl:max-w-[140px]">
                  {currentUser.displayName}
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-lime px-2 py-0.5 text-[10px] font-bold text-ink">
                  <ShieldCheck size={10} /> {currentUser.trustScore}
                </span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line bg-white text-muted hover:border-coral hover:text-coral"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>

          {/* Mobile & Tablet workspace nav (< 1280px) */}
          <div
            className="flex gap-2 overflow-x-auto border-t border-line px-4 py-2 sm:px-6 xl:hidden"
            role="navigation"
            aria-label="Mobile and tablet workspace navigation"
          >
            {(
              [
                { id: 'matches', label: 'Discover Matches' },
                { id: 'communities', label: 'Communities' },
                { id: 'projects', label: 'Co-Founders' },
                { id: 'profile', label: 'Skills & Trust' },
                ...(isAdminOrMod ? [{ id: 'moderation', label: 'Moderation' }] : []),
              ] as Array<{ id: AppTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-bold transition-colors ${
                  activeTab === tab.id ? 'bg-ink text-cream' : 'bg-white text-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </header>

        {currentUser.isDemo && (
          <div className="border-b border-line bg-lime/40">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-2.5 text-xs lg:px-10">
              <div className="flex items-center gap-2 font-semibold text-ink">
                <span className="rounded-full bg-ink px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cream">
                  Demo Account
                </span>
                <span>
                  Signed in as <strong>{currentUser.displayName}</strong> using seeded demo data. Feel
                  free to test matching, pods, endorsements, and co-founder requests.
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await handleLogout();
                  setAuthModalMode('signup');
                  setAuthModalOpen(true);
                }}
                className="font-bold text-coral underline underline-offset-4 hover:text-ink"
              >
                Switch or create real account →
              </button>
            </div>
          </div>
        )}

        {toastMessage && (
          <div className="mx-auto mt-4 max-w-7xl px-6 lg:px-10">
            <div className="flex items-center justify-between rounded-2xl border border-lime-dark/25 bg-lime/50 px-4 py-2.5 text-xs font-bold text-ink">
              <span>{toastMessage}</span>
              <button type="button" onClick={() => setToastMessage('')}>
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="pb-16">
          {activeTab === 'matches' && (
            <MatchesView
              currentUser={currentUser}
              fields={fields}
              onOpenSkills={() => setActiveTab('profile')}
              onReport={(targetType, targetId, label) =>
                setReportTarget({ targetType, targetId, label })
              }
            />
          )}
          {activeTab === 'communities' && (
            <CommunitiesView
              currentUser={currentUser}
              fields={fields}
              onReport={(targetType, targetId, label) =>
                setReportTarget({ targetType, targetId, label })
              }
            />
          )}
          {activeTab === 'projects' && (
            <ProjectsView
              currentUser={currentUser}
              fields={fields}
              onReport={(targetType, targetId, label) =>
                setReportTarget({ targetType, targetId, label })
              }
            />
          )}
          {activeTab === 'profile' && (
            <ProfileSkillsView
              currentUser={currentUser}
              fields={fields}
              onUserUpdated={(updated) => setCurrentUser(updated)}
            />
          )}
          {activeTab === 'moderation' && isAdminOrMod && <AdminModerationView />}
        </main>

        <NotificationsSlideOver
          open={notifOpen}
          notifications={notifications}
          onClose={() => setNotifOpen(false)}
          onRefresh={loadNotifications}
          onNavigateTab={(tab) => {
            if (tab === 'matches' || tab === 'communities' || tab === 'projects' || tab === 'profile') {
              setActiveTab(tab);
            }
          }}
        />

        <ReportModal
          target={reportTarget}
          onClose={() => setReportTarget(null)}
          onSubmitted={() => setToastMessage('Report submitted to community moderators.')}
        />
      </div>
    );
  }

  // Public Landing Page (wired to live backend data & interactive auth entrypoints)
  const featuredPeople = stats?.featuredPeople || [];
  const counts = stats?.counts;

  return (
    <div className="min-h-screen overflow-x-clip bg-cream text-ink">
      <div className="relative">
        <div className="hero-grid absolute inset-0 -z-10 opacity-70" />
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-6 sm:py-6 lg:px-10">
          <button
            className="flex items-center gap-2.5"
            onClick={() => scrollTo('top')}
            aria-label="Go to top"
          >
            <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-ink text-cream shadow-[0_5px_0_#d4cfc4]">
              <Network size={20} strokeWidth={2.3} />
            </span>
            <span className="font-display text-xl font-bold tracking-tight">
              SkillHive<span className="text-coral">.</span>
            </span>
          </button>

          <div className="hidden items-center gap-8 text-sm font-semibold text-muted md:flex">
            <button className="py-1.5 transition-colors hover:text-ink" onClick={() => scrollTo('how-it-works')}>
              How it works
            </button>
            <button className="py-1.5 transition-colors hover:text-ink" onClick={() => scrollTo('community')}>
              Community
            </button>
            <button className="py-1.5 transition-colors hover:text-ink" onClick={() => scrollTo('why-skillhive')}>
              Why SkillHive
            </button>
          </div>

          <div className="hidden items-center gap-3 md:flex">
            {currentUser ? (
              <button
                onClick={() => setShowLanding(false)}
                className="rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-cream shadow-[0_4px_0_#d4cfc4] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_0_#d4cfc4]"
              >
                Open workspace <ArrowRight className="ml-1 inline" size={15} />
              </button>
            ) : (
              <>
                <button
                  onClick={() => openAuth('login')}
                  className="rounded-full px-4 py-2.5 text-sm font-bold text-muted transition-colors hover:text-ink"
                >
                  Sign in
                </button>
                <button
                  onClick={() => openAuth('signup')}
                  className="rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-cream shadow-[0_4px_0_#d4cfc4] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_0_#d4cfc4]"
                >
                  Join the hive <ArrowRight className="ml-1 inline" size={15} />
                </button>
              </>
            )}
          </div>

          <button
            className="grid h-10 w-10 place-items-center rounded-full border border-line bg-white md:hidden"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle menu"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </nav>

        {menuOpen && (
          <div className="mx-5 rounded-2xl border border-line bg-white p-4 shadow-card sm:mx-6 md:hidden">
            <div className="flex flex-col gap-3 text-left text-sm font-semibold text-muted">
              <button className="py-1 text-left" onClick={() => scrollTo('how-it-works')}>How it works</button>
              <button className="py-1 text-left" onClick={() => scrollTo('community')}>Community</button>
              <button className="py-1 text-left" onClick={() => scrollTo('why-skillhive')}>Why SkillHive</button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  openAuth('login');
                }}
                className="py-1 text-left font-bold text-ink"
              >
                Sign in
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  openAuth('signup');
                }}
                className="mt-2 rounded-full bg-ink px-4 py-3 text-center text-cream"
              >
                Join the hive <ArrowRight className="ml-1 inline" size={15} />
              </button>
            </div>
          </div>
        )}

        <main id="top">
          <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-20 pt-10 sm:px-6 sm:pb-24 sm:pt-14 lg:grid-cols-[1.05fr_.95fr] lg:gap-14 lg:px-10 lg:pb-32 lg:pt-20">
            <div className="min-w-0 max-w-2xl">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-white/70 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-coral shadow-sm sm:mb-7">
                <Sparkles size={14} /> Connect • Upskill • Co-Found
              </div>
              <h1 className="font-display text-4xl font-bold leading-[1.04] tracking-[-0.05em] sm:text-6xl lg:text-[78px]">
                Your skills are better{' '}
                <span className="relative inline-block">
                  together
                  <span className="scribble absolute -bottom-3 left-0 h-3 w-full rounded-[50%] border-b-[3px] border-coral" />
                </span>
                .
              </h1>
              <p className="mt-6 max-w-lg text-base leading-7 text-muted sm:mt-7 sm:text-lg sm:leading-8">
                SkillHive pairs people in Cybersecurity, AI, and Systems who have{' '}
                <strong className="text-ink">complementary sub-skills</strong>—so network defenders
                learn cryptography, MLOps engineers pair with AI safety researchers, and trust turns
                into real co-founded teams.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:mt-9 sm:flex-row">
                <button
                  onClick={() => openAuth('login', 'matches')}
                  className="rounded-full bg-coral px-6 py-3.5 text-sm font-bold text-white shadow-[0_5px_0_#cc553f] transition-all hover:-translate-y-0.5 hover:shadow-[0_7px_0_#cc553f]"
                >
                  Find your people <ArrowRight className="ml-1 inline" size={16} />
                </button>
                <button
                  onClick={() => scrollTo('how-it-works')}
                  className="rounded-full border border-ink/20 bg-white/60 px-6 py-3.5 text-sm font-bold transition-colors hover:bg-white"
                >
                  <Play className="mr-1.5 inline fill-current" size={15} /> See how it works
                </button>
              </div>
              <div className="mt-9 flex flex-wrap items-center gap-3 text-sm text-muted sm:mt-10">
                <div className="flex shrink-0 -space-x-2">
                  {(featuredPeople.length > 0
                    ? featuredPeople
                    : [
                        { initials: 'AR', tone: 'peach' },
                        { initials: 'ER', tone: 'lavender' },
                        { initials: 'KT', tone: 'sky' },
                      ]
                  ).map((person, index) => (
                    <span
                      key={`${person.initials}-${index}`}
                      className={`grid h-8 w-8 place-items-center rounded-full border-2 border-cream text-[10px] font-bold text-ink ${toneClass(
                        person.tone,
                      )}`}
                    >
                      {person.initials}
                    </span>
                  ))}
                </div>
                <span className="min-w-0">
                  <strong className="text-ink">
                    {counts ? `${counts.members} active profiles` : 'Seeded community'}
                  </strong>{' '}
                  across {counts ? counts.subSkills : 20} structured sub-skills
                </span>
              </div>
            </div>

            <div className="relative mx-auto min-w-0 w-full max-w-[540px] lg:ml-auto">
              <div className="absolute -right-3 -top-8 hidden rotate-6 rounded-2xl border border-line bg-lime px-4 py-2 text-sm font-bold shadow-card sm:block">
                Make a match. Make a move.
              </div>
              <div className="relative rounded-[28px] border border-ink/10 bg-white p-4 shadow-[0_24px_70px_rgba(38,38,34,.12)] sm:rounded-[32px] sm:p-5">
                <div className="flex items-center justify-between gap-2 border-b border-line px-1 pb-4 sm:px-2">
                  <div className="flex min-w-0 items-center gap-2 text-xs font-bold sm:text-sm">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-coral" />
                    <span className="truncate">Discover your next connection</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAuth('login', 'matches')}
                    className="shrink-0 rounded-full bg-cream px-3 py-1.5 text-[11px] font-bold text-muted hover:text-ink"
                  >
                    Try demo
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    openAuth('login', 'matches');
                  }}
                  className="mt-4 flex items-center gap-2 rounded-2xl bg-cream px-3.5 py-2.5 sm:gap-3 sm:px-4 sm:py-3"
                >
                  <Search size={18} className="shrink-0 text-muted" />
                  <input
                    type="text"
                    value={heroSearchQuery}
                    onChange={(e) => setHeroSearchQuery(e.target.value)}
                    placeholder="What do you want to learn? (e.g. Cryptography, AI Evals)"
                    className="min-w-0 flex-1 bg-transparent py-1 text-sm text-ink outline-none placeholder:text-muted"
                  />
                  <button type="submit" className="shrink-0 px-2 py-1 text-xs font-bold text-coral">
                    Match →
                  </button>
                </form>

                <div className="mt-5 flex items-center justify-between px-1">
                  <span className="text-xs font-bold uppercase tracking-[0.12em] text-muted">
                    Top trusted peers
                  </span>
                  <button
                    type="button"
                    onClick={() => openAuth('login', 'matches')}
                    className="px-2 py-1 text-xs font-bold text-coral hover:underline"
                  >
                    See all <ArrowRight className="ml-1 inline" size={12} />
                  </button>
                </div>

                <div className="mt-3 space-y-3">
                  {statsLoading ? (
                    [1, 2, 3].map((n) => (
                      <div key={n} className="h-16 animate-pulse rounded-2xl bg-cream" />
                    ))
                  ) : featuredPeople.length === 0 ? (
                    <p className="rounded-2xl bg-cream p-4 text-xs text-muted">
                      Sign in or launch the backend seed to preview live complementary members.
                    </p>
                  ) : (
                    featuredPeople.map((person) => (
                      <div
                        key={person.id}
                        className="flex items-center gap-3 rounded-2xl border border-line p-3 transition-all hover:-translate-y-0.5 hover:shadow-card"
                      >
                        <div
                          className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-xs font-bold text-ink ${toneClass(
                            person.tone,
                          )}`}
                        >
                          {person.initials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-bold">{person.name}</p>
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-lime-dark" />
                          </div>
                          <p className="mt-0.5 truncate text-xs text-muted">{person.role}</p>
                        </div>
                        <div className="hidden gap-1.5 sm:flex">
                          {person.skills.map((skill) => (
                            <span
                              key={skill}
                              className="rounded-full bg-cream px-2 py-1 text-[10px] font-bold text-muted"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => openAuth('login', 'matches')}
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-cream transition-transform hover:scale-105"
                          aria-label={`Connect with ${person.name}`}
                        >
                          <ArrowRight size={15} />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openAuth('login', 'profile')}
                  className="mt-5 flex w-full items-center gap-3 rounded-2xl bg-blue px-4 py-3 text-left transition-opacity hover:opacity-90"
                >
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/70">
                    <Sparkles size={16} />
                  </div>
                  <p className="text-xs font-semibold leading-5 text-ink">
                    Your match quality goes up when you share what you’re working toward.
                  </p>
                  <ChevronDown className="ml-auto shrink-0 rotate-[-90deg]" size={16} />
                </button>
              </div>
              <div className="absolute -bottom-9 -left-5 hidden -rotate-6 items-center gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-sm font-bold shadow-card sm:flex">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-lime">
                  <Check size={15} />
                </span>{' '}
                Less scrolling. More doing.
              </div>
            </div>
          </section>
        </main>
      </div>

      <section id="why-skillhive" className="border-y border-line bg-white/55">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-6 py-7 lg:px-10">
          <p className="text-sm font-semibold text-muted">
            Built for complementary growth across Cybersecurity, AI & Systems
          </p>
          <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm font-bold text-ink/45">
            <span>LEARN OUT LOUD</span>
            <span>MAKE WITH OTHERS</span>
            <span>CO-FOUND WITH TRUST</span>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="mx-auto max-w-7xl px-6 py-24 lg:px-10 lg:py-32">
        <div className="max-w-xl">
          <p className="mb-4 text-xs font-bold uppercase tracking-[0.18em] text-coral">
            The SkillHive loop
          </p>
          <h2 className="font-display text-4xl font-bold leading-tight tracking-[-0.04em] sm:text-5xl">
            Small connections. <span className="text-muted">Big momentum.</span>
          </h2>
          <p className="mt-5 text-base leading-7 text-muted">
            The right peer can turn a stuck moment into a starting point—and a weekend collaboration
            into a trusted co-founder relationship.
          </p>
        </div>
        <div className="mt-14 grid gap-5 md:grid-cols-3">
          {skillCards.map((card, index) => {
            const Icon = card.icon;
            return (
              <article
                key={card.title}
                className="group relative rounded-[26px] border border-line bg-white p-7 shadow-sm transition-all hover:-translate-y-1 hover:shadow-card"
              >
                <span className="absolute right-6 top-6 font-display text-5xl font-bold text-ink/5">
                  0{index + 1}
                </span>
                <div
                  className={`mb-16 grid h-12 w-12 place-items-center rounded-2xl bg-${card.color}`}
                >
                  <Icon size={22} />
                </div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">
                  {card.eyebrow}
                </p>
                <h3 className="mt-2 font-display text-2xl font-bold tracking-tight">
                  {card.title}
                </h3>
                <p className="mt-3 text-sm leading-6 text-muted">{card.description}</p>
                <button
                  type="button"
                  onClick={() => openAuth('login', card.targetTab)}
                  className="mt-6 text-sm font-bold text-ink transition-colors group-hover:text-coral"
                >
                  Explore <ArrowRight className="ml-1 inline" size={15} />
                </button>
              </article>
            );
          })}
        </div>
      </section>

      <section id="community" className="bg-ink text-cream">
        <div className="mx-auto grid max-w-7xl items-center gap-14 px-6 py-24 lg:grid-cols-[.8fr_1.2fr] lg:px-10 lg:py-28">
          <div>
            <p className="mb-4 text-xs font-bold uppercase tracking-[0.18em] text-lime">
              Live Database Snapshot
            </p>
            <h2 className="font-display text-4xl font-bold leading-[1.05] tracking-[-0.04em] sm:text-5xl">
              Not a course.
              <br />
              Not a feed.
              <br />
              <span className="text-coral">A living network.</span>
            </h2>
            <p className="mt-6 max-w-sm text-base leading-7 text-cream/65">
              SkillHive is where your “I’ve always wanted to learn that” meets someone’s “I’d love
              to show you.”
            </p>
            <button
              onClick={() => openAuth('login', 'communities')}
              className="mt-8 rounded-full bg-cream px-6 py-3.5 text-sm font-bold text-ink transition-transform hover:-translate-y-0.5"
            >
              Meet the community <ArrowRight className="ml-1 inline" size={16} />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[26px] bg-[#353532] p-6 sm:translate-y-6">
              <Users className="mb-10 text-lime" size={25} />
              <p className="font-display text-4xl font-bold">
                {counts ? counts.members : '—'}
                <span className="text-coral">+</span>
              </p>
              <p className="mt-2 text-sm text-cream/55">active community profiles</p>
            </div>
            <div className="rounded-[26px] bg-coral p-6">
              <GraduationCap className="mb-10" size={25} />
              <p className="font-display text-4xl font-bold">{counts ? counts.subSkills : '—'}</p>
              <p className="mt-2 text-sm text-white/70">structured sub-skills</p>
            </div>
            <div className="rounded-[26px] bg-blue p-6 text-ink">
              <BookOpen className="mb-10" size={25} />
              <p className="font-display text-4xl font-bold">{counts ? counts.communities : '—'}</p>
              <p className="mt-2 text-sm text-ink/60">active micro-communities</p>
            </div>
            <div className="rounded-[26px] bg-[#353532] p-6 sm:translate-y-6">
              <Sparkles className="mb-10 text-coral" size={25} />
              <p className="font-display text-4xl font-bold">{counts ? counts.projects : '—'}</p>
              <p className="mt-2 text-sm text-cream/55">co-founder projects open</p>
            </div>
          </div>
        </div>
      </section>

      <section id="join" className="relative mx-auto max-w-7xl px-6 py-24 lg:px-10 lg:py-32">
        <div className="absolute left-1/2 top-20 -z-10 h-72 w-72 -translate-x-1/2 rounded-full bg-lime/40 blur-3xl" />
        <div className="mx-auto max-w-2xl text-center">
          <span className="mx-auto mb-6 grid h-14 w-14 place-items-center rounded-2xl bg-ink text-cream">
            <Network size={27} />
          </span>
          <h2 className="font-display text-4xl font-bold tracking-[-0.04em] sm:text-5xl">
            Bring your curiosity.
            <br />
            <span className="text-coral">We’ll bring the people.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-md text-base leading-7 text-muted">
            Sign up immediately to enter the hive—or drop your email below for cohort updates.
          </p>
          {joined ? (
            <div className="mx-auto mt-9 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-lime-dark/20 bg-lime/40 px-5 py-4 text-sm font-bold">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-lime-dark text-white">
                <Check size={15} />
              </span>{' '}
              You’re on the list. We’ll be in touch.
            </div>
          ) : (
            <form
              onSubmit={handleWaitlistSubmit}
              className="mx-auto mt-9 flex max-w-md flex-col gap-2 sm:flex-row"
            >
              <label className="sr-only" htmlFor="email">
                Email address
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Your email address"
                className="min-w-0 flex-1 rounded-full border border-line bg-white px-5 py-3.5 text-sm outline-none transition-shadow placeholder:text-muted/70 focus:border-ink focus:ring-4 focus:ring-ink/5"
              />
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-full bg-coral px-6 py-3.5 text-sm font-bold text-white shadow-[0_4px_0_#cc553f] transition-all hover:-translate-y-0.5 disabled:cursor-wait disabled:opacity-70"
              >
                {isSubmitting ? 'Joining…' : 'Get updates'}{' '}
                {!isSubmitting && <ArrowRight className="ml-1 inline" size={15} />}
              </button>
            </form>
          )}
          {submitError && (
            <p className="mx-auto mt-3 max-w-md text-sm font-semibold text-coral" role="alert">
              {submitError}
            </p>
          )}
          <div className="mt-6">
            <button
              type="button"
              onClick={() => openAuth('signup')}
              className="text-xs font-bold text-ink underline underline-offset-4 hover:text-coral"
            >
              Or create a full member account right now →
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between lg:px-10">
          <div className="flex items-center gap-2 font-display font-bold text-ink">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-cream">
              <Network size={15} />
            </span>{' '}
            SkillHive<span className="text-coral">.</span>
          </div>
          <p>Made for curious people, everywhere.</p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setLegalDialog('privacy')}
              className="transition-colors hover:text-ink"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => setLegalDialog('terms')}
              className="transition-colors hover:text-ink"
            >
              Terms
            </button>
            <a href="/api/docs" className="transition-colors hover:text-ink">
              API Docs
            </a>
            <a
              href="https://github.com"
              target="_blank"
              rel="noreferrer"
              aria-label="SkillHive on GitHub"
              className="transition-colors hover:text-ink"
            >
              <Github size={17} />
            </a>
          </div>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        fields={fields}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setAuthModalOpen(false);
          setShowLanding(false);
          loadNotifications();
        }}
      />

      {legalDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`${legalDialog} notice`}
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[26px] border border-line bg-cream p-6 shadow-card">
            <h3 className="font-display text-xl font-bold capitalize">{legalDialog} Notice</h3>
            <p className="mt-3 text-xs leading-6 text-muted">
              {legalDialog === 'privacy'
                ? 'SkillHive keeps email addresses private, hashes passwords with bcrypt, and shares only your chosen display name, skill ratings, and learning goals with matched peers.'
                : 'SkillHive is a peer learning and co-founder discovery community. Be constructive, credit resources accurately, and report unsafe or spam content through the moderation button.'}
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalDialog(null)}
                className="rounded-full bg-ink px-5 py-2.5 text-xs font-bold text-cream"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

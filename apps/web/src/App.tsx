import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AgentInsightsPanel } from './AgentInsightsPanel';
import {
  BookOpen,
  GraduationCap,
  BrainCircuit,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  CircleAlert,
  Gauge,
  Headphones,
  Languages,
  Menu,
  Moon,
  Sun,
  Mic,
  NotebookPen,
  Settings,
  Square,
  Target,
  X,
} from 'lucide-react';
import type {
  DailyStudyBrief,
  DashboardSnapshot,
  DiagnosticResultSnapshot,
  DiagnosticStartSnapshot,
  ErrorPatternSnapshot,
  PlanAllocation,
  ProfileUpdate,
  ProviderConfigInput,
  Skill,
  UpgradeSpeakingReply,
  VocabularyItemSnapshot,
  VocabularyReviewResult,
} from '@ielts/shared';
import { api, TutorPlanFailedError, type PlanTaskAction, type PlanWorkspaceTask, type TutorPlanRunStatus, useAppStore } from './store';
import { dailyGuidance } from './daily-guidance';
import MockPage from './MockPage';
import PracticePage from './PracticePage';
import ShadowingPage from './ShadowingPage';
import { EmptyState, ErrorState, Loading, PageHeader, practiceSkills, skillLabel, TutorChat } from './shared-ui';

const BandHistoryChart = lazy(async () => {
  const { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } = await import('recharts');
  return {
    default: function BandHistoryChart({ data }: { data: Array<{ date: string; band: number }> }) {
      return (
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data}>
            <XAxis dataKey="date" stroke="var(--chart-axis)" />
            <YAxis domain={[0, 9]} stroke="var(--chart-axis)" />
            <Tooltip />
            <Line type="monotone" dataKey="band" stroke="var(--chart-line)" strokeWidth={3} dot={{ r: 4, fill: 'var(--chart-dot)' }} />
          </LineChart>
        </ResponsiveContainer>
      );
    },
  };
});
const LessonPage = lazy(() => import('./LessonPage'));

const navItems = [
  { to: '/', label: 'Tổng quan', icon: Gauge },
  { to: '/learn', label: 'Học hôm nay', icon: BookOpen },
  { to: '/lessons', label: 'Lesson', icon: GraduationCap },
  { to: '/diagnostic', label: 'Diagnostic', icon: ClipboardCheck },
  { to: '/mock', label: 'Mock test', icon: ClipboardList },
  { to: '/practice', label: 'Luyện tập', icon: NotebookPen },
  { to: '/progress', label: 'Tiến độ', icon: ChartNoAxesCombined },
  { to: '/errors', label: 'Error notebook', icon: BrainCircuit },
  { to: '/vocabulary', label: 'Vocabulary', icon: Languages },
  { to: '/shadowing', label: 'Shadowing', icon: Headphones },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
];

const learningSteps = [
  { id: 'recall', label: 'Recall', description: 'Ôn nhanh kiến thức cũ' },
  { id: 'lesson', label: 'Lesson', description: 'Nắm kiến thức mới' },
  { id: 'guided', label: 'Guided practice', description: 'Luyện tập có hướng dẫn' },
  { id: 'independent', label: 'Independent practice', description: 'Tự luyện theo mục tiêu' },
  { id: 'assessment', label: 'Assessment', description: 'Đo mức độ tiến bộ' },
  { id: 'feedback', label: 'Feedback', description: 'Xem lỗi và cách sửa' },
] as const;

type LearningStepId = (typeof learningSteps)[number]['id'];

type DiagnosticSttPhase = 'idle' | 'permission' | 'recording' | 'transcribing' | 'error';

const defaultLearningSteps: LearningStepId[] = [
  'lesson',
  'guided',
  'independent',
  'assessment',
  'feedback',
];

function AgentRunPanel() {
  const [data, setData] = useState<{ items: Array<{ id: string; agentRole: string; provider: string; model: string; status: string; promptVersion: string; latencyMs: number; errorMessage: string | null; flags: { retried: boolean; fallback: boolean; schemaFailure: boolean }; createdAt: string }>; aggregates: { total: number; latency: { averageMs: number | null; p95Ms: number | null }; retries: { count: number }; fallbacks: { count: number }; schemaFailures: { count: number } } } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void Promise.all([fetch('/api/v1/agent-runs?pageSize=8').then((response) => response.json()), fetch('/api/v1/agent-runs/aggregates').then((response) => response.json())])
      .then(([runs, aggregates]) => setData({ items: runs.items ?? [], aggregates }))
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Không tải được AgentRun.'));
  }, []);
  return <section className="panel progress-report" aria-labelledby="agent-run-title">
    <div className="panel-heading"><div><span className="section-label">Agent observability</span><h2 id="agent-run-title">AgentRun + Provider</h2></div><span className="tag">SAFE SUMMARY</span></div>
    {error ? <p className="live-message" role="alert">{error}</p> : data ? <>
      <div className="progress-report-grid">
        <div className="progress-report-card"><span className="section-label">Runs</span><strong className="progress-report-number">{data.aggregates.total}</strong><p className="muted small">avg {data.aggregates.latency.averageMs ?? '—'} ms · p95 {data.aggregates.latency.p95Ms ?? '—'} ms</p></div>
        <div className="progress-report-card"><span className="section-label">Retries / fallback</span><strong className="progress-report-number">{data.aggregates.retries.count} / {data.aggregates.fallbacks.count}</strong><p className="muted small">Structured output failures: {data.aggregates.schemaFailures.count}</p></div>
      </div>
      {data.items.map((item) => <div className="recommendation-row" key={item.id}><strong>{item.agentRole} · {item.provider}/{item.model}</strong><p>{item.status} · {item.promptVersion} · {item.latencyMs} ms{item.flags.retried ? ' · retry' : ''}{item.flags.fallback ? ' · fallback' : ''}{item.flags.schemaFailure ? ' · schema fail' : ''}</p>{item.errorMessage && <small className="muted">{item.errorMessage}</small>}</div>)}
    </> : <Loading />}
  </section>;
}



function LearnerMemoryPanel() {
  const [items, setItems] = useState<Array<{ id: string; kind: string; content: string; active: boolean }>>([]);
  const [kind, setKind] = useState('LEARNER_FACT');
  const [content, setContent] = useState('');
  const [notice, setNotice] = useState('');
  async function load() { const response = await fetch('/api/v1/memory?limit=20'); const body = await response.json(); setItems(body.items ?? []); }
  useEffect(() => { void load().catch(() => setNotice('Không tải được learner memory.')); }, []);
  async function add() {
    if (!content.trim()) return;
    const response = await fetch('/api/v1/memory', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, content }) });
    if (!response.ok) { setNotice('Không lưu được learner memory.'); return; }
    setContent(''); setNotice('Đã lưu memory local.'); await load();
  }
  return <section className="panel form-panel" aria-labelledby="learner-memory-title">
    <h2 id="learner-memory-title" className="section-label">Learner memory</h2>
    <p className="muted small">Memory do người học xác nhận. Chưa gọi embedding; search lexical trước.</p>
    <div className="form-actions"><select value={kind} onChange={(event) => setKind(event.target.value)}><option>LEARNER_FACT</option><option>LEARNING_PREFERENCE</option><option>STRATEGY</option><option>LONG_TERM_OBSERVATION</option></select><input value={content} onChange={(event) => setContent(event.target.value)} placeholder="Ví dụ: học tốt hơn vào buổi sáng" /><button className="button button-secondary" type="button" onClick={() => void add()}>Thêm</button></div>
    {items.slice(0, 8).map((item) => <div className="recommendation-row" key={item.id}><strong>{item.kind}</strong><p>{item.content}</p></div>)}
    {notice && <p className="live-message" role="status">{notice}</p>}
  </section>;
}



function App() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const skipLinkRef = useRef<HTMLAnchorElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const dashboard = useAppStore((state) => state.dashboard);
  const provider = useAppStore((state) => state.provider);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  function updateTheme(value: 'light' | 'dark') {
    setTheme(value);
    if (value === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', value === 'dark' ? '#091522' : '#eff8fc');
    try {
      window.localStorage.setItem('ieos-theme', value);
    } catch {
      // Keep current-tab theme switching available when storage is unavailable.
    }
  }
  const location = useLocation();
  const currentPage = location.pathname === '/vocabulary/review'
    ? 'Vocabulary review'
    : [...navItems]
      .sort((left, right) => right.to.length - left.to.length)
      .find((item) => location.pathname === item.to || (item.to !== '/' && location.pathname.startsWith(`${item.to}/`)))?.label ?? 'Tổng quan';
  useEffect(() => setMobileOpen(false), [location.pathname]);
  useEffect(() => {
    const blocked = [skipLinkRef.current, mainRef.current, mobileNavRef.current];
    blocked.forEach((element) => {
      if (mobileOpen) {
        element?.setAttribute('inert', '');
        element?.setAttribute('aria-hidden', 'true');
      } else {
        element?.removeAttribute('inert');
        element?.removeAttribute('aria-hidden');
      }
    });
    if (!mobileOpen) {
      const restoreFocus = restoreFocusRef.current;
      restoreFocusRef.current = null;
      if (restoreFocus?.isConnected) restoreFocus.focus({ preventScroll: true });
      return;
    }
    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : mobileMenuRef.current;
    const drawer = drawerRef.current;
    if (!drawer) return;
    const getFocusable = () =>
      Array.from(
        drawer.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
    (getFocusable()[0] ?? drawer).focus({ preventScroll: true });
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = getFocusable();
      if (!focusable.length) {
        event.preventDefault();
        drawer.focus({ preventScroll: true });
        return;
      }
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (
        !drawer.contains(document.activeElement) ||
        (event.shiftKey && document.activeElement === first) ||
        (!event.shiftKey && document.activeElement === last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', trapFocus);
    return () => {
      document.removeEventListener('keydown', trapFocus);
      blocked.forEach((element) => {
        element?.removeAttribute('inert');
        element?.removeAttribute('aria-hidden');
      });
    };
  }, [mobileOpen]);
  useEffect(() => {
    document.getElementById('main-content')?.focus({ preventScroll: true });
  }, [location.pathname]);
  return (
    <div className="app-shell">
      <a ref={skipLinkRef} className="skip-link" href="#main-content">
        Bỏ qua đến nội dung
      </a>
      <button
        ref={mobileMenuRef}
        className="mobile-menu"
        aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
        aria-expanded={mobileOpen}
        aria-controls="primary-nav"
        onClick={() => setMobileOpen((open) => !open)}
      >
        {mobileOpen ? <X /> : <Menu />}
      </button>
      <aside
        ref={drawerRef}
        id="primary-nav"
        className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}
        role={mobileOpen ? 'dialog' : undefined}
        aria-modal={mobileOpen ? true : undefined}
        aria-label="Menu điều hướng"
        tabIndex={-1}
      >
        <div className="brand">
          <img className="brand-logo" src="/ielts-study-logo.png" alt="IELTS Study" />
        </div>
        <div className="sidebar-status">
          <span className="status-dot" /> Local mode <span className="mono">127.0.0.1</span>
        </div>
        <nav aria-label="Điều hướng chính">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="target-mini">
            <Target size={16} />
            <div>
              <span>Mục tiêu</span>
              <strong>Overall {dashboard?.profile.targetOverallBand.toFixed(1) ?? '7.0'}</strong>
            </div>
          </div>
          <span className="muted small">Academic · Vietnamese</span>
        </div>
      </aside>
      {mobileOpen && <div className="sidebar-scrim" aria-hidden="true" onClick={() => setMobileOpen(false)} />}
      <main ref={mainRef} id="main-content" tabIndex={-1} className="main-content">
        <header className="topbar">
          <div className="breadcrumb"><span className="topbar-kicker">STUDY OS</span><span className="breadcrumb-slash">/</span><strong>{currentPage}</strong></div>
          <div className="topbar-actions"><span className="provider-status"><span className="status-dot" /> {provider?.name ?? 'Local Mock'}</span><button className="topbar-theme-toggle" type="button" title={theme === 'dark' ? 'Bật giao diện sáng' : 'Bật giao diện tối'} aria-label={theme === 'dark' ? 'Bật giao diện sáng' : 'Bật giao diện tối'} aria-pressed={theme === 'dark'} onClick={() => updateTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}</button><NavLink className="topbar-settings" to="/settings" aria-label="Mở cài đặt"><Settings size={17} /></NavLink></div>
        </header>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/learn" element={<LearnPage />} />
          <Route path="/lessons" element={<Suspense fallback={<p role="status">Đang tải Lesson…</p>}><LessonPage /></Suspense>} />
          <Route path="/diagnostic" element={<DiagnosticPage />} />
          <Route path="/mock" element={<MockPage />} />
          <Route path="/practice" element={<PracticePage />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/errors" element={<ErrorsPage />} />
          <Route path="/vocabulary" element={<VocabularyPage />} />
          <Route path="/vocabulary/review" element={<VocabularyReviewPage />} />
          <Route path="/shadowing" element={<ShadowingPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
      <nav ref={mobileNavRef} className="mobile-bottom-nav" aria-label="Điều hướng nhanh">
        {navItems.filter((item) => ['/', '/learn', '/lessons', '/mock', '/practice'].includes(item.to)).map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}><Icon size={18} /><span>{label}</span></NavLink>)}
      </nav>
    </div>
  );
}



function DailyBriefCard() {
  const navigate = useNavigate();
  const [brief, setBrief] = useState<DailyStudyBrief | null>(null);
  useEffect(() => {
    let active = true;
    void api<{ dailyBrief?: DailyStudyBrief }>('/api/v1/plans/daily')
      .then((data) => {
        if (active && data.dailyBrief) setBrief(data.dailyBrief);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  if (!brief) return null;
  return (
    <section className="panel" aria-labelledby="daily-brief-title">
      <div className="panel-heading">
        <div>
          <span className="section-label">Daily study brief</span>
          <h2 id="daily-brief-title">Nhiệm vụ hôm nay</h2>
        </div>
        <div className="lesson-module-meta">
          {brief.weakestSkill && <span className="tag tag-amber">Yếu nhất: {skillLabel[brief.weakestSkill]}</span>}
          {brief.dueVocabCount > 0 && <span className="tag tag-green">{brief.dueVocabCount} từ đến hạn</span>}
          {brief.activeErrorsCount > 0 && <span className="tag tag-coral">{brief.activeErrorsCount} lỗi đang mở</span>}
        </div>
      </div>
      <p><strong>{brief.headline}</strong></p>
      <ul>
        {brief.actionSteps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
      {brief.dueVocabCount > 0 && (
        <div className="mock-actions">
          <button className="button button-primary" type="button" onClick={() => navigate('/vocabulary/review')}>
            Ôn Vocabulary SRS ({brief.dueVocabCount}) <ChevronRight size={16} />
          </button>
        </div>
      )}
    </section>
  );
}

function DashboardPage() {
  const { dashboard, loading, error, loadDashboard } = useAppStore();
  const navigate = useNavigate();
  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);
  if (loading && !dashboard) return <Loading />;
  if (error && !dashboard)
    return <ErrorState message={error} onRetry={() => void loadDashboard()} />;
  if (!dashboard) return null;
  const overall = dashboard.currentOverallBand;
  const bottleneck = [...dashboard.skills].sort(
    (a, b) => b.targetBand - b.estimatedBand - (a.targetBand - a.estimatedBand),
  )[0];
  const today = new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  return (
    <div className="page">
      <PageHeader
        eyebrow={today}
        title={`Chào ${dashboard.profile.displayName}`}
        description="Xem năng lực hiện tại, ưu tiên cần học và kế hoạch hôm nay trong một màn hình."
        action={
          <button className="button button-primary" onClick={() => navigate('/practice')}>
            <NotebookPen size={17} /> Bắt đầu viết <ChevronRight size={16} />
          </button>
        }
      />
      <DailyBriefCard />
      <section className="dashboard-grid" aria-label="Tóm tắt năng lực">
        <div className="hero-card">
          <div>
            <p className="eyebrow light">Mục tiêu Overall</p>
            <div className="hero-number">{dashboard.profile.targetOverallBand.toFixed(1)}</div>
            <p className="hero-note">Academic IELTS · Mục tiêu mặc định</p>
          </div>
          <div className="score-ring">
            <span>{overall.toFixed(1)}</span>
            <small>hiện tại</small>
          </div>
        </div>
        <div className="panel bottleneck">
          <div className="panel-heading">
            <span className="section-label">Nút thắt chính</span>
            <CircleAlert size={18} />
          </div>
          <h2>{bottleneck ? skillLabel[bottleneck.skill] : 'Chưa có dữ liệu'}</h2>
          <p>
            {bottleneck
              ? `Khoảng cách ${Math.max(0, bottleneck.targetBand - bottleneck.estimatedBand).toFixed(1)} band · độ tin cậy ${(bottleneck.confidence * 100).toFixed(0)}%.`
              : 'Hoàn thành phiên đầu tiên để tạo baseline.'}
          </p>
          <button className="text-button" onClick={() => navigate('/learn')}>
            Xem lý do và kế hoạch <ChevronRight size={15} />
          </button>
        </div>
        <div className="panel plan-card">
          <div className="panel-heading">
            <span className="section-label">Kế hoạch hôm nay</span>
            <PlanStatusTag status={planModeStatus(dashboard.plan?.mode)} />
          </div>
          {dashboard.plan?.allocations
            .slice(0, 3)
            .map((allocation) => <PlanRow key={allocation.skill} allocation={allocation} />) ?? (
            <EmptyState text="Chưa có kế hoạch." />
          )}
        </div>
      </section>
      <section className="section-block">
        <div className="section-title">
          <div>
            <p className="eyebrow">Skill state</p>
            <h2>6 tín hiệu cần theo dõi</h2>
          </div>
          <NavLink className="text-button" to="/progress">
            Mở báo cáo <ChevronRight size={15} />
          </NavLink>
        </div>
        <div className="skill-grid">
          {dashboard.skills.map((skill) => (
            <SkillCard key={skill.skill} skill={skill} />
          ))}
        </div>
      </section>
      <section className="lower-grid">
        <div className="panel">
          <div className="panel-heading">
            <span className="section-label">Error notebook</span>
            <NavLink className="text-button" to="/errors">
              Xem tất cả
            </NavLink>
          </div>
          {dashboard.activeErrors.length ? (
            dashboard.activeErrors.slice(0, 3).map((item) => <ErrorRow key={item.id} item={item} />)
          ) : (
            <EmptyState text="Chưa ghi nhận lỗi lặp lại." />
          )}
        </div>
        <div className="panel">
          <div className="panel-heading">
            <span className="section-label">Phiên gần đây</span>
          </div>
          {dashboard.recentSessions.length ? (
            dashboard.recentSessions.slice(0, 4).map((session) => (
              <div className="session-row" key={session.id}>
                <span className="session-icon">
                  <NotebookPen size={15} />
                </span>
                <div>
                  <strong>{skillLabel[session.skill]}</strong>
                  <p>{session.goal}</p>
                </div>
                <span
                  className={`tag ${session.status === 'COMPLETED' ? 'tag-green' : 'tag-amber'}`}
                >
                  {session.status === 'COMPLETED' ? 'Hoàn tất' : 'Đang chờ'}
                </span>
              </div>
            ))
          ) : (
            <EmptyState text="Chưa có phiên học." />
          )}
        </div>
      </section>
    </div>
  );
}

function SkillCard({ skill }: { skill: DashboardSnapshot['skills'][number] }) {
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.max(0, Math.min(1, skill.estimatedBand / 9));
  const dashOffset = circumference * (1 - ratio);
  return (
    <div className="skill-card">
      <div className="skill-card-head">
        <div className="skill-card-top">
          <span className={`skill-pip pip-${skill.skill.toLowerCase()}`} />
          <span>{skillLabel[skill.skill]}</span>
        </div>
        <div className="skill-ring">
          <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
            <circle className="skill-ring-track" cx="24" cy="24" r={radius} />
            <circle
              className="skill-ring-fill"
              cx="24"
              cy="24"
              r={radius}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <span className="skill-ring-value mono">{skill.estimatedBand.toFixed(1)}</span>
        </div>
      </div>
      <div className="progress-track">
        <span style={{ width: `${Math.min(100, (skill.estimatedBand / 9) * 100)}%` }} />
      </div>
      <div className="skill-meta">
        <span>Mục tiêu {skill.targetBand.toFixed(1)}</span>
        <span>{skill.estimatedBand >= skill.targetBand ? 'Đạt mục tiêu' : 'Đang tiến tới'}</span>
      </div>
    </div>
  );
}

function PlanRow({ allocation }: { allocation: PlanAllocation }) {
  return (
    <div className="plan-row">
      <span className="plan-time mono">{allocation.minutes}m</span>
      <div>
        <strong>{skillLabel[allocation.skill]}</strong>
        <p>{allocation.objective}</p>
        {allocation.lesson && <p className="plan-resource">Bài học: {allocation.lesson.title}</p>}
        {allocation.exercises?.length ? <p className="plan-resource">{allocation.exercises.length} bài tập có nguồn kiểm định</p> : null}
      </div>
    </div>
  );
}

function planModeStatus(mode: 'TUTOR' | 'DETERMINISTIC_FALLBACK' | undefined | null): TutorPlanRunStatus | null {
  return mode === 'TUTOR' ? 'TUTOR' : mode === 'DETERMINISTIC_FALLBACK' ? 'FALLBACK' : null;
}

export function tutorPlanStatusForError(error: unknown): TutorPlanRunStatus | null {
  return error instanceof TutorPlanFailedError ? 'FAILED' : null;
}

export function canRerunTutorJob(job: { status: TutorPlanRunStatus; canRerun: boolean }): boolean {
  return job.status === 'FAILED' && job.canRerun;
}

export { reconcileWritingDraftAck } from './PracticePage';

function PlanStatusTag({ status }: { status: TutorPlanRunStatus | null }) {
  if (!status) return <span className="tag">CHƯA CÓ TRẠNG THÁI</span>;
  const className = status === 'TUTOR' ? 'tag-green' : status === 'FALLBACK' || status === 'FAILED' ? 'tag-coral' : 'tag-amber';
  return <span className={`tag ${className}`}>{status}</span>;
}

export function planTasksFromAllocations(allocations: PlanAllocation[]): PlanWorkspaceTask[] {
  return allocations.flatMap((allocation) => allocation.taskId ? [{
    id: allocation.taskId,
    kind: allocation.lesson ? 'LESSON' as const : 'EXERCISE' as const,
    lessonId: allocation.lesson?.id,
    exerciseIds: allocation.exercises?.flatMap(({ id }) => id.trim() ? [id.trim()] : []) ?? [],
    skill: allocation.skill,
    title: allocation.objective,
    minutes: allocation.minutes,
    accuracy: allocation.taskAccuracy ?? null,
    status: allocation.taskStatus === 'ACTIVE' ? 'IN_PROGRESS' as const : allocation.taskStatus ?? null,
  }] : []);
}

function planTaskStatusLabel(status: PlanWorkspaceTask['status']): string {
  return status ? status : 'CHƯA ĐỒNG BỘ';
}

export function planTaskPath(task: PlanWorkspaceTask, sessionId: string): string {
  const roadmapLessonId = task.kind === 'LESSON' && task.lessonId && /^roadmap-s[123]-(listening|reading|writing|speaking|grammar|vocabulary)$/.test(task.lessonId)
    ? task.lessonId
    : null;
  const params = new URLSearchParams({ mode: 'independent', sessionId });
  if (roadmapLessonId) {
    params.set('lesson', roadmapLessonId);
    params.set('planLessonId', roadmapLessonId);
  } else {
    params.set('skill', task.skill);
  }
  for (const id of task.exerciseIds ?? []) params.append('exerciseId', id);
  return `${roadmapLessonId ? '/lessons' : '/practice'}?${params.toString()}`;
}

export function planTaskPathAfterStart(task: PlanWorkspaceTask, tasks: PlanWorkspaceTask[], sessionId: string): string {
  return planTaskPath(tasks.find((candidate) => candidate.id === task.id) ?? task, sessionId);
}

function nullableMetric(value: number | null | undefined, suffix = ''): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${value}${suffix}` : 'Chưa có dữ liệu';
}

export function formatAccuracy(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value * 100)}%` : 'Chưa có dữ liệu';
}

function PlanExecutionPanel({ plan }: { plan: NonNullable<DashboardSnapshot['plan']> }) {
  const workspace = useAppStore((state) => state.planWorkspace?.planId === plan.id ? state.planWorkspace : null);
  const workspaceLoading = useAppStore((state) => state.planWorkspaceLoading);
  const workspaceError = useAppStore((state) => state.planWorkspaceError);
  const loadPlanWorkspace = useAppStore((state) => state.loadPlanWorkspace);
  const updatePlanTask = useAppStore((state) => state.updatePlanTask);
  const navigate = useNavigate();
  const [message, setMessage] = useState('');
  const [showTutor, setShowTutor] = useState(false);
  useEffect(() => {
    void loadPlanWorkspace(plan.id);
  }, [loadPlanWorkspace, plan.id]);
  const tasks = workspace ? workspace.tasks : planTasksFromAllocations(plan.allocations);
  const guidance = workspace && workspace.status !== 'QUEUED' && workspace.status !== 'RUNNING' ? dailyGuidance(tasks) : null;
  const recommendations = workspace?.recommendations.length
    ? workspace.recommendations
    : plan.allocations.map((allocation) => ({ id: allocation.skill, skill: allocation.skill, title: allocation.objective, reason: allocation.reason }));

  async function syncWorkspace() {
    setMessage('Đang tải trạng thái thực thi…');
    const result = await loadPlanWorkspace(plan.id);
    setMessage(result ? 'Đã đồng bộ workspace kế hoạch.' : useAppStore.getState().planWorkspaceError ?? 'Chưa đồng bộ được workspace.');
  }

  async function act(task: PlanWorkspaceTask, action: PlanTaskAction) {
    setMessage(`${action === 'start' ? 'Đang bắt đầu' : action === 'complete' ? 'Đang hoàn tất' : 'Đang bỏ qua'}: ${task.title}`);
    const result = await updatePlanTask(plan.id, task.id, action);
    if (action === 'start' && result?.sessionId) {
      navigate(planTaskPathAfterStart(task, result.tasks, result.sessionId));
      return;
    }
    setMessage(result ? 'Đã cập nhật checklist.' : useAppStore.getState().planWorkspaceError ?? 'Chưa cập nhật được checklist.');
  }

  return (
    <>
    <section className="panel plan-execution" aria-labelledby="plan-execution-title">
      <div className="panel-heading">
        <div>
          <span className="section-label">Thực thi kế hoạch</span>
          <h2 id="plan-execution-title">Checklist hôm nay</h2>
        </div>
        <div className="plan-status-group">
          <PlanStatusTag status={workspace?.status ?? planModeStatus(plan.mode)} />
          <button className="button button-secondary button-compact" type="button" onClick={() => void syncWorkspace()} disabled={workspaceLoading}>
            {workspaceLoading ? 'Đang tải…' : 'Đồng bộ'}
          </button>
        </div>
      </div>
      {(workspace?.fallbackReason || workspaceError) && <p className="plan-contract-note" role="status">{workspace?.fallbackReason ?? workspaceError}</p>}
      <div className="plan-metrics" aria-label="Chỉ số học hôm nay">
        <span><strong>{nullableMetric(workspace?.minutes)}</strong><small>phút đã học</small></span>
        <span><strong>{formatAccuracy(workspace?.accuracy)}</strong><small>độ chính xác</small></span>
        <span><strong>{nullableMetric(workspace?.streak)}</strong><small>ngày streak</small></span>
      </div>
      {guidance && <div className="recommendation-row">
        <strong>{guidance.task.status === 'IN_PROGRESS' ? 'Tiếp tục' : 'Bước tiếp theo'}: {guidance.task.title}</strong>
        <p>{skillLabel[guidance.task.skill]} · {nullableMetric(guidance.task.minutes, ' phút')}</p>
        <button className="button button-secondary button-compact" type="button" onClick={() => setShowTutor((current) => !current)} aria-expanded={showTutor}>
          {showTutor ? 'Ẩn Tutor' : 'Nhờ Tutor hướng dẫn'}
        </button>
      </div>}
      <div className="plan-task-list">
        {tasks.length ? tasks.map((task) => (
          <article className="plan-task" key={`${task.kind}:${task.id}`}>
            <div className="plan-task-copy">
              <span className="tag tag-amber">{task.kind === 'LESSON' ? 'BÀI HỌC' : 'BÀI TẬP'} · {skillLabel[task.skill]}</span>
              <strong>{task.title}</strong>
              <small>{planTaskStatusLabel(task.status)} · {nullableMetric(task.minutes, ' phút')} · {formatAccuracy(task.accuracy)}</small>
            </div>
            <div className="plan-task-actions">
              <button className="button button-secondary button-compact" type="button" onClick={() => void act(task, 'start')} disabled={workspaceLoading || task.status === 'IN_PROGRESS' || task.status === 'COMPLETED' || task.status === 'SKIPPED'}>Bắt đầu</button>
              <button className="button button-primary button-compact" type="button" onClick={() => void act(task, 'complete')} disabled={workspaceLoading || task.status !== 'IN_PROGRESS'}>Hoàn tất</button>
              <button className="text-button" type="button" onClick={() => void act(task, 'skip')} disabled={workspaceLoading || task.status !== 'IN_PROGRESS'}>Bỏ qua</button>
            </div>
          </article>
        )) : <EmptyState text="Chưa có nhiệm vụ trong kế hoạch." />}
      </div>
      <div className="plan-recommendations">
        <div className="panel-heading"><span className="section-label">Gợi ý cá nhân</span><span className="muted small">Theo dữ liệu đã lưu</span></div>
        {recommendations.length ? recommendations.map((item) => (
          <div className="recommendation-row" key={item.id}>
            <strong>{item.title}</strong>
            <p>{item.reason}</p>
          </div>
        )) : <EmptyState text="Chưa có gợi ý." />}
      </div>
      {message && <p className="live-message" role="status" aria-live="polite">{message}</p>}
    </section>
    {showTutor && guidance && <TutorChat key={guidance.task.id} skill={guidance.task.skill} promptSeed={guidance.prompt} />}
    </>
  );
}

function DueQueuePanel() {
  const items = useAppStore((state) => state.dueQueue);
  const plan = useAppStore((state) => state.dashboard?.plan);
  const planId = plan?.id;
  const planWorkspaceLoading = useAppStore((state) => state.planWorkspaceLoading);
  const planWorkspaceError = useAppStore((state) => state.planWorkspaceError);
  const loadDueQueue = useAppStore((state) => state.loadDueQueue);
  const updatePlanTask = useAppStore((state) => state.updatePlanTask);
  const navigate = useNavigate();
  useEffect(() => { void loadDueQueue(); }, [loadDueQueue]);

  async function openItem(item: (typeof items)[number]) {
    if (item.kind === 'PLAN') {
      if (!planId) return;
      const workspace = await updatePlanTask(planId, item.id, 'start');
      const task = workspace?.tasks.find((candidate) => candidate.id === item.id);
      if (workspace?.sessionId && task) navigate(planTaskPath(task, workspace.sessionId));
      return;
    }
    if (item.kind === 'ERROR') {
      navigate('/errors');
      return;
    }
    if (item.kind === 'VOCABULARY') navigate('/vocabulary/review');
  }

  return (
    <section className="panel plan-execution" aria-labelledby="due-queue-title">
      <div className="panel-heading"><div><span className="section-label">Hàng đợi đến hạn</span><h2 id="due-queue-title">Học tiếp theo ưu tiên</h2></div></div>
      {planWorkspaceError && <p className="live-message" role="alert">{planWorkspaceError}</p>}
      {items.length ? items.slice(0, 8).map((item) => <div className="recommendation-row" key={`${item.kind}:${item.id}`}><strong>{item.title}</strong><p>{item.kind} · {item.reason} · {item.minutes} phút</p><button className="text-button" type="button" onClick={() => void openItem(item)} disabled={item.kind === 'PLAN' && (planWorkspaceLoading || !planId)}>{item.kind === 'PLAN' ? 'Bắt đầu' : item.kind === 'ERROR' ? 'Mở lỗi' : 'Ôn từ'}</button></div>) : <EmptyState text="Chưa có nội dung đến hạn." />}
    </section>
  );
}

function ErrorRow({ item }: { item: ErrorPatternSnapshot }) {
  return (
    <div className="error-row">
      <div>
        <span className="tag tag-coral">{item.subtype.replaceAll('_', ' ')}</span>
        <p>{item.correction}</p>
      </div>
      <span className="mono count">×{item.occurrenceCount}</span>
    </div>
  );
}


function LearnPage() {
  const { dashboard, loadDashboard } = useAppStore();
  const navigate = useNavigate();
  const [selectedSteps, setSelectedSteps] = useState<LearningStepId[]>(defaultLearningSteps);
  const [startStep, setStartStep] = useState<LearningStepId>('lesson');
  useEffect(() => {
    if (!dashboard) void loadDashboard();
  }, [dashboard, loadDashboard]);
  useEffect(() => {
    if (!selectedSteps.includes(startStep)) setStartStep(selectedSteps[0] ?? 'lesson');
  }, [selectedSteps, startStep]);
  const orderedSteps = useMemo(() => {
    const startIndex = selectedSteps.indexOf(startStep);
    if (startIndex <= 0) return selectedSteps;
    return [...selectedSteps.slice(startIndex), ...selectedSteps.slice(0, startIndex)];
  }, [selectedSteps, startStep]);
  const activeStep = learningSteps.find(({ id }) => id === orderedSteps[0]) ?? learningSteps[0];
  function toggleStep(stepId: LearningStepId) {
    setSelectedSteps((current) => {
      if (current.includes(stepId)) return current.length === 1 ? current : current.filter((id) => id !== stepId);
      return [...current, stepId];
    });
  }
  function startCurrentStep() {
    if (startStep === 'recall') {
      navigate('/vocabulary');
      return;
    }
    if (startStep === 'feedback') {
      navigate('/errors');
      return;
    }
    const skill = allocations[0]?.skill ?? 'WRITING';
    navigate(`/practice?skill=${skill}&mode=${startStep}`);
  }
  const allocations = dashboard?.plan?.allocations ?? [];
  return (
    <div className="page">
      <PageHeader
        eyebrow="Learn mode"
        title="Học có chủ đích"
        description="Chọn lộ trình học, bắt đầu đúng phần cần cải thiện và theo dõi từng bước."
      />
      <DailyBriefCard />
      <section className="panel learn-options" aria-labelledby="learn-options-title">
        <div className="learn-options-head">
          <div>
            <p className="section-label">Tùy chọn buổi học</p>
            <h2 id="learn-options-title">Chọn phần muốn học</h2>
          </div>
          <label className="start-picker">
            <span>Bắt đầu với</span>
            <select
              value={startStep}
              onChange={(event) => {
                setStartStep(event.target.value as LearningStepId);
              }}
            >
              {selectedSteps.map((stepId) => {
                const step = learningSteps.find(({ id }) => id === stepId)!;
                return <option key={step.id} value={step.id}>{step.label}</option>;
              })}
            </select>
          </label>
        </div>
        <p id="learn-options-help" className="learn-options-help">
          Chọn từng phần độc lập. Recall là tùy chọn, phù hợp khi bạn muốn học kiến thức trước rồi mới làm bài tập.
        </p>
        <fieldset className="step-options" aria-describedby="learn-options-help">
          <legend className="sr-only">Các phần học</legend>
          {learningSteps.map((step) => {
            const checked = selectedSteps.includes(step.id);
            return (
              <label className={`step-option ${checked ? 'step-option-selected' : ''}`} key={step.id}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={checked && selectedSteps.length === 1}
                  onChange={() => toggleStep(step.id)}
                />
                <span className="step-option-copy">
                  <strong>{step.label}</strong>
                  <small>{step.description}</small>
                </span>
              </label>
            );
          })}
        </fieldset>
      </section>
      <div className="stepper">
        {orderedSteps.map((stepId, index) => {
          const step = learningSteps.find(({ id }) => id === stepId)!;
          return (
            <div
              className={`step ${index === 0 ? 'step-active' : ''}`}
              key={step.id}
              aria-current={index === 0 ? 'step' : undefined}
            >
              <span className="step-index">{index + 1}</span>
              <span className="step-label">{step.label}</span>
              {index === 0 && <span className="step-status">Đang thực hiện</span>}
            </div>
          );
        })}
      </div>
      <section className="learn-start" aria-label="Bắt đầu phần học">
        <div className="learn-start-copy">
          <span className="section-label">Phần tiếp theo</span>
          <strong>{activeStep.label}</strong>
          <span>{activeStep.description}</span>
        </div>
        <button className="button button-primary" onClick={startCurrentStep}>
          Bắt đầu phần này <ChevronRight size={16} />
        </button>
      </section>
      <section className="learn-layout learn-layout-single">
        <div className="panel plan-large">
          <div className="panel-heading">
            <span className="section-label">50 phút hôm nay</span>
            <PlanStatusTag status={planModeStatus(dashboard?.plan?.mode)} />
          </div>
          <h2>{allocations[0]?.objective ?? 'Hoàn thành diagnostic để tạo mục tiêu.'}</h2>
          <p className="lede">
            {dashboard?.plan?.rationale ?? 'SQLite sẽ lưu baseline đầu tiên sau phiên đánh giá.'}
          </p>
          {allocations.map((allocation) => (
            <PlanRow key={allocation.skill} allocation={allocation} />
          ))}
        </div>
      </section>
      {dashboard?.plan && <PlanExecutionPanel plan={dashboard.plan} />}
      <DueQueuePanel />
    </div>
  );
}

function DiagnosticPage() {
  const navigate = useNavigate();
  const startDiagnostic = useAppStore((state) => state.startDiagnostic);
  const completeDiagnostic = useAppStore((state) => state.completeDiagnostic);
  const latestDiagnostic = useAppStore((state) => state.diagnosticLatest);
  const loadLatestDiagnostic = useAppStore((state) => state.loadLatestDiagnostic);
  const createDiagnosticStudyPlan = useAppStore((state) => state.createDiagnosticStudyPlan);
  const tutorJobCenter = useAppStore((state) => state.tutorJobCenter);
  const loadTutorJobCenter = useAppStore((state) => state.loadTutorJobCenter);
  const rerunTutorJob = useAppStore((state) => state.rerunTutorJob);
  const studyPlan = useAppStore((state) => state.studyPlan);
  const [snapshot, setSnapshot] = useState<DiagnosticStartSnapshot | null>(null);
  const [result, setResult] = useState<DiagnosticResultSnapshot | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [planBusy, setPlanBusy] = useState(false);
  const [planMessage, setPlanMessage] = useState('');
  const [planStatus, setPlanStatus] = useState<TutorPlanRunStatus | null>(null);
  const [planFallbackReason, setPlanFallbackReason] = useState<string | null>(null);
  const [diagnosticSttQuestionId, setDiagnosticSttQuestionId] = useState<string | null>(null);
  const [diagnosticRecordingQuestionId, setDiagnosticRecordingQuestionId] = useState<string | null>(null);
  const [diagnosticTranscribingQuestionId, setDiagnosticTranscribingQuestionId] = useState<string | null>(null);
  const [diagnosticSttPhase, setDiagnosticSttPhase] = useState<DiagnosticSttPhase>('idle');
  const [diagnosticSttMessage, setDiagnosticSttMessage] = useState('');
  const diagnosticRecorderRef = useRef<MediaRecorder | null>(null);
  const diagnosticStreamRef = useRef<MediaStream | null>(null);
  const diagnosticAudioChunksRef = useRef<Blob[]>([]);
  const diagnosticDisposedRef = useRef(false);

  useEffect(() => {
    diagnosticDisposedRef.current = false;
    return () => {
      diagnosticDisposedRef.current = true;
      const recorder = diagnosticRecorderRef.current;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== 'inactive') recorder.stop();
      }
      diagnosticStreamRef.current?.getTracks().forEach((track) => track.stop());
      diagnosticRecorderRef.current = null;
      diagnosticStreamRef.current = null;
      diagnosticAudioChunksRef.current = [];
    };
  }, [snapshot?.groupId]);

  useEffect(() => {
    void loadLatestDiagnostic();
  }, [loadLatestDiagnostic]);

  async function start() {
    setBusy(true);
    setMessage('');
    try {
      setSnapshot(await startDiagnostic());
      setResult(null);
      setAnswers({});
      setDiagnosticSttQuestionId(null);
      setDiagnosticRecordingQuestionId(null);
      setDiagnosticTranscribingQuestionId(null);
      setDiagnosticSttPhase('idle');
      setDiagnosticSttMessage('');
      setPlanStatus(null);
      setPlanFallbackReason(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không mở được Diagnostic.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleDiagnosticRecording(questionId: string) {
    if (diagnosticRecordingQuestionId === questionId) {
      diagnosticRecorderRef.current?.stop();
      return;
    }
    if (diagnosticRecordingQuestionId || diagnosticTranscribingQuestionId) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setDiagnosticSttQuestionId(questionId);
      setDiagnosticSttPhase('error');
      setDiagnosticSttMessage('Trình duyệt chưa hỗ trợ ghi âm.');
      return;
    }
    const mimeCandidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg'];
    const supportedMimeType = typeof MediaRecorder.isTypeSupported === 'function'
      ? mimeCandidates.find((type) => MediaRecorder.isTypeSupported(type))
      : undefined;
    let stream: MediaStream | null = null;
    try {
      setDiagnosticSttQuestionId(questionId);
      setDiagnosticSttPhase('permission');
      setDiagnosticSttMessage('Đang xin quyền microphone…');
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (diagnosticDisposedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recorder = supportedMimeType ? new MediaRecorder(stream, { mimeType: supportedMimeType }) : new MediaRecorder(stream);
      diagnosticAudioChunksRef.current = [];
      diagnosticStreamRef.current = stream;
      diagnosticRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size) diagnosticAudioChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        stream?.getTracks().forEach((track) => track.stop());
        diagnosticStreamRef.current = null;
        diagnosticRecorderRef.current = null;
        setDiagnosticRecordingQuestionId(null);
        setDiagnosticSttPhase('error');
        setDiagnosticSttMessage('Không ghi được audio.');
      };
      recorder.onstop = async () => {
        setDiagnosticRecordingQuestionId(null);
        stream?.getTracks().forEach((track) => track.stop());
        diagnosticStreamRef.current = null;
        diagnosticRecorderRef.current = null;
        const blob = new Blob(diagnosticAudioChunksRef.current, { type: recorder.mimeType || supportedMimeType || 'audio/webm' });
        diagnosticAudioChunksRef.current = [];
        if (!blob.size || diagnosticDisposedRef.current) return;
        setDiagnosticTranscribingQuestionId(questionId);
        setDiagnosticSttPhase('transcribing');
        setDiagnosticSttMessage('Đang chuyển giọng nói thành transcript…');
        try {
          const contentType = (blob.type || supportedMimeType || 'audio/webm').split(';')[0]?.trim() || 'audio/webm';
          const response = await fetch('/api/v1/stt/transcribe', {
            method: 'POST',
            headers: { 'content-type': contentType },
            body: blob,
          });
          const body = (await response.json().catch(() => ({}))) as { text?: unknown; error?: { message?: unknown } };
          if (!response.ok) {
            const errorMessage = typeof body.error?.message === 'string' ? body.error.message : 'STT thất bại.';
            throw new Error(errorMessage);
          }
          const transcript = typeof body.text === 'string' ? body.text.trim() : '';
          if (!transcript) throw new Error('STT không trả transcript.');
          if (diagnosticDisposedRef.current) return;
          setAnswers((current) => ({ ...current, [questionId]: transcript }));
          setDiagnosticSttPhase('idle');
          setDiagnosticSttMessage('Đã điền transcript vào câu trả lời.');
        } catch (error) {
          if (diagnosticDisposedRef.current) return;
          setDiagnosticSttPhase('error');
          setDiagnosticSttMessage(error instanceof Error ? error.message : 'STT thất bại.');
        } finally {
          if (!diagnosticDisposedRef.current) setDiagnosticTranscribingQuestionId(null);
        }
      };
      recorder.start();
      setDiagnosticRecordingQuestionId(questionId);
      setDiagnosticSttPhase('recording');
      setDiagnosticSttMessage('Đang ghi âm… Bấm Dừng để chuyển thành transcript.');
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      diagnosticStreamRef.current = null;
      diagnosticRecorderRef.current = null;
      setDiagnosticRecordingQuestionId(null);
      setDiagnosticSttPhase('error');
      setDiagnosticSttMessage(error instanceof Error ? error.message : 'Không được cấp quyền microphone.');
    }
  }

  const diagnosticGroups = useMemo(() => {
    if (!snapshot) return [];
    return practiceSkills
      .map((skill) => ({ skill, items: snapshot.items.filter((item) => item.skill === skill) }))
      .filter((group) => group.items.length > 0);
  }, [snapshot]);
  const diagnosticTotal = snapshot?.items.length ?? 0;
  const diagnosticAnswered = snapshot?.items.filter((item) => Boolean(answers[item.exercise.id]?.trim())).length ?? 0;
  const diagnosticProgress = diagnosticTotal ? Math.round((diagnosticAnswered / diagnosticTotal) * 100) : 0;
  const diagnosticUnanswered = diagnosticTotal - diagnosticAnswered;

  async function complete() {
    if (!snapshot || snapshot.items.some((item) => !answers[item.exercise.id]?.trim())) return;
    setBusy(true);
    setMessage('Đang lưu baseline…');
    try {
      setResult(await completeDiagnostic(snapshot.groupId, {
        answers: snapshot.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: answers[item.exercise.id] ?? '' })),
      }));
      void loadLatestDiagnostic();
      setMessage('Diagnostic đã lưu vào SQLite.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Diagnostic thất bại.');
    } finally {
      setBusy(false);
    }
  }

  async function createTutorPlan(diagnosticId: string) {
    setPlanBusy(true);
    setPlanStatus('QUEUED');
    setPlanFallbackReason(null);
    setPlanMessage('Tutor đang phân tích Diagnostic và chọn bài học…');
    try {
      setPlanStatus('RUNNING');
      const plan = await createDiagnosticStudyPlan(diagnosticId);
      if (!plan) {
        setPlanStatus('RUNNING');
        setPlanMessage('Tutor vẫn đang xử lý kế hoạch. Hãy kiểm tra lại sau.');
        return;
      }
      await loadTutorJobCenter(diagnosticId);
      const status = plan.jobStatus === 'TUTOR' || plan.jobStatus === 'FALLBACK'
        ? plan.jobStatus
        : plan.mode === 'TUTOR' ? 'TUTOR' : 'FALLBACK';
      setPlanStatus(status);
      setPlanFallbackReason(plan.fallbackReason ?? null);
      setPlanMessage(status === 'FALLBACK' ? 'Tutor đã tạo kế hoạch bằng fallback xác định.' : 'Tutor đã tạo kế hoạch học hằng ngày từ kết quả Diagnostic.');
    } catch (error) {
      const status = tutorPlanStatusForError(error);
      const message = error instanceof Error ? error.message : 'Không tạo được kế hoạch Tutor.';
      setPlanStatus(status);
      setPlanFallbackReason(status ? message : null);
      setPlanMessage(status ? message : `Không xác nhận được trạng thái Tutor: ${message}`);
    } finally {
      setPlanBusy(false);
    }
  }

  async function rerunFailedTutorJob(diagnosticId: string) {
    setPlanBusy(true);
    setPlanFallbackReason(null);
    setPlanMessage('Đang gửi lại Tutor job…');
    try {
      await rerunTutorJob(diagnosticId);
      setPlanStatus('QUEUED');
      setPlanMessage('Tutor job đã được gửi lại.');
    } catch (error) {
      setPlanMessage(error instanceof Error ? error.message : 'Không chạy lại được Tutor job.');
    } finally {
      setPlanBusy(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Baseline"
        title="Diagnostic 6 kỹ năng"
        description="Đo điểm xuất phát của sáu kỹ năng để kế hoạch học bám sát năng lực thật; Speaking được chuyển giọng nói thành transcript để lưu và đánh giá."
        action={!snapshot && !latestDiagnostic && <button className="button button-primary" onClick={() => void start()} disabled={busy}>{busy ? 'Đang mở…' : 'Bắt đầu Diagnostic'}</button>}
      />
      {message && <p className="live-message" role="status" aria-live="polite">{message}</p>}
      {!snapshot && !result && !latestDiagnostic && (
        <section className="panel diagnostic-intro">
          <h2>Baseline trước khi học</h2>
          <p>Diagnostic chọn bộ câu hỏi đã xác minh cho từng skill, lưu từng câu trả lời và cập nhật evidence count cho câu objective.</p>
          <ul>
            <li>Reading, Grammar, Vocabulary: chấm objective. Listening hiện chỉ ôn chiến lược, chưa cập nhật band nghe.</li>
            <li>Writing: lưu câu trả lời, chờ đánh giá mở rộng.</li>
            <li>Speaking: ghi âm, chuyển thành transcript rồi lưu câu trả lời; chưa tự kết luận band.</li>
            <li>Không xóa lịch sử Practice.</li>
          </ul>
        </section>
      )}
      {!snapshot && !result && latestDiagnostic && (
        <section className="panel diagnostic-result" aria-live="polite">
          <div className="panel-heading"><span className="section-label">Kết quả gần nhất</span><span className="mono">{latestDiagnostic.scored}/{latestDiagnostic.total} objective</span></div>
          <h2>Baseline đã lưu</h2>
          {latestDiagnostic.items.map((item, index) => <p key={`${item.skill}-${index}`}><strong>{skillLabel[item.skill]}:</strong> {item.feedback}</p>)}
           <div className="diagnostic-plan-actions">
            <button className="button button-primary" onClick={() => void createTutorPlan(latestDiagnostic.groupId)} disabled={busy || planBusy}>
              {planBusy ? 'Tutor đang lập kế hoạch…' : studyPlan?.diagnosticId === latestDiagnostic.groupId ? 'Cập nhật kế hoạch Tutor' : 'Tạo kế hoạch với Tutor'}
            </button>
            {studyPlan?.diagnosticId === latestDiagnostic.groupId && <button className="button button-secondary" onClick={() => navigate('/learn')}>Mở kế hoạch học</button>}
          </div>
          {planMessage && <div className="diagnostic-plan-status"><span>Trạng thái Tutor plan</span><PlanStatusTag status={planStatus} /></div>}
          {planFallbackReason && <p className="plan-contract-note">{planFallbackReason}</p>}
           {planMessage && <p className="live-message" role="status" aria-live="polite">{planMessage}</p>}
           {tutorJobCenter?.diagnosticId === latestDiagnostic.groupId && <div className="diagnostic-job-center"><strong>Job center</strong><span>{tutorJobCenter.status} · attempt {tutorJobCenter.attempts}</span><small>{tutorJobCenter.provider ?? 'provider chưa có'} / {tutorJobCenter.model ?? 'model chưa có'} · {tutorJobCenter.latencyMs ?? '—'} ms</small>{canRerunTutorJob(tutorJobCenter) && <button className="text-button" type="button" disabled={planBusy} onClick={() => void rerunFailedTutorJob(latestDiagnostic.groupId)}>Chạy lại job</button>}</div>}
           <button className="button button-secondary" onClick={() => void start()} disabled={busy || planBusy}>Chạy lại Diagnostic</button>
        </section>
      )}
      {snapshot && !result && (
        <>
          <section className="panel diagnostic-progress" aria-label="Tiến độ Diagnostic">
            <div className="diagnostic-progress-head">
              <div>
                <span className="section-label">Tiến độ trả lời</span>
                <strong>{diagnosticAnswered}/{diagnosticTotal} câu</strong>
              </div>
              <span className="diagnostic-progress-percent">{diagnosticProgress}%</span>
            </div>
            <div className="diagnostic-progress-track" role="progressbar" aria-label="Tiến độ trả lời Diagnostic" aria-valuemin={0} aria-valuemax={diagnosticTotal} aria-valuenow={diagnosticAnswered}>
              <span style={{ width: `${diagnosticProgress}%` }} />
            </div>
            <p className="diagnostic-progress-note">{diagnosticTotal} câu thuộc {diagnosticGroups.length} kỹ năng. {diagnosticUnanswered ? `Còn ${diagnosticUnanswered} câu chưa trả lời.` : 'Đã trả lời đủ, có thể hoàn tất.'}</p>
          </section>
          <section className="diagnostic-groups" aria-label="Câu hỏi Diagnostic theo kỹ năng">
            {diagnosticGroups.map((group) => (
              <section className="panel diagnostic-skill-group" key={group.skill}>
                <div className="panel-heading">
                  <div>
                    <span className="section-label">Kỹ năng</span>
                    <h2>{skillLabel[group.skill]}</h2>
                  </div>
                  <span className="tag tag-green">{group.items.filter((item) => Boolean(answers[item.exercise.id]?.trim())).length}/{group.items.length} câu</span>
                </div>
                {group.items.map((item, index) => {
                  const questionLabelId = `diagnostic-question-${item.skill}-${item.exercise.id}`;
                  const answerId = `diagnostic-answer-${item.skill}-${item.exercise.id}`;
                  const isSpeaking = item.skill === 'SPEAKING';
                  const isRecording = diagnosticRecordingQuestionId === item.exercise.id;
                  const isTranscribing = diagnosticTranscribingQuestionId === item.exercise.id;
                  const hasOtherStt = Boolean((diagnosticRecordingQuestionId && !isRecording) || (diagnosticTranscribingQuestionId && !isTranscribing));
                  return (
                    <article className="diagnostic-question" key={`${item.skill}-${item.exercise.id}`}>
                      <div className="diagnostic-question-heading">
                        <span className="section-label">Câu {index + 1}/{group.items.length}</span>
                        <span className="tag tag-green">{item.exercise.exerciseType}</span>
                      </div>
                      <h3 id={questionLabelId}>{item.exercise.promptMarkdown}</h3>
                      {isSpeaking && (
                        <div className="diagnostic-speaking-guide">
                          <Mic size={16} aria-hidden="true" />
                          <span>Ghi âm câu trả lời. Hệ thống sẽ chuyển giọng nói thành transcript để lưu và phục vụ đánh giá; không tự suy ra band.</span>
                        </div>
                      )}
                      {isSpeaking && (
                        <div className={`diagnostic-stt ${diagnosticSttPhase === 'error' && diagnosticSttQuestionId === item.exercise.id ? 'diagnostic-stt-error' : ''}`}>
                          <div className="diagnostic-stt-copy">
                            <strong>{isRecording ? 'Đang ghi âm' : isTranscribing ? 'Đang chuyển giọng nói' : 'Ghi âm Speaking'}</strong>
                            {diagnosticSttQuestionId === item.exercise.id && diagnosticSttMessage && <p role="status" aria-live="polite">{diagnosticSttMessage}</p>}
                          </div>
                          <button className={`button ${isRecording ? 'button-danger' : 'button-secondary'}`} type="button" onClick={() => void toggleDiagnosticRecording(item.exercise.id)} disabled={busy || hasOtherStt} aria-pressed={isRecording}>
                            {isRecording ? <Square size={16} /> : <Mic size={16} />}
                            {isRecording ? 'Dừng ghi' : isTranscribing ? 'Đang chuyển…' : 'Ghi âm câu trả lời'}
                          </button>
                        </div>
                      )}
                      {item.exercise.options.length ? (
                        <fieldset className="skill-demo-options" aria-labelledby={questionLabelId}>
                          <legend className="sr-only">Chọn đáp án</legend>
                          {item.exercise.options.map((option) => (
                            <label key={option}>
                              <input type="radio" name={`diagnostic-${item.exercise.id}`} value={option} checked={answers[item.exercise.id] === option} onChange={(event) => setAnswers((current) => ({ ...current, [item.exercise.id]: event.target.value }))} />
                              <span>{option}</span>
                            </label>
                          ))}
                        </fieldset>
                      ) : (
                        <>
                          <label className="sr-only" htmlFor={answerId}>Câu trả lời {skillLabel[item.skill]}</label>
                          <textarea id={answerId} className="diagnostic-answer" aria-labelledby={questionLabelId} value={answers[item.exercise.id] ?? ''} onChange={(event) => setAnswers((current) => ({ ...current, [item.exercise.id]: event.target.value }))} placeholder={item.exercise.placeholder} rows={item.skill === 'WRITING' ? 6 : 4} />
                        </>
                      )}
                    </article>
                  );
                })}
              </section>
            ))}
          </section>
          <div className="diagnostic-submit-row">
            <p className="diagnostic-submit-note">{diagnosticUnanswered ? `Cần trả lời đủ ${diagnosticUnanswered} câu còn lại trước khi nộp.` : 'Đã đủ câu trả lời để lưu baseline.'}</p>
            <button className="button button-primary diagnostic-submit" onClick={() => void complete()} disabled={busy || diagnosticUnanswered > 0 || Boolean(diagnosticRecordingQuestionId) || Boolean(diagnosticTranscribingQuestionId)}>
              {busy ? 'Đang lưu…' : 'Hoàn tất Diagnostic'}
            </button>
          </div>
        </>
      )}
      {result && (
        <section className="panel diagnostic-result" aria-live="polite">
          <div className="panel-heading"><span className="section-label">Kết quả</span><span className="mono">{result.scored}/{result.total} objective</span></div>
          <h2>Baseline đã lưu</h2>
          {result.items.map((item, index) => <p key={`${item.skill}-${index}`}><strong>{skillLabel[item.skill]}:</strong> {item.feedback}</p>)}
           <div className="diagnostic-plan-actions">
            <button className="button button-primary" onClick={() => void createTutorPlan(result.groupId)} disabled={busy || planBusy}>
              {planBusy ? 'Tutor đang lập kế hoạch…' : 'Tạo kế hoạch với Tutor'}
            </button>
            {studyPlan?.diagnosticId === result.groupId && <button className="button button-secondary" onClick={() => navigate('/learn')}>Mở kế hoạch học</button>}
          </div>
          {planMessage && <div className="diagnostic-plan-status"><span>Trạng thái Tutor plan</span><PlanStatusTag status={planStatus} /></div>}
          {planFallbackReason && <p className="plan-contract-note">{planFallbackReason}</p>}
          {planMessage && <p className="live-message" role="status" aria-live="polite">{planMessage}</p>}
          <button className="button button-secondary" onClick={() => { setSnapshot(null); setResult(null); setMessage(''); }}>Chạy lại Diagnostic</button>
        </section>
      )}
    </div>
  );
}

function ProgressPage() {
  const { progress, loadProgress, errors, loadErrors, progressReport, progressReportLoading, progressReportError, loadProgressReport, error, contentHealth, loadContentHealth } = useAppStore();
  useEffect(() => {
    void loadProgress();
    void loadErrors();
    void loadContentHealth();
  }, [loadContentHealth, loadErrors, loadProgress]);
  const chartData = useMemo(() => {
    if (!progress) return [];
    return progress.history.map((item) => ({
      date: new Date(item.createdAt).toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
      }),
      band: item.band,
      skill: skillLabel[item.skill as Skill],
    }));
  }, [progress]);
  const skillGaps = progressReport?.skillGaps ?? progress?.skills.map((skill) => ({
    skill: skill.skill as Skill,
    current: skill.band,
    target: skill.target,
    gap: Math.max(0, skill.target - skill.band),
  })) ?? [];
  const topErrors = useMemo(() => errors
    .reduce<Array<{ label: string; count: number }>>((items, item) => {
      const label = item.subtype.replaceAll('_', ' ');
      const existing = items.find((entry) => entry.label === label);
      if (existing) existing.count += item.occurrenceCount;
      else items.push({ label, count: item.occurrenceCount });
      return items;
    }, [])
    .sort((left, right) => right.count - left.count)
    .slice(0, 5), [errors]);
  return (
    <div className="page">
      <PageHeader
        eyebrow="Progress"
        title="Đường đi tới 7.0"
        description="Theo dõi tiến bộ theo phần trăm hoàn thành và khoảng cách đến mục tiêu từng kỹ năng."
      />
      {progress ? (
        <>
          <section className="panel chart-panel" aria-labelledby="band-history-title">
            <div className="panel-heading">
              <h2 id="band-history-title" className="section-label">
                Band history
              </h2>
              <span className="mono">PERSISTED</span>
            </div>
            {chartData.length ? (
              <>
                <p id="band-history-summary" className="muted">
                  Biểu đồ đường hiển thị {chartData.length} assessment theo thời gian trên thang IELTS
                  0 đến 9. Dữ liệu chi tiết có trong bảng bên dưới.
                </p>
                <div
                  className="chart-wrap"
                  role="img"
                  aria-labelledby="band-history-title"
                  aria-describedby="band-history-summary"
                >
                  <Suspense fallback={null}>
                    <BandHistoryChart data={chartData} />
                  </Suspense>
                </div>
                <details>
                  <summary>Xem bảng dữ liệu band</summary>
                  <table>
                    <caption>Lịch sử band theo assessment</caption>
                    <thead>
                      <tr>
                        <th scope="col">Ngày</th>
                        <th scope="col">Kỹ năng</th>
                        <th scope="col">Band</th>
                      </tr>
                    </thead>
                    <tbody>
                      {chartData.map((item, index) => (
                        <tr key={`${item.date}-${item.skill}-${index}`}>
                          <td>{item.date}</td>
                          <td>{item.skill}</td>
                          <td>{Number(item.band).toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </>
            ) : (
              <EmptyState text="Chưa có assessment. Hoàn thành Writing Task 2 để bắt đầu lịch sử." />
            )}
          </section>
          <section className="panel progress-report" aria-labelledby="progress-report-title">
            <div className="panel-heading">
              <div>
                <span className="section-label">Báo cáo tiến bộ</span>
                <h2 id="progress-report-title">Khoảng cách và ưu tiên</h2>
              </div>
              <button className="button button-secondary button-compact" type="button" onClick={() => void loadProgressReport()} disabled={progressReportLoading}>
                {progressReportLoading ? 'Đang tải…' : 'Tải báo cáo mở rộng'}
              </button>
            </div>
            <div className="progress-report-grid">
              <div className="progress-report-card">
                <span className="section-label">Skill gap</span>
                {skillGaps.length ? skillGaps.map((item) => (
                  <div className="progress-report-row" key={item.skill}>
                    <strong>{skillLabel[item.skill]}</strong>
                    <span>{item.current.toFixed(1)} / {item.target.toFixed(1)} · thiếu {item.gap.toFixed(1)}</span>
                  </div>
                )) : <EmptyState text="Chưa có dữ liệu skill gap." />}
              </div>
              <div className="progress-report-card">
                <span className="section-label">Dạng lỗi cần ưu tiên</span>
                {progressReport?.questionTypes?.length ? progressReport.questionTypes.map((item) => <div className="progress-report-row" key={item.label}><strong>{item.label}</strong><span>×{item.count}</span></div>) : topErrors.length ? topErrors.map((item) => <div className="progress-report-row" key={item.label}><strong>{item.label}</strong><span>×{item.count}</span></div>) : <EmptyState text="Chưa có error pattern." />}
              </div>
              <div className="progress-report-card">
                <span className="section-label">Dự báo thời lượng</span>
                <strong className="progress-report-number">{progressReport?.weeklyMinutesEstimate ?? '—'}</strong>
                <p className="muted small">{progressReport?.weeklyMinutesEstimate != null ? 'phút/tuần theo backend.' : 'Chưa có estimate từ backend.'}</p>
              </div>
            </div>
            {progressReportError && <p className="plan-contract-note" role="status">{progressReportError}</p>}
          </section>
          <section className="panel progress-report" aria-labelledby="content-health-title">
            <div className="panel-heading"><div><span className="section-label">Content health</span><h2 id="content-health-title">Kho nội dung</h2></div><span className="tag tag-green">{String((contentHealth?.validation as { status?: string } | undefined)?.status ?? 'NOT_CHECKED')}</span></div>
            <div className="progress-report-grid">
              <div className="progress-report-card"><span className="section-label">Lessons</span><strong className="progress-report-number">{String((contentHealth?.lessons as { total?: number } | undefined)?.total ?? '—')}</strong><p className="muted small">Theo DB local</p></div>
              <div className="progress-report-card"><span className="section-label">Exercises</span><strong className="progress-report-number">{String((contentHealth?.exercises as { total?: number } | undefined)?.total ?? '—')}</strong><p className="muted small">Theo DB local</p></div>
              <div className="progress-report-card"><span className="section-label">Media pending</span><strong className="progress-report-number">{String((contentHealth?.media as { pending?: number } | undefined)?.pending ?? '—')}</strong><p className="muted small">Network checks skipped</p></div>
            </div>
          </section>
          <DiagnosticRetestPanel />
          <SpeakingEvidencePanel />
          <AgentInsightsPanel />
          <div className="progress-goal-grid" aria-label="Tiến độ tới mục tiêu">
            {progress.skills.map((skill) => (
              <div className="progress-goal-card" key={skill.skill}>
                <div className="progress-goal-head">
                  <span>{skillLabel[skill.skill as Skill]}</span>
                  <strong>{Math.min(100, Math.round((skill.band / Math.max(skill.target, 0.1)) * 100))}%</strong>
                </div>
                <div className="progress-goal-track" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, (skill.band / Math.max(skill.target, 0.1)) * 100))}%` }} /></div>
                <div className="progress-goal-meta"><span>Hiện tại {skill.band.toFixed(1)}</span><span>Mục tiêu {skill.target.toFixed(1)}</span></div>
                <p className="muted small">Độ tin cậy {Math.round(skill.confidence * 100)}%</p>
              </div>
            ))}
          </div>
        </>
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadProgress()} />
      ) : (
        <Loading />
      )}
    </div>
  );
}

function SpeakingEvidencePanel() {
  const evidence = useAppStore((state) => state.speakingEvidence);
  const load = useAppStore((state) => state.loadSpeakingEvidence);
  const revise = useAppStore((state) => state.reviseSpeakingEvidence);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [upgrades, setUpgrades] = useState<Record<string, UpgradeSpeakingReply>>({});
  const [upgradeBusyId, setUpgradeBusyId] = useState<string | null>(null);
  const [upgradeErrors, setUpgradeErrors] = useState<Record<string, string>>({});
  const [savedCards, setSavedCards] = useState<Record<string, boolean>>({});
  const [vocabNotice, setVocabNotice] = useState('');
  useEffect(() => { void load(); }, [load]);
  const items = [...(evidence?.recordings ?? []), ...(evidence?.shadowing ?? [])].slice(0, 5);

  async function upgradeResponse(itemId: string, partValue: string | null | undefined, promptText: string, transcript: string) {
    const trimmed = transcript.trim();
    if (!trimmed) return;
    setUpgradeBusyId(itemId);
    setUpgradeErrors((current) => ({ ...current, [itemId]: '' }));
    const part: 'PART_1' | 'PART_2' | 'PART_3' = partValue === 'PART_2' || partValue === 'PART_3' ? partValue : 'PART_1';
    try {
      const reply = await api<UpgradeSpeakingReply>('/api/v1/tutor/upgrade-speaking', {
        method: 'POST',
        body: JSON.stringify({ part, prompt: promptText, transcript: trimmed }),
      });
      setUpgrades((current) => ({ ...current, [itemId]: reply }));
    } catch (error) {
      setUpgradeErrors((current) => ({ ...current, [itemId]: error instanceof Error ? error.message : 'Không nâng cấp được câu trả lời.' }));
    } finally {
      setUpgradeBusyId((current) => (current === itemId ? null : current));
    }
  }

  async function saveCardToVocab(cardKey: string, card: { lemma: string; meaning: string; example: string }) {
    const lemma = card.lemma.trim().slice(0, 80);
    const definition = `${card.meaning} — ${card.example}`.trim().slice(0, 500);
    if (lemma.length < 2 || !definition) return;
    try {
      await api('/api/v1/vocabulary', {
        method: 'POST',
        body: JSON.stringify({ lemma, definition }),
      });
      setSavedCards((current) => ({ ...current, [cardKey]: true }));
      setVocabNotice(`Đã lưu "${lemma}" vào Vocabulary SRS.`);
    } catch (error) {
      setVocabNotice(error instanceof Error ? error.message : 'Không lưu được thẻ từ vựng vào Vocabulary.');
    }
  }

  return <section className="panel progress-report" aria-labelledby="speaking-evidence-title">
    {vocabNotice && <p className="live-message" role="status">{vocabNotice}</p>}
    <div className="panel-heading"><div><span className="section-label">Speaking evidence</span><h2 id="speaking-evidence-title">Bản ghi và transcript</h2></div><span className="tag">PRONUNCIATION UNGRADED</span></div>
    {items.length ? items.map((item) => {
      const transcript = drafts[item.id] ?? item.transcript ?? '';
      const upgrade = upgrades[item.id];
      const upgradeError = upgradeErrors[item.id];
      return <div className="recommendation-row" key={item.id}>
        <strong>{item.part ?? item.targetText ?? 'Speaking attempt'}</strong>
        <p>{item.wordCount} từ · {item.durationMs ? `${Math.round(item.durationMs / 1000)}s` : 'chưa có duration'} · {item.wordsPerMinute ?? '—'} WPM</p>
        {item.audioRef && <audio controls preload="metadata" src={item.audioRef} aria-label={`Recording ${item.id}`} />}
        <textarea aria-label={`Transcript ${item.id}`} value={transcript} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: event.target.value }))} />
        <div className="mock-actions">
          <button className="button button-secondary button-compact" type="button" onClick={() => void revise(item.id, transcript)}>Lưu transcript</button>
          <button
            className="button button-primary button-compact"
            type="button"
            disabled={!transcript.trim() || upgradeBusyId === item.id}
            onClick={() => void upgradeResponse(item.id, item.part, item.targetText ?? 'Speaking response', transcript)}
          >
            {upgradeBusyId === item.id ? 'Đang nâng cấp…' : 'Nâng cấp câu trả lời (+1.0 Band)'}
          </button>
        </div>
        {upgradeError && <p className="live-message" role="alert">{upgradeError}</p>}
        {upgrade && (
          <div className="panel">
            <span className="section-label">Phiên bản nâng cấp ({upgrade.mode})</span>
            <p>{upgrade.upgradedResponse}</p>
            {upgrade.keyUpgrades.length > 0 && (
              <ul>
                {upgrade.keyUpgrades.map((entry, idx) => (
                  <li key={`${item.id}-up-${idx}`}><strong>{entry.original}</strong> → <strong>{entry.upgraded}</strong>: {entry.reason}</li>
                ))}
              </ul>
            )}
            {upgrade.vocabularyCards.length > 0 && (
              <div>
                <span className="section-label">Từ vựng gợi ý</span>
                {upgrade.vocabularyCards.map((card, idx) => {
                  const cardKey = `${item.id}:${card.lemma}:${idx}`;
                  const isSaved = Boolean(savedCards[cardKey]);
                  return (
                    <div className="recommendation-row" key={cardKey}>
                      <strong>{card.lemma}</strong> — {card.meaning} <em>({card.example})</em>
                      <button
                        className="button button-secondary button-compact"
                        type="button"
                        disabled={isSaved}
                        onClick={() => void saveCardToVocab(cardKey, card)}
                      >
                        {isSaved ? 'Đã lưu Vocabulary' : 'Lưu vào Vocabulary'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>;
    }) : <EmptyState text="Chưa có Speaking recording hoặc Shadowing attempt." />}
  </section>;
}

function DiagnosticRetestPanel() {
  const start = useAppStore((state) => state.startDiagnosticRetest);
  const complete = useAppStore((state) => state.completeDiagnosticRetest);
  const [skill, setSkill] = useState<Skill>('LISTENING');
  const [snapshot, setSnapshot] = useState<DiagnosticStartSnapshot | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  async function begin() {
    const next = await start(skill);
    setSnapshot(next);
    setAnswers({});
    setNotice(next.items.length ? '' : 'Không có câu hỏi phù hợp để đánh giá kỹ năng này; band không được cập nhật.');
  }
  async function finish() {
    if (!snapshot || snapshot.items.some((item) => !answers[item.exercise.id]?.trim())) return;
    const result = await complete(snapshot.groupId, { answers: snapshot.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: answers[item.exercise.id] ?? '' })) });
    const limitations = [...new Set(result.items.filter((item) => item.isCorrect === null).map((item) => item.feedback))];
    setNotice(`Retest đã lưu: ${result.scored}/${result.total} objective. ${limitations.join(' ')}`);
  }
  return <section className="panel progress-report" aria-labelledby="diagnostic-retest-title">
    <div className="panel-heading"><div><span className="section-label">Diagnostic retest</span><h2 id="diagnostic-retest-title">Đo lại một kỹ năng</h2></div></div>
    <div className="form-actions"><select aria-label="Kỹ năng retest" value={skill} onChange={(event) => setSkill(event.target.value as Skill)}>{practiceSkills.map((item) => <option key={item} value={item}>{skillLabel[item]}</option>)}</select><button className="button button-secondary button-compact" type="button" onClick={() => void begin()}>Bắt đầu retest</button></div>
    {snapshot && snapshot.items.length > 0 && <div className="diagnostic-list">{snapshot.items.map((item) => <label key={item.exercise.id}>{item.exercise.promptMarkdown}{item.exercise.options.length ? <select value={answers[item.exercise.id] ?? ''} onChange={(event) => setAnswers((current) => ({ ...current, [item.exercise.id]: event.target.value }))}><option value="">Chọn đáp án</option>{item.exercise.options.map((option) => <option key={option}>{option}</option>)}</select> : <textarea value={answers[item.exercise.id] ?? ''} onChange={(event) => setAnswers((current) => ({ ...current, [item.exercise.id]: event.target.value }))} />}</label>)}<button className="button button-primary" type="button" onClick={() => void finish()}>Lưu retest</button></div>}
    {notice && <p className="live-message" role="status">{notice}</p>}
  </section>;
}

function ErrorsPage() {
  const { errors, loadErrors, reviewError, error } = useAppStore();
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    void loadErrors();
  }, [loadErrors]);
  async function mark(id: string, correct: boolean) {
    setReviewing(id);
    try {
      await reviewError(id, correct);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Không lưu được review.');
    } finally {
      setReviewing(null);
    }
  }
  return (
    <div className="page">
      <PageHeader
        eyebrow="Memory"
        title="Error notebook"
        description="Xem các lỗi lặp lại, hiểu nguyên nhân và đánh dấu điều đã sửa."
      />
      {error && !errors.length ? (
        <ErrorState message={error} onRetry={() => void loadErrors()} />
      ) : errors.length ? (
        <div className="error-list">
          {errors.map((item) => (
            <div className="panel error-detail" key={item.id}>
              <div className="error-detail-head">
                <div>
                  <span className="tag tag-coral">{item.skill}</span>
                  <h2>{item.subtype.replaceAll('_', ' ')}</h2>
                </div>
                <div className="error-stat">
                  <strong>×{item.occurrenceCount}</strong>
                  <span>mastery {Math.round(item.masteryScore * 100)}%</span>
                </div>
              </div>
              <p className="quote">{item.sourceExcerpt || 'No excerpt saved.'}</p>
              <p>{item.correction}</p>
              <div className="error-review-actions">
                <button
                  className="button button-secondary"
                  onClick={() => void mark(item.id, true)}
                  disabled={reviewing === item.id}
                >
                  Đã sửa đúng
                </button>
                <button
                  className="text-button"
                  onClick={() => void mark(item.id, false)}
                  disabled={reviewing === item.id}
                >
                  Sai lại
                </button>
              </div>
              <span className="muted small">
                Seen {new Date(item.lastSeenAt).toLocaleDateString('vi-VN')} · {item.status}
              </span>
            </div>
          ))}
          {notice && (
            <p className="live-message" aria-live="polite">
              {notice}
            </p>
          )}
        </div>
      ) : (
        <div className="panel">
          <EmptyState text="Chưa có error event. Nộp bài Writing để tạo memory." />
        </div>
      )}
    </div>
  );
}

function VocabularyPage() {
  const { vocabulary, loadVocabulary, extractVocabulary, reviewVocabulary } = useAppStore();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [reviewRetry, setReviewRetry] = useState<{ id: string; recalled: boolean; used: boolean } | null>(null);
  useEffect(() => {
    void loadVocabulary();
  }, [loadVocabulary]);
  async function extract() {
    setBusy(true);
    setNotice('Đang trích xuất vocabulary…');
    setNoticeIsError(false);
    setReviewRetry(null);
    try {
      await extractVocabulary(text);
      setText('');
      setNotice('Đã trích xuất vocabulary.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Không trích xuất được vocabulary.');
      setNoticeIsError(true);
    } finally {
      setBusy(false);
    }
  }
  async function review(id: string, recalled: boolean, used: boolean) {
    setReviewBusyId(id);
    setNotice('Đang cập nhật vocabulary…');
    setNoticeIsError(false);
    try {
      await reviewVocabulary(id, recalled, used);
      setNotice('Đã cập nhật vocabulary.');
      setReviewRetry(null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Không cập nhật được vocabulary.');
      setNoticeIsError(true);
      setReviewRetry({ id, recalled, used });
    } finally {
      setReviewBusyId(null);
    }
  }
  return (
    <div className="page">
      <PageHeader
        eyebrow="Memory"
        title="Vocabulary in context"
        description="Lưu từ mới trong ngữ cảnh, ôn theo mức độ nhớ và đưa từ vào bài viết."
        action={<button className="button button-primary" type="button" onClick={() => navigate('/vocabulary/review')}>Ôn tập cloze <ChevronRight size={16} /></button>}
      />
      {notice && (
        <div className="mock-blockers" role={noticeIsError ? 'alert' : 'status'} aria-live="polite" aria-atomic="true">
          <p>{notice}</p>
          {noticeIsError && (
            <button
              className="button button-secondary"
              type="button"
              disabled={busy || reviewBusyId !== null}
              onClick={() => reviewRetry ? void review(reviewRetry.id, reviewRetry.recalled, reviewRetry.used) : void extract()}
            >
              Thử lại
            </button>
          )}
        </div>
      )}
      <section className="panel vocabulary-capture">
        <label htmlFor="vocab-source">Dán đoạn Writing hoặc lesson note</label>
        <textarea
          id="vocab-source"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Paste English context to extract useful words…"
        />
        <div className="editor-footer">
          <span className="muted small">
            Tối đa 8 từ dài trong mỗi lần trích xuất · duplicate lemma được gộp
          </span>
          <button
            className="button button-primary"
            onClick={() => void extract()}
            disabled={busy || text.trim().length < 10}
          >
            {busy ? 'Đang trích xuất…' : 'Extract vocabulary'}
          </button>
        </div>
      </section>
      <div className="vocabulary-list">
        {vocabulary.length ? (
          vocabulary.map((item) => (
            <VocabularyRow key={item.id} item={item} onReview={review} busy={reviewBusyId === item.id} />
          ))
        ) : (
          <div className="panel">
            <EmptyState text="Chưa có vocabulary. Trích xuất từ một đoạn Writing hoặc thêm qua API." />
          </div>
        )}
      </div>
    </div>
  );
}

function VocabularyRow({
  item,
  onReview,
  busy = false,
}: {
  item: VocabularyItemSnapshot;
  onReview: (id: string, recalled: boolean, used: boolean) => Promise<void>;
  busy?: boolean;
}) {
  return (
    <div className="panel vocabulary-row">
      <div>
        <span className="tag tag-green">{item.status}</span>
        <h2>{item.lemma}</h2>
        <p>{item.definition}</p>
      </div>
      <div className="vocabulary-meta">
        <span className="mono">{Math.round(item.masteryScore * 100)}%</span>
        <span className="muted small">
          seen {item.timesSeen} · recalled {item.timesRecalled}
        </span>
        <div className="error-review-actions">
          <button
            className="button button-secondary"
            onClick={() => void onReview(item.id, true, false)}
            disabled={busy}
          >
            {busy ? 'Đang lưu…' : 'Nhớ đúng'}
          </button>
          <button className="text-button" onClick={() => void onReview(item.id, true, true)} disabled={busy}>
            Dùng khi viết
          </button>
          <button className="text-button" onClick={() => void onReview(item.id, false, false)} disabled={busy}>
            Quên
          </button>
        </div>
      </div>
    </div>
  );
}

function VocabularyReviewPage() {
  const { vocabularyReview, vocabularyReviewLoading, vocabularyReviewError, loadVocabularyReview, submitVocabularyCloze } = useAppStore();
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [letters, setLetters] = useState<string[]>([]);
  const [lastResult, setLastResult] = useState<VocabularyReviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const queue = vocabularyReview?.items.filter((item) => !completedIds.has(item.id)) ?? [];
  const item = queue[0] ?? null;

  useEffect(() => {
    void loadVocabularyReview();
  }, [loadVocabularyReview]);

  useEffect(() => {
    if (!item) {
      setLetters([]);
      return;
    }
    setLetters(Array.from({ length: item.letterCount }, () => ''));
    inputRefs.current = [];
    window.requestAnimationFrame(() => inputRefs.current[0]?.focus());
  }, [item?.id, item?.letterCount]);

  function updateLetter(index: number, value: string) {
    const nextLetter = Array.from(value).at(-1) ?? '';
    setLetters((current) => current.map((letter, position) => position === index ? nextLetter : letter));
    if (nextLetter) inputRefs.current[index + 1]?.focus();
  }

  function handleLetterKey(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace' && !letters[index] && index > 0) inputRefs.current[index - 1]?.focus();
    if (event.key === 'ArrowLeft' && index > 0) inputRefs.current[index - 1]?.focus();
    if (event.key === 'ArrowRight' && index < letters.length - 1) inputRefs.current[index + 1]?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || busy || letters.some((letter) => !letter)) return;
    setBusy(true);
    setNotice('Đang lưu kết quả…');
    try {
      const result = await submitVocabularyCloze(item.id, letters.join(''));
      setLastResult(result);
      setCompletedIds((current) => new Set(current).add(item.id));
      setNotice(result.correct ? 'Chính xác. Từ này đã được dời lịch theo spaced recall.' : `Chưa đúng. Đáp án: ${result.expected}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Không lưu được kết quả ôn tập.');
    } finally {
      setBusy(false);
    }
  }

  if (vocabularyReviewLoading && !vocabularyReview) return <Loading />;
  if (vocabularyReviewError && !vocabularyReview) return <ErrorState message={vocabularyReviewError} onRetry={() => void loadVocabularyReview()} />;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Memory · spaced recall"
        title="Ôn tập từ vựng"
        description="Ôn những từ cần nhớ nhất hôm nay bằng bài điền chữ theo nghĩa và lịch nhắc thông minh."
        action={<NavLink className="button button-secondary" to="/vocabulary"><ChevronLeft size={16} /> Vocabulary</NavLink>}
      />
      <section className="panel vocabulary-review-summary" aria-live="polite">
        <div>
          <span className="section-label">Hàng đợi hôm nay</span>
          <strong>{queue.length ? `${queue.length} từ còn lại` : 'Đã hoàn thành hàng đợi'}</strong>
        </div>
        <span className="tag tag-amber">Đến hạn: {vocabularyReview?.dueCount ?? 0}</span>
      </section>
      {notice && <p className={`vocabulary-review-notice ${lastResult?.correct ? 'is-correct' : ''}`} role="status">{notice}</p>}
      {item ? (
        <form className="panel vocabulary-review-card" onSubmit={(event) => void submit(event)}>
          <div className="panel-heading">
            <div>
              <span className="section-label">Từ {((vocabularyReview?.items.length ?? 0) - queue.length) + 1}/{vocabularyReview?.items.length ?? 0}</span>
              <h2>{item.partOfSpeech ? `${item.partOfSpeech} · ` : ''}Điền từ còn thiếu</h2>
            </div>
            <span className="mono">mastery {Math.round(item.masteryScore * 100)}%</span>
          </div>
          <div className="vocabulary-review-prompt">
            <span className="section-label">English context</span>
            <p>{item.prompt}</p>
            <p className="muted"><strong>English:</strong> {item.definition}</p>
            <p className="muted"><strong>Tiếng Việt:</strong> {item.definitionVi ?? 'Chưa có nghĩa tiếng Việt đã lưu.'}</p>
          </div>
          <div className="vocabulary-letter-grid" aria-label={`Điền ${item.letterCount} ký tự`}>
            {letters.map((letter, index) => (
              <input
                key={`${item.id}-${index}`}
                ref={(element) => { inputRefs.current[index] = element; }}
                className="vocabulary-letter"
                value={letter}
                maxLength={1}
                inputMode="text"
                autoComplete="off"
                aria-label={`Ký tự ${index + 1} trong ${item.letterCount}`}
                onChange={(event) => updateLetter(index, event.target.value)}
                onKeyDown={(event) => handleLetterKey(index, event)}
              />
            ))}
          </div>
          <div className="editor-footer">
            <span className="muted small">Nhấn Tab hoặc mũi tên để di chuyển giữa các ô.</span>
            <button className="button button-primary" type="submit" disabled={busy || letters.some((letter) => !letter)}>
              {busy ? 'Đang lưu…' : 'Kiểm tra đáp án'}
            </button>
          </div>
        </form>
      ) : (
        <section className="panel vocabulary-review-empty">
          <h2>Không còn từ trong hàng đợi</h2>
          <p className="muted">Tạo thêm vocabulary hoặc quay lại khi từ đến lịch ôn tiếp theo.</p>
          <NavLink className="button button-secondary" to="/vocabulary">Quản lý vocabulary</NavLink>
        </section>
      )}
    </div>
  );
}

function SettingsPage() {
  const {
    provider,
    loadProvider,
    saveProvider,
    testProvider,
    updateProfile,
    resetLearningProgress,
    dashboard,
    loadDashboard,
  } = useAppStore();
  const [form, setForm] = useState<ProviderConfigInput>({
    name: 'Local Mock',
    providerType: 'MOCK',
    baseUrl: null,
    apiKey: null,
    strongModel: 'mock-ielts-examiner',
    fastModel: 'mock-ielts-tutor',
  });
  const [targets, setTargets] = useState({ overall: '7', listening: '6.5', reading: '6.5', writing: '6.5', speaking: '6.5', examDate: '' });
  const [notice, setNotice] = useState('');
  const [pendingAction, setPendingAction] = useState<'save' | 'test' | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');
  const [profileNoticeIsError, setProfileNoticeIsError] = useState(false);
  const [profileRetry, setProfileRetry] = useState<ProfileUpdate | null>(null);
  const [resetPhrase, setResetPhrase] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState('');
  const [resetNoticeIsError, setResetNoticeIsError] = useState(false);
  useEffect(() => {
    void loadProvider();
  }, [loadProvider]);
  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);
  useEffect(() => {
    if (dashboard)
      setTargets({
        overall: String(dashboard.profile.targetOverallBand),
        listening: String(dashboard.profile.targetListeningBand),
        reading: String(dashboard.profile.targetReadingBand),
        writing: String(dashboard.profile.targetWritingBand),
        speaking: String(dashboard.profile.targetSpeakingBand),
        examDate: dashboard.profile.targetDate?.slice(0, 10) ?? '',
      });
  }, [dashboard]);
  useEffect(() => {
    if (provider)
      setForm({
        name: provider.name,
        providerType: provider.providerType,
        baseUrl: provider.baseUrl,
        apiKey: provider.apiKey,
        strongModel: provider.strongModel,
        fastModel: provider.fastModel,
      });
  }, [provider]);
  async function save() {
    setPendingAction('save');
    setNotice('Đang lưu cấu hình provider…');
    try {
      await saveProvider(form);
      setNotice('Đã lưu cấu hình provider.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Không lưu được.');
    } finally {
      setPendingAction(null);
    }
  }
  async function test() {
    setPendingAction('test');
    setNotice('Đang kiểm tra kết nối…');
    try {
      const result = await testProvider(form);
      setNotice(result.message);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Connection test thất bại.');
    } finally {
      setPendingAction(null);
    }
  }
  async function saveProfile(input: ProfileUpdate) {
    setProfileBusy(true);
    setProfileNotice('Đang lưu mục tiêu…');
    setProfileNoticeIsError(false);
    setProfileRetry(null);
    try {
      await updateProfile(input);
      setProfileNotice('Đã lưu mục tiêu.');
    } catch (error) {
      setProfileNotice(error instanceof Error ? error.message : 'Không lưu được mục tiêu.');
      setProfileNoticeIsError(true);
      setProfileRetry(input);
    } finally {
      setProfileBusy(false);
    }
  }
  async function resetProgress() {
    if (resetPhrase !== 'RESET_LEARNING_PROGRESS' || resetBusy) return;
    if (!window.confirm('Xóa toàn bộ tiến độ và các phiên học gần đây để bắt đầu lại? Profile mục tiêu, provider, kho bài và Shadowing sẽ được giữ.')) return;
    setResetBusy(true);
    setResetNotice('Đang backup và reset tiến độ…');
    setResetNoticeIsError(false);
    try {
      const result = await resetLearningProgress();
      setResetPhrase('');
      setResetNotice(`Đã reset. Backup: ${result.backupPath}`);
    } catch (error) {
      setResetNotice(error instanceof Error ? error.message : 'Reset tiến độ thất bại.');
      setResetNoticeIsError(true);
    } finally {
      setResetBusy(false);
    }
  }
  return (
    <div className="page">
      <PageHeader
        eyebrow="Settings"
        title="Cấu hình local"
        description="Quản lý provider AI, mục tiêu học và reset tiến độ trong phạm vi local an toàn."
      />
      <div className="settings-grid">
        <section className="panel form-panel" aria-labelledby="model-provider-title">
          <h2 id="model-provider-title" className="section-label">
            Model provider
          </h2>
          <label>
            Tên cấu hình
            <input
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <label>
            Provider
            <select
              value={form.providerType}
              onChange={(event) =>
                setForm({
                  ...form,
                  providerType: event.target.value as ProviderConfigInput['providerType'],
                })
              }
            >
              <option value="MOCK">Mock</option>
              <option value="OPENAI_COMPATIBLE">OpenAI-compatible</option>
              <option value="OLLAMA">Ollama</option>
            </select>
          </label>
          <label>
            Base URL
            <input
              value={form.baseUrl ?? ''}
              onChange={(event) => setForm({ ...form, baseUrl: event.target.value || null })}
              placeholder="http://127.0.0.1:11434"
            />
          </label>
          <label>
            Strong model
            <input
              value={form.strongModel}
              onChange={(event) => setForm({ ...form, strongModel: event.target.value })}
            />
          </label>
          <label>
            Fast model
            <input
              value={form.fastModel}
              onChange={(event) => setForm({ ...form, fastModel: event.target.value })}
            />
          </label>
          <label>
            API key
            <input
              type="password"
              value={form.apiKey === 'configured' ? '' : (form.apiKey ?? '')}
              onChange={(event) => setForm({ ...form, apiKey: event.target.value || null })}
              placeholder={
                provider?.apiKeyConfigured
                  ? 'Đã cấu hình · nhập mới để thay'
                  : 'Không bắt buộc cho Mock/Ollama'
              }
            />
          </label>
          <div className="form-actions">
            <button
              className="button button-secondary"
              onClick={() => void test()}
              disabled={pendingAction !== null}
              aria-busy={pendingAction === 'test'}
            >
              {pendingAction === 'test' ? 'Đang kiểm tra…' : 'Test connection'}
            </button>
            <button
              className="button button-primary"
              onClick={() => void save()}
              disabled={pendingAction !== null}
              aria-busy={pendingAction === 'save'}
            >
              {pendingAction === 'save' ? 'Đang lưu…' : 'Lưu'}
            </button>
          </div>
          {notice && (
            <p className="live-message" role="status" aria-live="polite" aria-atomic="true">
              {notice}
            </p>
          )}
        </section>
        <section className="panel form-panel" aria-labelledby="learning-target-title">
          <h2 id="learning-target-title" className="section-label">
            Learning target
          </h2>
          <p className="muted">Mục tiêu ảnh hưởng trực tiếp tới allocation planner.</p>
          <label>
            Overall band
            <input
              type="number"
              min="0"
              max="9"
              step="0.5"
              value={targets.overall}
              onChange={(event) => setTargets({ ...targets, overall: event.target.value })}
              onBlur={() => {
                const value = Number(targets.overall);
                if (Number.isFinite(value)) void saveProfile({ targetOverallBand: value });
                else {
                  setProfileNotice('Overall band phải là số.');
                  setProfileNoticeIsError(true);
                }
              }}
            />
          </label>
          <label>
            Listening band
            <input
              type="number"
              min="0"
              max="9"
              step="0.5"
              value={targets.listening}
              onChange={(event) => setTargets({ ...targets, listening: event.target.value })}
              onBlur={() => {
                const value = Number(targets.listening);
                if (Number.isFinite(value)) void saveProfile({ targetListeningBand: value });
                else {
                  setProfileNotice('Listening band phải là số.');
                  setProfileNoticeIsError(true);
                }
              }}
            />
          </label>
          <label>
            Reading band
            <input
              type="number"
              min="0"
              max="9"
              step="0.5"
              value={targets.reading}
              onChange={(event) => setTargets({ ...targets, reading: event.target.value })}
              onBlur={() => {
                const value = Number(targets.reading);
                if (Number.isFinite(value)) void saveProfile({ targetReadingBand: value });
                else {
                  setProfileNotice('Reading band phải là số.');
                  setProfileNoticeIsError(true);
                }
              }}
            />
          </label>
          <label>
            Writing band
            <input
              type="number"
              min="0"
              max="9"
              step="0.5"
              value={targets.writing}
              onChange={(event) => setTargets({ ...targets, writing: event.target.value })}
              onBlur={() => {
                const value = Number(targets.writing);
                if (Number.isFinite(value)) void saveProfile({ targetWritingBand: value });
                else {
                  setProfileNotice('Writing band phải là số.');
                  setProfileNoticeIsError(true);
                }
              }}
            />
          </label>
          <label>
            Speaking band
            <input
              type="number"
              min="0"
              max="9"
              step="0.5"
              value={targets.speaking}
              onChange={(event) => setTargets({ ...targets, speaking: event.target.value })}
              onBlur={() => {
                const value = Number(targets.speaking);
                if (Number.isFinite(value)) void saveProfile({ targetSpeakingBand: value });
                else {
                  setProfileNotice('Speaking band phải là số.');
                  setProfileNoticeIsError(true);
                }
              }}
            />
          </label>
          <label>
            Exam date
            <input
              type="date"
              value={targets.examDate}
              onChange={(event) => {
                setTargets({ ...targets, examDate: event.target.value });
                void saveProfile({ targetDate: event.target.value || null });
              }}
            />
          </label>
          {profileNotice && (
            <div className="mock-blockers" role={profileNoticeIsError ? 'alert' : 'status'} aria-live="polite" aria-atomic="true">
              <p>{profileNotice}</p>
              {profileRetry && (
                <button className="button button-secondary" type="button" onClick={() => void saveProfile(profileRetry)} disabled={profileBusy}>
                  {profileBusy ? 'Đang lưu…' : 'Thử lại'}
                </button>
              )}
            </div>
          )}
          <div className="offline-note">
            <CircleAlert size={17} />
            <div>
              <strong>Offline-first</strong>
              <p>Không có provider vẫn xem được dashboard, lịch sử và error notebook.</p>
            </div>
          </div>
        </section>
        <section className="panel form-panel reset-panel" aria-labelledby="reset-learning-title">
          <h2 id="reset-learning-title" className="section-label">Reset hồ sơ học</h2>
          <p className="muted">Xóa skill history, study plans, error patterns, vocabulary, memories và toàn bộ phiên học gần đây, gồm cả Diagnostic. Giữ profile mục tiêu, provider, kho bài và dữ liệu Shadowing.</p>
          <label htmlFor="reset-learning-confirmation">Nhập chính xác `RESET_LEARNING_PROGRESS`</label>
          <input
            id="reset-learning-confirmation"
            value={resetPhrase}
            onChange={(event) => setResetPhrase(event.target.value)}
            placeholder="RESET_LEARNING_PROGRESS"
            autoComplete="off"
          />
          <button className="button button-danger" type="button" onClick={() => void resetProgress()} disabled={resetBusy || resetPhrase !== 'RESET_LEARNING_PROGRESS'}>
            {resetBusy ? 'Đang reset…' : 'Reset tiến độ học'}
          </button>
          {resetNotice && <p className="live-message" role={resetNoticeIsError ? 'alert' : 'status'} aria-live="polite">{resetNotice}</p>}
        </section>
      </div>
      <AgentRunPanel />
      <LearnerMemoryPanel />
    </div>
  );
}

export { App };

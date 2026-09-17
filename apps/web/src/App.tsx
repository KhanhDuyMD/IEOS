import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  BrainCircuit,
  ChartNoAxesCombined,
  ClipboardCheck,
  ClipboardList,
  ChevronRight,
  CircleAlert,
  ChevronLeft,
  Gauge,
  Headphones,
  Languages,
  Menu,
  Mic,
  MessageCircle,
  NotebookPen,
  Play,
  RotateCcw,
  Send,
  Settings,
  Square,
  Target,
  X,
} from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type {
  DashboardSnapshot,
  DiagnosticResultSnapshot,
  DiagnosticStartSnapshot,
  ErrorPatternSnapshot,
  MockResponse,
  MockResult,
  MockSessionOptions,
  MockSkill,
  MockStimulusRef,
  PlanAllocation,
  PracticeAttemptSnapshot,
  PracticeExerciseSnapshot,
  ProfileUpdate,
  ProviderConfigInput,
  ShadowingAttemptSnapshot,
  ShadowingCaption,
  ShadowingClipSnapshot,
  Skill,
  TutorMessage,
  VocabularyItemSnapshot,
  VocabularyReviewResult,
  WritingAssessment,
} from '@ielts/shared';
import { getPersistedMockSessionId, useAppStore } from './store';

const navItems = [
  { to: '/', label: 'Tổng quan', icon: Gauge },
  { to: '/learn', label: 'Học hôm nay', icon: BookOpen },
  { to: '/diagnostic', label: 'Diagnostic', icon: ClipboardCheck },
  { to: '/mock', label: 'Mock test', icon: ClipboardList },
  { to: '/practice', label: 'Luyện tập', icon: NotebookPen },
  { to: '/progress', label: 'Tiến độ', icon: ChartNoAxesCombined },
  { to: '/errors', label: 'Error notebook', icon: BrainCircuit },
  { to: '/vocabulary', label: 'Vocabulary', icon: Languages },
  { to: '/shadowing', label: 'Shadowing', icon: Headphones },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
];

const skillLabel: Record<Skill, string> = {
  LISTENING: 'Listening',
  READING: 'Reading',
  WRITING: 'Writing',
  SPEAKING: 'Speaking',
  GRAMMAR: 'Grammar',
  VOCABULARY: 'Vocabulary',
};

const mockSkills = ['LISTENING', 'READING', 'WRITING', 'SPEAKING'] as const;

const mockDifficultyOptions = [
  { value: 'ANY', label: 'Mọi mức độ', difficulty: undefined, enabled: true },
  { value: 'EASY', label: 'Dễ', difficulty: 3, enabled: true },
  { value: 'MEDIUM', label: 'Trung bình', difficulty: 5, enabled: true },
  { value: 'HARD', label: 'Khó', difficulty: 7, enabled: true },
] as const;

const mockFormOptions = [
  { value: 'ACADEMIC', label: 'IELTS Academic', enabled: true },
  { value: 'GENERAL_TRAINING', label: 'General Training · chưa có form', enabled: false },
] as const;

type MockDifficulty = (typeof mockDifficultyOptions)[number]['value'];
type MockForm = (typeof mockFormOptions)[number]['value'];

const practiceSkills = Object.keys(skillLabel) as Skill[];

function isSkill(value: string | null): value is Skill {
  return value !== null && practiceSkills.includes(value as Skill);
}

const learningSteps = [
  { id: 'recall', label: 'Recall', description: 'Ôn nhanh kiến thức cũ' },
  { id: 'lesson', label: 'Lesson', description: 'Nắm kiến thức mới' },
  { id: 'guided', label: 'Guided practice', description: 'Luyện tập có hướng dẫn' },
  { id: 'independent', label: 'Independent practice', description: 'Tự luyện theo mục tiêu' },
  { id: 'assessment', label: 'Assessment', description: 'Đo mức độ tiến bộ' },
  { id: 'feedback', label: 'Feedback', description: 'Xem lỗi và cách sửa' },
] as const;

type LearningStepId = (typeof learningSteps)[number]['id'];

type PracticeMode = Exclude<LearningStepId, 'recall' | 'feedback'>;

const practiceModeMeta: Record<PracticeMode, { label: string; description: string; instruction: string }> = {
  lesson: {
    label: 'Lesson',
    description: 'Đọc kiến thức và ví dụ trước khi trả lời bài luyện.',
    instruction: 'Mở note bài học, nắm ý chính, rồi thử câu hỏi bên dưới.',
  },
  guided: {
    label: 'Guided practice',
    description: 'Làm từng câu với tutor hỗ trợ khi cần.',
    instruction: 'Trả lời câu hỏi; gửi kết quả cho tutor để nhận gợi ý cụ thể.',
  },
  independent: {
    label: 'Independent practice',
    description: 'Tự hoàn thành bài trước khi xem gợi ý.',
    instruction: 'Tự giải quyết câu hỏi trước, sau đó kiểm tra feedback và note.',
  },
  assessment: {
    label: 'Assessment',
    description: 'Lưu câu trả lời làm bằng chứng tiến bộ.',
    instruction: 'Hoàn thành câu hỏi như một lần kiểm tra và lưu kết quả.',
  },
};

function isPracticeMode(value: string | null): value is PracticeMode {
  return value !== null && Object.prototype.hasOwnProperty.call(practiceModeMeta, value);
}

const defaultLearningSteps: LearningStepId[] = [
  'lesson',
  'guided',
  'independent',
  'assessment',
  'feedback',
];

const emptyMockResponse = (): MockResponse => ({ LISTENING: [], READING: [], WRITING: [], SPEAKING: [] });

function formatMockTimer(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainder = safeSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function localStimulusUrl(ref: string, kind: MockStimulusRef['kind']): string | null {
  const value = ref.trim().replaceAll('\\', '/');
  if (!value || value.includes('\0') || value.startsWith('/') || value.startsWith('//') || /^[A-Za-z]:/.test(value) || value.split('/').some((segment) => segment === '..')) return null;
  if (/^src-[a-z0-9]+$/i.test(value)) {
    const params = new URLSearchParams({ sourceId: value });
    return `/api/v1/local-content?${params.toString()}`;
  }
  const approvedPath = /^(?:CAMBRIDGE IELTS|COACHING FLY19|Edmicro IELTS - Tài liệu học viên|Sách IELTS|content|data\/content|media|assets)\//i.test(value);
  const validExtension = kind === 'AUDIO' ? /\.(?:mp3|wav|ogg|m4a|webm)$/i.test(value) : /\.pdf$/i.test(value);
  if (!approvedPath || !validExtension) return null;
  const params = new URLSearchParams({ ref: value });
  return `/api/v1/local-content?${params.toString()}`;
}

function localRecordingUrl(ref: string): string | null {
  const value = ref.trim();
  return /^\/api\/v1\/mock\/sessions\/[A-Za-z0-9_-]{1,120}\/recordings\/[A-Za-z0-9_-]{1,120}$/.test(value) ? value : null;
}

function LocalAudioPlayer({ url, label }: { url: string; label: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const audio = new Audio(url);
    audio.preload = 'none';
    audioRef.current = audio;
    const onEnded = () => setPlaying(false);
    const onError = () => {
      setPlaying(false);
      setError('Không phát được audio trong browser này. Dùng link mở audio.');
    };
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    return () => {
      audio.pause();
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      audioRef.current = null;
    };
  }, [url]);

  async function toggle(): Promise<void> {
    const audio = audioRef.current;
    if (!audio) return;
    setError('');
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setError('Browser chặn phát audio. Dùng link mở audio.');
    }
  }

  return (
    <div className="audio-stimulus-actions">
      <button className="button button-secondary" type="button" onClick={() => void toggle()} aria-label={label} aria-pressed={playing}>
        {playing ? 'Tạm dừng audio' : 'Phát audio'}
      </button>
      <a className="text-button" href={url} target="_blank" rel="noopener noreferrer">Mở audio</a>
      {error && <span className="speech-status" role="status">{error}</span>}
    </div>
  );
}

function MockStimuli({ stimuli }: { stimuli: MockStimulusRef[] }) {
  return stimuli.map((stimulus) => {
    const url = localStimulusUrl(stimulus.ref, stimulus.kind);
    if (stimulus.kind === 'AUDIO') {
      return (
        <div className="skill-lesson-note" key={`${stimulus.kind}:${stimulus.ref}`}>
          <strong>Audio stimulus</strong>
          {url ? (
            <LocalAudioPlayer url={url} label={`Audio stimulus ${stimulus.ref}`} />
          ) : (
            <p className="muted small">Ref audio không phải đường dẫn local được phép: <code>{stimulus.ref}</code></p>
          )}
        </div>
      );
    }
    return (
      <div className="skill-lesson-note" key={`${stimulus.kind}:${stimulus.ref}`}>
        <strong>Passage stimulus</strong>
        <p className="muted small">Nội dung giữ theo source ref, không tự tạo passage.</p>
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer">Mở passage cục bộ</a>
        ) : (
          <p className="muted small">Ref passage không phải đường dẫn local được phép: <code>{stimulus.ref}</code></p>
        )}
      </div>
    );
  });
}

function MockResultPanel({ result }: { result: MockResult }) {
  return (
    <section className="panel mock-result" aria-labelledby="mock-result-title">
      <div className="panel-heading">
        <div>
          <span className="section-label">Kết quả đã lưu</span>
          <h3 id="mock-result-title">Mock Test result</h3>
        </div>
        <span className="tag tag-green">SUBMITTED</span>
      </div>
      <p className="muted">
        Nộp lúc {new Date(result.submittedAt).toLocaleString('vi-VN')}. Writing chưa chấm; Speaking dùng transcript qua examiner và chỉ hiển thị band khi agent trả output hợp lệ.
      </p>
      <div className="mock-sections">
        {mockSkills.map((skill) => {
          const section = result.sections[skill];
          const scored = (skill === 'LISTENING' || skill === 'READING') && section.status === 'SCORED';
          const assessed = section.status === 'ASSESSED';
          return (
            <article className="mock-section" key={skill}>
              <strong>{skillLabel[skill]}</strong>
              <span className="mono">{scored ? `${section.correct} đúng · ${section.incorrect} sai` : assessed ? `Band ${section.assessment.overallBand.toFixed(1)}` : 'UNGRADED'}</span>
              <small>
                Đã trả lời {section.answered} · Chưa trả lời {section.unanswered} · Không hợp lệ {section.invalid}
              </small>
            </article>
          );
        })}
      </div>
      {result.sections.SPEAKING.status === 'ASSESSED' && (
        <div className="mock-assessment-detail">
          <strong>Speaking examiner</strong>
          <span>Fluency {result.sections.SPEAKING.assessment.fluencyCoherence.toFixed(1)} · Lexical {result.sections.SPEAKING.assessment.lexicalResource.toFixed(1)} · Grammar {result.sections.SPEAKING.assessment.grammaticalRangeAccuracy.toFixed(1)} · Pronunciation {result.sections.SPEAKING.assessment.pronunciation.toFixed(1)}</span>
          <small>{result.sections.SPEAKING.assessment.priorityProblems.join(' · ')}</small>
        </div>
      )}
      <p className="muted small">
        Objective tổng: {result.totals.correct} đúng · {result.totals.incorrect} sai · {result.totals.unanswered} chưa trả lời · {result.totals.invalid} không hợp lệ.
      </p>
    </section>
  );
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
          <div className="topbar-actions"><span className="provider-status"><span className="status-dot" /> {provider?.name ?? 'Local Mock'}</span><NavLink className="topbar-settings" to="/settings" aria-label="Mở cài đặt"><Settings size={17} /></NavLink></div>
        </header>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/learn" element={<LearnPage />} />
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
        {navItems.slice(0, 5).map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}><Icon size={18} /><span>{label}</span></NavLink>)}
      </nav>
    </div>
  );
}

function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="lede">{description}</p>
      </div>
      {action}
    </header>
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
        description="Một phiên đúng trọng tâm hôm nay tốt hơn mười tab đang mở."
        action={
          <button className="button button-primary" onClick={() => navigate('/practice')}>
            <NotebookPen size={17} /> Bắt đầu viết <ChevronRight size={16} />
          </button>
        }
      />
      <section className="dashboard-grid" aria-label="Tóm tắt năng lực">
        <div className="hero-card">
          <div>
            <p className="eyebrow light">Mục tiêu Overall</p>
            <div className="hero-number">{dashboard.profile.targetOverallBand.toFixed(1)}</div>
            <p className="hero-note">Academic IELTS · đích mặc định</p>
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
            <span className="mono">50 MIN</span>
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
  const gap = Math.max(0, skill.targetBand - skill.estimatedBand);
  return (
    <div className="skill-card">
      <div className="skill-card-top">
        <span className={`skill-pip pip-${skill.skill.toLowerCase()}`} />
        <span>{skillLabel[skill.skill]}</span>
        <span className="mono band-value">{skill.estimatedBand.toFixed(1)}</span>
      </div>
      <div className="progress-track">
        <span style={{ width: `${Math.min(100, (skill.estimatedBand / 9) * 100)}%` }} />
      </div>
      <div className="skill-meta">
        <span>đích {skill.targetBand.toFixed(1)}</span>
        <span>{gap > 0 ? `gap ${gap.toFixed(1)}` : 'đạt đích'}</span>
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
      </div>
    </div>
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
function EmptyState({ text }: { text: string }) {
  return <div className="empty-state">{text}</div>;
}
function Loading() {
  return (
    <div className="page">
      <div className="skeleton skeleton-header" />
      <div className="skeleton skeleton-block" />
      <div className="skeleton skeleton-block" />
    </div>
  );
}
function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="page">
      <div className="error-state" role="alert">
        <CircleAlert />
        <h2>Không kết nối được dữ liệu</h2>
        <p>{message}</p>
        <button autoFocus className="button button-secondary" onClick={onRetry}>
          Thử lại
        </button>
      </div>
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
        description="Kế hoạch sinh từ khoảng cách band, độ tin cậy và lỗi lặp lại."
      />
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
      <section className="learn-layout">
        <div className="panel plan-large">
          <div className="panel-heading">
            <span className="section-label">50 phút hôm nay</span>
            <span className="tag tag-green">Adaptive</span>
          </div>
          <h2>{allocations[0]?.objective ?? 'Hoàn thành diagnostic để tạo mục tiêu.'}</h2>
          <p className="lede">
            {dashboard?.plan?.rationale ?? 'SQLite sẽ lưu baseline đầu tiên sau phiên đánh giá.'}
          </p>
          {allocations.map((allocation) => (
            <PlanRow key={allocation.skill} allocation={allocation} />
          ))}
        </div>
        <div className="panel principle-card">
          <p className="eyebrow">Nguyên tắc</p>
          <h2>Chat không phải source of truth.</h2>
          <p>
            Tiến bộ, lỗi và kế hoạch nằm trong state có cấu trúc. Mỗi assessment thêm bằng chứng;
            không xóa lịch sử.
          </p>
          <div className="quote-mark">“</div>
        </div>
      </section>
    </div>
  );
}

function MockPage() {
  const navigate = useNavigate();
  const readiness = useAppStore((state) => state.mockReadiness);
  const readinessLoading = useAppStore((state) => state.mockReadinessLoading);
  const readinessError = useAppStore((state) => state.mockReadinessError);
  const mockSession = useAppStore((state) => state.mockSession);
  const mockSessionLoading = useAppStore((state) => state.mockSessionLoading);
  const mockSessionError = useAppStore((state) => state.mockSessionError);
  const loadMockReadiness = useAppStore((state) => state.loadMockReadiness);
  const prepareMockSession = useAppStore((state) => state.prepareMockSession);
  const startMockSession = useAppStore((state) => state.startMockSession);
  const loadMockSession = useAppStore((state) => state.loadMockSession);
  const saveMockResponses = useAppStore((state) => state.saveMockResponses);
  const submitMockSession = useAppStore((state) => state.submitMockSession);
  const [response, setResponse] = useState<MockResponse>(emptyMockResponse);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [clock, setClock] = useState(() => Date.now());
  const [recordingQuestionId, setRecordingQuestionId] = useState<string | null>(null);
  const [transcribingQuestionId, setTranscribingQuestionId] = useState<string | null>(null);
  const [mockSttStatus, setMockSttStatus] = useState('');
  const [mockDifficulty, setMockDifficulty] = useState<MockDifficulty>('ANY');
  const [mockForm, setMockForm] = useState<MockForm>('ACADEMIC');
  const hydratedSessionId = useRef<string | null>(null);
  const mockRecorderRef = useRef<MediaRecorder | null>(null);
  const mockMediaStreamRef = useRef<MediaStream | null>(null);
  const mockAudioChunksRef = useRef<Blob[]>([]);
  const mockRecordingDoneRef = useRef<Promise<void> | null>(null);
  const resolveMockRecordingRef = useRef<(() => void) | null>(null);
  const mockDisposedRef = useRef(false);
  const leavingMockRef = useRef(false);
  const expiredSessionRef = useRef<string | null>(null);
  const mockHistoryRef = useRef<{ href: string; state: unknown } | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const latestResponseRef = useRef(response);
  const stopMockRecording = useCallback(() => {
    const recorder = mockRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    return mockRecordingDoneRef.current ?? Promise.resolve();
  }, []);

  const leaveMock = useCallback(async () => {
    await stopMockRecording();
    if (!mockSession || mockSession.status !== 'ACTIVE') return true;
    try {
      const submitted = await submitMockSession(mockSession.id, latestResponseRef.current);
      return submitted.status === 'SUBMITTED';
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể nộp Mock Test trước khi rời trang.');
      return false;
    }
  }, [mockSession?.id, mockSession?.status, stopMockRecording, submitMockSession]);

  useEffect(() => {
    void loadMockReadiness();
    const sessionId = getPersistedMockSessionId();
    if (!sessionId) return;
    void loadMockSession(sessionId)
      .then((session) => {
        if (session.status === 'ACTIVE') setMessage('Đã khôi phục phiên Mock.');
      })
      .catch((error) => setMessage(error instanceof Error ? error.message : 'Không khôi phục được phiên Mock đã lưu.'));
  }, [loadMockReadiness, loadMockSession]);
  useEffect(() => {
    if (!mockSession || hydratedSessionId.current === mockSession.id) return;
    hydratedSessionId.current = mockSession.id;
    setResponse(mockSession.response);
  }, [mockSession]);
  useEffect(() => {
    latestResponseRef.current = response;
  }, [response]);
  useEffect(() => {
    if (!mockSession || mockSession.status !== 'ACTIVE') return;
    const tick = window.setInterval(() => setClock(Date.now()), 1000);
    const refresh = window.setInterval(() => {
      void loadMockSession(mockSession.id).catch((error) => setMessage(error instanceof Error ? error.message : 'Không tải được trạng thái Mock Test.'));
    }, 15000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(refresh);
    };
  }, [loadMockSession, mockSession?.id, mockSession?.status]);
  useEffect(() => {
    if (!mockSession || mockSession.status !== 'ACTIVE' || hydratedSessionId.current !== mockSession.id) return;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void saveMockResponses(mockSession.id, latestResponseRef.current)
        .then(() => setMessage('Đã tự động lưu câu trả lời.'))
        .catch((error) => setMessage(error instanceof Error ? error.message : 'Không tự động lưu được câu trả lời.'));
    }, 700);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [response, saveMockResponses, mockSession?.id, mockSession?.status]);
  useEffect(() => {
    if (!mockSession || mockSession.status !== 'ACTIVE') return;
    const warning = 'Bạn đang làm Mock Test. Rời trang sẽ nộp phần thi hiện tại.';
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (leavingMockRef.current) return;
      event.preventDefault();
      event.returnValue = warning;
    };
    const flushOnPageHide = () => {
      if (leavingMockRef.current) return;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      void stopMockRecording();
      void submitMockSession(mockSession.id, latestResponseRef.current, true).catch(() => undefined);
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    window.addEventListener('pagehide', flushOnPageHide);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      window.removeEventListener('pagehide', flushOnPageHide);
    };
  }, [mockSession?.id, mockSession?.status, saveMockResponses, stopMockRecording, submitMockSession]);
  useEffect(() => {
    if (!mockSession || mockSession.status !== 'ACTIVE') return;
    const handleInternalNavigation = (event: MouseEvent) => {
      if (leavingMockRef.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target.closest('a') as HTMLAnchorElement | null : null;
      if (!target || target.hasAttribute('download') || (target.getAttribute('target') && target.getAttribute('target') !== '_self')) return;
      const destination = new URL(target.href, window.location.href);
      const current = new URL(window.location.href);
      if (destination.origin !== current.origin || destination.href === current.href) return;
      event.preventDefault();
      event.stopPropagation();
      if (!window.confirm('Bạn đang làm Mock Test. Rời trang sẽ nộp phần thi hiện tại. Tiếp tục?')) return;
      leavingMockRef.current = true;
      void leaveMock().then((canLeave) => {
        if (!canLeave) {
          leavingMockRef.current = false;
          return;
        }
        navigate(`${destination.pathname}${destination.search}${destination.hash}`);
      });
    };
    document.addEventListener('click', handleInternalNavigation, true);
    return () => document.removeEventListener('click', handleInternalNavigation, true);
  }, [leaveMock, mockSession?.id, mockSession?.status, navigate]);
  useEffect(() => {
    if (!mockSession || mockSession.status !== 'ACTIVE') return;
    mockHistoryRef.current = { href: window.location.href, state: window.history.state };
    const handlePopState = (event: PopStateEvent) => {
      if (leavingMockRef.current) return;
      const target = window.location.href;
      const current = mockHistoryRef.current;
      if (!current || target === current.href) return;
      event.stopImmediatePropagation();
      window.history.pushState(current.state, '', current.href);
      if (!window.confirm('Bạn đang làm Mock Test. Rời trang sẽ nộp phần thi hiện tại. Tiếp tục?')) return;
      leavingMockRef.current = true;
      void leaveMock().then((canLeave) => {
        if (canLeave) window.location.assign(target);
        else leavingMockRef.current = false;
      });
    };
    window.addEventListener('popstate', handlePopState, true);
    return () => window.removeEventListener('popstate', handlePopState, true);
  }, [leaveMock, mockSession?.id, mockSession?.status]);
  useEffect(() => {
    mockDisposedRef.current = false;
    return () => {
      mockDisposedRef.current = true;
      void stopMockRecording();
      mockMediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mockRecorderRef.current = null;
      mockMediaStreamRef.current = null;
    };
  }, []);

  const remainingSeconds = mockSession?.status === 'ACTIVE' && mockSession.expiresAt
    ? Math.max(0, Math.min(mockSession.remainingSeconds, Math.ceil((Date.parse(mockSession.expiresAt) - clock) / 1000)))
    : 0;
  const mockVoiceBusy = recordingQuestionId !== null || transcribingQuestionId !== null;

  useEffect(() => {
    if (!mockSession || mockSession.status !== 'ACTIVE' || !mockSession.expiresAt || remainingSeconds > 0 || expiredSessionRef.current === mockSession.id) return;
    expiredSessionRef.current = mockSession.id;
    void loadMockSession(mockSession.id).catch((error) => setMessage(error instanceof Error ? error.message : 'Không tải được trạng thái Mock Test sau khi hết giờ.'));
  }, [loadMockSession, mockSession?.expiresAt, mockSession?.id, mockSession?.status, remainingSeconds]);

  function retryMockLoad() {
    if (readinessError) {
      void loadMockReadiness();
      return;
    }
    const sessionId = getPersistedMockSessionId();
    if (mockSessionError && sessionId) {
      void loadMockSession(sessionId);
      return;
    }
    void loadMockReadiness();
  }

  function answerFor(skill: MockSkill, exerciseId: string): string {
    const item = response[skill].find((entry) => entry.exerciseId === exerciseId);
    return item?.answer ?? item?.transcript ?? '';
  }

  function updateAnswer(skill: MockSkill, exerciseId: string, answer: string) {
    setResponse((current) => {
      const existing = current[skill].find((item) => item.exerciseId === exerciseId);
      const nextItem = { ...existing, exerciseId, answer };
      const nextResponse = {
        ...current,
        [skill]: existing
          ? current[skill].map((item) => item.exerciseId === exerciseId ? nextItem : item)
          : [...current[skill], nextItem],
      };
      latestResponseRef.current = nextResponse;
      return nextResponse;
    });
  }

  async function toggleMockRecording(questionId: string) {
    if (recordingQuestionId === questionId) {
      await stopMockRecording();
      return;
    }
    if (recordingQuestionId || transcribingQuestionId) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMockSttStatus('Trình duyệt chưa hỗ trợ ghi âm local.');
      return;
    }
    const question = mockSession?.questions.SPEAKING.find((item) => item.id === questionId);
    if (!question || question.part === null || (question.part !== 'PART_1' && question.part !== 'PART_2' && question.part !== 'PART_3')) {
      setMockSttStatus('Không xác định được Speaking Part của câu hỏi.');
      return;
    }
    const sessionId = mockSession?.id;
    if (!sessionId) {
      setMockSttStatus('Không có phiên Mock đang hoạt động.');
      return;
    }
    const part = question.part;
    const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg']
      .find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      setMockSttStatus('Trình duyệt không có định dạng audio local được hỗ trợ.');
      return;
    }
    let stream: MediaStream | null = null;
    try {
      setMockSttStatus('Đang xin quyền microphone…');
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType });
      mockAudioChunksRef.current = [];
      mockMediaStreamRef.current = stream;
      mockRecorderRef.current = recorder;
      mockRecordingDoneRef.current = new Promise<void>((resolve) => {
        resolveMockRecordingRef.current = resolve;
      });
      recorder.ondataavailable = (event) => {
        if (event.data.size) mockAudioChunksRef.current.push(event.data);
      };
      recorder.onerror = () => setMockSttStatus('Không ghi được audio.');
      recorder.onstop = () => {
        const finish = async () => {
          setRecordingQuestionId(null);
          stream?.getTracks().forEach((track) => track.stop());
          mockMediaStreamRef.current = null;
          mockRecorderRef.current = null;
          const blob = new Blob(mockAudioChunksRef.current, { type: recorder.mimeType || mimeType });
          mockAudioChunksRef.current = [];
          if (!blob.size || mockDisposedRef.current) return;
          setTranscribingQuestionId(questionId);
          setMockSttStatus('Đang lưu audio và chuyển bằng Whisper local…');
          try {
            const query = new URLSearchParams({ exerciseId: questionId, part, transcribe: 'true' });
            const contentType = (blob.type || mimeType).split(';')[0]?.trim() || mimeType;
            const recordingResponse = await fetch(`/api/v1/mock/sessions/${encodeURIComponent(sessionId)}/recordings?${query.toString()}`, {
              method: 'POST',
              headers: { 'content-type': contentType },
              body: blob,
            });
            const body = (await recordingResponse.json().catch(() => ({}))) as { recordingRef?: unknown; transcript?: unknown; error?: { message?: string } };
            if (!recordingResponse.ok) throw new Error(body.error?.message ?? 'Không lưu được audio Mock Speaking.');
            const recordingRef = typeof body.recordingRef === 'string' ? localRecordingUrl(body.recordingRef) : null;
            if (!recordingRef) throw new Error('Server trả recordingRef không hợp lệ.');
            const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
            if (mockDisposedRef.current) return;
            setResponse((current) => {
              const existing = current.SPEAKING.find((item) => item.exerciseId === questionId);
              const nextItem = { ...existing, exerciseId: questionId, answer: transcript || existing?.answer || '', transcript, recordingRef, part };
              const nextResponse = {
                ...current,
                SPEAKING: existing
                  ? current.SPEAKING.map((item) => item.exerciseId === questionId ? nextItem : item)
                  : [...current.SPEAKING, nextItem],
              };
              latestResponseRef.current = nextResponse;
              return nextResponse;
            });
            setMockSttStatus(transcript ? 'Đã lưu audio và transcript local.' : 'Đã lưu audio local; Whisper chưa trả transcript.');
          } catch (error) {
            if (!mockDisposedRef.current) setMockSttStatus(error instanceof Error ? error.message : 'STT local thất bại.');
          } finally {
            if (!mockDisposedRef.current) setTranscribingQuestionId(null);
          }
        };
        void finish().finally(() => {
          resolveMockRecordingRef.current?.();
          resolveMockRecordingRef.current = null;
          mockRecordingDoneRef.current = null;
        });
      };
      recorder.start();
      setRecordingQuestionId(questionId);
      setMockSttStatus('Đang ghi âm local…');
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      const errorDetails = error instanceof Error ? `${error.name} ${error.message}` : '';
      const message = /permission denied|notallowed|permissiondenied/i.test(errorDetails)
        ? 'Microphone bị từ chối. Cho phép microphone cho 127.0.0.1 rồi thử lại.'
        : error instanceof Error ? error.message : 'Không được cấp quyền microphone.';
      resolveMockRecordingRef.current?.();
      resolveMockRecordingRef.current = null;
      mockRecordingDoneRef.current = null;
      mockRecorderRef.current = null;
      mockMediaStreamRef.current = null;
      setMockSttStatus(message);
    }
  }

  async function start() {
    if (!mockSession || mockSession.status !== 'CREATED') return;
    setBusy(true);
    setMessage('');
    try {
      const session = await startMockSession(mockSession.id);
      setResponse(session.response);
      setMessage('Đã bắt đầu làm bài. Timer đã chạy.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không bắt đầu được Mock Test.');
    } finally {
      setBusy(false);
    }
  }

  async function createForm() {
    const selected = mockDifficultyOptions.find((option) => option.value === mockDifficulty);
    const options: MockSessionOptions = {
      form: mockForm,
      ...(selected?.difficulty === undefined ? {} : { difficulty: selected.difficulty }),
    };
    setBusy(true);
    setMessage('');
    try {
      const session = await prepareMockSession(options);
      setResponse(session.response);
      setMessage('Đã tạo bộ đề. Bấm Bắt đầu làm bài để chạy timer.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tạo được bộ đề.');
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!mockSession) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setBusy(true);
    try {
      const submitted = await submitMockSession(mockSession.id, response);
      setMessage(submitted.status === 'SUBMITTED' ? 'Đã nộp Mock Test và lưu câu trả lời.' : 'Mock Test chưa hoàn tất.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không nộp được Mock Test.');
    } finally {
      setBusy(false);
    }
  }

  if (readinessError) return <ErrorState message={readinessError} onRetry={() => void loadMockReadiness()} />;
  if (mockSessionError && !mockSession) return <ErrorState message={mockSessionError} onRetry={retryMockLoad} />;
  if (!readiness && readinessLoading) return <Loading />;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Mock test"
        title="IELTS Academic Mock Test"
        description="Form readiness gate trước khi mở timer, autosave và submit chính thức."
      />
      {readiness ? (
        <section className="panel mock-readiness" aria-labelledby="mock-readiness-title">
          <div className="panel-heading">
            <div>
              <span className="section-label">{readiness.id}</span>
              <h2 id="mock-readiness-title">{readiness.title}</h2>
            </div>
            <span className="tag tag-amber">{readiness.status}</span>
          </div>
          <p className="muted">Thời lượng dự kiến: {Math.round(readiness.durationSeconds / 60)} phút.</p>
          <div className="mock-config" aria-label="Cấu hình Mock Test">
            <div className="mock-config-grid">
              <label htmlFor="mock-difficulty">
                Độ khó
                <select
                  id="mock-difficulty"
                  value={mockDifficulty}
                   disabled={busy || mockSession?.status === 'ACTIVE' || mockSession?.status === 'CREATED'}
                  onChange={(event) => setMockDifficulty(event.target.value as MockDifficulty)}
                >
                  {mockDifficultyOptions.map((option) => <option key={option.value} value={option.value} disabled={!option.enabled}>{option.label}</option>)}
                </select>
              </label>
              <label htmlFor="mock-form">
                Form
                <select
                  id="mock-form"
                  value={mockForm}
                   disabled={busy || mockSession?.status === 'ACTIVE' || mockSession?.status === 'CREATED'}
                  onChange={(event) => setMockForm(event.target.value as MockForm)}
                >
                  {mockFormOptions.map((option) => <option key={option.value} value={option.value} disabled={!option.enabled}>{option.label}</option>)}
                </select>
              </label>
            </div>
             <p className="mock-config-note">Tạo bộ đề sẽ khóa câu hỏi trước. Timer chỉ chạy sau khi bấm Bắt đầu làm bài.</p>
          </div>
          <div className="mock-sections">
            {readiness.sections.map((section) => (
              <div className="mock-section" key={section.skill}>
                <strong>{skillLabel[section.skill]}</strong>
                <span>{section.available}/{section.required} câu</span>
                <small>{section.hasStimulus ? 'Stimulus đã có' : 'Thiếu stimulus'}</small>
              </div>
            ))}
          </div>
          {readiness.blockers.length > 0 && <div className="mock-blockers" role="status">
            <h3>Chưa thể bắt đầu</h3>
            {readiness.blockers.map((blocker) => <p key={blocker}>• {blocker}</p>)}
          </div>}
            <div className="mock-actions">
              {mockSession?.status === 'ACTIVE' ? (
                <button className="button button-secondary" type="button" disabled>Đang làm bài</button>
              ) : mockSession?.status === 'CREATED' ? (
                <button className="button button-primary" type="button" disabled={busy} onClick={() => void start()}>
                  {busy ? 'Đang bắt đầu…' : 'Bắt đầu làm bài'}
                </button>
              ) : (
                <button
                  className="button button-primary"
                  type="button"
                  disabled={busy || readiness.status !== 'READY'}
                  title={readiness.status === 'READY' ? 'Tạo bộ đề, chưa chạy timer' : 'Form chưa đạt readiness gate'}
                  onClick={() => void createForm()}
                >
                  {busy ? 'Đang tạo bộ đề…' : readiness.status === 'READY' ? 'Tạo bộ đề' : 'Chưa sẵn sàng'}
                </button>
              )}
            </div>
           {message && mockSession?.status !== 'ACTIVE' && <p className="live-message" role="status" aria-live="polite">{message}</p>}
        </section>
      ) : (
        <Loading />
      )}
      {mockSession && (
        <section className="panel" aria-labelledby="mock-session-title">
          <div className="panel-heading">
            <div>
              <span className="section-label">Phiên Mock</span>
              <h2 id="mock-session-title">{mockSession.status === 'CREATED' ? 'Bộ đề đã sẵn sàng' : mockSession.status === 'ACTIVE' ? 'Đang làm bài' : mockSession.status === 'SUBMITTED' ? 'Đã nộp bài' : 'Đã hết giờ'}</h2>
            </div>
            <span className={`tag ${mockSession.status === 'ACTIVE' ? 'tag-amber' : 'tag-green'}`}>
              {mockSession.status === 'CREATED' ? 'CHƯA BẮT ĐẦU' : mockSession.status === 'ACTIVE' ? formatMockTimer(remainingSeconds) : mockSession.status}
            </span>
          </div>
          <p className="muted">{mockSession.status === 'CREATED' ? 'Bộ đề đã khóa. Bấm Bắt đầu làm bài để chạy timer.' : 'Timer lấy từ `expiresAt` do server cấp. Autosave sau mỗi thay đổi.'}</p>
          {mockSession.result && <MockResultPanel result={mockSession.result} />}
          {mockSessionError && (
            <div className="mock-blockers" role="alert">
              <p>{mockSessionError}</p>
              <button className="button button-secondary" type="button" onClick={() => void loadMockSession(mockSession.id)} disabled={mockSessionLoading}>
                {mockSessionLoading ? 'Đang tải…' : 'Thử lại'}
              </button>
            </div>
          )}
          {mockSession.status === 'ACTIVE' && <div className="mock-submit-bar" aria-live="polite">
            <div className="mock-submit-copy">
              <strong>Hoàn thành phần thi</strong>
              <span>Submit lưu toàn bộ câu trả lời hiện tại.</span>
              {message && <span className="mock-submit-message" role="status">{message}</span>}
            </div>
            <button
              className="button button-primary"
              type="button"
              disabled={busy || mockVoiceBusy || mockSession.status !== 'ACTIVE' || remainingSeconds === 0}
              onClick={() => void submit()}
            >
              {mockSession.status === 'ACTIVE' ? 'Hoàn thành phần thi và nộp' : mockSession.status === 'SUBMITTED' ? 'Đã nộp Mock Test' : 'Mock Test hết giờ'}
            </button>
          </div>}
          {mockSkills.map((skill) => (
            <section className="panel skill-practice-panel" key={skill} aria-labelledby={`mock-${skill.toLowerCase()}`}>
              <div className="panel-heading">
                <h3 id={`mock-${skill.toLowerCase()}`}>{skillLabel[skill]}</h3>
                <span className="mono">{mockSession.questions[skill].length} câu</span>
              </div>
              {mockSession.questions[skill].map((question, index) => {
                const value = answerFor(skill, question.id);
                const questionLabelId = `mock-question-${skill.toLowerCase()}-${question.id}`;
                const answerId = `mock-answer-${skill.toLowerCase()}-${question.id}`;
                return (
                  <article className="skill-demo-prompt" key={question.id}>
                    <span className="section-label">{index + 1}. {question.part ?? question.exerciseType}</span>
                    <h4 id={questionLabelId}>{question.title}</h4>
                    <p>{question.promptMarkdown}</p>
                    {question.stimuli.length > 0 && <MockStimuli stimuli={question.stimuli} />}
                    {skill === 'SPEAKING' && (
                      <div className="speech-stt-panel">
                        <button
                          className="button button-secondary"
                          type="button"
                          onClick={() => void toggleMockRecording(question.id)}
                          disabled={busy || mockSession.status !== 'ACTIVE' || remainingSeconds === 0 || (mockVoiceBusy && recordingQuestionId !== question.id)}
                        >
                          {recordingQuestionId === question.id ? <Square size={16} /> : <Mic size={16} />}
                          {recordingQuestionId === question.id ? 'Dừng ghi local' : transcribingQuestionId === question.id ? 'Đang chuyển…' : 'Whisper local'}
                        </button>
                        {(() => {
                          const recordingRef = response.SPEAKING.find((item) => item.exerciseId === question.id)?.recordingRef;
                          const recordingUrl = recordingRef ? localRecordingUrl(recordingRef) : null;
                          return recordingUrl ? (
                            <LocalAudioPlayer url={recordingUrl} label={`Phát bản ghi Speaking ${index + 1}`} />
                          ) : recordingRef ? (
                            <span className="muted small">recordingRef không hợp lệ.</span>
                          ) : null;
                        })()}
                        <span className="muted small">Audio và transcript được autosave; có thể phát lại sau khi tải lại trang.</span>
                      </div>
                    )}
                    <label className="sr-only" htmlFor={answerId}>Câu trả lời {skillLabel[skill]} {index + 1}</label>
                    {question.options.length > 0 ? (
                      <select id={answerId} className="diagnostic-answer" aria-labelledby={questionLabelId} value={value} disabled={mockSession.status !== 'ACTIVE' || remainingSeconds === 0 || busy || mockVoiceBusy} onChange={(event) => updateAnswer(skill, question.id, event.target.value)}>
                        <option value="">Chọn đáp án…</option>
                        {question.options.map((option) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    ) : (
                      <textarea id={answerId} className="diagnostic-answer" aria-labelledby={questionLabelId} rows={skill === 'WRITING' ? 6 : 4} value={value} disabled={mockSession.status !== 'ACTIVE' || remainingSeconds === 0 || busy || mockVoiceBusy} onChange={(event) => updateAnswer(skill, question.id, event.target.value)} placeholder="Nhập câu trả lời…" />
                    )}
                  </article>
                );
              })}
            </section>
          ))}
          {mockSttStatus && <p className="speech-status" role="status" aria-live="polite">{mockSttStatus}</p>}
        </section>
      )}
    </div>
  );
}

function DiagnosticPage() {
  const startDiagnostic = useAppStore((state) => state.startDiagnostic);
  const completeDiagnostic = useAppStore((state) => state.completeDiagnostic);
  const [snapshot, setSnapshot] = useState<DiagnosticStartSnapshot | null>(null);
  const [result, setResult] = useState<DiagnosticResultSnapshot | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function start() {
    setBusy(true);
    setMessage('');
    try {
      setSnapshot(await startDiagnostic());
      setResult(null);
      setAnswers({});
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không mở được Diagnostic.');
    } finally {
      setBusy(false);
    }
  }

  async function complete() {
    if (!snapshot || snapshot.items.some((item) => !answers[item.exercise.id]?.trim())) return;
    setBusy(true);
    setMessage('Đang lưu baseline…');
    try {
      setResult(await completeDiagnostic(snapshot.groupId, {
        answers: snapshot.items.map((item) => ({ skill: item.skill, exerciseId: item.exercise.id, answer: answers[item.exercise.id] ?? '' })),
      }));
      setMessage('Diagnostic đã lưu vào SQLite.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Diagnostic thất bại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Baseline"
        title="Diagnostic 6 kỹ năng"
        description="Đo baseline từ bài đã nhập. Câu hỏi mở được lưu để tutor đánh giá tiếp; không tự bịa Overall band."
        action={!snapshot && <button className="button button-primary" onClick={() => void start()} disabled={busy}>{busy ? 'Đang mở…' : 'Bắt đầu Diagnostic'}</button>}
      />
      {message && <p className="live-message" role="status" aria-live="polite">{message}</p>}
      {!snapshot && !result && (
        <section className="panel diagnostic-intro">
          <h2>Baseline trước khi học</h2>
          <p>Diagnostic chọn một bài thật cho từng skill, lưu từng câu trả lời và cập nhật evidence count cho câu objective.</p>
          <ul>
            <li>Listening, Reading, Grammar, Vocabulary: chấm objective.</li>
            <li>Writing, Speaking: lưu câu trả lời, chờ đánh giá mở rộng.</li>
            <li>Không xóa lịch sử Practice.</li>
          </ul>
        </section>
      )}
      {snapshot && !result && (
        <section className="diagnostic-list" aria-label="Diagnostic questions">
          {snapshot.items.map((item, index) => {
            const questionLabelId = `diagnostic-question-${item.exercise.id}`;
            const answerId = `diagnostic-answer-${item.exercise.id}`;
            return (
              <section className="panel diagnostic-item" key={item.exercise.id}>
                <div className="panel-heading">
                  <span className="section-label">{index + 1}/{snapshot.items.length} · {skillLabel[item.skill]}</span>
                  <span className="tag tag-green">{item.exercise.exerciseType}</span>
                </div>
                <h2 id={questionLabelId}>{item.exercise.promptMarkdown}</h2>
                {item.exercise.options.length ? (
                  <fieldset className="skill-demo-options" aria-labelledby={questionLabelId}>
                    <legend className="sr-only">Chọn đáp án</legend>
                    {item.exercise.options.map((option) => (
                      <label key={option}>
                        <input type="radio" name={`diagnostic-${item.exercise.id}`} value={option} checked={answers[item.exercise.id] === option} onChange={(event) => setAnswers({ ...answers, [item.exercise.id]: event.target.value })} />
                        <span>{option}</span>
                      </label>
                    ))}
                  </fieldset>
                ) : (
                  <>
                    <label className="sr-only" htmlFor={answerId}>Câu trả lời {skillLabel[item.skill]}</label>
                    <textarea id={answerId} className="diagnostic-answer" aria-labelledby={questionLabelId} value={answers[item.exercise.id] ?? ''} onChange={(event) => setAnswers({ ...answers, [item.exercise.id]: event.target.value })} placeholder={item.exercise.placeholder} rows={4} />
                  </>
                )}
              </section>
            );
          })}
          <button className="button button-primary diagnostic-submit" onClick={() => void complete()} disabled={busy || snapshot.items.some((item) => !answers[item.exercise.id]?.trim())}>
            {busy ? 'Đang lưu…' : 'Hoàn tất Diagnostic'}
          </button>
        </section>
      )}
      {result && (
        <section className="panel diagnostic-result" aria-live="polite">
          <div className="panel-heading"><span className="section-label">Kết quả</span><span className="mono">{result.scored}/{result.total} objective</span></div>
          <h2>Baseline đã lưu</h2>
          {result.items.map((item) => <p key={item.skill}><strong>{skillLabel[item.skill]}:</strong> {item.feedback}</p>)}
          <button className="button button-secondary" onClick={() => { setSnapshot(null); setResult(null); setMessage(''); }}>Chạy lại Diagnostic</button>
        </section>
      )}
    </div>
  );
}

function PracticePage() {
  const [searchParams] = useSearchParams();
  const routeSkill = searchParams.get('skill');
  const routeMode = searchParams.get('mode');
  const [selectedSkill, setSelectedSkill] = useState<Skill>(() => isSkill(routeSkill) ? routeSkill : 'WRITING');
  const [tutorPrompt, setTutorPrompt] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [response, setResponse] = useState('');
  const [draftNumber, setDraftNumber] = useState(1);
  const [result, setResult] = useState<{
    assessment: WritingAssessment;
    findings: Array<Record<string, unknown>>;
    feedback: string;
    wordCount: number;
    comparison?: import('@ielts/shared').WritingComparison | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const writingSession = useAppStore((state) => state.writingSession);
  const loadWritingSession = useAppStore((state) => state.loadWritingSession);
  const clearWritingSession = useAppStore((state) => state.clearWritingSession);
  const provider = useAppStore((state) => state.provider);
  const loadProvider = useAppStore((state) => state.loadProvider);
  const writingExercise = useAppStore((state) => state.writingExercise);
  const loadWritingExercise = useAppStore((state) => state.loadWritingExercise);
  const startWriting = useAppStore((state) => state.startWriting);
  const submitWriting = useAppStore((state) => state.submitWriting);
  const practiceExercise = useAppStore((state) => state.practiceExercise);
  const practiceExercises = useAppStore((state) => state.practiceExercises);
  const practiceLoading = useAppStore((state) => state.practiceLoading);
  const practiceError = useAppStore((state) => state.practiceError);
  const loadPracticeExercises = useAppStore((state) => state.loadPracticeExercises);
  const loadPracticeLesson = useAppStore((state) => state.loadPracticeLesson);
  const submitPracticeAnswer = useAppStore((state) => state.submitPracticeAnswer);
  const [exerciseIndex, setExerciseIndex] = useState(0);
  const [lessonLoading, setLessonLoading] = useState(false);
  const lessonLoadAttemptRef = useRef(new Set<string>());
  const learningMode = isPracticeMode(routeMode) ? routeMode : null;
  const practiceMode = learningMode ?? 'independent';
  const showWritingAssessment = selectedSkill === 'WRITING' && (!learningMode || learningMode === 'assessment');
  const words = useMemo(() => response.trim().split(/\s+/).filter(Boolean).length, [response]);
  useEffect(() => {
    void loadProvider();
    if (!showWritingAssessment) return;
    void loadWritingExercise();
    void loadWritingSession();
  }, [loadProvider, loadWritingExercise, loadWritingSession, showWritingAssessment]);
  useEffect(() => {
    if (!showWritingAssessment || !writingSession || sessionId) return;
    setSessionId(writingSession.id);
    setDraftNumber(writingSession.draftNumber);
    setResponse(writingSession.response);
    if (writingSession.assessment)
      setResult({
        assessment: writingSession.assessment,
        findings: writingSession.findings,
        feedback: writingSession.feedback,
        wordCount: writingSession.wordCount,
        comparison: writingSession.comparison,
      });
  }, [showWritingAssessment, writingSession, sessionId]);
  useEffect(() => {
    setExerciseIndex(0);
    if (!showWritingAssessment) void loadPracticeExercises(selectedSkill);
  }, [selectedSkill, loadPracticeExercises, showWritingAssessment]);
  useEffect(() => {
    if (isSkill(routeSkill)) setSelectedSkill(routeSkill);
  }, [routeSkill]);
  const activePracticeExercise = practiceExercises[exerciseIndex] ?? practiceExercise;
  useEffect(() => {
    if (!activePracticeExercise || activePracticeExercise.lesson || lessonLoadAttemptRef.current.has(activePracticeExercise.id)) return;
    lessonLoadAttemptRef.current.add(activePracticeExercise.id);
    setLessonLoading(true);
    void loadPracticeLesson(selectedSkill, activePracticeExercise.id).finally(() => setLessonLoading(false));
  }, [activePracticeExercise?.id, activePracticeExercise?.lesson, loadPracticeLesson, selectedSkill]);
  async function start() {
    setBusy(true);
    setMessage('');
    try {
      clearWritingSession();
      const session = await startWriting();
      setSessionId(session.id);
      setDraftNumber(1);
      setResponse('');
      setResult(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tạo được phiên.');
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!sessionId) return;
    setBusy(true);
    setMessage(`Đang chấm ${provider?.name ?? 'Mock Examiner'} · draft ${draftNumber}…`);
    try {
      const submitted = await submitWriting(sessionId, response, draftNumber);
      setResult(submitted);
      setMessage(`Đã lưu assessment draft ${draftNumber}, error events và learner state.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Assessment thất bại.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <PageHeader
        eyebrow={`Practice · ${skillLabel[selectedSkill]}${learningMode ? ` · ${practiceModeMeta[learningMode].label}` : ''}`}
        title={`Luyện ${skillLabel[selectedSkill]}`}
        description={showWritingAssessment ? 'Bài viết được lưu trước khi chấm. Examiner không nhận tutor feedback của cùng draft.' : practiceModeMeta[practiceMode].description}
        action={
          <span className="provider-pill">
            <span className="status-dot" /> {provider?.name ?? 'Mock Examiner'}
          </span>
        }
      />
      <section className="panel practice-skill-panel" aria-labelledby="practice-skill-title">
        <div className="panel-heading">
          <div>
            <span className="section-label">Skill focus</span>
            <h2 id="practice-skill-title">Chọn kỹ năng học</h2>
          </div>
          <span className="tag tag-green">{skillLabel[selectedSkill]}</span>
        </div>
        <div className="skill-choice-grid" role="group" aria-labelledby="practice-skill-title">
          {practiceSkills.map((skill) => (
            <button
              className={`skill-choice ${selectedSkill === skill ? 'skill-choice-active' : ''}`}
              key={skill}
              type="button"
              aria-pressed={selectedSkill === skill}
              onClick={() => {
                setSelectedSkill(skill);
                setTutorPrompt('');
              }}
            >
              <strong>{skillLabel[skill]}</strong>
              <small>{skill === 'WRITING' ? 'Task 2 + assessment' : 'Luyện tập + tutor'}</small>
            </button>
          ))}
        </div>
        <p className="practice-skill-help">
          Skill được chọn độc lập với kế hoạch hôm nay. Tutor nhận đúng skill này làm ngữ cảnh.
        </p>
      </section>
      {showWritingAssessment ? (
        <>
          <div className="practice-layout">
        <section className="panel prompt-panel">
          <div className="panel-heading">
            <span className="section-label">Task 2 · Discuss both views</span>
            <span className="mono">40 MIN</span>
          </div>
          <h2>{writingExercise?.title ?? 'Environment and individual responsibility'}</h2>
          <p>
            {writingExercise?.promptMarkdown ??
              'Some people believe that individuals cannot do much to improve the environment. Others argue that individual action is essential. Discuss both views and give your own opinion.'}
          </p>
          <div className="prompt-note">
            <Target size={16} />
            <span>Target: lập trường rõ, 2 body paragraphs, explanation + example.</span>
          </div>
        </section>
        <section className="panel editor-panel">
          <div className="editor-toolbar">
            <label htmlFor="essay">Your response · draft {draftNumber}</label>
            <span className="mono">{words} words</span>
          </div>
          <textarea
            id="essay"
            value={response}
            onChange={(event) => setResponse(event.target.value)}
            placeholder="Write your essay in English…"
            disabled={(Boolean(result) && draftNumber === 1) || Boolean(result?.comparison)}
          />
          <div className="editor-footer">
            <span className="muted small">Tối thiểu 50 từ cho Mock Provider · lưu local</span>
            {result && draftNumber === 1 ? (
              <button
                className="button button-secondary"
                onClick={() => {
                  setDraftNumber(2);
                  setResponse('');
                  setMessage('Draft 2 độc lập với assessment draft 1.');
                }}
              >
                Viết draft 2
              </button>
            ) : result && draftNumber === 2 ? (
              <button
                className="button button-secondary"
                onClick={() => {
                  clearWritingSession();
                  setSessionId(null);
                  setResponse('');
                  setResult(null);
                  setDraftNumber(1);
                  setMessage('');
                }}
              >
                Phiên mới
              </button>
            ) : sessionId ? (
              <button
                className="button button-primary"
                onClick={() => void submit()}
                disabled={busy || words < 50}
              >
                {busy ? 'Đang chấm…' : `Nộp draft ${draftNumber}`}
              </button>
            ) : (
              <button
                className="button button-primary"
                onClick={() => void start()}
                disabled={busy}
              >
                {busy ? 'Đang mở phiên…' : 'Bắt đầu phiên'}
              </button>
            )}
          </div>
          {message && (
            <p className="live-message" aria-live="polite">
              {message}
            </p>
          )}
        </section>
          </div>
          {result && <AssessmentResult result={result} />}
        </>
      ) : (
          <PracticeExercisePanel
            exercise={activePracticeExercise}
            position={practiceExercises.length ? exerciseIndex + 1 : 0}
            total={practiceExercises.length}
            mode={practiceMode}
            loading={practiceLoading}
            lessonLoading={lessonLoading}
          error={practiceError}
          onRetry={() => void loadPracticeExercises(selectedSkill)}
          onNext={() => setExerciseIndex((current) => Math.min(current + 1, Math.max(0, practiceExercises.length - 1)))}
          onSubmit={(answer) => submitPracticeAnswer(selectedSkill, activePracticeExercise?.id ?? '', { answer })}
          onAskTutor={(answer) => setTutorPrompt(answer)}
        />
      )}
      <TutorChat key={selectedSkill} skill={selectedSkill} promptSeed={tutorPrompt} />
    </div>
  );
}

function PracticeExercisePanel({
  exercise,
  position,
  total,
  mode,
  loading,
  lessonLoading,
  error,
  onRetry,
  onNext,
  onSubmit,
  onAskTutor,
}: {
  exercise: PracticeExerciseSnapshot | null;
  position: number;
  total: number;
  mode: PracticeMode;
  loading: boolean;
  lessonLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onNext: () => void;
  onSubmit: (answer: string) => Promise<PracticeAttemptSnapshot>;
  onAskTutor: (answer: string) => void;
}) {
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState('');
  const [lessonRead, setLessonRead] = useState(false);
  const [busy, setBusy] = useState(false);
  const hasOptions = Boolean(exercise?.options.length);
  const [localRecording, setLocalRecording] = useState(false);
  const [localTranscribing, setLocalTranscribing] = useState(false);
  const [localSttStatus, setLocalSttStatus] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  useEffect(() => {
    setAnswer('');
    setFeedback('');
    setLocalRecording(false);
    setLocalTranscribing(false);
    setLocalSttStatus('');
    setLessonRead(!exercise?.lesson);
    return () => {
      mediaRecorderRef.current?.stop();
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    };
  }, [exercise?.id]);
  if (loading) return <section className="panel skill-practice-panel"><Loading /></section>;
  if (error) {
    return (
      <section className="panel skill-practice-panel" role="alert">
        <h2>Không tải được bài luyện</h2>
        <p>{error}</p>
        <button className="button button-secondary" onClick={onRetry}>Thử lại</button>
      </section>
    );
  }
  if (!exercise) return <EmptyState text="Chưa có bài luyện cho skill này." />;
  const currentExercise = exercise;
  const lesson = currentExercise.lesson;
  const canAnswer = !lessonLoading && (!lesson || lessonRead);

  async function toggleLocalRecording() {
    if (localRecording) {
      mediaRecorderRef.current?.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setLocalSttStatus('Trình duyệt chưa hỗ trợ ghi âm local.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) audioChunksRef.current.push(event.data); };
      recorder.onerror = () => setLocalSttStatus('Không ghi được audio.');
      recorder.onstop = async () => {
        setLocalRecording(false);
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setLocalTranscribing(true);
        setLocalSttStatus('Đang chuyển audio bằng Whisper local…');
        try {
          const response = await fetch('/api/v1/stt/transcribe', {
            method: 'POST',
            headers: { 'content-type': blob.type || 'audio/webm' },
            body: blob,
          });
          const body = (await response.json()) as { text?: string; error?: { message?: string } };
          if (!response.ok) throw new Error(body.error?.message ?? 'STT local thất bại.');
          if (body.text?.trim()) setAnswer((current) => `${current.trim()} ${body.text?.trim()}`.trim());
          setLocalSttStatus(body.text?.trim() ? 'Đã thêm transcript vào câu trả lời.' : 'Không nhận diện được lời nói.');
        } catch (error) {
          setLocalSttStatus(error instanceof Error ? error.message : 'STT local thất bại.');
        } finally {
          setLocalTranscribing(false);
        }
      };
      recorder.start();
      setLocalRecording(true);
      setLocalSttStatus('Đang ghi âm local…');
    } catch (error) {
      setLocalSttStatus(error instanceof Error ? error.message : 'Không được cấp quyền microphone.');
    }
  }

  async function submit() {
    const response = answer.trim();
    if (!response || busy) return;
    setBusy(true);
    try {
      const result = await onSubmit(response);
      setFeedback(result.feedback);
      onAskTutor(`Exercise: ${currentExercise.promptMarkdown}\n\nLearner answer: ${response}\n\nSaved result: ${result.feedback}`);
    } catch (submitError) {
      setFeedback(submitError instanceof Error ? submitError.message : 'Không lưu được câu trả lời.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel skill-practice-panel" aria-labelledby="skill-practice-title">
      <div className="skill-demo-header">
        <div>
          <span className="section-label">{skillLabel[exercise.skill]} practice</span>
          <h2 id="skill-practice-title">{exercise.title}</h2>
        </div>
        <span className="tag tag-green">Bài {position}/{total}</span>
      </div>
      <p className="skill-demo-instruction">{practiceModeMeta[mode].label} · {practiceModeMeta[mode].instruction}</p>
      <section className={`skill-lesson-before ${lessonRead ? 'is-read' : ''}`} aria-labelledby="practice-lesson-title">
        <div className="panel-heading">
          <div>
            <span className="section-label">Học trước khi làm</span>
            <h3 id="practice-lesson-title">{lesson?.title ?? (lessonLoading ? 'Đang tìm kiến thức trong kho tài liệu…' : 'Chưa có lesson đã xác minh')}</h3>
          </div>
          {lesson && <span className="tag tag-green">{lesson.referenceOnly ? 'Nguồn tham khảo' : 'Lesson'}</span>}
        </div>
        {lesson ? (
          <>
            {lesson.objectives.length > 0 && <p className="muted small">Mục tiêu: {lesson.objectives.join(' · ')}</p>}
            <MarkdownFeedback value={lesson.bodyMarkdown} labelledBy="practice-lesson-title" />
            {lesson.referenceOnly && <p className="muted small">Nội dung lấy từ kho local theo nguồn và vị trí hiển thị; không tự tạo kiến thức.</p>}
            <button className="button button-primary" type="button" onClick={() => setLessonRead(true)} disabled={lessonRead}>
              {lessonRead ? 'Đã học · Làm bài' : 'Đã học, bắt đầu bài tập'}
            </button>
          </>
        ) : (
          <p className="muted">{lessonLoading ? 'Đang đối chiếu bài với nguồn tài liệu local.' : 'Chưa tìm thấy tài liệu học đã xác minh cho bài này. Có thể làm bài nhưng không hiển thị kiến thức đoán.'}</p>
        )}
      </section>
      <div className={`skill-demo-prompt ${!canAnswer ? 'skill-demo-prompt-locked' : ''}`} aria-disabled={!canAnswer}>
        <span className="section-label">Task</span>
        <p>{exercise.promptMarkdown}</p>
      </div>
      {exercise.exerciseType === 'speaking-prompt' && (
        <div className="speech-stt-panel">
          <button className="button button-secondary speech-local-button" type="button" onClick={() => void toggleLocalRecording()} disabled={!canAnswer || busy || localTranscribing}>
            {localRecording ? <Square size={16} /> : <Mic size={16} />}
            {localRecording ? 'Dừng ghi local' : 'Whisper local'}
          </button>
          <div>
            <span className="muted small">Chỉ dùng Whisper local; không gửi microphone ra ngoài.</span>
            {localSttStatus && <p className="speech-status" aria-live="polite">{localSttStatus}</p>}
          </div>
        </div>
      )}
      {hasOptions ? (
        <fieldset className="skill-demo-options" aria-label={`${skillLabel[exercise.skill]} exercise options`}>
          <legend className="sr-only">Chọn đáp án</legend>
          {exercise.options.map((option) => (
            <label key={option}>
              <input
                type="radio"
                name={`${exercise.id}-answer`}
                value={option}
                checked={answer === option}
                disabled={!canAnswer}
                onChange={(event) => { setAnswer(event.target.value); setFeedback(''); }}
              />
              <span>{option}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <textarea
          value={answer}
          maxLength={20000}
          disabled={!canAnswer}
          onChange={(event) => { setAnswer(event.target.value); setFeedback(''); }}
          placeholder={exercise.placeholder}
          rows={5}
          aria-label={`${skillLabel[exercise.skill]} exercise response`}
        />
      )}
      <div className="editor-footer skill-demo-footer">
        <span className="muted small">{exercise.explanation}</span>
        <div className="skill-demo-actions">
          <button className="button button-primary" type="button" disabled={!canAnswer || !answer.trim() || busy} onClick={() => void submit()}>
            <MessageCircle size={16} /> {busy ? 'Đang lưu…' : 'Nộp bài'}
          </button>
          {feedback && position < total && (
            <button className="button button-secondary" type="button" onClick={() => { setAnswer(''); setFeedback(''); onNext(); }}>
              Bài tiếp theo <ChevronRight size={16} />
            </button>
          )}
        </div>
      </div>
      {feedback && <p className="skill-demo-result" role="status">{feedback}</p>}
    </section>
  );
}

function TutorChat({ skill, promptSeed }: { skill: Skill; promptSeed: string }) {
  const sendTutorMessage = useAppStore((state) => state.sendTutorMessage);
  const [messages, setMessages] = useState<TutorMessage[]>([
    {
      role: 'assistant',
      content: `Tutor sẵn sàng hỗ trợ ${skillLabel[skill]}. Gửi câu hỏi, câu trả lời hoặc lỗi bạn đang mắc.`,
    },
  ]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const provider = useAppStore((state) => state.provider);
  useEffect(() => {
    if (promptSeed) setDraft(promptSeed);
  }, [promptSeed]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    const userMessage: TutorMessage = { role: 'user', content: text };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setDraft('');
    setBusy(true);
    try {
      const result = await sendTutorMessage(skill, nextMessages.slice(-10));
      const sourceNote = result.citations?.length
        ? `\n\nNguồn tham khảo:\n${result.citations.map((citation) => `- ${citation.sourceTitle}${citation.locator ? ` · ${citation.locator}` : ''}`).join('\n')}`
        : '';
      setMessages((current) => [...current, { role: 'assistant', content: `${result.reply}${sourceNote}` }]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        { role: 'assistant', content: `Tutor chưa trả lời: ${error instanceof Error ? error.message : 'request failed'}` },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel tutor-panel" aria-labelledby="tutor-title">
      <div className="panel-heading tutor-heading">
        <div>
          <span className="section-label">AI support</span>
          <h2 id="tutor-title"><MessageCircle size={20} /> Tutor IELTS</h2>
        </div>
        <span className="provider-pill">{provider?.name ?? 'Local Mock'}</span>
      </div>
      <div className="tutor-messages" aria-live="polite" aria-label="Lịch sử chat tutor">
        {messages.map((message, index) => (
          <p className={`tutor-message tutor-message-${message.role}`} key={`${message.role}-${index}`}>
            {message.content}
          </p>
        ))}
      </div>
      <form className="tutor-form" onSubmit={(event) => void send(event)}>
        <label className="sr-only" htmlFor="tutor-input">Câu hỏi cho tutor</label>
        <textarea
          id="tutor-input"
          value={draft}
          maxLength={2000}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={`Hỏi tutor về ${skillLabel[skill]}…`}
          rows={2}
          disabled={busy}
        />
        <button className="button button-primary" type="submit" disabled={busy || !draft.trim()}>
          <Send size={16} /> {busy ? 'Tutor đang trả lời…' : 'Gửi cho tutor'}
        </button>
      </form>
    </section>
  );
}

function AssessmentResult({
  result,
}: {
  result: {
    assessment: WritingAssessment;
    findings: Array<Record<string, unknown>>;
    feedback: string;
    wordCount: number;
    comparison?: import('@ielts/shared').WritingComparison | null;
  };
}) {
  const criteria = [
    ['Task Response', result.assessment.taskResponse],
    ['Coherence', result.assessment.coherenceCohesion],
    ['Lexical', result.assessment.lexicalResource],
    ['Grammar', result.assessment.grammaticalRangeAccuracy],
  ];
  return (
    <section
      className="results-section"
      aria-labelledby="assessment-result-title"
      aria-live="polite"
    >
      <div className="result-score">
        <h2 id="assessment-result-title" className="eyebrow light">
          Estimated band
        </h2>
        <strong>{result.assessment.overallBand.toFixed(1)}</strong>
        <span>
          {result.wordCount} words · confidence {Math.round(result.assessment.confidence * 100)}%
        </span>
      </div>
      <div className="panel result-panel">
        <div className="criteria-grid">
          {criteria.map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{Number(value).toFixed(1)}</strong>
              <div className="progress-track">
                <span style={{ width: `${(Number(value) / 9) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
        <div className="feedback-copy">
          <h3 id="assessment-feedback-title" className="eyebrow">
            Feedback đã lưu
          </h3>
          <MarkdownFeedback value={result.feedback} labelledBy="assessment-feedback-title" />
          {result.comparison && (
            <div className="comparison">
              <h3 className="eyebrow">Draft comparison</h3>
              <strong>
                {result.comparison.beforeOverallBand.toFixed(1)} →{' '}
                {result.comparison.afterOverallBand.toFixed(1)}
              </strong>
              <p>
                {result.comparison.improved.length
                  ? `Improved: ${result.comparison.improved.join(', ')}`
                  : 'No criterion improved by 0.5 yet.'}
              </p>
              <p>
                {result.comparison.resolved.length
                  ? `Resolved errors: ${result.comparison.resolved.join(', ')}`
                  : 'Persistent errors: ' + (result.comparison.persistent.join(', ') || 'none')}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function renderMarkdownInline(value: string): ReactNode[] {
  return value.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('_') && part.endsWith('_')) return <em key={index}>{part.slice(1, -1)}</em>;
    return <span key={index}>{part}</span>;
  });
}

function MarkdownFeedback({ value, labelledBy }: { value: string; labelledBy: string }) {
  const nodes: ReactNode[] = [];
  const listItems: string[] = [];
  const flushList = () => {
    if (!listItems.length) return;
    nodes.push(
      <ul key={`list-${nodes.length}`}>
        {listItems.splice(0).map((item, index) => <li key={`${index}-${item}`}>{renderMarkdownInline(item)}</li>)}
      </ul>,
    );
  };

  value.replaceAll('\r\n', '\n').split('\n').forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      return;
    }
    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushList();
      const Heading = `h${heading[1]!.length}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      nodes.push(<Heading key={`heading-${index}`}>{renderMarkdownInline(heading[2]!)}</Heading>);
      return;
    }
    const listItem = trimmed.match(/^[-*]\s+(.+)$/);
    if (listItem) {
      listItems.push(listItem[1]!);
      return;
    }
    flushList();
    nodes.push(<p key={`paragraph-${index}`}>{renderMarkdownInline(trimmed.replace(/\s{2,}$/, ''))}</p>);
  });
  flushList();

  return <div className="markdown-lite" aria-labelledby={labelledBy}>{nodes}</div>;
}

function ProgressPage() {
  const { progress, loadProgress, error } = useAppStore();
  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);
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
  return (
    <div className="page">
      <PageHeader
        eyebrow="Progress"
        title="Đường đi tới 7.0"
        description="Chỉ số lấy từ assessment và session đã lưu, không phải số liệu mẫu."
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
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={chartData}>
                      <XAxis dataKey="date" stroke="#8b9388" />
                      <YAxis domain={[0, 9]} stroke="#8b9388" />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="band"
                        stroke="#0f766e"
                        strokeWidth={3}
                        dot={{ r: 4, fill: '#d97757' }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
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
          <div className="skill-grid progress-skill-grid">
            {progress.skills.map((skill) => (
              <div className="skill-card" key={skill.skill}>
                <div className="skill-card-top">
                  <span>{skillLabel[skill.skill as Skill]}</span>
                  <span className="mono band-value">{skill.band.toFixed(1)}</span>
                </div>
                <p className="muted small">
                  đích {skill.target.toFixed(1)} · tin cậy {Math.round(skill.confidence * 100)}%
                </p>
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
        description="Canonical fingerprints gom lỗi lặp lại thành ưu tiên ôn tập."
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
        description="Từ mới đi qua recall, hiểu, dùng và master; một câu trả lời đúng không đủ để đánh dấu mastered."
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
    if (!item || busy || letters.some((letter) => !letter.trim())) return;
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
        description="Từ đến hạn và có mastery thấp được đưa lên trước. Mỗi lần trả lời cập nhật lịch ôn trong SQLite."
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
            <button className="button button-primary" type="submit" disabled={busy || letters.some((letter) => !letter.trim())}>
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

function formatCaptionTime(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function AudioWaveform({ audio }: { audio: Blob | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!audio || typeof AudioContext === 'undefined') return;
    let disposed = false;
    const context = new AudioContext();
    void audio.arrayBuffer()
      .then((buffer) => context.decodeAudioData(buffer))
      .then((decoded) => {
        if (disposed) return;
        const canvas = canvasRef.current;
        const drawingContext = canvas?.getContext('2d');
        if (!canvas || !drawingContext) return;
        const width = canvas.width;
        const height = canvas.height;
        const samples = decoded.getChannelData(0);
        drawingContext.clearRect(0, 0, width, height);
        drawingContext.strokeStyle = '#0878d1';
        drawingContext.lineWidth = 2;
        for (let x = 0; x < width; x += 1) {
          const start = Math.floor((x / width) * samples.length);
          const end = Math.max(start + 1, Math.floor(((x + 1) / width) * samples.length));
          let peak = 0;
          for (let index = start; index < end; index += 1) peak = Math.max(peak, Math.abs(samples[index] ?? 0));
          const amplitude = Math.max(2, peak * height * 0.46);
          drawingContext.beginPath();
          drawingContext.moveTo(x, height / 2 - amplitude);
          drawingContext.lineTo(x, height / 2 + amplitude);
          drawingContext.stroke();
        }
      })
      .catch(() => undefined)
      .finally(() => { void context.close(); });
    return () => { disposed = true; void context.close(); };
  }, [audio]);
  return <canvas ref={canvasRef} className="shadowing-waveform" width={640} height={120} aria-label="Waveform biên độ bản ghi" />;
}

type ShadowingImportState = { phase: 'idle' | 'loading' | 'success' | 'error'; message: string };

function ShadowingPage() {
  const { shadowingClips, shadowingClip, shadowingLoading, shadowingError, loadShadowingClips, createShadowingClip, submitShadowingAttempt } = useAppStore();
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [captionsText, setCaptionsText] = useState('');
  const [selectedClip, setSelectedClip] = useState<ShadowingClipSnapshot | null>(null);
  const [captionIndex, setCaptionIndex] = useState(0);
  const [playerNonce, setPlayerNonce] = useState(0);
  const [autoplay, setAutoplay] = useState(false);
  const [loop, setLoop] = useState(false);
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [importState, setImportState] = useState<ShadowingImportState>({ phase: 'idle', message: '' });
  const [recordingStatus, setRecordingStatus] = useState('');
  const [recordingBlob, setRecordingBlob] = useState<Blob | null>(null);
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<ShadowingAttemptSnapshot | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const recordingCaptionRef = useRef<{ clipId: string; captionId: string } | null>(null);
  const currentCaption: ShadowingCaption | null = selectedClip?.captions[captionIndex] ?? null;

  useEffect(() => {
    void loadShadowingClips();
  }, [loadShadowingClips]);

  useEffect(() => {
    if (shadowingClip) setSelectedClip(shadowingClip);
  }, [shadowingClip]);

  useEffect(() => {
    if (!selectedClip && shadowingClips[0]) setSelectedClip(shadowingClips[0]);
  }, [selectedClip, shadowingClips]);

  useEffect(() => {
    if (!recordingBlob) {
      setRecordingUrl(null);
      return;
    }
    const url = URL.createObjectURL(recordingBlob);
    setRecordingUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [recordingBlob]);

  useEffect(() => {
    if (!loop || !currentCaption) return;
    const timeout = window.setTimeout(() => setPlayerNonce((value) => value + 1), Math.max(1000, currentCaption.endMs - currentCaption.startMs + 700));
    return () => window.clearTimeout(timeout);
  }, [currentCaption?.id, currentCaption?.startMs, currentCaption?.endMs, loop, playerNonce]);

  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function selectCaption(index: number) {
    if (recording || uploading) return;
    setCaptionIndex(index);
    setAutoplay(false);
    setPlayerNonce((value) => value + 1);
    setAttempt(null);
    setRecordingBlob(null);
    setRecordingStatus('');
  }

  function playSentence() {
    setAutoplay(true);
    setPlayerNonce((value) => value + 1);
  }

  async function addClip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = youtubeUrl.trim();
    if (!url || shadowingLoading || importState.phase === 'loading') return;
    setImportState({ phase: 'loading', message: 'Đang lấy phụ đề tiếng Anh và tách câu…' });
    try {
      const clip = await createShadowingClip({ youtubeUrl: url, captionsText: captionsText.trim() || undefined });
      setSelectedClip(clip);
      setCaptionIndex(0);
      setAutoplay(false);
      setPlayerNonce((value) => value + 1);
      setCaptionsText('');
      setImportState({ phase: 'success', message: `Đã tải ${clip.captions.length} câu. Chọn từng câu để luyện.` });
    } catch (error) {
      setImportState({ phase: 'error', message: error instanceof Error ? error.message : 'Không tải được phụ đề.' });
    }
  }

  async function startRecording() {
    if (!selectedClip || !currentCaption || recording || uploading) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecordingStatus('Browser không hỗ trợ MediaRecorder hoặc microphone. STT unavailable.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMimeType = ['audio/webm', 'audio/ogg', 'audio/wav'].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = preferredMimeType ? new MediaRecorder(stream, { mimeType: preferredMimeType }) : new MediaRecorder(stream);
      const target = { clipId: selectedClip.id, captionId: currentCaption.id };
      streamRef.current = stream;
      recorderRef.current = recorder;
      recordingCaptionRef.current = target;
      chunksRef.current = [];
      setAttempt(null);
      setRecordingBlob(null);
      recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onerror = () => setRecordingStatus('Không ghi được audio.');
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        const mimeType = (recorder.mimeType || preferredMimeType || 'audio/webm').split(';')[0] ?? 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        setRecordingBlob(blob);
        const request = recordingCaptionRef.current;
        if (!request) return;
        setUploading(true);
        setRecordingStatus('Đã ghi. Đang lưu bản ghi và chuyển STT local…');
        void submitShadowingAttempt(request.clipId, request.captionId, blob, true)
          .then((result) => {
            setAttempt(result);
            setRecordingStatus(result.status === 'FAILED' ? 'Đã lưu bản ghi. STT unavailable; không có điểm phát âm.' : 'Đã lưu bản ghi và transcript. Không tự động bịa pronunciation score.');
          })
          .catch((error) => setRecordingStatus(error instanceof Error ? error.message : 'Không lưu được bản ghi.'))
          .finally(() => setUploading(false));
      };
      recorder.start();
      setRecording(true);
      setRecordingStatus('Đang ghi… nói trọn câu rồi bấm dừng.');
    } catch (error) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setRecordingStatus(error instanceof Error ? error.message : 'Microphone chưa được cấp quyền. STT unavailable.');
    }
  }

  function stopRecording() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    setRecordingStatus('Đang xử lý bản ghi…');
  }

  const playerUrl = selectedClip && currentCaption
    ? `https://www.youtube.com/embed/${selectedClip.youtubeVideoId}?${new URLSearchParams({ autoplay: autoplay ? '1' : '0', start: String(Math.floor(currentCaption.startMs / 1000)), end: String(Math.max(Math.floor(currentCaption.startMs / 1000) + 1, Math.ceil(currentCaption.endMs / 1000))), rel: '0', modestbranding: '1' }).toString()}`
    : '';
  const importMessage = importState.phase === 'idle' ? shadowingError : importState.message;
  const importIsError = importState.phase === 'error' || (importState.phase === 'idle' && Boolean(shadowingError));

  return (
    <div className="page">
      <PageHeader
        eyebrow="Speaking · sentence practice"
        title="Shadowing"
        description="Dán YouTube để lấy phụ đề tiếng Anh, tách thành câu, nghe từng câu, ghi âm và xem lại. Waveform chỉ biểu diễn biên độ; không phải điểm phát âm."
      />
      <form className="panel shadowing-import" onSubmit={(event) => void addClip(event)}>
        <div className="panel-heading">
          <div>
            <span className="section-label">Nguồn video</span>
            <h2>Thêm video YouTube</h2>
          </div>
          {(shadowingLoading || importState.phase === 'loading') && <span className="mono">{importState.phase === 'loading' ? 'ĐANG LẤY PHỤ ĐỀ…' : 'ĐANG TẢI…'}</span>}
        </div>
        <label htmlFor="shadowing-youtube-url">YouTube URL</label>
        <input id="shadowing-youtube-url" type="url" value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=…" required />
        <details className="shadowing-caption-fallback">
          <summary>Nếu YouTube không có phụ đề tiếng Anh: dán VTT/SRT</summary>
          <textarea value={captionsText} onChange={(event) => setCaptionsText(event.target.value)} placeholder="WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nHello there." />
        </details>
        <div className="editor-footer">
          <span className="muted small">Không tải hoặc lưu audio YouTube; chỉ lưu URL và câu phụ đề.</span>
          <button className="button button-primary" type="submit" disabled={shadowingLoading || importState.phase === 'loading' || !youtubeUrl.trim()}>Tải phụ đề</button>
        </div>
        {importMessage && <p className={importIsError ? 'shadowing-warning' : 'shadowing-status'} role={importIsError ? 'alert' : 'status'}>{importMessage}</p>}
      </form>
      {shadowingClips.length > 0 && (
        <section className="shadowing-layout" aria-label="Shadowing workspace">
          <aside className="panel shadowing-clips">
            <div className="panel-heading"><h2>Video đã lưu</h2><span className="mono">{shadowingClips.length}</span></div>
            <div className="shadowing-clip-list">
              {shadowingClips.map((clip) => (
                <button key={clip.id} className={`shadowing-clip-button ${selectedClip?.id === clip.id ? 'active' : ''}`} type="button" onClick={() => { setSelectedClip(clip); setCaptionIndex(0); setAutoplay(false); setPlayerNonce((value) => value + 1); setAttempt(null); }}>
                  <strong>{clip.title || `YouTube · ${clip.youtubeVideoId}`}</strong>
                  <span>{clip.captions.length} câu</span>
                </button>
              ))}
            </div>
          </aside>
          {selectedClip && currentCaption && (
            <section className="shadowing-workspace">
              <div className="panel shadowing-player">
                <div className="panel-heading">
                  <div><span className="section-label">Câu {captionIndex + 1}/{selectedClip.captions.length}</span><h2>{currentCaption.text}</h2></div>
                  <span className="mono">{formatCaptionTime(currentCaption.startMs)}–{formatCaptionTime(currentCaption.endMs)}</span>
                </div>
                <div className="shadowing-video-frame">
                  <iframe key={`${currentCaption.id}-${playerNonce}`} src={playerUrl} title={`YouTube Shadowing: ${currentCaption.text}`} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
                </div>
                <div className="shadowing-player-actions">
                  <button className="button button-secondary" type="button" onClick={() => { setCaptionIndex((index) => Math.max(0, index - 1)); setAutoplay(false); setPlayerNonce((value) => value + 1); setAttempt(null); }} disabled={captionIndex === 0 || recording || uploading}><ChevronLeft size={16} /> Câu trước</button>
                  <button className="button button-primary" type="button" onClick={playSentence} disabled={recording || uploading}><Play size={16} /> Nghe câu</button>
                  <button className="button button-secondary" type="button" onClick={() => { setAutoplay(true); setPlayerNonce((value) => value + 1); }} disabled={recording || uploading}><RotateCcw size={16} /> Nghe lại</button>
                  <button className={`button ${loop ? 'button-primary' : 'button-secondary'}`} type="button" onClick={() => setLoop((value) => !value)} aria-pressed={loop}>Lặp câu: {loop ? 'Bật' : 'Tắt'}</button>
                  <button className="button button-secondary" type="button" onClick={() => { setCaptionIndex((index) => Math.min(selectedClip.captions.length - 1, index + 1)); setAutoplay(false); setPlayerNonce((value) => value + 1); setAttempt(null); }} disabled={captionIndex >= selectedClip.captions.length - 1 || recording || uploading}>Câu sau <ChevronRight size={16} /></button>
                </div>
              </div>
              <div className="panel shadowing-recorder">
                <div className="panel-heading"><div><span className="section-label">Luyện nói</span><h2>Ghi âm câu này</h2></div><span className="tag tag-amber">STT local</span></div>
                <p className="muted small">Cho phép microphone khi browser hỏi. Transcript dùng để agent chấm sau; hiện không tính điểm pronunciation tự động.</p>
                <div className="shadowing-recorder-actions">
                  <button className="button button-primary" type="button" onClick={() => void startRecording()} disabled={recording || uploading}>{recording ? 'Đang ghi…' : uploading ? 'Đang lưu…' : 'Bắt đầu ghi'}</button>
                  {recording && <button className="button button-secondary" type="button" onClick={stopRecording}><Square size={16} /> Dừng ghi</button>}
                </div>
                {recordingUrl && <audio className="shadowing-audio" controls preload="metadata" src={recordingUrl} onError={() => setRecordingStatus('Browser không phát được bản ghi. Có thể mở link recording sau khi lưu.')} />}
                {recordingUrl && <AudioWaveform audio={recordingBlob} />}
                {recordingUrl && <p className="muted small">Waveform hiển thị biên độ âm thanh, không phải so sánh phát âm.</p>}
                {recordingStatus && <p className="shadowing-status" role="status">{recordingStatus}</p>}
                {attempt?.recordingRef && <a className="text-button" href={attempt.recordingRef} target="_blank" rel="noopener noreferrer">Mở recording đã lưu</a>}
                {attempt?.transcript && <div className="shadowing-transcript"><strong>Transcript</strong><p>{attempt.transcript}</p><span className="muted small">Đối chiếu thủ công với câu mục tiêu; chưa có pronunciation score.</span></div>}
                {attempt?.status === 'FAILED' && <p className="shadowing-warning" role="status">Đã lưu audio nhưng STT unavailable ({attempt.error ?? 'STT_FAILED'}). Không suy diễn điểm phát âm.</p>}
              </div>
              <div className="panel shadowing-sentence-list">
                <div className="panel-heading"><h2>Các câu trong video</h2><span className="muted small">Luyện từng câu</span></div>
                <div className="shadowing-caption-list">
                  {selectedClip.captions.map((caption, index) => (
                    <button key={caption.id} className={`shadowing-caption-button ${index === captionIndex ? 'active' : ''}`} type="button" onClick={() => selectCaption(index)} disabled={recording || uploading}>
                      <span className="mono">{String(index + 1).padStart(2, '0')}</span><span>{caption.text}</span><time>{formatCaptionTime(caption.startMs)}</time>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}
        </section>
      )}
      {!shadowingLoading && !shadowingClips.length && <section className="panel"><EmptyState text="Chưa có video Shadowing. Dán URL YouTube để bắt đầu." /></section>}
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
  return (
    <div className="page">
      <PageHeader
        eyebrow="Settings"
        title="Cấu hình local"
        description="Mock Provider chạy offline. API key chỉ nằm trong SQLite local và không ghi vào log."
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
      </div>
    </div>
  );
}

export { App };

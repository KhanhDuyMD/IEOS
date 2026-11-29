import { MarkdownFeedback } from './MarkdownFeedback';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  GraduationCap,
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
  Moon,
  Sun,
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
import { getPersistedMockSessionId, mockResponseAfterAcknowledgement, mockResponseToSave, preserveSavedMockRecordingRefs, shouldReplaceSavedMockResponse, TutorPlanFailedError, type LocalAssessmentReviewInput, type MockAnalytics, type MockPendingResponse, type PlanTaskAction, type PlanWorkspaceTask, type TutorPlanRunStatus, type WritingAssessmentReview, useAppStore } from './store';
import { dailyGuidance } from './daily-guidance';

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
] as const;

const mockTestSetOptions = [
  { value: 'ieos-composite-academic-mock-1', label: 'Mock 1 · Cambridge 11 Test 1' },
  { value: 'ieos-composite-mock-2', label: 'Mock 2 · Cambridge 11 Test 3' },
  { value: 'cambridge-12-test-8', label: 'Mock 3 · Cambridge 12 Test 8' },
] as const;

type MockDifficulty = (typeof mockDifficultyOptions)[number]['value'];
type MockForm = (typeof mockFormOptions)[number]['value'];
type MockTestSet = (typeof mockTestSetOptions)[number]['value'];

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

type DiagnosticSttPhase = 'idle' | 'permission' | 'recording' | 'transcribing' | 'error';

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

function formatMockAccuracyPercent(accuracy: number | null | undefined): string {
  if (accuracy === null || accuracy === undefined) return 'Chưa rõ tỷ lệ';
  const percent = Number((accuracy * 100).toFixed(1));
  return `${percent}%`;
}

function formatMockDeltaPercent(delta: number | null | undefined): string {
  if (delta === null || delta === undefined) return '—';
  const percent = Number((delta * 100).toFixed(1));
  return `${percent > 0 ? '+' : ''}${percent}%`;
}

function MockAnalyticsPanel() {
  const [data, setData] = useState<MockAnalytics | null>(null);
  useEffect(() => { void fetch('/api/v1/mock/analytics').then((response) => response.json()).then(setData).catch(() => setData(null)); }, []);
  if (!data) return null;
  return <section className="panel progress-report" aria-labelledby="mock-analytics-title">
    <div className="panel-heading"><div><span className="section-label">Mock analytics</span><h2 id="mock-analytics-title">L/R tiến bộ</h2></div><div>{data.latest && <span className={`tag ${data.latest.status === 'EXPIRED' ? 'tag-amber' : 'tag-green'}`}>{data.latest.status === 'EXPIRED' ? 'HẾT GIỜ · ĐÁP ÁN ĐÃ LƯU' : 'ĐÃ NỘP'}</span>} <span className="tag tag-amber">W/S UNCALIBRATED</span></div></div>
    <div className="progress-report-grid">{(['LISTENING', 'READING'] as const).map((skill) => {
      const item = data.latest?.sections[skill];
      return <div className="progress-report-card" key={skill}>
        <span className="section-label">{skill}</span>
        <strong className="progress-report-number">{formatMockAccuracyPercent(item?.accuracy)}</strong>
        <p className="muted small">{item?.correct ?? 0}/{item?.total ?? 0} đúng · {item?.incorrect ?? 0} sai · {item?.unanswered ?? 0} bỏ trống · {item?.invalid ?? 0} không hợp lệ · Δ {formatMockDeltaPercent(data.comparison?.sections[skill]?.accuracyDelta)}</p>
        {item?.byExerciseType.map((type) => <span className="muted small" key={type.exerciseType}>{type.exerciseType} ({type.rateLabel}): {type.accuracy === null ? 'Chưa rõ' : `${Number((type.accuracy * 100).toFixed(1))}%`} ({type.correct}/{type.total})</span>)}
      </div>;
    })}</div>
    <p className="muted small">Section timing: {data.timing.reason}. Writing/Speaking không dùng để tính band.</p>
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

function MockResultPanel({ result, expired }: { result: MockResult; expired: boolean }) {
  const tutorFeedback = typeof (result as MockResult & { tutorFeedback?: unknown }).tutorFeedback === 'string'
    ? (result as MockResult & { tutorFeedback: string }).tutorFeedback.trim()
    : '';
  return (
    <section className="panel mock-result" aria-labelledby="mock-result-title">
      <div className="panel-heading">
        <div>
          <span className="section-label">Kết quả đã lưu</span>
          <h3 id="mock-result-title">Mock Test result</h3>
        </div>
        <span className="tag tag-green">{expired ? 'HẾT GIỜ' : 'SUBMITTED'}</span>
      </div>
      <p className="muted">
        {expired ? 'Chấm phần đã lưu lúc' : 'Nộp lúc'} {new Date(result.submittedAt).toLocaleString('vi-VN')}. Writing chưa chấm; Speaking dựa trên transcript, chưa chấm phát âm hay band tổng.
      </p>
      <div className="mock-sections">
        {mockSkills.map((skill) => {
          const section = result.sections[skill];
          const scored = (skill === 'LISTENING' || skill === 'READING') && section.status === 'SCORED';
          const assessed = section.status === 'ASSESSED';
          return (
            <article className="mock-section" key={skill}>
              <strong>{skillLabel[skill]}</strong>
              <span className="mono">{scored ? `${section.correct} đúng · ${section.incorrect} sai` : assessed ? 'Phản hồi transcript' : 'UNGRADED'}</span>
              <small>
                Đã trả lời {section.answered} · Chưa trả lời {section.unanswered} · Không hợp lệ {section.invalid}
              </small>
            </article>
          );
        })}
      </div>
      <div className="mock-feedback-grid">
        <div className="mock-assessment-detail">
          <strong>Examiner estimate</strong>
          {result.sections.SPEAKING.status === 'ASSESSED' ? (
            <>
              <span>Speaking · phản hồi transcript, chưa có band tổng</span>
              <small>Lexical {result.sections.SPEAKING.assessment.lexicalResource.toFixed(1)} · Grammar {result.sections.SPEAKING.assessment.grammaticalRangeAccuracy.toFixed(1)} · Phát âm và lưu loát âm thanh chưa được chấm</small>
            </>
          ) : <span>UNGRADED — chưa có output Examiner hợp lệ.</span>}
        </div>
        <div className="mock-assessment-detail">
          <strong id="mock-tutor-feedback">Tutor feedback</strong>
          {tutorFeedback ? <MarkdownFeedback value={tutorFeedback} labelledBy="mock-tutor-feedback" /> : <span>UNGRADED — backend chưa cung cấp feedback Tutor.</span>}
        </div>
      </div>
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
        description="Xem năng lực hiện tại, ưu tiên cần học và kế hoạch hôm nay trong một màn hình."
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

type WritingDraftAck = { key: string; response: string | null; revision: number; wordCount: number };

export function reconcileWritingDraftAck(
  saved: WritingDraftAck | null,
  pending: { key: string; response: string } | null,
  key: string,
  response: string,
): WritingDraftAck | null {
  return saved?.key === key && saved.response === response
    && pending?.key === key && pending.response !== response
    ? { ...saved, response: null }
    : saved;
}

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
        description="Chọn lộ trình học, bắt đầu đúng phần cần cải thiện và theo dõi từng bước."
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

function MockPage() {
  const navigate = useNavigate();
  const readiness = useAppStore((state) => state.mockReadiness);
  const readinessLoading = useAppStore((state) => state.mockReadinessLoading);
  const readinessError = useAppStore((state) => state.mockReadinessError);
  const mockSession = useAppStore((state) => state.mockSession);
  const mockPendingResponses = useAppStore((state) => state.mockPendingResponses);
  const mockSessionLoading = useAppStore((state) => state.mockSessionLoading);
  const mockSessionError = useAppStore((state) => state.mockSessionError);
  const loadMockReadiness = useAppStore((state) => state.loadMockReadiness);
  const prepareMockSession = useAppStore((state) => state.prepareMockSession);
  const startMockSession = useAppStore((state) => state.startMockSession);
  const loadMockSession = useAppStore((state) => state.loadMockSession);
  const saveMockResponses = useAppStore((state) => state.saveMockResponses);
  const submitMockSession = useAppStore((state) => state.submitMockSession);
  const discardMockRecovery = useAppStore((state) => state.discardMockRecovery);
  const [response, setResponse] = useState<MockResponse>(emptyMockResponse);
  const [mockSaveAcknowledgement, setMockSaveAcknowledgement] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [clock, setClock] = useState(() => Date.now());
  const [recordingQuestionId, setRecordingQuestionId] = useState<string | null>(null);
  const [transcribingQuestionId, setTranscribingQuestionId] = useState<string | null>(null);
  const [mockSttStatus, setMockSttStatus] = useState('');
  const [mockDifficulty, setMockDifficulty] = useState<MockDifficulty>('ANY');
  const [mockForm, setMockForm] = useState<MockForm>('ACADEMIC');
  const [mockSet, setMockSet] = useState<MockTestSet>('ieos-composite-academic-mock-1');
  const [mockActiveSkill, setMockActiveSkill] = useState<MockSkill>('LISTENING');
  const hydratedSessionId = useRef<string | null>(null);
  const lastMockSaveAcknowledgementRef = useRef(0);
  const skipNextMockAutosave = useRef(false);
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
  const pendingMockResponsesRef = useRef<Array<{ sessionId: string; response: MockResponse }>>([]);
  const saveMockResponse = useCallback((sessionId: string, responseToSave: MockResponse, keepalive = false) => {
    pendingMockResponsesRef.current.push({ sessionId, response: responseToSave });
    return saveMockResponses(sessionId, responseToSave, keepalive).then((session) => {
      if (!mockDisposedRef.current && useAppStore.getState().mockSession?.id === sessionId) {
        const reconciled = mockResponseAfterAcknowledgement(latestResponseRef.current, responseToSave, session.response);
        if (reconciled) {
          latestResponseRef.current = reconciled;
          setResponse(reconciled);
        }
        setMockSaveAcknowledgement((current) => current + 1);
      }
      return session;
    }).finally(() => {
      const pendingIndex = pendingMockResponsesRef.current.findIndex((draft) => draft.sessionId === sessionId && draft.response === responseToSave);
      if (pendingIndex >= 0) pendingMockResponsesRef.current.splice(pendingIndex, 1);
    });
  }, [saveMockResponses]);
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
    void loadMockReadiness(mockSet);
  }, [loadMockReadiness, mockSet]);
  useEffect(() => {
    const sessionId = getPersistedMockSessionId();
    if (!sessionId) return;
    void loadMockSession(sessionId)
      .then((session) => {
        if (session.status === 'ACTIVE') setMessage('Đã khôi phục phiên Mock.');
      })
      .catch((error) => setMessage(error instanceof Error ? error.message : 'Không khôi phục được phiên Mock đã lưu.'));
  }, [loadMockSession]);
  useEffect(() => {
    if (!mockSession || hydratedSessionId.current === mockSession.id) return;
    hydratedSessionId.current = mockSession.id;
    skipNextMockAutosave.current = true;
    setResponse(mockSession.response);
  }, [mockSession]);
  useEffect(() => {
    latestResponseRef.current = response;
    setMessage('');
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
    const event = lastMockSaveAcknowledgementRef.current === mockSaveAcknowledgement ? 'local-change' : 'save-ack';
    lastMockSaveAcknowledgementRef.current = mockSaveAcknowledgement;
    if (skipNextMockAutosave.current) {
      skipNextMockAutosave.current = false;
      return;
    }
      const pending = pendingMockResponsesRef.current.filter((draft) => draft.sessionId === mockSession.id).at(-1)?.response;
      if (!mockResponseToSave(response, mockSession.response, pending, event)) return;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const latestSession = useAppStore.getState().mockSession;
      const savedResponse = latestSession?.id === mockSession.id ? latestSession.response : mockSession.response;
      const pending = pendingMockResponsesRef.current.filter((draft) => draft.sessionId === mockSession.id).at(-1)?.response;
      const responseToSave = mockResponseToSave(latestResponseRef.current, savedResponse, pending, event);
      if (!responseToSave) return;
      void saveMockResponse(mockSession.id, responseToSave)
        .then(() => { if (useAppStore.getState().mockSession?.id === mockSession.id && latestResponseRef.current === responseToSave) setMessage('Đã tự động lưu câu trả lời.'); })
        .catch((error) => { if (useAppStore.getState().mockSession?.id === mockSession.id) setMessage(error instanceof Error ? error.message : 'Không tự động lưu được câu trả lời.'); });
    }, 700);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [response, mockSaveAcknowledgement, saveMockResponse, mockSession?.id, mockSession?.status]);
  useEffect(() => {
    if (!mockSession || mockSession.status !== 'ACTIVE') return;
    const warning = 'Bạn đang làm Mock Test. Lần tự động lưu cuối có thể chưa được máy chủ ghi nhận.';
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
      const pending = pendingMockResponsesRef.current.filter((draft) => draft.sessionId === mockSession.id).at(-1)?.response;
      const responseToSave = mockResponseToSave(latestResponseRef.current, mockSession.response, pending, 'pagehide');
      if (!responseToSave) return;
      void saveMockResponse(mockSession.id, responseToSave, true).catch((error) => { if (useAppStore.getState().mockSession?.id === mockSession.id) setMessage(error instanceof Error ? error.message : 'Không tự động lưu được câu trả lời.'); });
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    window.addEventListener('pagehide', flushOnPageHide);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      window.removeEventListener('pagehide', flushOnPageHide);
    };
  }, [mockSession?.id, mockSession?.response, mockSession?.status, saveMockResponse, stopMockRecording]);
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
  const mockDurationMinutes = mockSession?.startedAt && mockSession.expiresAt
    ? Math.round(Math.max(0, Date.parse(mockSession.expiresAt) - Date.parse(mockSession.startedAt)) / 60000)
    : Math.round((readiness?.durationSeconds ?? 0) / 60);
  const mockVoiceBusy = recordingQuestionId !== null || transcribingQuestionId !== null;

  useEffect(() => {
    if (!mockSession || mockSession.status !== 'ACTIVE' || !mockSession.expiresAt || remainingSeconds > 0 || expiredSessionRef.current === mockSession.id) return;
    expiredSessionRef.current = mockSession.id;
    void loadMockSession(mockSession.id).catch((error) => setMessage(error instanceof Error ? error.message : 'Không tải được trạng thái Mock Test sau khi hết giờ.'));
  }, [loadMockSession, mockSession?.expiresAt, mockSession?.id, mockSession?.status, remainingSeconds]);

  function retryMockLoad() {
    if (readinessError) {
      void loadMockReadiness(mockSet);
      return;
    }
    const sessionId = getPersistedMockSessionId();
    if (mockSessionError && sessionId) {
      void loadMockSession(sessionId);
      return;
    }
    void loadMockReadiness(mockSet);
  }

  async function reloadSavedMockAnswers() {
    if (!mockSession) return;
    try {
      const session = await loadMockSession(mockSession.id, true);
      const replaced = shouldReplaceSavedMockResponse(latestResponseRef.current, session.response);
      if (replaced) {
        skipNextMockAutosave.current = true;
        latestResponseRef.current = session.response;
        setResponse(session.response);
      }
      setMessage(replaced ? 'Đã tải đáp án đã lưu; đáp án chưa lưu trên tab này đã bị thay thế.' : 'Đáp án trên tab này đã khớp với bản đã lưu.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được đáp án đã lưu.');
    }
  }

  function recoverMockResponse(draft: MockPendingResponse) {
    if (!mockSession || draft.sessionId !== mockSession.id || draft.baseRevision !== mockSession.revision) return;
    const response = preserveSavedMockRecordingRefs(draft.response, mockSession.response);
    latestResponseRef.current = response;
    setResponse(response);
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

  function answeredMockCount(skill: MockSkill): number {
    return mockSession?.questions[skill].filter((question) => Boolean(answerFor(skill, question.id).trim())).length ?? 0;
  }

  function selectMockSection(skill: MockSkill): void {
    setMockActiveSkill(skill);
    window.setTimeout(() => document.getElementById(`mock-section-${skill.toLowerCase()}`)?.scrollIntoView({ block: 'start' }), 0);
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
    if (mockSessionLoading) return;
    const selected = mockDifficultyOptions.find((option) => option.value === mockDifficulty);
    const options: MockSessionOptions = {
      formId: mockSet,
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

  if (readinessError) return <ErrorState message={readinessError} onRetry={() => void loadMockReadiness(mockSet)} />;
  if (mockSessionError && !mockSession) return <ErrorState message={mockSessionError} onRetry={retryMockLoad} />;
  if (!readiness && readinessLoading) return <Loading />;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Mock test"
        title="IELTS Academic Mock Test"
        description="Tạo một đề IELTS Academic hoàn chỉnh, làm bài theo thời gian và nộp khi kết thúc."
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
              <label htmlFor="mock-test-set">
                Bộ đề
                <select
                  id="mock-test-set"
                  value={mockSet}
                  disabled={busy || readinessLoading || mockSession?.status === 'ACTIVE' || mockSession?.status === 'CREATED'}
                  onChange={(event) => setMockSet(event.target.value as MockTestSet)}
                >
                  {mockTestSetOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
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
                  <small>{section.skill === 'LISTENING' || section.skill === 'READING' ? section.hasStimulus ? 'Stimulus đã có' : 'Thiếu stimulus' : 'Không cần stimulus'}</small>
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
                  disabled={busy || mockSessionLoading || readiness.status !== 'READY'}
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
        <section className="mock-exam-shell" aria-labelledby="mock-session-title">
          <header className="mock-exam-header">
            <div>
              <span className="section-label">IELTS Academic · Local exam</span>
              <h2 id="mock-session-title">{mockSession.status === 'CREATED' ? 'Bộ đề đã sẵn sàng' : mockSession.status === 'ACTIVE' ? 'Mock Test đang diễn ra' : mockSession.status === 'SUBMITTED' ? 'Đã nộp bài' : 'Đã hết giờ'}</h2>
              <span className="mock-exam-candidate">Candidate · IELTS Compass</span>
            </div>
            <div className={`mock-exam-clock ${mockSession.status === 'ACTIVE' ? 'is-active' : ''}`} aria-label="Thời gian còn lại">
              <span>Time remaining</span>
              <strong>{mockSession.status === 'CREATED' ? '--:--' : formatMockTimer(remainingSeconds)}</strong>
              <small>{mockSession.status === 'ACTIVE' ? 'Autosave bật' : mockSession.status === 'CREATED' ? 'Chưa bắt đầu' : mockSession.status}</small>
            </div>
          </header>
          <div className="mock-exam-instructions">
            <span>{mockSession.status === 'CREATED' ? 'Bộ đề đã khóa. Bấm Bắt đầu làm bài để chạy timer.' : 'Làm từng section như bài thi IELTS. Chuyển section không xóa câu trả lời.'}</span>
            <span className="mock-exam-duration">{mockDurationMinutes} min</span>
          </div>
          {mockSession.result && <MockResultPanel result={mockSession.result} expired={mockSession.status === 'EXPIRED'} />}
          <MockAnalyticsPanel />
          {mockSessionError && (
            <div className="mock-blockers" role="alert">
              <p>{mockSessionError}</p>
              <button className="button button-secondary" type="button" onClick={() => void reloadSavedMockAnswers()} disabled={mockSessionLoading}>
                {mockSessionLoading ? 'Đang tải…' : 'Tải đáp án đã lưu (thay thế trên tab này)'}
              </button>
            </div>
          )}
          {mockPendingResponses.filter((draft) => draft.sessionId === mockSession.id).map((draft) => {
            const responseId = `mock-pending-response-${draft.tabId}-${draft.order}-${draft.baseRevision ?? 'unknown'}`;
            return <div className="mock-blockers" role="group" aria-label={`Nháp Mock chưa xác nhận đã lưu, thứ tự ${draft.order}`} key={`${draft.tabId}:${draft.order}:${draft.baseRevision}`}>
              <p>{draft.baseRevision === mockSession.revision
                ? 'Có nháp cục bộ chưa xác nhận đã lưu. Bạn có thể sao chép hoặc khôi phục vào biểu mẫu.'
                : 'Phiên máy chủ đã đổi sau nháp này. Sao chép nháp nếu cần; khôi phục bị khóa để tránh ghi đè đáp án mới hơn.'}</p>
              <label className="sr-only" htmlFor={responseId}>Đáp án Mock chưa lưu, có thể sao chép</label>
              <textarea id={responseId} readOnly rows={4} value={JSON.stringify(draft.response, null, 2)} />
              {draft.baseRevision === mockSession.revision && mockSession.status === 'ACTIVE' && (
                <button className="button button-secondary" type="button" onClick={() => recoverMockResponse(draft)}>Khôi phục nháp vào biểu mẫu</button>
              )}
              <button className="button button-secondary" type="button" onClick={() => discardMockRecovery(draft)}>Bỏ nháp cục bộ</button>
            </div>;
          })}
          {mockSession.status === 'ACTIVE' && <div className="mock-submit-bar mock-exam-submit" aria-live="polite">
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
          <nav className="mock-section-tabs" aria-label="Các phần thi" role="tablist">
            {mockSkills.map((skill, index) => (
              <button
                className={`mock-section-tab ${mockActiveSkill === skill ? 'is-active' : ''}`}
                key={skill}
                type="button"
                role="tab"
                aria-selected={mockActiveSkill === skill}
                onClick={() => selectMockSection(skill)}
              >
                <span>Section {index + 1}</span>
                <strong>{skillLabel[skill]}</strong>
                <small>{answeredMockCount(skill)}/{mockSession.questions[skill].length} answered</small>
              </button>
            ))}
          </nav>
          <div className="mock-exam-layout">
            <aside className="mock-question-nav" aria-label={`Câu hỏi ${skillLabel[mockActiveSkill]}`}>
              <span className="section-label">Question paper</span>
              <strong>{skillLabel[mockActiveSkill]}</strong>
              <span className="muted small">Chọn số câu để di chuyển nhanh.</span>
              <div className="mock-question-grid">
                {mockSession.questions[mockActiveSkill].map((question, index) => (
                  <button
                    className={`mock-question-number ${answerFor(mockActiveSkill, question.id).trim() ? 'is-answered' : ''}`}
                    key={question.id}
                    type="button"
                    onClick={() => document.getElementById(`mock-exam-question-${mockActiveSkill.toLowerCase()}-${question.id}`)?.scrollIntoView({ block: 'start' })}
                    aria-label={`Câu ${index + 1}${answerFor(mockActiveSkill, question.id).trim() ? ', đã trả lời' : ', chưa trả lời'}`}
                  >
                    {index + 1}
                  </button>
                ))}
              </div>
              <div className="mock-question-legend"><span className="is-answered" /> Đã trả lời</div>
              <div className="mock-question-legend"><span /> Chưa trả lời</div>
            </aside>
            <main className="mock-exam-main" id={`mock-section-${mockActiveSkill.toLowerCase()}`}>
              <div className="mock-exam-section-heading">
                <div>
                  <span className="section-label">Section {mockSkills.indexOf(mockActiveSkill) + 1}</span>
                  <h3>{skillLabel[mockActiveSkill]}</h3>
                </div>
                <span className="tag tag-green">{answeredMockCount(mockActiveSkill)}/{mockSession.questions[mockActiveSkill].length} answered</span>
              </div>
              {mockSession.questions[mockActiveSkill].map((question, index) => {
                const value = answerFor(mockActiveSkill, question.id);
                const questionLabelId = `mock-question-${mockActiveSkill.toLowerCase()}-${question.id}`;
                const answerId = `mock-answer-${mockActiveSkill.toLowerCase()}-${question.id}`;
                return (
                  <article className="mock-exam-question" id={`mock-exam-question-${mockActiveSkill.toLowerCase()}-${question.id}`} key={question.id}>
                    <span className="section-label">{index + 1}. {question.part ?? question.exerciseType}</span>
                    <h4 id={questionLabelId}>{question.title}</h4>
                    <p>{question.promptMarkdown}</p>
                    {question.stimuli.length > 0 && <MockStimuli stimuli={question.stimuli} />}
                    {mockActiveSkill === 'SPEAKING' && (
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
                    <label className="sr-only" htmlFor={answerId}>Câu trả lời {skillLabel[mockActiveSkill]} {index + 1}</label>
                    {question.options.length > 0 ? (
                      <select id={answerId} className="diagnostic-answer" aria-labelledby={questionLabelId} value={value} disabled={mockSession.status !== 'ACTIVE' || remainingSeconds === 0 || busy || mockVoiceBusy} onChange={(event) => updateAnswer(mockActiveSkill, question.id, event.target.value)}>
                        <option value="">Chọn đáp án…</option>
                        {question.options.map((option) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    ) : (
                      <textarea id={answerId} className="diagnostic-answer" aria-labelledby={questionLabelId} rows={mockActiveSkill === 'WRITING' ? 6 : 4} value={value} disabled={mockSession.status !== 'ACTIVE' || remainingSeconds === 0 || busy || mockVoiceBusy} onChange={(event) => updateAnswer(mockActiveSkill, question.id, event.target.value)} placeholder="Nhập câu trả lời…" />
                    )}
                  </article>
                );
              })}
            </main>
          </div>
          {mockSttStatus && <p className="speech-status" role="status" aria-live="polite">{mockSttStatus}</p>}
        </section>
      )}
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

function PracticePage() {
  const [searchParams] = useSearchParams();
  const routeSkill = searchParams.get('skill');
  const routeMode = searchParams.get('mode');
  const planSessionId = searchParams.get('sessionId')?.trim() || null;
  const planExerciseIds = useMemo(() => planSessionId
    ? [...new Set(searchParams.getAll('exerciseId').map((id) => id.trim()).filter(Boolean))]
    : undefined, [planSessionId, searchParams]);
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
  const [draftSaveMessage, setDraftSaveMessage] = useState('');
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedWritingDraftRef = useRef<WritingDraftAck | null>(null);
  const writingSaveInFlightRef = useRef<{ key: string; response: string; promise: Promise<{ sessionId: string; draftNumber: number; revision: number; wordCount: number }> } | null>(null);
  const currentWritingDraftRef = useRef({ sessionId, draftNumber, response });
  currentWritingDraftRef.current = { sessionId, draftNumber, response };
  const writingSession = useAppStore((state) => state.writingSession);
  const writingPending = useAppStore((state) => state.writingPending);
  const loadWritingSession = useAppStore((state) => state.loadWritingSession);
  const clearWritingSession = useAppStore((state) => state.clearWritingSession);
  const provider = useAppStore((state) => state.provider);
  const loadProvider = useAppStore((state) => state.loadProvider);
  const writingExercise = useAppStore((state) => state.writingExercise);
  const loadWritingExercise = useAppStore((state) => state.loadWritingExercise);
  const startWriting = useAppStore((state) => state.startWriting);
  const submitWriting = useAppStore((state) => state.submitWriting);
  const saveWritingDraft = useAppStore((state) => state.saveWritingDraft);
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
  const loadSelectedPracticeExercises = useCallback(
    () => loadPracticeExercises(selectedSkill, planExerciseIds),
    [loadPracticeExercises, planExerciseIds, selectedSkill],
  );
  const words = useMemo(() => response.trim().split(/\s+/).filter(Boolean).length, [response]);
  const saveWritingDraftNow = useCallback((targetSessionId: string | null, targetDraftNumber: number, text: string) => {
    if (!targetSessionId) return Promise.resolve(null);
    const key = `${targetSessionId}:${targetDraftNumber}`;
    const pending = writingSaveInFlightRef.current;
    const saved = reconcileWritingDraftAck(savedWritingDraftRef.current, pending, key, text);
    if (saved?.key === key && saved.response === text) return Promise.resolve({ sessionId: targetSessionId, draftNumber: targetDraftNumber, revision: saved.revision, wordCount: saved.wordCount });
    if (!text.trim() && saved?.key !== key) return Promise.resolve(null);
    if (pending?.key === key && pending.response === text) return pending.promise;
    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }
    setDraftSaveMessage('Đang lưu');
    const promise = saveWritingDraft(targetSessionId, targetDraftNumber, text)
      .then((snapshot) => {
        savedWritingDraftRef.current = { key, response: text, revision: snapshot.revision, wordCount: snapshot.wordCount };
        const current = currentWritingDraftRef.current;
        if (current.sessionId === targetSessionId && current.draftNumber === targetDraftNumber && current.response === text) setDraftSaveMessage('Đã lưu');
        return snapshot;
      })
      .catch((error: unknown) => {
        const current = currentWritingDraftRef.current;
        if (current.sessionId === targetSessionId && current.draftNumber === targetDraftNumber && current.response === text) {
          setDraftSaveMessage(`Lưu lỗi: ${error instanceof Error ? error.message : 'Không lưu được nháp.'}`);
        }
        throw error;
      })
      .finally(() => {
        if (writingSaveInFlightRef.current?.promise === promise) writingSaveInFlightRef.current = null;
      });
    writingSaveInFlightRef.current = { key, response: text, promise };
    return promise;
  }, [saveWritingDraft]);
  const [writingRecoveryKnown, setWritingRecoveryKnown] = useState(false);
  useEffect(() => {
    void loadProvider();
    if (!showWritingAssessment) return;
    setWritingRecoveryKnown(false);
    void loadWritingExercise();
    void loadWritingSession().finally(() => setWritingRecoveryKnown(true));
  }, [loadProvider, loadWritingExercise, loadWritingSession, showWritingAssessment]);
  useEffect(() => {
    if (!showWritingAssessment || !writingSession) return;
    if (sessionId && (sessionId !== writingSession.id || draftNumber === writingSession.draftNumber)) return;
    setSessionId(writingSession.id);
    setDraftNumber(writingSession.draftNumber);
    setResponse(writingSession.response);
    savedWritingDraftRef.current = {
      key: `${writingSession.id}:${writingSession.draftNumber}`,
      response: writingSession.response,
      revision: writingSession.revision,
      wordCount: writingSession.wordCount,
    };
    setDraftSaveMessage(writingSession.response ? 'Đã lưu' : '');
    if (writingSession.assessment) {
      setResult({
        assessment: writingSession.assessment,
        findings: writingSession.findings,
        feedback: writingSession.feedback,
        wordCount: writingSession.wordCount,
        comparison: writingSession.comparison,
      });
    } else {
      setResult(null);
    }
  }, [showWritingAssessment, writingSession, sessionId, draftNumber]);
  useEffect(() => {
    if (!showWritingAssessment || !sessionId || busy || writingPending || writingSession?.status === 'ASSESSING') {
      if (draftSaveTimerRef.current) {
        clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
      return;
    }
    const key = `${sessionId}:${draftNumber}`;
    const pending = writingSaveInFlightRef.current;
    const saved = reconcileWritingDraftAck(savedWritingDraftRef.current, pending, key, response);
    if (saved?.key === key && saved.response === response) return;
    if (!response.trim() && saved?.key !== key) return;
    const timer = setTimeout(() => {
      void saveWritingDraftNow(sessionId, draftNumber, response).catch(() => undefined);
    }, 500);
    draftSaveTimerRef.current = timer;
    return () => {
      clearTimeout(timer);
      if (draftSaveTimerRef.current === timer) draftSaveTimerRef.current = null;
    };
  }, [busy, draftNumber, response, saveWritingDraftNow, sessionId, showWritingAssessment, writingPending, writingSession?.status]);
  useEffect(() => {
    setExerciseIndex(0);
    if (!showWritingAssessment) void loadSelectedPracticeExercises();
  }, [loadSelectedPracticeExercises, showWritingAssessment]);
  useEffect(() => {
    if (isSkill(routeSkill)) setSelectedSkill(routeSkill);
  }, [routeSkill]);
  const activePracticeExercise = practiceExercises[exerciseIndex] ?? (planSessionId ? null : practiceExercise);
  useEffect(() => {
    if (!activePracticeExercise || activePracticeExercise.lesson || lessonLoadAttemptRef.current.has(activePracticeExercise.id)) return;
    lessonLoadAttemptRef.current.add(activePracticeExercise.id);
    setLessonLoading(true);
    void loadPracticeLesson(selectedSkill, activePracticeExercise.id).finally(() => setLessonLoading(false));
  }, [activePracticeExercise?.id, activePracticeExercise?.lesson, loadPracticeLesson, selectedSkill]);
  async function start() {
    if (!writingRecoveryKnown || busy || writingPending) return;
    setBusy(true);
    setMessage('');
    try {
      const session = await startWriting();
      clearWritingSession();
      savedWritingDraftRef.current = null;
      setDraftSaveMessage('');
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
    if (!sessionId || busy || writingPending || writingSession?.status === 'ASSESSING') return;
    const targetSessionId = sessionId;
    const targetDraftNumber = draftNumber;
    const targetResponse = response;
    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }
    setBusy(true);
    setMessage(`Đang chấm ${provider?.name ?? 'Mock Examiner'} · draft ${targetDraftNumber}…`);
    try {
      const saved = await saveWritingDraftNow(targetSessionId, targetDraftNumber, targetResponse);
      const submitted = await submitWriting(targetSessionId, targetResponse, targetDraftNumber, saved?.revision ?? 0);
      setResult(submitted);
      setMessage(`Đã lưu assessment draft ${targetDraftNumber}, error events và learner state.`);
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
        description={showWritingAssessment ? 'Viết, lưu và nhận phản hồi cho từng bản nháp Writing Task 2.' : 'Học kiến thức cần thiết trước, sau đó luyện từng bài và nhận feedback ngay.'}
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
            onChange={(event) => {
              const nextResponse = event.target.value;
              savedWritingDraftRef.current = reconcileWritingDraftAck(
                savedWritingDraftRef.current,
                writingSaveInFlightRef.current,
                `${sessionId}:${draftNumber}`,
                nextResponse,
              );
              setResponse(nextResponse);
            }}
            onBlur={() => !busy && !writingPending && writingSession?.status !== 'ASSESSING' && void saveWritingDraftNow(sessionId, draftNumber, response).catch(() => undefined)}
            placeholder="Write your essay in English…"
            disabled={!writingRecoveryKnown || !sessionId || busy || writingPending || writingSession?.status === 'ASSESSING' || (Boolean(result) && draftNumber === 1) || Boolean(result?.comparison)}
          />
          <div className="editor-footer">
            <span className="muted small">Tối thiểu 50 từ cho Mock Provider · lưu local</span>
            {draftSaveMessage && <span className="muted small" role="status" aria-live="polite">{draftSaveMessage}</span>}
            {result && draftNumber === 1 ? (
              <button
                className="button button-secondary"
                onClick={() => {
                  setDraftSaveMessage('');
                  setDraftNumber(2);
                  setResponse('');
                  setResult(null);
                  savedWritingDraftRef.current = null;
                  setMessage('Draft 2 độc lập với assessment draft 1.');
                }}
              >
                Viết draft 2
              </button>
            ) : result?.comparison ? (
              <button
                className="button button-secondary"
                onClick={() => {
                  clearWritingSession();
                  savedWritingDraftRef.current = null;
                  setDraftSaveMessage('');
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
                disabled={busy || words < 50 || writingPending || writingSession?.status === 'ASSESSING'}
              >
                {busy ? 'Đang chấm…' : `Nộp draft ${draftNumber}`}
              </button>
            ) : (
              <button
                className="button button-primary"
                onClick={() => void start()}
                disabled={!writingRecoveryKnown || busy || writingPending}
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
          {result && <>
            <AssessmentResult result={result} review={writingSession?.assessmentReview ?? null} />
            <button className="button button-secondary" type="button" onClick={() => setTutorPrompt([
              'Giúp tôi hiểu phản hồi Writing dưới đây và thực hành viết lại. Đây là nhận xét chưa được hiệu chuẩn, không phải điểm IELTS chính thức.',
              ...result.assessment.priorityProblems.slice(0, 2).map((problem) => `Vấn đề: ${problem.slice(0, 300)}`),
              ...result.assessment.evidence.slice(0, 2).map((item) => `Trích đoạn: ${item.excerpt.slice(0, 250)}. Nhận xét: ${item.explanation.slice(0, 300)}`),
              'Giải thích ngắn, đưa ví dụ và đề nghị một bài tập viết lại; không khẳng định lỗi nếu bằng chứng không đủ.',
            ].join('\n'))}>Trao đổi với Tutor về phản hồi Writing</button>
          </>}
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
          onRetry={() => void loadSelectedPracticeExercises()}
          onNext={() => setExerciseIndex((current) => Math.min(current + 1, Math.max(0, practiceExercises.length - 1)))}
          onSubmit={(answer) => submitPracticeAnswer(selectedSkill, activePracticeExercise?.id ?? '', { answer, ...(planSessionId ? { sessionId: planSessionId } : {}) })}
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
      {mode !== 'independent' && <p className="skill-demo-instruction">{practiceModeMeta[mode].label} · {practiceModeMeta[mode].instruction}</p>}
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
            <MarkdownFeedback value={lessonBodyWithoutDuplicateTitle(lesson.bodyMarkdown, lesson.title)} labelledBy="practice-lesson-title" />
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
      {exercise.media && (
        <div className="practice-media">
          <div className="practice-media-heading">
            <span className="section-label">Listening material</span>
            {exercise.media.startMs !== undefined && exercise.media.endMs !== undefined && <span className="mono">{formatCaptionTime(exercise.media.startMs)}–{formatCaptionTime(exercise.media.endMs)}</span>}
          </div>
          {exercise.media.url ? <audio controls preload="metadata" src={exercise.media.url} aria-label={`Audio ${exercise.title}`} /> : <p className="muted small">Audio đang chờ tạo.</p>}
          <details>
            <summary>Hiện transcript</summary>
            <p>{exercise.media.transcript}</p>
          </details>
        </div>
      )}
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
  const [sendError, setSendError] = useState('');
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
    setSendError('');
    setBusy(true);
    try {
      const result = await sendTutorMessage(skill, nextMessages.slice(-10));
      const sourceNote = result.citations?.length
        ? `\n\nTài liệu được tìm thấy (chưa xác minh từng nhận định):\n${result.citations.map((citation) => `- ${citation.sourceTitle}${citation.locator ? ` · ${citation.locator}` : ''}`).join('\n')}`
        : '';
      setMessages((current) => [...current, { role: 'assistant', content: `${result.reply}${sourceNote}` }]);
    } catch (error) {
      setMessages((current) => current.slice(0, -1));
      setDraft(text);
      setSendError(error instanceof Error ? error.message : 'Không gửi được yêu cầu.');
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
      {(!provider || provider.providerType === 'MOCK') && <p className="muted small">Local Mock chỉ tạo câu trả lời minh họa. Chọn nhà cung cấp AI trong Settings để nhận hướng dẫn từ mô hình.</p>}
      <p className="muted small">Khi gửi, Tutor dùng câu hỏi, tài liệu tìm được, mục tiêu, tối đa ba nhóm lỗi và số câu đúng trong năm lượt chấm gần nhất của kỹ năng này; band ước tính chỉ được cung cấp nếu có dữ liệu đánh giá. Các dữ liệu này được gửi tới nhà cung cấp AI đã chọn.</p>
      {sendError && <p className="live-message" role="alert">Tutor chưa trả lời: {sendError}. Nội dung câu hỏi đã được giữ để thử lại.</p>}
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
  review,
}: {
  result: {
    assessment: WritingAssessment;
    findings: Array<Record<string, unknown>>;
    feedback: string;
    wordCount: number;
    comparison?: import('@ielts/shared').WritingComparison | null;
  };
  review: WritingAssessmentReview | null;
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
          <div className="assessment-column-heading">
            <h3 className="eyebrow">Examiner estimate</h3>
            <span className="tag tag-amber">Không phải điểm IELTS chính thức</span>
          </div>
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
          <div className="assessment-column-heading">
            <h3 id="assessment-feedback-title" className="eyebrow">Tutor feedback</h3>
            <span className="tag tag-green">Đã lưu</span>
          </div>
          {result.feedback.trim() ? <MarkdownFeedback value={result.feedback} labelledBy="assessment-feedback-title" /> : <p className="muted">UNGRADED — Tutor chưa trả feedback.</p>}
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
          <AssessmentReviewPanel review={review} />
        </div>
      </div>
    </section>
  );
}

function AssessmentReviewPanel({ review }: { review: WritingAssessmentReview | null }) {
  const reviewWritingAssessment = useAppStore((state) => state.reviewWritingAssessment);
  const calibrateWritingAssessment = useAppStore((state) => state.calibrateWritingAssessment);
  const [reviewer, setReviewer] = useState('');
  const [note, setNote] = useState('');
  const [reference, setReference] = useState('');
  const [locator, setLocator] = useState('');
  const [rubricVersion, setRubricVersion] = useState('');
  const [busy, setBusy] = useState<'review' | 'calibrate' | null>(null);
  const [notice, setNotice] = useState<{ kind: 'status' | 'error'; text: string } | null>(null);

  const currentReview = review;
  if (!currentReview) return null;

  const assessmentId = currentReview.id;
  const status = currentReview.calibrationStatus;
  const ready = Boolean(reviewer.trim() && note.trim() && reference.trim());
  const canReview = status === 'UNGRADED' && ready && busy === null;
  const canCalibrate = false;
  const evidenceItems = currentReview.evidence.map((value, index) => {
    const entry = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const provenanceValue = entry.provenance;
    const provenance = provenanceValue && typeof provenanceValue === 'object' && !Array.isArray(provenanceValue) ? provenanceValue as Record<string, unknown> : {};
    const title = typeof entry.kind === 'string' ? entry.kind : typeof entry.criterion === 'string' ? `AI evidence · ${entry.criterion}` : `Evidence ${index + 1}`;
    const detail = typeof entry.note === 'string' ? entry.note : typeof entry.explanation === 'string' ? entry.explanation : typeof entry.excerpt === 'string' ? entry.excerpt : '';
    const provenanceText = [provenance.origin, provenance.reference, provenance.locator, provenance.rubricVersion]
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .join(' · ');
    return { title, detail, provenanceText };
  });

  function input(): LocalAssessmentReviewInput {
    return {
      reviewer: reviewer.trim(),
      note: note.trim(),
      provenance: {
        reference: reference.trim(),
        ...(locator.trim() ? { locator: locator.trim() } : {}),
        ...(rubricVersion.trim() ? { rubricVersion: rubricVersion.trim() } : {}),
      },
    };
  }

  async function submit(kind: 'review' | 'calibrate') {
    if (kind === 'review' ? !canReview : !canCalibrate) return;
    setBusy(kind);
    setNotice(null);
    try {
      if (kind === 'review') await reviewWritingAssessment(assessmentId, input());
      else await calibrateWritingAssessment(assessmentId, input());
      setNotice({ kind: 'status', text: kind === 'review' ? 'Đã lưu local review.' : 'Đã lưu local calibration.' });
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Không lưu được review.' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="comparison" aria-labelledby="assessment-review-title">
      <div className="assessment-column-heading">
        <div>
          <h3 id="assessment-review-title" className="eyebrow">Local review</h3>
          <p className="muted small">Assessment ID: <code>{assessmentId}</code></p>
        </div>
        <span className={`tag ${status === 'CALIBRATED' ? 'tag-green' : status === 'REVIEWED' ? 'tag-amber' : ''}`}>{status}</span>
      </div>
      <p className="muted small">AI estimate không tự chuyển trạng thái. Chỉ local review mới mở calibration.</p>
      <form className="form-panel" onSubmit={(event) => { event.preventDefault(); void submit('review'); }}>
        <label htmlFor="assessment-reviewer">Reviewer local
          <input id="assessment-reviewer" value={reviewer} onChange={(event) => setReviewer(event.target.value)} disabled={status === 'CALIBRATED'} required />
        </label>
        <label htmlFor="assessment-review-note">Ghi chú review
          <textarea id="assessment-review-note" value={note} onChange={(event) => setNote(event.target.value)} rows={4} disabled={status === 'CALIBRATED'} required />
        </label>
        <fieldset>
          <legend>Evidence provenance</legend>
          <label htmlFor="assessment-provenance-reference">Reference
            <input id="assessment-provenance-reference" value={reference} onChange={(event) => setReference(event.target.value)} disabled={status === 'CALIBRATED'} required />
          </label>
          <label htmlFor="assessment-provenance-locator">Locator
            <input id="assessment-provenance-locator" value={locator} onChange={(event) => setLocator(event.target.value)} disabled={status === 'CALIBRATED'} />
          </label>
          <label htmlFor="assessment-provenance-rubric">Rubric version
            <input id="assessment-provenance-rubric" value={rubricVersion} onChange={(event) => setRubricVersion(event.target.value)} disabled={status === 'CALIBRATED'} />
          </label>
        </fieldset>
        <div className="form-actions">
          <button className="button button-secondary" type="submit" disabled={!canReview}>{busy === 'review' ? 'Đang lưu…' : 'Lưu review'}</button>
          <button className="button button-primary" type="button" onClick={() => void submit('calibrate')} disabled>{'Calibration khóa'}</button>
        </div>
        {status === 'REVIEWED' && <p className="muted small" role="status">Calibration khóa: chưa có rubric độc lập đã xác thực.</p>}
      </form>
      <div aria-labelledby="assessment-evidence-title">
        <h4 id="assessment-evidence-title" className="eyebrow">Evidence đã lưu</h4>
        {evidenceItems.length ? <ul>{evidenceItems.map((item, index) => <li key={`${item.title}-${index}`}><strong>{item.title}</strong>{item.detail && <p>{item.detail}</p>}{item.provenanceText && <small>Provenance: {item.provenanceText}</small>}</li>)}</ul> : <p className="muted small">Chưa có evidence provenance.</p>}
      </div>
      {notice && <p className="live-message" role={notice.kind === 'error' ? 'alert' : 'status'} aria-live="polite">{notice.text}</p>}
    </section>
  );
}

function lessonBodyWithoutDuplicateTitle(body: string, title: string): string {
  const lines = body.replaceAll('\r\n', '\n').split('\n');
  const first = lines.findIndex((line) => line.trim().length > 0);
  if (first < 0) return body;
  const heading = lines[first]!.trim().match(/^#{1,6}\s+(.+)$/)?.[1]?.trim();
  if (heading && heading.localeCompare(title.trim(), undefined, { sensitivity: 'accent' }) === 0) {
    return lines.slice(first + 1).join('\n').trimStart();
  }
  return body;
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
  useEffect(() => { void load(); }, [load]);
  const items = [...(evidence?.recordings ?? []), ...(evidence?.shadowing ?? [])].slice(0, 5);
  return <section className="panel progress-report" aria-labelledby="speaking-evidence-title">
    <div className="panel-heading"><div><span className="section-label">Speaking evidence</span><h2 id="speaking-evidence-title">Bản ghi và transcript</h2></div><span className="tag">PRONUNCIATION UNGRADED</span></div>
    {items.length ? items.map((item) => <div className="recommendation-row" key={item.id}>
      <strong>{item.part ?? item.targetText ?? 'Speaking attempt'}</strong>
      <p>{item.wordCount} từ · {item.durationMs ? `${Math.round(item.durationMs / 1000)}s` : 'chưa có duration'} · {item.wordsPerMinute ?? '—'} WPM</p>
      {item.audioRef && <audio controls preload="metadata" src={item.audioRef} aria-label={`Recording ${item.id}`} />}
      <textarea aria-label={`Transcript ${item.id}`} value={drafts[item.id] ?? item.transcript ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: event.target.value }))} />
      <button className="button button-secondary button-compact" type="button" onClick={() => void revise(item.id, drafts[item.id] ?? item.transcript ?? '')}>Lưu transcript</button>
    </div>) : <EmptyState text="Chưa có Speaking recording hoặc Shadowing attempt." />}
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
        drawingContext.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--waveform').trim();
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

function ShadowingAlignmentPanel({ targetText, transcript, durationMs }: { targetText: string; transcript: string; durationMs: number | null }) {
  const [result, setResult] = useState<{ matchedWords: string[]; omissions: string[]; additions: string[]; coverage: number; wpm: number | null; pause: null } | null>(null);
  const [error, setError] = useState('');
  async function align() {
    setError('');
    try {
      const response = await fetch('/api/v1/shadowing/alignment', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ targetText, transcript, durationMs }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? 'Không phân tích được alignment.');
      setResult(body);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không phân tích được alignment.');
    }
  }
  return <div className="shadowing-transcript"><div className="panel-heading"><strong>Alignment evidence</strong><button className="text-button" type="button" onClick={() => void align()}>Phân tích</button></div>{result && <p className="muted small">Coverage {Math.round(result.coverage * 100)}% · {result.wpm ?? '—'} WPM · matched {result.matchedWords.length}</p>}{result?.omissions.length ? <p className="muted small">Thiếu: {result.omissions.join(', ')}</p> : null}{result?.additions.length ? <p className="muted small">Thừa: {result.additions.join(', ')}</p> : null}<p className="muted small">Pause: unavailable nếu STT không có segment timestamps. Không phải pronunciation score.</p>{error && <p className="shadowing-warning" role="alert">{error}</p>}</div>;
}

function ShadowingPage() {
  const { shadowingClips, shadowingClip, shadowingLoading, shadowingError, loadShadowingClips, createShadowingClip, submitShadowingAttempt } = useAppStore();
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [captionsText, setCaptionsText] = useState('');
  const [selectedClip, setSelectedClip] = useState<ShadowingClipSnapshot | null>(null);
  const [captionIndex, setCaptionIndex] = useState(0);
  const [playerNonce, setPlayerNonce] = useState(0);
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
  const playerRef = useRef<HTMLIFrameElement | null>(null);
  const captionListRef = useRef<HTMLDivElement | null>(null);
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
    const timeout = window.setTimeout(() => {
      seekPlayer();
      playPlayer();
    }, Math.max(1000, currentCaption.endMs - currentCaption.startMs + 700));
    return () => window.clearTimeout(timeout);
  }, [currentCaption?.id, currentCaption?.startMs, currentCaption?.endMs, loop]);

  useEffect(() => {
    captionListRef.current?.querySelector<HTMLElement>('.shadowing-caption-button.active')?.scrollIntoView({ block: 'nearest' });
  }, [captionIndex, selectedClip?.id]);

  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function selectCaption(index: number) {
    if (recording || uploading) return;
    setCaptionIndex(index);
    setPlayerNonce((value) => value + 1);
    setAttempt(null);
    setRecordingBlob(null);
    setRecordingStatus('');
  }

  function playSentence() {
    seekPlayer();
    playPlayer();
  }

  function seekPlayer(): void {
    if (!currentCaption || !playerRef.current?.contentWindow) return;
    playerRef.current.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [currentCaption.startMs / 1000, true] }), 'https://www.youtube.com');
  }

  function playPlayer(): void {
    playerRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), 'https://www.youtube.com');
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
      setPlayerNonce((value) => value + 1);
      setCaptionsText('');
      setImportState({ phase: 'success', message: `Đã tải ${clip.captions.length} câu. Chọn từng câu để luyện.` });
    } catch (error) {
      setImportState({ phase: 'error', message: error instanceof Error ? error.message : 'Không tải được phụ đề.' });
    }
  }

  async function startRecording() {
    if (!selectedClip || !currentCaption || recording || uploading) return;
    if (!window.isSecureContext) {
      setRecordingStatus('iPhone Safari cần HTTPS để dùng microphone. Mở URL HTTPS của laptop và cấp quyền Microphone.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecordingStatus('Safari chưa cấp microphone hoặc không hỗ trợ MediaRecorder. Kiểm tra Settings > Safari > Microphone.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeCandidates = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/wav'];
      const preferredMimeType = typeof MediaRecorder.isTypeSupported === 'function'
        ? mimeCandidates.find((type) => MediaRecorder.isTypeSupported(type))
        : undefined;
      const recorder = preferredMimeType ? new MediaRecorder(stream, { mimeType: preferredMimeType }) : new MediaRecorder(stream);
      const target = { clipId: selectedClip.id, captionId: currentCaption.id };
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
      setRecordingStatus(error instanceof Error ? error.message : 'Không mở được microphone trên Safari. Kiểm tra HTTPS và quyền Microphone.');
    }
  }

  function stopRecording() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    setRecordingStatus('Đang xử lý bản ghi…');
  }

  const playerUrl = selectedClip && currentCaption
    ? `https://www.youtube.com/embed/${selectedClip.youtubeVideoId}?${new URLSearchParams({ autoplay: '0', enablejsapi: '1', playsinline: '1', origin: window.location.origin, start: String(Math.floor(currentCaption.startMs / 1000)), end: String(Math.max(Math.floor(currentCaption.startMs / 1000) + 1, Math.ceil(currentCaption.endMs / 1000))), rel: '0', modestbranding: '1' }).toString()}`
    : '';
  const importMessage = importState.phase === 'idle' ? shadowingError : importState.message;
  const importIsError = importState.phase === 'error' || (importState.phase === 'idle' && Boolean(shadowingError));

  return (
    <div className="page">
      <PageHeader
        eyebrow="Speaking · sentence practice"
        title="Shadowing"
        description="Luyện nói từng câu từ video YouTube bằng cách nghe, ghi âm và xem transcript."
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
                <button key={clip.id} className={`shadowing-clip-button ${selectedClip?.id === clip.id ? 'active' : ''}`} type="button" onClick={() => { setSelectedClip(clip); setCaptionIndex(0); setPlayerNonce((value) => value + 1); setAttempt(null); }}>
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
                  <iframe key={`${currentCaption.id}-${playerNonce}`} ref={playerRef} src={playerUrl} title={`YouTube Shadowing: ${currentCaption.text}`} allow="encrypted-media; picture-in-picture" allowFullScreen />
                </div>
                <div className="shadowing-player-actions">
                  <button className="button button-secondary" type="button" onClick={() => { setCaptionIndex((index) => Math.max(0, index - 1)); setPlayerNonce((value) => value + 1); setAttempt(null); }} disabled={captionIndex === 0 || recording || uploading}><ChevronLeft size={16} /> Câu trước</button>
                  <button className="button button-primary" type="button" onClick={playSentence} disabled={recording || uploading}><Play size={16} /> Nghe câu</button>
                  <button className="button button-secondary" type="button" onClick={playSentence} disabled={recording || uploading}><RotateCcw size={16} /> Nghe lại</button>
                  <button className={`button ${loop ? 'button-primary' : 'button-secondary'}`} type="button" onClick={() => setLoop((value) => !value)} aria-pressed={loop}>Lặp câu: {loop ? 'Bật' : 'Tắt'}</button>
                  <button className="button button-secondary" type="button" onClick={() => { setCaptionIndex((index) => Math.min(selectedClip.captions.length - 1, index + 1)); setPlayerNonce((value) => value + 1); setAttempt(null); }} disabled={captionIndex >= selectedClip.captions.length - 1 || recording || uploading}>Câu sau <ChevronRight size={16} /></button>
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
                {attempt?.transcript && <><div className="shadowing-transcript"><strong>Transcript</strong><p>{attempt.transcript}</p><span className="muted small">Đối chiếu thủ công với câu mục tiêu; chưa có pronunciation score.</span></div><ShadowingAlignmentPanel targetText={currentCaption.text} transcript={attempt.transcript} durationMs={attempt.durationMs} /></>}
                {attempt?.status === 'FAILED' && <p className="shadowing-warning" role="status">Đã lưu audio nhưng STT unavailable ({attempt.error ?? 'STT_FAILED'}). Không suy diễn điểm phát âm.</p>}
              </div>
              <div className="panel shadowing-sentence-list">
                <div className="panel-heading"><h2>Các câu trong video</h2><span className="muted small">Luyện từng câu</span></div>
                <div ref={captionListRef} className="shadowing-caption-list">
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

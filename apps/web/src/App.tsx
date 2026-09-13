import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, BrainCircuit, ChartNoAxesCombined, ChevronRight, CircleAlert, Gauge, Menu, NotebookPen, Settings, Target, X } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DashboardSnapshot, ErrorPatternSnapshot, PlanAllocation, ProviderConfigInput, Skill, WritingAssessment } from '@ielts/shared';
import { useAppStore } from './store';

const navItems = [
  { to: '/', label: 'Tổng quan', icon: Gauge },
  { to: '/learn', label: 'Học hôm nay', icon: BookOpen },
  { to: '/practice', label: 'Luyện tập', icon: NotebookPen },
  { to: '/progress', label: 'Tiến độ', icon: ChartNoAxesCombined },
  { to: '/errors', label: 'Error notebook', icon: BrainCircuit },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
];

const skillLabel: Record<Skill, string> = { LISTENING: 'Listening', READING: 'Reading', WRITING: 'Writing', SPEAKING: 'Speaking', GRAMMAR: 'Grammar', VOCABULARY: 'Vocabulary' };

function App() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setMobileOpen(false), [location.pathname]);
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Bỏ qua đến nội dung</a>
      <button className="mobile-menu" aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'} onClick={() => setMobileOpen((open) => !open)}>{mobileOpen ? <X /> : <Menu />}</button>
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="brand"><span className="brand-mark">↗</span><span>IELTS<br /><strong>Compass</strong></span></div>
        <div className="sidebar-status"><span className="status-dot" /> Local mode <span className="mono">127.0.0.1</span></div>
        <nav aria-label="Điều hướng chính">
          {navItems.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><Icon size={18} /><span>{label}</span></NavLink>)}
        </nav>
        <div className="sidebar-footer"><div className="target-mini"><Target size={16} /><div><span>Mục tiêu</span><strong>Overall 7.0</strong></div></div><span className="muted small">Academic · Vietnamese</span></div>
      </aside>
      <main id="main-content" className="main-content"><Routes><Route path="/" element={<DashboardPage />} /><Route path="/learn" element={<LearnPage />} /><Route path="/practice" element={<PracticePage />} /><Route path="/progress" element={<ProgressPage />} /><Route path="/errors" element={<ErrorsPage />} /><Route path="/settings" element={<SettingsPage />} /></Routes></main>
    </div>
  );
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <header className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="lede">{description}</p></div>{action}</header>;
}

function DashboardPage() {
  const { dashboard, loading, error, loadDashboard } = useAppStore();
  const navigate = useNavigate();
  useEffect(() => { void loadDashboard(); }, [loadDashboard]);
  if (loading && !dashboard) return <Loading />;
  if (error && !dashboard) return <ErrorState message={error} onRetry={() => void loadDashboard()} />;
  if (!dashboard) return null;
  const overall = dashboard.skills.filter((item) => ['LISTENING', 'READING', 'WRITING', 'SPEAKING'].includes(item.skill)).reduce((sum, item) => sum + item.estimatedBand, 0) / 4;
  const bottleneck = [...dashboard.skills].sort((a, b) => (b.targetBand - b.estimatedBand) - (a.targetBand - a.estimatedBand))[0];
  return <div className="page"><PageHeader eyebrow="Sunday · 13 September 2026" title={`Chào ${dashboard.profile.displayName}`} description="Một phiên đúng trọng tâm hôm nay tốt hơn mười tab đang mở." action={<button className="button button-primary" onClick={() => navigate('/practice')}><NotebookPen size={17} /> Bắt đầu viết <ChevronRight size={16} /></button>} />
    <section className="dashboard-grid" aria-label="Tóm tắt năng lực">
      <div className="hero-card"><div><p className="eyebrow light">Mục tiêu Overall</p><div className="hero-number">{dashboard.profile.targetOverallBand.toFixed(1)}</div><p className="hero-note">Academic IELTS · đích mặc định</p></div><div className="score-ring"><span>{overall.toFixed(1)}</span><small>hiện tại</small></div></div>
      <div className="panel bottleneck"><div className="panel-heading"><span className="section-label">Nút thắt chính</span><CircleAlert size={18} /></div><h2>{bottleneck ? skillLabel[bottleneck.skill] : 'Chưa có dữ liệu'}</h2><p>{bottleneck ? `Khoảng cách ${Math.max(0, bottleneck.targetBand - bottleneck.estimatedBand).toFixed(1)} band · độ tin cậy ${(bottleneck.confidence * 100).toFixed(0)}%.` : 'Hoàn thành phiên đầu tiên để tạo baseline.'}</p><button className="text-button" onClick={() => navigate('/learn')}>Xem lý do và kế hoạch <ChevronRight size={15} /></button></div>
      <div className="panel plan-card"><div className="panel-heading"><span className="section-label">Kế hoạch hôm nay</span><span className="mono">50 MIN</span></div>{dashboard.plan?.allocations.slice(0, 3).map((allocation) => <PlanRow key={allocation.skill} allocation={allocation} />) ?? <EmptyState text="Chưa có kế hoạch." />}</div>
    </section>
    <section className="section-block"><div className="section-title"><div><p className="eyebrow">Skill state</p><h2>6 tín hiệu cần theo dõi</h2></div><NavLink className="text-button" to="/progress">Mở báo cáo <ChevronRight size={15} /></NavLink></div><div className="skill-grid">{dashboard.skills.map((skill) => <SkillCard key={skill.skill} skill={skill} />)}</div></section>
    <section className="lower-grid"><div className="panel"><div className="panel-heading"><span className="section-label">Error notebook</span><NavLink className="text-button" to="/errors">Xem tất cả</NavLink></div>{dashboard.activeErrors.length ? dashboard.activeErrors.slice(0, 3).map((item) => <ErrorRow key={item.id} item={item} />) : <EmptyState text="Chưa ghi nhận lỗi lặp lại." />}</div><div className="panel"><div className="panel-heading"><span className="section-label">Phiên gần đây</span></div>{dashboard.recentSessions.length ? dashboard.recentSessions.slice(0, 4).map((session) => <div className="session-row" key={session.id}><span className="session-icon"><NotebookPen size={15} /></span><div><strong>{skillLabel[session.skill]}</strong><p>{session.goal}</p></div><span className={`tag ${session.status === 'COMPLETED' ? 'tag-green' : 'tag-amber'}`}>{session.status === 'COMPLETED' ? 'Hoàn tất' : 'Đang chờ'}</span></div>) : <EmptyState text="Chưa có phiên học." />}</div></section>
  </div>;
}

function SkillCard({ skill }: { skill: DashboardSnapshot['skills'][number] }) {
  const gap = Math.max(0, skill.targetBand - skill.estimatedBand);
  return <div className="skill-card"><div className="skill-card-top"><span className={`skill-pip pip-${skill.skill.toLowerCase()}`} /><span>{skillLabel[skill.skill]}</span><span className="mono band-value">{skill.estimatedBand.toFixed(1)}</span></div><div className="progress-track"><span style={{ width: `${Math.min(100, (skill.estimatedBand / 9) * 100)}%` }} /></div><div className="skill-meta"><span>đích {skill.targetBand.toFixed(1)}</span><span>{gap > 0 ? `gap ${gap.toFixed(1)}` : 'đạt đích'}</span></div></div>;
}

function PlanRow({ allocation }: { allocation: PlanAllocation }) { return <div className="plan-row"><span className="plan-time mono">{allocation.minutes}m</span><div><strong>{skillLabel[allocation.skill]}</strong><p>{allocation.objective}</p></div><ChevronRight size={15} className="muted" /></div>; }
function ErrorRow({ item }: { item: ErrorPatternSnapshot }) { return <div className="error-row"><div><span className="tag tag-coral">{item.subtype.replaceAll('_', ' ')}</span><p>{item.correction}</p></div><span className="mono count">×{item.occurrenceCount}</span></div>; }
function EmptyState({ text }: { text: string }) { return <div className="empty-state">{text}</div>; }
function Loading() { return <div className="page"><div className="skeleton skeleton-header" /><div className="skeleton skeleton-block" /><div className="skeleton skeleton-block" /></div>; }
function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) { return <div className="page"><div className="error-state"><CircleAlert /><h2>Không kết nối được dữ liệu</h2><p>{message}</p><button className="button button-secondary" onClick={onRetry}>Thử lại</button></div></div>; }

function LearnPage() {
  const { dashboard, loadDashboard } = useAppStore();
  useEffect(() => { if (!dashboard) void loadDashboard(); }, [dashboard, loadDashboard]);
  const allocations = dashboard?.plan?.allocations ?? [];
  return <div className="page"><PageHeader eyebrow="Learn mode" title="Học có chủ đích" description="Kế hoạch sinh từ khoảng cách band, độ tin cậy và lỗi lặp lại." /><div className="stepper">{['Recall', 'Lesson', 'Guided practice', 'Independent practice', 'Assessment', 'Feedback'].map((step, index) => <div className={`step ${index === 0 ? 'step-active' : ''}`} key={step}><span>{index + 1}</span>{step}</div>)}</div><section className="learn-layout"><div className="panel plan-large"><div className="panel-heading"><span className="section-label">50 phút hôm nay</span><span className="tag tag-green">Adaptive</span></div><h2>{allocations[0]?.objective ?? 'Hoàn thành diagnostic để tạo mục tiêu.'}</h2><p className="lede">{dashboard?.plan?.rationale ?? 'SQLite sẽ lưu baseline đầu tiên sau phiên đánh giá.'}</p>{allocations.map((allocation) => <PlanRow key={allocation.skill} allocation={allocation} />)}</div><div className="panel principle-card"><p className="eyebrow">Nguyên tắc</p><h2>Chat không phải source of truth.</h2><p>Tiến bộ, lỗi và kế hoạch nằm trong state có cấu trúc. Mỗi assessment thêm bằng chứng; không xóa lịch sử.</p><div className="quote-mark">“</div></div></section></div>;
}

function PracticePage() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [response, setResponse] = useState('');
  const [draftNumber, setDraftNumber] = useState(1);
  const [result, setResult] = useState<{ assessment: WritingAssessment; findings: Array<Record<string, unknown>>; feedback: string; wordCount: number; comparison?: import('@ielts/shared').WritingComparison | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const writingExercise = useAppStore((state) => state.writingExercise);
  const loadWritingExercise = useAppStore((state) => state.loadWritingExercise);
  const startWriting = useAppStore((state) => state.startWriting);
  const submitWriting = useAppStore((state) => state.submitWriting);
  const words = useMemo(() => response.trim().split(/\s+/).filter(Boolean).length, [response]);
  useEffect(() => { void loadWritingExercise(); }, [loadWritingExercise]);
  async function start() { setBusy(true); setMessage(''); try { const session = await startWriting(); setSessionId(session.id); setDraftNumber(1); } catch (error) { setMessage(error instanceof Error ? error.message : 'Không tạo được phiên.'); } finally { setBusy(false); } }
  async function submit() { if (!sessionId) return; setBusy(true); setMessage(`Đang chấm Mock Examiner · draft ${draftNumber}…`); try { const submitted = await submitWriting(sessionId, response, draftNumber); setResult(submitted); setMessage(`Đã lưu assessment draft ${draftNumber}, error events và learner state.`); } catch (error) { setMessage(error instanceof Error ? error.message : 'Assessment thất bại.'); } finally { setBusy(false); } }
  return <div className="page"><PageHeader eyebrow="Practice · Writing Task 2" title="Viết để có bằng chứng" description="Bài viết được lưu trước khi chấm. Examiner không nhận tutor feedback của cùng draft." action={<span className="provider-pill"><span className="status-dot" /> Mock Examiner</span>} /><div className="practice-layout"><section className="panel prompt-panel"><div className="panel-heading"><span className="section-label">Task 2 · Discuss both views</span><span className="mono">40 MIN</span></div><h2>{writingExercise?.title ?? 'Environment and individual responsibility'}</h2><p>{writingExercise?.promptMarkdown ?? 'Some people believe that individuals cannot do much to improve the environment. Others argue that individual action is essential. Discuss both views and give your own opinion.'}</p><div className="prompt-note"><Target size={16} /><span>Target: lập trường rõ, 2 body paragraphs, explanation + example.</span></div></section><section className="panel editor-panel"><div className="editor-toolbar"><label htmlFor="essay">Your response · draft {draftNumber}</label><span className="mono">{words} words</span></div><textarea id="essay" value={response} onChange={(event) => setResponse(event.target.value)} placeholder="Write your essay in English…" disabled={Boolean(result) && draftNumber === 1} /><div className="editor-footer"><span className="muted small">Tối thiểu 50 từ cho Mock Provider · lưu local</span>{result && draftNumber === 1 ? <button className="button button-secondary" onClick={() => { setDraftNumber(2); setResponse(''); setMessage('Draft 2 độc lập với assessment draft 1.'); }}>Viết draft 2</button> : sessionId ? <button className="button button-primary" onClick={() => void submit()} disabled={busy || words < 50}>{busy ? 'Đang chấm…' : `Nộp draft ${draftNumber}`}</button> : <button className="button button-primary" onClick={() => void start()} disabled={busy}>{busy ? 'Đang mở phiên…' : 'Bắt đầu phiên'}</button>}</div>{message && <p className="live-message" aria-live="polite">{message}</p>}</section></div>{result && <AssessmentResult result={result} />}</div>;
}

function AssessmentResult({ result }: { result: { assessment: WritingAssessment; findings: Array<Record<string, unknown>>; feedback: string; wordCount: number; comparison?: import('@ielts/shared').WritingComparison | null } }) {
  const criteria = [['Task Response', result.assessment.taskResponse], ['Coherence', result.assessment.coherenceCohesion], ['Lexical', result.assessment.lexicalResource], ['Grammar', result.assessment.grammaticalRangeAccuracy]];
  return <section className="results-section"><div className="result-score"><p className="eyebrow light">Estimated band</p><strong>{result.assessment.overallBand.toFixed(1)}</strong><span>{result.wordCount} words · confidence {Math.round(result.assessment.confidence * 100)}%</span></div><div className="panel result-panel"><div className="criteria-grid">{criteria.map(([label, value]) => <div key={label}><span>{label}</span><strong>{Number(value).toFixed(1)}</strong><div className="progress-track"><span style={{ width: `${(Number(value) / 9) * 100}%` }} /></div></div>)}</div><div className="feedback-copy"><p className="eyebrow">Feedback đã lưu</p><div className="markdown-lite">{result.feedback.split('\n').filter(Boolean).slice(0, 18).map((line) => <p key={line}>{line.replaceAll('**', '')}</p>)}</div>{result.comparison && <div className="comparison"><p className="eyebrow">Draft comparison</p><strong>{result.comparison.beforeOverallBand.toFixed(1)} → {result.comparison.afterOverallBand.toFixed(1)}</strong><p>{result.comparison.improved.length ? `Improved: ${result.comparison.improved.join(', ')}` : 'No criterion improved by 0.5 yet.'}</p><p>{result.comparison.resolved.length ? `Resolved errors: ${result.comparison.resolved.join(', ')}` : 'Persistent errors: ' + (result.comparison.persistent.join(', ') || 'none')}</p></div>}</div></div></section>;
}

function ProgressPage() {
  const { progress, loadProgress } = useAppStore();
  useEffect(() => { void loadProgress(); }, [loadProgress]);
  const chartData = useMemo(() => { if (!progress) return []; return progress.history.map((item) => ({ date: new Date(item.createdAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }), band: item.band, skill: skillLabel[item.skill as Skill] })); }, [progress]);
  return <div className="page"><PageHeader eyebrow="Progress" title="Đường đi tới 7.0" description="Chỉ số lấy từ assessment và session đã lưu, không phải số liệu mẫu." />{progress ? <><section className="panel chart-panel"><div className="panel-heading"><span className="section-label">Band history</span><span className="mono">PERSISTED</span></div>{chartData.length ? <div className="chart-wrap"><ResponsiveContainer width="100%" height={280}><LineChart data={chartData}><XAxis dataKey="date" stroke="#8b9388" /><YAxis domain={[4, 9]} stroke="#8b9388" /><Tooltip /><Line type="monotone" dataKey="band" stroke="#0f766e" strokeWidth={3} dot={{ r: 4, fill: '#d97757' }} /></LineChart></ResponsiveContainer></div> : <EmptyState text="Chưa có assessment. Hoàn thành Writing Task 2 để bắt đầu lịch sử." />}</section><div className="skill-grid progress-skill-grid">{progress.skills.map((skill) => <div className="skill-card" key={skill.skill}><div className="skill-card-top"><span>{skillLabel[skill.skill as Skill]}</span><span className="mono band-value">{skill.band.toFixed(1)}</span></div><p className="muted small">đích {skill.target.toFixed(1)} · tin cậy {Math.round(skill.confidence * 100)}%</p></div>)}</div></> : <Loading />}</div>;
}

function ErrorsPage() {
  const { errors, loadErrors, reviewError } = useAppStore();
  const [reviewing, setReviewing] = useState<string | null>(null);
  useEffect(() => { void loadErrors(); }, [loadErrors]);
  async function mark(id: string, correct: boolean) {
    setReviewing(id);
    try { await reviewError(id, correct); } finally { setReviewing(null); }
  }
  return <div className="page"><PageHeader eyebrow="Memory" title="Error notebook" description="Canonical fingerprints gom lỗi lặp lại thành ưu tiên ôn tập." />{errors.length ? <div className="error-list">{errors.map((item) => <div className="panel error-detail" key={item.id}><div className="error-detail-head"><div><span className="tag tag-coral">{item.skill}</span><h2>{item.subtype.replaceAll('_', ' ')}</h2></div><div className="error-stat"><strong>×{item.occurrenceCount}</strong><span>mastery {Math.round(item.masteryScore * 100)}%</span></div></div><p className="quote">{item.sourceExcerpt || 'No excerpt saved.'}</p><p>{item.correction}</p><div className="error-review-actions"><button className="button button-secondary" onClick={() => void mark(item.id, true)} disabled={reviewing === item.id}>Đã sửa đúng</button><button className="text-button" onClick={() => void mark(item.id, false)} disabled={reviewing === item.id}>Sai lại</button></div><span className="muted small">Seen {new Date(item.lastSeenAt).toLocaleDateString('vi-VN')} · {item.status}</span></div>)}</div> : <div className="panel"><EmptyState text="Chưa có error event. Nộp bài Writing để tạo memory." /></div>}</div>;
}

function SettingsPage() {
  const { provider, loadProvider, saveProvider, testProvider, updateProfile } = useAppStore();
  const [form, setForm] = useState<ProviderConfigInput>({ name: 'Local Mock', providerType: 'MOCK', baseUrl: null, apiKey: null, strongModel: 'mock-ielts-examiner', fastModel: 'mock-ielts-tutor' });
  const [notice, setNotice] = useState('');
  useEffect(() => { void loadProvider(); }, [loadProvider]);
  useEffect(() => { if (provider) setForm({ name: provider.name, providerType: provider.providerType, baseUrl: provider.baseUrl, apiKey: provider.apiKey, strongModel: provider.strongModel, fastModel: provider.fastModel }); }, [provider]);
  async function save() { try { await saveProvider(form); setNotice('Đã lưu cấu hình provider.'); } catch (error) { setNotice(error instanceof Error ? error.message : 'Không lưu được.'); } }
  async function test() { try { const result = await testProvider(form); setNotice(result.message); } catch (error) { setNotice(error instanceof Error ? error.message : 'Connection test thất bại.'); } }
  return <div className="page"><PageHeader eyebrow="Settings" title="Cấu hình local" description="Mock Provider chạy offline. API key chỉ nằm trong SQLite local và không ghi vào log." /><div className="settings-grid"><section className="panel form-panel"><div className="section-label">Model provider</div><label>Tên cấu hình<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label>Provider<select value={form.providerType} onChange={(event) => setForm({ ...form, providerType: event.target.value as ProviderConfigInput['providerType'] })}><option value="MOCK">Mock</option><option value="OPENAI_COMPATIBLE">OpenAI-compatible</option><option value="OLLAMA">Ollama</option></select></label><label>Base URL<input value={form.baseUrl ?? ''} onChange={(event) => setForm({ ...form, baseUrl: event.target.value || null })} placeholder="http://127.0.0.1:11434" /></label><label>Strong model<input value={form.strongModel} onChange={(event) => setForm({ ...form, strongModel: event.target.value })} /></label><label>Fast model<input value={form.fastModel} onChange={(event) => setForm({ ...form, fastModel: event.target.value })} /></label><label>API key<input type="password" value={form.apiKey === 'configured' ? '' : form.apiKey ?? ''} onChange={(event) => setForm({ ...form, apiKey: event.target.value || null })} placeholder={provider?.apiKeyConfigured ? 'Đã cấu hình · nhập mới để thay' : 'Không bắt buộc cho Mock/Ollama'} /></label><div className="form-actions"><button className="button button-secondary" onClick={() => void test()}>Test connection</button><button className="button button-primary" onClick={() => void save()}>Lưu</button></div>{notice && <p className="live-message" aria-live="polite">{notice}</p>}</section><section className="panel form-panel"><div className="section-label">Learning target</div><p className="muted">Mục tiêu ảnh hưởng trực tiếp tới allocation planner.</p><label>Overall band<input type="number" min="0" max="9" step="0.5" defaultValue="7" onBlur={(event) => void updateProfile({ targetOverallBand: Number(event.target.value) })} /></label><label>Writing band<input type="number" min="0" max="9" step="0.5" defaultValue="6.5" onBlur={(event) => void updateProfile({ targetWritingBand: Number(event.target.value) })} /></label><label>Exam date<input type="date" onChange={(event) => void updateProfile({ targetDate: event.target.value || null })} /></label><div className="offline-note"><CircleAlert size={17} /><div><strong>Offline-first</strong><p>Không có provider vẫn xem được dashboard, lịch sử và error notebook.</p></div></div></section></div></div>;
}

export { App };

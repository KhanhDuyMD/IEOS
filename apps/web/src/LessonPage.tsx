import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Clock, GraduationCap } from 'lucide-react';
import type { LessonRoadmapDetail, LessonRoadmapSummary, PracticeAttemptSnapshot, Skill } from '@ielts/shared';
import { api, useAppStore } from './store';
import { MarkdownFeedback } from './MarkdownFeedback';
import './LessonPage.css';

const stages = [
  { id: 1, band: '5.0 → 5.5', title: 'Củng cố nền tảng', description: 'Hiểu yêu cầu, kiểm soát câu và xây thói quen đối chiếu bằng chứng.' },
  { id: 2, band: '5.5 → 6.5', title: 'Phát triển kỹ năng', description: 'Kết nối ý, nhận diện paraphrase và phát triển câu trả lời có trọng tâm.' },
  { id: 3, band: '6.5 → 7.0', title: 'Chính xác và linh hoạt', description: 'Xử lý ý phức tạp, chọn bằng chứng và sửa lỗi dưới áp lực thời gian.' },
] as const;
const skillNames: Record<Skill, string> = { LISTENING: 'Listening', READING: 'Reading', WRITING: 'Writing', SPEAKING: 'Speaking', GRAMMAR: 'Grammar', VOCABULARY: 'Vocabulary' };

export function lessonParamsFor(params: URLSearchParams, lessonId: string, stage: number): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set('stage', String(stage));
  next.set('lesson', lessonId);
  if (lessonId !== next.get('planLessonId')) {
    next.delete('planLessonId');
    next.delete('sessionId');
    next.delete('exerciseId');
  }
  return next;
}

function planLessonContext(lessonId: string | null, params: URLSearchParams) {
  const planLessonId = params.get('planLessonId');
  const sessionId = params.get('sessionId')?.trim();
  if (!planLessonId || params.get('lesson') !== planLessonId || lessonId !== planLessonId || !sessionId) return null;
  return { sessionId, exerciseIds: params.getAll('exerciseId').map((id) => id.trim()).filter(Boolean) };
}

export function lessonCheckpointPath(skill: Skill, params: URLSearchParams): string {
  const query = new URLSearchParams({ skill, mode: 'independent' });
  const context = planLessonContext(params.get('lesson'), params);
  if (context) {
    query.set('sessionId', context.sessionId);
    context.exerciseIds.forEach((id) => query.append('exerciseId', id));
  }
  return `/practice?${query.toString()}`;
}

export function lessonPracticeAnswerInput(lessonId: string, exerciseId: string, answer: string, params: URLSearchParams) {
  const context = planLessonContext(lessonId, params);
  return { answer, ...(context?.exerciseIds.includes(exerciseId) ? { sessionId: context.sessionId } : {}) };
}

export default function LessonPage() {
  const [params, setParams] = useSearchParams();
  const [lessons, setLessons] = useState<LessonRoadmapSummary[]>([]);
  const [detail, setDetail] = useState<LessonRoadmapDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRetry, setDetailRetry] = useState(0);
  const [error, setError] = useState('');
  const [skill, setSkill] = useState('ALL');
  const [search, setSearch] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Record<string, PracticeAttemptSnapshot>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const submitPracticeAnswer = useAppStore((state) => state.submitPracticeAnswer);
  const selectedId = params.get('lesson');
  const currentLessonId = useRef(selectedId);
  useLayoutEffect(() => { currentLessonId.current = selectedId; }, [selectedId]);
  const stage = [1, 2, 3].includes(Number(params.get('stage'))) ? Number(params.get('stage')) : 1;
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setLessons((await api<{ lessons: LessonRoadmapSummary[] }>('/api/v1/lessons')).lessons); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Không tải được lộ trình Lesson.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    setDetail(null); setAnswers({}); setFeedback({}); setBusy(null); setError('');
    if (!selectedId) return;
    const controller = new AbortController();
    setDetailLoading(true); setError('');
    void api<LessonRoadmapDetail>(`/api/v1/lessons/${encodeURIComponent(selectedId)}`, { signal: controller.signal })
      .then((value) => { if (!controller.signal.aborted) setDetail(value); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Không tải được bài học.'); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [selectedId, detailRetry]);
  const visible = useMemo(() => lessons.filter((lesson) => lesson.roadmap.stage === stage && (skill === 'ALL' || lesson.skill === skill)
    && `${lesson.title} ${lesson.objectives.join(' ')}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))), [lessons, stage, skill, search]);
  const completed = lessons.filter((lesson) => lesson.status === 'COMPLETED').length;
  const next = lessons.find((lesson) => lesson.status !== 'COMPLETED');
  const open = (lesson: LessonRoadmapSummary) => setParams(lessonParamsFor(params, lesson.id, lesson.roadmap.stage));
  async function updateProgress(status: 'IN_PROGRESS' | 'COMPLETED') {
    if (!detail) return;
    setBusy('progress'); setError('');
    try {
      const result = await api<{ status: 'IN_PROGRESS' | 'COMPLETED' }>(`/api/v1/lessons/${detail.id}/progress`, { method: 'POST', body: JSON.stringify({ status }) });
      setDetail((current) => current?.id === detail.id ? { ...current, status: result.status } : current);
      setLessons((current) => current.map((lesson) => lesson.id === detail.id ? { ...lesson, status: result.status } : lesson));
    } catch (reason) { if (currentLessonId.current === detail.id) setError(reason instanceof Error ? reason.message : 'Không lưu được tiến độ Lesson.'); }
    finally { if (currentLessonId.current === detail.id) setBusy(null); }
  }
  async function check(exerciseId: string) {
    if (!detail || !answers[exerciseId]?.trim()) return;
    setBusy(exerciseId); setError('');
    try { const result = await submitPracticeAnswer(detail.skill, exerciseId, lessonPracticeAnswerInput(detail.id, exerciseId, answers[exerciseId]!, params)); if (currentLessonId.current === detail.id) setFeedback((current) => ({ ...current, [exerciseId]: result })); }
    catch (reason) { if (currentLessonId.current === detail.id) setError(reason instanceof Error ? reason.message : 'Không kiểm tra được câu trả lời.'); }
    finally { if (currentLessonId.current === detail.id) setBusy(null); }
  }
  return <>
    <header className="page-header"><div><p className="eyebrow">LESSON · IELTS ACADEMIC</p><h1>Lộ trình 5.0 → 7.0</h1><p className="lede">Học kiến thức, luyện từng bước và kiểm tra lại bằng chứng trước khi chuyển chặng.</p></div></header>
    <div className="lesson-roadmap-progress"><GraduationCap aria-hidden="true" size={24} /><div><strong>{completed}/{lessons.length} module đã học</strong><p className="muted small">Tiến độ do bạn đánh dấu; band được đánh giá qua bài thi và rubric riêng.</p></div>{next && !selectedId && <button className="button button-primary" onClick={() => open(next)}>Tiếp tục học <ArrowRight size={16} /></button>}</div>
    {error && <div className="notice" role="alert">{error}<button className="text-button" onClick={() => { void load(); setDetailRetry((value) => value + 1); }}>Tải lại</button></div>}
    {loading && <p role="status">Đang tải lộ trình từ kho Lesson…</p>}
    {!selectedId && !loading && <>
      <div className="lesson-stage-tabs" aria-label="Chặng lộ trình">{stages.map((item) => <button key={item.id} aria-pressed={stage === item.id} onClick={() => setParams({ stage: String(item.id) })}><span>CHẶNG {item.id}</span><strong>{item.band}</strong><small>{item.title}</small></button>)}</div>
      <section className="lesson-stage-intro"><h2>{stages[stage - 1]!.title}</h2><p>{stages[stage - 1]!.description}</p></section>
      <div className="lesson-filters"><label>Kỹ năng<select value={skill} onChange={(event) => setSkill(event.target.value)}><option value="ALL">Tất cả kỹ năng</option>{Object.entries(skillNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Tìm bài<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tên bài hoặc mục tiêu…" type="search" /></label></div>
      <div className="lesson-module-list">{visible.map((lesson) => <article key={lesson.id} className="lesson-module"><div className="lesson-module-number">{String(lesson.roadmap.order).padStart(2, '0')}</div><div className="lesson-module-copy"><span className="section-label">{skillNames[lesson.skill]}</span><h3>{lesson.title}</h3><p>{lesson.objectives[0]}</p><div className="lesson-module-meta"><span><Clock size={14} /> {lesson.roadmap.minutes} phút</span><span>{lesson.exerciseCount} bài tập</span><span>{lesson.status === 'COMPLETED' ? 'Đã học' : lesson.status === 'IN_PROGRESS' ? 'Đang học' : 'Chưa bắt đầu'}</span></div></div><button className="button button-secondary" onClick={() => open(lesson)} aria-label={`Mở bài ${lesson.title}`}>{lesson.status === 'COMPLETED' ? <CheckCircle2 size={17} /> : <BookOpen size={17} />}<span>Mở bài</span></button></article>)}</div>
      {visible.length === 0 && <p className="empty-state">{lessons.length ? 'Không có bài phù hợp với bộ lọc.' : 'Kho Lesson chưa có module đã được duyệt.'}</p>}
    </>}
    {selectedId && <><button className="text-button lesson-back" onClick={() => { const next = new URLSearchParams(params); next.set('stage', String(detail?.roadmap.stage ?? stage)); next.delete('lesson'); setParams(next); }}><ArrowLeft size={16} /> Trở về lộ trình</button>{detailLoading && <p role="status">Đang mở bài học…</p>}
      {detail && <article className="panel lesson-reader" aria-labelledby="lesson-title"><div className="lesson-reader-heading"><div><span className="section-label">{skillNames[detail.skill]} · {detail.roadmap.fromBand.toFixed(1)} → {detail.roadmap.toBand.toFixed(1)}</span><h2 id="lesson-title">{detail.title}</h2></div><span className="tag">{detail.roadmap.minutes} phút</span></div>
        <div className="lesson-completion"><button className="button button-primary" disabled={busy !== null || detail.status === 'COMPLETED'} onClick={() => void updateProgress(detail.status === 'NOT_STARTED' ? 'IN_PROGRESS' : 'COMPLETED')}>{detail.status === 'NOT_STARTED' ? 'Bắt đầu học' : detail.status === 'COMPLETED' ? 'Đã học' : 'Đánh dấu đã học'}</button><span className="muted small">{detail.status === 'COMPLETED' ? 'Đã lưu tiến độ học.' : 'Hoàn thành phần tự luyện và checkpoint trước khi đánh dấu.'}</span></div>
        <ul className="lesson-objectives">{detail.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul>
        {detail.roadmap.prerequisites.length > 0 && <p className="muted small">Nên học trước: {detail.roadmap.prerequisites.map((id) => <Link key={id} to={`/lessons?${lessonParamsFor(params, id, lessons.find((lesson) => lesson.id === id)?.roadmap.stage ?? stage)}`}>{lessons.find((lesson) => lesson.id === id)?.title ?? id} </Link>)}</p>}
        <MarkdownFeedback value={detail.bodyMarkdown.replace(/^# .+\r?\n/, '')} labelledBy="lesson-title" />
        <section className="lesson-checkpoint"><h3>Checkpoint trước khi chuyển chặng</h3><p>{detail.roadmap.checkpoint}</p><Link className="text-button" to={lessonCheckpointPath(detail.skill, params)}>Luyện {skillNames[detail.skill]} trong Practice <ArrowRight size={15} /></Link></section>
        <section className="lesson-quiz" aria-labelledby="lesson-quiz-title"><h3 id="lesson-quiz-title">Kiểm tra kiến thức</h3>{detail.exercises.map((exercise, index) => <form key={exercise.id} className="lesson-question" onSubmit={(event) => { event.preventDefault(); void check(exercise.id); }}><p className="lesson-question-prompt" id={`prompt-${exercise.id}`}>{index + 1}. {exercise.prompt}</p>{exercise.options.length ? <fieldset aria-labelledby={`prompt-${exercise.id}`}><legend className="sr-only">Chọn câu trả lời cho câu {index + 1}</legend>{exercise.options.map((option) => <label key={option} className="lesson-answer-option"><input type="radio" name={exercise.id} value={option} checked={answers[exercise.id] === option} onChange={() => setAnswers((current) => ({ ...current, [exercise.id]: option }))} />{option}</label>)}</fieldset> : <input id={`answer-${exercise.id}`} aria-labelledby={`prompt-${exercise.id}`} value={answers[exercise.id] ?? ''} onChange={(event) => setAnswers((current) => ({ ...current, [exercise.id]: event.target.value }))} />}
          <button className="button button-secondary" disabled={busy !== null || !answers[exercise.id]?.trim()} type="submit">{busy === exercise.id ? 'Đang kiểm tra…' : 'Kiểm tra'}</button>{feedback[exercise.id] && <p className={`lesson-answer-feedback ${feedback[exercise.id]!.isCorrect ? 'correct' : ''}`} role="status">{feedback[exercise.id]!.feedback}</p>}</form>)}</section>
        <details className="lesson-references"><summary>Nguồn tham khảo ({detail.references.length})</summary>{detail.references.map((reference, index) => <div key={`${reference.sourceId}-${index}`}><strong>{reference.title}</strong>{/\.pdf$/i.test(reference.title) && <a className="text-button" href={`/api/v1/local-content?sourceId=${encodeURIComponent(reference.sourceId)}`} target="_blank" rel="noreferrer"> Mở tài liệu local</a>}<p>{reference.locator}</p><small>SHA-256: {reference.sha256 ?? 'Không có hash nguồn'}</small></div>)}<p><a href="https://ielts.org/take-a-test/preparation-resources/writing-test-resources" target="_blank" rel="noreferrer">Tiêu chí Writing chính thức</a> · <a href="https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-speaking" target="_blank" rel="noreferrer">Cấu trúc Speaking chính thức</a></p></details>
      </article>}
    </>}
  </>;
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Clock, GraduationCap } from 'lucide-react';
import type { LessonBandTier, LessonDetail, LessonLibrarySummary, LessonQuestionType, LessonRoadmapSummary, PracticeAttemptSnapshot, Skill } from '@ielts/shared';
import { api, useAppStore } from './store';
import { MarkdownFeedback } from './MarkdownFeedback';
import './LessonPage.css';

const stages = [
  { id: 1, band: '5.0 → 5.5', title: 'Củng cố nền tảng', description: 'Hiểu yêu cầu, kiểm soát câu và xây thói quen đối chiếu bằng chứng.' },
  { id: 2, band: '5.5 → 6.5', title: 'Phát triển kỹ năng', description: 'Kết nối ý, nhận diện paraphrase và phát triển câu trả lời có trọng tâm.' },
  { id: 3, band: '6.5 → 7.0', title: 'Chính xác và linh hoạt', description: 'Xử lý ý phức tạp, chọn bằng chứng và sửa lỗi dưới áp lực thời gian.' },
] as const;

const skillNames: Record<Skill, string> = {
  LISTENING: 'Listening',
  READING: 'Reading',
  WRITING: 'Writing',
  SPEAKING: 'Speaking',
  GRAMMAR: 'Grammar',
  VOCABULARY: 'Vocabulary',
};

const bandTierLabels: Record<LessonBandTier, string> = {
  FOUNDATION: 'Nền tảng 3.0–5.0',
  BRIDGE: 'Xây kỹ năng 5.0–6.0',
  TARGET: 'Tăng tốc 6.0–7.0+',
};

const questionTypeLabels: Record<LessonQuestionType, string> = {
  TFNG_YNNG: 'T/F/NG · Y/N/NG',
  MATCHING: 'Matching',
  COMPLETION: 'Completion',
  MCQ: 'Multiple Choice',
  MAP_DIAGRAM: 'Map / Diagram',
  TASK_1: 'Writing Task 1',
  TASK_2: 'Writing Task 2',
  PART_1_3: 'Speaking Part 1–3',
  GRAMMAR_CORE: 'Grammar Core',
  VOCAB_CORE: 'Vocabulary Core',
};

type LessonPhase = 'concepts' | 'practice' | 'quiz';

type ParsedPracticeStep = {
  title: string;
  duration: string | null;
  body: string;
};

type ParsedLessonBody = {
  conceptsMarkdown: string;
  practiceMarkdown: string;
  practiceSteps: ParsedPracticeStep[];
};

function parseLessonBody(bodyMarkdown: string): ParsedLessonBody {
  const withoutTitle = bodyMarkdown.replace(/^# .+\r?\n/, '').trim();
  const lines = withoutTitle.replaceAll('\r\n', '\n').split('\n');
  const practiceHeadingIndex = lines.findIndex((line) => /^##\s+(?:Thực hành theo từng bước|Steps)\s*$/i.test(line.trim()));

  if (practiceHeadingIndex < 0) {
    return {
      conceptsMarkdown: withoutTitle,
      practiceMarkdown: '',
      practiceSteps: [],
    };
  }

  const conceptsMarkdown = lines.slice(0, practiceHeadingIndex).join('\n').trim();
  const practiceLines = lines.slice(practiceHeadingIndex + 1);
  const practiceMarkdown = practiceLines.join('\n').trim();

  const practiceSteps: ParsedPracticeStep[] = [];
  let currentHeading: string | null = null;
  let currentBody: string[] = [];

  const flushStep = () => {
    if (!currentHeading) return;
    const parts = currentHeading.split(/\s*·\s*/);
    const title = parts[0]?.trim() || currentHeading;
    const duration = parts.length > 1 ? parts.slice(1).join(' · ').trim() : null;
    practiceSteps.push({
      title,
      duration,
      body: currentBody.join('\n').trim(),
    });
  };

  for (const line of practiceLines) {
    const subheading = line.trim().match(/^###\s+(.+)$/);
    if (subheading) {
      flushStep();
      currentHeading = subheading[1]!.trim();
      currentBody = [];
    } else if (currentHeading !== null) {
      currentBody.push(line);
    }
  }
  flushStep();

  return { conceptsMarkdown, practiceMarkdown, practiceSteps };
}

function statusLabel(status: LessonRoadmapSummary['status']): string {
  if (status === 'COMPLETED') return 'Đã học';
  if (status === 'IN_PROGRESS') return 'Đang học';
  return 'Chưa bắt đầu';
}

function statusClass(status: LessonRoadmapSummary['status']): string {
  if (status === 'COMPLETED') return 'is-completed';
  if (status === 'IN_PROGRESS') return 'is-in-progress';
  return 'is-not-started';
}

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

const LIBRARY_PAGE_SIZE = 24;

export default function LessonPage() {
  const [params, setParams] = useSearchParams();
  const [lessons, setLessons] = useState<LessonRoadmapSummary[]>([]);
  const [libraryLessons, setLibraryLessons] = useState<LessonLibrarySummary[]>([]);
  const [detail, setDetail] = useState<LessonDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRetry, setDetailRetry] = useState(0);
  const [error, setError] = useState('');
  const [skill, setSkill] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [bandTierFilter, setBandTierFilter] = useState<'ALL' | LessonBandTier>('ALL');
  const [questionTypeFilter, setQuestionTypeFilter] = useState<'ALL' | LessonQuestionType>('ALL');
  const [search, setSearch] = useState('');
  const [libraryPage, setLibraryPage] = useState(1);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Record<string, PracticeAttemptSnapshot>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [phase, setPhase] = useState<LessonPhase>('concepts');
  const [completedSteps, setCompletedSteps] = useState<Record<number, boolean>>({});
  const submitPracticeAnswer = useAppStore((state) => state.submitPracticeAnswer);
  const selectedId = params.get('lesson');
  const view = params.get('view') === 'library' ? 'library' : 'roadmap';
  const currentLessonId = useRef(selectedId);
  const readerRef = useRef<HTMLElement | null>(null);
  const libraryTopRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => { currentLessonId.current = selectedId; }, [selectedId]);
  const stage = [1, 2, 3].includes(Number(params.get('stage'))) ? Number(params.get('stage')) : 1;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [roadmapRes, libraryRes] = await Promise.all([
        api<{ lessons: LessonRoadmapSummary[] }>('/api/v1/lessons'),
        api<{ lessons: LessonLibrarySummary[] }>('/api/v1/lessons/library').catch(() => ({ lessons: [] })),
      ]);
      setLessons(roadmapRes.lessons);
      setLibraryLessons(libraryRes.lessons);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không tải được lộ trình Lesson.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    setDetail(null);
    setAnswers({});
    setFeedback({});
    setBusy(null);
    setError('');
    setPhase('concepts');
    if (!selectedId) {
      setCompletedSteps({});
      return;
    }
    try {
      const raw = localStorage.getItem(`ieos-lesson-steps:${selectedId}`);
      setCompletedSteps(raw ? (JSON.parse(raw) as Record<number, boolean>) : {});
    } catch {
      setCompletedSteps({});
    }
    const controller = new AbortController();
    setDetailLoading(true);
    setError('');
    void api<LessonDetail>(`/api/v1/lessons/${encodeURIComponent(selectedId)}`, { signal: controller.signal })
      .then((value) => { if (!controller.signal.aborted) setDetail(value); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Không tải được bài học.'); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [selectedId, detailRetry]);

  const visible = useMemo(() => lessons.filter((lesson) => lesson.roadmap.stage === stage && (skill === 'ALL' || lesson.skill === skill)
    && `${lesson.title} ${lesson.objectives.join(' ')}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))), [lessons, stage, skill, search]);
  const visibleLibrary = useMemo(() => libraryLessons.filter((lesson) => (skill === 'ALL' || lesson.skill === skill)
    && (statusFilter === 'ALL' || lesson.status === statusFilter)
    && (bandTierFilter === 'ALL' || lesson.bandTier === bandTierFilter)
    && (questionTypeFilter === 'ALL' || lesson.questionTypes.includes(questionTypeFilter))
    && `${lesson.title} ${lesson.summary} ${lesson.sourceTitle} ${lesson.objectives.join(' ')}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))), [libraryLessons, skill, statusFilter, bandTierFilter, questionTypeFilter, search]);

  useEffect(() => {
    setLibraryPage(1);
  }, [skill, statusFilter, bandTierFilter, questionTypeFilter, search]);

  const libraryTotalPages = Math.max(1, Math.ceil(visibleLibrary.length / LIBRARY_PAGE_SIZE));
  const safeLibraryPage = Math.min(libraryPage, libraryTotalPages);
  const libraryStartIndex = (safeLibraryPage - 1) * LIBRARY_PAGE_SIZE;
  const pagedLibrary = useMemo(
    () => visibleLibrary.slice(libraryStartIndex, libraryStartIndex + LIBRARY_PAGE_SIZE),
    [visibleLibrary, libraryStartIndex],
  );
  const completed = lessons.filter((lesson) => lesson.status === 'COMPLETED').length;
  const libraryCompleted = libraryLessons.filter((lesson) => lesson.status === 'COMPLETED').length;
  const progressPercent = lessons.length ? Math.round((completed / lessons.length) * 100) : 0;
  const next = lessons.find((lesson) => lesson.status !== 'COMPLETED');
  const open = (lesson: LessonRoadmapSummary) => setParams(lessonParamsFor(params, lesson.id, lesson.roadmap.stage));
  const openLibrary = (lesson: LessonLibrarySummary) => {
    const nextParams = new URLSearchParams(params);
    nextParams.set('view', 'library');
    nextParams.set('lesson', lesson.id);
    setParams(nextParams);
  };

  const stageStats = useMemo(() => stages.map((item) => {
    const stageLessons = lessons.filter((lesson) => lesson.roadmap.stage === item.id);
    const stageDone = stageLessons.filter((lesson) => lesson.status === 'COMPLETED').length;
    const stagePct = stageLessons.length ? Math.round((stageDone / stageLessons.length) * 100) : 0;
    return { ...item, total: stageLessons.length, done: stageDone, pct: stagePct };
  }), [lessons]);

  const parsedBody = useMemo(() => (detail ? parseLessonBody(detail.bodyMarkdown) : null), [detail]);

  const nextLesson = useMemo(() => {
    if (!detail) return null;
    const currentIndex = lessons.findIndex((lesson) => lesson.id === detail.id);
    if (currentIndex >= 0 && currentIndex + 1 < lessons.length) return lessons[currentIndex + 1]!;
    return null;
  }, [detail, lessons]);

  const answeredCount = detail ? detail.exercises.filter((exercise) => Boolean(feedback[exercise.id])).length : 0;
  const correctCount = detail ? detail.exercises.filter((exercise) => feedback[exercise.id]?.isCorrect).length : 0;
  const stepTotal = parsedBody?.practiceSteps.length ?? 0;
  const stepDoneCount = parsedBody ? parsedBody.practiceSteps.filter((_, index) => Boolean(completedSteps[index])).length : 0;
  const stepDonePercent = stepTotal ? Math.round((stepDoneCount / stepTotal) * 100) : 0;

  function toggleStep(index: number) {
    if (!detail) return;
    setCompletedSteps((current) => {
      const next = { ...current, [index]: !current[index] };
      try {
        localStorage.setItem(`ieos-lesson-steps:${detail.id}`, JSON.stringify(next));
      } catch {
        // Ignore storage errors in restricted contexts.
      }
      return next;
    });
  }

  function resetLibraryFilters() {
    setSkill('ALL');
    setBandTierFilter('ALL');
    setQuestionTypeFilter('ALL');
    setStatusFilter('ALL');
    setSearch('');
    setLibraryPage(1);
  }

  function changeLibraryPage(nextPage: number) {
    setLibraryPage(nextPage);
    libraryTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function switchPhase(nextPhase: LessonPhase) {
    setPhase(nextPhase);
    readerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function updateProgress(status: 'IN_PROGRESS' | 'COMPLETED') {
    if (!detail) return;
    setBusy('progress');
    setError('');
    try {
      const result = await api<{ status: 'IN_PROGRESS' | 'COMPLETED' }>(`/api/v1/lessons/${detail.id}/progress`, { method: 'POST', body: JSON.stringify({ status }) });
      setDetail((current) => current?.id === detail.id ? { ...current, status: result.status } : current);
      setLessons((current) => current.map((lesson) => lesson.id === detail.id ? { ...lesson, status: result.status } : lesson));
      setLibraryLessons((current) => current.map((lesson) => lesson.id === detail.id ? { ...lesson, status: result.status } : lesson));
    } catch (reason) {
      if (currentLessonId.current === detail.id) setError(reason instanceof Error ? reason.message : 'Không lưu được tiến độ Lesson.');
    } finally {
      if (currentLessonId.current === detail.id) setBusy(null);
    }
  }

  async function check(exerciseId: string) {
    if (!detail || !answers[exerciseId]?.trim()) return;
    setBusy(exerciseId);
    setError('');
    try {
      const result = await submitPracticeAnswer(detail.skill, exerciseId, lessonPracticeAnswerInput(detail.id, exerciseId, answers[exerciseId]!, params));
      if (currentLessonId.current === detail.id) setFeedback((current) => ({ ...current, [exerciseId]: result }));
    } catch (reason) {
      if (currentLessonId.current === detail.id) setError(reason instanceof Error ? reason.message : 'Không kiểm tra được câu trả lời.');
    } finally {
      if (currentLessonId.current === detail.id) setBusy(null);
    }
  }

  return (
    <div className={selectedId ? 'lesson-reader-shell' : 'lesson-overview'}>
      {!selectedId && (
        <>
          <header className="page-header lesson-overview-header">
            <div>
              <p className="eyebrow">LESSON · IELTS ACADEMIC</p>
              <h1>Lộ trình 5.0 → 7.0</h1>
              <p className="lede">Học kiến thức, luyện từng bước và kiểm tra lại bằng chứng trước khi chuyển chặng.</p>
            </div>
          </header>
          <div className="lesson-roadmap-progress">
            <GraduationCap aria-hidden="true" size={24} />
            <div className="lesson-roadmap-progress-copy">
              <div className="lesson-roadmap-progress-row">
                <strong>{completed}/{lessons.length} module đã học</strong>
                <span className="mono lesson-progress-pct">{progressPercent}%</span>
              </div>
              <div className="lesson-progress-track" role="progressbar" aria-valuenow={progressPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ lộ trình">
                <span style={{ width: `${progressPercent}%` }} />
              </div>
              <p className="muted small">Tiến độ do bạn đánh dấu; band được đánh giá qua bài thi và rubric riêng.</p>
            </div>
            {next && (
              <button className="button button-primary" onClick={() => open(next)}>
                Tiếp tục học <ArrowRight size={16} />
              </button>
            )}
          </div>
        </>
      )}

      {error && (
        <div className="notice" role="alert">
          {error}
          <button className="text-button" onClick={() => { void load(); setDetailRetry((value) => value + 1); }}>
            Tải lại
          </button>
        </div>
      )}

      {!selectedId && loading && (
        <div className="lesson-skeleton-grid" role="status" aria-label="Đang tải lộ trình từ kho Lesson…">
          <div className="skeleton skeleton-header" />
          <div className="skeleton skeleton-block" />
          <div className="skeleton skeleton-block" />
        </div>
      )}

      {!selectedId && !loading && (
        <>
          <div className="lesson-filters" role="tablist" aria-label="Chế độ xem bài học">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'roadmap'}
              className={`button ${view === 'roadmap' ? 'button-primary' : 'button-secondary'}`}
              onClick={() => setParams({ stage: String(stage) })}
            >
              Lộ trình 5.0 → 7.0 ({lessons.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'library'}
              className={`button ${view === 'library' ? 'button-primary' : 'button-secondary'}`}
              onClick={() => setParams({ view: 'library' })}
            >
              Thư viện chuyên sâu ({libraryCompleted}/{libraryLessons.length})
            </button>
          </div>
          {view === 'roadmap' ? (
            <>
              <div className="lesson-stage-tabs" aria-label="Chặng lộ trình">
                {stageStats.map((item) => (
                  <button key={item.id} aria-pressed={stage === item.id} onClick={() => setParams({ stage: String(item.id) })}>
                    <div className="lesson-stage-card-top">
                      <span>CHẶNG {item.id}</span>
                      <span className="lesson-stage-count mono">{item.done}/{item.total}</span>
                    </div>
                    <strong>{item.band}</strong>
                    <small>{item.title}</small>
                    <div className="lesson-stage-bar" aria-hidden="true">
                      <span style={{ width: `${item.pct}%` }} />
                    </div>
                  </button>
                ))}
              </div>
              <section className="lesson-stage-intro">
                <h2>{stages[stage - 1]!.title}</h2>
                <p>{stages[stage - 1]!.description}</p>
              </section>
              <div className="lesson-filters">
                <label>
                  Kỹ năng
                  <select value={skill} onChange={(event) => setSkill(event.target.value)}>
                    <option value="ALL">Tất cả kỹ năng</option>
                    {Object.entries(skillNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label>
                  Tìm bài
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tên bài hoặc mục tiêu…" type="search" />
                </label>
              </div>
              <div className="lesson-module-list">
                {visible.map((lesson) => (
                  <article key={lesson.id} className={`lesson-module ${statusClass(lesson.status)}`}>
                    <div className="lesson-module-number">{String(lesson.roadmap.order).padStart(2, '0')}</div>
                    <div className="lesson-module-copy">
                      <div className="lesson-module-badges">
                        <span className={`lesson-skill-pill lesson-skill-${lesson.skill.toLowerCase()}`}>{skillNames[lesson.skill]}</span>
                        <span className={`lesson-status-pill ${statusClass(lesson.status)}`}>{statusLabel(lesson.status)}</span>
                      </div>
                      <h3>{lesson.title}</h3>
                      <p>{lesson.objectives[0]}</p>
                      <div className="lesson-module-meta">
                        <span><Clock size={14} /> {lesson.roadmap.minutes} phút</span>
                        <span>{lesson.exerciseCount} bài tập</span>
                      </div>
                    </div>
                    <button className="button button-secondary" onClick={() => open(lesson)} aria-label={`Mở bài ${lesson.title}`}>
                      {lesson.status === 'COMPLETED' ? <CheckCircle2 size={17} /> : <BookOpen size={17} />}
                      <span>Mở bài</span>
                    </button>
                  </article>
                ))}
              </div>
              {visible.length === 0 && (
                <p className="empty-state">{lessons.length ? 'Không có bài phù hợp với bộ lọc.' : 'Kho Lesson chưa có module đã được duyệt.'}</p>
              )}
            </>
          ) : (
            <>
              <section className="lesson-stage-intro" ref={libraryTopRef}>
                <h2>Thư viện bài học chuyên sâu</h2>
                <p>Tổng hợp {libraryLessons.length} bài học kỹ năng và bài tập tự luyện từ kho tài liệu IELTS Academic.</p>
              </section>
              <div className="lesson-filters-library">
                <div className="lesson-search-row">
                  <label className="lesson-search-field">
                    Tìm bài
                    <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Chủ đề, nguồn sách hoặc mục tiêu…" type="search" />
                  </label>
                  {(skill !== 'ALL' || bandTierFilter !== 'ALL' || questionTypeFilter !== 'ALL' || statusFilter !== 'ALL' || search.trim() !== '') && (
                    <button
                      type="button"
                      className="button button-secondary lesson-filter-reset"
                      onClick={resetLibraryFilters}
                    >
                      Xóa bộ lọc
                    </button>
                  )}
                </div>
                <div className="lesson-select-row">
                  <label>
                    Kỹ năng
                    <select value={skill} onChange={(event) => setSkill(event.target.value)}>
                      <option value="ALL">Tất cả kỹ năng</option>
                      {Object.entries(skillNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label>
                    Trình độ (Band Tier)
                    <select value={bandTierFilter} onChange={(event) => setBandTierFilter(event.target.value as 'ALL' | LessonBandTier)}>
                      <option value="ALL">Tất cả trình độ</option>
                      {Object.entries(bandTierLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label>
                    Dạng bài (Question Type)
                    <select value={questionTypeFilter} onChange={(event) => setQuestionTypeFilter(event.target.value as 'ALL' | LessonQuestionType)}>
                      <option value="ALL">Tất cả dạng bài</option>
                      {Object.entries(questionTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label>
                    Trạng thái
                    <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                      <option value="ALL">Tất cả trạng thái</option>
                      <option value="NOT_STARTED">Chưa bắt đầu</option>
                      <option value="IN_PROGRESS">Đang học</option>
                      <option value="COMPLETED">Đã học</option>
                    </select>
                  </label>
                </div>
              </div>
              <div className="lesson-module-list">
                {pagedLibrary.map((lesson, index) => (
                  <article key={lesson.id} className={`lesson-module ${statusClass(lesson.status)}`}>
                    <div className="lesson-module-number">{String(libraryStartIndex + index + 1).padStart(2, '0')}</div>
                    <div className="lesson-module-copy">
                      <div className="lesson-module-badges">
                        <span className={`lesson-skill-pill lesson-skill-${lesson.skill.toLowerCase()}`}>{skillNames[lesson.skill]}</span>
                        <span className="tag">{bandTierLabels[lesson.bandTier]}</span>
                        {lesson.questionTypes.slice(0, 2).map((qt) => <span key={qt} className="tag">{questionTypeLabels[qt]}</span>)}
                        {lesson.questionTypes.length > 2 && <span className="tag">+{lesson.questionTypes.length - 2}</span>}
                        <span className={`lesson-status-pill ${statusClass(lesson.status)}`}>{statusLabel(lesson.status)}</span>
                      </div>
                      <h3>{lesson.title}</h3>
                      <p>{lesson.summary || lesson.objectives[0] || lesson.sourceTitle}</p>
                      <div className="lesson-module-meta">
                        <span><Clock size={14} /> {lesson.readingMinutes} phút</span>
                        <span>{lesson.exerciseCount} bài tập</span>
                        <span>{lesson.sourceTitle}</span>
                      </div>
                    </div>
                    <button className="button button-secondary" onClick={() => openLibrary(lesson)} aria-label={`Mở bài ${lesson.title}`}>
                      {lesson.status === 'COMPLETED' ? <CheckCircle2 size={17} /> : <BookOpen size={17} />}
                      <span>Mở bài</span>
                    </button>
                  </article>
                ))}
              </div>
              {visibleLibrary.length > 0 && (
                <nav className="lesson-pagination" data-testid="library-pagination" aria-label="Phân trang thư viện bài học">
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={safeLibraryPage <= 1}
                    onClick={() => changeLibraryPage(Math.max(1, safeLibraryPage - 1))}
                  >
                    <ArrowLeft size={16} /> Trang trước
                  </button>
                  <span className="lesson-pagination-info">Trang {safeLibraryPage} / {libraryTotalPages} · {visibleLibrary.length} bài học</span>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={safeLibraryPage >= libraryTotalPages}
                    onClick={() => changeLibraryPage(Math.min(libraryTotalPages, safeLibraryPage + 1))}
                  >
                    Trang sau <ArrowRight size={16} />
                  </button>
                </nav>
              )}
              {visibleLibrary.length === 0 && (
                <p className="empty-state">Không có bài học nào khớp với bộ lọc hiện tại.</p>
              )}
            </>
          )}
        </>
      )}

      {selectedId && (
        <>
          <div className="lesson-topbar">
            <button
              className="text-button lesson-back"
              onClick={() => {
                const nextParams = new URLSearchParams(params);
                if (detail?.roadmap) nextParams.set('stage', String(detail.roadmap.stage));
                else if (view === 'library') nextParams.set('view', 'library');
                else nextParams.set('stage', String(stage));
                nextParams.delete('lesson');
                setParams(nextParams);
              }}
            >
              <ArrowLeft size={16} /> {detail?.roadmap ? 'Trở về lộ trình' : 'Trở về danh sách bài'}
            </button>
            {detail && (
              <span className="lesson-topbar-crumb muted small">
                {detail.roadmap
                  ? `Chặng ${detail.roadmap.stage} · ${skillNames[detail.skill]} · ${detail.roadmap.fromBand.toFixed(1)} → ${detail.roadmap.toBand.toFixed(1)}`
                  : `Thư viện · ${skillNames[detail.skill]}${detail.sourceTitle ? ` · ${detail.sourceTitle}` : ''}`}
              </span>
            )}
          </div>

          {detailLoading && (
            <div className="lesson-skeleton-grid" role="status" aria-label="Đang mở bài học…">
              <div className="skeleton skeleton-header" />
              <div className="skeleton skeleton-block" />
            </div>
          )}

          {detail && parsedBody && (
            <article ref={readerRef} className="panel lesson-reader" aria-labelledby="lesson-title">
              <header className="lesson-reader-heading">
                <div>
                  <div className="lesson-module-badges">
                    <span className={`lesson-skill-pill lesson-skill-${detail.skill.toLowerCase()}`}>{skillNames[detail.skill]}</span>
                    <span className="tag">{detail.roadmap ? `${detail.roadmap.minutes} phút` : 'Chuyên sâu'}</span>
                    {detail.bandTier && <span className="tag">{bandTierLabels[detail.bandTier]}</span>}
                    {detail.questionTypes?.map((qt) => <span key={qt} className="tag">{questionTypeLabels[qt]}</span>)}
                  </div>
                  <h2 id="lesson-title">{detail.title}</h2>
                </div>
                <div className="lesson-completion">
                  <button
                    className="button button-primary"
                    disabled={busy !== null || detail.status === 'COMPLETED'}
                    onClick={() => void updateProgress(detail.status === 'NOT_STARTED' ? 'IN_PROGRESS' : 'COMPLETED')}
                  >
                    {detail.status === 'NOT_STARTED' ? 'Bắt đầu học' : detail.status === 'COMPLETED' ? 'Đã học' : 'Đánh dấu đã học'}
                  </button>
                  <span className="muted small">
                    {detail.status === 'COMPLETED' ? 'Đã lưu tiến độ học.' : 'Hoàn thành phần tự luyện và checkpoint trước khi đánh dấu.'}
                  </span>
                </div>
              </header>

              <nav className="lesson-stepper" role="tablist" aria-label="Các phần bài học">
                <button
                  type="button"
                  role="tab"
                  aria-selected={phase === 'concepts'}
                  className={phase === 'concepts' ? 'is-active' : ''}
                  onClick={() => switchPhase('concepts')}
                >
                  <span className="lesson-step-index">1</span>
                  <span>Kiến thức &amp; Ví dụ</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={phase === 'practice'}
                  className={phase === 'practice' ? 'is-active' : ''}
                  onClick={() => switchPhase('practice')}
                >
                  <span className="lesson-step-index">2</span>
                  <span>Thực hành từng bước</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={phase === 'quiz'}
                  className={phase === 'quiz' ? 'is-active' : ''}
                  onClick={() => switchPhase('quiz')}
                >
                  <span className="lesson-step-index">3</span>
                  <span>Checkpoint &amp; Quiz ({answeredCount}/{detail.exercises.length})</span>
                </button>
              </nav>

              {phase === 'concepts' && (
                <section key="concepts" className="lesson-phase-panel lesson-tab-panel" role="tabpanel" aria-label="Kiến thức và Ví dụ">
                  <div className="lesson-objectives-card">
                    <span className="section-label">Mục tiêu bài học</span>
                    <ul className="lesson-objectives">
                      {detail.objectives.map((objective) => <li key={objective}>{objective}</li>)}
                    </ul>
                    {detail.roadmap && detail.roadmap.prerequisites.length > 0 && (
                      <p className="muted small lesson-prereqs">
                        Nên học trước:{' '}
                        {detail.roadmap.prerequisites.map((id) => (
                          <Link key={id} to={`/lessons?${lessonParamsFor(params, id, lessons.find((lesson) => lesson.id === id)?.roadmap.stage ?? stage)}`}>
                            {lessons.find((lesson) => lesson.id === id)?.title ?? id}{' '}
                          </Link>
                        ))}
                      </p>
                    )}
                  </div>
                  <MarkdownFeedback value={parsedBody.conceptsMarkdown} labelledBy="lesson-title" />
                  <div className="lesson-phase-footer">
                    <button className="button button-primary" type="button" onClick={() => switchPhase('practice')}>
                      Tiếp tục: Thực hành từng bước <ArrowRight size={16} />
                    </button>
                  </div>
                </section>
              )}

              {phase === 'practice' && (
                <section key="practice" className="lesson-phase-panel lesson-tab-panel" role="tabpanel" aria-label="Thực hành từng bước">
                  {parsedBody.practiceSteps.length > 0 ? (
                    <>
                      <div className="lesson-steps-progress">
                        <div className="lesson-roadmap-progress-row">
                          <strong>{stepDoneCount}/{stepTotal} bước đã xong</strong>
                          <span className="mono lesson-progress-pct">{stepDonePercent}%</span>
                        </div>
                        <div className="lesson-progress-track" role="progressbar" aria-valuenow={stepDonePercent} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ thực hành từng bước">
                          <span style={{ width: `${stepDonePercent}%` }} />
                        </div>
                      </div>
                      <div className="lesson-step-cards">
                        {parsedBody.practiceSteps.map((step, index) => {
                          const isDone = Boolean(completedSteps[index]);
                          return (
                            <article className={`lesson-step-card ${isDone ? 'is-done' : ''}`} key={`${index}-${step.title}`}>
                              <div className="lesson-step-card-header">
                                <span className="lesson-step-num">{String(index + 1).padStart(2, '0')}</span>
                                <h3>{step.title}</h3>
                                {step.duration && <span className="tag">{step.duration}</span>}
                                <button
                                  type="button"
                                  className={`lesson-step-check ${isDone ? 'is-done' : ''}`}
                                  aria-pressed={isDone}
                                  onClick={() => toggleStep(index)}
                                >
                                  <CheckCircle2 size={15} />
                                  <span>{isDone ? 'Đã xong' : 'Đánh dấu xong'}</span>
                                </button>
                              </div>
                              {step.body && <MarkdownFeedback value={step.body} labelledBy="lesson-title" />}
                            </article>
                          );
                        })}
                      </div>
                    </>
                  ) : parsedBody.practiceMarkdown ? (
                    <MarkdownFeedback value={parsedBody.practiceMarkdown} labelledBy="lesson-title" />
                  ) : (
                    <p className="muted">Bài học này không tách bước thực hành riêng; chuyển sang phần Checkpoint &amp; Quiz bên dưới.</p>
                  )}
                  <div className="lesson-phase-footer">
                    <button className="button button-secondary" type="button" onClick={() => switchPhase('concepts')}>
                      <ArrowLeft size={16} /> Quay lại Kiến thức
                    </button>
                    <button className="button button-primary" type="button" onClick={() => switchPhase('quiz')}>
                      Tiếp tục: Checkpoint &amp; Quiz <ArrowRight size={16} />
                    </button>
                  </div>
                </section>
              )}

              {phase === 'quiz' && (
                <section key="quiz" className="lesson-phase-panel lesson-tab-panel" role="tabpanel" aria-label="Checkpoint và Quiz">
                  <section className="lesson-checkpoint">
                    <h3>{detail.roadmap ? 'Checkpoint trước khi chuyển chặng' : 'Gợi ý luyện tập tiếp theo'}</h3>
                    <p>{detail.roadmap ? detail.roadmap.checkpoint : 'Hoàn thành phần câu hỏi kiểm tra bên dưới và đối chiếu giải thích trước khi chuyển sang bài tiếp theo.'}</p>
                    <Link className="text-button" to={lessonCheckpointPath(detail.skill, params)}>
                      Luyện {skillNames[detail.skill]} trong Practice <ArrowRight size={15} />
                    </Link>
                  </section>

                  <section className="lesson-quiz" aria-labelledby="lesson-quiz-title">
                    <div className="lesson-quiz-header">
                      <h3 id="lesson-quiz-title">Kiểm tra kiến thức</h3>
                      <span className="mono lesson-quiz-counter">
                        {answeredCount}/{detail.exercises.length} đã trả lời · {correctCount}/{detail.exercises.length} đúng
                      </span>
                    </div>
                    {detail.exercises.map((exercise, index) => (
                      <form key={exercise.id} className="lesson-question" onSubmit={(event) => { event.preventDefault(); void check(exercise.id); }}>
                        <p className="lesson-question-prompt" id={`prompt-${exercise.id}`}>{index + 1}. {exercise.prompt}</p>
                        {exercise.options.length ? (
                          <fieldset aria-labelledby={`prompt-${exercise.id}`}>
                            <legend className="sr-only">Chọn câu trả lời cho câu {index + 1}</legend>
                            {exercise.options.map((option) => (
                              <label key={option} className="lesson-answer-option">
                                <input
                                  type="radio"
                                  name={exercise.id}
                                  value={option}
                                  checked={answers[exercise.id] === option}
                                  onChange={() => setAnswers((current) => ({ ...current, [exercise.id]: option }))}
                                />
                                {option}
                              </label>
                            ))}
                          </fieldset>
                        ) : (
                          <input
                            id={`answer-${exercise.id}`}
                            aria-labelledby={`prompt-${exercise.id}`}
                            value={answers[exercise.id] ?? ''}
                            onChange={(event) => setAnswers((current) => ({ ...current, [exercise.id]: event.target.value }))}
                          />
                        )}
                        <button className="button button-secondary" disabled={busy !== null || !answers[exercise.id]?.trim()} type="submit">
                          {busy === exercise.id ? 'Đang kiểm tra…' : 'Kiểm tra'}
                        </button>
                        {feedback[exercise.id] && (
                          <p className={`lesson-answer-feedback ${feedback[exercise.id]!.isCorrect ? 'correct' : ''}`} role="status">
                            {feedback[exercise.id]!.feedback}
                          </p>
                        )}
                      </form>
                    ))}
                  </section>

                  <div className="lesson-phase-footer">
                    {detail.status !== 'COMPLETED' ? (
                      <button className="button button-primary" disabled={busy !== null} onClick={() => void updateProgress('COMPLETED')}>
                        Đánh dấu đã học
                      </button>
                    ) : nextLesson ? (
                      <button className="button button-primary" type="button" onClick={() => open(nextLesson)}>
                        Bài tiếp theo: {nextLesson.title} <ArrowRight size={16} />
                      </button>
                    ) : null}
                  </div>

                  <details className="lesson-references">
                    <summary>Nguồn tham khảo ({detail.references.length})</summary>
                    {detail.references.map((reference, index) => (
                      <div key={`${reference.sourceId}-${index}`}>
                        <strong>{reference.title}</strong>
                        {/\.pdf$/i.test(reference.title) && (
                          <a className="text-button" href={`/api/v1/local-content?sourceId=${encodeURIComponent(reference.sourceId)}`} target="_blank" rel="noreferrer">
                            Mở tài liệu local
                          </a>
                        )}
                        <p>{reference.locator}</p>
                        <small>SHA-256: {reference.sha256 ?? 'Không có hash nguồn'}</small>
                      </div>
                    ))}
                    <p>
                      <a href="https://ielts.org/take-a-test/preparation-resources/writing-test-resources" target="_blank" rel="noreferrer">Tiêu chí Writing chính thức</a>
                      {' · '}
                      <a href="https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-speaking" target="_blank" rel="noreferrer">Cấu trúc Speaking chính thức</a>
                    </p>
                  </details>
                </section>
              )}
            </article>
          )}
        </>
      )}
    </div>
  );
}

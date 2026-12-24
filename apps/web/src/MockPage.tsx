import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flag, Mic, Square } from 'lucide-react';
import type {
  ExplainMistakeReply,
  MockQuestionSnapshot,
  MockResponse,
  MockResult,
  MockSessionOptions,
  MockSkill,
  MockStimulusRef,
} from '@ielts/shared';
import {
  api,
  getPersistedMockSessionId,
  mockResponseAfterAcknowledgement,
  mockResponseToSave,
  preserveSavedMockRecordingRefs,
  shouldReplaceSavedMockResponse,
  type MockAnalytics,
  type MockPendingResponse,
  useAppStore,
} from './store';
import { MarkdownFeedback } from './MarkdownFeedback';
import { ErrorState, Loading, PageHeader, skillLabel } from './shared-ui';
import './MockPage.css';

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
  { value: 'cambridge-19-test-1', label: 'Mock 16 · Cambridge 19 Test 1', group: 'Cambridge IELTS 19' },
  { value: 'cambridge-19-test-2', label: 'Mock 24 · Cambridge 19 Test 2', group: 'Cambridge IELTS 19' },
  { value: 'cambridge-19-test-3', label: 'Mock 25 · Cambridge 19 Test 3', group: 'Cambridge IELTS 19' },
  { value: 'cambridge-19-test-4', label: 'Mock 26 · Cambridge 19 Test 4', group: 'Cambridge IELTS 19' },
  { value: 'cambridge-18-test-1', label: 'Mock 15 · Cambridge 18 Test 1', group: 'Cambridge IELTS 18' },
  { value: 'cambridge-18-test-2', label: 'Mock 27 · Cambridge 18 Test 2', group: 'Cambridge IELTS 18' },
  { value: 'cambridge-18-test-3', label: 'Mock 28 · Cambridge 18 Test 3', group: 'Cambridge IELTS 18' },
  { value: 'cambridge-18-test-4', label: 'Mock 29 · Cambridge 18 Test 4', group: 'Cambridge IELTS 18' },
  { value: 'cambridge-17-test-1', label: 'Mock 4 · Cambridge 17 Test 1', group: 'Cambridge IELTS 17' },
  { value: 'cambridge-17-test-2', label: 'Mock 5 · Cambridge 17 Test 2', group: 'Cambridge IELTS 17' },
  { value: 'cambridge-17-test-3', label: 'Mock 7 · Cambridge 17 Test 3', group: 'Cambridge IELTS 17' },
  { value: 'cambridge-17-test-4', label: 'Mock 9 · Cambridge 17 Test 4', group: 'Cambridge IELTS 17' },
  { value: 'cambridge-15-test-1', label: 'Mock 58 · Cambridge 15 Test 1', group: 'Cambridge IELTS 15' },
  { value: 'cambridge-15-test-2', label: 'Mock 59 · Cambridge 15 Test 2', group: 'Cambridge IELTS 15' },
  { value: 'cambridge-15-test-3', label: 'Mock 60 · Cambridge 15 Test 3', group: 'Cambridge IELTS 15' },
  { value: 'cambridge-15-test-4', label: 'Mock 61 · Cambridge 15 Test 4', group: 'Cambridge IELTS 15' },
  { value: 'cambridge-14-test-1', label: 'Mock 17 · Cambridge 14 Test 1', group: 'Cambridge IELTS 14' },
  { value: 'cambridge-14-test-2', label: 'Mock 36 · Cambridge 14 Test 2', group: 'Cambridge IELTS 14' },
  { value: 'cambridge-14-test-3', label: 'Mock 37 · Cambridge 14 Test 3', group: 'Cambridge IELTS 14' },
  { value: 'cambridge-14-test-4', label: 'Mock 38 · Cambridge 14 Test 4', group: 'Cambridge IELTS 14' },
  { value: 'cambridge-13-test-1', label: 'Mock 21 · Cambridge 13 Test 1', group: 'Cambridge IELTS 13' },
  { value: 'cambridge-13-test-2', label: 'Mock 48 · Cambridge 13 Test 2', group: 'Cambridge IELTS 13' },
  { value: 'cambridge-13-test-3', label: 'Mock 49 · Cambridge 13 Test 3', group: 'Cambridge IELTS 13' },
  { value: 'cambridge-13-test-4', label: 'Mock 50 · Cambridge 13 Test 4', group: 'Cambridge IELTS 13' },
  { value: 'cambridge-12-test-5', label: 'Mock 39 · Cambridge 12 Test 5', group: 'Cambridge IELTS 12' },
  { value: 'cambridge-12-test-6', label: 'Mock 40 · Cambridge 12 Test 6', group: 'Cambridge IELTS 12' },
  { value: 'cambridge-12-test-7', label: 'Mock 41 · Cambridge 12 Test 7', group: 'Cambridge IELTS 12' },
  { value: 'cambridge-12-test-8', label: 'Mock 3 · Cambridge 12 Test 8', group: 'Cambridge IELTS 12' },
  { value: 'ieos-composite-academic-mock-1', label: 'Mock 1 · Cambridge 11 Test 1', group: 'Cambridge IELTS 11' },
  { value: 'cambridge-11-test-2', label: 'Mock 12 · Cambridge 11 Test 2', group: 'Cambridge IELTS 11' },
  { value: 'ieos-composite-mock-2', label: 'Mock 2 · Cambridge 11 Test 3', group: 'Cambridge IELTS 11' },
  { value: 'cambridge-11-test-4', label: 'Mock 13 · Cambridge 11 Test 4', group: 'Cambridge IELTS 11' },
  { value: 'cambridge-10-test-1', label: 'Mock 6 · Cambridge 10 Test 1', group: 'Cambridge IELTS 10' },
  { value: 'cambridge-10-test-2', label: 'Mock 8 · Cambridge 10 Test 2', group: 'Cambridge IELTS 10' },
  { value: 'cambridge-10-test-3', label: 'Mock 10 · Cambridge 10 Test 3', group: 'Cambridge IELTS 10' },
  { value: 'cambridge-10-test-4', label: 'Mock 11 · Cambridge 10 Test 4', group: 'Cambridge IELTS 10' },
  { value: 'cambridge-9-test-1', label: 'Mock 54 · Cambridge 9 Test 1', group: 'Cambridge IELTS 9' },
  { value: 'cambridge-9-test-2', label: 'Mock 55 · Cambridge 9 Test 2', group: 'Cambridge IELTS 9' },
  { value: 'cambridge-9-test-3', label: 'Mock 56 · Cambridge 9 Test 3', group: 'Cambridge IELTS 9' },
  { value: 'cambridge-9-test-4', label: 'Mock 57 · Cambridge 9 Test 4', group: 'Cambridge IELTS 9' },
  { value: 'cambridge-8-test-1', label: 'Mock 22 · Cambridge 8 Test 1', group: 'Cambridge IELTS 8' },
  { value: 'cambridge-8-test-2', label: 'Mock 51 · Cambridge 8 Test 2', group: 'Cambridge IELTS 8' },
  { value: 'cambridge-8-test-3', label: 'Mock 52 · Cambridge 8 Test 3', group: 'Cambridge IELTS 8' },
  { value: 'cambridge-8-test-4', label: 'Mock 53 · Cambridge 8 Test 4', group: 'Cambridge IELTS 8' },
  { value: 'cambridge-7-test-1', label: 'Mock 19 · Cambridge 7 Test 1', group: 'Cambridge IELTS 7' },
  { value: 'cambridge-7-test-2', label: 'Mock 42 · Cambridge 7 Test 2', group: 'Cambridge IELTS 7' },
  { value: 'cambridge-7-test-3', label: 'Mock 43 · Cambridge 7 Test 3', group: 'Cambridge IELTS 7' },
  { value: 'cambridge-7-test-4', label: 'Mock 44 · Cambridge 7 Test 4', group: 'Cambridge IELTS 7' },
  { value: 'cambridge-6-test-1', label: 'Mock 62 · Cambridge 6 Test 1', group: 'Cambridge IELTS 6' },
  { value: 'cambridge-6-test-2', label: 'Mock 63 · Cambridge 6 Test 2', group: 'Cambridge IELTS 6' },
  { value: 'cambridge-6-test-3', label: 'Mock 64 · Cambridge 6 Test 3', group: 'Cambridge IELTS 6' },
  { value: 'cambridge-6-test-4', label: 'Mock 65 · Cambridge 6 Test 4', group: 'Cambridge IELTS 6' },
  { value: 'cambridge-5-test-1', label: 'Mock 18 · Cambridge 5 Test 1', group: 'Cambridge IELTS 5' },
  { value: 'cambridge-5-test-2', label: 'Mock 45 · Cambridge 5 Test 2', group: 'Cambridge IELTS 5' },
  { value: 'cambridge-5-test-3', label: 'Mock 46 · Cambridge 5 Test 3', group: 'Cambridge IELTS 5' },
  { value: 'cambridge-5-test-4', label: 'Mock 47 · Cambridge 5 Test 4', group: 'Cambridge IELTS 5' },
  { value: 'cambridge-3-test-1', label: 'Mock 14 · Cambridge 3 Test 1', group: 'Cambridge IELTS 3' },
  { value: 'cambridge-3-test-2', label: 'Mock 30 · Cambridge 3 Test 2', group: 'Cambridge IELTS 3' },
  { value: 'cambridge-3-test-3', label: 'Mock 31 · Cambridge 3 Test 3', group: 'Cambridge IELTS 3' },
  { value: 'cambridge-3-test-4', label: 'Mock 32 · Cambridge 3 Test 4', group: 'Cambridge IELTS 3' },
  { value: 'cambridge-2-test-1', label: 'Mock 20 · Cambridge 2 Test 1', group: 'Cambridge IELTS 2' },
  { value: 'cambridge-2-test-2', label: 'Mock 33 · Cambridge 2 Test 2', group: 'Cambridge IELTS 2' },
  { value: 'cambridge-2-test-3', label: 'Mock 34 · Cambridge 2 Test 3', group: 'Cambridge IELTS 2' },
  { value: 'cambridge-2-test-4', label: 'Mock 35 · Cambridge 2 Test 4', group: 'Cambridge IELTS 2' },
  { value: 'cambridge-1-test-1', label: 'Mock 23 · Cambridge 1 Test 1', group: 'Cambridge IELTS 1' },
  { value: 'achieve-ielts-test-1', label: 'Mock 66 · Achieve IELTS Test 1', group: 'Achieve IELTS Practice Tests' },
  { value: 'achieve-ielts-test-2', label: 'Mock 67 · Achieve IELTS Test 2', group: 'Achieve IELTS Practice Tests' },
  { value: 'achieve-ielts-test-3', label: 'Mock 68 · Achieve IELTS Test 3', group: 'Achieve IELTS Practice Tests' },
  { value: 'achieve-ielts-test-4', label: 'Mock 69 · Achieve IELTS Test 4', group: 'Achieve IELTS Practice Tests' },
] as const;

const mockTestSetGroups = Array.from(new Set(mockTestSetOptions.map((option) => option.group))).map((group) => ({
  group,
  options: mockTestSetOptions.filter((option) => option.group === group),
}));

type MockDifficulty = (typeof mockDifficultyOptions)[number]['value'];
type MockForm = (typeof mockFormOptions)[number]['value'];
type MockTestSet = (typeof mockTestSetOptions)[number]['value'];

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

function MockResultPanel({
  sessionId,
  submitted,
  result,
  expired,
  questions,
  response,
  flaggedIds,
}: {
  sessionId: string;
  submitted: boolean;
  result: MockResult;
  expired: boolean;
  questions: Record<MockSkill, MockQuestionSnapshot[]>;
  response: MockResponse;
  flaggedIds: Set<string>;
}) {
  const assessMockSession = useAppStore((state) => state.assessMockSession);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'incorrect'>('all');
  const [coachById, setCoachById] = useState<Record<string, { loading: boolean; reply?: ExplainMistakeReply; error?: string }>>({});
  const [assessmentBusy, setAssessmentBusy] = useState(false);
  const [assessmentMessage, setAssessmentMessage] = useState('');
  const tutorFeedback = typeof (result as MockResult & { tutorFeedback?: unknown }).tutorFeedback === 'string'
    ? (result as MockResult & { tutorFeedback: string }).tutorFeedback.trim()
    : '';
  // Recording-only answers have no text, so the server cannot assess them.
  const ungradedSkillsWithText = (current: MockResult) => (['WRITING', 'SPEAKING'] as const).filter((skill) => current.sections[skill].status === 'UNGRADED'
    && response[skill].some((item) => (item.transcript ?? item.answer ?? '').trim()));
  const ungradedAssessmentSkills = ungradedSkillsWithText(result);
  const canRetryAssessment = submitted && !expired && ungradedAssessmentSkills.length > 0;

  async function retryMockAssessment() {
    setAssessmentBusy(true);
    setAssessmentMessage('');
    try {
      const session = await assessMockSession(sessionId);
      const remaining = session.result ? ungradedSkillsWithText(session.result) : [];
      setAssessmentMessage(remaining.length ? `${remaining.join(' và ')} vẫn chưa được chấm. Bạn có thể thử lại.` : '');
    } catch (error) {
      setAssessmentMessage(error instanceof Error ? `Không thể chấm lại Writing/Speaking: ${error.message}` : 'Không thể chấm lại Writing/Speaking. Vui lòng thử lại.');
    } finally {
      setAssessmentBusy(false);
    }
  }

  const { incorrectSet, hasDetailedIncorrectIds } = useMemo(() => {
    const ids = new Set<string>();
    let hasDetailed = false;
    for (const skill of ['LISTENING', 'READING'] as const) {
      const section = result.sections[skill];
      if (section.status === 'SCORED' && Array.isArray(section.incorrectExerciseIds)) {
        hasDetailed = true;
        section.incorrectExerciseIds.forEach((id) => ids.add(id));
      }
    }
    return { incorrectSet: ids, hasDetailedIncorrectIds: hasDetailed };
  }, [result]);

  const objectiveItems = useMemo(() => {
    const items: Array<{ skill: 'LISTENING' | 'READING'; index: number; question: MockQuestionSnapshot; userAnswer: string; flagged: boolean; isWrong: boolean }> = [];
    for (const skill of ['LISTENING', 'READING'] as const) {
      questions[skill].forEach((question, index) => {
        const entry = response[skill].find((item) => item.exerciseId === question.id);
        const userAnswer = (entry?.answer ?? entry?.transcript ?? '').trim();
        const flagged = flaggedIds.has(question.id);
        const isWrong = hasDetailedIncorrectIds
          ? (!userAnswer || incorrectSet.has(question.id))
          : (!userAnswer || flagged);
        items.push({ skill, index, question, userAnswer, flagged, isWrong });
      });
    }
    return items;
  }, [flaggedIds, hasDetailedIncorrectIds, incorrectSet, questions, response]);

  const visibleItems = reviewFilter === 'all'
    ? objectiveItems
    : objectiveItems.filter((item) => item.isWrong || Boolean(coachById[item.question.id]?.reply));

  async function askMistakeCoach(skill: 'LISTENING' | 'READING', question: MockQuestionSnapshot, userAnswer: string) {
    setCoachById((current) => ({ ...current, [question.id]: { loading: true } }));
    try {
      const reply = await api<ExplainMistakeReply>('/api/v1/tutor/explain-mistake', {
        method: 'POST',
        body: JSON.stringify({
          exerciseId: question.id,
          skill,
          prompt: question.promptMarkdown,
          userAnswer: userAnswer || '(chưa trả lời)',
          correctAnswer: '',
        }),
      });
      setCoachById((current) => ({ ...current, [question.id]: { loading: false, reply } }));
    } catch (error) {
      setCoachById((current) => ({
        ...current,
        [question.id]: { loading: false, error: error instanceof Error ? error.message : 'Không lấy được giải thích từ gia sư.' },
      }));
    }
  }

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
        {expired ? 'Chấm phần đã lưu lúc' : 'Nộp lúc'} {new Date(result.submittedAt).toLocaleString('vi-VN')}. {result.sections.WRITING.status === 'ASSESSED' ? 'Writing đã được ước lượng theo rubric; ' : 'Writing chưa chấm; '}Speaking dựa trên transcript, chưa chấm phát âm hay band tổng.
      </p>
      <div className="mock-sections">
        {mockSkills.map((skill) => {
          const section = result.sections[skill];
          const scored = (skill === 'LISTENING' || skill === 'READING') && section.status === 'SCORED';
          const assessed = section.status === 'ASSESSED';
          const writingBand = assessed && 'writingAssessment' in section ? section.writingAssessment.overallBand.toFixed(1) : null;
          return (
            <article className="mock-section" key={skill}>
              <strong>{skillLabel[skill]}</strong>
              <span className="mono">{scored ? `${section.correct} đúng · ${section.incorrect} sai` : writingBand ? `Band ${writingBand} (ước lượng)` : assessed ? 'Phản hồi transcript' : 'UNGRADED'}</span>
              <small>
                Đã trả lời {section.answered} · Chưa trả lời {section.unanswered} · Không hợp lệ {section.invalid}
              </small>
            </article>
          );
        })}
      </div>
      {assessmentMessage ? (
        <p className="muted" role="status">{assessmentMessage}</p>
      ) : submitted && ungradedAssessmentSkills.length > 0 ? (
        <p className="muted" role="status">{ungradedAssessmentSkills.join(' và ')} chưa được chấm.</p>
      ) : null}
      {canRetryAssessment && (
        <button className="button button-secondary" type="button" onClick={() => void retryMockAssessment()} disabled={assessmentBusy}>
          {assessmentBusy ? 'Đang chấm lại…' : 'Chấm lại Writing/Speaking'}
        </button>
      )}
      <div className="mock-feedback-grid">
        <div className="mock-assessment-detail">
          <strong>Examiner estimate</strong>
          {result.sections.WRITING.status === 'ASSESSED' && 'writingAssessment' in result.sections.WRITING && (
            <>
              <span>Writing · Band {result.sections.WRITING.writingAssessment.overallBand.toFixed(1)} (ước lượng AI)</span>
              <small>
                TR {result.sections.WRITING.writingAssessment.taskResponse.toFixed(1)} · CC {result.sections.WRITING.writingAssessment.coherenceCohesion.toFixed(1)} · LR {result.sections.WRITING.writingAssessment.lexicalResource.toFixed(1)} · GRA {result.sections.WRITING.writingAssessment.grammaticalRangeAccuracy.toFixed(1)}
              </small>
            </>
          )}
          {result.sections.SPEAKING.status === 'ASSESSED' && 'assessment' in result.sections.SPEAKING ? (
            <>
              <span>Speaking · phản hồi transcript, chưa có band tổng</span>
              <small>Lexical {result.sections.SPEAKING.assessment.lexicalResource.toFixed(1)} · Grammar {result.sections.SPEAKING.assessment.grammaticalRangeAccuracy.toFixed(1)} · Phát âm và lưu loát âm thanh chưa được chấm</small>
            </>
          ) : result.sections.WRITING.status !== 'ASSESSED' ? <span>UNGRADED — chưa có output Examiner hợp lệ.</span> : null}
        </div>
        <div className="mock-assessment-detail">
          <strong id="mock-tutor-feedback">Tutor feedback</strong>
          {tutorFeedback ? <MarkdownFeedback value={tutorFeedback} labelledBy="mock-tutor-feedback" /> : <span>UNGRADED — backend chưa cung cấp feedback Tutor.</span>}
        </div>
      </div>
      <p className="muted small">
        Objective tổng: {result.totals.correct} đúng · {result.totals.incorrect} sai · {result.totals.unanswered} chưa trả lời · {result.totals.invalid} không hợp lệ.
      </p>
      {objectiveItems.length > 0 && (
        <div className="mock-review-section">
          <div className="mock-review-header">
            <strong>Chi tiết Listening &amp; Reading ({objectiveItems.length} câu)</strong>
            <div className="mock-review-filters" role="group" aria-label="Lọc câu trả lời L/R">
              <button type="button" className={reviewFilter === 'all' ? 'is-active' : ''} onClick={() => setReviewFilter('all')}>
                Tất cả câu
              </button>
              <button type="button" className={reviewFilter === 'incorrect' ? 'is-active' : ''} onClick={() => setReviewFilter('incorrect')}>
                Chỉ câu sai
              </button>
            </div>
          </div>
          {visibleItems.length === 0 ? (
            <p className="muted small">Không có câu bỏ trống hoặc đã đánh dấu. Chuyển sang &ldquo;Tất cả câu&rdquo; để hỏi gia sư về bất kỳ câu nào.</p>
          ) : (
            <div className="mock-review-list">
              {visibleItems.map(({ skill, index, question, userAnswer, isWrong }) => {
                const coach = coachById[question.id];
                return (
                  <article className="mock-review-item" key={question.id}>
                    <div className="mock-review-item-head">
                      <strong>{skillLabel[skill]} · Câu {index + 1}</strong>
                      {(!hasDetailedIncorrectIds || isWrong) ? (
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={coach?.loading}
                          onClick={() => void askMistakeCoach(skill, question, userAnswer)}
                        >
                          {coach?.loading ? 'Đang phân tích…' : 'Hỏi gia sư giải thích câu sai'}
                        </button>
                      ) : (
                        <span className="tag tag-green">Đúng</span>
                      )}
                    </div>
                    <p className="mock-review-item-prompt">{question.title}</p>
                    <p className="mock-review-item-answer">Câu trả lời của bạn: <strong>{userAnswer || '(chưa trả lời)'}</strong></p>
                    {coach?.error && <p className="speech-status" role="alert">{coach.error}</p>}
                    {coach?.reply && (
                      <div className="mock-mistake-coach">
                        <p><strong>Loại bẫy:</strong> {coach.reply.trapType}</p>
                        <p><strong>Vì sao sai:</strong> {coach.reply.whyWrong}</p>
                        <p><strong>Cách nhận diện:</strong> {coach.reply.howToSpot}</p>
                        <p><strong>Bằng chứng:</strong> {coach.reply.keyEvidence}</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function MockPage() {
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
  const [flaggedIds, setFlaggedIds] = useState<Set<string>>(() => new Set());
  const [currentQuestionId, setCurrentQuestionId] = useState<string | null>(null);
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
    setCurrentQuestionId(mockSession?.questions[skill][0]?.id ?? null);
    window.setTimeout(() => document.getElementById(`mock-section-${skill.toLowerCase()}`)?.scrollIntoView({ block: 'start' }), 0);
  }

  function toggleFlag(questionId: string): void {
    setFlaggedIds((current) => {
      const next = new Set(current);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }

  const readingStimuli = useMemo(() => {
    if (!mockSession) return [];
    const seen = new Set<string>();
    const items: MockStimulusRef[] = [];
    for (const question of mockSession.questions.READING) {
      for (const stimulus of question.stimuli) {
        const key = `${stimulus.kind}:${stimulus.ref}`;
        if (!seen.has(key)) {
          seen.add(key);
          items.push(stimulus);
        }
      }
    }
    return items;
  }, [mockSession]);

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
                  {mockTestSetGroups.map(({ group, options }) => (
                    <optgroup key={group} label={group}>
                      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </optgroup>
                  ))}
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
          {mockSession.result && (
            <MockResultPanel
              sessionId={mockSession.id}
              submitted={mockSession.status === 'SUBMITTED'}
              result={mockSession.result}
              expired={mockSession.status === 'EXPIRED'}
              questions={mockSession.questions}
              response={mockSession.response}
              flaggedIds={flaggedIds}
            />
          )}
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
                {mockSession.questions[mockActiveSkill].map((question, index) => {
                  const answered = Boolean(answerFor(mockActiveSkill, question.id).trim());
                  const flagged = flaggedIds.has(question.id);
                  const current = currentQuestionId === question.id;
                  const shortLabel = mockActiveSkill === 'WRITING'
                    ? `T${index + 1}`
                    : mockActiveSkill === 'SPEAKING'
                      ? `P${index + 1}`
                      : String(index + 1);
                  return (
                    <button
                      className={`mock-question-number ${answered ? 'is-answered' : ''} ${flagged ? 'is-flagged' : ''} ${current ? 'is-current' : ''}`}
                      key={question.id}
                      type="button"
                      onClick={() => {
                        setCurrentQuestionId(question.id);
                        document.getElementById(`mock-exam-question-${mockActiveSkill.toLowerCase()}-${question.id}`)?.scrollIntoView({ block: 'start' });
                      }}
                      aria-label={`Câu ${index + 1}${answered ? ', đã trả lời' : ', chưa trả lời'}${flagged ? ', đã đánh dấu xem lại' : ''}`}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
              <div className="mock-question-legend"><span className="is-answered" /> Đã trả lời</div>
              <div className="mock-question-legend"><span className="is-flagged" /> Xem lại</div>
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
              {(() => {
                const renderQuestion = (question: MockQuestionSnapshot, index: number) => {
                  const value = answerFor(mockActiveSkill, question.id);
                  const flagged = flaggedIds.has(question.id);
                  const questionLabelId = `mock-question-${mockActiveSkill.toLowerCase()}-${question.id}`;
                  const answerId = `mock-answer-${mockActiveSkill.toLowerCase()}-${question.id}`;
                  return (
                    <article
                      className={`mock-exam-question ${flagged ? 'is-flagged' : ''}`}
                      id={`mock-exam-question-${mockActiveSkill.toLowerCase()}-${question.id}`}
                      key={question.id}
                      onFocus={() => setCurrentQuestionId(question.id)}
                    >
                      <div className="mock-question-head">
                        <span className="section-label">{index + 1}. {question.part ?? question.exerciseType}</span>
                        <button
                          type="button"
                          className={`mock-flag-button ${flagged ? 'is-flagged' : ''}`}
                          aria-pressed={flagged}
                          onClick={() => toggleFlag(question.id)}
                        >
                          <Flag size={14} />
                          <span>{flagged ? 'Đã đánh dấu' : 'Đánh dấu xem lại'}</span>
                        </button>
                      </div>
                      <h4 id={questionLabelId}>{question.title}</h4>
                      <p>{question.promptMarkdown}</p>
                      {mockActiveSkill !== 'READING' && question.stimuli.length > 0 && <MockStimuli stimuli={question.stimuli} />}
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
                };

                if (mockActiveSkill === 'READING' && readingStimuli.length > 0) {
                  return (
                    <div className="mock-reading-split">
                      <aside className="mock-reading-passage" aria-label="Reading passage">
                        <span className="section-label">Reading passage</span>
                        <MockStimuli stimuli={readingStimuli} />
                        {readingStimuli.map((stimulus) => {
                          const url = localStimulusUrl(stimulus.ref, stimulus.kind);
                          return url && stimulus.kind !== 'AUDIO' ? (
                            <iframe
                              key={`frame:${stimulus.ref}`}
                              className="mock-reading-passage-frame"
                              src={url}
                              title={`Reading passage ${stimulus.ref}`}
                            />
                          ) : null;
                        })}
                      </aside>
                      <div className="mock-reading-questions">
                        {mockSession.questions.READING.map((question, index) => renderQuestion(question, index))}
                      </div>
                    </div>
                  );
                }

                return mockSession.questions[mockActiveSkill].map((question, index) => renderQuestion(question, index));
              })()}
            </main>
          </div>
          {mockSttStatus && <p className="speech-status" role="status" aria-live="polite">{mockSttStatus}</p>}
        </section>
      )}
    </div>
  );
}

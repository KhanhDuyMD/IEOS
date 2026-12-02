import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight, MessageCircle, Mic, Square, Target } from 'lucide-react';
import type {
  ExplainMistakeReply,
  PracticeAttemptSnapshot,
  PracticeExerciseSnapshot,
  Skill,
  WritingAssessment,
  WritingComparison,
} from '@ielts/shared';
import { api, type LocalAssessmentReviewInput, type WritingAssessmentReview, useAppStore } from './store';
import { MarkdownFeedback } from './MarkdownFeedback';
import {
  EmptyState,
  formatCaptionTime,
  isSkill,
  Loading,
  PageHeader,
  practiceSkills,
  skillLabel,
  TutorChat,
} from './shared-ui';

const practiceModeMeta = {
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
} as const;

type PracticeMode = keyof typeof practiceModeMeta;

function isPracticeMode(value: string | null): value is PracticeMode {
  return value !== null && Object.prototype.hasOwnProperty.call(practiceModeMeta, value);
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
  const [lastAttempt, setLastAttempt] = useState<PracticeAttemptSnapshot | null>(null);
  const [lastSubmittedAnswer, setLastSubmittedAnswer] = useState('');
  const [mistakeExplanation, setMistakeExplanation] = useState<ExplainMistakeReply | null>(null);
  const [explainingMistake, setExplainingMistake] = useState(false);
  const [mistakeError, setMistakeError] = useState<string | null>(null);
  const [lessonRead, setLessonRead] = useState(false);
  const [lessonCollapsed, setLessonCollapsed] = useState(false);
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
    setLastAttempt(null);
    setLastSubmittedAnswer('');
    setMistakeExplanation(null);
    setExplainingMistake(false);
    setMistakeError(null);
    setLocalRecording(false);
    setLocalTranscribing(false);
    setLocalSttStatus('');
    setLessonRead(!exercise?.lesson);
    setLessonCollapsed(false);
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
      setLastAttempt(result);
      setLastSubmittedAnswer(response);
      setMistakeExplanation(null);
      setMistakeError(null);
      onAskTutor(`Exercise: ${currentExercise.promptMarkdown}\n\nLearner answer: ${response}\n\nSaved result: ${result.feedback}`);
    } catch (submitError) {
      setFeedback(submitError instanceof Error ? submitError.message : 'Không lưu được câu trả lời.');
    } finally {
      setBusy(false);
    }
  }

  async function explainCurrentMistake() {
    if (explainingMistake) return;
    setExplainingMistake(true);
    setMistakeError(null);
    try {
      const reply = await api<ExplainMistakeReply>('/api/v1/tutor/explain-mistake', {
        method: 'POST',
        body: JSON.stringify({
          exerciseId: currentExercise.id,
          skill: currentExercise.skill,
          prompt: currentExercise.promptMarkdown,
          userAnswer: lastSubmittedAnswer,
          correctAnswer: '',
        }),
      });
      setMistakeExplanation(reply);
    } catch (explainError) {
      setMistakeError(explainError instanceof Error ? explainError.message : 'Không tải được giải thích lỗi sai.');
    } finally {
      setExplainingMistake(false);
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
      <div className="practice-split-workspace">
        <div className="practice-split-pane-sticky">
          <section className={`skill-lesson-before ${lessonRead ? 'is-read' : ''}`} aria-labelledby="practice-lesson-title">
            {lesson && lessonCollapsed ? (
              <div className="panel-heading" style={{ marginBottom: 0 }}>
                <h3 id="practice-lesson-title" style={{ margin: 0, fontSize: '0.98rem' }}>Học trước khi làm (Đã xem)</h3>
                <button className="text-button" type="button" onClick={() => setLessonCollapsed(false)}>
                  Mở rộng
                </button>
              </div>
            ) : (
              <>
                <div className="panel-heading">
                  <div>
                    <span className="section-label">Học trước khi làm</span>
                    <h3 id="practice-lesson-title">{lesson?.title ?? (lessonLoading ? 'Đang tìm kiến thức trong kho tài liệu…' : 'Chưa có lesson đã xác minh')}</h3>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {lesson && <span className="tag tag-green">{lesson.referenceOnly ? 'Nguồn tham khảo' : 'Lesson'}</span>}
                    {lesson && lessonRead && (
                      <button className="text-button" type="button" onClick={() => setLessonCollapsed(true)}>
                        Thu gọn
                      </button>
                    )}
                  </div>
                </div>
                {lesson ? (
                  <>
                    <MarkdownFeedback value={lessonBodyWithoutDuplicateTitle(lesson.bodyMarkdown, lesson.title)} labelledBy="practice-lesson-title" />
                    {lesson.referenceOnly && <p className="muted small">Nội dung lấy từ kho local theo nguồn và vị trí hiển thị; không tự tạo kiến thức.</p>}
                    <button className="button button-primary" type="button" onClick={() => { setLessonRead(true); setLessonCollapsed(true); }} disabled={lessonRead}>
                      {lessonRead ? 'Đã học · Làm bài' : 'Đã học, bắt đầu bài tập'}
                    </button>
                  </>
                ) : (
                  <p className="muted">{lessonLoading ? 'Đang đối chiếu bài với nguồn tài liệu local.' : 'Chưa tìm thấy tài liệu học đã xác minh cho bài này. Có thể làm bài nhưng không hiển thị kiến thức đoán.'}</p>
                )}
              </>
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
        </div>
        <div className="practice-split-answer-pane">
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
          {lastAttempt?.isCorrect === false && (
            <div className="mistake-coach-block">
              <button
                className="button button-secondary"
                type="button"
                disabled={explainingMistake}
                onClick={() => void explainCurrentMistake()}
              >
                {explainingMistake ? 'Đang phân tích lỗi sai…' : 'Hỏi gia sư giải thích lỗi sai'}
              </button>
              {mistakeError && <p className="muted small" role="alert">{mistakeError}</p>}
              {mistakeExplanation && (
                <div className="panel" aria-label="Giải thích lỗi sai">
                  <p><strong>Loại bẫy:</strong> {mistakeExplanation.trapType}</p>
                  <p><strong>Vì sao sai:</strong> {mistakeExplanation.whyWrong}</p>
                  <p><strong>Cách nhận diện:</strong> {mistakeExplanation.howToSpot}</p>
                  <p><strong>Bằng chứng:</strong> {mistakeExplanation.keyEvidence}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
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
    comparison?: WritingComparison | null;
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

export default function PracticePage() {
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
    comparison?: WritingComparison | null;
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
          <div className="practice-layout practice-split-workspace">
            <section className="panel prompt-panel practice-split-pane-sticky">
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
              <div className="word-count-meter">
                <div className="word-count-meter-row">
                  <span className="muted small">{words} / 250 từ mục tiêu</span>
                  <span className="mono small">{Math.min(100, Math.round((words / 250) * 100))}%</span>
                </div>
                <div className="word-count-meter-track" role="progressbar" aria-valuenow={Math.min(250, words)} aria-valuemin={0} aria-valuemax={250} aria-label="Số từ mục tiêu">
                  <span style={{ width: `${Math.min(100, Math.round((words / 250) * 100))}%` }} />
                </div>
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

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Play, RotateCcw, Square } from 'lucide-react';
import type { ShadowingAttemptSnapshot, ShadowingCaption, ShadowingClipSnapshot } from '@ielts/shared';
import { useAppStore } from './store';
import { EmptyState, formatCaptionTime, PageHeader } from './shared-ui';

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

export default function ShadowingPage() {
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

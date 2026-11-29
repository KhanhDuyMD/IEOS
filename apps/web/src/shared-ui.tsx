import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { CircleAlert, MessageCircle, Send } from 'lucide-react';
import type { Skill, TutorMessage } from '@ielts/shared';
import { useAppStore } from './store';

export const skillLabel: Record<Skill, string> = {
  LISTENING: 'Listening',
  READING: 'Reading',
  WRITING: 'Writing',
  SPEAKING: 'Speaking',
  GRAMMAR: 'Grammar',
  VOCABULARY: 'Vocabulary',
};

export const practiceSkills = Object.keys(skillLabel) as Skill[];

export function isSkill(value: string | null): value is Skill {
  return value !== null && practiceSkills.includes(value as Skill);
}

export function formatCaptionTime(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function PageHeader({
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

export function EmptyState({ text }: { text: string }) {
  return <div className="empty-state">{text}</div>;
}

export function Loading() {
  return (
    <div className="page">
      <div className="skeleton skeleton-header" />
      <div className="skeleton skeleton-block" />
      <div className="skeleton skeleton-block" />
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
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

export function TutorChat({ skill, promptSeed }: { skill: Skill; promptSeed: string }) {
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

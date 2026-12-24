import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCw, Sparkles } from 'lucide-react';
import type { Skill } from '@ielts/shared';
import {
  useAppStore,
  type AgentRunsSummary,
  type RemediationPlanResult,
} from './store';
import './AgentInsightsPanel.css';

const SKILLS: readonly Skill[] = [
  'LISTENING',
  'READING',
  'WRITING',
  'SPEAKING',
  'GRAMMAR',
  'VOCABULARY',
];

const SKILL_LABELS: Record<Skill, string> = {
  LISTENING: 'Listening',
  READING: 'Reading',
  WRITING: 'Writing',
  SPEAKING: 'Speaking',
  GRAMMAR: 'Grammar',
  VOCABULARY: 'Vocabulary',
};

function runStatusTagClass(status: string): string {
  if (status === 'SUCCESS') return 'tag tag-green';
  if (status === 'FAILED') return 'tag tag-coral';
  return 'tag tag-amber';
}

export function AgentInsightsPanel() {
  const requestRemediationPlan = useAppStore((state) => state.requestRemediationPlan);
  const fetchAgentRunsSummary = useAppStore((state) => state.fetchAgentRunsSummary);

  const [selectedSkill, setSelectedSkill] = useState<'ALL' | Skill>('ALL');
  const [plan, setPlan] = useState<RemediationPlanResult | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const [runsSummary, setRunsSummary] = useState<AgentRunsSummary | null>(null);
  const [runsLoading, setRunsLoading] = useState(false);
  const [runsError, setRunsError] = useState<string | null>(null);

  const loadRunsSummary = useCallback(async () => {
    setRunsLoading(true);
    setRunsError(null);
    try {
      const summary = await fetchAgentRunsSummary();
      setRunsSummary(summary);
    } catch (error) {
      setRunsError(error instanceof Error ? error.message : 'Không tải được hoạt động Agent.');
    } finally {
      setRunsLoading(false);
    }
  }, [fetchAgentRunsSummary]);

  useEffect(() => {
    void loadRunsSummary();
  }, [loadRunsSummary]);

  async function handleAnalyze() {
    setPlanLoading(true);
    setPlanError(null);
    try {
      const result = await requestRemediationPlan(
        selectedSkill === 'ALL'
          ? { source: 'RECENT', maxLessons: 3 }
          : { source: 'RECENT', skill: selectedSkill, maxLessons: 3 },
      );
      setPlan(result);
      void loadRunsSummary();
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : 'Không phân tích được lỗi học tập.');
    } finally {
      setPlanLoading(false);
    }
  }

  const totalRuns = runsSummary?.aggregates.total ?? 0;
  const successCount = runsSummary?.aggregates.byStatus.SUCCESS ?? 0;
  const successRate = totalRuns > 0 ? Math.round((successCount / totalRuns) * 100) : 0;
  const avgLatency = runsSummary?.aggregates.latency.averageMs;
  const recentItems = runsSummary?.recentRuns.items ?? [];

  return (
    <div className="agent-insights-grid">
      <section className="panel progress-report" aria-labelledby="remediation-coach-title">
        <div className="panel-heading">
          <div>
            <span className="section-label">Remediation Coach</span>
            <h2 id="remediation-coach-title">Trợ lý vá lỗ hổng</h2>
          </div>
          {plan && (
            <span className={plan.provider.mode === 'PROVIDER' ? 'tag tag-green' : 'tag'}>
              {plan.provider.mode === 'PROVIDER' ? plan.provider.model : 'DETERMINISTIC'}
            </span>
          )}
        </div>

        <div className="agent-toolbar">
          <label className="sr-only" htmlFor="remediation-skill-select">
            Chọn kỹ năng cần phân tích
          </label>
          <select
            id="remediation-skill-select"
            className="agent-select"
            value={selectedSkill}
            onChange={(event) => setSelectedSkill(event.target.value as 'ALL' | Skill)}
            disabled={planLoading}
          >
            <option value="ALL">Tất cả kỹ năng</option>
            {SKILLS.map((skill) => (
              <option key={skill} value={skill}>
                {SKILL_LABELS[skill]}
              </option>
            ))}
          </select>
          <button
            className="button button-primary button-compact"
            type="button"
            onClick={() => void handleAnalyze()}
            disabled={planLoading}
          >
            <Sparkles size={15} />
            {planLoading ? 'Đang phân tích…' : 'Phân tích lỗi & gợi ý bài học'}
          </button>
        </div>

        {planError && (
          <p className="live-message" role="alert">
            {planError}
          </p>
        )}

        {plan ? (
          <div className="agent-plan-body">
            <div className="agent-detail-card">
              <span className="section-label">Chẩn đoán</span>
              <p>{plan.diagnosis}</p>
            </div>

            {plan.actionSteps.length > 0 && (
              <div className="agent-detail-card">
                <span className="section-label">Bước hành động</span>
                <ul className="agent-action-list">
                  {plan.actionSteps.map((step, index) => (
                    <li key={index}>{step}</li>
                  ))}
                </ul>
              </div>
            )}

            {plan.recommendedLessons.length > 0 && (
              <div className="agent-lesson-list">
                <span className="section-label">Bài học gợi ý</span>
                {plan.recommendedLessons.map((lesson) => (
                  <Link
                    key={lesson.id}
                    to={`/lessons?view=library&lesson=${encodeURIComponent(lesson.id)}`}
                    className="agent-lesson-card"
                  >
                    <div className="agent-lesson-card-head">
                      <strong>{lesson.title}</strong>
                      <span className={`lesson-skill-pill lesson-skill-${lesson.skill.toLowerCase()}`}>
                        {SKILL_LABELS[lesson.skill]}
                      </span>
                    </div>
                    <p>{lesson.reason}</p>
                    <span className="agent-lesson-card-meta">
                      {lesson.exerciseCount} bài tập · Mở bài học <ArrowRight size={14} />
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : (
          !planError && (
            <p className="agent-empty-hint">
              Chọn kỹ năng và nhấn <strong>Phân tích lỗi &amp; gợi ý bài học</strong> để Agent quét câu sai gần đây và đề xuất bài học đích từ thư viện.
            </p>
          )
        )}
      </section>

      <section className="panel progress-report" aria-labelledby="agent-activity-title">
        <div className="panel-heading">
          <div>
            <span className="section-label">Agent Observability</span>
            <h2 id="agent-activity-title">Hoạt động Agent (AgentRun)</h2>
          </div>
          <button
            className="button button-secondary button-compact"
            type="button"
            onClick={() => void loadRunsSummary()}
            disabled={runsLoading}
          >
            <RefreshCw size={14} />
            {runsLoading ? 'Đang tải…' : 'Làm mới'}
          </button>
        </div>

        {runsError ? (
          <p className="live-message" role="alert">
            {runsError}
          </p>
        ) : runsSummary ? (
          <div className="agent-plan-body">
            <div className="agent-metrics-grid">
              <div className="agent-metric-card">
                <span className="section-label">Tổng lượt chạy</span>
                <strong className="agent-metric-value">{totalRuns}</strong>
                <p className="muted small">Thành công: {successCount}</p>
              </div>
              <div className="agent-metric-card">
                <span className="section-label">Tỷ lệ thành công</span>
                <strong className="agent-metric-value">{successRate}%</strong>
                <p className="muted small">
                  Fallback: {runsSummary.aggregates.fallbacks.count} · Retry: {runsSummary.aggregates.retries.count}
                </p>
              </div>
              <div className="agent-metric-card">
                <span className="section-label">Độ trễ trung bình</span>
                <strong className="agent-metric-value">
                  {avgLatency != null ? `${avgLatency} ms` : '—'}
                </strong>
                <p className="muted small">
                  p95: {runsSummary.aggregates.latency.p95Ms != null ? `${runsSummary.aggregates.latency.p95Ms} ms` : '—'}
                </p>
              </div>
            </div>

            {recentItems.length > 0 ? (
              <div className="agent-run-list">
                {recentItems.slice(0, 6).map((item) => (
                  <div className="agent-run-row" key={item.id}>
                    <div className="agent-run-row-head">
                      <strong>{item.agentRole}</strong>
                      <span className={runStatusTagClass(item.status)}>{item.status}</span>
                    </div>
                    <p className="muted small">
                      {item.provider}/{item.model} · {item.latencyMs} ms
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="agent-empty-hint">Chưa có AgentRun nào được ghi nhận.</p>
            )}
          </div>
        ) : (
          <div className="agent-skeleton-stack" role="status" aria-label="Đang tải dữ liệu AgentRun">
            <div className="skeleton agent-skeleton-block" />
            <div className="skeleton agent-skeleton-block" />
          </div>
        )}
      </section>
    </div>
  );
}

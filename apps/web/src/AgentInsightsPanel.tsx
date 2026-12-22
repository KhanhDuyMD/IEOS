import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Skill } from '@ielts/shared';
import {
  useAppStore,
  type AgentRunsSummary,
  type RemediationPlanResult,
} from './store';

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
    <div style={{ display: 'grid', gap: '14px', minWidth: 0 }}>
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

        <div
          className="form-actions"
          style={{ alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}
        >
          <label className="sr-only" htmlFor="remediation-skill-select">
            Chọn kỹ năng cần phân tích
          </label>
          <select
            id="remediation-skill-select"
            value={selectedSkill}
            onChange={(event) => setSelectedSkill(event.target.value as 'ALL' | Skill)}
            disabled={planLoading}
            style={{ maxWidth: '220px' }}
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
            {planLoading ? 'Đang phân tích…' : 'Phân tích lỗi & gợi ý bài học'}
          </button>
        </div>

        {planError && (
          <p className="live-message" role="alert">
            {planError}
          </p>
        )}

        {plan && (
          <div style={{ display: 'grid', gap: '12px', minWidth: 0 }}>
            <div className="progress-report-card" style={{ overflowWrap: 'anywhere' }}>
              <span className="section-label">Chẩn đoán</span>
              <p style={{ margin: '6px 0 0' }}>{plan.diagnosis}</p>
            </div>

            {plan.actionSteps.length > 0 && (
              <div className="progress-report-card" style={{ overflowWrap: 'anywhere' }}>
                <span className="section-label">Bước hành động</span>
                <ul style={{ margin: '8px 0 0', paddingLeft: '18px', display: 'grid', gap: '6px' }}>
                  {plan.actionSteps.map((step, index) => (
                    <li key={index}>{step}</li>
                  ))}
                </ul>
              </div>
            )}

            {plan.recommendedLessons.length > 0 && (
              <div style={{ display: 'grid', gap: '8px', minWidth: 0 }}>
                <span className="section-label">Bài học gợi ý</span>
                {plan.recommendedLessons.map((lesson) => (
                  <Link
                    key={lesson.id}
                    to={`/learn?lesson=${encodeURIComponent(lesson.id)}`}
                    className="recommendation-row"
                    style={{
                      display: 'block',
                      textDecoration: 'none',
                      color: 'inherit',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    <div className="panel-heading" style={{ marginBottom: '4px' }}>
                      <strong>{lesson.title}</strong>
                      <span className="tag">{SKILL_LABELS[lesson.skill]}</span>
                    </div>
                    <p style={{ margin: 0 }}>{lesson.reason}</p>
                    <small className="muted">{lesson.exerciseCount} bài tập · Mở bài học →</small>
                  </Link>
                ))}
              </div>
            )}
          </div>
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
            {runsLoading ? 'Đang tải…' : 'Làm mới'}
          </button>
        </div>

        {runsError ? (
          <p className="live-message" role="alert">
            {runsError}
          </p>
        ) : runsSummary ? (
          <div style={{ display: 'grid', gap: '12px', minWidth: 0 }}>
            <div className="progress-report-grid">
              <div className="progress-report-card">
                <span className="section-label">Tổng lượt chạy</span>
                <strong className="progress-report-number">{totalRuns}</strong>
                <p className="muted small">Thành công: {successCount}</p>
              </div>
              <div className="progress-report-card">
                <span className="section-label">Tỷ lệ thành công</span>
                <strong className="progress-report-number">{successRate}%</strong>
                <p className="muted small">
                  Fallback: {runsSummary.aggregates.fallbacks.count} · Retry: {runsSummary.aggregates.retries.count}
                </p>
              </div>
              <div className="progress-report-card">
                <span className="section-label">Độ trễ trung bình</span>
                <strong className="progress-report-number">
                  {avgLatency != null ? `${avgLatency} ms` : '—'}
                </strong>
                <p className="muted small">
                  p95: {runsSummary.aggregates.latency.p95Ms != null ? `${runsSummary.aggregates.latency.p95Ms} ms` : '—'}
                </p>
              </div>
            </div>

            {recentItems.length > 0 ? (
              <div style={{ display: 'grid', gap: '8px', minWidth: 0 }}>
                {recentItems.slice(0, 6).map((item) => (
                  <div className="recommendation-row" key={item.id} style={{ overflowWrap: 'anywhere' }}>
                    <div className="panel-heading" style={{ marginBottom: '2px' }}>
                      <strong>{item.agentRole}</strong>
                      <span className={item.status === 'SUCCESS' ? 'tag tag-green' : 'tag'}>
                        {item.status}
                      </span>
                    </div>
                    <p className="muted small" style={{ margin: 0 }}>
                      {item.provider}/{item.model} · {item.latencyMs} ms
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted small">Chưa có AgentRun nào được ghi nhận.</p>
            )}
          </div>
        ) : (
          <p className="muted small" role="status">
            Đang tải dữ liệu AgentRun…
          </p>
        )}
      </section>
    </div>
  );
}

import { describe, expect, it } from 'vitest';
import { dailyGuidance } from './daily-guidance';
import type { PlanWorkspaceTask } from './store';

const task = (id: string, status: PlanWorkspaceTask['status']): PlanWorkspaceTask => ({ id, status, kind: 'EXERCISE', skill: 'READING', title: id, minutes: 15, accuracy: null });

describe('daily guidance', () => {
  it('continues an active task before a pending task and sends only saved task details', () => {
    const result = dailyGuidance([task('pending', 'PENDING'), task('active', 'IN_PROGRESS'), task('done', 'COMPLETED')]);
    expect(result?.task.id).toBe('active');
    expect(result?.prompt).toContain('active');
    expect(result?.prompt).not.toContain('done');
  });

  it('does not suggest an unfinished task when all are finished or unknown', () => {
    expect(dailyGuidance([task('done', 'COMPLETED'), task('skip', 'SKIPPED'), task('unknown', null)])).toBeNull();
  });
});

import type { PlanWorkspaceTask } from './store';

export function dailyGuidance(tasks: PlanWorkspaceTask[]): { task: PlanWorkspaceTask; prompt: string } | null {
  const task = tasks.find((item) => item.status === 'IN_PROGRESS') ?? tasks.find((item) => item.status === 'PENDING');
  if (!task) return null;
  const minutes = task.minutes === null ? 'chưa có thời lượng' : `${task.minutes} phút`;
  return { task, prompt: `Hãy hướng dẫn tôi thực hiện nhiệm vụ ${task.title} (${task.skill}, ${minutes}). Đề xuất các bước ngắn phù hợp với mục tiêu này; không suy đoán kết quả hay trình độ của tôi.` };
}

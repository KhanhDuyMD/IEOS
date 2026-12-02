import type { PlanAllocation, Skill } from '@ielts/shared';

export type PlannerSkillInput = {
  skill: Skill;
  estimatedBand: number;
  targetBand: number;
  confidence: number;
  activeErrorCount: number;
};

export type BandStage = 1 | 2 | 3;

export function bandStageFor(estimatedBand: number): BandStage {
  if (estimatedBand < 5.5) return 1;
  if (estimatedBand < 6.5) return 2;
  return 3;
}

const objectiveBySkillAndStage: Partial<Record<Skill, Record<BandStage, string>>> = {
  WRITING: {
    1: 'Band 5.0→5.5: Nắm cấu trúc mở bài + overview Task 1 và bố cục 4 đoạn Task 2',
    2: 'Band 5.5→6.5: Phát triển 1 đoạn thân bài Task 2 rõ luận điểm, ví dụ và liên kết câu',
    3: 'Band 6.5→7.0+: Tinh chỉnh lập luận phản biện, từ vựng học thuật và giảm lỗi ngữ pháp lặp',
  },
  LISTENING: {
    1: 'Band 5.0→5.5: Dự đoán loại từ cần điền (Part 1–2) và bắt số, tên riêng, ngày tháng',
    2: 'Band 5.5→6.5: Theo dõi từ chuyển hướng (signposting) và bẫy đổi ý trong hội thoại Part 2–3',
    3: 'Band 6.5→7.0+: Xử lý bài giảng học thuật Part 4, nhận diện paraphrase và tốc độ nói nhanh',
  },
  READING: {
    1: 'Band 5.0→5.5: Đọc lướt tiêu đề, tìm từ khóa và xác định ý chính từng đoạn văn',
    2: 'Band 5.5→6.5: Phân biệt chính xác FALSE với NOT GIVEN và đối chiếu paraphrase',
    3: 'Band 6.5→7.0+: Làm chủ Matching Headings, tóm tắt đoạn và suy luận lập luận tác giả dưới áp lực giờ',
  },
  SPEAKING: {
    1: 'Band 5.0→5.5: Trả lời trực tiếp Part 1 (2–3 câu) và kể trải nghiệm Part 2 mạch lạc',
    2: 'Band 5.5→6.5: Mở rộng ý bằng ví dụ, so sánh và xử lý câu hỏi trừu tượng Part 3',
    3: 'Band 6.5→7.0+: Thảo luận đa chiều Part 3 với collocation tự nhiên và phát âm rõ trọng âm',
  },
  GRAMMAR: {
    1: 'Band 5.0→5.5: Kiểm soát thì cơ bản, sự hòa hợp chủ-vị và trật tự mệnh đề',
    2: 'Band 5.5→6.5: Kết hợp câu phức, mệnh đề quan hệ, câu bị động và câu điều kiện chính xác',
    3: 'Band 6.5→7.0+: Đa dạng hóa cấu trúc (đảo ngữ, phân từ, modal hoàn thành) với mật độ lỗi tối thiểu',
  },
  VOCABULARY: {
    1: 'Band 5.0→5.5: Xây vốn từ nền tảng theo chủ đề quen thuộc và collocation thông dụng',
    2: 'Band 5.5→6.5: Vận dụng từ vựng học thuật, từ đồng nghĩa paraphrase và ngữ cảnh chính xác',
    3: 'Band 6.5→7.0+: Sử dụng thành thạo từ vựng ít phổ biến (less common lexis) và sắc thái trang trọng',
  },
};

export function rankPlanSkills(input: readonly PlannerSkillInput[]): Array<PlannerSkillInput & { priority: number }> {
  return [...input]
    .map((item) => ({
      ...item,
      priority: Math.min(1, Math.max(0, Math.max(0, item.targetBand - item.estimatedBand) / 4 * 0.6 + (1 - item.confidence) * 0.25 + Math.min(1, item.activeErrorCount / 10) * 0.15)),
    }))
    .sort((a, b) => b.priority - a.priority);
}

export function buildStudyAllocation(input: readonly PlannerSkillInput[], dailyMinutes = 50): PlanAllocation[] {
  if (input.length === 0) return [];
  const ranked = rankPlanSkills(input).slice(0, Math.min(3, input.length, Math.max(1, Math.floor(dailyMinutes / 10))));
  const totalPriority = ranked.reduce((sum, item) => sum + item.priority, 0) || ranked.length;
  let remaining = dailyMinutes;

  return ranked.map((item, index) => {
    const slotsLeft = ranked.length - index;
    const maximum = remaining - 10 * (slotsLeft - 1);
    const minutes = slotsLeft === 1 ? remaining : Math.max(10, Math.min(maximum, Math.round((dailyMinutes * (item.priority || 1)) / totalPriority / 5) * 5));
    remaining -= minutes;
    const stage = bandStageFor(item.estimatedBand);
    return {
      skill: item.skill,
      minutes,
      priority: Number(item.priority.toFixed(3)),
      objective: objectiveBySkillAndStage[item.skill]?.[stage] ?? 'Ôn tập một mục tiêu IELTS trọng tâm',
      reason: `${item.skill} chênh lệch ${Math.max(0, item.targetBand - item.estimatedBand).toFixed(1)} band (GĐ ${stage}); độ tin cậy ${(item.confidence * 100).toFixed(0)}%${item.activeErrorCount > 0 ? `; ${item.activeErrorCount} lỗi đang hoạt động` : ''}`,
    };
  });
}

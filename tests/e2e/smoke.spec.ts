import { expect, test } from 'playwright/test';

test.describe('IEOS E2E smoke suite', () => {
  test.beforeAll(async ({ request }) => {
    const providerRes = await request.put('/api/v1/settings/provider', {
      data: {
        name: 'E2E Mock Provider',
        providerType: 'MOCK',
        strongModel: 'mock-ielts-examiner',
        fastModel: 'mock-ielts-examiner',
        baseUrl: null,
        apiKey: null,
      },
    });
    expect(providerRes.ok()).toBe(true);
  });

  test('dashboard loads and lesson checkpoint progress persists across reload', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('navigation')).toBeVisible();

    await page.goto('/lessons');
    const unstartedModule = page.locator('.lesson-module', { hasText: 'Chưa bắt đầu' }).first();
    await expect(unstartedModule).toBeVisible();

    await unstartedModule.getByRole('button', { name: /Mở bài/ }).click();
    await expect(page.locator('#lesson-title')).toBeVisible();

    const startButton = page.getByRole('button', { name: 'Bắt đầu học' });
    await expect(startButton).toBeVisible();
    await startButton.click();

    const completeButton = page.getByRole('button', { name: 'Đánh dấu đã học' });
    await expect(completeButton).toBeVisible();
    await completeButton.click();

    await expect(page.getByText('Đã lưu tiến độ học.')).toBeVisible();

    await page.reload();
    await expect(page.locator('#lesson-title')).toBeVisible();
    await expect(page.getByText('Đã lưu tiến độ học.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đã học' })).toBeDisabled();
  });

  test('study plan and practice skill switching render exercises', async ({ page }) => {
    await page.goto('/learn');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.goto('/practice');
    await expect(page.getByRole('heading', { name: /Luyện Writing/i })).toBeVisible();

    await page.locator('.skill-choice-grid button', { hasText: 'Reading' }).click();
    await expect(page.getByRole('heading', { name: /Luyện Reading/i })).toBeVisible();
    await expect(page.locator('main')).toContainText(/Reading/i);
  });

  test('writing draft autosaves and recovers across reload', async ({ page }) => {
    await page.goto('/practice');
    await expect(page.locator('#essay')).toBeVisible();

    const startButton = page.getByRole('button', { name: 'Bắt đầu phiên' });
    if (await startButton.isVisible()) {
      await startButton.click();
    }

    const editor = page.locator('#essay');
    await expect(editor).toBeEnabled();

    const draftText = 'Individual responsibility and public policy both matter when addressing environmental challenges.';
    const savePromise = page.waitForResponse(
      (response) => response.url().includes('/api/v1/practice/writing/sessions/') && response.request().method() === 'PUT' && response.ok(),
    );
    await editor.fill(draftText);
    await editor.blur();
    await savePromise;

    await page.reload();
    await expect(page.locator('#essay')).toHaveValue(draftText);
  });

  test('mock exam saves answer and persists across reload', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());

    await page.goto('/mock');
    const createButton = page.getByRole('button', { name: 'Tạo bộ đề' });
    await expect(createButton).toBeEnabled();
    await createButton.click();

    const startButton = page.getByRole('button', { name: 'Bắt đầu làm bài' });
    await expect(startButton).toBeVisible();
    await startButton.click();

    await expect(page.locator('#mock-session-title')).toHaveText('Mock Test đang diễn ra');

    const firstQuestion = page.locator('.mock-exam-question').first();
    const selectInput = firstQuestion.locator('select.diagnostic-answer');
    const textInput = firstQuestion.locator('textarea.diagnostic-answer');

    const savePromise = page.waitForResponse(
      (response) => response.url().includes('/api/v1/mock/sessions/') && response.request().method() !== 'GET' && response.ok(),
    );

    let savedValue = '';
    if (await selectInput.count()) {
      const options = await selectInput.locator('option').allTextContents();
      const firstChoice = options.find((text) => text && !text.includes('Chọn đáp án'));
      expect(firstChoice).toBeTruthy();
      savedValue = firstChoice!;
      await selectInput.selectOption(savedValue);
    } else {
      savedValue = 'environmental policy';
      await textInput.fill(savedValue);
    }

    await savePromise;

    await page.reload();
    await expect(page.locator('#mock-session-title')).toHaveText('Mock Test đang diễn ra');

    const reloadedQuestion = page.locator('.mock-exam-question').first();
    if (await reloadedQuestion.locator('select.diagnostic-answer').count()) {
      await expect(reloadedQuestion.locator('select.diagnostic-answer')).toHaveValue(savedValue);
    } else {
      await expect(reloadedQuestion.locator('textarea.diagnostic-answer')).toHaveValue(savedValue);
    }
  });

  test('lesson library filters by band tier and opens derived lesson', async ({ page }) => {
    await page.goto('/lessons');
    const libraryTab = page.getByRole('tab', { name: /Thư viện chuyên sâu/i });
    await expect(libraryTab).toBeVisible();
    await libraryTab.click();

    await expect(page.getByRole('heading', { name: 'Thư viện bài học chuyên sâu' })).toBeVisible();
    const tierSelect = page.getByLabel('Trình độ (Band Tier)');
    await expect(tierSelect).toBeVisible();
    await tierSelect.selectOption('FOUNDATION');

    const firstCard = page.locator('.lesson-module').first();
    await expect(firstCard).toBeVisible();
    await expect(firstCard).toContainText('Nền tảng 3.0–5.0');

    await firstCard.getByRole('button', { name: /Mở bài/ }).click();
    await expect(page.locator('#lesson-title')).toBeVisible();
    await expect(page.getByRole('button', { name: /Trở về danh sách bài/ })).toBeVisible();
  });

  test('dashboard renders daily brief and supports dark mode without overflow', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#daily-brief-title')).toHaveText('Nhiệm vụ hôm nay');

    const themeButton = page.getByRole('button', { name: /Giao diện tối|Chuyển sang chế độ tối|Tối/i }).first();
    if (await themeButton.isVisible()) {
      await themeButton.click();
    } else {
      await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    }

    const overflowDesktop = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflowDesktop).toBe(false);

    await page.setViewportSize({ width: 390, height: 844 });
    const overflowMobile = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflowMobile).toBe(false);
  });

  test('mock exam navigator flagging, reading split-pane, and mistake coach review work', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/mock');

    const createButton = page.getByRole('button', { name: 'Tạo bộ đề' });
    const startButton = page.getByRole('button', { name: 'Bắt đầu làm bài' });
    const activeTitle = page.locator('#mock-session-title');
    await expect(createButton.or(startButton).or(activeTitle).first()).toBeVisible();

    if (await createButton.isVisible()) {
      await createButton.click();
      await expect(startButton).toBeVisible();
    }
    if (await startButton.isVisible()) {
      await startButton.click();
    }

    await expect(activeTitle).toHaveText('Mock Test đang diễn ra');

    const flagButton = page.locator('.mock-exam-question').first().getByRole('button', { name: /Đánh dấu xem lại|Đã đánh dấu/ });
    await flagButton.click();
    await expect(page.locator('.mock-question-grid button.is-flagged')).toHaveCount(1);

    await page.getByRole('tab', { name: /Reading/i }).click();
    await expect(page.locator('.mock-reading-split')).toBeVisible();

    await page.getByRole('button', { name: 'Hoàn thành phần thi và nộp' }).click();
    await expect(page.locator('#mock-result-title')).toBeVisible();

    await page.getByRole('button', { name: 'Chỉ câu sai' }).click();
    const coachButton = page.getByRole('button', { name: 'Hỏi gia sư giải thích câu sai' }).first();
    await expect(coachButton).toBeVisible();
    await coachButton.click();
    await expect(page.locator('.mock-mistake-coach').first()).toBeVisible();
  });

  test('practice mistake coach explains an incorrect objective answer', async ({ page }) => {
    await page.goto('/practice');
    await page.locator('.skill-choice-grid button', { hasText: 'Reading' }).click();
    await expect(page.getByRole('heading', { name: /Luyện Reading/i })).toBeVisible();

    const startExerciseButton = page.getByRole('button', { name: 'Đã học, bắt đầu bài tập' });
    const textInput = page.locator('textarea[aria-label*="Reading exercise response"]');
    const radios = page.locator('fieldset.skill-demo-options input[type="radio"]');
    const firstAnswerInput = textInput.or(radios.first()).first();
    await expect(firstAnswerInput).toBeVisible();
    await expect(async () => {
      if (await startExerciseButton.isVisible()) {
        await startExerciseButton.click();
      }
      await expect(firstAnswerInput).toBeEnabled();
    }).toPass({ timeout: 10_000 });

    const coachButton = page.getByRole('button', { name: 'Hỏi gia sư giải thích lỗi sai' });
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (await textInput.count()) {
        await textInput.fill('intentionally_wrong_answer_e2e');
      } else {
        const count = await radios.count();
        expect(count).toBeGreaterThan(0);
        await radios.nth(attempt % count).check();
      }
      await page.getByRole('button', { name: 'Nộp bài' }).click();
      await expect(page.locator('.skill-demo-result')).toBeVisible();
      if (await coachButton.isVisible()) break;
    }

    await expect(coachButton).toBeVisible();
    await coachButton.click();
    await expect(page.locator('[aria-label="Giải thích lỗi sai"]')).toBeVisible();
  });

  test('speaking band upgrader upgrades transcript and saves vocabulary card to SRS', async ({ page, request }) => {
    const clipsRes = await request.get('/api/v1/shadowing/clips');
    expect(clipsRes.ok()).toBe(true);
    const clipsBody = (await clipsRes.json()) as { items: Array<{ id: string; captions: Array<{ id: string }> }> };
    let clipId = clipsBody.items[0]?.id;
    let captionId = clipsBody.items[0]?.captions[0]?.id;
    if (!clipId || !captionId) {
      const created = await request.post('/api/v1/shadowing/clips', {
        data: {
          title: 'E2E Shadowing Sample',
          youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          captions: [{ startMs: 0, endMs: 5000, text: 'I enjoy reading books in my free time because it helps me relax.' }],
        },
      });
      expect(created.ok()).toBe(true);
      const createdBody = (await created.json()) as { id: string; captions: Array<{ id: string }> };
      clipId = createdBody.id;
      captionId = createdBody.captions[0]!.id;
    }
    const attemptRes = await request.post(`/api/v1/shadowing/clips/${clipId}/attempts?captionId=${encodeURIComponent(captionId)}&transcribe=false`, {
      headers: { 'content-type': 'audio/webm' },
      data: Buffer.from('e2e-webm-audio-placeholder'),
    });
    expect(attemptRes.ok()).toBe(true);

    await page.goto('/progress');
    const transcriptBox = page.locator('textarea[aria-label^="Transcript "]').first();
    await expect(transcriptBox).toBeVisible();
    await transcriptBox.fill('I like reading books in free time because it is good and relaxing.');
    const saveTranscriptPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/speaking/evidence/') && res.url().endsWith('/revise') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Lưu transcript' }).first().click();
    expect((await saveTranscriptPromise).ok()).toBe(true);

    const upgradeButton = page.getByRole('button', { name: 'Nâng cấp câu trả lời (+1.0 Band)' }).first();
    await expect(upgradeButton).toBeEnabled();
    await upgradeButton.click();

    await expect(page.getByText(/Phiên bản nâng cấp/i).first()).toBeVisible();
    const saveVocabButton = page.getByRole('button', { name: 'Lưu vào Vocabulary' }).first();
    await expect(saveVocabButton).toBeVisible();
    await saveVocabButton.click();
    await expect(page.getByText(/Đã lưu .* vào Vocabulary SRS\./)).toBeVisible();
  });

  test('remediation coach deep-links to lesson library and pagination works without overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/progress');
    await expect(page.locator('#remediation-coach-title')).toHaveText('Trợ lý vá lỗ hổng');
    await expect(page.locator('#agent-activity-title')).toHaveText('Hoạt động Agent (AgentRun)');

    await page.getByRole('button', { name: 'Phân tích lỗi & gợi ý bài học' }).click();
    const firstLessonLink = page.locator('.agent-lesson-card').first();
    await expect(firstLessonLink).toBeVisible();
    await firstLessonLink.click();

    await expect(page).toHaveURL(/\/lessons\?view=library&lesson=/);
    await expect(page.locator('#lesson-title')).toBeVisible();

    await page.goto('/lessons?view=library');
    const pagination = page.locator('[data-testid="library-pagination"]');
    await expect(pagination).toBeVisible();
    await expect(pagination).toContainText(/Trang 1 \//);
    await pagination.getByRole('button', { name: 'Trang sau' }).click();
    await expect(pagination).toContainText(/Trang 2 \//);

    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await page.setViewportSize({ width: 390, height: 844 });
    const overflowMobile = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflowMobile).toBe(false);
  });
});

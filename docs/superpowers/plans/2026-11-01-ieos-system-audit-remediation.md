# IEOS System Audit Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` or `superpowers:executing-plans` after the user approves implementation. Complete tasks with the checkboxes below.

**Goal:** Xác minh lại các finding của reviewer 9Router trong môi trường cô lập, sửa các lỗi đã tái hiện theo thứ tự rủi ro và chứng minh tiến độ học/Mock của người dùng không bị mất hoặc chấm sai.

**Architecture:** Giữ React/Vite gọi Express API; dịch vụ backend điều phối nghiệp vụ; SQLite tiếp tục là nguồn dữ liệu chuẩn. Tách kiểm tra và sửa theo nhóm ranh giới (log, Writing, Mock/Practice, kế hoạch học, đóng gói) để mỗi nhóm có repro, test và rollback riêng.

**Tech Stack:** TypeScript, React/Vite, Express, Prisma, SQLite, Zod, Vitest, PowerShell và Python standard library.

**Spec:** Báo cáo read-only của reviewer `cx/gpt-6.1-sol(high)` trong thread này, các finding được tóm tắt tại mục “Finding register” bên dưới, cùng quy tắc trong `AGENTS.md`.

**Trạng thái:** Chỉ là kế hoạch. Chưa bắt đầu chỉnh sửa mã hoặc DB.

## Global Constraints

- SQLite (`data/ielts.db`) là nguồn sự thật; ứng dụng web gọi API, agents không gọi Prisma.
- Tính band, word count, fingerprint và allocation thời gian phải deterministic.
- Kiểm tra input ngoài bằng Zod và output model quan trọng bằng schema trước khi lưu.
- Không ghi API key vào log; server và launcher chỉ bind localhost; không thêm auth hoặc cloud.
- Giữ nội dung learner khi provider/schema lỗi; đánh dấu session lỗi nhưng cho phép phục hồi/retry an toàn.
- Không chạy migration, import, reset hoặc test ghi vào canonical DB. Mọi kiểm thử có ghi phải dùng SQLite mới trong thư mục tạm và xác nhận `PRAGMA database_list` trỏ đúng nơi.
- Worktree ban đầu có 187 mục bẩn (51 tracked modified, 136 untracked). Không reset, stash, xóa hoặc ghi đè thay đổi đó; trước mỗi gói lưu bản trước sửa của đúng file sẽ chạm.
- Thêm test hồi quy cho logic không tầm thường; trước khi hoàn tất chạy lint, typecheck, test và build. Cập nhật `TASKS.md` và `CHANGELOG.md` cho milestone đã thực hiện.

## Review Focus

- JSON lỗi có chứa credential: API phải trả lỗi an toàn, log không được chứa body hay key.
- Provider chậm/lỗi ở sát deadline: mọi response đã được chấp nhận phải còn khôi phục được.
- Band, answer key hoặc allocation model trả mâu thuẫn: dữ liệu lưu phải tuân quy tắc deterministic.
- Hai tab hoặc reset khi job chạy: chỉ có một trạng thái hợp lệ, không orphan session/job hay unhandled rejection.
- Exercise thuộc Mock, short-answer nhiều đáp án hoặc matching: eligibility và cách chấm phải khớp với loại câu.

---

## Baseline và finding register

Reviewer đã đọc các luồng backend/web chính và báo typecheck đạt; lint toàn cây gặp `EPERM` ở thư mục OCR tạm. Full test, build, browser, provider thật, migration và importer chưa được chạy. Ba finding nhỏ reviewer lược lại là hiển thị phần trăm, passage hiển thị như audio và timing analytics luôn báo unavailable.

Canonical DB đã được đọc bằng kết nối read-only khi lập kế hoạch: `ContentSource=158`, `Lesson=136`, `Exercise=1033`, `ContentCitation=593`, `ContentChunk=3464`. Đây chỉ là snapshot baseline; test phải dùng fixture/temp DB và không coi các tổng này là giá trị cố định.

| # | Mức | Finding | Trạng thái bằng chứng |
|---|---|---|---|
| 1 | P1 | Lỗi JSON có thể đưa API key trong `err.body` vào log Pino. | Sentinel đã xuất hiện trong serializer; reviewer tái hiện đường parse request. |
| 2 | P2 | Writing chưa submit chỉ nằm trong React state; reload làm mất nháp. | Xác nhận từ UI/store; chưa chạy browser. |
| 3 | P2 | Session Writing `FAILED` bị loại khỏi truy vấn submit nên không retry được cùng submission. | Xác nhận từ state filter và catch path. |
| 4 | P1 | Submit Mock gọi examiner Speaking trước khi lưu; provider vượt hạn có thể làm mất response mới. | Xác nhận từ thứ tự code; chưa chạy provider chậm thật. |
| 5 | P1 | `overallBand` do model trả được lưu riêng với bốn subscores, dù đã có hàm tính overall deterministic. | Xác nhận từ schema và persistence; reviewer tái hiện inconsistency. |
| 6 | P2 | Provider chỉ nhận yêu cầu “matching schema”; schema Zod chỉ được dùng sau khi nhận output. | Xác nhận từ payload code; chưa smoke-test provider thật. |
| 7 | P2 | Practice chấm MCQ theo exact string; key `B` không khớp option đầy đủ bắt đầu bằng `B.`; answer arrays của short-answer không được chấm. | Một MCQ lệch đã thấy trong DB hiện tại; đường chấm xác nhận. |
| 8 | P2 | Writing Mock3 `TASK_1/TASK_2` lọt vào Practice API; submit route có bộ lọc yếu hơn list route. | API GET trả hai câu Mock3 Writing. |
| 9 | P2 | Mock analytics chấm lại attempts cũ bằng answer key hiện tại. | Xác nhận: attempt không lưu correctness snapshot, analytics đọc key từ Exercise. |
| 10 | P2 | Tutor có thể phân bổ lại phút giữa skills nếu tổng vẫn giữ nguyên. | Xác nhận từ merge deterministic allocation. |
| 11 | P2 | Vocabulary chỉ lấy 100 dòng đầu rồi mới tính `dueCount`. | Xác nhận từ truy vấn. |
| 12 | P2 | Hai lần start cùng plan task có thể tạo hai session ACTIVE. | Repro với fake DB; chưa xác nhận race trên SQLite thật. |
| 13 | P2 | Reset khi Tutor job đang chạy có thể khiến callback cập nhật plan đã bị xóa và reject lần nữa. | Rủi ro theo đường promise; chưa tái hiện với provider chậm. |
| 14 | P2 | Portable builder chép DB nhưng không chép recordings được DB tham chiếu. | Xác nhận từ builder và đường lưu recording; chưa smoke-test gói di chuyển. |
| 15 | P2 | Import/portable backup chép trực tiếp file SQLite, có nguy cơ snapshot không nhất quán nếu writer đang hoạt động. | Xác nhận dùng `copyFile`; chưa tái hiện đồng thời trên DB tạm. |
| 16 | Kiểm chứng | Full lint từng gặp `EPERM` trong `.ocr-temp-root`; thư mục không còn khi kiểm lại. | Chưa tái hiện; không sửa ESLint ignore nếu chưa xác định nguyên nhân. |

## Đích hành vi và hợp đồng mục tiêu

Các giá trị dưới đây là hợp đồng chấp nhận để triển khai và kiểm chứng.

| Luồng | Hợp đồng mục tiêu | Cách xác nhận |
|---|---|---|
| JSON parse/log | `entity.parse.failed` trả `400 VALIDATION_ERROR` với thông báo cố định; log chỉ giữ error type/status và request context an toàn, không giữ body/cause có body. | Pino output không chứa sentinel ở `err`, `msg` hay serializer phụ. |
| Writing draft | `PUT /api/v1/practice/writing/sessions/:sessionId/drafts/:draftNumber` nhận `{response, expectedRevision}` và trả `{sessionId, draftNumber, revision, wordCount}`. Revision bắt đầu 0 và tăng đúng 1 mỗi lần lưu thành công. | Reload trả response cuối đã xác nhận lưu; revision cũ không ghi đè bản mới. |
| Writing submit/retry | POST submit cũng nhận `expectedRevision`; `WritingSubmission` có thể tồn tại trước `Attempt`; autosave không tạo Attempt. Submit tạo Attempt khi chưa có, retry FAILED dùng lại Attempt, assessment thành công mới có Assessment/error/mastery/history. | Tổng row cho cùng `sessionId+draftNumber` tối đa 1 cho mỗi loại; stale submit trả 409 và giữ local text; thất bại giữ response; submit lặp không nhân đôi. |
| Writing band | Sau Zod parse, luôn thay `overallBand` bằng `calculateOverallBand([taskResponse, coherenceCohesion, lexicalResource, grammaticalRangeAccuracy])`; model overall không được lưu làm điểm cuối. | Giá trị trong API, DB, feedback và skill history đều bằng helper deterministic. |
| Structured model output | Writing JSON có 10 field theo `writingAssessmentSchema`; Planner trả `allocations[]` với `skill, minutes, objective, reason, lessonId, exerciseIds`. | Request-capture tests xác nhận prompt/provider payload mang đủ field/type; Zod vẫn kiểm tra response. |
| Mock submit | `acceptedAt` được chụp sau validation đầu request; transaction CAS theo learner/session/revision và deadline, lưu response/result/objective attempts trước lời gọi Speaking provider. Speaking lỗi/chậm để Speaking ungraded, không làm mất Listening/Reading/response đã chấp nhận. | Request đến trước hạn nhưng provider resolve sau hạn vẫn có đúng response; request đến sau hạn bị từ chối. Cùng response retry sau timeout trả snapshot đã chốt. |
| Practice eligibility | Một helper server-side dùng metadata hiện có (`tagsJson` gồm `mock`, `payloadJson.formId/sourceFormId`, `provenanceJson.formId`) để phân loại; áp dụng cho list, lesson và submit. | `cambridge-12-test-8` Mock3 bị chặn ở cả GET/POST; exercise Practice TASK_2 không thuộc form Mock vẫn được phép. |
| Practice scoring | MCQ key kiểu label được ánh xạ duy nhất sang option ID/text; short-answer chấm theo accepted string list đã khai báo; speaking/writing/matching không được gán đúng/sai nếu UI/key chưa hỗ trợ. | Test cho labeled key `B`, option text, accepted variants, unknown option, array/rubric/matching. |
| Mock analytics | Attempt mới lưu `isCorrect` tại lúc chốt; analytics dùng snapshot đó. Attempt cũ không có snapshot được báo unknown/ungraded, không lấy key hiện tại làm điểm lịch sử. | Đổi key sau submit không đổi kết quả đã lưu. |
| Tutor allocation/Vocabulary | `minutes` cuối của mỗi skill giữ chính xác giá trị deterministic; dueCount tính trên toàn bộ vocabulary, items đến hạn được lấy trước. | Kiểm tra vector phút và fixture hơn 100 từ có một mục đến hạn ở vị trí sâu. |
| Plan task/reset | Claim task được compare-and-set trong transaction; reset làm job thành cancelled hoặc khiến update sau reset kết thúc an toàn. | Hai connection SQLite tạm không tạo hai ACTIVE session; reset trong lúc provider chờ không phát unhandled rejection/hồi sinh plan. |
| Backup/portable | Snapshot SQLite được tạo bằng online backup; portable staging mang DB và mọi recording mà DB snapshot tham chiếu, giữ relative path/hash. | Snapshot integrity/FK sạch; gói chuyển sang path khác vẫn phát được recording fixture. |

## Thứ tự thực hiện

| Giai đoạn | Gói | Phụ thuộc |
|---|---|---|
| 0 | Baseline và cách ly dữ liệu | Không |
| 1 | Log an toàn; Writing nháp/retry; Mock submit deadline | Giai đoạn 0 |
| 2 | Band deterministic; provider contract; Practice scoring/eligibility; Mock history | Giai đoạn 0; tích hợp tuần tự file dùng chung |
| 3 | Tutor allocation; Vocabulary; race task/reset | Giai đoạn 0; race phải tái hiện trước khi sửa |
| 4 | Backup SQLite và portable recordings | Giai đoạn 0; backup trước portable |
| 5 | Full lint, phần chưa đọc sâu và regression gates | Sau các gói sửa |

## Tasks

### Task 0: Baseline và test isolation

**Files:** chỉ đọc `AGENTS.md`, `package.json`, `prisma/schema.prisma`, `apps/server/src/db/client.ts`, các test setup hiện có.

**Goal:** xác nhận test harness không chạm `data/ielts.db` và giữ nguyên worktree.

- [ ] Ghi HEAD, `git status --short` và diff hiện tại; lưu baseline ngoài canonical DB.
- [ ] Tạo SQLite test riêng; trước mỗi integration test kiểm tra `PRAGMA database_list` và fail nếu đường dẫn nằm ngoài thư mục test hoặc bằng canonical.
- [ ] Rà script hardcode `data/ielts.db`; không cho rằng `DATABASE_URL` tự cô lập script đó. Với importer/portable test, dùng workspace copy hoặc fake filesystem.
- [ ] **Acceptance:** test có ghi chạy trên DB tạm; baseline 188 mục worktree vẫn nguyên; không có lệnh reset/import/migration trên repo chính.

### Task 1: Chặn credential trong log — Finding 1

**Files:** `apps/server/src/app.ts`, `apps/server/src/logger.ts`, `apps/server/src/app.test.ts`.

**Goal:** malformed JSON trả HTTP 400 và không log body/credential; lỗi thông thường vẫn có loại lỗi/ngữ cảnh chẩn đoán.

- [ ] Thêm `malformed_json_does_not_log_request_body`: gửi JSON hỏng chứa `SENTINEL_NOT_REAL` qua Express test app; capture Pino output.
- [ ] Xác nhận test thất bại trên code hiện tại và sentinel có thể xuất hiện trong `err.body`.
- [ ] Xử lý lỗi parse ở nhánh riêng trước logger tổng quát; serializer không ghi body/cause chứa request body.
- [ ] Kiểm tra lỗi 400, lỗi server thường và lỗi có nested cause; sentinel không xuất hiện ở log hay response.
- [ ] **Acceptance:** không rò body, API key hoặc password; các lỗi không liên quan vẫn được log với request ID và mã lỗi.
- [ ] **Rollback:** khôi phục riêng logger/middleware/test từ bản trước sửa; không thay log level toàn cục.

### Task 2: Lưu Writing nháp và retry session lỗi — Findings 2, 3

**Files:** `apps/web/src/App.tsx`, `apps/web/src/store.ts`, `apps/web/src/store.test.ts`, `apps/server/src/app.ts`, `apps/server/src/repositories.ts`, `apps/server/src/assessment-service.ts`, `apps/server/src/assessment-service.test.ts`, `prisma/schema.prisma`, migration mới và `scripts/reconcile_content_schema.ts` nếu cần hỗ trợ legacy schema.

**Interfaces:** `saveWritingDraft(sessionId, draftNumber, response, expectedRevision) -> {sessionId, draftNumber, revision, wordCount}`; API `PUT /api/v1/practice/writing/sessions/:sessionId/drafts/:draftNumber` nhận `{response, expectedRevision}`. POST submit nhận `{response, draftNumber, expectedRevision}`. Cả hai trả snapshot gồm `sessionId`, `draftNumber`, `revision` và status. Thêm `WritingSubmission.revision Int @default(0)` qua migration `0006_writing_draft_revision`; dùng unique hiện có `[sessionId,draftNumber]`. Attempt tồn tại là dấu hiệu draft đã được nộp; autosave không tạo Attempt.

- [ ] Thêm `saveWritingDraft_autosaves_without_attempt` và `getLatestWritingSession_restores_latest_saved_revision`; autosave debounce 500 ms, flush khi blur/submit, trạng thái UI `Đang lưu/Đã lưu/Lưu lỗi`.
- [ ] Test hai tab ghi cùng revision: request mới hơn thắng; request stale trả 409, không xóa local text của tab thua và yêu cầu người dùng tải/reconcile bản mới.
- [ ] Test POST submit với revision cũ sau autosave mới: nhận 409, editor giữ response local; submit với revision hiện tại tạo/hoàn tất draft đúng một lần.
- [ ] Test autosave không tạo `Attempt`; submit nhận draft row không Attempt thì tạo Attempt cùng transaction; retry FAILED với cùng response dùng lại Attempt đã có; response khác sau submit trả conflict.
- [ ] Thêm migration `0006` và kiểm `db:setup` trên DB mới cùng fixture legacy. Trước migration live phải có backup riêng và review data preservation; không dùng `db:push`.
- [ ] Thêm test failed submission: response giữ nguyên, session chuyển FAILED, retry cùng response tạo đúng một assessment/attempt; response khác bị từ chối rõ ràng.
- [ ] Ghi nháp theo session/draft; UI chỉ xóa nội dung sau xác nhận save/submit hoặc user chủ động bỏ.
- [ ] Cho phép retry trạng thái FAILED từ cùng learner/session; giữ idempotency với `sessionId_draftNumber` và không nhân đôi error events/skill history.
- [ ] Bao phủ lỗi `providerFor` trước examiner để session không kẹt ASSESSING.
- [ ] **Acceptance:** reload khôi phục revision đã lưu; lần gõ chưa xác nhận lưu được báo rõ; provider lỗi giữ nội dung và cho retry; mỗi draft chỉ có tối đa một Attempt/Assessment và một lần cập nhật skill state.
- [ ] **Rollback:** nếu cần migration/schema, dừng trước migration live và review riêng; không xóa WritingSubmission/Attempt cũ.

### Task 3: Band Writing deterministic và output contract — Findings 5, 6

**Files:** `packages/core/src/band.ts`, `packages/core/src/core.test.ts` hoặc test chuyên biệt, `packages/shared/src/index.ts`, `apps/server/src/assessment-service.ts`, `apps/server/src/assessment-service.test.ts`, `apps/server/src/tutor-service.ts`, `apps/server/src/tutor-service.test.ts`, `packages/ai-core/src/providers.ts`, `packages/ai-core/src/providers.test.ts`.

- [ ] Thêm test `writing_overall_uses_four_validated_subscores`: bốn tiêu chí 4.0 nhưng model trả overall 9.0; expected 4.0 theo `calculateOverallBand`. Bổ sung trung bình .25/.75 để pin quy tắc rounding hiện có.
- [ ] Tính overall đúng một lần sau Zod parse; ghi đè field model trước khi tạo Assessment, feedback/estimate, `SkillState` và history bằng cùng giá trị.
- [ ] Prompt Writing ghi JSON contract cụ thể: `overallBand`, `taskResponse`, `coherenceCohesion`, `lexicalResource`, `grammaticalRangeAccuracy`, `confidence`, `strengths[]`, `priorityProblems[]`, `evidence[{criterion,excerpt,explanation}]`, `recommendedFocus[]`; server vẫn tính lại overall.
- [ ] Prompt Planner ghi contract cụ thể: `allocations[{skill,minutes,objective,reason,lessonId,exerciseIds[]}]`; test capture OpenAI payload có `response_format=json_object` và Ollama payload có `format=json`, đồng thời xác nhận schema vẫn được parse tại receiver.
- [ ] Không thêm dependency chỉ để sinh JSON Schema. Nếu định dùng native schema output, xác minh model/API cụ thể trước; provider thật chỉ smoke-test sau khi chủ dự án chốt model và lượt/chi phí tối đa.
- [ ] **Acceptance:** model không thể đặt overall khác deterministic; provider output sai schema bị retry/fail có lưu draft; test không gọi provider thật.
- [ ] **Rollback:** rollback code/prompt; không hiệu chỉnh assessment/history cũ tự động.

### Task 4: Mock deadline và lịch sử analytics — Findings 4, 9

**Files:** `apps/server/src/mock-service.ts`, `apps/server/src/mock-service.test.ts`, `apps/server/src/mock-analytics-service.ts`, `apps/server/src/mock-analytics-service.test.ts`, `apps/server/src/app.test.ts`.

- [ ] Fake clock/provider deferred: request hợp lệ đến trước `expiresAt`, provider resolve sau; xác nhận objective response đã được commit trước provider. Test provider reject, stale revision, hai submit đồng thời, cùng payload retry sau timeout, và request nhận sau hạn.
- [ ] Trong transaction đầu, CAS theo session metadata/revision/status và kiểm `acceptedAt < expiresAt`; lưu response, revision, result Listening/Reading, attempts và status COMPLETED. Chỉ sau commit mới gọi Speaking provider; lỗi/chậm giữ Speaking `UNGRADED` và không rollback objective.
- [ ] Với retry có cùng response sau timeout, trả snapshot đã chốt; response khác hoặc revision cũ trả 409, không ghi đè. Không tạo assessment Speaking trùng nếu provider hoàn tất muộn.
- [ ] Ghi `Attempt.isCorrect` snapshot cho objective items bằng cùng hàm dựng Mock result; analytics dùng snapshot. Test sửa key sau submit không làm accuracy/history cũ đổi; legacy attempts null hiện ungraded/unknown.
- [ ] **Acceptance:** đáp án hợp lệ giữ nguyên đúng một lần dù model chậm; request đến sau hạn vẫn bị từ chối; Mock history không drift khi key đổi.
- [ ] **Rollback:** rollback service/tests; không backfill attempts cũ bằng answer key hiện tại.

### Task 5: Practice eligibility và scorer — Findings 7, 8

**Files:** `apps/server/src/repositories.ts`, `apps/server/src/repositories.test.ts`, `apps/server/src/practice-lesson.test.ts`, `apps/server/src/app.ts`, `apps/server/src/app.test.ts`, `apps/web/src/App.tsx`.

- [ ] Trên fixture import Mock3, assert `payload.formId/sourceFormId=cambridge-12-test-8`, `provenance.formId` và tag `mock` khiến cả TASK_1/TASK_2 bị loại; fixture Practice TASK_2 không có form Mock vẫn được trả.
- [ ] Tạo `isPracticeEligible(exercise)` dùng JSON đã parse: loại tag `mock` hoặc form marker trong payload/provenance; gọi cùng predicate ở list, detail/lesson và submit. Không dựa riêng `exerciseType` vì TASK_1/TASK_2/PART_* có thể là Practice hợp lệ.
- [ ] Test direct POST với Mock exercise ID; yêu cầu bị từ chối trước khi tạo session/attempt. Test list/detail/submit cùng cho một kết quả eligibility.
- [ ] Chuẩn hóa MCQ về lựa chọn duy nhất: key `B` khớp option có prefix label `B.`; nếu key đã là toàn văn thì so khớp nguyên option đã chuẩn hóa khoảng trắng/case. Key không khớp đúng một option phải ungraded/error, không đoán.
- [ ] Với `short-answer`, chấm `answer` string hoặc `acceptedAnswers[]` là biến thể thay thế sau trim/case normalization; không coi mảng đáp án nhiều phần là biến thể. `matching`/rubric giữ `isCorrect=null` cho tới khi có input UI tương ứng.
- [ ] **Acceptance:** tất cả đường route có cùng eligibility; Mock-only content không lọt Practice; objective score chỉ phát sinh khi quy tắc xác định kết quả.
- [ ] **Rollback:** không relabel hoặc xóa exercises hiện hữu; rollback predicate/UI theo bản trước sửa.

### Task 6: Deterministic Tutor minutes và Vocabulary due — Findings 10, 11

**Files:** `apps/server/src/tutor-service.ts`, `apps/server/src/tutor-service.test.ts`, `apps/server/src/vocabulary-review.ts`, `apps/server/src/vocabulary-review.test.ts`, `packages/core/src/planner.ts` nếu có thay đổi cần thiết.

- [ ] Test model đổi deterministic `30/30` thành `10/50`; giữ output deterministic làm fallback nếu draft thay phút, thiếu/thừa skill hoặc sai tổng. Không ghi phút model vào `allocationJson`.
- [ ] Chỉ nhận model `objective/reason/lessonId/exerciseIds`; kiểm exercise/lesson IDs thuộc đúng skill, không trùng và tối đa 3 exercise như `tutorStudyPlanDraftSchema`.
- [ ] Tạo 120 vocabulary fixture; một mục mastery cao quá hạn nằm sau 100 mục chưa đến hạn. Assert đúng `dueCount` toàn bộ và mục quá hạn có mặt trong danh sách trước mục chưa đến hạn.
- [ ] Lấy `dueRows` trước theo `nextReviewAt ASC, masteryScore ASC, id ASC` đến limit; nếu còn slot mới lấy chưa đến hạn theo mastery. Đếm `dueCount` riêng trên toàn bộ learner rows.
- [ ] **Acceptance:** tổng và vector phút deterministic; không mục đến hạn nào biến mất chỉ vì nằm sau giới hạn truy vấn.
- [ ] **Rollback:** rollback sorter/merge; không thay đổi nextReviewAt/mastery của learner.

### Task 7: Task-start race và reset khi job chạy — Findings 12, 13

**Files:** `apps/server/src/plan-execution-service.ts`, `apps/server/src/plan-execution-service.test.ts`, `apps/server/src/repositories.ts`, `apps/server/src/repositories.test.ts`, `apps/server/src/planner-service.ts`, `apps/server/src/planner-service.test.ts`, `apps/server/src/tutor-service.ts`, `apps/server/src/tutor-service.test.ts`.

- [ ] Reproduce hai request Start đồng thời bằng hai Prisma client trên cùng SQLite tạm; dùng barrier sau khi cả hai đọc allocation cũ; assert số ACTIVE session và trạng thái task trước sửa.
- [ ] Trong transaction, `updateMany` plan theo `id + status ACTIVE + allocationJson` chính xác đã đọc; nếu `count=0`, trả conflict hoặc đọc session/task hiện tại; chỉ transaction claim thành công mới tạo StudySession.
- [ ] Áp dụng CAS tương tự khi Complete/Skip, để hai request cùng task không ghi đè allocation cũ hoặc hoàn tất sai session.
- [ ] Dùng deferred provider: enqueue Tutor plan, reset khi job đang chờ, resolve/reject provider; kiểm lỗi `P2025` và cancellation không ghi đè plan mới hoặc phát unhandled rejection.
- [ ] Đổi `updateDiagnosticPlanJob` ở planner-service sang conditional update (`updateMany`/row-count result); callback `.catch` phải tự bắt lỗi khi plan đã bị reset. Nếu plan không còn, dừng như cancelled và không thử update lần nữa.
- [ ] **Acceptance:** mỗi task tối đa một ACTIVE session; reset/job race không crash server, không hồi sinh dữ liệu; test chạy trên SQLite tạm, không chỉ Prisma mock.
- [ ] **Rollback:** rollback service change; không gọi reset trên canonical DB.

### Task 8: SQLite backup an toàn và recordings portable — Findings 14, 15

**Files:** tạo `scripts/backup_sqlite.py`; `scripts/import_verified_mock.ts`, `scripts/import_verified_mock.test.ts`, `scripts/import_mock_form.ts`, `packaging/build-portable.ps1`, `apps/server/src/stt-service.ts`, `apps/server/src/mock-recording.test.ts`.

- [ ] Tạo helper CLI `py -3.13 scripts/backup_sqlite.py --source <db> --destination <new-file>`: destination phải mới; dùng `sqlite3.Connection.backup`; sau backup chạy integrity/FK checks và trả exit nonzero nếu có lỗi.
- [ ] Thay `copyFile` ở `import_verified_mock.ts`, `import_mock_form.ts` và DB copy trong portable builder bằng helper; caller phải dừng trước transaction/staging nếu backup lỗi.
- [ ] Trên SQLite tạm có writer mở transaction, tạo online backup đồng thời; mở bản copy độc lập, kiểm `integrity_check`, `foreign_key_check`, và so sánh tập rows đã commit.
- [ ] Portable builder dùng snapshot DB trước; query `SpeakingRecording.audioPath` từ snapshot; chỉ resolve dưới `data/recordings`, copy đúng các file được tham chiếu và kiểm SHA-256 trong metadata.
- [ ] Test đường dẫn traversal, recording thiếu, DB row không có file, và playback sau khi chuyển staging sang đường dẫn khác.
- [ ] **Acceptance:** backup mở được khi source DB đang phục vụ; không file path nào thoát recording root; package không còn recording row trỏ tới file bị bỏ sót; test không đọc/ghi recordings thật.
- [ ] **Rollback:** giữ nguyên DB/audio nguồn; output staging riêng; nếu một recording thiếu thì báo và dừng đóng gói hoặc đánh dấu unavailable có chủ đích.

### Task 9: Lint và phần code chưa audit sâu — Finding 16 và coverage

**Files:** `eslint.config.mjs`, `scripts/forms/*.py`, `scripts/cambridge_pilot.py`, `scripts/mock_content_pilot.py`, `apps/web/src/App.tsx` phần chart/Shadowing.

- [ ] Tái hiện full lint lỗi EPERM với exact command/path; xác định path có phải OCR temp, junction hay ACL.
- [ ] Chỉ thêm ignore hẹp cho `.ocr-temp-root/**` nếu tái hiện và xác nhận đây là output tạm; không bỏ lint cho toàn bộ `scripts/`.
- [ ] Đọc các Python form/import/OCR entrypoint theo nhóm: side effect lúc import, source hash/locator, answer mapping, temp/process cleanup, hardcoded DB path và overwrite.
- [ ] Audit chart/Shadowing UI: dữ liệu rỗng/lỗi, keyboard/focus, audio permission và network failure; nếu cần browser, dùng server/DB fixture cô lập.
- [ ] **Acceptance:** từng phần được đánh dấu checked/not checked kèm bằng chứng; finding mới có input tái hiện và test owner cụ thể.
- [ ] **Rollback:** nếu ignore lint gây lọt source cần lint, rollback ignore; không dọn OCR/temp data đang có.

### Task 10: Regression gates và báo cáo cuối

**Files:** các file test/docs của từng gói; `TASKS.md`, `CHANGELOG.md` chỉ khi có milestone đã sửa.

- [ ] Chạy test tập trung sau từng task; sau tích hợp chạy `pnpm run lint`, `pnpm run typecheck`, `pnpm test`, `pnpm run build`.
- [ ] Browser/API smoke cho Writing autosave/retry, Mock expiry/Practice boundary, Tutor plan và portable recording trên fixture.
- [ ] Kiểm tra lại diff, `git status`, canonical DB counts/integrity và learner-data hash; mọi test/import phải trỏ DB tạm.
- [ ] Cập nhật trạng thái mỗi finding: fixed+verified, not reproduced, decision needed hoặc not checked. Nêu rõ provider/browser/portable path nào chưa chạy.
- [ ] **Acceptance:** mọi P1 đã sửa hoặc có quyết định dừng có chủ đích; không còn unhandled rejection; không mất learner data; build/test gates đều có kết quả lưu trong báo cáo.
- [ ] **Rollback:** rollback theo từng gói bằng bản trước sửa; không reset cả worktree hoặc phục hồi đè thay đổi người dùng.

## Các giả định cần người dùng xác nhận trước khi thực hiện

1. Nháp Writing được autosave vào SQLite sau debounce và khôi phục tới lần đồng bộ cuối; phần gõ chưa kịp gửi khi mất mạng vẫn cần báo trạng thái chưa lưu.
2. Mock submit hợp lệ là request được server nhận và validate trước deadline; Speaking provider chậm không được làm mất objective responses. Đây là giả định phù hợp với yêu cầu trước về chấm responses đã lưu khi hết giờ.
3. Lịch sử Mock cũ thiếu snapshot correctness sẽ hiển thị ungraded/unknown, không tính lại bằng key hiện tại.
4. Portable package nên mang đúng các recordings mà DB tham chiếu, chỉ dùng cục bộ.
5. Smoke-test provider thật cần model/provider cụ thể và giới hạn lượt/chi phí; chưa gọi provider cho tới khi giới hạn được chốt.

## Trạng thái thực hiện

Kế hoạch được planner 9Router đề xuất. Người dùng đã yêu cầu triển khai theo kế hoạch; thay đổi thực hiện trên checkout bẩn hiện có để giữ 188 mục thay đổi trước đó. Không reset/stage/commit và không chạy migration/import trên DB chính.

| Task | Kết quả thực hiện | Bằng chứng / giới hạn |
|---|---|---|
| 0. Baseline và cách ly | Hoàn tất | Giữ nguyên checkout; test DB/fixture và browser smoke dùng thư mục tạm. SHA-256 `data/ielts.db` trước và sau: `C431059A2A463496AE569102B5066B9F6D68C14E1EFE3B57022E72B30EFA7E34`. |
| 1. Chặn credential trong log | Hoàn tất | Pino serializer và xử lý JSON lỗi có test sentinel; full suite đạt. |
| 2. Writing nháp/retry | Hoàn tất | Autosave revision, stale-write guard, retry FAILED; Edge smoke gõ 56 từ, reload và khôi phục trạng thái `Đã lưu` trên DB tạm. Migration `0006` chỉ thêm vào repo, chưa áp dụng vào DB chính. |
| 3. Band và output contract | Hoàn tất | Overall được tính deterministic; test contract/provider payload; không gọi provider thật. |
| 4. Mock deadline/history | Hoàn tất | Submit lưu response/objective results trước bước Speaking tùy chọn; correctness snapshot dùng cho analytics; full suite đạt. |
| 5. Practice eligibility/scoring | Hoàn tất | Chặn Mock ở list/lesson/submit và chuẩn hóa key/accepted answers; full suite đạt. |
| 6. Tutor/Vocabulary | Hoàn tất | Giữ vector phút deterministic; due items được ưu tiên và đếm toàn bộ. |
| 7. Race/reset | Hoàn tất | SQLite integration test với nhiều Prisma client và provider deferred; focused 11/11, full suite đạt. Fixture tạo DDL cô lập, không ghi DB chính. |
| 8. Backup/portable | Hoàn tất | Python backup 3/3; portable relocation/hash/missing/traversal PowerShell test PASS; importer Vitest thuộc full suite. |
| 9. Lint và audit rộng | Static audit hoàn tất; runtime một phần | Full lint sạch; `.ocr-temp-root` không tái hiện nên không thêm ignore. Đã rà các form/OCR entrypoints, source hash/locator, temp cleanup, DB access và output paths: import không kích hoạt xử lý; script validator không ghi SQLite; generator chỉ ghi file khi được chạy trực tiếp. Một số generator có đích cố định và lần chạy lại sẽ ghi đè output; không chạy generator nên không file nguồn nào bị thay đổi. Chart Progress có empty state, summary và bảng dữ liệu; Edge smoke xác nhận empty state. Shadowing có thông báo lỗi HTTPS/quyền mic/MediaRecorder/STT và cleanup stream trong code; không mở microphone hoặc chạy recording theo yêu cầu bỏ qua Speaking. |
| 10. Regression/review | Kiểm thử hoàn tất; hậu kiểm đang chờ | `pnpm test` 38 file/208 test; lint, typecheck, build đều exit 0. Reviewer 9Router trả `Transport closed` bốn lần dù `/api/health` báo `ok`; chưa có kết quả reviewer. Speaking check bỏ qua theo yêu cầu trước; provider thật chưa smoke-test. |

Không chạy import/migration hoặc ghi dữ liệu lên `data/ielts.db`. DB tạm tạo từ migrations được chạy `scripts/reconcile_content_schema.ts`; xác nhận trên DB tạm rằng `externalId`, `rubricJson`, `provenanceJson` và `WritingSubmission.revision` được bổ sung, `integrity_check=ok`. Ba script self-check Python (`validate_mock_forms`, `cambridge_pilot`, `mock_content_pilot`) đều PASS. Shadowing runtime/microphone và model provider thật không được kiểm tra.

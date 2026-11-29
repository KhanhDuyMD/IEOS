# Kế hoạch khắc phục tiếp sau review 9Router — IEOS

> **Ngày:** 2026-11-02  
> **Trạng thái:** code fixes và validator nội dung đã đạt; final reviewer recheck không tìm thấy lỗi có thể hành động trong delta đã rà soát. Audio-to-transcript alignment và một số browser flows chưa xác minh độc lập.  
> **Đích lưu bởi parent:** `docs/superpowers/plans/2026-11-02-ieos-remediation-followup.md`
>
> **Cách thực thi:** Các gói triển khai dùng coder 9Router; parent giữ tích hợp và kiểm chứng cuối. Reviewer 9Router chạy chỉ đọc.

## Nhật ký triển khai (2026-11-02)

- Gói T1–T13 đã được bàn giao qua coder 9Router; focused regressions passed.
- `pnpm test`: 45 files / 272 tests passed. `pnpm lint`, `pnpm typecheck` và `pnpm run build` passed.
- Python tests: derived validator 3/3, catalog 1/1, backup 3/3. `packaging/build-portable.test.ps1` và `packaging/launcher.test.ps1` passed.
- Full content validator vẫn exit 1 với 20 unsupported errors: 8 answer/transcript mismatches và 12 missing audio SHA. F10 **BLOCKED**; không bịa nội dung/hash và không chạy importer.
- Không ghi canonical `data/ielts.db`; SHA-256 vẫn là `C431059A2A463496AE569102B5066B9F6D68C14E1EFE3B57022E72B30EFA7E34`.
- Edge smoke trên DB tạm: bản Mock còn lưu trong localStorage và hiện lại sau pagehide/reload khi PUT bị ép trả 503; Practice task mang đúng `sessionId`, hai attempts hoàn tất ở accuracy `0.5`; Learn và Mock tại 390px không tràn ngang.
- Chưa chạy browser flow Writing, stale hai tab, expiry analytics, kiểm tra focus đầy đủ hoặc Speaking/microphone. Hai lượt gọi reviewer 9Router cuối không trả kết quả và đã dừng; chưa có hậu kiểm độc lập.

## Nhật ký bổ sung (2026-11-03)

- Các coder Luna xử lý các gói Host/Origin và khóa provider, plan-linked Practice/UI, Writing recovery, Tutor eligibility/profile/planning, Diagnostic multi-blank, nội dung có bằng chứng, API uppercase guard bypass và stale Practice response race.
- `pnpm test`: 45 files / 308 tests passed. `pnpm lint`, `pnpm typecheck`, `pnpm run build` passed.
- Full derived-content validator: exit 0, 137 files / 768 exercises. Tám answer/transcript mismatch đã được sửa theo embedded scripts; 12 SHA-256 tính lại từ WAV theo source catalog và parent xác nhận cả 12 hash khớp byte file.
- Edge smoke trên DB tạm: task Reading chỉ mở exercise được phân bổ dù exercise đầu bank không được giao; fallback workspace IDs cũng được dùng; Writing dùng `mode=independent` và cùng `sessionId`; accuracy UI hiện 100% cho 1/1. Learn/Practice ở 390px không tràn ngang.
- Hậu kiểm 9Router tìm thêm uppercase API-prefix bypass và stale Practice-list response; hai lỗi này đã được sửa và có regression test.
- Reviewer cuối tìm thêm mất Plan context khi đổi lesson, quiz gửi exercise ngoài allocation, derived lesson ID đi nhầm roadmap page và kind inference ưu tiên exercise thay vì lesson; các lỗi đã được sửa và có regression tests. Final reviewer recheck không tìm thấy lỗi mới có thể hành động.
- Canonical `data/ielts.db` không bị ghi; SHA-256 giữ nguyên `C431059A2A463496AE569102B5066B9F6D68C14E1EFE3B57022E72B30EFA7E34`.
- Audio-to-transcript chưa được nghe hoặc transcribe độc lập; SHA chỉ xác nhận byte của file. Writing autosave browser, xung đột stale hai tab, expiry Mock và reviewer 9Router cuối còn chờ.

**Mục tiêu:** Khép 19 finding F01–F19 bằng thay đổi tối thiểu, test hồi quy đúng ranh giới lỗi và bằng chứng kiểm chứng mới; giữ nguyên dữ liệu học viên và thay đổi sẵn có.

**Kiến trúc:** React/Vite gọi Express HTTP API; service/repository dùng Prisma và SQLite. Giữ tính band, word count, fingerprint, scoring và phân bổ học deterministic; Zod kiểm tra input ngoài và output model quan trọng.

**Công nghệ:** TypeScript, React, Express, Prisma, SQLite, Zod, Vitest, Python standard library, PowerShell, C#/.NET Framework. Không dự kiến thêm dependency.

**Căn cứ:** Yêu cầu follow-up của parent, F01–F19 từ review mới, `AGENTS.md`, source hiện tại và kế hoạch `docs/superpowers/plans/2026-11-01-ieos-system-audit-remediation.md`.

## 1. Phạm vi và trạng thái bằng chứng

Phần dưới giữ nguyên phạm vi và acceptance criteria của kế hoạch. Kết quả triển khai, kiểm thử và trạng thái các bước còn mở được ghi trong nhật ký đầu file.

`git status --short` hiện có **202 mục**. Checkout cố ý dirty; đây là mốc bảo vệ thay đổi hiện hữu, không phải danh sách cần dọn sạch.

Các điểm đã đối chiếu trực tiếp:

- `saveWritingDraft()` loại `COMPLETED`, trong khi submit draft 2 cho phép trạng thái này; UI luôn gọi save trước submit.
- `completeWritingSubmission()` đọc revision, tạo/tìm Attempt và đổi session sang `ASSESSING` ở các ranh giới khác nhau. Catch hiện ghi `FAILED` không kiểm tra quyền sở hữu lần chấm.
- Alignment cấp phát toàn bộ ma trận LCS; transcript trong request schema chưa có giới hạn riêng.
- Startup gọi `ensureLocalData()` trước khi phục vụ, chưa có schema preflight; sau listen chỉ resume Tutor plan jobs.
- Reset export JSON và ghi file trước một transaction xóa riêng.
- Diagnostic kiểm tra completed trước transaction; cập nhật evidence chưa có claim thắng duy nhất trong transaction.
- Practice flatten answer array thành đáp án thay thế; submit luôn tạo session riêng.
- Mock lưu question IDs/options nhưng tải lại prompt/key/payload từ Exercise hiện tại.
- Expiry lưu session `ABANDONED`; analytics chỉ truy vấn `COMPLETED`.
- Portable chỉ truy vấn `SpeakingRecording`; schema có `ShadowingAttempt.audioPath`.
- Launcher hardcode `http://127.0.0.1:3210`; server đọc `PORT` và cặp đường dẫn TLS.
- `.gitignore` chưa bao phủ backup SQLite và recordings đang xuất hiện trong Git status.

**Còn điểm chưa xác minh độc lập:**

- Canonical `D:\IEOS\data\ielts.db` được reviewer báo ở migration `0005`, thiếu `WritingSubmission.revision`. Không mở DB để kiểm lại.
- **4 recording Shadowing** bị bỏ sót là số reviewer báo; chưa đọc DB hoặc audio để đếm lại.
- Quy mô khoảng **4 tỷ ô** từ JSON khoảng **820 KB** là phép tính reviewer; source xác nhận thiếu budget trước cấp phát, chưa chạy payload này.

### Baseline cũ không thay thế kiểm chứng mới

Lượt trước ghi nhận 38 file/208 test, lint, typecheck, build, Python backup checks, portable fixture và một số browser smoke đã đạt. Những kết quả đó có trước review mới.

Không coi 208 test là mục tiêu cố định. Không suy ra F01–F19 đã được sửa hoặc regression mới đã đạt. Lượt trước cũng chưa có hậu kiểm reviewer thành công do lỗi transport; provider thật và Speaking runtime chưa được chứng minh.

## 2. Ranh giới an toàn

1. **Không dùng canonical DB cho kiểm thử.** Mọi race, migration, reset, import hoặc startup test dùng SQLite mới và dữ liệu tổng hợp trong thư mục tạm.
2. **Không chạy `pnpm dev`, `db:setup`, `db:push`, `db:migrate`, seed, importer hoặc portable builder bằng cấu hình mặc định** trong quá trình kiểm thử. Một số entrypoint hiện trỏ canonical hoặc gọi lệnh có ghi.
3. **Không reset/stash/stage/commit checkout hiện tại.** Trước triển khai, parent lưu trạng thái và bản trước sửa của đúng file được giao. Không ghi đè thay đổi không thuộc gói.
4. **Không mặc định worktree mới đã chứa dirty baseline.** Nếu cần checkout cô lập, parent phải tái lập chính xác phần baseline liên quan; không chỉ checkout `HEAD` rồi coi tương đương.
5. **Giữ local-first và localhost.** Không thêm auth, cloud, listener công khai hoặc log API key.
6. **Không kiểm tra Speaking thật, microphone, pronunciation, acoustic fluency hay band nói tổng thể.** Audio trong test đóng gói là byte tổng hợp; không dùng microphone/STT thật.
7. **Không tự chạy migration canonical sau khi code đạt.** Preflight và migration là hai hành động khác nhau; kế hoạch này không cấp quyền thay đổi DB thật.
8. **Không chạy lại generator có output cố định.** `catalog_sources.py`, các script form và generator khác có thể ghi đè output hiện hữu. Khi triển khai, phải kiểm tra destination, snapshot output cũ và chạy vào fixture/staging trước.
9. **Không đọc hoặc đưa credential vào báo cáo.** Kiểm tra privacy bằng tên đường dẫn và sentinel tổng hợp; không dump `ModelProfile` hoặc nội dung `.env`.

Nếu file thay đổi ngoài phạm vi trong lúc worker đang sửa, dừng gói đó, báo parent và đối chiếu bản trước sửa; không tự hợp nhất bằng cách ghi đè.

## 3. Mục tiêu chấp nhận đo được

| Nhóm | Điều kiện đạt |
|---|---|
| Writing | Draft 2 save/reload/submit được sau draft 1; stale revision bị từ chối; hai submit đồng thời chỉ có một claim gọi examiner; loser không đổi session thắng thành `FAILED`. |
| Recovery | Claim hết hạn phục hồi có điều kiện; response/revision/Attempt giữ nguyên; callback cũ không hoàn tất hoặc làm hỏng claim mới. |
| Alignment | Mọi caller bị chặn trước cấp phát khi vượt giới hạn ký tự/token/tích ô; payload dưới 1 MB vẫn không vượt budget. |
| Schema | Startup trên fixture thiếu revision dừng trước `ensureLocalData()` và trước listen; fixture migrated khởi động; migration `0006` giữ nguyên response cũ. |
| Reset | Mọi row bị xóa có trong backup đã ghi thành công; writer đồng thời hoặc nằm trong backup, hoặc còn sau reset, hoặc nhận lỗi conflict có thể retry. |
| Diagnostic | Hai submit cùng nhóm chỉ tăng evidence/history một lần; Listening không có audio và bài lặp vẫn không tăng evidence. |
| Practice/Plan | Multi-blank không được chấm đúng từ một đáp án thành phần; attempt của task gắn đúng session; accuracy được tính từ attempts đó. |
| Mock | Phiên mới dùng snapshot cố định; key không lọt DTO; unload không âm thầm bỏ bản chưa gửi; expiry có kết quả được analytics nhận diện đúng. |
| Import/Content | Generic importer không sửa ROADMAP; catalog giữ nguồn đang được tham chiếu; mọi sửa đáp án/audio có provenance và hash kiểm chứng. |
| Portable/Privacy | File set bằng tập recording được snapshot DB tham chiếu ở cả hai bảng; backup/audio/config nhạy cảm không xuất hiện trong dry-run thêm file. |
| Launcher | URL health/browser khớp `PORT` và TLS; lỗi schema/cert/config hiển thị rõ; không tự hạ HTTPS xuống HTTP. |

## 4. Ma trận finding — file — caller — test

Quy ước đường dẫn:

- `S/` = `apps/server/src/`
- `W/` = `apps/web/src/`
- `H/` = `packages/shared/src/`
- Các đường dẫn `scripts/`, `prisma/`, `packaging/`, `content/` giữ nguyên.

Dòng source dưới đây là mốc thời điểm lập kế hoạch, có thể dịch sau triển khai; trạng thái kiểm thử hiện tại được ghi trong nhật ký đầu file.

| ID | Source và nguyên nhân hiện tại | Caller/hợp đồng phải đi cùng | Test/fixture cần dùng |
|---|---|---|---|
| F01 P1 | `S/repositories.ts:341` chặn save trong `COMPLETED` | `saveWritingDraft`; `W/App.tsx:2263`; store save/submit | `repositories.test.ts`, `assessment-service.test.ts`, `W/store.test.ts`; draft 1 đã chấm/draft 2 chưa chấm |
| F02 P1 | `S/assessment-service.ts:240,272` đọc revision và claim tách rời | POST Writing submit; autosave; retry FAILED; completion/catch | Test mới `S/writing-concurrency.integration.test.ts`; hai Prisma clients |
| F03 P1 | `S/app.ts:100`, `S/shadowing-alignment.ts:25` thiếu budget ma trận | POST alignment; direct `alignShadowingTranscript()`; UI alignment | `shadowing-alignment.test.ts`, `app.test.ts`; input sát/vượt budget |
| F04 P1 | `start-ielts.bat:4`, `packaging/IELTSCompass.cs:95`; schema revision tại dòng 435 | `S/main.ts`, `S/db/client.ts`, start source/portable | Test mới `schema-preflight.test.ts`; fixture đến `0005`, sau `0006` |
| F05 P1 | `S/repositories.ts:758` export và delete khác boundary | Reset API/store; export backup; cascade và Tutor callback | Test mới `reset-backup.integration.test.ts`; giữ `tutor-job-reset.integration.test.ts` |
| F06 P1 | `S/assessment-service.ts:272`, `S/main.ts:232` thiếu recovery Writing | Startup; retry; success/catch của examiner | Test mới `writing-recovery.integration.test.ts`; clock/provider điều khiển được |
| F07 P2 | `S/diagnostic-service.ts:195,241,269` completed check ngoài transaction | Complete Diagnostic, retest và enqueue Tutor plan | `diagnostic-service.test.ts`; test mới `diagnostic-concurrency.integration.test.ts` |
| F08 P2 | `S/repositories.ts:567`; `unit-04-school-workplace.json:154` là ba chỗ trống | Practice scorer/placeholder; importer giữ answer semantics | `repositories.test.ts`, `practice-lesson.test.ts`, validator tests; alternatives và ordered arrays |
| F09 P2 | `scripts/import_derived_content.ts:49,70` quét ROADMAP, upsert `DERIVED` | Generic import toàn bộ/selected; importer ROADMAP riêng | `derived-content-policy.test.ts`; test mới `import_derived_content.test.ts` |
| F10 P2 | `scripts/validate_derived_content.py:252`; Open IELTS transcript/audio evidence | Validator, derived schema, catalogs, eligibility | Ban đầu validator có 20 lỗi; lần chạy 2026-11-03 exit 0. Embedded script đã được sửa và 12 WAV hashes khớp file bytes; audio chưa được transcribe độc lập |
| F11 P2 | `packaging/build-portable.ps1:62,186` chỉ lấy Speaking | `SpeakingRecording`, `ShadowingAttempt`, playback relative path | `packaging/build-portable.test.ps1`; cả hai bảng, null/missing/hash lỗi |
| F12 P2 | `scripts/catalog_sources.py:138` loại thư mục Cambridge có tham chiếu | Local-content resolver; exercises/forms dùng audio | Test mới `scripts/test_catalog_sources.py`; Cambridge12 Test8/Cambridge3 fixtures |
| F13 P2 | `S/planner-service.ts:59`, `S/tutor-service.ts:83` dùng session skill | Recent attempts, wrong counts, Tutor learner context | `planner-service.test.ts`, `tutor-service.test.ts`; Reading trong Mock Listening |
| F14 P2 | `S/plan-execution-service.ts:166`, `S/repositories.ts:592` hai session riêng | Start task, Practice POST, store, hướng dẫn hằng ngày, LessonPage | `plan-execution-service.test.ts`, repository/app/store tests |
| F15 P2 | `W/store.ts:531`, `W/App.tsx:1199` keepalive bỏ queue, catch im lặng | Autosave, submit, pagehide, transcript updates, reload | `W/store.test.ts`; browser lifecycle trên server cô lập |
| F16 P2 | `S/mock-service.ts:553,833` chỉ giữ IDs/options | Prepare/start/get/save/submit/expire/recording validation | `mock-service.test.ts`, `mock-recording.test.ts`, local-content tests |
| F17 P2 | `S/mock-service.ts:682`, `S/mock-analytics-service.ts:228` expiry bị loại | Analytics API/store/Progress, lịch sử và comparison | `mock-analytics-service.test.ts`, Mock expiry tests, store normalization |
| F18 P2 | `packaging/IELTSCompass.cs:11`; `S/config.ts:5` hỗ trợ PORT/TLS | `CurrentUrl`, `IsReady`, `StartServer`, browser URL | `config.test.ts`; test mới `packaging/launcher.test.ps1` |
| F19 P2 | `.gitignore:5`; `prisma/schema.prisma:631` có `apiKey` | Backup, recordings, SQLite sidecars, `.env*`, tracked files | `git check-ignore`, `git ls-files`, `git add --dry-run` trên fixture/cây đã bảo vệ |

## 5. Ownership và thứ tự phụ thuộc

Các tên dưới đây là **chủ sở hữu logic**, không phải model alias mới. Mỗi lần giao vẫn là gói nhỏ, có danh sách file và acceptance riêng, chạy qua 9Router `coder` với `cx/gpt-6-luna(max)`.

Không dùng `coder_2`–`coder_5` nếu chúng đang trỏ model khác. Parent kiểm tra route thực tế trước khi giao; không âm thầm thay model.

| Owner | File độc quyền |
|---|---|
| Luna-S | `S/repositories.ts`, `assessment-service.ts`, `diagnostic-service.ts`, `plan-execution-service.ts`; tests tương ứng và integration tests Writing/Reset/Diagnostic |
| Luna-M | `S/mock-service.ts`, `mock-analytics-service.ts`, `planner-service.ts`, `tutor-service.ts`; tests tương ứng, `mock-recording.test.ts` |
| Luna-U | `W/App.tsx`, `W/store.ts`, `W/store.test.ts`, `W/LessonPage.tsx`, `H/index.ts` |
| Luna-O | `.gitignore`, `S/app.ts`, `app.test.ts`, `main.ts`, `config.ts`, `config.test.ts`, `db/client.ts`, alignment/preflight files; launcher và portable scripts/tests |
| Luna-C | Derived importer/policy, catalog/validator scripts/tests, derived schema, các JSON nội dung/catalog được duyệt |
| Parent | Điều phối, bảo vệ baseline, kiểm tra diff, chạy gates, ghi bằng chứng và cập nhật `TASKS.md`/`CHANGELOG.md` khi milestone thực sự đạt |

Không hai worker sửa cùng file cùng lúc. Nếu Luna-S cần route/schema thay đổi, bàn giao hợp đồng cho Luna-O/Luna-U; không tự sửa file của owner khác.

### Chuỗi triển khai

1. **T0:** bảo vệ baseline và cách ly kiểm thử.
2. **T1:** privacy và schema preflight.
3. **T2–T4:** Writing transaction/recovery, alignment budget, reset atomicity.
4. **T5–T8:** Diagnostic, Mock snapshot, unload recovery, Practice/Plan.
5. **T9–T12:** analytics/skill attribution, importer/catalog, portable file set, launcher.
6. **T13:** sửa nợ nội dung, sau khi semantics/import/catalog đã ổn định.
7. **T14:** gates toàn cây, browser cần thiết, reviewer chỉ đọc và tài liệu milestone.

Phụ thuộc quan trọng:

- T2 recovery cần hook startup của T1; Luna-O tích hợp hook sau khi Luna-S bàn giao.
- T7 unload cần hợp đồng revision của Mock ổn định; không bỏ CAS để chữa race.
- T8 cần thống nhất `sessionId` giữa shared/API/store trước khi nối UI.
- T9 dùng snapshot/expiry semantics từ T6.
- T11 portable cần schema preflight và file-set policy; không chạy full builder mặc định trên repo.
- T13 phụ thuộc T8 semantics multi-blank và T10 importer/catalog.
- Các gói không trùng file có thể chạy song song; không chạy build/generate và tiến trình giữ Prisma engine cùng lúc.

## 6. Quy trình red/green chung

Mỗi gói logic thực hiện cùng trình tự:

- [ ] Đọc lại function và tất cả caller trước sửa.
- [ ] Thêm test tái hiện đúng finding; xác nhận fail vì hành vi cần sửa.
- [ ] Sửa tối thiểu tại boundary dùng chung.
- [ ] Chạy focused test; xác nhận pass và kiểm tra diff.
- [ ] Bàn giao command, exit code, assertions quan trọng, file đã sửa và giới hạn còn lại.

Unit mock dùng để kiểm tra nhánh/DTO/provider payload. Race và transaction phải có ít nhất một test bằng **hai connection SQLite thật**, không dùng fake Prisma để kết luận atomicity.

Không tạo framework kiểm thử mới. Tái dùng Vitest và mẫu temp DB trong `S/tutor-job-reset.integration.test.ts`; chỉ thêm helper dùng chung khi thực sự có nhiều consumer.

## 7. T0 — Bảo vệ baseline và fixture

**Owner:** Parent. **Phụ thuộc:** không.

- [ ] Lưu manifest 202 mục dirty và bản trước sửa của từng file được giao; bao gồm untracked file mà worker sẽ chạm.
- [ ] Rà entrypoint của test để tìm singleton Prisma, datasource mặc định, script gọi seed/import hoặc resolve `IEOS_ROOT`.
- [ ] Mỗi suite DB tạo thư mục `ieos-followup-*` dưới temp OS, dùng SQLite mới, profile tổng hợp và provider mock/deferred.
- [ ] Đặt rõ `DATABASE_URL` và `IEOS_ROOT` trước import module có singleton; kiểm tra resolved path nằm dưới temp root.
- [ ] Test DB xác nhận `PRAGMA database_list` chỉ trỏ fixture trước thao tác ghi.
- [ ] Migration tests áp dụng SQL migration thật trên fixture; domain tests có thể dùng DDL từ schema như mẫu hiện hữu.
- [ ] Sau test, đóng clients/process rồi mới dọn đúng temp directory đã kiểm tra containment.

**Chấp nhận:** Không command kiểm thử nào fallback về `D:\IEOS\data\ielts.db`; fixture không chứa dữ liệu học viên hoặc credential thật.

**Rollback:** Dừng process test, khôi phục env của process điều phối, chỉ dọn artifact do gói tạo. Không reset checkout hoặc khôi phục DB thật.

## 8. T1 — Privacy và schema preflight

### T1a. Privacy `.gitignore`

**Owner:** Luna-O. **File:** `.gitignore`. **Finding:** F19.

- [ ] Thêm pattern bao phủ `data/backups/`, `data/recordings/`, SQLite `.sqlite`/`.sqlite3`, `.db.backup-*`, `.db.bak-*` và sidecar liên quan.
- [ ] Bao phủ `.env` variants chứa cấu hình thật; chỉ giữ exception cho template đã xác minh không có secret.
- [ ] Không ignore toàn bộ source/content/output chỉ để giảm Git status.
- [ ] Dùng đường dẫn mẫu như backup hiện có, audio Shadowing và DB chứa provider profile để kiểm tra `git check-ignore -v`.
- [ ] Dùng `git ls-files` kiểm tra tên file nhạy cảm đã tracked; chỉ báo đường dẫn, không đọc nội dung.

**Chấp nhận:** Dry-run thêm file không liệt kê backup/audio/config thật; source, migration và fixture hợp lệ vẫn hiện đúng.

`.gitignore` không xóa file đã tracked và không sửa lịch sử Git. Nếu phát hiện dữ liệu nhạy cảm tracked, báo parent thành việc riêng; không tự `git rm --cached` hay rewrite history.

**Rollback:** Hoàn tác đúng hunk mới nếu pattern che file nguồn; giữ nguyên file nhạy cảm tại chỗ.

### T1b. Preflight, không tự migration

**Owner:** Luna-O. **Finding:** F04.

**File:**

- Sửa `S/main.ts`, `S/db/client.ts`.
- Tạo `S/schema-preflight.ts`, `S/schema-preflight.test.ts`.
- Đối chiếu `prisma/schema.prisma` và `prisma/migrations/0006_writing_draft_revision/migration.sql`; chưa dự kiến sửa chúng.
- Launcher/batch tích hợp thông báo ở T12.

**Cách sửa tối thiểu:**

- Resolve DB bằng đúng quy tắc runtime hiện có; kiểm tra file đích trước khi startup vô tình tạo DB rỗng.
- `assertDatabaseSchema(prisma)` kiểm tra migration cần thiết đã hoàn tất và cột `WritingSubmission.revision` thực sự tồn tại.
- Gọi trước `ensureLocalData()`, recovery jobs và listen.
- Thiếu schema thì thoát có mã lỗi/thông báo hướng dẫn; không seed, reconcile, `db push` hay tự deploy migration.

**Red/green:**

- [ ] Fixture đến `0005`: startup dừng, không thêm profile/session, không mở HTTP.
- [ ] Migration record nói đã áp dụng nhưng cột thiếu: vẫn dừng.
- [ ] Fixture sau `0006`: preflight đạt.
- [ ] Áp dụng `0006` trên fixture có response: response giữ nguyên, revision mặc định 0.
- [ ] Thiếu file DB: báo rõ, không tạo DB rỗng ngoài ý muốn.

**Chấp nhận:** Source start, tray start và portable đều qua cùng preflight backend.

**Rollback:** Rút hunk code bằng bản trước sửa; không drop cột revision. Migration canonical chỉ được lập runbook riêng sau backup/restore rehearsal và quyền triển khai rõ ràng.

## 9. T2 — Writing: transaction, draft 2 và recovery

**Owner:** Luna-S; Luna-U sửa UI/store nếu cần; Luna-O nối startup hook.  
**Finding:** F01, F02, F06. **Phụ thuộc:** T0, T1b.

**File:** `S/repositories.ts`, `assessment-service.ts`, tests tương ứng; tạo `writing-concurrency.integration.test.ts`, `writing-recovery.integration.test.ts`. Caller: Writing PUT/POST trong `S/app.ts`, save/submit trong `W/store.ts`, autosave/submit/draft switch trong `W/App.tsx`.

### Hợp đồng transaction

- [ ] Cho save **draft 2 chưa assessed** khi session `COMPLETED` và draft 1 đã có Writing assessment. Không mở lại draft 1 hoặc cho sửa draft đã chấm.
- [ ] Gộp kiểm tra trạng thái, prerequisite draft 1, revision, response, Attempt và claim `ASSESSING` trong một transaction.
- [ ] Claim dùng conditional update có số row thắng xác định. Revision sai hoặc claim thua kết thúc trước provider.
- [ ] Provider chạy sau commit; không giữ transaction trong lúc chờ model.
- [ ] Gắn claim token mới vào metadata có sẵn; giữ `writingRevision` và Attempt duy nhất theo session/draft.
- [ ] Completion và failure chỉ ghi khi claim token còn khớp, session còn `ASSESSING`, chưa có assessment terminal.
- [ ] Assessment, error events, mastery, skill state, history và completion cùng transaction. Loser không được chạy catch chuyển session thắng sang `FAILED`.

Không thêm queue hoặc bảng mới chỉ để giải quyết claim. Tái dùng metadata hiện có nếu đủ kiểm tra quyền sở hữu.

### Recovery có giới hạn rõ

Chọn lease hữu hạn cho toàn lượt chấm, dự kiến **120 giây**, gồm retry. Deadline nghiệp vụ và token là rào chắn; không chỉ dùng `Promise.race` rồi cho callback tiếp tục ghi.

- [ ] Lưu thời hạn claim; callback quá hạn không được commit.
- [ ] Startup và retry phục hồi claim đã hết hạn bằng conditional update.
- [ ] Chuyển sang `FAILED`/thông báo gián đoạn, giữ response, revision và Attempt; không tự gọi provider khi boot.
- [ ] Claim còn lease được giữ nguyên; người dùng retry sau khi recovery xác nhận hết hạn.
- [ ] Session legacy `ASSESSING` thiếu token/lease không được tự đoán đang chết. Recovery nhóm này cần startup quiesced đã xác nhận không có writer khác.

Lease và deadline cần đối chiếu timeout/retry provider hiện tại trước triển khai. Không tăng timeout âm thầm để né test.

### Red/green và chấp nhận

- [ ] Draft 1 complete → draft 2 autosave → reload → submit thành công.
- [ ] Draft 2 trước prerequisite, draft 1 đã chấm và draft 2 đã chấm đều bị chặn đúng.
- [ ] Autosave thắng trước claim: submit revision cũ trả 409, examiner call count 0.
- [ ] Hai submit/retry đồng thời: một claim thắng; provider mock hợp lệ được gọi một lần; Assessment/Attempt/history không nhân đôi.
- [ ] Provider reject/schema reject giữ nguyên response; loser không đổi completion thành FAILED.
- [ ] Recovery hết hạn rồi claim mới thắng: callback claim cũ không ghi gì.
- [ ] Giả lập process chết sau claim: lần startup/retry kế tiếp phục hồi theo lease, không tự chấm.

**Rollback:** Hoàn tác code của gói, giữ metadata/draft mới; không xóa Attempt hoặc reset revision.

**Giới hạn:** Không bảo đảm provider chỉ nhận đúng một lần qua crash sau khi request đã rời máy. Mục tiêu là một claim hoạt động hợp lệ và một kết quả committed; exactly-once từ xa cần hỗ trợ idempotency của provider, ngoài phạm vi.

## 10. T3 — Alignment budget trước cấp phát

**Owner:** Luna-O. **Finding:** F03. **Phụ thuộc:** T0.

**File:** `S/shadowing-alignment.ts`, `shadowing-alignment.test.ts`, `app.ts`, `app.test.ts`.

Giữ thuật toán LCS hiện có; chưa cần thuật toán mới. Đặt budget cụ thể:

- `targetText` và transcript tối đa **20.000 ký tự** mỗi chuỗi.
- Tối đa **2.000 token** mỗi phía sau chuẩn hóa.
- `(target.length + 1) * (transcript.length + 1) <= 1.000.000` ô.

- [ ] Zod chặn chuỗi quá dài ở HTTP boundary.
- [ ] Hàm domain kiểm tra lại kích thước/token/tích ô trước `Array.from`; direct caller không vượt được budget.
- [ ] Vượt budget trả lỗi có mã ổn định, dự kiến `422 SHADOWING_ALIGNMENT_TOO_LARGE`; không cắt transcript âm thầm.
- [ ] Giữ nullable transcript, Unicode normalization, omissions/additions/coverage/WPM và `pause: null`.
- [ ] Sửa comment đang khẳng định đã bounded để phản ánh budget thật.

**Red/green:** Kiểm tra sát ngưỡng, vượt một ô, một phía rất dài, Unicode, null/empty; payload dưới 1 MB nhưng vượt tích ô bị từ chối. Test không thực sự cấp phát payload hàng tỷ ô.

**Chấp nhận:** Cả HTTP và direct function đều từ chối trước DP; ca hợp lệ nhỏ giữ output hiện tại.

**Rollback:** Nếu budget không đủ cho nội dung hợp lệ, giữ guard và hiệu chỉnh bằng fixture/đo bộ nhớ; không bỏ giới hạn để khôi phục hành vi cũ.

## 11. T4 — Reset: backup và delete cùng ranh giới

**Owner:** Luna-S. **Finding:** F05. **Phụ thuộc:** T0, T2.

**File:** `S/repositories.ts`, `repositories.test.ts`; tạo `reset-backup.integration.test.ts`; giữ `tutor-job-reset.integration.test.ts`.

Một transaction chỉ đọc snapshot rồi xóa chưa đủ nếu writer khác commit giữa hai bước. File system cũng không cùng transaction với SQLite.

**Cách sửa tối thiểu:**

- [ ] Nhận SQLite write lock ngay đầu transaction bằng thao tác no-op được parameterize trên learner hiện hữu.
- [ ] Đọc backup bằng transaction client đó; điều chỉnh collector để export thường và reset dùng chung mà không mở transaction lồng.
- [ ] Kiểm kê toàn bộ row/cascade mà `resetLearningProgressData()` sẽ xóa, gồm dữ liệu con chưa nằm trong JSON hiện tại.
- [ ] Ghi backup tên duy nhất vào temp file, flush/sync, rename thành file cuối trước delete.
- [ ] Chỉ xóa sau khi backup hoàn tất. Write/serialize/rename/delete/commit lỗi đều rollback DB.
- [ ] Giữ recordings vật lý; không mở rộng reset thành xóa audio.
- [ ] Timeout/lock conflict kết thúc an toàn, không tự lặp cả thao tác xóa.

**Red/green:**

- [ ] Writer commit trước lock: row có trong backup trước khi bị xóa.
- [ ] Writer đến khi reset giữ lock: commit sau reset hoặc nhận conflict; không mất row ngoài backup.
- [ ] Lỗi ghi file/rename: không row nào bị xóa.
- [ ] Delete/commit lỗi sau backup: DB rollback; backup thừa được ghi nhận, không giả báo reset thành công.
- [ ] Provider Tutor/Writing đang chờ: callback sau reset không hồi sinh dữ liệu, không unhandled rejection.
- [ ] Backup không chứa API key; mọi ID bị cascade xóa có thể đối chiếu trong backup.

**Chấp nhận:** Chứng minh bằng hai clients thật và barrier điều khiển thứ tự, không dựa vào timing ngẫu nhiên.

**Rollback:** Hoàn tác code; giữ backup đã tạo. Không tự restore backup vào canonical và không xóa backup “thừa” chưa được đối chiếu.

## 12. T5 — Diagnostic submit chỉ cập nhật evidence một lần

**Owner:** Luna-S. **Finding:** F07. **Phụ thuộc:** T0, T4.

**File:** `S/diagnostic-service.ts`, `diagnostic-service.test.ts`; tạo `diagnostic-concurrency.integration.test.ts`. Caller: complete baseline/retest trong `S/app.ts`, enqueue Tutor plan.

- [ ] Đưa kiểm tra terminal và claim nhóm vào transaction, dùng conditional update trên các session thuộc đúng diagnostic.
- [ ] Claim cả nhóm phải all-or-nothing; sai số session hoặc trạng thái không đồng nhất rollback.
- [ ] Chỉ claimant thắng tạo attempts, cập nhật skill/history và terminal state.
- [ ] Retry sau completion trả kết quả đã lưu; không chấm lại bằng input khác.
- [ ] Retest dùng cùng nguyên tắc claim; giữ validation đủ câu, không trùng câu.
- [ ] Enqueue Tutor dựa trên completion đã commit và cơ chế chống trùng hiện có.

**Red/green:** Hai clients submit cùng lúc; submit lại sau completion; rollback giữa nhóm; Listening thiếu audio; repeated exercises; retest cạnh tranh.

**Chấp nhận:** Evidence/history tăng đúng một lần cho skill có bằng chứng; Listening và repeated vẫn không tăng; không nhóm terminal một phần.

**Rollback:** Rút thay đổi code, giữ attempts/history hợp lệ. Không giảm evidence thủ công hoặc xóa lịch sử để làm test khớp.

## 13. T6 — Snapshot Mock bất biến

**Owner:** Luna-M; Luna-O nhận phần local-media route nếu cần.  
**Finding:** F16. **Phụ thuộc:** T0.

**File:** `S/mock-service.ts`, `mock-service.test.ts`, `mock-recording.test.ts`; local-content handler tại `S/main.ts` và tests trong `S/app.test.ts` thuộc Luna-O.

- [ ] Khi prepare/start, lưu snapshot server-side của exercise ID/skill/type/title/prompt/payload/key/provenance, option order và media reference.
- [ ] Zod kiểm tra snapshot khi đọc metadata; `sessionForm()` dùng snapshot cho get/save/submit/expire và recording target validation.
- [ ] Answer key chỉ nằm server-side; DTO questions tiếp tục không chứa đáp án.
- [ ] Snapshot media giữ reference và hash đã biết. Nếu byte nguồn bị thay, báo media không còn khớp; không phục vụ âm thầm audio mới.
- [ ] Không chép hàng loạt audio vào session hoặc tạo storage layer mới.
- [ ] Phiên legacy chỉ có IDs được nhận diện rõ. Không gán content hiện tại thành “snapshot ban đầu” khi không có bằng chứng.

**Red/green:**

- [ ] Prepare/start rồi đổi prompt/key/options/media Exercise: phiên mới tạo trước đó giữ nội dung/chấm điểm ban đầu.
- [ ] Phiên tạo sau re-import dùng nội dung mới.
- [ ] Key không xuất hiện trong API JSON.
- [ ] Source media mất/hash đổi trả lỗi rõ; không đổi reference để làm test pass.
- [ ] Snapshot malformed và legacy thiếu snapshot xử lý có chủ đích, giữ responses.

**Chấp nhận:** Import lại không đổi đề/chấm của phiên có snapshot. Chính sách cho phiên legacy được ghi trong mục quyết định; chưa tuyên bố khép hoàn toàn nếu còn fallback đọc live không được cảnh báo.

**Rollback:** Giữ snapshot đã lưu; không downgrade phiên snapshot về live Exercise. Chỉ rút code theo phiên bản còn đọc được metadata mới.

## 14. T7 — Mock autosave, pagehide và bản chưa gửi

**Owner:** Luna-U. **Finding:** F15. **Phụ thuộc:** T6.

**File:** `W/store.ts`, `store.test.ts`, `App.tsx`.

Chỉ cho keepalive chờ queue không đủ: browser có thể đóng trước promise tiếp tục. Bỏ revision cũng không được vì sẽ phá bảo vệ stale tab.

- [ ] Giữ một luồng tuần tự cho save/submit khi trang còn hoạt động.
- [ ] Lưu đồng bộ bản mới nhất chưa xác nhận theo session/tab trước dispatch; giữ response/transcript, base revision và thứ tự chỉnh sửa.
- [ ] Trên pagehide, chỉ gửi best-effort khi có revision phù hợp; không đoán revision kế tiếp lúc autosave đang bay.
- [ ] Nếu request chưa thể gửi hoặc 409, giữ bản local để phục hồi; không `.catch(() => undefined)` rồi mất dấu.
- [ ] Khi mở lại, tải trạng thái server và cho phục hồi/sao chép bản local. Revision conflict không tự ghi đè tab khác.
- [ ] Chỉ xóa bản local khi đúng nội dung được xác nhận đã lưu/nộp hoặc người dùng chủ động bỏ.
- [ ] Storage đầy/không dùng được phải báo trạng thái chưa được bảo vệ; không hiện “Đã lưu”.
- [ ] Cover mọi đường sửa response, gồm transcript và đáp án rỗng có chủ đích.

**Red/green:** Autosave đang chờ rồi pagehide; hai edits liên tiếp; 409; request vượt keepalive budget; reload; tab khác ghi mới; storage lỗi; submit đã commit nhưng response HTTP mất.

**Chấp nhận:** Bản mới nhất hoặc đã ở server hoặc còn bản phục hồi; không âm thầm ghi đè revision mới. Browser test chứng minh lifecycle trên fixture, không chỉ test store.

**Rollback:** Giữ dữ liệu local chưa xác nhận; không đổi tên/xóa storage key làm mất bản phục hồi.

**Giới hạn:** Không hứa tự nộp thành công khi browser/OS bị đóng. Kết nối bị cắt trước xác nhận vẫn cần phục hồi lần mở sau.

## 15. T8 — Practice answer semantics và liên kết plan task

**Owner:** Luna-S; Luna-U quản shared/UI; Luna-O quản route; Luna-C quản JSON/validator.  
**Finding:** F08, F14. **Phụ thuộc:** T2, T5.

**File:** `S/repositories.ts`, `plan-execution-service.ts`, tests tương ứng, `practice-lesson.test.ts`; `H/index.ts`; `S/app.ts`/tests; `W/store.ts`/tests, `App.tsx`, `LessonPage.tsx`; JSON unit 04 và validator tests.

### T8a. Multi-blank

Dùng metadata hiện có để phân biệt, không suy đoán bằng dấu `___` trong prompt:

- `answerKey.kind: accepted` + array: các đáp án thay thế cho một câu.
- `answerKey.kind: exact` + array: đáp án đủ các ô theo thứ tự.
- Array thiếu semantics xác minh: `isCorrect: null`, không flatten thành alternatives.

- [ ] Giữ API answer string hiện tại; ordered response nhập theo thứ tự, ngăn cách bằng `;`, có hướng dẫn qua placeholder sẵn có.
- [ ] So số phần và từng phần sau normalize; không dùng `.some()` cho ordered key.
- [ ] Chỉ gắn metadata ordered cho unit 04 sau đối chiếu nguồn/locator.
- [ ] Validator kiểm tra semantics nhất quán; importer giữ nguyên metadata và answer array.
- [ ] MCQ label mapping, open response và unsupported matching giữ hành vi đã kiểm chứng.

**Red/green:** Một từ `photographer` không được đúng cho ba ô; đủ ba phần đúng thứ tự mới đúng; đảo/thừa/thiếu sai; alternatives khai báo vẫn chấp nhận từng biến thể; ambiguous array ungraded.

### T8b. Session của task

- [x] Mở rộng `practiceAnswerSchema` bằng `sessionId` optional; caller cũ không truyền vẫn tạo standalone session.
- [x] POST truyền session đã start cho `submitPracticeAttempt()`; server xác minh learner, ACTIVE, mode phù hợp, planTask và exercise membership.
- [x] Attempt của task gắn vào session đó; không tạo session COMPLETED thứ hai, không hoàn tất task sau từng câu.
- [x] Store giữ session ID từ kết quả start task; navigation từ checklist/hướng dẫn hằng ngày mang context này.
- [x] `LessonPage` chỉ truyền context cho lesson đúng task và exercise được phân bổ; học standalone giữ nguyên.
- [x] Completion tính accuracy từ scored attempts server; attempt chưa chấm không làm accuracy sai.

**Red/green:** Task có hai câu một đúng/một sai trả accuracy 0,5; không có session phụ; standalone vẫn hoạt động; session của task khác/exercise ngoài task/session terminal bị từ chối; submit đua với finish không tạo attempt muộn.

**Rollback:** Rút contract optional theo thứ tự caller rồi server; giữ attempts đã liên kết, không chuyển hoặc xóa dữ liệu lịch sử.

## 16. T9 — Skill attribution và analytics của expiry

**Owner:** Luna-M; Luna-U xử lý DTO/UI nếu cần.  
**Finding:** F13, F17. **Phụ thuộc:** T6.

**File:** `S/planner-service.ts`, `tutor-service.ts`, `mock-analytics-service.ts`, tests tương ứng; đọc `persistAttempts()` trong `mock-service.ts`; `W/store.ts`/`App.tsx` khi contract đổi.

### Skill attribution

`persistAttempts()` đã lưu `{ mock: true, skill }` trong `Attempt.metadataJson`; tận dụng dữ liệu này.

- [ ] Với Mock, dùng skill snapshot hợp lệ; legacy dùng `exercise.skill` khi có đủ dữ liệu.
- [ ] Không dùng session skill `LISTENING` để gán mọi Reading attempt của Mock.
- [ ] Tutor lấy đúng năm attempts gần nhất của skill cần xét; không lấy năm dòng sai skill rồi lọc khiến mất bằng chứng.
- [ ] Planner giữ cap wrong counts và allocation deterministic.

### Expiry analytics

- [ ] Đọc cả completed và expired có `metadata.expiredAt` cùng result hợp lệ.
- [ ] Không đưa mọi `ABANDONED` vào analytics như bài hoàn tất.
- [ ] Phân biệt submitted/expired trong lịch sử; không đổi expiry thành completed chỉ để truy vấn thấy.
- [ ] Dùng correctness snapshot; legacy unknown không chấm lại từ key hiện tại.
- [ ] Giữ Speaking transcript-only ungraded.

**Red/green:** Reading sai trong session Mock Listening chỉ tác động Reading; expiry có objective attempts xuất hiện đúng một lần; abandoned không result bị loại; đổi Exercise key không đổi lịch sử.

**Chấp nhận:** API/store/UI nhất quán về trạng thái và skill; summary/comparison không biến incomplete result thành điểm toàn bài hợp lệ.

**Rollback:** Rút query/DTO/UI đồng bộ; giữ metadata expiry và attempts đã chốt.

## 17. T10 — Importer ownership và catalog nguồn

**Owner:** Luna-C. **Finding:** F09, F12. **Phụ thuộc:** T0.

**File:** `scripts/import_derived_content.ts`, `derived-content-policy.ts`, `derived-content-policy.test.ts`; tạo `import_derived_content.test.ts`, `test_catalog_sources.py`; sửa `catalog_sources.py`. Đọc đối chiếu `import_lesson_roadmap.ts`, không chạy importer này với `--import`.

### Generic importer

- [ ] Loại `content/derived/roadmap-5-7/` khỏi generic full import.
- [ ] Explicit selected ROADMAP trả từ chối rõ trước ghi.
- [ ] Trong transaction, từ chối đè lesson hiện có thuộc `ROADMAP` hoặc owner không phù hợp trước xóa citations/upsert.
- [ ] Không sửa `lessonType` sang `DERIVED`, bỏ roadmap metadata hoặc viết lại exercises của importer riêng.
- [ ] Test import không được chạy top-level `main()` khi chỉ import helper; đặt guard nhỏ nếu cần.

**Red/green:** Full selection loại ROADMAP; explicit selection từ chối; collision ID với ROADMAP không thay row/citations; import lesson derived hợp lệ vẫn idempotent trên temp DB.

### Catalog

- [ ] Tách inventory nguồn local khỏi allowlist phân phối portable.
- [ ] Giữ Cambridge12 Test8 và Cambridge3 Listening đang được content/form tham chiếu; không mở rộng quyền phân phối.
- [ ] Giữ source ID, relative path, size/hash và reference closure.
- [ ] Test bằng thư mục synthetic, output temp; không chạy generator hiện tại để ghi thẳng `content/source_catalog.json`.

**Chấp nhận:** Không dangling audio reference do allowlist inventory; generic import không đụng ROADMAP.

**Rollback:** Hoàn tác code và đúng catalog staging của gói. Không dùng generator rerun làm rollback; không import đè DB để sửa hậu quả.

## 18. T11 — Portable: tập file đầy đủ, an toàn

**Owner:** Luna-O. **Finding:** F11. **Phụ thuộc:** T1b, T10.

**File:** `packaging/build-portable.ps1`, `build-portable.test.ps1`. Tái dùng `scripts/backup_sqlite.py`; đọc `S/shadowing-service.ts`, `stt-service.ts`.

- [ ] Lấy union paths từ `SpeakingRecording` và `ShadowingAttempt.audioPath IS NOT NULL` trong **DB snapshot**, không DB live.
- [ ] Tái dùng path containment, no-reparse-point, extension và SHA checks hiện có.
- [ ] Deduplicate theo quy tắc đường dẫn Windows; cùng path khác hash phải fail.
- [ ] Giữ relative path cho `recordings/shadow-*`; không chuyển vào layout Speaking.
- [ ] Missing file, missing hash hoặc hash mismatch làm staging fail rõ; không silently skip.
- [ ] Không copy recording không tham chiếu, backups hoặc provider config rời.
- [ ] Chỉ publish staging sau khi toàn bộ snapshot/file set đạt; lỗi không phá output trước đó.

**Red/green:** Fixture có Speaking và ít nhất bốn Shadowing recordings tổng hợp; có null, duplicate, file không tham chiếu, traversal, junction, missing và corrupt hash. Relocate cả cây temp sang path khác rồi xác nhận từng file/hash.

**Chấp nhận:** File set staged bằng union hợp lệ từ snapshot; không dùng con số bốn làm giá trị hardcode. Không microphone, playback chất lượng hay STT thật.

Full builder hiện hardcode source `data/ielts.db`: test helper qua AST như fixture hiện hữu hoặc chạy trên cây synthetic đã kiểm soát. Không chạy builder repo với canonical chỉ để chứng minh test.

**Rollback:** Bỏ staging do gói tạo; giữ package output trước đó. Không xóa recordings nguồn.

## 19. T12 — Launcher đồng nhất HTTP/PORT/TLS

**Owner:** Luna-O. **Finding:** F18; tích hợp F04. **Phụ thuộc:** T1b.

**File:** `packaging/IELTSCompass.cs`, `start-ielts.bat`, `S/config.ts`, `config.test.ts`; tạo `packaging/launcher.test.ps1`. Đọc `packaging/build-exe.ps1`, `S/main.ts`, `W/vite.config.ts`.

- [ ] Validate `PORT` là số nguyên 1–65535; default 3210 khi không cấu hình.
- [ ] TLS yêu cầu cả key/cert; cấu hình một nửa phải fail rõ.
- [ ] Tray health check và browser URL dùng cùng host loopback, port và scheme đã resolve.
- [ ] Giữ staged Node/fallback source start; truyền cùng env cho backend.
- [ ] Child process dừng vì schema/config phải được nhận diện, không đợi hết readiness loop rồi báo lỗi chung.
- [ ] Không tự migration trong launcher, không tắt certificate validation, không fallback HTTP khi HTTPS lỗi.
- [ ] Batch giữ exit code và thông báo preflight.
- [ ] Vite proxy 3210 được ghi nhận là đường dev riêng; chỉ sửa nếu acceptance yêu cầu dev chạy cùng custom config, không tiện tay mở rộng.

**Red/green:**

- [ ] URL default HTTP 3210, custom PORT, cặp TLS, port sai và half-TLS.
- [ ] Test C# resolver qua harness không tạo tray/UI tương tác.
- [ ] Startup fixture schema cũ thoát rõ; fixture migrated phục vụ endpoint đúng.
- [ ] HTTPS với cert không tin cậy báo lỗi chứng thư rõ, không bỏ qua xác thực.
- [ ] Positive HTTPS smoke dùng cert kiểm thử có trust phù hợp; nếu môi trường thiếu, ghi chưa kiểm chứng, không tuyên bố pass.

**Chấp nhận:** URL mở và endpoint readiness trùng URL server thực tế; server vẫn chỉ bind loopback.

**Rollback:** Hoàn tác launcher/config đồng bộ; không downgrade cấu hình TLS hiện hữu hoặc thay trust store toàn máy.

## 20. T13 — Sửa nợ nội dung riêng khỏi code

**Owner:** Luna-C. **Finding:** F10; dữ liệu liên quan F08/F12.  
**Phụ thuộc:** T8, T10. Không gộp với race/transaction fixes.

**File:** Các JSON thực sự nằm trong error ledger, `content/source_catalog.json`, `content/open_source_catalog.json`, `content/source-review-status.json`; chỉ sửa validator/schema khi semantics có lỗi độc lập đã có test.

Các nhóm Open IELTS cần đối chiếu gồm:

- `open-ielts-listening/{attention-and-perception-discussion,memory-and-study-routines}.json`
- `open-ielts-listening-2/urban-water-resilience.json`
- `open-ielts-listening-3/urban-pollinator-corridors.json`
- `open-ielts-speaking/{speaking-ideas-and-followups,speaking-communication-foundations}.json`
- `open-ielts-speaking-2/speaking-cue-followup-transcript.json`
- `open-ielts-speaking-3/speaking-routines-cuecards-policy-followups.json`

Đây là phạm vi ứng viên đối chiếu; ledger từ validator ở lượt thực thi mới quyết định chính xác file/câu cần sửa.

- [ ] Chạy validator để lập ledger: file, exercise ID, lỗi, source ID, locator, expected hash, phương án xử lý.
- [ ] Đối chiếu 38 answer/transcript errors với nguồn; phân biệt key sai, transcript sai và khai báo `kind` sai.
- [ ] Với 12 missing SHA errors, chỉ lấy hash từ đúng byte audio đã xác minh; hash chứng minh danh tính file, không chứng minh đáp án đúng.
- [ ] `Audio pending` không được coi là bằng chứng audio sẵn sàng.
- [ ] Nếu chỉ có script text, chỉ khai báo `audio-script` khi mô tả đúng hiện trạng; không đổi kind nhằm né validator.
- [ ] Không tạo audio mới, suy đoán key hoặc làm lỏng `_matches_transcript()` để xóa lỗi.
- [ ] Không import canonical. Thử selected import sau validation chỉ trên fixture.

**Red/green:** Giữ negative fixtures cho mismatch/hash thiếu/hash conflict; thêm positive fixture từ sửa đã xác minh. Chạy targeted validator cho từng file rồi toàn bộ corpus.

**Chấp nhận:** Toàn validator đạt 0 lỗi **hoặc** ghi rõ milestone nội dung đang blocked với từng item thiếu bằng chứng. Không gọi toàn bộ follow-up hoàn tất khi F10 còn mở; không dùng skip list để tạo màu xanh giả.

**Rollback:** Phục hồi đúng JSON/catalog trước sửa; giữ ledger chứng cứ. Không rerun generator đè toàn corpus.

## 21. T14 — Gates cuối và reviewer

**Owner:** Parent. **Phụ thuộc:** tất cả gói liên quan đã bàn giao.

### Kiểm chứng tập trung

Các lệnh dưới đây là danh sách kiểm chứng dự kiến khi lập kế hoạch; kết quả thực thi được ghi trong nhật ký đầu file. Không coi từng lệnh lẻ là đã chạy nếu nhật ký không nêu rõ.

```powershell
pnpm exec vitest run apps/server/src/writing-concurrency.integration.test.ts apps/server/src/writing-recovery.integration.test.ts
pnpm exec vitest run apps/server/src/reset-backup.integration.test.ts apps/server/src/tutor-job-reset.integration.test.ts
pnpm exec vitest run apps/server/src/diagnostic-concurrency.integration.test.ts
pnpm exec vitest run apps/server/src/schema-preflight.test.ts apps/server/src/shadowing-alignment.test.ts apps/server/src/app.test.ts
pnpm exec vitest run apps/server/src/mock-service.test.ts apps/server/src/mock-analytics-service.test.ts apps/server/src/mock-recording.test.ts
pnpm exec vitest run apps/server/src/repositories.test.ts apps/server/src/plan-execution-service.test.ts apps/server/src/planner-service.test.ts apps/server/src/tutor-service.test.ts apps/web/src/store.test.ts
pnpm exec vitest run scripts/derived-content-policy.test.ts scripts/import_derived_content.test.ts
python -m unittest scripts/test_validate_derived_content.py scripts/test_catalog_sources.py scripts/test_backup_sqlite.py
powershell -NoProfile -ExecutionPolicy Bypass -File packaging/build-portable.test.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File packaging/launcher.test.ps1
```

Trước các command có DB, parent phải hoàn tất T0 và kiểm tra test không gọi entrypoint mặc định. Tên test trong kế hoạch tự nó không chứng minh gate đã đạt.

### Gates toàn cây

- [x] `pnpm lint`
- [x] `pnpm typecheck`
- [x] `pnpm test`
- [x] `pnpm run build`
- [x] `python scripts/validate_derived_content.py` — exit 0; 137 files / 768 exercises. Audio-to-transcript alignment vẫn chưa independently verified.
- [x] `git diff --check`
- [x] Đối chiếu file scope và baseline; không xóa thay đổi sẵn có. Các file backup/sidecar vẫn trên đĩa nhưng được `.gitignore` che khỏi status.

Chạy tại `D:\IEOS`. Build có `db:generate`; chỉ chạy sau khi dừng test server/process giữ Prisma engine. Nếu lint gặp OCR/temp `EPERM`, ghi đúng lỗi và path; không xóa thư mục hay thêm ignore rộng để làm gate xanh.

### Browser và runtime cô lập

Dùng Edge/Playwright khi khả dụng; mỗi server có temp `IEOS_ROOT`, DB tổng hợp, port riêng và provider mock.

- [ ] Writing draft 1 → draft 2 → autosave/reload/submit.
- [x] Mock edit → ép PUT trả 503 → pagehide/reload → bản chưa gửi còn hiện trong UI (DB tạm).
- [ ] Hai tab: stale conflict không mất local text.
- [x] Start plan task → trả lời Practice → complete; exact exercise IDs, fallback workspace IDs và `sessionId` được giữ; browser thử Reading và Writing, accuracy `0.5`/`100%` hiển thị đúng.
- [ ] Expired Mock có result hiển thị đúng nhãn/analytics.
- [ ] Desktop và mobile kiểm tra trạng thái lỗi, nút, focus và overflow ở màn hình đã đổi.

Không chạy Speaking thật, microphone hoặc pronunciation. Không cần provider thật để chứng minh SQLite atomicity; nếu không chạy provider thật, ghi rõ giới hạn.

### Reviewer 9Router chỉ đọc

- [x] Giao reviewer `cx/gpt-6.1-sol(high)`, effort `high`, read-only.
- [x] Cung cấp baseline dirty, phạm vi diff, finding đã sửa, command/results và giới hạn.
- [x] Yêu cầu đọc connected callers, claim ownership, recovery fencing, backup ordering, privacy và test isolation.
- [x] Reviewer không sửa file, chạy generator, migration/import/reset hoặc mở canonical DB.
- [x] Reviewer hậu kiểm delta tìm thấy các gap LessonPage/derived routing; coder đã sửa và thêm regression tests.
- [x] Reviewer recheck sau các sửa cuối không tìm thấy lỗi có thể hành động trong delta.
- [ ] `Transport closed`, timeout hoặc health endpoint xanh không được coi là reviewer approval.

Parent cập nhật `TASKS.md`/`CHANGELOG.md` bằng kết quả kiểm chứng thực tế; không đánh dấu hoàn tất trước hậu kiểm reviewer. Không tự stage/commit hoặc ghi “đã sửa” từ kế hoạch.

## 22. Quyết định còn mở và rủi ro cần giữ

| Vấn đề | Hướng mặc định | Điều kiện cần quyết định thêm |
|---|---|---|
| Migration canonical | Preflight dừng an toàn; không tự migrate | Muốn cập nhật DB thật cần quyền riêng, backup và restore rehearsal |
| Legacy Writing `ASSESSING` thiếu lease | Không suy đoán chết khi có thể còn writer khác | Recovery có kiểm soát sau khi xác nhận quiesced |
| Legacy Mock thiếu snapshot | Giữ responses, báo thiếu bảo đảm đề gốc | Chọn khóa tiếp tục hay cho fallback có cảnh báo; không tự dựng lịch sử |
| Writing timeout 120 giây | Budget toàn lượt, token chặn callback cũ | Đối chiếu provider retry/timeout; thay giá trị phải có test boundary |
| HTTPS cert trust | Giữ xác thực chứng thư | Positive tray HTTPS cần môi trường trust kiểm thử hợp lệ |
| Reset backup lớn | Transaction có write lock, ghi file trước delete | Nếu vượt timeout phải dừng an toàn; chưa thêm background reset |
| Nguồn/answer/audio thiếu bằng chứng | Giữ finding nội dung mở | Không tự tạo key/hash hoặc đổi metadata để vượt validator |
| Credential đã tracked | Báo đường dẫn và phạm vi riêng | `.gitignore` không xử lý lịch sử; không tự rewrite/untrack |
| Unload/OS crash | Giữ local recovery và CAS | Không bảo đảm request cuối đã đến server |

## 23. Ngoài phạm vi

- Kiểm tra Speaking/microphone/pronunciation/acoustic fluency hoặc band nói thật.
- Thay SQLite, thêm cloud/auth, queue framework hoặc listener ngoài localhost.
- Refactor kiến trúc, dọn 202 mục dirty, sửa format toàn cây hoặc nâng dependency.
- Import/migrate/reset/reconcile canonical DB.
- Backfill điểm lịch sử bằng answer key hiện tại.
- Tạo audio mới, mở rộng quyền phân phối Cambridge hoặc thu thập nguồn mới.
- Tự commit, merge, publish, stage hoặc thay global trust/config.

Kết quả triển khai và kiểm chứng đã ghi trong nhật ký đầu file. Final reviewer recheck không tìm thấy lỗi có thể hành động trong delta; audio-to-transcript alignment và các browser flows chưa thực hiện vẫn là giới hạn. Canonical DB không bị ghi.

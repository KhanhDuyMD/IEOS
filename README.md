# IELTS Compass

Ứng dụng gia sư IELTS Academic chạy local-first, hướng tới mục tiêu Overall 7.0.

Luồng MVP cốt lõi:

```text
Trạng thái học viên (SQLite) -> Kế hoạch học thích ứng -> Writing Task 2 -> Chấm điểm có cấu trúc -> Bộ nhớ lỗi sai
```

## Khởi chạy

Yêu cầu: Node.js LTS, pnpm và Python (để chạy các script kiểm tra/xử lý nội dung qua `requirements.txt`).

```powershell
pnpm install
pnpm run db:setup
pnpm run dev
```

Bảo vệ cơ sở dữ liệu: `db:setup` chạy các migration Prisma đã theo dõi, bổ sung tương thích cho schema nội dung cũ rồi thực hiện seed. Quá trình này giữ nguyên dữ liệu hiện có và có thể chạy lại nhiều lần. Hãy sao lưu cơ sở dữ liệu trước khi migrate; `pnpm run db:push` chỉ dùng thủ công, không nằm trong quy trình setup mặc định.

Đích SQLite: các lệnh setup, seed, runtime, script import nội dung và FTS indexer dùng chung một bộ phân giải: ưu tiên `DATABASE_URL`, kế đến `<IEOS_ROOT>/data/ielts.db`, và cuối cùng là `data/ielts.db` trong thư mục dự án. Đường dẫn `file:` tương đối được phân giải theo thư mục `prisma` của dự án, bất kể thư mục làm việc hiện tại hay `IEOS_ROOT`. Sử dụng đường dẫn Prisma thô (ví dụ `$env:DATABASE_URL = 'file:D:/IEOS sandbox/học tập.sqlite'`); khoảng trắng, ký tự Unicode và dấu `%` được giữ nguyên, không giải mã URL. Các URL dạng `file://` có authority, cú pháp query/fragment và đường dẫn Windows tương đối theo ổ đĩa không rõ ràng sẽ bị từ chối. Đường dẫn nguồn nội dung giữ tương đối theo repo; tham số backup/repair tường minh và snapshot portable giữ nguyên cơ chế hiện tại. `db:generate` và `build` không tạo hay kết nối database. Khi gọi trực tiếp Prisma CLI cần truyền `DATABASE_URL` tường minh; ưu tiên dùng các lệnh `db:*` ở trên.

Lập kế hoạch Tutor: làm mới kế hoạch sẽ giữ lại các nhiệm vụ chưa hoàn thành. Kế hoạch được tạo từ Diagnostic sẽ nằm trong hàng đợi và tự kích hoạt khi kế hoạch hiện tại kết thúc. Phản hồi Speaking chỉ có transcript sẽ để trống overall band, acoustic fluency và pronunciation.

Mở trình duyệt tại `http://127.0.0.1:5173`.

Mock Provider hoạt động ngoại tuyến không cần Internet. API server mặc định chạy ở `127.0.0.1:3210`.
Server và launcher chỉ bind trên `localhost`. `IEOS_HOST` không thể mở truy cập LAN; hệ thống không có lớp xác thực.

Windows launcher: nhấp đúp `IELTSCompass.exe`. Menu khay hệ thống có `Open` / `Exit`. Yêu cầu .NET Framework 4.x, Node.js LTS, pnpm và đường dẫn dự án `D:\IEOS` (có thể ghi đè bằng `IEOS_ROOT`). Build lại bằng `pnpm run package:exe`.

## Kiểm tra

```powershell
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run test:e2e
pnpm run build
```

## Phạm vi

Đã triển khai: hồ sơ học tập cục bộ, lưu trữ SQLite, lớp trừu tượng AI provider, bảng điều khiển, kế hoạch học thích ứng, luyện tập 6 kỹ năng, Lộ trình bài học Band 5.0–7.0 (`/lessons`), vòng lặp bài học/bài tập đã import, bài kiểm tra đầu vào Diagnostic, thi thử Academic Mock (Mock 1–29) kèm chấm điểm cặp không theo thứ tự `PAIR_IN_EITHER_ORDER`, chấm Writing Task 2 nhiều bản nháp, Speaking qua trình duyệt & Whisper STT cục bộ, YouTube Shadowing, chat Tutor RAG, log agent có cấu trúc, sổ tay lỗi sai, lịch sử tiến độ và Cài đặt (gồm giao diện Sáng/Tối).

Tạm hoãn: semantic embeddings, nạp toàn bộ kho đề Cambridge mở rộng và tùy chọn chấm Writing Examiner tự động bên trong bài thi Mock.

Xem thêm `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT.md` và `TASKS.md`.

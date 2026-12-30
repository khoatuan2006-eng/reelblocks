# Luật làm việc trong repo này

Bản vẽ là [BLUEPRINT.md](BLUEPRINT.md). Mỗi block có một phiếu ở mục 19.

1. Đọc phần liên quan của bản vẽ trước khi sửa. Lệch bản vẽ thì sửa bản vẽ trong cùng thay đổi.
2. Mỗi việc chỉ có một cách làm. Thêm cách mới thì xóa cách cũ trong cùng thay đổi.
3. Không import chéo giữa các block. `tests/boundaries.test.ts` phải xanh.
4. Không thêm phép kiểm thẩm mỹ vào code (mục 10).
5. Sửa block thì đề thi của block đó phải đạt và ghi lại kết quả. `scene.direct` không có đề thi: dựng thử một cảnh thật rồi cho người dùng xem. Đổi cách block trả lời thì tăng `version` của nó.
6. Không gọi model trả phí khi chưa được phép cho lượt đó.
7. Phim tự chạy tới hết, không chờ duyệt cảnh. Chỉ dừng hỏi khi có cảnh không có nơi chốn nào có hình. Agent không được trả lời thay hay ghi góp ý thay người dùng.
8. Không copy code từ repo cũ ngoài danh sách ở mục 12.2.
9. Kho PSD chỉ được đọc. Kết quả nằm trong `data/`, không commit.

## Hai máy

**Máy chính** có kho PSD, giữ phần chung và chấm đề thi. **Máy phụ** kiểm tra block đã viết, hoặc nhận một block riêng. Việc của từng máy ghi ở [TASKS.md](TASKS.md).

1. Mỗi block có một máy phụ trách, làm trên một nhánh riêng tên `block/<tên block>`.
2. Chỉ máy chính sửa `packages/core`, `packages/contracts`, `BLUEPRINT.md` và `TASKS.md`. Máy phụ cần đổi thì ghi yêu cầu trong pull request.
3. Máy phụ chạy `npm run check` và `npm test`, rồi ghi rõ là chưa chạy đề thi. Máy chính chạy đề thi trước khi gộp vào `main`.
4. Máy phụ tìm thấy lỗi thì ghi ca gây lỗi cụ thể: file nào, đang ra gì, đúng ra phải là gì.
5. Code chỉ đi qua GitHub. Không dùng chung thư mục `data/` giữa hai máy.

## Cài đặt

Cần Git, Node từ 22.18, Python 3.12, và `ffmpeg` kèm `ffprobe` trong PATH.

```
git clone https://github.com/khoatuan2006-eng/reelblocks.git
cd reelblocks
npm ci
python -m pip install -r requirements.txt
npm run check
npm test
```

Chỉ máy có kho PSD mới cần bước này: chép `config/paths.example.json` thành `config/paths.local.json` rồi sửa đường dẫn. `sounds` là các thư mục nhạc và tiếng động. `python` là Python có các gói trong `requirements.txt`, có thể trỏ vào một môi trường riêng như `.venv`. Sau đó chạy `npm run library -- model` để tải model tìm tài nguyên theo nghĩa.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run check` | Kiểm tra kiểu |
| `npm test` | Test, không cần kho PSD |
| `npm run exam -- <block>` | Đề thi của một block, ví dụ `asset.index`. Cần kho PSD, riêng `audio.timing` cần mạng. Block agent cần thêm `--usd` hoặc `--ide` |
| `npm run film -- --example` | Dựng cảnh mẫu từ gói cảnh tới video. Cần `--usd` hoặc `--ide` |
| `npm run film -- <truyện.txt> --voice=capcut.mai [--speed=1] [--series=<tên>]` | Làm cả phim từ file truyện UTF-8, chạy một mạch tới video. Muốn sửa cảnh nào thì bấm vào cảnh đó trên trang. Các tập của một loạt thì ghi cùng `--series`, tập sau dùng lại tranh của tập trước. Cần `--usd` hoặc `--ide` |
| `npm run monitor` | Xem lại các phim đã làm: từng block nhận gì, trả gì, AI đã làm gì. Chỉ xem, không chạy gì |
| `npm run hands [-- <mã thẻ>]` | Mở trang đánh dấu chỗ cầm trên từng dáng: bấm vào bàn tay, kéo chuột chỉ hướng. Đánh dấu một lần thì phim nào cũng dùng. Thêm `sheet` thì chỉ vẽ ảnh có chấm vào `data/hands/` |
| `npm run library -- index` | Lập chỉ mục kho. File đã đọc thì bỏ qua |
| `npm run library -- broken` | Liệt kê file PSD hỏng và lý do |
| `npm run library -- model` | Tải model tìm theo nghĩa vào `data/models`, 135 MB, một lần |
| `npm run library -- find <các cụm> [--kind=role\|place\|prop]` | Tìm file theo nghĩa của tên, bằng tiếng nào cũng được. Các cụm cách nhau dấu phẩy |
| `npm run library -- sheet <tên hoặc mã>` | Vẽ ảnh xem thử của file và in ra chỗ lưu ảnh |
| `npm run library -- sheets [--shape=…] [--limit=…]` | Vẽ ảnh xem thử hàng loạt |
| `npm run library -- faces [--limit=…]` | Liệt kê các mẫu mặt chưa ai tả. Thêm `--usd` hoặc `--ide` thì tả mỗi mẫu một bộ, mẫu có ở nhiều nhân vật nhất làm trước |
| `npm run library -- cards [--shape=…] [--only=<mã hay tên>] [--limit=…]` | Viết thẻ tài nguyên. Cần `--usd` hoặc `--ide` |

**Lựa chọn cho mọi lệnh cần model.** Không có lựa chọn nào thì không tiêu tiền.

- `--usd=0.5`: dùng model API ghi trong `config/models.json`, dừng trước khi vượt 0,5 USD. Khóa Gemini nằm ở biến môi trường `GEMINI_API_KEY`, nhiều khóa thì cách nhau bằng dấu phẩy. Khóa hỏng thì tự chuyển sang khóa kế tiếp. Hết hạn mức thì chờ, không đổi khóa (BLUEPRINT 14).
- `--ide=<tên model>`: lệnh chờ một IDE trên cùng máy nhận việc. Mở IDE tại `ide-workspace/`, ở đó đã khai sẵn cửa MCP và Claude Code hay Antigravity chỉ còn dùng được cửa đó. Giữ nguyên tên model giữa các lần chạy, vì đổi tên là làm lại từ đầu.
- `--agy=<model>`: như `--ide`, nhưng lệnh tự gọi Antigravity bản dòng lệnh (`agy`) cho từng việc, không phải mở IDE nào. Cần cài `agy` và đăng nhập trước. Dùng hạn mức của tài khoản Antigravity, không tốn tiền API. Tên model lấy từ lệnh `agy models`, ví dụ `gemini-4-neon-medium`.
- `--claude=<model>`: như `--agy`, nhưng gọi Claude Code bản dòng lệnh, ví dụ `--claude=claude-sonnet-5-6`. Cần cài `claude` và đăng nhập trước. Dùng hạn mức gói Claude của tài khoản, chung với các phiên Claude khác đang mở.
- `--agy=<model> --usd=0.5` (hoặc `--ide=<tên> --usd=0.5`): **cách nên dùng lúc này.** IDE làm các block ghi ở mục `ide` trong `config/models.json` (phần dựng cảnh), các block còn lại gọi model API.
- Thêm `--api=<block,block>` thì bỏ qua mục `ide`: đúng các block đó gọi API, còn lại IDE làm hết. Ví dụ `--api=scene.direct`.

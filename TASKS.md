# Chia việc giữa hai máy

Đọc [AGENTS.md](AGENTS.md) trước, nhất là mục "Hai máy". File này do máy chính cập nhật.

| Việc | Máy | Nhánh | Tình trạng |
|---|---|---|---|
| Block `asset.sheet` | chính | `block/asset.sheet` | đã viết |
| Nền gọi model, block `asset.describe` | chính | `block/asset.describe` | đã viết, chờ chạy với model thật |
| Cổng duyệt, block `asset.cast`, `casting.join` | chính | `block/asset.describe` | đã viết, chờ chạy với model thật |
| Block `scene.pack`, `scene.direct`, `scene.review` | chính | `block/scene` | đã viết. Hai block agent chờ chạy với model thật |
| Block `scene.render`, `video.render` | chính | `block/scene` | đã viết |
| Bộ chạy flow, trang duyệt, lệnh `film`, cửa MCP | chính | `block/scene` | đã viết |
| Block `story.facts` (gồm việc 3 cũ) | chính | `block/scene` | đã viết, chờ chạy với model thật |
| Block `audio.timing`, công cụ `voice.speak` (việc 2 cũ) | chính | `block/scene` | đã viết |
| **Việc 1.** Kiểm tra độc lập `asset.index` | phụ | `review/asset.index` | chưa làm |

**Ngày 2026-12-24:** người dùng giao việc 2 và việc 3 cho máy chính. Máy phụ không làm hai việc đó nữa. Nếu đang làm dở thì dừng, và báo người dùng là đã có gì.

## Luật chung cho máy phụ

- Chỉ còn việc 1. Xong thì push nhánh, báo người dùng rồi **dừng**.
- Không cần làm nhanh. Chỗ nào chưa rõ thì hỏi, đừng đoán.
- Chỉ sửa các file được liệt kê ở mục "Được sửa". Cần đổi file khác thì ghi yêu cầu vào phần mô tả của nhánh.
- Repo có thể đang công khai. Không đưa vào đây truyện thật, khóa API, tài nguyên hay đường dẫn trên máy. Câu mẫu trong test phải tự đặt.
- Không việc nào ở đây cần gọi model trả phí.
- "Xong" nghĩa là `npm run check` và `npm test` đều đạt trên máy phụ. Ghi rõ điều gì chưa thử được.

---

## Việc 1. Kiểm tra độc lập `asset.index`

**Vì sao:** block này từng qua hết test mà vẫn phân loại sai. Người viết dễ bỏ sót lỗi của chính mình.

**Đọc:** `BLUEPRINT.md` mục 19.1, `packages/contracts/asset-index.ts`, `blocks/asset.index/`, `packages/assets/`, `packages/core/runner.ts`.

**Làm:**
1. Cài đặt theo `AGENTS.md`. Ghi lại mọi bước không chạy đúng như hướng dẫn.
2. Tìm cây lớp hợp lệ mà `classify` trả lời sai so với phiếu ở mục 19.1. Dựng cây bằng tay, giống cách `tests/asset-index.test.ts` làm, và chạy thật.
3. Tìm cách làm `Runner`, `Store`, `Files` hoặc bộ đọc PSD cho kết quả sai: hai việc giống nhau chạy cùng lúc, bộ đọc chết giữa chừng, file đổi trong lúc đọc.

**Nộp:** `reviews/asset.index.md`. Mỗi lỗi gồm: cách tái hiện, kết quả đang có, kết quả đúng, mức độ. Tách riêng "đã chạy và thấy" với "nghi ngờ, chưa chạy". Không tìm thấy lỗi cũng là kết quả, khi đó hãy ghi những gì đã thử.

**Được sửa:** chỉ `reviews/asset.index.md`. Không sửa code. Máy chính sửa.

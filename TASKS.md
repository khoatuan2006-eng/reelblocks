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
| Phần model của `story.facts` (`role.ts`, `exam/`, `block.ts`) | chính | `block/scene` | lời dặn và đề thi đã viết, `block.ts` chờ việc 3 |
| **Việc 1.** Kiểm tra độc lập `asset.index` | phụ | `review/asset.index` | chưa làm |
| **Việc 2.** Block `audio.timing` | phụ | `block/audio.timing` | chưa làm |
| **Việc 3.** Phần code của `story.facts` | phụ | `block/story.facts` | chưa làm |

## Luật chung cho máy phụ

- Làm lần lượt từ việc 1. Xong một việc thì push nhánh, báo người dùng rồi **dừng**. Không tự làm việc kế tiếp.
- Không cần làm nhanh. Chỗ nào chưa rõ thì hỏi, đừng đoán.
- Chỉ sửa các file được liệt kê ở mục "Được sửa" của từng việc. Cần đổi file khác thì ghi yêu cầu vào phần mô tả của nhánh.
- Repo có thể đang công khai. Không đưa vào đây truyện thật, khóa API, tài nguyên hay đường dẫn trên máy. Câu mẫu trong test phải tự đặt.
- Không việc nào ở đây cần gọi model trả phí.
- "Xong" nghĩa là `npm run check` và `npm test` đều đạt trên máy phụ. Ghi rõ điều gì chưa thử được.

Code cũ chỉ để đọc tham khảo: https://github.com/khoatuan2006-eng/2om1c-4nimate, nhánh `main`. Được mang sang đúng những phần từng việc nêu tên.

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

---

## Việc 2. Block `audio.timing`

**Mục đích:** đọc từng beat của một cảnh thành tiếng, đo độ dài thật, và tính số khung hình cho từng beat.

**Đọc:** `BLUEPRINT.md` mục 5.2, 5.3, 19.8. Hợp đồng `packages/contracts/timing-lock.ts` và `story-facts.ts`. Mẫu để làm theo: `blocks/asset.index/` cho block, `packages/assets/psd-read.ts` cho công cụ có bộ nhớ đệm, `packages/assets/python.ts` cho tiến trình Python.

**Cài thêm:** `ffmpeg` (kèm `ffprobe`) trong PATH, và gói Python `edge-tts`, ghi phiên bản vào `requirements.txt`.

**Code cũ được mang sang:** `withRetry` và `suggestPauses` trong `agent/src/pipeline/stage3-timing.mjs`; cách lưu giọng trong `studio/src/audio/narration-cache.mjs`; `studio/src/providers/edge-tts-runner.py`. **Không** mang hai bảng regex đoán tiếng động và âm thanh nền.

**Làm:**
1. Công cụ `voice.speak` trong `packages/audio/`, `version: 1`, `needs: 'tts'`.
   - Nhận `{ text, voice, speed }`, trả `{ file, seconds }`. `file` là tên do `Files` trong `#core` trả về, `seconds` đo từ chính file tiếng bằng `ffprobe`.
   - `voice` có dạng `<dịch vụ>.<giọng>`. Chỉ cần làm dịch vụ `edge`, ví dụ `edge.vi-VN-HoaiMyNeural`. Máy chính sẽ thêm `capcut`, nên mỗi dịch vụ là một file riêng và gắn vào bằng tên.
   - Tạo tiếng ở tốc độ 1 rồi đổi tốc độ bằng `ffmpeg atempo`, để đổi tốc độ không phải gọi lại dịch vụ.
   - Lưu đệm theo lời đọc, giọng và tốc độ.
   - Lỗi tạm thì chờ lâu dần rồi thử lại. Hết lượt thì báo lỗi. **Không tự đổi sang giọng khác.**
2. Block `audio.timing`: vào `{ scene: Scene, voice: Voice }`, ra `{ timing: TimingLock }`, `tools: ['voice.speak']`.
   - `sound` = số giây × 30, làm tròn lên, tối thiểu 6.
   - `before` = 6 ở beat đầu cảnh, còn lại 0.
   - `after` = 10 nếu lời kết thúc bằng `...` hoặc `…`; 4 nếu là lời thoại kết thúc bằng `!`; còn lại 0. Dấu ngoặc kép đóng ở cuối không tính.
   - `frames` = `before` + `sound` + `pad` + `after`. `frames` của cảnh là tổng các beat.
3. `check` chặn khi: số beat hoặc thứ tự khác với cảnh, tổng khung sai.
4. Test bằng công cụ giả cho block, và dịch vụ giả cho công cụ: thử lại khi lỗi tạm, dừng khi hết lượt, không gọi lại dịch vụ khi chỉ đổi điều phải thấy hoặc đổi tốc độ.

**Gọi dịch vụ thật:** được thử vài câu ngắn tự đặt. Test tự động không được gọi mạng.

**Được sửa:** `packages/audio/`, `blocks/audio.timing/`, `tests/audio-*.test.ts`, `requirements.txt`; thêm dòng `#audio` trong `package.json`; thêm `packages/audio` và `#audio` vào `tests/boundaries.test.ts`.

**Để máy chính làm:** đăng ký công cụ trong `apps/cli/services.ts`, giọng CapCut, đề thi.

---

## Việc 3. Phần code của `story.facts`

**Mục đích:** `story.facts` sẽ nhờ model chia truyện thành cảnh và beat. Model chỉ trả **số thứ tự đoạn văn**, còn code điền nguyên văn, nên không thể sai chữ. Việc này là phần code đó, chưa có model.

**Đọc:** `BLUEPRINT.md` mục 7.1, 7.3, 19.4 và hợp đồng `packages/contracts/story-facts.ts`.

**Code cũ được mang sang:** `splitParagraphs`, phần tách lời thoại trong ngoặc kép của `extractDialogue`, và ý tưởng của `verifyStoryBeats`, trong `agent/src/pipeline/stage1-beats.mjs`. **Không** mang phần đoán người nói bằng regex.

**Làm**, trong `blocks/story.facts/`:
1. `source.ts`: tách `StorySource` thành các đoạn đánh số từ 1.
2. `draft.ts`: kiểu zod cho bài model nộp. Mỗi beat ghi đoạn đầu và đoạn cuối, người nói, 1–4 điều phải thấy. `needs` không có `neededFor` và `quotes`. Model không phải tự đặt mã cho cảnh, beat và điều phải thấy.
3. `check.ts`: trả danh sách lỗi, mỗi lỗi nói rõ ở cảnh nào, beat nào, để model tự sửa được. Bắt các lỗi: đoạn bị bỏ sót, dùng hai lần, đảo thứ tự hoặc không tồn tại; người nói hoặc `usedBy` không phải một `role` trong `needs`; `uses` không có trong `needs`; hai `needs` trùng mã. Trả **mọi** lỗi trong một lần.
4. `finish.ts`: từ truyện và bài nộp đã đạt, tạo `StoryFacts`. Code đánh mã `S01`, `b1`, `b1.m1` tăng dần trong cả truyện, điền lời nguyên văn, tính `neededFor` từ `uses`, và điền `quotes` bằng lời của tối đa ba beat đầu tiên cần tới món đó.
5. Test với truyện ngắn tự đặt, gồm: xuống dòng kiểu Windows, đoạn không cách nhau bằng dòng trống, ngoặc kép không đóng. Ghép mọi `quote` lại phải ra đúng các đoạn của truyện.

**Không viết `block.ts`, `role.ts` và `exam/`:** máy chính làm phần đó.

**Được sửa:** `blocks/story.facts/`, `tests/story-facts.test.ts`.

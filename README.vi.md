<p align="center"><img src="docs/readme/banner.webp" alt="Reelblocks: đưa truyện vào, nhận phim truyện tranh động" width="100%"></p>
<p align="center"><sub>Cảnh thật trong một phim làm bằng Reelblocks.</sub></p>

<p align="center"><b>Biến truyện chữ thành phim truyện tranh động có giọng đọc, do một đạo diễn AI biết tự xem lại cảnh mình dựng.</b></p>

<p align="center"><a href="README.md">English</a></p>

---

Reelblocks không sinh video bằng AI. **Đạo diễn AI** làm việc trên một sân khấu thật: chọn nhân vật, dáng, khuôn mặt từ kho tranh PSD nhiều lớp, xếp chỗ, di chuyển máy quay, thêm hiệu ứng và tiếng động, **nhìn khung hình đã vẽ ra** rồi sửa chỗ sai. Sau đó máy vẽ thông thường xuất phim.

- 🎭 **Nhân vật không đổi mặt.** Đó là tranh vẽ sẵn, và cả loạt phim giữ nguyên dàn nhân vật.
- 👀 **Đạo diễn biết nhìn.** Nó xem khung hình thật của từng cảnh và sửa trước khi xuất phim.
- ✏️ **Sửa được từng cảnh.** Bấm vào cảnh, nói chỗ chưa ổn, chỉ chỗ bạn góp ý được làm lại.
- 💬 **Bong bóng thoại chạy theo giọng đọc.** Không cần model viết.
- 💾 **Không trả tiền hai lần.** Kết quả nào cũng được lưu. Dừng giữa chừng thì chạy lại lệnh là đi tiếp.

## Cách hoạt động

<p align="center"><img src="docs/readme/how-it-works.svg" alt="Sơ đồ: đọc truyện, chọn tranh, đọc giọng, dựng cảnh, xuất phim" width="100%"></p>

1. **Read** đọc truyện, chia cảnh và ghi những điều phải thấy.
2. **Cast** tìm tranh trong kho theo nghĩa.
3. **Voice** đọc từng câu và chốt thời lượng.
4. **Direct** dựng từng cảnh, tự xem khung hình rồi sửa.
5. **Render** xuất phim. Bạn góp ý cảnh nào thì cảnh đó quay lại đạo diễn.

Ô viền vàng do model làm, ô viền xanh là code thường.

## Cài đặt

Cần Git, Node từ 22.18, Python 3.12, và `ffmpeg` kèm `ffprobe` trong PATH.

```sh
git clone https://github.com/khoatuan2006-eng/reelblocks.git
cd reelblocks
npm ci
python -m pip install -r requirements.txt
npm run check
npm test
```

Test không cần kho tranh hay khóa API.

## Làm phim

> [!IMPORTANT]
> **Repo không kèm tranh.** Bạn cần kho PSD nhiều lớp mà mình có quyền dùng. Bộ đọc nhận nhân vật có nhóm dáng `动作…` và nhóm mặt `…表情…`.

1. Chép `config/paths.example.json` thành `config/paths.local.json` rồi sửa đường dẫn.
2. Chuẩn bị kho. Lệnh cuối nhờ model tả từng bức tranh để sau này tìm được theo nghĩa. Ở đây là Gemini, khóa đặt trong biến `GEMINI_API_KEY`:

   ```sh
   npm run library -- model
   npm run library -- index
   npm run library -- cards --usd=0.5
   ```

3. Làm phim:

   ```sh
   npm run film -- truyen.txt --voice=edge.vi-VN-HoaiMyNeural --series="Loạt phim" --claude=claude-sonnet-5-6
   ```

Không ghi `--usd`, `--claude`, `--agy` hay `--ide` thì không model nào được gọi. Đủ các lệnh nằm trong [AGENTS.md](AGENTS.md), thiết kế nằm trong [BLUEPRINT.md](BLUEPRINT.md).

## Cần biết

- Dự án đang ở giai đoạn đầu, lệnh và định dạng có thể còn đổi.
- Hiện hợp nhất với truyện tiếng Việt.
- Giọng đọc đi qua các thư viện Edge và CapCut không chính thức. Xem điều khoản trước khi dùng để kiếm tiền.
- Bạn tự chịu trách nhiệm về quyền dùng truyện, tranh, âm thanh và giọng đọc.

Nếu thấy hữu ích, một ⭐ sẽ giúp nhiều người biết tới dự án hơn.

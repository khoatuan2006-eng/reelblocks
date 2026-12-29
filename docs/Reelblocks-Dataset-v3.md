# Reelblocks Dataset v3 · kho vector và đề xuất huấn luyện

Mã chạy lại, dữ liệu và ảnh nằm ở `data/dataset-v3` (không commit). Cách chạy: `data/dataset-v3/README.md`.

**Chưa mẫu nào được người duyệt. Quyền sử dụng chưa xác minh (`rights: unknown`). Chưa training. Chưa dùng API trả phí, chưa đưa dữ liệu ra ngoài máy.**

## Kết luận

- Dataset-v2 có lỗi hình học ở một phần đáng kể số mẫu. Không dùng để train.
- v3 đọc lại toàn kho và đối chiếu được với ảnh PSD do Adobe vẽ.
- Đủ mẫu để tiếp tục tiền huấn luyện trên vector. **Chưa đủ nhãn để finetune**: phần lớn đồ vật đã xác minh còn chờ mô tả.
- Vector của kho dài. Đa số hình vượt 4.096 token. Đây là rào cản lớn nhất đối với một model nhỏ chạy CPU.

## Kiểm tra lại v2

Đọc lại 2.026 mẫu của v2 từ FLA gốc và so pixel.

| Chỉ số | Kết quả |
|---|---:|
| Lệch trên 5% / 10% / 25% | 514 / 329 / 218 mẫu |
| Lệch trung vị | 1,46% |
| Mẫu bị nhân ma trận group hai lần | 382 (274 trong đó lệch trên 10%) |
| Bản gần trùng | 38 |
| Validation gần trùng với train | 12 / 267 |
| Test gần trùng với train | 23 / 233 |
| Trong 1.432 mẫu có PSD đối chứng, lệch dưới 10%: v2 / bản đọc lại | 1.167 / 1.331 |

Nguyên nhân chính: XFL đã đẩy ma trận của `DOMGroup` vào từng shape bên trong, v2 áp thêm một lần nữa nên các bộ phận bị văng ra. PNG của v2 dựng từ chính chương trình của nó nên không phát hiện được.

## Cách v3 đọc FLA

| Điểm | Quy tắc | Căn cứ |
|---|---|---|
| Ma trận | Chỉ áp ma trận của shape và instance, không áp ma trận group | So với PSD trên 60 cặp: lệch trung vị 51% khi bỏ ma trận shape, 8% khi đúng |
| Độ dày nét | Không nhân theo ma trận shape, có nhân theo instance | So 120 cặp có và không nhân: 7,49% so với 7,01% |
| Đầu nét, góc nét | Giữ `square`, `none`, `miter`, `bevel` | Thiếu thì mắt, lông mày bị bo tròn |
| Gradient không kích thước | Tô màu điểm cuối | Bỏ qua thì mất cả vùng tô |
| Tên file trong FLA | Sửa tên CP437 về UTF-8 | Tên symbol tiếng Trung không tra được |
| Bitmap, chữ, mask, filter, blend | Loại mẫu, ghi lý do | Chưa biểu diễn được |

Bộ ghép ảnh so với PSD bỏ qua file nhân vật. Có 3.786 mẫu so được với PSD: 2.570 lệch dưới 5%, 2.848 dưới 10%, 2.990 dưới 25%. Mẫu `verified` nghĩa là lệch dưới 10% và cùng tỷ lệ khung. Đây là bằng chứng máy, không thay người duyệt. Ngược lại, lệch cao chưa chắc là lỗi: nhiều ca chỉ vì PSD vẽ tư thế khác.

## Kết quả

6.627 file FLA, 8.068 mẫu giữ lại. Train 6.732, validation 711, test 625. Người duyệt: 0.

| Loại | Số mẫu |
|---|---:|
| complete_object | 3.168 |
| character_part | 2.761 |
| background | 1.095 |
| object_part | 354 |
| invalid | 281 |
| primitive | 279 |
| decoration | 105 |
| character | 25 |

| Mức dùng được, tối đa 4.096 token | Tổng | Train / val / test |
|---|---:|---|
| Đồ vật hoàn chỉnh, ảnh PSD xác nhận (ứng viên finetune) | 1.383 | 1.110 / 148 / 125 |
| Trong đó đã có mô tả | 133 | 113 / 5 / 15 |
| Tiền huấn luyện vector | 2.810 | 2.394 / 239 / 177 |

Ở ngưỡng 8.192 token: 1.979 ứng viên finetune và 5.453 mẫu tiền huấn luyện.

Loại chủ yếu: trùng y hệt 55.588, gần trùng 3.643, có bitmap 3.148, trùng hình khác màu 2.004, quá dài 1.155, quá đơn giản 893, có chữ 200. Chi tiết trong `excluded.jsonl`.

Ảnh để xem, trong `data/dataset-v3`: `reports/compare-random-verified.png` (PSD gốc cạnh bản tái dựng), `reports/best.png`, `reports/worst-against-psd.png`, `reports/category-*.png`, `preview.png`.

## Định dạng RV3 và token

Đo bằng tokenizer thật của `Qwen/Qwen2.5-Coder-1.5B-Instruct`. Tokenizer này tách mỗi chữ số thành một token, nên số chiếm phần lớn độ dài.

Cùng 6.306 hình không có gradient:

| Định dạng | Tổng token | Trung vị | P95 | Trên 4.096 |
|---|---:|---:|---:|---:|
| Drawing JSON | 65,1 triệu | 7.190 | 36.821 | 68,6% |
| Program v2 | 45,4 triệu | 5.222 | 25.071 | 60,9% |
| SVG rút gọn | 42,5 triệu | 5.044 | 22.499 | 59,3% |
| **RV3** | **41,1 triệu** | **4.771** | **22.344** | **56,9%** |

RV3 ít hơn Drawing JSON 36,8% và ít hơn program v2 9,5%. So với SVG rút gọn chỉ ít hơn 3,4%: phần lớn độ dài nằm ở con số.

Trên toàn bộ 8.068 mẫu RV3: tổng 57,1 triệu, trung bình 7.081, trung vị 5.282, P90 15.915, P95 23.179, P99 34.156, lớn nhất 39.194. Trên 2.048 / 4.096 / 8.192 token: 78,3% / 61,3% / 27,7%. Bảng theo tập và theo loại: `reports/tokens.md`.

Ba quyết định của v3:

- **Lưới 512.** Đo khứ hồi trên 150 mẫu, pixel lệch trung vị / p99: lưới 256 là 4,4% / 18,5%, lưới 512 là 1,5% / 4,8%, lưới 1024 là 0,3% / 1,9%. Lưới 1024 dài hơn khoảng 20%.
- **Gộp đoạn, sai số 0,5 đơn vị lưới.** Trên 200 mẫu bớt 33,4% token. Pixel lệch trung vị đi từ 1,32% lên 1,47%, p99 từ 8,0% lên 8,4%.
- **Giữ nguyên từ vựng.** Nếu mỗi số là một token thì độ dài giảm khoảng một nửa. Con số này mới là tính toán. Muốn làm phải thêm token, học embedding mới và kiểm tra xuất GGUF. Chỉ nên thử sau khi có mô hình nền chạy được.

`Drawing` của Reelblocks không chứa được gradient, alpha, đầu nét vuông và path trên 4.096 ký tự. Trong 8.068 mẫu, 5.113 chuyển được (đồ vật hoàn chỉnh: 2.126 / 3.168).

## Gán nhãn

Tên và mô tả hiện có lấy từ thẻ `asset.describe` đã khớp đúng layer. Tên tiếng Trung lấy từ tên file, chỉ để tham khảo. Loại, màu, độ dày nét do code đo. Mỗi trường ghi nguồn trong `label_source`. Không sinh mô tả từ tên file hay từ mẫu khác.

Phần còn thiếu nằm trong `to_caption.jsonl`. Notebook `kaggle/caption.ipynb` dùng `Qwen/Qwen3.5-4B` 4-bit, **chưa chạy lần nào**. Tải ảnh lên Kaggle là đưa hình dẫn xuất từ kho ra ngoài máy, cần bạn quyết. Sau khi có nhãn, đối chiếu 50 mẫu đầu với ảnh trước khi chạy hết.

Phân loại là luật trong code. Sinh vật và nhân vật đồ chơi có thể nằm trong `complete_object`. Nhiều món xếp cạnh nhau bị gắn `invalid`, đôi khi một món đơn cũng bị gắn nhầm.

## Chia tập

Các mẫu cùng gốc tên file, hoặc dùng chung một hình phức tạp, ở cùng một tập. Tập của mỗi nhóm lấy từ mã băm của nhóm, mục tiêu 80/10/10. Nhóm trên 100 mẫu luôn vào train. Mẫu validation hoặc test gần trùng train bị loại.

## Đọc năm bài báo

| Bài | Ý dùng được | Giới hạn với bài toán này |
|---|---|---|
| [DeepSVG](https://arxiv.org/abs/2007.11301) | Cấu trúc phân cấp hình, lượng tử hóa tọa độ (8 bit, khung 256) | Lưới 256 làm mất chi tiết của kho |
| [IconShop](https://arxiv.org/abs/2304.14400) | Học chuỗi lệnh giải mã được | Lọc ở 512 token. Trung vị của kho gấp nhiều lần |
| [StarVector](https://arxiv.org/abs/2312.11556) | Sinh mã SVG bằng model ngôn ngữ mã nguồn | Dùng ngữ cảnh 8k đến 16k token |
| [OmniSVG](https://arxiv.org/abs/2504.06263) | Gộp cặp tọa độ và màu thành token riêng | Cần thêm từ vựng và dữ liệu lớn hơn nhiều |
| [HiVG](https://arxiv.org/abs/2604.05072) | Tọa độ tương đối, gộp đoạn. Bài báo giảm 62,7–63,8% so với chuỗi thô trên Qwen | Phần lớn lợi ích đến từ từ vựng mới |

RV3 áp dụng phần không cần đổi từ vựng: tọa độ tương đối, bảng màu, gộp đoạn.

## Đề xuất huấn luyện

### Model

| Model | Vai trò | Lý do |
|---|---|---|
| [Qwen2.5-Coder-1.5B](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct) | Chính | Apache-2.0, có bản base để tiền huấn luyện, ngữ cảnh 32k, transformer thông thường |
| [Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B) | Đối thủ sau này | Apache-2.0. Kiến trúc lai, chưa kiểm tra đường QLoRA và GGUF, chưa đo tokenizer |

Không chọn Qwen2.5-VL-3B để sinh vector: giấy phép hạn chế hơn và phần thị giác không cần cho caption → vector.

### Hai thí nghiệm và mốc so sánh

| | Cách làm | Dữ liệu |
|---|---|---|
| B0 | Model chưa train, prompt mô tả RV3 kèm 2 ví dụ | không |
| B1 | Trả hình trong train có mô tả gần nhất | finetune train |
| A | Finetune thẳng caption → RV3 từ bản Instruct | `finetune/train.jsonl` |
| B | Tiền huấn luyện vector trên bản base, rồi finetune như A | `pretrain/train.jsonl`, rồi `finetune/train.jsonl` |

B1 cần thiết: model phải hơn việc chép lại một hình có sẵn.

Chấm trên cùng bộ mô tả test: tỷ lệ giải mã được, tỷ lệ vẽ ra hình, tỷ lệ kết thúc trong giới hạn, khoảng cách ảnh tới hình gần nhất trong train (phát hiện học thuộc), token mỗi hình. Chất lượng và phong cách do bạn chấm mù trên khoảng 50 mô tả. Không đưa phép chấm thẩm mỹ vào code.

Chỉ chạy A khi có ít nhất khoảng 1.000 đồ vật đã xác minh **và đã duyệt nhãn**.

### Cấu hình khởi đầu

QLoRA 4-bit (NF4), LoRA r=16, α=32, gradient checkpointing, ngữ cảnh 4.096, batch 1–2, tích lũy 8, learning rate 2e-4. Không lật hoặc đổi màu để nhân mẫu trong file dữ liệu. Chạy thử 50 bước trên T4, ghi VRAM đỉnh và token/giây, rồi mới đặt số epoch.

### Ước tính tài nguyên

**Đây là giả định, chưa đo.**

| Việc | Token train | Giả định | Ước tính |
|---|---:|---|---|
| Tiền huấn luyện, 3 epoch | 4,8 triệu × 3 | 500–1.500 token/giây trên T4 | 3–8 giờ |
| Finetune, 8 epoch | 2,2 triệu × 8 | như trên | 3–10 giờ |
| VRAM khi train | | 1,5B 4-bit, ngữ cảnh 4.096 | 4–8 GB trên T4 16 GB |
| Sinh một hình trên i5-8250U | khoảng 3.000 token | GGUF Q4_K_M, 5–10 token/giây | 5–10 phút |
| RAM khi sinh | | | khoảng 2 GB |

Nếu dùng ngữ cảnh 8.192 thì tập tiền huấn luyện lên 17,5 triệu token train, thời gian tăng khoảng 3,7 lần.

### Xuất và chạy

Gộp LoRA vào trọng số fp16, chuyển bằng `convert_hf_to_gguf.py`, lượng tử `Q4_K_M`, chạy llama.cpp. Nên viết grammar GBNF cho RV3 để model không sinh dòng sai cú pháp. So chất lượng trước và sau lượng tử trên cùng bộ test, vì sai một chữ số làm lệch cả đoạn đường tương đối phía sau.

## Việc còn lại

1. Gán nhãn `to_caption.jsonl` và duyệt trên `review.html` (đã thử lọc và nút duyệt; khung xem thử không tải được ảnh nên cần mở bằng trình duyệt thường để kiểm tra phần ảnh).
2. Xác minh quyền sử dụng kho.
3. Viết bộ đóng RV3 ngược lại thành FLA. Cây bộ phận, ma trận và pivot đã lưu trong `parts`, nhưng **chưa kiểm chứng đóng gói hay làm hoạt ảnh**.
4. Ghép ảnh cho file nhân vật.
5. Giảm độ dài tiếp: tách hình lớn theo bộ phận, hoặc thử token cho số.

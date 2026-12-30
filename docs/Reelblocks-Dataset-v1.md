# Reelblocks Dataset v1 · Từ mô tả tiếng Việt đến đồ vật vector

Mục tiêu của asset.generate là tạo đồ vật có thể sửa bằng code, giữ được màu, nét và thứ tự vẽ. Thử nghiệm đầu tiên chỉ xử lý symbol đơn giản một lớp. Câu hỏi cần kiểm chứng là liệu model nhỏ có thể vẽ đồ vật mới theo phong cách kho với ít token hơn cách xuất Drawing trực tiếp.

## Dữ liệu đã kiểm kê

Từ 6.642 đường dẫn FLA trong đợt kiểm kê, 6.618 file hợp lệ ngoài nhóm tham chiếu. Đơn vị lấy mẫu là một hình học symbol theo mã băm của bộ kiểm kê. Một file có thể đóng góp nhiều symbol. Hai biến thể màu cùng hình học có thể bị gộp, vì vậy giữ danh sách aliases để truy ngược.

| Tập ứng viên | Train | Validation | Test | Tổng |
|---|---:|---:|---:|---:|
| Danh mục hình học | 4.018 | 502 | 502 | 5.022 |
| Có thẻ mô tả khớp | 126 | 16 | 16 | 158 |
| Giải mã và dựng được | 110 | 13 | 13 | 136 |

21 mẫu vượt giới hạn 4.096 ký tự cho một path của Drawing, một mẫu dùng kiểu tô chưa hỗ trợ. Giữ chúng trong review.csv và nhật ký lỗi. Khi xử lý lại, ưu tiên tách ở biên các vùng độc lập, kiểm tra lỗ rỗng và nét nối trước khi chấp nhận. Không cắt chuỗi giữa đường cong.

**Chưa có mẫu nào được duyệt để train.** 136 mẫu đủ để thử pipeline. Với 13 mẫu test, chỉ một lỗi đã thay đổi tỷ lệ gần 7,7 điểm phần trăm. Chưa thể kết luận về khả năng khái quát.

## Năm bài báo và lựa chọn kỹ thuật

| Bài đọc | Điều áp dụng cho kho | Cách kiểm chứng |
|---|---|---|
| [DeepSVG](https://arxiv.org/abs/2007.11301), mô hình phân cấp và phụ lục B | Tách hình thành các path có lệnh bên trong. Giữ hướng biên của vùng tô và thứ tự chồng hình. Dùng lưới 1.024 để bảo toàn chi tiết nhỏ. | So sánh lưới 256, 512, 1.024 trên cùng một tập validation, đếm lỗ bị lấp và nét bị mất. |
| [IconShop](https://arxiv.org/abs/2304.14400), mục 3 | Học chuỗi lệnh giải mã được. Giữ Q vì dữ liệu Flash dùng đường bậc hai. Giữ màu và nét. Ngưỡng 512 token của bài có thể loại nhiều đồ vật phức tạp. | Thống kê phân vị độ dài và tỷ lệ giữ được theo nhóm đồ vật trước khi chọn context. |
| [StarVector](https://arxiv.org/abs/2312.11556), mục 3 và đánh giá | Liên kết mô tả, ảnh và mã bằng ID. Ghi nguồn caption tự động. Ảnh render dùng để kiểm tra. | Đối chiếu độc lập với ảnh gốc, đo trên tiền cảnh để nền trống không che lỗi. |
| [OmniSVG](https://arxiv.org/abs/2504.06263), mục 3–4 | Dùng chỉ số bảng màu cho vùng tô. Giữ nét riêng để sửa độ dày. Tránh làm phẳng cây symbol trong bản nguồn. | Thử ghép cặp tọa độ thành token và đo tỷ lệ cặp hiếm trước khi mở rộng từ vựng. |
| [HiVG](https://arxiv.org/abs/2604.05072), mục 3 và phụ lục | Điểm đầu tuyệt đối, các đoạn sau dùng độ dịch chuyển. Có thể học dần từ đoạn đến đường rồi đến toàn hình. | Học phép gộp lệnh và tham số chỉ trên train. So sánh với tokenizer gốc ở cùng ngân sách huấn luyện. |

Các phép so sánh trong cột cuối là kế hoạch thí nghiệm. V1 chưa huấn luyện tokenizer hoặc model.

## Hợp đồng dữ liệu

- manifest.jsonl lưu id hình học, archive tương đối, sha256 file, xml, aliases, segments, stage, group, split, rights, review. label có thể rỗng. Khi có nhãn, lưu card, name, description, source, layer và style. Nguồn mô tả là asset.describe. FLA gốc ở kho nội bộ.
- pilot.jsonl chứa cả program, drawing và tên file SVG, PNG trong renders. Đây là bản kiểm toán. PNG dựng từ chính program nên không dùng làm bằng chứng về độ giống bản gốc.
- train.jsonl, validation.jsonl và test.jsonl là các tập ứng viên. Đầu vào duy nhất cho bài toán sinh có điều kiện là caption_vi. Đích là program. Không cho model xem tên file, ID, style trích từ đáp án, ảnh đích hoặc mã Drawing.
- review.csv dùng để đối chiếu caption, hình, quyền sử dụng và lỗi theo id. Khi xuất bản huấn luyện, nối kết quả duyệt theo id, chỉ lấy rights=cleared và review=approved. Bước duyệt và xuất bản này chưa tự động hóa. Tệp ứng viên luôn mặc định unknown và pending.

### Mã vẽ

Ví dụ minh họa cú pháp của một hình tam giác.

```json
[1024,1024,["#ee8352"],[[0,0,"M20 20L984 0L-492 984Z"]]]
```

Thứ tự là chiều rộng, chiều cao, bảng màu, danh sách phần vẽ. Mỗi phần gồm chỉ số màu từ 0, độ dày và chuỗi lệnh. Độ dày 0 là tô kín, số dương chia 10 là độ dày nét. M đặt điểm tuyệt đối, L dùng độ dời, Q gồm hai cặp độ dời của điểm điều khiển và điểm cuối cùng tính từ điểm đầu đoạn, Z đóng biên. Đây là cú pháp riêng, cần giải mã trước khi đưa vào SVG.

Chuẩn hóa cả điểm điều khiển với cùng hệ số hai trục, cạnh dài 984 cộng lề 20 mỗi phía, làm tròn tọa độ. Bộ giải mã tạo một layer art. Phép so sánh khứ hồi kiểm tra Drawing sau chuẩn hóa. Tọa độ gốc, cấu trúc layer và pivot phải truy lại từ FLA.

Trên 136 mẫu, tổng JSON UTF-8 bỏ khoảng trắng của Drawing là 442.077 byte, bản mảng lệnh đầu tiên 487.888 byte, bản chuỗi 342.824 byte. Giảm 22,45% so với Drawing. Khi chọn model, đo số token thật của từng đích, báo cáo trung vị, p95 và tỷ lệ vượt ngữ cảnh. Nếu chi phí CPU hoặc số token tăng, giữ Drawing làm phương án đối chứng.

## Chia tập và chống học thuộc

Gom nguồn theo thư mục và tên bỏ hậu tố thời gian, nối các nguồn dùng chung mã hình học, rồi chia 2.693 nhóm liên thông theo mục tiêu 80/10/10. Cân bằng nhóm có nhãn trước. Khóa split theo manifest hiện tại khi bổ sung nhãn. Nếu nguồn mới nối hai tập, cách ly để kiểm tra trước khi phát hành phiên bản mới.

Đã kiểm tra nhóm và bí danh nguồn không xuyên tập, 136 PNG khác nhau theo hash, SHA-256 của SVG và PNG khớp tên file, giải mã lại khớp Drawing. Cần rà gần trùng bằng ảnh alpha đã căn giữa, cả bản lật và đổi màu. Duyệt thủ công các cặp gần nhất giữa các tập. Thư viện truy hồi lúc đánh giá chỉ được lập từ train.

## Lộ trình thực nghiệm

1. Rà 136 mẫu với ảnh gốc ở cùng tỷ lệ. Kiểm tra biên, vùng trong suốt, thứ tự che khuất, màu, nét, tên và mô tả. Lưu lý do sửa. Thêm ảnh gốc độc lập để đo IoU mặt nạ, sai lệch màu vùng giao và độ lệch biên. Không dùng điểm pixel để chấm một thiết kế mới có nhiều đáp án đúng.
2. Mở rộng chuyển đổi từ 2.976 ứng viên có tối đa 500 đoạn. 4.864 mục chưa có nhãn chỉ dùng học cấu trúc sau chuyển đổi và duyệt. Không gán mô tả suy đoán từ tên symbol. Ưu tiên bổ sung nhãn cho nhóm ít nguồn và nhiều kiểu hình.
3. Thử học tiếp chuỗi vector trên train đã duyệt rồi tinh chỉnh mô tả → program. So sánh với tinh chỉnh trực tiếp và block hiện tại. Cố định prompt, ngân sách, seed và số lần thử. Lưu checkpoint có thể chạy tiếp trên Colab hoặc Kaggle riêng tư khi quyền cho phép. Không đưa kho FLA thô lên dịch vụ.
4. Đo tỷ lệ giải mã, qua schema và render ngay lần đầu, token, thời gian CPU, RAM, mức giống mẫu train gần nhất. Cho hai người chấm ẩn danh theo đúng yêu cầu, phong cách và khả năng chỉnh sửa. Đĩa cá, xe kem và robot đã dùng khi phát triển nên đánh giá riêng. Chỉ mở test sau khi chốt cấu hình.
5. Với xe kem, phiên bản nhiều lớp cần thêm symbol_id, parent_id, z_order, transform, pivot và vai trò bộ phận. Kiểm thử quay từng bánh và mở mái mà thân xe đứng yên. Không suy ra pivot từ tâm hộp bao khi chưa xác minh.

## Tái tạo trong Reelblocks

Chạy từ gốc dự án trên Windows với thư viện nguồn, config/paths.local.json, data/fla-audit, snapshot cards.json nội bộ và các dependency của dự án. ZIP chỉ chứa dữ liệu dẫn xuất và mã, không kèm snapshot đường dẫn máy hoặc kho nguồn. Sao lưu kết quả duyệt riêng vì finalize.py tạo mới review.csv.

```powershell
python data/dataset-v1/manifest.py
python data/dataset-v1/pilot.py
node data/dataset-v1/render.mts
python data/dataset-v1/finalize.py
```

stats.json ghi số đếm sau khi chạy. preview.png là 12 mẫu dựng lại. rejected.jsonl ghi lỗi chuyển đổi và failed.jsonl ghi lỗi schema hoặc render.

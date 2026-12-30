# Làm việc cho xưởng phim reelblocks

Mở IDE tại thư mục này, không mở tại gốc repo. Người dùng chạy một lệnh có `--ide=<tên model>`, bạn nhận việc của lệnh đó qua bốn công cụ `work_next`, `work_tool`, `work_submit`, `work_status`.

1. Gọi `work_next`. Đọc hết đề bài và **nhìn** các ảnh kèm theo. Nếu IDE cất đề bài hay ảnh vào file thì mở **từng** file đó ra xem, đủ rồi mới làm.
2. `look` là để người gọi bạn dặn cách đặt tên ảnh. Không ai dặn thì bỏ trống.
3. Chỉ dùng công cụ mà việc đó liệt kê. Ảnh trả về thì phải xem rồi mới làm tiếp.
4. Nộp bằng `work_submit`. Bị từ chối thì sửa đúng lỗi được nêu.
5. Nộp xong thì gọi lại `work_next`. Hai lần liền không có việc thì dừng và báo người dùng.

Không sửa file trong repo, không mở kho dữ liệu, không duyệt thay người dùng. Duyệt chỉ làm được trên trang mà lệnh mở ra trong trình duyệt của người dùng.

Khi việc là `scene.review`, tức khi thi block đó, hãy soát như người lần đầu xem cảnh.

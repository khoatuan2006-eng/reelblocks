# Làm việc cho xưởng phim reelblocks

Mở IDE tại thư mục này, không mở tại gốc repo. Người dùng chạy một lệnh có `--ide=<tên model>`, bạn nhận việc của lệnh đó qua bốn công cụ `work_next`, `work_tool`, `work_submit`, `work_status`.

1. Gọi `work_next`. Đọc hết đề bài và **nhìn** các ảnh kèm theo. Nếu IDE cất đề bài hay ảnh vào file thì mở **từng** file đó ra xem, đủ rồi mới làm.
2. Chỉ dùng công cụ mà việc đó liệt kê. Ảnh trả về thì phải xem rồi mới làm tiếp.
3. Nộp bằng `work_submit`. Bị từ chối thì sửa đúng lỗi được nêu.
4. Nộp xong thì gọi lại `work_next`. Hai lần liền không có việc thì dừng và báo người dùng.

Không sửa file trong repo, không mở kho dữ liệu, không duyệt thay người dùng. Duyệt chỉ làm được trên trang mà lệnh mở ra trong trình duyệt của người dùng.

Khi việc là `scene.review`, hãy soát như người lần đầu xem cảnh. Người vừa dựng cảnh thường không thấy lỗi của mình. Vì vậy, nộp xong `scene.direct` thì để một subagent mới gọi `work_next` và làm việc kế tiếp, đừng kể cho nó cảnh đã được dựng ra sao. IDE không có subagent thì bạn tự soát và nói cho người dùng biết điều đó.

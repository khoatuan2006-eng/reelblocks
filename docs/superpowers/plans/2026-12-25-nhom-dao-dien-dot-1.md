# Nhóm đạo diễn, đợt 1

**Mục tiêu:** hai block của đạo diễn chính chạy được một mình, chưa nối vào phim.

**Thiết kế:** [2026-12-25-nhom-dao-dien-design.md](../specs/2026-12-25-nhom-dao-dien-design.md)

## Ràng buộc

- Chỉ làm trong `D:/reelblocks-director`. Không sửa `packages/core`, `packages/engine`, `scene.direct`, `scene-plan.ts` hay file flow.
- Block không import chéo nhau. Không gọi model trả phí. Không kiểm thẩm mỹ bằng code.
- Đạo diễn chọn hình theo số, không thấy tên.

## Việc

- [x] **1. Hợp đồng** `packages/contracts/scene-board.ts`: `SceneBoard@1`, `DirectorNotes@1`, `wordsOf(quote)`, `boardFrames(cuts, pack)` trả số khung và lời nghe của từng cut. Test: tổng khung luôn bằng khung của beat; lời nghe bắt đầu đúng ở từ được chọn; quãng nghỉ trước dấu ngoặc mở.
- [x] **2. `scene.board`**: `rules.ts` (lỗi khách quan, ai đứng đâu ở cut nào, máy quay cho ảnh phác), `bench.ts` (công cụ), `role.ts`, `block.ts`. Test: đi trọn một việc với agent giả; mỗi lỗi được nêu tên; vật đang cầm đi theo người; chưa xem ảnh phác thì chưa nộp được; hết hai vòng thì khóa; sửa tiếp từ bản bị trả lại.
- [x] **3. `scene.watch`**: `block.ts`. Test: `wrong` thì trả về `scene`, chỉ có `better` thì không trả; không có cut đó thì bị từ chối; đề bài không lộ kế hoạch.
- [x] **4. Đề thi, `config/models.json`, phiếu bản vẽ.** Đề thi được thử bằng bài đúng và bài sai, không cần model.
- [x] **5. `npm run check` và đủ bộ test**, rồi commit.

## Trường hợp dễ sai, phải có test

- Nhiều cut trong một beat ngắn, có cut không còn khung nào.
- Nhân vật đứng ngoài hình lúc đầu rồi mới bước vào.
- Cut không nhìn vào ai, chỉ có nơi chốn.
- Đổi bố trí sau khi đã có cut, làm mất một tên mà cut đang nhắc.
- `watch` và `review` cùng trả lại, và `review` lấy lại bản cũ: thử bằng flow nhỏ với block giả.

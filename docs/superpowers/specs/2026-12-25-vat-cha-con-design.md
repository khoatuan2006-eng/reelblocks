# Vật cha, vật con: chỗ gắn có tên

Người dùng duyệt ngày 2026-12-25. Nhánh `block/scene.hold`.

## Vì sao

Kiếm, bút, lá thư phải đi theo người cầm và nằm đúng chỗ từ cảnh này sang cảnh khác. Trước thay đổi này `on` chỉ dính vật vào **thân** người: người đổi dáng thì bàn tay sang chỗ khác còn vật đứng yên, và không tháo ra hay gắn lại được giữa một cut. Ở lần dựng thứ ba của "Ngọn đèn cuối phố", đạo diễn phải tháo phong thư ra đặt rời, và nó lơ lửng.

## Phải có

1. **Chỗ gắn có tên** (`tay-phai`, `lung`, `hong`…), đánh dấu một lần cho mỗi dáng, dùng lại ở mọi cut và cảnh sau.
2. **Điểm cầm** trên chính vật (`can` của thanh kiếm) đặt đúng vào chỗ gắn. Không ghi thì là giữa vật.
3. Người đổi dáng thì vật sang đúng chỗ đó ở dáng mới. Dáng chưa đánh dấu thì cut không được ghi.
4. Gắn, tháo, đổi chỗ, đổi người cầm ở bất kỳ lúc nào trong cut. Lúc tháo, vật ở nguyên chỗ rồi mới đi. Cỡ thật của vật không đổi khi đổi tay.
5. Vật ở chỗ gắn nằm ngay trước hoặc ngay sau người cầm (`behind`).
6. Cảnh sau biết ai đang cầm gì ở chỗ nào, và các chỗ đã đánh dấu.

**Không làm:** AI đánh dấu sẵn cả kho; luồn vật giữa các ngón tay (dáng là một hình phẳng); tay FLA.

## Các cách đã xét

| Cách | Được | Mất |
|---|---|---|
| **Đạo diễn đánh dấu mỗi dáng một lần (chọn)** | Chỉ tốn công cho dáng được dùng | Mỗi dáng mới thêm một lần gọi công cụ |
| AI đánh dấu cả kho trước | Đạo diễn không phải làm gì | Hàng chục nghìn hình. Thêm sau được, vì chỉ cần đổ vào cùng danh sách |
| Chỉ thêm tháo và gắn lại | Ít code | Đổi dáng thì vật vẫn lơ lửng |

## Dữ liệu

- `Mark = { what, picture, spot, x, y, tilt }`: một chỗ trên một hình của một tài nguyên, theo điểm ảnh của canvas tài nguyên đó. `tilt` là hướng của chỗ đó, 0 là thẳng đứng. Vật cũng có `Mark`: điểm cầm của nó.
- `ScenePlan@2`, `SceneState@2` thêm `marks`. `Film` của bộ dựng thêm `marks`.
- `Thing` thêm `spot`, `grip` (mặc định null) và `behind` (mặc định false). Có `spot` thì `x`, `y` là độ lệch khỏi chỗ gắn, `tilt` tính từ hướng của chỗ gắn, `size` là cỡ của vật lúc người cầm ở cỡ đầu cut.
- `Step` thêm `on`, `spot`, `behind`. `on: null` là tháo, phải kèm `x`, `y`, `tilt` là nơi nó dừng. `on: tên` phải kèm `spot`. Chỉ ghi `spot` là đổi chỗ trên cùng người.
- `on` không kèm `spot` giữ nghĩa cũ: dính vào thân tại nơi nó đang nằm, dùng cho vết thương và đồ mặc. Vật nằm trên một vật đang ở chỗ gắn thì cũng phải có `spot`.

## Các bước làm

1. **Bộ dựng** (`packages/contracts/scene-plan.ts`, `packages/engine/stage.ts`, `draw.ts`, `film.ts`, `frames.ts`; thi ở `tests/hold.test.ts`): theo tay qua các dáng, tháo không giật, gắn lại, đổi người cầm, giữ cỡ, trước và sau người, che cả vật đang cầm.
2. **Bàn đạo diễn** (`blocks/scene.direct/`): công cụ `cast.mark`, vẽ một hình có thước bằng `cast.spots`; từ chối dáng chưa đánh dấu, tháo thiếu nơi dừng, vòng tròn; chụp khung ở lúc đổi tay.
3. **Nhớ sang cảnh sau**: `standing`, số đo giữa hai cut, `SceneState.marks`, lời dặn đạo diễn.
4. `BLUEPRINT.md` 7, 9.2, 19.10; `scene.direct` lên bản 6; dựng thử một cảnh cầm kiếm bằng tranh thật và xem bằng mắt.

## Dễ hỏng nhất

- Người quay mặt (`mirror`) khi đang cầm: vật sang đúng tay bên kia.
- Tháo đúng lúc người đang đi: vật không nhảy.
- Vật đổi tay từ người to sang người nhỏ: cỡ thật giữ nguyên.
- Người mờ đi hay ra khỏi hình: vật đang cầm đi theo, vật đã tháo thì ở lại.
- Dáng được đổi giữa cut mà chưa đánh dấu: báo lỗi trước khi ghi, có số của dáng.

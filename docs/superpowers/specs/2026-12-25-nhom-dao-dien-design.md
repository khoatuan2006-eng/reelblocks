# Nhóm đạo diễn: đạo diễn chính và một người dựng

Trạng thái: **đã duyệt 2026-12-25. Đợt 1 đã viết, thi với Gemini Neon (Medium): `scene.board` 3/3, `scene.watch` 3/4 (BLUEPRINT 15). Đợt 2 chưa làm.** Nhánh `block/scene.direct`, thư mục riêng, không đụng các nhánh đang chạy.

## Vì sao

`scene.direct` đang vừa nghĩ nhịp và ý đồ của cả cảnh, vừa lo từng tọa độ, dáng, mặt, hiệu ứng, âm thanh. Nó không có bước phác: mỗi cut phải ghi đầy đủ ngay từ đầu, trong khi mục 9.2 của bản vẽ nói phải phác cả cảnh trước. Nó còn phải chép và tính nhiều thứ code làm được. Đo trên 5 bài gần nhất, 7–9 cut mỗi bài, chủ yếu từ một cảnh mẫu **[đo 2026-12-25]**:

- Mỗi bài ghi 6–7 mảng che `covers`, nhưng ở 4 trên 5 bài mọi mảng có cùng một hình.
- Ở một bài, cả 20 lần một vật xuất hiện lại đều giữ nguyên vị trí và cỡ.
- Đạo diễn tự nghĩ ra tỉ lệ `share` để cut rơi đúng lời, dù code biết giây của từng từ.

Người dùng muốn một đạo diễn chính điều phối, và lo rằng giao việc cho code thì thành dựng mù.

**Đạt khi:** xem hai bản của cùng một cảnh mà không biết bản nào của ai, người dùng chọn bản của nhóm.

**Coi là hỏng nếu:** có người quyết định về hình mà không nhìn hình; code chọn thay đạo diễn; đạo diễn chính chỉ đọc báo cáo; hoặc bản mới tốn hơn mà không đẹp hơn.

## Không làm

- Không chia theo chuyên môn (máy quay, dáng, hiệu ứng). Lý do ở mục 4.4 của bản vẽ vẫn đúng.
- Không chia mỗi beat một người dựng, không sửa `packages/core`.
- Không tách âm thanh. Người dựng vẫn chọn.
- Không để code lọc bớt khuôn mặt. Người dựng vẫn xem cả bảng.
- Không thêm phép kiểm thẩm mỹ vào code.

## Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **Đạo diễn chính và một người dựng cả cảnh (người dùng chọn)** | Không sửa lõi; có bước phác thật | Cảnh dài vẫn nặng cho một người dựng |
| Mỗi beat một người dựng | Mỗi người nhẹ việc hơn | Phải sửa bộ chạy vì trong nhóm không dùng được `each`; dễ lệch ở chỗ nối beat |
| Giữ một đạo diễn, chỉ bớt việc chép | Ít thay đổi nhất | Vẫn không có ai chỉ lo nhịp và ý đồ |

## Luồng của một cảnh

```
pack → board → okBoard → direct → watch  ┐
                            │  └→ review ┼→ okScene
                            └────→ render┘
```

| Node | Block | Việc |
|---|---|---|
| `board` | `scene.board`, agent, mới | Đạo diễn chính phân cảnh, xem ảnh phác |
| `okBoard` | `gate.approve` | Người dùng duyệt phân cảnh |
| `direct` | `scene.direct`, sửa | Người dựng làm cả cảnh theo phân cảnh |
| `watch` | `scene.watch`, agent, mới | Đạo diễn chính xem khung hình thật, trả lại cut yếu |
| `review` | `scene.review`, giữ nguyên | Người soát độc lập, không thấy phân cảnh |

`watch` và `review` chạy song song trên cùng khung hình. Cả hai cùng trả lại thì bộ chạy đã sẵn gộp góp ý thành một lượt sửa.

**Lỗ hổng tìm thấy khi làm đợt 1:** lượt gộp đó chỉ được đếm cho bên trả lại trước (`#return` trong `packages/core/flow.ts`). Với `watch` tối đa 1 và `review` tối đa 2, cảnh có thể bị dựng lại ba lần thay vì hai. Flow vẫn dừng và vẫn lấy bản ít lỗi nhất. Phải sửa ở máy chính trước khi nối flow ở đợt 2, và đó là chỗ duy nhất phải đụng tới lõi.

## 1. `scene.board`: phân cảnh

**Nhận:** `ScenePack`, `SceneState` của cảnh trước. **Trả:** `SceneBoard@1` và `sketch` kiểu `FrameSet`, là ảnh phác.

`SceneBoard` gồm:

- `idea`: cảnh đi từ đâu tới đâu, một hai câu.
- `places`: ở mỗi nơi chốn, ai và vật gì đứng đâu lúc đầu: tên riêng, mã, số hình, `x`, `y`, `size`, lật hay không.
- `cuts`, theo thứ tự:

| Trường | Nghĩa |
|---|---|
| `id` | `b2.1`, như hiện nay |
| `from` | Cut bắt đầu ở từ thứ mấy của beat. Cut đầu của beat luôn là 1 |
| `place` | Nơi chốn |
| `view` | `wide`, `medium`, `close`, `detail` |
| `on` | Người xem cần nhìn vào ai, vật gì |
| `tells` | Cut này kể điều gì |
| `feels` | Ai cảm thấy gì, bằng chữ, để người dựng tự tìm mặt |
| `moves` | Ai dời tới đâu khi hết cut |

**Cách làm việc:** một bàn nháp. Ghi bố trí của nơi chốn, ghi từng cut, xem bảng phác, sửa, nộp. Chưa xem bảng phác sau lần sửa cuối thì chưa nộp được, cùng cách với `owed` của `scene.direct`. Nhiều nhất hai vòng sửa.

**Ảnh phác:** vẽ bằng `frames.draw` đang có, mỗi cut một khung giữa. Code tính máy quay từ `view` và `on` **chỉ để vẽ phác**; người dựng không bị buộc theo góc đó. Mặt trong ảnh phác là mặt đầu tiên của vai và được ghi rõ là mặt tạm. Đạo diễn chính xem được các dáng, để không đòi một dáng kho không có.

**Chặn khi:** beat chưa có cut; `from` không tăng dần hoặc vượt số từ; tên, nơi chốn hay số hình không có thật; cut không đủ một khung hình.

**Ngân sách [ước]:** 20 lần gọi, 0,40 USD, 10 phút.

## 2. Cổng duyệt phân cảnh

Người dùng thấy bảng phác, kèm lời đọc và `tells` của từng cut. Duyệt thì dựng. Trả lại thì góp ý cho cả cảnh hoặc một cut, và `scene.board` sửa tiếp trên bản cũ.

Cổng này có trong giai đoạn thử. Bỏ nó sau này chỉ là sửa file flow.

Ở cổng duyệt cảnh cuối có thêm hướng trả lại "Phân cảnh lại", bên cạnh "Dựng lại cảnh" và "Chọn lại tài nguyên".

## 3. `scene.direct`: người dựng

Nhận thêm `SceneBoard` đã duyệt và ảnh phác `sketch`. Vẫn giữ bàn dựng, các công cụ, việc xem ảnh sau mỗi cut và ba vòng sửa.

- **Phải theo:** đúng danh sách cut, nơi chốn và chỗ bắt đầu của phân cảnh. Code kiểm được các điều này.
- **Được tự quyết:** góc máy chính xác, dáng, mặt, chuyển động, chữ, hiệu ứng, âm thanh, và chỉnh vị trí khi nhìn hình thấy cần.
- **Phân cảnh không dựng được** thì dùng `board.refuse` kèm lý do. Việc về đạo diễn chính, rồi qua cổng duyệt lại. Bàn dựng lúc đó mất, giống `cast.refuse` hiện nay.
- **Phân cảnh bị đổi khi đã có bài dựng:** cut không còn trong phân cảnh được bỏ khỏi bàn, các cut còn lại được giữ.

Bớt chép và tính, code không chọn gì thay người dựng:

1. **`share` bị bỏ.** Độ dài cut tính từ `from` của phân cảnh và giây đọc của từng từ.
2. **Kế thừa vị trí.** Cut mới chỉ cần ghi vật thay đổi. Phần còn lại lấy từ cuối cut trước cùng nơi chốn, cut đầu lấy từ phân cảnh. Kết quả trả về liệt kê mọi thứ được giữ. Bỏ một vật thì phải ghi rõ. Cut lưu trên bàn luôn đầy đủ, nên **sửa cut cũ không làm cut sau tự đổi**; công cụ chỉ báo chỗ không còn khớp.
3. **Mảng che khoanh một lần cho mỗi hình của nơi chốn** và có tên. Mỗi cut chọn dùng mảng nào, che ai.

`ScenePlan` và `scene.render` không đổi: `finish` vẫn trả bản đầy đủ như hiện nay.

## 4. `scene.watch`: đạo diễn chính xem hình

**Nhận:** `SceneBoard`, `SceneBrief`, `FrameSet`. **Không nhận** kế hoạch JSON hay lời giải thích của người dựng, để không tin vào lời khai. **Trả:** `DirectorNotes@1`: mỗi góp ý có cut, điều nhìn thấy, điều muốn đổi, và mức `wrong` hoặc `better`.

Nó xét điều reviewer không biết: cut có kể đúng `tells` không, cảm xúc có tới không, nhịp cỡ cảnh có như ý không. Lỗi kỹ thuật và điều phải thấy vẫn là việc của reviewer.

- Có góp ý `wrong` thì trả về người dựng, **nhiều nhất một lần** mỗi cảnh. Sau đó góp ý còn lại đi tới người dùng.
- Không trả về `scene.board`: đổi phân cảnh đã duyệt là việc của người dùng.
- Không khai `faults`. Việc chọn bản ít lỗi nhất vẫn chỉ theo reviewer.

**Ngân sách [ước]:** 4 lần gọi, 0,30 USD, 8 phút.

## Làm theo hai đợt

Nhánh `block/scene.effects` đang sửa `scene.direct`, `scene-plan.ts` và các flow, nên:

**Đợt 1, làm ngay, chủ yếu là file mới**

- `packages/contracts/scene-board.ts`: hai hợp đồng, và hàm chia khung theo `from`. Thêm một dòng ở `packages/contracts/index.ts`.
- `blocks/scene.board/`, `blocks/scene.watch/`, mỗi block có đề thi, và test với agent giả.
- Chưa nối vào flow, nên phim đang chạy không đổi.

**Đợt 2, sau khi nhánh hiệu ứng đã gộp vào `block/scene`**

- Đưa `block/scene` mới vào nhánh này.
- Sửa `scene.direct`, tăng `version`; thêm phân cảnh cho hai cảnh mẫu.
- Nối hai flow, `shelf.ts`, `config/models.json`, trang duyệt.
- Sửa `BLUEPRINT.md`: mục 4.4, 8, 9.2, 19.10 và hai phiếu mới. Sửa luôn chỗ ghi "chưa chạy với model thật" ở 19.10, vì mục 15 đã có kết quả.

Đợt 1 tạm có hai block mà bản vẽ chưa nhắc tới. Phiếu của chúng được viết ngay trong đợt 1, thêm vào cuối mục 19 để ít xung đột. **Không gộp** đợt 1 riêng vào `main`.

**Đã gộp ở `integration/all-features` (2026-12-25).** Vật ở chỗ gắn được đưa cho đạo diễn chính không kèm `x`, `y`, chỉ ghi là đang ở trên ai; chưa đổi ra tọa độ. Ảnh phác không dùng chỗ gắn. Hai block vẫn chưa nối vào phim.

**Phải khớp với nhánh `block/scene.hold`** (f8c07c0, chưa gộp; theo tin của phiên làm nhánh đó, chưa chạy thử trên bản gộp). Nhánh này thêm chỗ gắn cho vật cầm tay: `ScenePlan@2`, `SceneState@2`, bản nháp `{cuts, marks, music}`, `scene.direct@6`. Khi gộp:

- `scene.board` đọc `SceneState` của cảnh trước: ở vật có chỗ gắn, `x`, `y` là độ lệch khỏi chỗ đó, không phải tọa độ trong cảnh. Phải đổi ra tọa độ trước khi đưa cho đạo diễn chính.
- `sketchOf` tự tạo cut cho ảnh phác, nên phải theo hình dạng mới và có `marks`.
- Đề thi của `scene.watch` bỏ bớt vật khỏi cut, nên phải giữ `marks` khớp với vật còn lại.

## Kiểm tra

- **Không tốn tiền:** `npm run check`, `npm test`. Test mới cho: chia khung theo từ khớp tổng số khung của beat; kế thừa vị trí; sửa cut cũ không đổi cut sau; `watch` và `review` cùng trả lại thì ra một lượt sửa; `review` quay về bản ít lỗi nhất trong khi `watch` còn góp ý thì flow vẫn dừng.
- **Cần model, phải xin phép từng lượt:** đề thi của ba block agent. Rồi dựng hai cảnh bằng bản cũ và bản nhóm, cùng model: một cảnh mẫu, và một cảnh từ 5 beat, đông người hơn, vì các cảnh đã chạy chỉ có 2–4 beat. Ghi thời gian, số lượt gọi, số lỗi reviewer nêu.
- Người dùng xem hai bản không ghi tên. Không chọn bản nhóm thì không gộp nhánh.

## Rủi ro

| Rủi ro | Cách xử lý |
|---|---|
| Ý đồ rơi rụng khi truyền bằng chữ | Kèm ảnh phác cho người dựng; `watch` so hình với `tells` và `feels` |
| Đạo diễn chính và reviewer góp ý trái nhau | Hai bên xét việc khác nhau; góp ý giữ tên người nói; người dùng quyết ở cổng cuối |
| Sai ở cut trước lan sang cut sau | Liệt kê thứ được giữ; vẫn xem ảnh từng cut; reviewer soát cuối |
| Chậm và tốn hơn | `watch` chỉ được trả lại một lần; đo rồi mới quyết gộp |
| Xung đột khi gộp nhánh | Chia hai đợt như trên |

## Để người viết code tự quyết

Tên công cụ của bàn phân cảnh, công thức tính máy quay cho ảnh phác, cách trình bày trên trang duyệt. Block không import chéo nhau, nên phần dùng chung đặt ở `packages/contracts`.

# Phiếu việc: ngôn ngữ chung giữa các block

Trạng thái: **không làm theo bản này nữa.** Bản thay thế: `2026-12-27-khai-bao-chung-design.md`. Ngày 2026-12-27 người dùng quyết định bỏ hẳn bước soát khỏi phim, nên vòng đạo diễn ↔ soát và phần gọi trực tiếp (mục 4) không còn cần. Phần còn dùng được nếu quay lại: đạo diễn chỉ sửa chỗ bạn chỉ và trả lời từng góp ý, và `casting.asks` báo đủ điều phải thấy (mục 3).

## Vì sao

Khi có lỗi, các block chỉ gửi được cho nhau một câu văn. `Feedback` trong `packages/core/agent.ts` có đúng ba ô: ai nói, về cái gì, lời nói. Người soát ghi lỗi khá đủ (cut, mức nặng, ai sửa được, vật nào), nhưng `sendBack` ép tất cả vào ba ô đó. Hậu quả:

- **Đạo diễn phải đoán.** `meantBy` trong `blocks/scene.direct/locks.ts` dò chữ "b7.1" trong câu văn để biết mở cut nào.
- **Góp ý lan rộng.** Ở ba lần sửa một phần, góp ý ghim vào 1–3 cut, đạo diễn đổi 4–5 cut, người soát chấm lại 6–7 trên 9 cut **[đo 2026-12-27, `data/do-lan.ts`]**.
- **Không ai trả lời.** Đạo diễn không nói được "đã sửa" hay "không sửa được vì sao". Người soát không có danh sách lỗi cũ để xác nhận.
- **Người chọn tranh thiếu tin.** `casting.asks` chỉ báo nét mặt phải diễn, không báo nơi chốn cần có gì hay tay phải cầm gì.

Cảnh căn bếp mất khoảng 27 phút, trong đó gần 16 phút là hai lần sửa và soát lại. Vẽ hình chỉ chiếm khoảng 5% thời gian của đạo diễn, còn lại là model đọc, nghĩ và viết **[đo 2026-12-27, `data/do-buoc.mjs`]**.

**Đạt khi**, trên cùng gói cảnh căn bếp và cảnh tìm Mun, cùng model:

1. Đạo diễn chỉ đổi cut có trên phiếu, cộng những cut nó mở thêm có ghi lý do.
2. Một vòng sửa và soát lại mất không quá nửa thời gian hiện nay (465–479 giây ở cảnh căn bếp).
3. `scene.review` vẫn đạt 20/20, `scene.direct` vẫn đạt ít nhất 4/5.
4. Bạn xem hai bản và không thấy bản mới kém hơn.

**Coi là hỏng nếu:** hơn một phần năm số phiếu phải ghi loại "khác" (danh sách loại lỗi không hợp), hoặc lỗi ở chỗ nối hai cut lọt tới bạn nhiều hơn trước.

## Không làm

- Không tách mỗi beat thành một người dựng.
- Không thêm agent quản lý đứng trên đạo diễn. Code vẫn nối các bước của phim.
- Không để người soát gọi đạo diễn hay gọi người chọn tranh.
- Không thêm phép kiểm thẩm mỹ vào code.
- Không sửa ở đây: chuyện cảnh sau phải dựng lại khi cảnh trước đổi, và việc xuất video sớm. Hai việc đó làm riêng.

## Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **Phiếu có ô bắt buộc, rồi mới thêm gọi trực tiếp (đề xuất)** | Hết phải đoán; đo được lợi ích của từng bước | Sửa phần lõi, các block liên quan phải thi lại |
| Chỉ thêm gọi trực tiếp (RPC), giữ câu văn | Bớt đọc lại từ đầu | Bên nhận vẫn phải đoán, góp ý vẫn lan |
| Giữ nguyên, chỉ siết khóa cut | Ít sửa nhất | Đạo diễn vẫn không trả lời được, người chọn tranh vẫn thiếu tin |

Ý vay mượn: [BCF](https://raw.githubusercontent.com/buildingSMART/BCF/master/Documentation/README.md) (phiếu lỗi có mã, loại, trạng thái, góc nhìn và mã vật), [CRAFT](https://arxiv.org/html/2512.20362v2) (câu hỏi có/không, chỉ sửa câu bị "không"), [FilmAgent](https://arxiv.org/html/2501.12909v1) (người góp ý phải xác nhận lại), [A2A](https://a2a-protocol.org/latest/topics/life-of-a-task/) (việc đã đóng thì không mở lại, việc mới trỏ về việc cũ). [Nghiên cứu MAST](https://arxiv.org/html/2503.13657v3) cảnh báo rằng chỉ có giao thức thường không đủ. Vì vậy phiếu bắt điền thứ bên nhận cần, và mỗi đợt dưới đây đều phải đo.

## 1. Mẫu phiếu

| Ô | Nghĩa | Ai điền |
|---|---|---|
| `id` | P1, P2… trong một cảnh | Code |
| `follows` | Phiếu trước, nếu lỗi cũ chưa hết | Code |
| `by` | `user`, `reviewer`, `director` | Code |
| `mustSee` | Mã điều phải thấy, ví dụ `b7.m1`. Trống nếu là lỗi khác | Người mở |
| `cuts` | Những cut phải xem hoặc sửa. Lỗi ở chỗ nối thì ghi cả hai | Người mở |
| `moment` | Lúc thấy rõ nhất trong cut đầu tiên, từ 0 tới 1 | Người mở |
| `picture` | Khung hình ở lúc đó | Code, lấy từ `FrameSet` |
| `things` | Mã nhân vật, nơi chốn, đồ vật bị lỗi | Người mở |
| `kind` | Một loại trong danh sách dưới | Người mở |
| `wants` | Phải thấy gì | Người mở. Có `mustSee` thì code chép từ truyện |
| `sees` | Đang thấy gì trên hình | Người mở |
| `hands` | Ai xử lý: `scene`, `asset`, `user` | Người mở |
| `state` | `open`, `mended`, `cannot`, `confirmed` | Theo bảng ở mục 2 |
| `reason` | Vì sao không làm được | Người xử lý |
| `said` | Lời của bạn, nguyên văn | Code chép từ trang duyệt |

**Loại lỗi:**

| `kind` | Nghĩa |
|---|---|
| `missing` | Không có trên hình |
| `face` | Sai nét mặt |
| `pose` | Sai dáng hay động tác |
| `loose` | Đồ cầm tay, đồ đeo bị lơ lửng |
| `covered` | Bị che hoặc bị cắt |
| `placed` | Sai chỗ, sai cỡ |
| `joint` | Không khớp giữa hai cut |
| `words` | Phụ đề, bong bóng, chữ |
| `art` | Chính tranh không đúng |
| `other` | Không thuộc loại nào ở trên |

**Code từ chối phiếu khi:** cut hay mã vật không có thật; `cuts` trống; có `mustSee` mà không cut nào thuộc beat của nó; `hands` là `asset` mà `things` trống; `sees` trống. Đây đều là lỗi khách quan. Người mở nhận lại lý do và sửa ngay trong lượt nộp.

**Phiếu của bạn được miễn các luật đó.** Bạn chỉ chọn chỗ và viết. Trang duyệt cho chọn cả cảnh, một beat, hoặc nhiều cut. `kind`, `sees`, `wants` để trống, lời của bạn nằm ở `said` và đi nguyên văn. Bạn chọn cả cảnh thì `cuts` là mọi cut.

**Góp ý "nên đẹp hơn" không thành phiếu.** Nó vẫn nằm trong báo cáo cho bạn đọc, như `scene.review` bản 7.

## 2. Vòng đời

```
open ──> mended ──> confirmed
  │         └─(vẫn còn lỗi)──> phiếu mới, follows = phiếu cũ
  └────> cannot ──> người khác xử lý, hoặc tới bạn
```

| Từ → tới | Ai được chuyển | Điều kiện |
|---|---|---|
| → `open` | Người soát, bạn, đạo diễn | Phiếu hợp lệ |
| `open` → `mended` | Người xử lý | Ít nhất một cut trên phiếu đã đổi hình |
| `open` → `cannot` | Người xử lý | Có `reason` |
| `mended` → `confirmed` | Người soát, hoặc bạn khi duyệt cảnh | Đã nhìn hình mới |

Bốn luật:

1. **Chỉ đổi cut có trên phiếu.** Muốn đụng cut khác thì dùng `plan.open` kèm lý do, như hiện nay.
2. **Người sửa không tự xác nhận được.**
3. **Phiếu nào cũng phải có câu trả lời** trước khi đạo diễn nộp. Luật này là một mục của `owed`, nên không chặn khi hết giờ.
4. **Tối đa hai lần sửa.** Sau đó phiếu còn mở tới tay bạn. Bạn góp ý thì đếm lại từ đầu.

Phiếu `cannot` không được trả về đúng người vừa nói không làm được. Đạo diễn nói không làm được vì tranh thì việc đi hướng `asset`, qua cổng duyệt tài nguyên như hiện nay. Mọi phiếu `cannot` khác tới bạn. Phiếu `asset` do người soát mở cũng tới bạn, vì người soát không được trả lại món bạn đã duyệt.

## 3. Từng block đổi gì

**`packages/core`.** `Ticket` thay hẳn `Feedback`. Lõi chỉ hiểu các ô nó cần để chuyển việc: `id`, `follows`, `by`, `about`, `state`, `reason`, `said`. `about` là phần tử nào của node nhận, ví dụ `can-bep`, vì `#return` trong `flow.ts` cần nó. Các ô về phim nằm trong `on`, lõi giữ mà không đọc. `packages/contracts/ticket.ts` khai `SceneTicket`, tức kiểu của `on`, và hàm kiểm phiếu dùng chung cho mọi block.

**`scene.review`, bản 8.**

- `faults` và các điều chưa thấy cùng ra một danh sách phiếu. `answers` vẫn giữ, vì phải trả lời đủ mọi điều phải thấy.
- Khi soát lại, nó nhận những phiếu cũ của chính nó cần xem lại và trả lời từng phiếu: hết hay còn. Nó không thấy `reason` của đạo diễn.
- **Chỉ chấm cut đã đổi.** Cut bên cạnh chỉ để đối chiếu, trừ khi có phiếu `joint` ghi cả hai.

**`scene.direct`, bản 10.**

- `meantBy` không còn dò chữ. Cut mở là cut trong `cuts` của phiếu.
- Thêm công cụ `ticket.answer` với mã phiếu, `mended` hoặc `cannot`, và lý do.
- Khi sửa, đề bài chỉ gồm: các phiếu kèm khung hình, lời của beat có phiếu, những thứ có mặt trong các beat đó, và một khung của cut ngay trước và ngay sau. Mở thêm cut khác thì nhận thêm phần của cut đó. Có phiếu chạm mọi beat thì nhận đủ như lúc dựng mới.
- `plan.overview` khi sửa chỉ hiện các beat có cut đã đổi, cộng hai cut kề.
- Phiếu `cannot` do tranh dùng `cast.refuse`, và lời từ chối cũng là một phiếu.

**`casting.asks` bản 2 và `asset.cast` bản 7.**

- `acts` được thay bằng `asked`: mọi điều phải thấy có dùng thứ đó, kèm mã, loại và mức cần. Áp dụng cho vai, nơi chốn và đồ vật.
- Người chọn trả lời từng điều: tranh này đáp ứng được không, vì sao.
- Điều `must` mà không đáp ứng được thì hiện ở cổng duyệt tài nguyên, trước khi dựng.
- **Cái giá:** sửa một điều phải thấy trong truyện thì các thứ nó dùng phải chọn lại. Hiện chỉ nét mặt mới gây ra việc này.

**`gate.approve` bản 4 và trang duyệt.** Hiện phiếu còn mở và phiếu `cannot` lên đầu, bấm vào thì nhảy tới đúng cut. Phiếu đã xác nhận thì thu gọn. Góp ý của bạn ghi thành phiếu.

**`scene.watch`** chưa nối vào phim nhưng đang ghi `Feedback`, nên phải chuyển sang phiếu để không còn hai kiểu.

**Phim đang làm dở** không chuyển sang được, vì quyết định cũ lưu theo mẫu cũ. Làm tiếp thì phải duyệt lại từ cổng đầu và các bước đổi phiên bản chạy lại. Trang theo dõi vẫn phải đọc được góp ý cũ để xem lại phim cũ.

## 4. Gọi trực tiếp (RPC)

Phần này làm sau khi phiếu đã chạy ổn. Đạo diễn chủ trì trong một cảnh và được gọi block khác giữa phiên của mình. Nhờ vậy nó sửa ngay khi còn nhớ, thay vì mở phiên mới và đọc lại, việc đang mất 35–45 giây trước thao tác đầu tiên.

**Khai trong flow, không khai trong block,** để hai block không biết nhau:

```json
"direct": {
  "block": "scene.direct@11",
  "in": { "pack": "pack.pack", "before": "$prev.direct.state" },
  "calls": { "look": { "block": "scene.review@9", "in": { "brief": "pack.brief" }, "max": 3 } }
}
```

- Flow đưa sẵn `brief`. Khung hình do code của đạo diễn vẽ từ bàn dựng. Model của đạo diễn không viết được gì gửi cho người soát, nên không thể biện hộ hay giấu lỗi.
- Bộ chạy mở một lượt `scene.review` riêng và trả về phiếu. Lượt đó lưu trong kho như mọi lượt khác, nên chạy lại phim không phải trả lần nữa.
- Phiên bản, model và lời hướng dẫn của block được gọi nằm trong mã lượt của đạo diễn. Đổi người soát thì đạo diễn chạy lại.
- **Block được gọi không gọi tiếp ai.** `max` là số lần gọi trong một phiên.
- **Không né được:** cut nào đổi sau lần soát cuối thì chưa nộp được, trừ khi đã hết lượt gọi. Còn phiếu mở thì phiếu đó tới bạn.
- **Người được gọi mượn chỗ của người gọi** trong giới hạn `agy`. Nếu mỗi bên giữ một chỗ riêng, hai đạo diễn cùng gọi sẽ chờ nhau mãi.
- **Đồng hồ của đạo diễn dừng** trong lúc chờ người được gọi.
- Node `review` riêng trong flow bị bỏ. Báo cáo cuối cùng do các lần gọi ghép lại và là một đầu ra của `direct`, do code ghi.

**Gọi lúc nào:** một lần khi đã dựng xong cả cảnh, rồi sau mỗi lượt sửa, chỉ gửi cut đã đổi. Trước đây tôi nói soát sau từng beat. Giờ tôi không đề xuất vậy: một lượt soát mất 82–142 giây trước thao tác đầu tiên, nên soát bốn lần cho bốn beat có thể làm cảnh đạt ngay chậm hơn.

**Phải thử trước khi viết:** Antigravity có chờ được một lần gọi công cụ dài 1, 2 và 3 phút không. Không chờ được thì đợt này dừng lại để bàn, vì cách hẹn rồi hỏi lại tốn một lượt đọc cho mỗi lần hỏi.

**Gọi chọn tranh giữa chừng** làm sau cùng, vì nó đụng tới món bạn đã duyệt. Hiện `cast.refuse` vẫn đưa việc về cổng duyệt tài nguyên. Xem câu hỏi ở mục 6.

## 5. Làm theo đợt

| Đợt | Việc | Đo gì trước khi đi tiếp |
|---|---|---|
| 1 | Phiếu cho lõi, đạo diễn, soát, trang duyệt | Số cut đổi, số cut chấm lại, thời gian một vòng sửa, tỉ lệ loại "khác" |
| 2 | `casting.asks` và `asset.cast` trả lời từng điều phải thấy | Số lần cảnh bị trả vì tranh |
| 3 | Thử chờ của Antigravity, rồi đạo diễn gọi soát | Thời gian cả cảnh và token, so với đợt 1 |
| 4 | Đạo diễn gọi chọn tranh | Chỉ làm nếu sau đợt 2 vẫn hay thiếu tranh |

Mỗi đợt viết test trước, tăng phiên bản, chạy đề thi, và sửa `BLUEPRINT.md` trong cùng thay đổi (5.5, 9.2, 9.3, 9.4, 19.5, 19.6, 19.10, 19.11, 19.22; đợt 3 thêm mục 6 và 8). Đề thi dùng Antigravity thì tốn hạn mức, nên hỏi trước mỗi lượt.

**Câu thi cần thêm:**

- `scene.direct`: hai phiếu ở hai beat, mọi cut khác giữ nguyên; một phiếu không thể sửa được, phải trả lời `cannot`.
- `scene.review`: một phiếu đã hết và một phiếu chưa hết; một lỗi nối giữa cut đã đổi và cut bên cạnh.
- `asset.cast`: căn bếp phải có bàn ăn gỗ; một người phải cầm điện thoại nghe máy.

## 6. Cần bạn quyết

Chỉ một câu, và chỉ cần trả lời trước đợt 4: **khi đạo diễn đổi tranh giữa chừng, bạn muốn duyệt lúc nào?**

- **Ở cổng cảnh (tôi nghiêng về cách này):** đạo diễn dựng tiếp bằng tranh tạm. Cổng cảnh hiện tranh cũ và tranh mới cạnh nhau. Bạn không phải ngồi chờ, nhưng không ưng thì cảnh phải dựng lại với tranh khác.
- **Ngay lúc đó:** phim dừng cho bạn chọn. Không dựng phí, nhưng bạn phải có mặt.

## Những chỗ tôi tự quyết

- Mười loại lỗi ở mục 1, rút từ các lỗi gặp ở ba phim. Danh sách này sẽ sửa theo tỉ lệ "khác" đo được.
- Mã phiếu đếm riêng trong từng cảnh.
- Bỏ việc dò tên cut trong lời bạn viết. Bù lại trang duyệt cho chọn nhiều cut.
- Làm phiếu trước, gọi trực tiếp sau, để biết mỗi thứ giúp được bao nhiêu.

# Block hiệu ứng: `scene.effects`

Trạng thái: **đã duyệt ngày 2026-12-25**. Chưa viết code. Nền: `f02bf74`, cộng hai phần đang làm dở ở mục "Phải chờ gì".

Chỗ ghi *(tôi chọn)* là quyết định của người viết, chưa hỏi người dùng.

## Vì sao

Người dùng muốn hiệu ứng hình ảnh đặt được lên cả cảnh, lên một layer, hoặc lên vài layer cần thiết. Cách hiểu của người viết, người dùng chưa xác nhận: để hướng mắt người xem và tạo không khí mà không phải vẽ thêm tranh.

Hiện nay chưa làm được, vì:

- 40 hiệu ứng chỉ có ba kiểu đích: cả khung (22), một điểm (9), đúng một vật (9). Không có nhóm vật, không có riêng bối cảnh.
- Mọi hiệu ứng phủ khung và hiệu ứng tại điểm đều vẽ sau cùng, nên mưa không thể rơi sau lưng nhân vật.
- Đạo diễn vừa chọn góc máy, dáng, mặt, chữ, tiếng, vừa chọn hiệu ứng. 102 cut đã lưu, tính cả bản dựng lại, chỉ dùng 11 trên 40 loại.

## Người xem và người duyệt thấy gì

- Mưa rơi sau lưng Lan, sương ở giữa hai người, bối cảnh tối đi còn người giữ nguyên, viền sáng bao quanh cả nhóm.
- Ở trang duyệt cảnh có thêm nút trả lại **hiệu ứng**, bên cạnh dựng và tài nguyên. Trả lại hiệu ứng thì người, dáng, máy quay, lời và tiếng giữ nguyên.

## Không làm

- Không để hiệu ứng làm mờ, làm nhạt hay giấu nhân vật phụ để tạo tiêu điểm. Điều này nằm trong lời dặn, **không** thành luật chặn trong code (bản vẽ mục 10).
- Không đọc 6 file FLA có hiệu ứng động (bản vẽ 16.1). Việc đó thuộc chế độ FLA.
- Không thêm tiếng cho hiệu ứng. Tiếng vẫn của đạo diễn.
- Không có hiệu ứng tự viết bằng code hay bộ lọc tùy ý. Block chọn từ danh sách.

## Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **Block riêng, chạy sau đạo diễn (người dùng chọn)** | Nhìn cảnh đã dựng rồi mới thêm. Sửa hiệu ứng không phải dựng lại cảnh | Mỗi cảnh thêm một lượt model. Phải sửa bản vẽ mục 4.4 |
| Đạo diễn chọn luôn | Không thêm lượt model | Đạo diễn vốn đã nhiều việc, dễ tiếp tục dùng ít loại |
| Code tự đặt theo không khí của truyện | Không tốn model | Quyết định mà không nhìn hình, đúng kiểu dây chuyền mù mà bản vẽ cấm |

Mục 4.4 cấm tách "chọn hiệu ứng" vì phần tách ra không thấy khung hình chung. Block này luôn nhìn khung hình đã dựng, và có đầu ra riêng, được trả lại riêng, nên lý do cấm không còn đúng với nó. Góc máy và dáng vẫn không được tách.

## Dữ liệu

`ScenePlan` lên bản 2. Chỉ `effects` đổi:

```ts
{
  name, at, until, strength, color,      // như cũ
  x, y, size, angle,                     // như cũ, chỉ cho hiệu ứng tại điểm
  over: 'picture' | 'place' | 'things' | 'others',
  names: ThingName[],                    // cho 'things' và 'others'
  held: boolean,                         // mặc định true: đồ gắn vào vật (`on`) đi theo vật
  behind: ThingName | null,              // null: trước mọi vật
}
```

- `things`: các vật có tên trong `names`. Một tên là một layer, nhiều tên là nhóm.
- `others`: bối cảnh và mọi vật, trừ các tên trong `names`.
- `behind`: hiệu ứng nằm ngay sau vật đó, trước những thứ xa hơn. Sau vật xa nhất nghĩa là ngay trước bối cảnh.
- `on` cũ bị bỏ, thay bằng `over: 'things'`.
- Tối đa 10 hiệu ứng một cut, như cũ.

**Đạo diễn không còn trường `effects`.** `ScenePlan` do đạo diễn trả có `effects` rỗng ở mọi cut; `scene.effects` nhận nó và trả một `ScenePlan` khác đã có hiệu ứng.

### Hiệu ứng nào đặt lên đâu

| Loại | Tên | Đặt lên |
|---|---|---|
| Rơi, bay, chiếu trong cảnh | rain, dust, smoke, sparks, embers, wind, mist, sunbeams, leaves | `picture`, có `behind` |
| Tại điểm | impact, slash, cross-slash, claw, shockwave, debris, lightning, lamp, spotlight | `picture`, có `behind` |
| Chỉ cho cả khung | sunset, night, alarm, tension, danger, speed-lines, focus-lines, flash, shake | `picture` |
| Đổi màu, đổi nét | memory, cold-memory, negative, darken, **brighten, tint, gray, blur** | bất kỳ đích nào |
| Quanh hình | aura, **outline, glow** | `things` |
| Trên vật | trail, silhouette, **dissolve** | `things` |
| Dấu trên đầu | shock, question, anger, sweat, idea, silence | `things`, mỗi vật một dấu |

Tên in đậm là 7 hiệu ứng mới. `darken` đã có, nay đặt được lên layer. Tổng cộng 47.

- `tint` nhân màu nên còn thấy nét vẽ. `silhouette` phủ kín một màu, như cũ.
- `outline` là viền gọn. `glow` là quầng sáng êm. `aura` là lửa liếm quanh hình, như cũ.
- **`dissolve` đổi cách một vật ẩn hoặc hiện, không quyết định ai ẩn hiện** *(tôi chọn)*. Nó chỉ dùng cho vật mà đạo diễn đã cho mờ đi hoặc hiện ra bằng `opacity`, và lấy đúng lúc của bước đó. Nếu nó tự xóa được người thì bố trí cuối cảnh (`SceneState`) sẽ sai: cảnh sau vẫn tưởng người đó còn đứng đấy.

## Cách vẽ (`packages/engine`)

Thứ tự trong một cut: bối cảnh → từng vật từ sau ra trước, kèm các hiệu ứng `behind` nó → hiệu ứng trước mọi vật → bong bóng và chữ → phụ đề. Trong cùng một chỗ thì theo thứ tự trong danh sách. Chữ không bao giờ bị hiệu ứng phủ lên, như hiện nay.

- **Nhóm không làm đổi thứ tự trước sau.** Đổi màu và đổi nét làm trên từng vật. Viền, quầng sáng và hào quang tính từ hình gộp của cả nhóm rồi vẽ sau vật xa nhất trong nhóm, nên không có đường cắt giữa hai người đứng sát nhau. `dissolve` dùng chung một mặt nạ cho cả nhóm, nên không nhìn xuyên người này thấy người kia.
- **Mảng `covers` lấy từ bối cảnh đã xử lý.** Nếu không, nền mờ mà mặt quầy che trước người bán vẫn nét.
- **Tan biến thì bóng dưới chân nhạt theo.**
- Độ mờ và bề dày viền tính theo đơn vị của nơi chốn, nên máy quay lại gần thì to theo.
- Bắt đầu và kết thúc êm như hiện nay. Mọi thứ tính từ số khung hình, nên ảnh duyệt và video khớp nhau.
- Vật đang vung tay hay chớp mắt thì hiệu ứng áp lên đúng hình của khung đó.

## Block

`blocks/scene.effects`, loại agent, chạy bằng API hoặc IDE, có mặt trong mục `ide` của `config/models.json` như đạo diễn *(tôi chọn, vì model API đang dùng chưa đạt đề soát cảnh)*.

- **Nhận:** `ScenePack` và `ScenePlan` của đạo diễn. Vì có kế hoạch nên nó biết tiếng sấm phát lúc nào để đặt tia sét trùng lúc đó.
- **Agent nộp:** danh sách hiệu ứng theo mã cut, không gì khác. Code ghép vào kế hoạch, nên block **không có cách nào** đổi người, dáng, máy quay hay lời.
- **Trả:** `ScenePlan` có hiệu ứng, và `FrameSet`.

| Công cụ trên bàn | Việc |
|---|---|
| `fx.put` | Thay toàn bộ hiệu ứng của một cut. Trả ảnh trước và sau đặt cạnh nhau, ở mọi lúc có hiệu ứng. Có lỗi thì không ghi |
| `fx.view` | Xem lớn một thời điểm, có thể kèm thước tọa độ |
| `fx.overview` | Xem mọi cut, mỗi cut một ảnh. Phải gọi sau lần sửa cuối mới nộp được |

- Hình mọi cut xem qua `fx.overview`, bắt buộc gọi ít nhất một lần, kể cả khi không thêm gì. Đề bài gồm bối cảnh truyện, lời đọc, điều phải thấy, và với mỗi cut: tên các vật từ sau ra trước, vật nào gắn vào vật nào, các bước ẩn hiện, tiếng động và lúc phát.
- **Lời dặn chính:** mỗi hiệu ứng phải có lý do trong truyện; một cut thường cần 0 đến 2; không có gì để thêm thì để trống; không làm mờ, làm nhạt hay giấu nhân vật phụ; không che mặt và chữ; mưa hay đêm phải giống nhau ở các cut cùng nơi, cùng lúc.
- **Chặn khi:** cut hoặc vật không có thật; hiệu ứng đặt lên đích mà bảng trên không cho; tắt trước khi bật; `dissolve` trên vật không ẩn hiện. Không chặn vì xấu.
- **Tự xem lại:** tối đa hai vòng *(tôi chọn)*.
- **Ngân sách ban đầu** *(tôi chọn, chỉnh sau khi thi)*: 25 lần gọi, 0,60 USD, 12 phút.

## Luồng

```
pack → direct → effects → review → render → okScene
```

- `review`, `render` và cổng duyệt lấy kế hoạch và khung hình từ `effects`. Đạo diễn thôi trả `FrameSet`, vì không còn ai dùng.
- `momentsOf` và việc dựng `FrameSet` hiện nằm trong `scene.direct`. Hai block cùng cần, mà block không được import chéo, nên chuyển vào `packages/engine` thành công cụ `frames.set` và xóa bản cũ.
- **Người soát có thêm hướng trả `effects`** cho lỗi do hiệu ứng: che mặt, quá tối, sai lúc, sai người. Một điều phải thấy bị thiếu mà bản chất là thời tiết, ánh sáng hay phép thuật cũng về `effects`. Vì vậy câu trả lời "không thấy" cũng phải ghi hướng sửa. `ReviewReport` lên bản 2.
- **Đạo diễn được dặn** rằng thời tiết, ánh sáng và phép thuật sẽ thêm sau, đừng tìm cách thay bằng thứ khác. Tranh hiệu ứng trong kho, như luồng đao khí, vẫn là đồ vật do đạo diễn đặt.

### Hai chỗ phải sửa trong lõi

1. **Bản ít lỗi nhất.** Flow chỉ nhớ được bản tốt nhất khi người soát trả về đúng một node trong cảnh. Nay có hai, và nếu để nguyên thì tính năng này âm thầm tắt. Sửa: mỗi lần thử nhớ góp ý và bài cũ của **mọi** node trong cảnh mà người soát trả được, và so theo đầu vào của node đứng đầu.
2. **Cảnh dựng lại thì hiệu ứng cũ ra sao.** Khi `direct` làm lại, `effects` phải làm tiếp trên bài cũ của mình chứ không làm lại từ đầu, nếu không sửa một cut sẽ làm đổi hiệu ứng ở mọi cut. Sửa: việc trả về một node cũng đưa bài cũ cho các node sau nó trong cảnh mà người soát trả được, với danh sách góp ý trống. Lời mở đầu gửi cho agent phải nói rõ trường hợp này: phần phía trước đã đổi, hãy xem lại bài. Hiệu ứng trỏ tới cut hay vật không còn nữa thì bỏ và báo cho agent biết.

## Phiên bản và chi phí

- Lên bản: `ScenePlan`, `ReviewReport`, `scene.direct`, `scene.review`, `scene.render`, `frames.draw`, `film.scene`, và các flow dùng chúng.
- **Phim đang làm dở sẽ phải dựng và soát lại từ khâu đạo diễn,** tức là tốn lại lượt model. Nên gộp vào `main` khi không có phim nào dở, hoặc làm xong phim đó ở bản cũ trước. Không viết hàm chuyển `ScenePlan@1` *(tôi chọn: hiệu ứng cũ do đạo diễn đặt sẽ được đặt lại bởi block mới)*.
- Mỗi cảnh thêm ít nhất một lượt agent.

## Thứ tự làm

1. **Phần vẽ.** Hợp đồng mới, đích, `behind`, 7 hiệu ứng mới. Dựng video thử từ hai cảnh mẫu với hiệu ứng viết tay, không gọi model. Đo thời gian xuất.
   **Dừng ở đây cho người dùng xem video.** Chưa ưng hiệu ứng nào thì sửa hoặc bỏ trước khi đi tiếp.
2. **Khung hình dùng chung và lõi.** `frames.set`, hai chỗ sửa trong flow.
3. **Block và luồng.** `scene.effects`, đạo diễn bỏ hiệu ứng, người soát thêm hướng, nút ở trang duyệt.
4. **Đề thi** của `scene.effects`, `scene.direct`, `scene.review`, `scene.render`. Chạy với model trả phí phải xin phép riêng.

Cả bốn bước nằm trên nhánh `block/scene.effects` và gộp vào `main` một lần, vì ở giữa chừng đạo diễn và hợp đồng chưa khớp nhau.

## Biết là xong khi nào

- Test, không cần kho PSD: mưa `behind` Lan không đổi điểm ảnh nào trên người Lan, trừ mép hình trong mờ; `place` không đổi điểm ảnh của vật; `others` không đổi vật được trừ; viền của nhóm không có đường cắt ở giữa; `covers` theo bối cảnh đã xử lý; cùng một khung vẽ hai lần ra giống hệt.
- Test lõi: trả lại riêng `effects` thì `direct` không chạy lại; dựng lại cảnh thì hiệu ứng ở cut không đổi vẫn còn trong bài; hết lượt thì lấy đúng bản ít lỗi nhất.
- Đề thi `scene.effects`: tia sét phải thấy thì có mặt đúng lúc câu đó được đọc; hiệu ứng cho hai người thì trúng cả hai; bị trả lại một cut thì các cut khác giữ nguyên; trong cảnh yên tĩnh mọi bài nộp đều hợp lệ, kể cả để trống.
- Đề thi `scene.review` thêm câu: hiệu ứng che mặt phải được trả về `effects`, không về `scene`.
- Thời gian xuất: hiện khoảng 2,5 giây máy cho một giây phim. Mục tiêu dưới 4 giây trên cảnh mẫu có hiệu ứng layer *(tôi chọn)*. Vượt thì báo người dùng ở bước 1.
- Đẹp hay không do người dùng xem, code không chấm.

## Phải chờ gì

- Phần vung tay đang sửa `draw.ts`, `stage.ts`, `film.ts` ở `block/scene`, chưa commit.
- Phần màn hình theo dõi đang sửa `flow.ts`, `agent.ts` và trang duyệt ở `ui/monitor`, chưa commit.

Bước 1 chỉ cần phần vung tay được commit. Bước 2 và 3 cần cả hai.

## Bản vẽ sửa trong cùng thay đổi

Mục 4.4 (vì sao hiệu ứng được tách), 5.5 (hai chỗ sửa trong lõi), 7 (hợp đồng), 8.1 và 8.4 (danh mục, flow), 9.2, 9.3, các phiếu 19.10 đến 19.12, và một phiếu mới cho `scene.effects`.

## Để người viết code tự quyết

Hình dáng và màu cụ thể của 7 hiệu ứng mới (người dùng xem ở bước 1), cách nhớ tạm layer đã xử lý để vẽ nhanh, cách chia file trong engine, câu chữ của lời dặn.

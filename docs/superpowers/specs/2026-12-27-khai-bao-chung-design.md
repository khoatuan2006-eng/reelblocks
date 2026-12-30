# Làm phim tự động, không chờ bạn duyệt

Trạng thái: **chờ duyệt.** Ghi lại những gì đã chốt khi bàn từng bước ngày 2026-12-27 và 2026-12-28. Chưa viết code. Thay cho bản trước của chính file này và cho `2026-12-27-phieu-viec-design.md`.

## Đường đi

```
Truyện → chia đoạn ─┬→ tìm tất cả tranh ─┬→ đạo diễn dựng → ghép phim
                    └→ đọc tiếng ────────┘   (beat xong thì xuất luôn)
```

## Đã chốt

1. **Đạo diễn toàn phim đọc truyện và lập kế hoạch ở mức 2.** Chia cảnh, beat và ghi ý đồ từng cảnh trước khi tìm tranh và đọc tiếng. Không duyệt. Lời truyện giữ nguyên từng chữ, không viết lại.
2. **Tìm tranh và đọc tiếng chạy cùng lúc,** làm một lượt cho cả phim. Không duyệt tranh. Yêu cầu tranh có 5 ô: món, trông thế nào, **mục đích**, **phải có**, **nên có**.
3. **Đạo diễn cảnh dựng sân khấu chung**, ghi hành động theo mốc giọng đọc rồi chọn góc máy và thời điểm cắt. Đổi cut vẫn giữ diễn tiến hành động.
4. **Thiếu tranh thì đạo diễn gọi block khác.** Block đó chỉ trả mã tranh và thông tin, đạo diễn tự điền vào khai báo. Chỉ đạo diễn được gọi. Block được gọi không kéo các bước sau chạy lại.
5. **Đạo diễn nhìn hình và tự sửa** ở ba mốc: bày xong sân khấu, xong mỗi beat, xong cả cảnh. Tối đa 3 vòng ở mốc cuối.
6. **Beat nào xong thì xuất beat đó,** trong lúc đạo diễn làm beat kế.
7. **Không duyệt cảnh (bạn chốt ngày 2026-12-28).** Phim chạy một mạch tới video cuối. Muốn sửa thì mở cảnh trên trang, chọn cut rồi viết lời, lúc nào cũng được. Đạo diễn sửa đúng chỗ được góp ý. Code tính lại phần phụ thuộc và chỉ xuất lại những beat có hình thay đổi.
8. **Ghép phim** bằng code.

**Đã bỏ:** viết lại truyện, bước soát, kéo thả bằng tay trên trang, Remotion, duyệt bằng ảnh hoặc bản nháp.

**Ngoại lệ duy nhất phải dừng hỏi bạn sớm hơn:** một cảnh không có nơi chốn nào có hình, vì không có nền thì không dựng được.

### Nhóm đạo diễn — phương án C, mức 2 (đã chốt ngày 2026-12-27)

**Phương án C — một đạo diễn chính và các trợ lý chuyên môn.** Giữ hai vai trò AI trên hai block sẵn có. Đạo diễn toàn phim (`story.facts`) chịu trách nhiệm về mạch kể xuyên suốt. Đạo diễn cảnh (`scene.direct`) dựng trọn một cảnh trong một phiên riêng, với sự hỗ trợ của các nhóm tranh và âm thanh. Một người quyết định cả góc máy, diễn xuất, chuyển động và hiệu ứng trong cảnh để các lựa chọn ăn khớp với nhau.

**Mức 2 — đạo diễn toàn phim quyết định kể gì và cần nhấn vào đâu.** Đọc hết truyện, xác định mạch cảm xúc và cao trào. Với mỗi cảnh, ghi vai trò của cảnh trong truyện, nhịp kể, cảm xúc thay đổi ra sao, điểm cần nhấn và chi tiết cần giữ nhất quán với cảnh khác. Chia beat, ghi điều phải thấy và mục đích của từng tài nguyên. Ở bước này chưa chia cut, chọn góc máy, đặt tọa độ hay ấn định thời lượng từng cut, kể cả ở cao trào.

**Bộ chạy bằng code** lo thứ tự, chạy song song, ngân sách, lưu và dùng lại kết quả, tiếp tục khi bị gián đoạn. Không cần gọi lại đạo diễn toàn phim để chuyển việc giữa các block. Chỉ bạn được trả một cảnh lại kèm góp ý.

### DirectorBook — hồ sơ đạo diễn toàn phim (đã chốt ngày 2026-12-27)

**`story.facts` lập và chịu trách nhiệm về DirectorBook.** Đạo diễn toàn phim đọc truyện gốc (`StorySource`) và lập hồ sơ trước khi tìm tranh và đọc tiếng. DirectorBook là tên gọi của đầu ra `StoryFacts` sau khi mở rộng. Mỗi phim có một hồ sơ chung, mỗi quyết định ghi một lần. Không thêm block AI, lượt gọi riêng hay bản sao hồ sơ.

**Bảy nhóm thông tin trong bốn phần dữ liệu.** Tận dụng `needs`, `context`, `beats` và `mustSee` hiện có. Tên trường chi tiết sẽ thống nhất khi triển khai.

| Phần dữ liệu | Nhóm thông tin | Nội dung cần ghi | Ví dụ phim mèo Mun |
|---|---|---|---|
| Toàn phim | 1. Định hướng | Chủ đề, nhân vật trung tâm, phong cách hình ảnh, diễn xuất và âm thanh | Theo ông Tư từ phố lạnh về bếp ấm. Diễn xuất tiết chế |
| Toàn phim | 2. Mạch cảm xúc và nhịp điệu | Các bước ngoặt, cao trào và nhịp kể | Lo lắng, nhẹ nhõm, vui rồi xúc động. `b8` là cao trào nhưng nhịp chậm |
| Nhân vật và tài nguyên | 3. Nhân vật | Mã vai, nhận diện, quan hệ, động cơ, diễn biến cảm xúc, xuất hiện trên hình hay chỉ có giọng | Người con chỉ nói qua điện thoại ở `b7`, không cần tìm tranh |
| Nhân vật và tài nguyên | 4. Bối cảnh và đạo cụ | Mô tả, mục đích, điều kiện sử dụng và quan hệ giữa các món | Cần đặt được Mun và cốc trên bàn, cốc có thể rơi xuống sàn |
| Cảnh và beat | 5. Từng cảnh | Vai trò, điểm nhấn, cảm xúc đầu và cuối, điều chưa được tiết lộ | `S01` tìm Mun. `S02` chuyển trọng tâm từ Mun sang ông Tư khi điện thoại reo |
| Cảnh và beat | 6. Từng beat | Lời nguyên văn, người nói, điều phải thấy và nên thấy. Ghi thêm ý đồ, trọng tâm và quan hệ nhân quả khi cần | `b6` Mun quẫy đuôi làm cốc rơi vỡ, Na cười, ông Tư lắc đầu. `b8` nhấn vào đôi mắt rưng rưng của ông |
| Liên kết | 7. Tính liên tục | Chi tiết cần giữ, thay đổi trạng thái và liên hệ giữa các beat hoặc cảnh | Cốc đã vỡ ở `b6` thì không tự nguyên lại. Có thể gợi sự liên hệ giữa lời ông gọi Mun về ở `b2` và lời người con báo về ở `b7` |

**Cách bàn giao.** Đạo diễn ghi ý đồ và những điều cần thể hiện. Code điền lời nguyên văn theo số câu, tổng hợp các lần xuất hiện và hành động theo mã, tránh bắt AI chép lại ở từng phần.

- `casting.asks` chỉ lập yêu cầu cho những gì cần hình. Mỗi yêu cầu có năm ô **món, trông thế nào, mục đích, phải có, nên có**. Lấy từ mọi beat liên quan, kể cả khi câu đó nằm ngoài các trích đoạn mẫu.
  - **Phải có** chỉ ghi thứ nhìn thấy được trên tranh, như mèo màu đen, bếp có bàn. Chỉ tính điều nói về riêng món đó; điều cần nhiều món cùng lúc (mèo ngồi trên cây ở con phố) thuộc **nên có**. Thiếu thì loại ứng viên đó và tìm món khác trong kho.
  - **Nên có** ghi hành động, dáng và nét mặt, như Mun quẫy đuôi ở `b6`. Dùng để chọn giữa các món đều đạt "phải có". Thiếu thì vẫn chọn, và đạo diễn cảnh thể hiện bằng chuyển động.
  - Điều phải thấy của beat không đổi: cốc vẫn phải rơi vỡ sau khi Mun quẫy đuôi, chỉ là tranh không bắt buộc có sẵn dáng đó.
- `audio.timing` nhận phần lời nguyên văn để đọc. Ghi chú diễn xuất và ý đồ không đi vào lời đọc.
- `scene.pack` lấy định hướng chung, kế hoạch và liên kết liên quan đến cảnh đang dựng, kèm tranh và mốc đọc. `scene.direct` nhận thêm `SceneState` của cảnh trước để dựng tiếp trong phiên riêng. DirectorBook ghi ý định, `SceneState` ghi trạng thái thực tế sau khi dựng.

### Quyền sáng tạo của đạo diễn (đã chốt ngày 2026-12-27)

**Được sáng tạo cách thể hiện miễn là giữ nguyên nội dung truyện gốc.** `story.facts` có thể gợi ý diễn xuất, không khí và âm thanh phụ trợ ở mức 2. `scene.direct` chọn cách thể hiện cụ thể theo tranh và mốc đọc, tự chia cut, xem hình, sửa và hỏi thêm tranh khi cần. Có thể bỏ chi tiết sáng tạo nếu không phù hợp.

| Loại thông tin | Cách xử lý | Ví dụ phim mèo Mun |
|---|---|---|
| Sự thật từ truyện | Giữ nguyên lời kể, lời thoại, nhân vật, quan hệ, trình tự, nguyên nhân và kết quả. Không thêm tình tiết hoặc tiết lộ sớm | Mun là mèo đen. Cốc rơi vỡ sau khi Mun quẫy đuôi. Người con báo đã về tới đầu ngõ |
| Suy luận của đạo diễn | Ghi rõ là phỏng đoán, chỉ dùng để hướng dẫn diễn xuất. Không biến điều truyện để ngỏ thành sự thật | Có thể diễn ông Tư hiền hậu. Không tự xác nhận Na là cháu ruột hay người gọi là con trai hoặc con gái |
| Ý đồ và chi tiết sáng tạo | Linh hoạt trong biểu cảm, cử chỉ, ánh sáng, không khí và tiếng động. Chi tiết thêm là tùy chọn, không tự nâng thành yêu cầu bắt buộc | Có thể cho ánh đèn pin quét qua cành cây, Na quay nhìn ông khi chuông reo hoặc có tiếng pháo hoa xa xa |

**Khi phân vân, hãy xét điều người xem sẽ hiểu.** Na quay nhìn ông vẫn giữ nguyên câu chuyện. Thêm cảnh người con bước vào bếp ôm ông sẽ biến tin báo ở đầu ngõ thành một cuộc gặp đã diễn ra, nên không thêm. Thiếu tranh cũng không cho phép thay đổi sự việc trong truyện.

### Không chấm phần đạo diễn (đã chốt ngày 2026-12-27)

Cao trào, nhịp kể, điểm nhấn và ý đồ không có đáp án đúng, nên không đặt đề thi cho chúng và không so hai bản. Bạn thấy chưa ổn thì góp ý ở cảnh đó. Đề thi hiện có của `story.facts` giữ lại, chỉ để bắt lỗi sai truyện: mất chữ, nhầm người nói, nhầm người có mặt. Chạy đề này khi sửa block, không chạy lúc làm phim.

### Bỏ đề thi (bạn chốt ngày 2026-12-28)

Bạn thấy các đề thi không có căn cứ và chấm không chính xác, nên bỏ hết. Thay bằng tự đánh giá: làm trên truyện thật rồi nhìn kết quả. Quyết định này thay mọi chỗ trong file còn nhắc tới đề thi. Test của code (`npm test`) giữ nguyên. Đã xóa đề thi của `scene.direct`. Đề thi các block khác chưa xóa; `AGENTS.md` và `BLUEPRINT.md` sửa cùng lúc với việc xóa.

### Phân việc trong nhóm đạo diễn (đã chốt ngày 2026-12-28)

Nhóm có 3 block: `story.facts` → `scene.pack` → `scene.direct`. Sau đó là `scene.render`, nằm ngoài nhóm.

| Chức năng | Chỗ làm |
|---|---|
| Kể gì, nhấn vào đâu | `story.facts` |
| Lọc phần của một cảnh từ DirectorBook, tranh và mốc đọc | `scene.pack`, bằng code |
| Sân khấu chung, hành động, máy quay | `scene.direct`, một AI làm trọn, không chẻ nhỏ |
| Vật giữ nguyên tới khi có thay đổi | Code trong `scene.direct` tính |
| Hành động chạy tiếp qua cut | `packages/engine`. Hiện mọi chuyển động tính từ 0 đến 1 trong một cut nên phải sửa |
| Góp ý thì mở đúng chỗ | `gate.approve` ghi chỗ bị chê, `scene.direct` chỉ mở chỗ đó, gồm cả hành động chứ không chỉ cut |
| Chỉ xuất lại beat có hình đổi | `scene.render` |

### Dựng cảnh — phương án B kết hợp cách 2 (đang bàn lại từng chức năng của `scene.direct`, từ ngày 2026-12-28)

Phương án C, mức 2 ở trên phân việc giữa hai vai trò đạo diễn. Quyết định này quy định cách **một agent `scene.direct` dựng trọn một cảnh** trên bàn `Sketch`. Giữ engine hiện tại và không thêm block AI.

1. **Sân khấu chung (phương án B).** Mỗi bối cảnh có một bố trí ban đầu. Khai báo một lần nền, nhân vật, đạo cụ, vị trí, cỡ, dáng, mặt, thứ tự lớp, vùng che và điểm gắn. Các cut dùng lại bố trí đó cùng những thay đổi đã diễn ra.
2. **Dòng thời gian hành động độc lập với cut (cách 2).** Ghi hành động một lần trên dòng thời gian liên tục của cảnh, theo beat và mốc lời đọc. Một hành động có thể đi qua nhiều cut. Khi xuất từng beat, giữ cả tiến độ của hành động đang dở ở ranh giới beat.
3. **Camera độc lập.** Mỗi cut chọn khoảng thời gian, góc nhìn, khung hình và chuyển động máy. Dời điểm cắt giữa lúc cốc rơi chỉ đổi thời điểm chuyển máy. Quỹ đạo, tốc độ rơi và lúc cốc vỡ vẫn giữ nguyên.
4. **Kế thừa trạng thái.** Vị trí, dáng, mặt, vật đang cầm và trạng thái đồ vật được giữ đến khi có thay đổi tiếp theo. Vật ngoài khung hoặc bị che vẫn ở trên sân khấu. Hiệu ứng tạm thời hết theo khoảng đã khai báo. `SceneState` cuối cảnh lấy từ sân khấu chung.
5. **Điều chỉnh riêng từng cut.** Đạo diễn có thể đổi bố cục, phóng lớn một chi tiết hoặc làm mờ nền cho riêng cut đó. Hết cut, góc máy mới nhìn thấy trạng thái sân khấu tại thời điểm mới. Những hành động xảy ra trong lúc quay cận vẫn có hiệu lực.
6. **Nhiều góc nhìn cho một bối cảnh.** Khi có tranh phù hợp, mỗi góc có thể dùng nền, dáng, tọa độ hiển thị, thứ tự lớp và vùng che riêng. Các góc dùng chung mã đối tượng và trạng thái hành động. Khi thiếu tranh cho một góc, đạo diễn chọn góc khả thi khác hoặc hỏi thêm tranh theo giới hạn đã chốt.
7. **Sửa và xuất theo phần bị ảnh hưởng.** Code tính trạng thái đầu và cuối mỗi beat. Khi sửa, tính lại các phần phụ thuộc cho tới khi trạng thái kế thừa khớp lại với bản cũ. Kiểm tra riêng phần hình dùng để chuyển cảnh. Chỉ gọi lại đạo diễn khi cần quyết định dựng mới.

**Ví dụ cảnh bếp phim mèo Mun**

| Mốc | Trạng thái chung | Cách quay và phạm vi sửa |
|---|---|---|
| `b6.1` | Mun quẫy đuôi, cốc rơi xuống sàn và vỡ | Đổi máy giữa lúc rơi vẫn thấy cốc tiếp tục rơi từ đúng vị trí |
| `b6.2` → `b6.3` | Mảnh cốc ở chỗ rơi | Quay cận và đưa mảnh vỡ vào giữa hình riêng ở `b6.2`. Trở lại Na và ông Tư ở `b6.3` mà không phải dời mảnh vỡ về chỗ cũ |
| `b7.2` → `b8` | Điện thoại từ mặt bàn sang tay trái ông Tư | Đổi góc vẫn giữ đúng tay. Nếu sửa thành tay phải thì tính lại các cut còn kế thừa việc cầm máy, kể cả ở `b8` |

### Bên trong `scene.direct` (chốt dần từ ngày 2026-12-28)

**Bộ công cụ (đã chốt).** Giữ cửa MCP ở `apps/mcp/server.ts`, chỉ đổi công cụ bên trong:

1. Tách `plan.put_cut` thành ba: bày sân khấu, ghi hành động, đặt máy quay.
2. Thêm công cụ xem **dải hình** của một hành động, nhiều hình liên tiếp trên một ảnh.
3. Sau mỗi lần sửa, code gửi lại trạng thái sân khấu cho AI.

**Chức năng 2, bày sân khấu (đã chốt).** AI khai một lần nền, người, đồ vật và chỗ đứng, sau đó chỉ khai thứ thay đổi. Code tính mỗi lúc có gì ở đâu. Vật giữ nguyên tới khi có thay đổi, sửa ở trước thì phía sau đổi theo. Cut cần bày khác thì ghi riêng, hết cut trở lại như cũ.

**Chức năng 3, ghi hành động (đã chốt).** Mỗi hành động ghi ai, làm gì, bắt đầu lúc nào, kéo dài bao lâu. Lúc bắt đầu bám theo **chữ trong lời đọc**, không theo giây, hoặc nối ngay sau một hành động khác. Code đổi ra giây bằng `secondOf` sẵn có. Đọc lại bằng giọng khác thì hành động tự đi theo. Mốc từng chữ đã có sẵn với giọng Edge: 22 câu đã đọc, 326 chữ, đủ 326 mốc **[đo 2026-12-28]**. Giọng không cho mốc thì code chia đều theo số chữ cái như hiện nay.

**Chức năng 4, đặt máy quay (đã chốt).** Mỗi cut ghi bắt đầu ở chữ nào, nhìn vào ai, cỡ khung nào: toàn cảnh, trung, cận, đặc tả. Code tính ra tọa độ và độ phóng, nên dời nhân vật thì máy nhìn theo. Đạo diễn vẫn đổi được độ rộng và độ lệch. Thêm ba khả năng, làm theo thứ tự:

1. **Nhiều chặng trong một cut,** mỗi chặng bám theo chữ trong lời đọc.
2. **Đi theo vật** đang di chuyển.
3. **Nền xa gần:** lớp nền xa trôi chậm hơn lớp gần. Chỉ dùng khi tranh nền có nhiều lớp. Trong 2.166 tranh nền có 321 tranh (15%) vẽ từ hai lớp trở lên **[đo 2026-12-28]**. Chưa biết bao nhiêu tranh tách được xa gần, vì chỉ mục không nói lớp nào là gì, phải mở ra nhìn.

Không quay vòng quanh nhân vật, vì tranh phẳng.

**Chức năng 5, xem hình và tự sửa (đã chốt).** Xem ở ba mốc:

1. **Bày xong sân khấu:** một hình toàn cảnh có thước. Bắt lỗi chỗ đứng, cỡ, lơ lửng, che nhau trước khi xuất beat nào.
2. **Xong mỗi beat:** các cut của beat, thêm dải hình nếu có chuyển động. Qua mốc này thì beat được giao đi xuất.
3. **Xong cả cảnh:** mỗi cut một hình đặt cạnh nhau. Sửa tối đa 3 vòng, chỉ tính ở mốc này. Chỉ beat có hình đổi phải xuất lại.

**Chức năng 6, hỏi thêm tranh (đã chốt).** Tối đa 3 món mỗi cảnh. Món đã lên hình ở cảnh trước thì đạo diễn không được tự đổi sang món khác, chỉ bạn đổi được khi góp ý. Món lần đầu xuất hiện thì được đổi, và các cảnh sau dùng theo. Khi truyện làm món đã lên hình đổi trạng thái, chỉ dùng trạng thái có sẵn của chính món đó. Thiếu thì báo, ví dụ kho chỉ có cốc nguyên khi truyện cần cốc vỡ.

**Chức năng 7, giao beat đi xuất (đã chốt).** Beat qua mốc xem thứ hai thì được giao cho `scene.render`.

Dự án đã xem:

- [Cutscene Agent](https://arxiv.org/html/2604.25318v1) (Unreal, MCP): hành động từng nhân vật và máy quay nằm ở các rãnh riêng, tính theo giây của cả cảnh. Trạng thái cảnh tự gửi cho AI trước mỗi bước. Một đạo diễn điều phối các AI chuyên môn. Bài không so một AI với nhiều AI trong phần đọc được.
- [FilmAgent](https://arxiv.org/html/2501.12909v1) (Unity): nhiều AI 3,98 điểm, một AI 3,04 trên thang 5, với 15 ý tưởng. Chúng góp ý trên chữ, không nhìn hình.
- [Mind-of-Director](https://arxiv.org/html/2603.14790v1) (Unity): đặt chỗ đứng, rồi chuyển động, rồi máy quay. Dùng mẫu góc máy có tham số.
- [Blender MCP](https://github.com/ahujasid/blender-mcp) và [FableCut](https://github.com/ronak-create/FableCut): xem được dải hình theo thời gian. FableCut sửa bằng thay đổi nhỏ, không ghi lại cả file.

## Từng block

Có 23 block: 19 đang nối vào phim, 4 không nối.

**Hai nhóm về tranh (đã chốt):**

- **Nhóm tìm tranh:** `casting.asks`, `asset.scout`, `asset.index`, `asset.sheet`, `asset.describe`, `asset.cast`, `casting.join`. Chỉ phục vụ việc tìm trong kho.
- **Nhóm làm tranh** gồm `asset.edit`, `asset.generate`. Tạm để sau, kể cả khi kho thiếu.

| Block | Việc | Thay đổi |
|---|---|---|
| `story.facts` | Đạo diễn toàn phim, lập DirectorBook trong `StoryFacts` | Chia cảnh và beat, ghi ý đồ mức 2, điều phải thấy, mục đích từng món và liên kết xuyên cảnh |
| `gate.approve` | Nơi bạn duyệt | Bỏ cổng truyện. Cổng tranh chỉ hiện khi có cảnh thiếu nơi chốn. Cổng cảnh không chờ nữa, chỉ để góp ý khi bạn muốn |
| `asset.scout` | Tìm file trong kho có thể hợp | **Bỏ**, tìm thẳng trên cả kho thay nó |
| `asset.index` | Đọc file PSD | Đã chạy cho cả kho 7.696 file, 97 file không đọc được **[đo 2026-12-28]**. Chỉ chạy lại khi kho có file mới |
| `asset.sheet` | Vẽ ảnh xem thử của file | Chạy cho cả kho, ngoài phim |
| `asset.describe` | Viết thẻ mô tả cho file | Chỉ tả món được chọn, chạy sau `asset.cast` |
| `casting.asks` | Soạn yêu cầu tìm tranh | Gom **phải có** và **nên có** từ các điều phải thấy, cho cả nơi chốn và đồ vật |
| `asset.cast` | Chọn tranh | Tìm trên cả kho bằng tên và hình. Đọc mục đích, phải có, nên có. Đạo diễn gọi được |
| `asset.edit` | Sửa ảnh | Tạm tách khỏi luồng phim |
| `casting.join` | Gom các lựa chọn, ghi chỗ thiếu | Giữ |
| `face.list` | Liệt kê bộ mặt cần tả | Nhận thẳng kết quả gom tranh, không chờ duyệt |
| `face.sheet` | Vẽ bảng mặt | Giữ |
| `face.describe` | Tả từng nét mặt | Giữ |
| `face.tell` | Gắn lời tả vào mặt | Nhận thẳng kết quả gom tranh, không chờ duyệt |
| `audio.timing` | Đọc tiếng, đo mốc giây | Giữ, chạy ngay sau chia đoạn |
| `scene.pack` | Gói ý đồ, tranh và mốc đọc cho một cảnh | Món thiếu thì hạ thành "nên thấy", không chờ bạn trả lời |
| `scene.direct` | Dựng sân khấu, hành động và camera theo DirectorBook | Sáng tạo trong giới hạn truyện gốc. Hỏi thêm tranh có sẵn qua `asset.cast`. Xong beat thì cho xuất. Sửa đúng nội dung được góp ý |
| `scene.render` | Xuất cảnh | Dùng lại hình các beat không đổi, ghép đúng phiên bản và trộn tiếng một lần |
| `video.render` | Ghép phim | Giữ |
| `scene.review` | Soát | Không nối vào phim |
| `scene.watch` | Xem lại phim | Không nối vào phim |
| `scene.board` | Phác bảng phân cảnh | Không nối vào phim |
| `asset.generate` | Tạo ảnh mới | Chưa nối, bàn sau |

## Cách làm ở những chỗ khó

**Đạo diễn gọi block khác.** Antigravity cắt mọi lần gọi ở đúng 180 giây **[đo]**, còn chọn tranh thường mất 216 giây, sửa ảnh 418 giây **[đo]**. Vì vậy mỗi lần hỏi chờ tối đa 150 giây. Chưa xong thì trả lời "đang làm", đạo diễn dựng cut khác rồi hỏi lại đúng câu cũ để nhận kết quả. Block được hỏi dùng chỗ chạy của đạo diễn, để hai bên không chờ nhau mãi. Thời gian chờ không tính vào giờ của đạo diễn. `ask` thay công cụ `cast.refuse` và đường trả việc `direct → cast`.

**Tối đa 3 món mỗi cảnh (đã chốt).** Hỏi lại đúng câu cũ để lấy kết quả thì không tính thêm. Hết lượt thì đạo diễn dựng bằng những gì đang có và ghi rõ còn thiếu món nào, để bạn thấy trên trang phim.

**Xuất theo beat.** Phần hình xuất theo beat, không có tiếng. Tiếng trộn một lần cho cả cảnh lúc ghép, vì nhạc chạy suốt cảnh. Tính lại trạng thái chưa chắc phải xuất lại hình. Nếu hình của beat không đổi thì dùng lại file cũ. Beat mở đầu bằng chuyển mờ còn phụ thuộc vào hình cuối của beat trước. Hình cuối đó thay đổi thì xuất lại cả beat chuyển mờ.

**Sửa đúng chỗ.** `Feedback` thêm danh sách cut mà lời góp ý nói tới. Ô `about` giữ nguyên, vì bộ chạy dùng nó để biết trả việc về đâu.

**Thư viện khai báo.** `packages/sketch` gom phần đọc và sửa khai báo đang nằm trong `scene.direct`. Đạo diễn chỉ chỉnh sửa `Sketch` của cảnh. Sân khấu quản lý các vật (`ThingSketch`) và góc nhìn. Dòng thời gian lưu hành động. `CutSketch` chọn góc nhìn, điều khiển camera và lưu các điều chỉnh riêng của cut. Code tính trạng thái tại từng mốc rồi tạo `ScenePlan` đầy đủ cho engine hiện tại. Dữ liệu vẫn lưu bằng JSON.

**Tìm tranh (đã chốt).**

```
yêu cầu 5 ô → tìm trong CẢ KHO bằng tên file và bằng hình → khoảng 20 hình → AI nhìn và chọn → viết thẻ cho món được chọn
```

- Tìm bằng hình dùng SigLIP 2 bản nhỏ, chạy trên máy, không train. AI hỏi bằng tiếng Trung cho tên file, tiếng Anh cho hình.
- Cả kho được vẽ ảnh và xem một lần, ngoài phim. File nhiều món thì tách từng món.
- `asset.scout` bị bỏ. `asset.describe` chỉ tả món được chọn.
- **Chốt ngày 2026-12-28.** Trước mắt chỉ lấy tài nguyên có sẵn. AI xem hình, chọn món đáp ứng các điều phải có hoặc ghi thiếu kèm lý do và các ứng viên đã loại. Kết quả đi thẳng tới `casting.join`. Không tự đổi màu, sửa, ghép hay tạo mới, kể cả khi tìm lại. Ví dụ, nếu chỉ có mèo trắng thì báo thiếu Mun lông đen.
- Số liệu **[đo 2026-12-27]**: mới 128 trong 7.696 file có thẻ, 14 trong 70 lần chọn ra "không có". Thử SigLIP 2 bản nhỏ chạy trên máy (`data/thu-siglip/`): 45 món biết trước đáp án, giấu giữa 2.565 hình. Tỉ lệ có đáp án khi lấy 10 kết quả đầu: chỉ tên file (hỏi tiếng Trung) 91%, chỉ hình (hỏi tiếng Anh) 87%, gộp hai cách 100%. Hỏi bằng tiếng Việt thì cả hai đều kém. Phần tên file có thể được chấm cao hơn thật, vì câu hỏi tiếng Trung viết sau khi đã thấy tên file. Xem hình mất khoảng 1,1 giây một luồng, cả kho ước 50 phút với ba luồng, chưa kể vẽ ảnh.
- Chưa kiểm: tỉ lệ trúng trên cả kho, và AI chọn từ 20 hình có đúng không. Đề thi `asset.cast` phải chạy lại.

## Tôi tự chọn, bạn chưa chốt

- Ở cổng cảnh có hai hướng: sửa cảnh này, hoặc đổi tranh cho cả phim.

## Còn để ngỏ

- **`story.facts` chạy bằng neon qua Antigravity** (`gemini-4-neon-medium`), không gọi API. Người dùng xác nhận đang dùng neon. Ba lần làm phim trước nó chạy bằng neon, mỗi lần 69–98 giây **[đo]**. Điểm 7/10 là của model API cũ, neon chưa thi. Khi làm thì thêm block này vào mục `ide` của `config/models.json`.
- **Nhóm làm tranh** (`asset.edit`, `asset.generate`): bạn cho để sau.
- **`dataset-v4` của FLA-Studio** không dùng cho việc tìm: 4.020 mẫu nét vẽ, 129 mẫu có mô tả, tất cả đang `training_allowed=false`. Để dành cho `asset.generate`.
- **Kho tay nghề (RAG) cho đạo diễn:** cách chia cut hay, góp ý cũ của bạn. Bạn đã nêu, mình chưa bàn.

## Rủi ro

- `story.facts` chưa thi bằng neon (7/10 là điểm của model API). Bỏ duyệt thì lỗi của nó đi thẳng xuống đạo diễn.
- Bỏ duyệt tranh và duyệt cảnh thì món chọn sai chỉ lộ ra ở phim cuối.
- Xuất theo beat đã đo (BLUEPRINT 19.12): xuất mới chậm thêm vài giây mỗi beat, sửa một beat thì nhanh hơn. Chưa đo lúc máy vừa vẽ hình cho đạo diễn vừa xuất, có thể làm nhau chậm.

## Đạt khi

1. Từ lúc đưa truyện tới lúc có video cuối, bạn không phải bấm gì, trừ ngoại lệ ở trên.
2. Dời điểm cắt giữa lúc cốc rơi vẫn giữ đúng quỹ đạo và thời điểm vỡ. Sửa riêng bố cục `b6.2` không đổi vị trí mảnh cốc ở `b6.3`. Đổi tay cầm điện thoại ở `b7.2` được kế thừa sang `b8`. Chỉ xuất lại beat có hình thay đổi, kể cả do chuyển mờ.
3. Đạo diễn đổi được tranh giữa chừng mà không mở phiên mới, và video dùng đúng tranh mới.
4. Đề thi của mọi block bị đổi vẫn đạt không kém hiện nay.

## Thứ tự làm

| Bước | Việc | Tốn model |
|---|---|---|
| 1 | Bỏ hai cổng duyệt. **Xong 2026-12-28** | Không |
| 2 | Xuất theo beat, đo thời gian. **Xong 2026-12-28**, trừ việc giao beat khi đạo diễn còn đang làm: thuộc bước đổi đạo diễn | Không |
| 3 | Chuyển phần khai báo sang `packages/sketch`, tách hành động khỏi camera và tính phần phụ thuộc giữa các beat. **Thư viện và engine xong 2026-12-28** | Không |
| 3b | Đổi công cụ của `scene.direct` sang `Sketch`: bày sân khấu, ghi hành động, đặt máy quay. **Xong 2026-12-28**: dựng thử một cảnh, người dùng xem và chọn giữ bản mới | Có, một lần dựng thử |
| 4 | Góp ý theo cut, không bắt buộc: chỉ khi bạn muốn sửa phim đã xong | Có, một lần sửa thử |
| 5 | Yêu cầu tranh 5 ô, tìm bằng tên và hình | Có, đề thi chia đoạn và chọn tranh |
| 6 | Đạo diễn gọi block khác | Có, đề thi đạo diễn |
| 7 | Một phim thật | Có |

Bước nào tốn tiền hoặc hạn mức thì hỏi bạn trước. Mỗi bước sửa bản vẽ và tăng `version` của block bị đổi trong cùng thay đổi.

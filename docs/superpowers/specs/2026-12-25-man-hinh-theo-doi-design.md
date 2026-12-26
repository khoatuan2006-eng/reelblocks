# Màn hình theo dõi

Trạng thái: **phần 1 (Theo dõi) đã viết. Phần 2 và 3 chưa làm,** chờ người dùng dùng thử phần trước. Bản phác bấm thử được: `data/man-hinh/man-hinh-theo-doi-3.html` (không commit, chỉ để xem, không dùng lại code). Bản phác sai một chỗ: nó cho cảnh 2 dựng trong lúc cảnh 1 còn chờ duyệt.

## Vì sao

Lệnh `npm run film` chạy nhiều block, có khi hàng chục phút. Trang duyệt hiện chỉ cho biết tên bước và xong hay hỏng. Người dùng muốn:

- nhìn thấy ngay sản phẩm của từng block, xem được thứ nó nhận vào và trả ra;
- biết AI đang làm gì, nhất là khi việc do IDE làm;
- nạp khóa API trên giao diện;
- làm lại riêng một block mà không động tới phần khác.

**Coi là hỏng nếu:** người dùng không nhận ra phim đang chờ mình; trang nói "đang làm" trong khi không biết chắc; hoặc xem trang làm thay đổi kết quả phim.

## Không làm

- Không kéo thả, không tự nối dây. Thứ tự nằm trong `flows/*.flow.json`.
- Không dựng cảnh sau khi cảnh trước chưa duyệt. Luật ở mục 8.4 của bản vẽ giữ nguyên, vì đạo diễn dùng trạng thái cuối của cảnh trước.
- Không chỉnh tay cut hay hình trên trang này.
- Không mở trang ra ngoài máy. Vẫn chỉ `127.0.0.1`.
- Không chấm thẩm mỹ trên trang.
- Không hiện hay chỉnh chi phí trên trang. Trần tiền vẫn do `--usd` của lệnh quyết định như hiện nay.

## Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **Nâng trang duyệt thành màn theo dõi (chọn)** | Một chỗ cho cả xem và duyệt. Dùng lại cổng, mã bảo vệ và cách gửi file đang có | Trang duyệt cũ phải thay cả |
| Làm trang theo dõi riêng, giữ trang duyệt | Không đụng phần đang chạy | Hai trang cùng việc, trái luật "mỗi việc một cách làm" |
| Dùng React Flow hay công cụ có sẵn như ComfyUI | Có sẵn sơ đồ, kéo thả | Thêm bước build, thêm gói. Thứ mạnh nhất của nó là kéo thả thì không cần |

Bản vẽ (mục 3.3) hẹn "cần sơ đồ thì mới xét React". Bản phác cho thấy HTML và JS thường làm được sơ đồ này, nên giữ nguyên, và sửa dòng đó trong bản vẽ.

## Ba phần, làm lần lượt

Mỗi phần dùng được ngay, có kế hoạch riêng, và phần sau chỉ bắt đầu khi bạn đã dùng thử phần trước.

1. **Theo dõi:** sơ đồ, input và output, Quá trình, tình trạng IDE, duyệt tại chỗ, mở lại phim cũ.
2. **Cài đặt:** khóa, ai làm block nào.
3. **Làm lại từng block:** làm lại, đổi model cho riêng một chỗ, so hai lần.

---

## Phần 1. Theo dõi

### Người dùng thấy gì

**Trên cùng** luôn có tên phim và các việc cần chú ý: việc hỏng (đỏ), việc chờ duyệt (vàng), việc đang chạy kèm đồng hồ. Bấm là tới đúng node. Tên tab trình duyệt có số việc chờ.

**Sơ đồ.** Mỗi block trong flow là một node và hiện luôn sản phẩm:

| Node | Mặt node hiện |
|---|---|
| Truyện, `story.facts`, `asset.scout` | Chữ rút gọn |
| `asset.sheet`, `asset.describe`, `asset.cast` | Ảnh |
| `audio.timing` | Câu đọc và nút nghe |
| `scene.direct` | Một khung cho mỗi cut |
| `scene.review` | Thấy rõ mấy trên mấy điều, góp ý đầu tiên |
| `scene.render`, `video.render` | Video |
| `asset.index`, `casting.join`, `scene.pack` | Node nhỏ, bấm vào mới xem |
| `gate.approve` | Nút duyệt |

- Block chạy cho nhiều thứ (tả 11 file, chọn 7 tài nguyên) là **một** node ghi "7 trên 11". Bấm vào thì chọn từng thứ ở bảng bên phải.
- Dây nối vẽ theo `in` và `after` trong file flow, không chép tay. Riêng **chỗ đặt** của từng node là một bảng nhỏ trong trang; một test bảo đảm mọi node của hai flow đều có chỗ.
- Trạng thái: chưa tới lượt, đang chạy, chờ bạn, hỏng, xong. Cảnh sau ghi rõ "chờ duyệt cảnh 1".
- Cảnh đã duyệt thu thành một hàng. Thu nhỏ thì chữ dài rút còn một ý, tên node giữ cỡ đọc được.
- Lăn để di chuyển, Ctrl và lăn để phóng to. "Đi theo việc đang chạy" đưa khung nhìn tới việc hỏng, rồi việc chờ duyệt, rồi việc đang chạy; kéo tay thì tắt.

**Bảng bên phải** khi bấm một node, có bốn thẻ:

- **Nhận vào** và **Trả ra**: vẽ theo kiểu dữ liệu. Kiểu chưa có cách vẽ riêng thì hiện JSON. Node đã làm nhiều lần thì chọn được từng lần, lần bị trả lại kèm nguyên văn góp ý.
- **Quá trình**: chỉ block `agent`, xem dưới đây.
- **Dữ liệu gốc**: JSON nguyên vẹn.

**Duyệt** mở gần toàn màn hình, giữ đủ mọi khả năng của trang duyệt hiện nay:

- **Truyện:** sửa được như hiện nay.
- **Tài nguyên:** duyệt một lần cho cả phim. Thứ tự: thứ kho không có (phải trả lời), món dùng chung nhiều cảnh, rồi món riêng từng cảnh. Trả lại được từng món kèm góp ý; món khác giữ nguyên. Một lần bấm chỉ là duyệt hoặc trả lại, nên các câu trả lời đã điền cho chỗ thiếu được trang giữ lại tới lần duyệt sau.
- **Cảnh:** video lớn, bấm từng cut để xem từ đó, góp ý của người soát ở bên cạnh.
- Lệnh còn chạy dở thì nút duyệt mờ và nói rõ đang đợi việc nào. Đây là luật đang có.

### Quá trình: AI đang làm gì

Mọi thao tác của người làm, API hay IDE, đều đi qua `AgentJob.use`. Lối thứ hai duy nhất là `handInAsItLies`, khi hết giờ thì nộp bản đang nằm trên bàn. Ghi sổ ở hai chỗ đó, một lần cho cả hai đường:

| Ghi khi | Nội dung |
|---|---|
| Có người nhận việc | tên người làm |
| Dùng công cụ xong | tên công cụ, đầu vào, chữ và ảnh trả về, bị từ chối hay không, mất bao lâu |
| Nộp bài | tự nộp hay nộp vì hết giờ; được nhận, hay bị trả lại kèm danh sách lỗi |

Ảnh chỉ ghi tên file, không chép lại. Lời model nói ở đường API đã có sẵn trong sổ (`asked`), trang ghép vào cùng dòng thời gian.

Trang hiện thành từng dòng có giờ, câu dễ hiểu và ảnh nhỏ. Công cụ chưa có câu riêng thì hiện tên và đầu vào. Với `scene.direct` đang chạy, mặt node dùng ảnh mới nhất mà công cụ đã trả về.

**Không thấy được** suy nghĩ của IDE giữa hai thao tác. Trang không đoán, chỉ ghi "thao tác cuối cách đây 40 giây".

### Tình trạng IDE

Bàn việc (`WorkDesk`) nhớ lần cuối có IDE hỏi việc hay dùng công cụ. Trang hiện một trong bốn câu, chỉ khi lệnh có `--ide` hoặc `--agy`:

| Câu | Khi nào |
|---|---|
| Chưa có IDE nào vào | Chưa ai hỏi việc từ lúc lệnh chạy. Kèm hướng dẫn: mở IDE ở `ide-workspace/` |
| Đang chờ việc | Đã có IDE hỏi việc, hiện không giữ việc nào. Kèm giờ hỏi gần nhất |
| Đang làm | Có việc đã nhận |
| Im lặng | Có việc đã nhận nhưng 3 phút không có thao tác nào |

"Im lặng" chỉ để báo. Trang không tự dừng việc; hạn giờ trong `budget` vẫn lo chuyện đó. Với `--agy`, trang ghi thêm lời cuối của Antigravity khi nó dừng mà chưa nộp.

### Mở lại phim cũ

`npm run monitor` mở cùng trang đó mà không chạy gì: chọn một phim đã làm và xem lại. Không có nút duyệt, trả lại hay chạy lại.

Để làm được, mỗi lần chạy phải ghi thêm phim nào (tên, file flow) và từng bước đã tới đâu, kèm mã việc. **Phim làm trước khi có phần này không mở lại được**, trừ khi chạy lại lệnh `film` của nó: việc cũ được dùng lại, không tốn tiền.

Một lúc chỉ có một trang trên cổng 4311. Đang có lệnh `film` thì `monitor` nói rõ và dừng.

### Sửa ở đâu

| Chỗ | Việc |
|---|---|
| `packages/core/agent.ts` | Báo ra mỗi thao tác khi nó xong |
| `packages/core/runner.ts`, `store.ts` | Ghi các dòng mới vào `events`: bắt đầu, nhận việc, thao tác, bước, phim. `JobResult` có thêm mã việc. Có cách đọc sổ của một việc và danh sách phim |
| `packages/core/flow.ts` | `Step` có thêm trạng thái đang chạy và mã việc; cho đọc các node và dây |
| `packages/core/ide.ts` | Nhớ lần cuối có người liên lạc |
| `apps/ui/server.ts` | Thêm đường đọc: sơ đồ, một việc, sổ của một việc từ dòng thứ mấy. Giữ nguyên cách bảo vệ và ba lệnh ghi đang có |
| `apps/ui/` (trang) | Thay trang cũ. Tách thành vài file JS nhỏ: sơ đồ, bảng bên phải, màn duyệt, cách vẽ từng kiểu dữ liệu |
| `apps/cli/monitor.ts` | Lệnh mới |

Trang vẫn hỏi máy chủ định kỳ như hiện nay, chỉ lấy phần mới. Lõi đang 1.685 dòng, trần là 2.000; phần này không được làm lõi vượt trần.

**Không được đổi khóa dùng lại của việc nào.** Thêm sổ không được làm việc đã trả tiền phải làm lại.

### Khi có trục trặc

- Lệnh dừng: trang nói lệnh đã dừng, giữ nguyên thứ đang hiện và chữ đang gõ.
- Dòng "bắt đầu" không có dòng kết thúc vì lệnh bị tắt ngang: khi mở lại thì hiện "dừng giữa chừng", không hiện "đang chạy".
- Ghi sổ thao tác bị lỗi thì cảnh báo ở cửa sổ lệnh, không làm hỏng việc của block.
- File ảnh hay video đã bị xóa khỏi `data/`: hiện ô "không còn file", phần khác vẫn xem được.

---

## Phần 2. Cài đặt

Mở từ nút trên trang, cả trong `film` lẫn `monitor`.

### Khóa

- Có hai ô: Gemini (nhận nhiều khóa) và Claude. **Người dùng tự dán khóa.** Lưu xong chỉ hiện 4 ký tự cuối. Máy chủ không bao giờ gửi khóa đầy đủ về trang.
- **Thử khóa** gọi lệnh liệt kê model của nhà cung cấp, không hỏi model nên không tốn tiền. Có nút xóa từng khóa.
- Khóa được Windows mã hóa theo tài khoản đang đăng nhập (DPAPI) và nằm trong `data/`, ngoài Git. Lúc mã hóa, khóa đi qua đầu vào của tiến trình, không nằm trên dòng lệnh.
- Đây thành **chỗ đọc khóa duy nhất**; biến môi trường không còn được đọc. Máy đã đặt `GEMINI_API_KEY` thì trang có nút "Chuyển khóa đang có vào đây". Các luật về khóa hỏng và hết hạn mức ở mục 14 giữ nguyên.
- Antigravity không dùng khóa. Trang chỉ ghi đã đăng nhập hay chưa, và lệnh `agy login` để người dùng tự chạy.

**Giới hạn:** mã hóa này chống việc file bị chép đi hoặc người dùng khác trên máy đọc. Nó không chống được một chương trình chạy bằng chính tài khoản của bạn. Phần này chỉ chạy trên Windows; máy khác Windows thì trang nói chưa hỗ trợ.

### Ai làm block nào

- Bảng các block `agent`: API hay IDE, và model API nào. Trang sửa thẳng `config/models.json`, nên thay đổi hiện trong Git. Chỉ chọn được model đã khai giá trong file đó.
- **Trước khi lưu, trang báo số việc của phim đang mở sẽ phải làm lại.** Đổi model là đổi người làm, nên việc cũ của block đó không dùng lại được. Muốn thử model khác ở một chỗ thì dùng phần 3.
- Chọn IDE chỉ có tác dụng khi lệnh có `--ide` hoặc `--agy`. Không có thì trang nói rõ.

---

## Phần 3. Làm lại từng block

- Nút **Làm lại** có ở block `agent` đã xong. Block code cho cùng đầu vào thì ra cùng kết quả nên không có nút này; việc hỏng thì dùng "Chạy lại" như hiện nay.
- Khi làm lại, chọn được người làm khác **chỉ cho chỗ đó**, ví dụ chỉ cảnh 2.
- Kết quả cũ không mất. Bảng bên phải đặt hai lần cạnh nhau, chọn dùng lần nào.
- Bước sau chỉ làm lại nếu đầu vào của nó đổi thật. Cảnh đã duyệt mà nội dung đổi thì phải duyệt lại. Trang báo trước những bước có thể bị ảnh hưởng.
- Lựa chọn được ghi theo phim và theo chỗ, nên tắt lệnh rồi mở lại vẫn còn. Chỗ không bị làm lại thì khóa dùng lại không đổi.
- Chỉ người dùng bấm được, qua cùng lớp bảo vệ với nút duyệt.

---

## Bảo vệ

- Mã vào trang vẫn tạo mới mỗi lần chạy, chỉ đưa cho trình duyệt. IDE, MCP và block không nhận được mã này.
- Sổ, input và output là dữ liệu từ model: trang chỉ đưa vào dưới dạng chữ, không bao giờ dưới dạng HTML.
- Cửa cho IDE (cổng 4310) không có thêm quyền nào.
- Khóa không xuất hiện trong sổ, lỗi hay nhật ký.

## Kiểm tra

Không cần kho PSD và không gọi model.

- **Lõi:** việc qua API giả và IDE giả ghi ra cùng một dạng sổ; thao tác bị từ chối cũng được ghi; khóa dùng lại trước và sau thay đổi giống hệt nhau; phim mở lại từ sổ cho ra đúng các bước.
- **Tình trạng IDE:** đủ bốn câu, với đồng hồ giả.
- **Máy chủ:** mọi đường mới từ chối yêu cầu không có mã; `monitor` không nhận lệnh ghi nào.
- **Trang:** mọi node của hai flow có chỗ đặt. Bấm thử trên trình duyệt với phim "Ngọn đèn cuối phố", ở khung rộng và hẹp.
- **Phim dài:** một phim giả 12 cảnh, để chắc sơ đồ vẫn dùng được.
- **Khóa:** lưu rồi đọc lại đúng; file lưu không chứa khóa dạng chữ; máy chủ không trả khóa đầy đủ.
- Không block nào đổi cách trả lời, nên không cần tăng `version` hay thi lại.

## Sửa trong bản vẽ

Mục 3.3 (dòng UI), 6 (Quá trình, tình trạng IDE), 14 (chỗ giữ khóa), 16 (mốc 5: sơ đồ đã làm, kéo thả vẫn để sau), 19.5 (trang duyệt). Bảng lệnh trong `AGENTS.md` thêm `monitor`; phần 2 sửa thêm câu về `GEMINI_API_KEY`.

## Mình tự quyết, bạn sửa được

- Mốc "Im lặng" là 3 phút.
- Lệnh xem lại tên là `npm run monitor`.
- Khóa chuyển hẳn khỏi biến môi trường.
- Làm trên nhánh riêng, bắt đầu sau khi phần vung tay đã được commit, vì cả hai cùng sửa `BLUEPRINT.md` và file flow.

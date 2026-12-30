# Bản vẽ dự án: xưởng phim truyện tranh động chạy bằng block

Ngày lập: 2026-12-23. Đây là bản vẽ của repo này. Tiến độ từng mốc được đánh dấu ở mục 16.

Repo cũ (`D:\Doyin`, nhánh `codex/module-boundaries`, commit `ae74002`) chỉ còn để đối chiếu và lấy lại một số phần đã chạy tốt. Trong tài liệu này, đường dẫn có tiền tố `cũ:` là file trong repo cũ.

Quy ước: **[đo]** là số đã đo trên repo cũ, **[ước]** là ước tính cần đo lại, **[đề xuất]** là lựa chọn thiết kế có thể đổi.

---

## 1. Mục tiêu

Đưa vào một truyện chữ, nhận về một phim truyện tranh động có giọng đọc. Phim tự chạy tới hết; con người xem xong muốn sửa cảnh nào thì góp ý cảnh đó.

Hệ thống phải có bốn tính chất:

1. **Ghép được.** Quy trình là các block nối với nhau. Thay, thêm hoặc nâng cấp một block không phải sửa block khác.
2. **Nhìn được.** Agent làm hình phải xem khung hình đã render rồi mới sửa hoặc nộp.
3. **Không đi tắt được.** API hay IDE đều vào quy trình qua cùng một cửa. Kiểm tra, render và duyệt do bộ chạy làm, không do agent tự khai.
4. **Đo được.** Mỗi block có đề thi riêng. Bản mới phải thắng bản cũ trên đề thi mới được thay.

**Chưa làm ở giai đoạn đầu:** kéo thả để tạo quy trình, Docker, chạy nhiều máy, nhiều người dùng, trình chỉnh keyframe bằng tay, tự đăng video.

---

## 2. Vì sao làm repo mới

| Quan sát ở repo cũ | Hệ quả cho thiết kế mới |
|---|---|
| Phần agent dài khoảng 27.000 dòng và import thẳng 43 file nội bộ của Studio, kho, dự án **[đo]** | Block chỉ biết hợp đồng dữ liệu và công cụ được cấp |
| 6/8 lượt API thật dừng trước khi có ảnh nào: 5 do guard, 1 do JSON hỏng **[đo]** | Render sớm. Guard chỉ chặn lỗi khách quan |
| 37/50 luật đo trên JSON, 5 luật đo trên khung hình **[đo]** | Thẩm mỹ do reviewer nhìn ảnh, không do code |
| Casting dùng regex và tìm từ khóa, không gọi model | Casting là block agent có công cụ xem ảnh |
| Hai vòng điều khiển song song cho IDE và API | Một bộ chạy, hai loại người thực hiện |
| Reviewer cho qua cảnh có nhân vật trống mặt | Reviewer phải qua đề thi trước khi được tin |
| Ở EP09 S03, reviewer ghi "tay vẫn trống vì chưa có ảnh Samehada" nhưng vẫn kết luận đạt **[đo]** | Code tính kết luận từ từng điều phải thấy. Tài nguyên còn thiếu phải đến tay bạn trước khi dựng (mục 7.3) |
| Mỗi góp ý đo được lại thành một luật code | Góp ý đi vào kho tay nghề, không vào code |

---

## 3. Kiến trúc

```mermaid
flowchart TB
  subgraph NGUOI["Người và agent"]
    UI["UI: xem, duyệt, góp ý"]
    MCP["Cửa MCP cho IDE"]
    API["Người thực hiện qua API"]
  end
  subgraph LOI["Lõi: không biết gì về phim"]
    RUN["Bộ chạy"]
    REG["Sổ đăng ký block và flow"]
    ST["Kho kết quả + sổ sự kiện"]
    BUD["Ngân sách"]
  end
  subgraph BLK["Các block"]
    B1["story.*"]
    B2["asset.*"]
    B3["audio.*"]
    B4["scene.*"]
    B5["video.*"]
  end
  subgraph DV["Dịch vụ dùng chung"]
    ENG["engine: compiler + renderer"]
    AST["assets: kho PSD"]
    KNO["knowledge: tìm theo chữ và nghĩa"]
    MOD["models: bộ nối model"]
  end
  UI --> RUN
  MCP --> RUN
  RUN --> API
  RUN --- REG
  RUN --- ST
  RUN --- BUD
  RUN --> BLK
  BLK -->|"công cụ được cấp"| DV
```

### 3.1 Bố cục thư mục

```
reelblocks/
  BLUEPRINT.md, AGENTS.md, TASKS.md
  packages/
    core/                   bộ chạy, flow, cổng duyệt, kho kết quả, ngân sách, bàn việc cho IDE
    contracts/              kiểu dữ liệu giữa các block (zod)
    sketch/                 khai báo một cảnh và tính ra các cut
    engine/                 vẽ khung hình, trộn tiếng, xuất video
    assets/                 đọc, vẽ, xem và trích PSD; đọc thư mục âm thanh
    audio/                  giọng đọc, mỗi dịch vụ một file
    knowledge/              tìm kiếm theo chữ và theo nghĩa
    models/                 bộ nối từng nhà cung cấp model, và model embedding chạy tại máy
  blocks/
    scene.direct/
      block.ts              khai báo và phần chạy
      role.ts, rules.ts…    tách ra khi block.ts dài
      exam/exam.ts          đề thi và đáp án
    asset.cast/ …
  flows/
    film.flow.json          cả phim
    scene.flow.json         một cảnh, để thử
  apps/
    cli/                    các lệnh, và shelf.ts: danh sách block mà flow được gọi tên
    ui/                     màn theo dõi và duyệt trên 127.0.0.1
    mcp/                    bốn công cụ cho IDE
  examples/                 cảnh mẫu tự đặt, dùng cho đề thi và lệnh thử
  ide-workspace/            nơi mở IDE, chỉ có cấu hình MCP, khóa và lời dặn
  config/                   models.json, limits.json, paths.local.json (không commit)
```

### 3.2 Luật phụ thuộc

- `core` không import `blocks`, `engine`, `assets`.
- Block không import block khác. Chúng chỉ gặp nhau qua `contracts`.
- Block không mở SQLite, không đọc đường dẫn ổ đĩa, không gọi model trực tiếp. Nó dùng công cụ mà bộ chạy đưa vào.
- `engine` không biết gì về LLM.
- `sketch` chỉ có phép tính, chỉ import `contracts` và `core`. Block và `engine` được import nó.
- Không dùng junction hoặc symlink giữa các thư mục code. Các package gọi nhau bằng tên `#core`, `#contracts`, `#assets`, khai trong `imports` của `package.json`.

`tests/boundaries.test.ts` quét import để giữ các luật này. Block được import **kiểu** trả về của công cụ, không được import code của nó.

### 3.3 Công nghệ

| Phần | Chọn | Lý do |
|---|---|---|
| Ngôn ngữ | TypeScript chạy thẳng trên Node 22 | Node 22.19 trên máy chạy được `.ts` không cần build **[đo]** |
| Kiểu dữ liệu | zod 4 | Một khai báo dùng cho cả kiểm tra lẫn mô tả công cụ cho model |
| Lưu trữ | SQLite + thư mục file theo mã băm | Đã quen ở repo cũ, không cần cài máy chủ |
| UI | Một trang HTML và JS thường, không có bước build | Sơ đồ phim, bảng chi tiết và các màn duyệt vẫn làm gọn được bằng HTML thường. Tới lúc cần kéo thả (mốc 5) thì mới xét React |
| Hình | `@napi-rs/canvas` | Không cần trình duyệt |
| Hiệu ứng viết sẵn cho card đồ họa | `gl` | Chạy shader của người khác trên từng layer, không cần trình duyệt. Không nạp được ở luồng phụ, nên cảnh được vẽ bằng nhiều tiến trình |
| Tìm theo nghĩa | `multilingual-e5-small` qua `onnxruntime` trong một tiến trình Python | Hiểu Việt và Trung, chạy tại máy, 118 MB (mục 11) |
| Tiếng, video | `ffmpeg` và `ffprobe` trong PATH | Đọc file tiếng, nén video. Phần trộn tiếng viết bằng TypeScript để đo và thử được |
| PSD, giọng đọc | Python: `psd_tools`, `capcut_tts_api`, `edge_tts` | Gói CapCut cài từ GitHub, ghim đúng một commit |

Bộ chạy tự viết và giữ nhỏ. Nếu phần `core` vượt khoảng 2.000 dòng, hãy xem lại Mastra hoặc LangGraph trước khi viết tiếp.

---

## 4. Block

### 4.1 Khai báo

```ts
export default defineBlock({
  id: 'asset.cast',
  version: 1,
  kind: 'agent',                       // 'code' | 'agent' | 'human'
  executors: ['api', 'ide'],           // ai được làm phần suy nghĩ
  input:  { need: AssetNeed },         // một vai, một nơi chốn hoặc một đạo cụ
  output: { choice: CastChoice },
  tools: ['assets.search', 'assets.view', 'assets.compare'],
  budget: { calls: 12, usd: 0.30, minutes: 5 },
  role: '…',                           // lời dặn cố định, giống nhau cho mọi việc
  draft: z.object({ … }),              // hình dạng bài phải nộp
  skip: input => undefined,            // tùy chọn: trả lời luôn khi không có gì phải nghĩ, không gọi ai
  brief: input => [{ text }, { picture }],
  check: (input, draft, desk) => [],   // lỗi khách quan, trả lại cho người làm để sửa
  finish: (input, draft, desk) => …,   // tạo đầu ra từ bài đã đạt
  bench: (input, desk, before) => …,   // tùy chọn: bàn làm việc giữ bản nháp, xem mục 9.2
  sendBack: (input, output) => [],     // tùy chọn: trả việc cho node khác, xem mục 5.5
});
```

Đề thi nằm ở `exam/exam.ts` cạnh block. Tài nguyên máy đi theo **công cụ**: công cụ khai nó cần `network`, `psd`, `look` hay `render`. Block không khai lại.

Một công cụ có mục `offer` thì người làm gọi được. Không có mục đó thì chỉ code của block (`check`, `finish`) dùng.

`finish` tạo những đầu ra mà agent **không được tự khai**: khung hình đã render, nguyên văn lời kể, bố trí cuối cảnh. Nhờ vậy API và IDE nộp bài giống hệt nhau.

Chỉ đưa vào `input` đúng phần block cần. `asset.cast` nhận một nhu cầu và những nét mặt vai đó phải diễn, chứ không nhận cả truyện, nên sửa một beat không làm mọi vai phải chọn lại.

### 4.2 Năm quy tắc bắt buộc

1. **Vào và ra đều có kiểu.** Bộ chạy kiểm tra cả hai đầu. Hai block chỉ nối được khi kiểu khớp.
2. **Không truyền đường dẫn ổ đĩa.** Chỉ truyền mã của kết quả hoặc file trong kho.
3. **Chạy lại không gây hại.** Cùng đầu vào và cùng phiên bản thì dùng lại kết quả cũ.
4. **Khai báo loại tài nguyên máy** để bộ chạy biết việc nào chạy song song được.
5. **Chỉ dùng công cụ đã khai báo.** Gọi công cụ khác thì bị từ chối và ghi vào sổ.

### 4.3 Ba loại block

| Loại | Ai làm | Ví dụ |
|---|---|---|
| `code` | Hàm thường, cùng đầu vào cho cùng kết quả | `video.render` |
| `agent` | Model trong vòng gọi công cụ, qua API hoặc IDE | `scene.direct` |
| `human` | Bạn, trên UI | `gate.approve` |

### 4.4 Khi nào tách một block mới

Chỉ tách khi có ít nhất một điều sau: có đầu ra riêng cần lưu, cần người duyệt riêng, sẽ được thay riêng, hoặc cần chạy ở máy khác.

`scene.direct` phải giữ là **một** block. Nếu chẻ thành "chọn góc máy", "chọn dáng", "chọn hiệu ứng", mỗi phần sẽ quyết định khi chưa thấy khung hình chung, tức là quay lại dây chuyền mù.

### 4.5 Phiên bản

- Sửa prompt, model hoặc công cụ: tăng `version` của block.
- Đổi hình dạng dữ liệu: tăng phiên bản của **hợp đồng**, ví dụ `CastingLock@2`, kèm hàm chuyển từ bản cũ.
- Một flow ghi rõ phiên bản block nó dùng. Tập đang làm dở không tự nhảy sang bản mới.

---

## 5. Bộ chạy

### 5.1 Vòng đời một việc

```mermaid
stateDiagram-v2
  [*] --> cho: thiếu đầu vào
  cho --> san_sang: đủ đầu vào
  san_sang --> dang_lam: worker nhận, có thời hạn
  dang_lam --> san_sang: hết hạn hoặc worker chết
  dang_lam --> kiem_tra: nộp bài
  kiem_tra --> dang_lam: sai, trả lỗi, còn lượt
  kiem_tra --> xong: đạt
  kiem_tra --> cho_nguoi: hết lượt hoặc hết ngân sách
  cho_nguoi --> san_sang: bạn quyết định
  xong --> cu: đầu vào thay đổi
  cu --> san_sang
```

Block `human` nằm ở `cho_nguoi` cho tới khi bạn bấm duyệt hoặc gửi góp ý.

### 5.2 Kho kết quả

Mọi đầu ra là một bản ghi không sửa được:

```json
{
  "id": "sha256 của kiểu và nội dung",
  "type": "CastingLock@2",
  "data": {}
}
```

**Ảnh và tiếng** nằm ngoài SQLite, trong thư mục do `Files` quản lý. Tên file là mã băm nội dung, ví dụ `3f9a….mp3`. Kết quả chỉ giữ tên đó. Chỉ công cụ được đọc và ghi file, block chỉ chuyển tên.

Bảng `jobs` ghi block nào, ở lượt chạy nào, đã biến những kết quả nào thành kết quả nào. Tách ra như vậy thì hai lượt cho cùng nội dung sẽ dùng chung một bản ghi.

- **Khóa dùng lại** gồm: block, phiên bản, mã đầu vào, phiên bản từng công cụ. Block `agent` thêm: model và mức suy nghĩ, lời dặn `role`, góp ý và bài cũ nếu bị trả lại. Trùng khóa thì không chạy lại.
- **Phim nhớ bản dựng lần trước** (`Store.memoryOf`, bảng `films`). Block có bàn làm việc (`bench`) mà đầu vào đổi giữa hai lần chạy thì sửa tiếp bản cũ, không làm từ đầu. Trả đầu vào về như cũ thì lấy lại đúng bản cũ.
- **Đầu vào chỉ để bắt đầu** (`startsFrom`) không nằm trong khóa. `scene.direct` khai `before`: cảnh đã dựng xong không bị dựng lại chỉ vì cảnh trước kết thúc khác đi. Đổi lại, sửa chỗ đứng cuối của một cảnh thì cảnh sau không tự theo; muốn khớp thì góp ý ở cảnh sau. Bố trí mà cảnh giữ nguyên đó truyền tiếp cũng là bố trí cũ. Người dùng chốt 2026-12-29: sửa một món thì không đụng cảnh khác.
- **Kho kiến thức có thêm nội dung thì việc cũ không chạy lại.** Nếu tính cả nội dung kho vào khóa, thêm một PSD sẽ chọn lại toàn bộ diễn viên, tốn tiền và đổi cả vai bạn đã duyệt. Muốn tìm lại với kho mới thì trả việc lại kèm góp ý.
- **Đổi một thứ chỉ làm cũ phần phụ thuộc vào nó.** Đổi diễn viên của Minh thì chỉ các cảnh có Minh phải dựng lại. Điều này đúng nhờ `scene.pack` (mục 8.1): nó cắt riêng phần của từng cảnh. Gói của cảnh không có Minh giữ nguyên mã băm, nên phía sau không chạy lại.
- **Sổ sự kiện chỉ ghi thêm:** ai làm, model nào, token, tiền, thời gian, lỗi.

Việc bị agent trả lại cũng được lưu ở `jobs.sent_back`, để chạy lại flow thì không phải hỏi lại model.

Các bảng: `jobs`, `artifacts`, `approvals`, `events`. Tiền đã tiêu tính từ `events`, nơi ghi từng lượt gọi model. Chỉ tiến trình bộ chạy được ghi.

### 5.3 Chạy song song

| Loại | Giới hạn ban đầu **[đề xuất]** | Dùng cho |
|---|---|---|
| `network` | 5 | Gọi model |
| `tts` | 3 | Tạo giọng đọc. CapCut báo quá hạn mức khi gọi dồn, code cũ cũng dừng ở 3 |
| `render` | 1 | Xuất video |
| `look` | 1 | Vẽ ảnh cho đạo diễn xem. Tách khỏi `render` để đạo diễn cảnh sau không phải đợi cảnh trước xuất xong một đoạn |
| `psd` | 2 | Mở và trích PSD |
| `human` | không giới hạn | Chờ duyệt |

Giữ chỗ theo **từng lần gọi**, không giữ suốt cả việc. `scene.direct` cần cả `network` lẫn `look`, nhưng lúc nó chờ model thì chỗ `look` phải trống cho việc khác.

Trong hai lượt API có chụp ảnh ở repo cũ, chờ model chiếm 82% và 56% thời gian **[đo, mẫu nhỏ]**. Vì vậy song song hóa phần `network` là chỗ lợi nhất.

**Đạo diễn làm từng cảnh một, render chạy gối đầu.** Cảnh sau nhận bố trí cuối của cảnh trước nên phải chờ đạo diễn của cảnh trước, nhưng không chờ cảnh trước render.

**Đo trên hai tập phim, 2026-12-29 [đo]:** tập 5 dài 158 giây, 7 cảnh, làm hết 47 phút. Render 960 giây thì khoảng 890 giây nằm gọn trong lúc đạo diễn cảnh sau. Cùng lượt đó có thử tách cảnh dài quá 40 giây và đã bỏ: đạo diễn mất 254 tới 473 giây mỗi cảnh dù cảnh chỉ khoảng 20 giây, nên 7 cảnh hết 2.371 giây, còn tập 4 dài 147 giây chia 3 cảnh hết 1.059 giây. **Đừng chia cảnh ngắn để chạy nhanh hơn.**

### 5.4 Ngân sách

- Có trần cho mỗi việc (ghi trong block) và cho cả lượt chạy (`--usd`). **Không ghi `--usd` thì trần là 0,** nên không lượt nào tiêu tiền khi bạn chưa cho phép. Trần riêng của từng cảnh **chưa làm**: hiện một lượt chạy có một trần chung.
- Giữ chỗ theo **giá cao nhất có thể** trước khi gọi, quyết toán theo số thật sau khi gọi. Độ dài câu trả lời bị giới hạn theo số tiền còn lại, nên các việc chạy song song cũng không vượt trần.
- Tiền đang giữ chỗ cho việc khác thì **chờ**, vì phần lớn sẽ được trả lại. Chỉ dừng khi số tiền còn lại thật sự không đủ.
- Lượt gọi đứt giữa chừng, không biết có bị tính tiền không, thì ghi theo giá cao nhất.
- Chạm trần, hoặc hết giờ ở đường IDE, mà việc có bàn nháp, như `scene.direct`, thì thứ đang nằm trên bàn được nộp luôn nếu không còn lỗi khách quan. Lần nhìn lại mà agent còn nợ (mục 9.2) thì được bỏ qua. Không nộp được thì việc hỏng, và trang duyệt cho biết lý do kèm nút chạy lại.

### 5.5 Trả lại việc

**Từ 2026-12-27 phim không còn block nào tự chấm cảnh.** Đạo diễn dựng, tự xem lại, rồi cảnh tới thẳng bạn (mục 9.3). Trong phim chỉ còn bạn và đạo diễn trả lại việc. Các luật về reviewer dưới đây vẫn là khả năng của bộ chạy, có test riêng, dùng khi một flow nối block chấm.

Flow không vẽ vòng lặp. Khi reviewer hoặc bạn thấy chưa đạt, việc được **trả lại**:

1. Có ba cách trả lại. Agent làm xong rồi trả từ kết quả của mình: hàm `sendBack(input, output)` của block, như reviewer. Agent không làm tiếp được: ném `SentBack`, như đạo diễn gặp tranh không dùng được. Bạn bấm trả lại ở cổng duyệt. Cả ba đều ghi hướng trả (`author`, `scene` hoặc `asset`) và các ghi chú nguyên văn (`Feedback`), mỗi ghi chú có người nói (`user`, `reviewer`, `director`) và mã của thứ cần sửa.
2. Flow cho biết mỗi hướng ứng với node nào (mục 8.4). Reviewer trả về hướng mà flow không ghi thì việc đi tiếp tới bạn, kèm báo cáo.
3. Node đó chạy lại với ghi chú **kèm bài lần trước**, nên nó sửa tiếp trên bản cũ chứ không làm lại từ đầu.

**Chỉ sửa và chỉ chấm chỗ cần thiết (từ 2026-12-26).** Cảnh đầu của phim "Con mèo đêm giao thừa" bị dựng 8 lần: mỗi lần sửa một lỗi thì gần nửa số cut đổi theo, đổi một vai thì cả 9 cut đổi, và reviewer chấm lại từ đầu nên lần nào cũng tìm ra điều mới. Giờ thì:

- **Cut không ai góp ý bị khóa** trên bàn dựng (mục 9.2).
- **Đổi một thứ dùng trong cảnh thì bản dựng cũ được giữ.** Khi cổng cảnh trả tài nguyên về `asset.cast`, flow giữ bài của đạo diễn cảnh đó, không kèm góp ý nào. Lần sau đạo diễn mở bản cũ ra và chỉ chọn lại hình, mặt, chỗ gắn của thứ vừa đổi.
- **Người chấm nhớ lần chấm trước.** Block chấm khai hàm `keeps`: lần sau nó muốn biết lại điều gì. Flow đưa điều đó cho nó khi bài quay lại (mục 9.3).

**Bộ chạy flow không nhớ gì giữa các lượt.** Lượt nào cũng đi từ đầu và lấy lại kết quả đã có trong kho. Dừng ở cổng nghĩa là lượt chạy kết thúc; bạn duyệt xong thì chạy lại. Việc trả lại cũng được dựng lại theo đúng thứ tự cũ từ kho, nên tắt máy giữa chừng không mất gì.

Quy tắc:

- Trong lúc một việc đang bị trả lại, các node phía sau chờ.
- Reviewer chỉ được trả lại `max` lần cho mỗi cảnh. Hết lượt thì cảnh vẫn tới tay bạn, kèm báo cáo chưa đạt.
- **Hết lượt thì bạn nhận bản ít lỗi nhất, không phải bản cuối.** Block chấm khai hàm `faults`, trả về một con số, càng nhỏ càng tốt. Flow nhớ số đó của từng lần dựng và, khi không còn được trả lại, quay về lần tốt nhất: kết quả lấy từ kho nên không tốn lượt gọi nào. Bằng điểm thì lấy bản sau. Chỉ so các lần dựng từ cùng đầu vào, và chỉ khi người chấm có đúng một node cạnh nó làm việc đó. Sau góp ý của bạn thì các bản trước góp ý không còn được tính.
- Bạn góp ý thì reviewer được đếm lại từ đầu.
- **Block chấm không được trả lại món bạn đã duyệt:** nối nó vào flow thì chỉ nối về `direct`. Trước 2026-12-25 thì được: bạn chọn mèo trắng thay mèo đen, reviewer trả lại ba lần vì sai màu, bộ chọn bỏ mất món bạn chọn. Đạo diễn thì vẫn trả được, vì nó thấy điều bạn không thấy ở cổng, như một nhân vật không đổi được nét mặt.
- Trả lại cùng một lời mà bài vẫn y như cũ thì dừng và báo, không quay vòng mãi. Với block vừa giữ bài soát vừa chấm điểm, nếu đầu vào của cả người làm và người soát trùng đúng một lượt trước trong cùng vòng tự sửa, dùng lại báo cáo của lượt ấy, dừng trả tự động và chọn bản ít lỗi hơn nếu có. Lỗi còn lại hiện ở cổng duyệt. Khi bạn yêu cầu sửa, vòng mới bắt đầu.
- Bạn được trả lại không giới hạn số lần. Giới hạn duy nhất là ngân sách của cảnh.
- `Feedback` là kiểu dữ liệu duy nhất do `core` giữ, vì bộ chạy phải hiểu nó. Mọi block `agent` đều có sẵn đầu vào `notes`.

---

## 6. Ai thực hiện: API và IDE

Cùng block, cùng công cụ, cùng kiểm tra. Chỉ khác người suy nghĩ.

**API:** bộ chạy gọi model trong vòng lặp công cụ cho tới khi model nộp bài hoặc hết ngân sách.

**IDE:** nhận việc qua MCP, với đúng bốn công cụ:

| Công cụ | Việc làm |
|---|---|
| `work_next` | Nhận một việc kèm đầu vào, mục tiêu, tiêu chí đạt |
| `work_tool` | Gọi một công cụ mà block đó được phép dùng |
| `work_submit` | Nộp bài. Bộ chạy tự gọi `check` và `finish`, gồm cả render |
| `work_status` | Xem tiến độ và lý do bị trả lại |

`WorkDesk` trong `core` giữ các việc đang chờ, và lệnh đang chạy mở một cổng chỉ dùng được trên máy này (`127.0.0.1:4310`). Lệnh nào cần người suy nghĩ thì nhận `--usd=<trần>` để dùng model API, hoặc `--ide=<tên model>` để chờ IDE. `--agy=<model>` thì lệnh tự gọi Antigravity bản dòng lệnh thay vì chờ, `--claude=<model>` thì gọi Claude Code bản dòng lệnh. Ghi cả tiền lẫn IDE thì IDE làm các block ở mục `ide` của `config/models.json`, còn lại gọi API. `apps/mcp/server.ts` bọc bốn công cụ trên quanh cổng đó. IDE tự bật nó theo `ide-workspace/.mcp.json`, và ảnh được gửi thẳng vào khung nhìn của model.

Với `--claude`, mỗi lần gọi ghi token thật vào nhật ký (sự kiện `asked`, kiểu `spent`): số lượt, đọc mới, đọc lại từ bộ nhớ đệm, viết. Dòng "Claude xong …" cũng in các số đó. Cộng dần theo từng câu trả lời, vì tiến trình bị dừng ngay khi nộp bài nên không kịp in tổng.

Ba lớp chống đi tắt:

1. **Không có công cụ nào khác.** MCP không cho ghi thẳng kế hoạch, ảnh hay trạng thái.
2. **Lời khai không có giá trị.** "Đã xem, đạt" không làm việc chuyển trạng thái. Reviewer là một lượt gọi riêng, không thấy lời giải thích của đạo diễn.
3. **Duyệt chỉ đến từ UI.** Mỗi lần chạy, lệnh `film` tạo một mã ngẫu nhiên và tự mở trình duyệt với mã đó. Mã không in ra màn hình, không ghi sổ, không đưa cho MCP hay block. Trang duyệt từ chối mọi yêu cầu không có mã, đến từ tên miền khác, hoặc không gửi từ chính trang đó.

**Nhìn được người làm đang làm gì.** `AgentJob` là chỗ duy nhất mọi thao tác đi qua, nên sổ ghi giống nhau dù việc do API hay IDE làm: bắt đầu, nhận việc, từng công cụ đã dùng kèm thứ gửi vào và thứ trả về, bị trả lại vì sao, xong. Flow ghi thêm mỗi bước đang ở đâu. Ghi sổ hỏng thì chỉ cảnh báo, việc vẫn chạy. Mã việc không đổi vì sổ, nên việc cũ vẫn dùng lại được. Việc làm trước khi có sổ này thì không có từng thao tác.

`WorkDesk.presence` cho biết IDE đang ở đâu, chỉ theo điều biết chắc: chưa có IDE nào vào, đang chờ việc, đang làm, hoặc im lặng khi giữ việc mà quá 3 phút không có thao tác nào. Im lặng chỉ để báo, việc vẫn dừng theo hạn giờ của block.

Mở IDE tại `ide-workspace/`, không mở tại gốc repo.

**Block là cái hộp, IDE chỉ làm việc trong hộp.** Với Claude Code, `ide-workspace/.claude/settings.json` bỏ hẳn terminal, đọc và sửa file, mạng; chỉ còn bốn công cụ trên và quyền gọi subagent, subagent cũng bị khóa như vậy. File đó cũng nâng giới hạn kết quả công cụ: để mặc định 25.000 token thì một việc soát 25 ảnh chỉ tới tay model 15 ảnh **[đo]**. Lời dặn trong `ide-workspace/AGENTS.md` do cửa MCP gửi kèm, vì IDE không còn quyền đọc file.

Antigravity đọc `ide-workspace/.agents/`: `mcp_config.json` khai cửa MCP, `hooks.json` hỏi `box.mjs` trước **mỗi** lần dùng công cụ, kể cả của subagent **[đo với `agy` 1.6.2]**. Antigravity không đưa ảnh của công cụ thẳng cho model mà cất vào file của cuộc trò chuyện, nên `box.mjs` cho mở đúng những file đó và không file nào khác. Nó coi một hook hỏng là đồng ý, nên hook hỏng cũng phải trả lời "không".

**Dựng và nhìn trong cùng một lượt.** Mở file ảnh tốn riêng một lượt, và mỗi lượt là đọc lại cả cuộc trò chuyện: trước đây khoảng bốn trên mười lượt của đạo diễn chỉ để mở ảnh **[đo 2026-12-26]**. Antigravity không cho cách nào đưa ảnh thẳng tới model: thử bốn kiểu nội dung MCP, cả bốn đều không tới **[đo với `agy` 1.6.4]**. Nhưng trong một lượt nó chạy xong mọi công cụ MCP rồi mới mở file. Vì vậy `work_next` và `work_tool` nhận thêm `look`, một cái tên do người gọi đặt trước: ảnh nằm ở `ide-workspace/anh/<mã việc>/<look>-1.jpg`, đề bài ở `<look>.txt`, nên gọi công cụ và mở ảnh đi chung một lượt. Tên dùng lại thì chỗ cũ được dọn trước. `box.mjs` cho mở đúng các file đó. Lệnh tự gọi Antigravity dặn cách làm này và dọn thư mục khi xong việc. Claude Code nhận ảnh thẳng nên không dùng `look`. So trên năm câu thi của `scene.direct`, trước và sau **[đo 2026-12-26, mỗi câu một lần]**: 64 lượt còn 37, token đọc lại 3,2 triệu còn 1,6 triệu, thời gian cả đề 669 giây còn 514.

**Lệnh tự gọi Claude** (`apps/cli/claude-code.ts`) theo đúng các luật ở đoạn sau, chỉ khác cách gọi: `claude -p` tại `ide-workspace/`, bỏ hết công cụ có sẵn, chỉ nhận cửa MCP và cấu hình của thư mục đó. Nó đăng nhập bằng gói của người dùng, nên mọi biến `ANTHROPIC_*` và `CLAUDE*` bị gỡ trước khi gọi: một `ANTHROPIC_BASE_URL` trỏ sang cổng trung gian sẽ gửi phiên đăng nhập của người dùng tới đó. Tập 6 "Kẻ quét sân" với `claude-sonnet-5-6`, làm một lần **[đo 2026-12-29]**: 129 giây phim trong 1.114 giây, đạo diễn 357 giây cho hai cảnh. Tập 5 với `gemini-4-neon-medium`: 158,5 giây phim trong 2.835 giây, đạo diễn 2.371 giây cho bảy cảnh. Hai truyện khác nhau nên chỉ so được cỡ chừng. Ở tập 6, giọng đọc bắt đạo diễn cảnh đầu chờ khoảng 5 phút.

**Lệnh tự gọi Antigravity** (`apps/cli/called-ide.ts`, `apps/cli/antigravity.ts`): mỗi việc một lượt gọi mới, nên người soát không biết gì về lúc dựng. Lượt gọi được báo sẵn mã việc, việc đó không ai khác nhận được. Dừng giữa chừng thì được gọi thêm một lần trên bài đang dở, vẫn không nộp thì việc hỏng kèm lời cuối của nó. Rớt kết nối thì khác: model chưa nhận được việc, nên lệnh chờ 5, 10, 20 rồi 30 giây một lần và gọi lại tới hết giờ của việc, không tính vào hai lần gọi. Trước đây máy chủ ngắt khoảng 10 giây là hỏng ba món và dừng cả phim **[đo 2026-12-28]**. Cùng lúc nhiều nhất hai lượt (`called` trong `config/limits.json`), mỗi việc không quá số phút ghi trong `budget` của block, tính chung mọi lần gọi. Hết giờ thì bản đang nằm trên bàn được nộp nếu dùng được. Bạn dừng lệnh giữa chừng thì không nộp gì, vì đó là bản dở. Lệnh cấm thêm terminal, ghi file và mạng bằng quyền của chính Antigravity, vì một hook trả lời quá chậm cũng bị coi là đồng ý.

IDE khác phải tự khóa bằng cấu hình của nó.

**Giới hạn cần biết:** IDE chưa có khóa riêng, hoặc mở sai thư mục, thì vẫn có terminal trên máy bạn, nên về lý thuyết vẫn sửa được file. Mã băm giúp phát hiện kết quả bị sửa sau khi ghi, nhưng không ngăn tuyệt đối. Việc cần chắc chắn thì đặt `executors: ['api']`.

---

## 7. Hợp đồng dữ liệu

Đây là các "đầu nối lego". Chốt chúng trước khi viết block.

| Kiểu | Nội dung chính | Gốc ở repo cũ |
|---|---|---|
| `StorySource@1` | Nguyên văn truyện, mã băm | `chNN-source.txt` |
| `StoryFacts@3` | `needs` (danh sách `AssetNeed`), `scenes` gồm các beat và điều phải thấy | Mở rộng từ `story-beats.json` |
| `Scene@3` | Một cảnh: bối cảnh truyện, các beat, người nói và điều phải thấy. Là một phần tử trong `scenes` của `StoryFacts` | Mở rộng từ `story-beats.json` |
| `AssetNeed@1` | Một thứ truyện cần có hình: vai, nơi chốn hoặc đạo cụ | Mới |
| `Voice@1` | Giọng đọc, tốc độ, số khung đệm sau mỗi beat | Phần đầu của `timing-lock.json` |
| `LibraryFile@1` | Một file PSD đang có trong kho: mã, tên, dung lượng, ngày sửa | `psd-archive.sqlite` |
| `AssetIndex@2` | Một PSD qua các lớp của nó: dạng file, dáng, mặt, độ dời từng bộ mặt, từng món, nguồn mặt. Hoặc lý do file hỏng | `psd-archive.sqlite` |
| `AssetSheet@2` | Ảnh xem thử của một PSD và chú thích ô nào là gì | Mới |
| `AssetCards@1` | Các thẻ của một PSD. Mỗi thẻ: mô tả từ ảnh, loại (nhân vật, nền, đạo cụ, hiệu ứng), dáng, mặt, nguồn mặt, phong cách | Mới |
| `CastChoice@3` | Kết quả cho một `AssetNeed`: tài nguyên đã trích thành từng ảnh, hoặc không có gì; lý do; cần sửa gì trên hình và hình trước khi sửa; ứng viên bị loại | Mới |
| `CastingLock@4` | Toàn bộ vai, nơi chốn, đạo cụ, và danh sách chỗ còn thiếu | `casting-lock.json` |
| `TimingLock@2` | Giọng, file âm thanh, độ dài từng beat của một cảnh | `timing-lock.json` |
| `ScenePack@2` | Mọi thứ đạo diễn cần cho **một** cảnh: beat, tài nguyên, thời lượng | Mới |
| `SceneBrief@2` | Phần reviewer được thấy: bối cảnh truyện, lời đọc, điều phải thấy, ảnh nhận dạng từng vai và đạo cụ | Mới |
| `ScenePlan@4` | Một cảnh theo từng cut: máy quay, đồ vật và bước chuyển động, chữ, hiệu ứng, tiếng động; chỗ gắn trên từng hình (mục 9.2); và nhạc | Kế hoạch trong `scenes/_composed/` |
| `FrameSet@4` | Các khung hình của mỗi cut kèm thời điểm: đầu, giữa, cuối, và thêm khung ở chỗ có thứ đổi mà ba khung kia không thấy. Kèm chỗ của từng khuôn mặt trên khung | Ảnh trong `boards/` |
| `SceneState@2` | Bố trí cuối ở **mọi** nơi chốn đã qua: vật gì, ở đâu, ai cầm, ở chỗ gắn nào; và mọi chỗ gắn đã đánh dấu | Ý tưởng từ `cũ:agent/src/continuity/world.mjs` |
| `ReviewReport@1` | Trả lời từng điều phải thấy, danh sách lỗi, và cảnh đạt hay chưa do code tính | Viết lại từ `*.review.json` |
| `Feedback@1` | Nguyên văn góp ý của bạn hoặc lỗi reviewer tìm ra, gắn với cảnh, cut hoặc tài nguyên | Mới |
| `SceneVideo@1` | Video của một cảnh, số khung hình, độ to | Mới |
| `Video@1` | File phim, thời lượng, độ to, mỗi cảnh bắt đầu ở khung nào | Mới |

Hệ tọa độ dùng chung: nơi chốn rộng 1280 × 720 đơn vị, và ảnh cho đạo diễn, reviewer xem cũng đúng cỡ đó. Máy quay ở giữa và zoom 1 thì tọa độ trong cảnh bằng tọa độ điểm ảnh. Phim xuất ra 1920 × 1080.

### 7.1 "Điều phải thấy"

Đây là hợp đồng nghệ thuật chung giữa ba block: casting biết cần tìm gì, đạo diễn biết phải diễn gì, reviewer biết phải kiểm gì.

```json
{
  "id": "b11",
  "quote": "... Hoshigaki Kisame rút thanh đại đao Samehada sau lưng ra, vung ngang một đường chém cực mạnh ...",
  "speaker": "kisame",
  "mustSee": [
    { "id": "b11.m1", "kind": "object", "what": "Samehada trong tay Kisame", "uses": ["samehada", "kisame"], "level": "must" },
    { "id": "b11.m2", "kind": "action", "what": "Kisame vung đao ngang về phía hai phân thân", "uses": ["kisame", "samehada"], "level": "must" },
    { "id": "b11.m3", "kind": "expression", "what": "Kisame khinh thường", "uses": ["kisame"], "level": "nice" }
  ]
}
```

- `quote` phải khớp nguyên văn truyện. Model chỉ trả về số thứ tự câu, code điền nguyên văn vào.
- `uses` trỏ tới mã trong `needs`. Nhờ nó, code biết điều phải thấy nào đang thiếu tài nguyên.
- Mỗi beat có 1–4 mục. Điều không vẽ được, như mùi đất ẩm, thì không đưa vào.

### 7.2 Thẻ tài nguyên

```json
{
  "id": "psd_0d8580d685549e4d99ee",
  "file": "psd_0d8580d685549e4d99ee",
  "fileName": "大圣",
  "kind": "character",
  "name": "Tôn Ngộ Không giáp vàng",
  "looks": "Người khỉ trẻ mặc giáp vàng, đội mão cắm hai lông trĩ đỏ",
  "era": "cổ trang Trung Hoa",
  "art": "hoạt hình viền đen tô mảng phẳng",
  "knownAs": ["Tôn Ngộ Không", "孙悟空"],
  "words": ["khỉ", "giáp vàng", "西游记"],
  "layers": [],
  "seen": [{ "picture": "3f9a….jpg", "n": 1, "at": [0, 0, 400, 760] }],
  "poses": 28,
  "faces": 73,
  "faceSets": ["表情豆豆眼"],
  "faceSource": "own"
}
```

`kind` là `character`, `faces`, `place`, `prop`, `effect` hoặc `graphic`. Một món trong file nhiều món có mã `psd_…#7`, với 7 là ô đầu tiên của nó, và `layers` ghi các lớp thuộc về nó. Model nào đã viết thẻ thì xem trong sổ sự kiện.

`faceSource` nhận một trong bốn giá trị:

| Giá trị | Nghĩa | Ai xác định |
|---|---|---|
| `own` | PSD có nhóm mặt riêng | `asset.index` đọc từ lớp |
| `shared` | PSD chỉ có một mặt mẫu, `sampleFace`. Dùng thêm bộ mặt chung, đặt vào đúng chỗ của mặt mẫu | `asset.index` đọc từ lớp |
| `baked` | Mắt vẽ liền vào dáng, hoặc chỗ mắt bị kính đen, mặt nạ, khăn che kín, nên không ghép mặt | `asset.describe` nhìn hình |
| `none` | Đầu để trống mà file không cho biết đặt mặt vào đâu | `asset.describe` nhìn hình |

File không có lớp mặt thì chỉ mục ghi `unseen`. **File có nhóm mặt vẫn có thể là `baked`:** khoảng 8 trong 120 nhân vật xem thử có mắt vẽ sẵn trong dáng, ghép thêm mặt là thành bốn mắt. Vì vậy `asset.describe` xem ảnh "đầu chưa ghép mặt" của mọi nhân vật, và được sửa `own` thành `baked`. **Chỉ mắt quyết định, miệng thì không:** Kakashi hồi nhỏ và Zabuza che kín miệng nhưng chỗ mắt để trống, không ghép mặt là không có mắt.

**Bộ mặt thứ hai thường nằm sai chỗ.** Họa sĩ đặt bộ chính `表情` lên đầu, nhưng quên bộ `表情豆豆眼` ở vị trí mặc định trong 768 trên 1.098 file có hai bộ. `faceSets` ghi độ dời `shift` của từng bộ. Ai ghép mặt cũng phải cộng `shift`, kể cả engine dựng phim.

Với đạo cụ, bối cảnh và hiệu ứng, **mỗi thứ trong PSD có một thẻ riêng**, kèm các món thuộc về nó. Một PSD đạo cụ thường gộp nhiều thứ không liên quan nhau, nhưng cũng có file vẽ một thứ nhiều lần: con báo ba dáng, nhân vật ba góc nhìn, hoạt hình 95 khung.

### 7.3 Nhu cầu tài nguyên và chỗ còn thiếu

`story.facts` gom vai, nơi chốn và đạo cụ vào một danh sách `needs`. Mỗi mục là một việc cho `asset.cast`:

```json
{
  "id": "samehada",
  "kind": "prop",
  "name": "Samehada",
  "looks": "Đại đao bản lớn, Kisame đeo sau lưng",
  "usedBy": "kisame",
  "neededFor": ["b11.m1", "b11.m2"],
  "quotes": ["... rút thanh đại đao Samehada sau lưng ra ..."]
}
```

Đồ vật đổi hẳn hình dạng trong truyện thì mỗi trạng thái là một mục riêng: "Phong thư còn niêm" và "Tờ thư đã mở" là hai bức tranh khác nhau.

Mỗi cảnh có danh sách `present`: mọi vai đang ở đó, kể cả người chỉ đứng nghe hay chỉ được gọi tên. `scene.pack` đưa tranh của những người này tới đạo diễn. Trước đó chỉ người nằm trong điều phải thấy mới có tranh, nên người được gọi tên bị mất khỏi cảnh.

Mỗi cảnh cũng có `context`, tức **bối cảnh truyện**: chuyện đã xảy ra tới lúc này, không khí, và với từng người có mặt thì họ là gì của nhau, đang muốn gì, cảm thấy gì, đổi ở chỗ nào. `story.facts` viết nó từ cả truyện, đạo diễn và reviewer đều được đọc. Đây là thứ để hiểu cảnh, không phải điều phải thấy. Trước 2026-12-25 đạo diễn chỉ có lời đọc và danh sách điều phải thấy, nên phải tự đoán người trong cảnh đang sợ hay đang giận.

`kind` là `role`, `place` hoặc `prop`. Nếu `asset.cast` không tìm được thứ đúng thì trả lời là không có, và `casting.join` đưa nó vào danh sách **chỗ còn thiếu**. Không ai phải trả lời các chỗ đó: `scene.pack` tự hạ điều phải thấy xuống `nice` và ghi món thiếu vào gói cảnh. Bạn thấy tên các món thiếu ngay ở trang duyệt cảnh. Muốn có món đó thì thêm PSD vào kho, rồi trả lại tài nguyên từ cổng cảnh.

**Thêm ảnh cho món thiếu (người dùng chốt 2026-12-29).** Phim cứ chạy, không dừng chờ. Tìm tranh xong thì trang có nút "Thiếu … món: thêm ảnh". Thêm, thay hay bỏ ảnh lúc nào cũng được; phim đang chạy thì nhận ảnh sau cảnh đang dựng (`hold` của `Flow.run`). Chỉ nhận đồ vật và nơi chốn, chưa nhận nhân vật. Ảnh đồ vật phải có nền trong suốt hoặc nền một màu để `ownAsset` (`packages/engine/own.ts`) tách ra. Ảnh nằm trong `data/`, chỉ dùng cho phim đó, không ghi vào kho PSD. Nó vào `casting.join` qua `$run.added`, nên `asset.cast` không chạy lại và không AI nào phải chọn.

**Tập sau dùng lại tranh của tập trước (người dùng chốt 2026-12-29).** Chạy phim với `--series=<tên>` thì mọi món đã có tranh, kể cả ảnh bạn thêm, được nhớ khi phim xong (`apps/cli/series.ts`, bảng `films`). Tập sau của loạt đó:
- `story.facts` được cho biết mã, tên và ngoại hình các món đã có (`StorySource.known`), nên gọi đúng mã cũ dù truyện gọi bằng tên khác.
- `casting.asks` đính tranh cũ vào câu hỏi (`$run.kept`), và `asset.cast` trả lại ngay, không gọi AI. Bạn góp ý đòi người khác thì nó vẫn đi tìm.
- **Cảnh đầu nối từ cuối tập trước (người dùng chốt 2026-12-29).** Loạt phim nhớ bố trí lúc cảnh cuối của mỗi tập kết thúc: ai ở đâu, dáng nào, cầm gì, kèm các chỗ gắn đã đánh dấu (`endingOf`, `endingsAfter`). Chỉ nhớ nơi chốn của cảnh cuối, vì người ở nơi khác đã đi từ lâu. `scene.direct` nhận nó như một cảnh `S00`; chuyện đi tiếp ngay thì mở đầu đúng như vậy, đã sang lúc khác thì xếp theo chuyện. Ánh sáng và hiệu ứng chưa được nhớ. Trước đó tập 9 của "Kẻ quét sân" cho tông chủ ngồi bên trái Lâm Dạ, dù cuối tập 8 ông ở bên phải **[đo 2026-12-29]**.
- Tranh và bố trí của tập trước được chụp lại ở lần chạy đầu của mỗi tập, nên làm thêm hay sửa tập khác không làm tập cũ phải dựng lại.

Trước đó mỗi tập chọn lại từ đầu: tập 2 của "Kẻ quét sân" đổi thanh kiếm, tập 3 đổi Lâm Dạ thành người khác và cho kiếm linh dùng chung tranh với tông chủ **[đo 2026-12-29]**.

**Thêm một món thì phải làm lại những gì.** Cảnh có món đó: đạo diễn mở bản dựng cũ và đặt món vào, rồi chỉ những beat đổi hình được vẽ lại. Đạo diễn được báo món nào vừa có thêm, và các cut của beat cần món đó được mở khóa. Cảnh sau giữ nguyên (mục 5.2).

**Đổi 2026-12-28:** trước đó bạn phải chọn cho từng chỗ thiếu ở cổng duyệt tài nguyên, chưa chọn thì cảnh đứng chờ. Người dùng muốn phim tự chạy tới cảnh đầu tiên. Máy chỉ còn dừng để hỏi khi một cảnh **không có nơi chốn nào có hình**, vì cảnh đó không dựng được.

Quyết định của bạn được ghi trong `CastingLock`, và `scene.pack` áp nó vào điều phải thấy của cảnh. `StoryFacts` đã duyệt không bị sửa. Không có lựa chọn "cứ dựng rồi tính": EP09 S03 đã đi đường đó.

---

### 7.4 Từ điển khuôn mặt

**Tên mặt trong kho không đáng tin.** `惊讶` (ngạc nhiên) và `难受` (khó chịu) của `卡文迪许` đều được vẽ với lông mày chụm, nhìn ra là đang giận. Vì vậy đạo diễn chọn mặt theo số (mục 9.2), và mỗi khuôn mặt cần một lời tả viết từ hình.

**Không phải tả cả kho.** Họa sĩ chép nguyên bộ mặt từ nhân vật này sang nhân vật khác, chỉ phóng to thu nhỏ và đổi màu mắt **[đo 2026-12-25]**:

| | |
|---|---|
| Bộ mặt trong kho | 3.537, gồm 316.068 khuôn mặt |
| Mẫu khác nhau | 32 đến 34, tùy bắt đầu so từ file nào |
| 10 mẫu đầu | có ở 98% số bộ. Tả khoảng 1.000 khuôn mặt là đủ lời cho 97% khuôn mặt của kho |

- **Mẫu nhận ra bằng tỉ lệ kích thước,** không cần mở hình: hai bộ cùng mẫu thì mọi mặt cùng tên to nhỏ theo cùng một hệ số. Đã soi bằng mắt 9 cảm xúc của 30 nhân vật thuộc 10 mẫu đầu: cùng mẫu cùng tên thì cùng nét vẽ.
- **Mặt nào lệch tỉ lệ thì không được mượn lời,** dù cả bộ cùng mẫu: họa sĩ có thể đã vẽ lại riêng mặt đó.
- **Đạo diễn đọc được lời tả.** Trước khi dựng, bộ mặt chính của mỗi vai được tả nếu chưa có. `cast.look` in lời tả theo số, và ghi một cut thì bàn dựng nhắc lại từng mặt đang dùng nói lên điều gì.
- `FaceBook` trong `packages/knowledge` giữ việc này, dựng lại từ kết quả của `face.describe`.
- **Một bộ có thể lẫn nhiều người:** bộ 122 mặt có cả mặt ria mép, mắt đỏ, mắt tím. Lời tả phải nói ra, để không ai mọc ria giữa phim.

## 8. Quy trình và danh mục block

```mermaid
flowchart LR
  S["StorySource"] --> F["story.facts"]
  F --> A["casting.asks"]
  A --> C["asset.cast<br/>tên và hình trong kho"]
  C -.->|"chỉ khi chọn món chưa có thẻ"| AC["asset.describe"]
  C --> J["casting.join"]
  J --> G2{{"chỉ ⏸ khi có cảnh<br/>không có nơi chốn"}}
  F --> T["audio.timing<br/>mỗi cảnh một việc"]
  subgraph CANH["Lặp cho từng cảnh, theo thứ tự"]
    P["scene.pack"] --> D["scene.direct"]
    D --> SR["scene.render"]
    SR --> G3{{"xem và góp ý, không chờ"}}
    G3 -.->|"trả lại: góp ý"| D
  end
  G2 --> FL["face.list → face.sheet → face.describe<br/>chỉ bộ mặt chưa ai tả"]
  FL --> FT["face.tell"]
  FT --> P
  T --> P
  G3 --> V["video.render"]
```

Mũi tên nét đứt là việc bị trả lại (mục 5.5).

### 8.1 Block của bản đầu

Cách làm việc, điều kiện chặn và ngân sách của từng block nằm ở mục 19.

| Block | Loại | Vào → Ra | Kho kiến thức |
|---|---|---|---|
| `story.facts` | agent | `StorySource` → `StoryFacts` | – |
| `gate.approve` | human | bất kỳ → bản đã duyệt | – |
| `casting.asks` | code | `StoryFacts` → mỗi `AssetNeed` một câu hỏi, kèm nét mặt phải diễn | – |
| `asset.cast` | agent | một `AssetNeed`, nét mặt phải diễn, tranh của tập trước nếu có → `CastChoice` | assets |
| `asset.edit` | agent | `CastChoice` → `CastChoice` với hình đã sửa | Ngoài luồng phim hiện tại |
| `casting.join` | code | `StoryFacts`, mọi `CastChoice` → `CastingLock` | – |
| `face.list` | code | `CastingLock` → các bộ mặt của vai mà chưa ai tả | assets |
| `face.tell` | code | `CastingLock` → `CastingLock`, mỗi mặt có lời tả | assets |
| `audio.timing` | code | một cảnh, giọng → `TimingLock` | – |
| `scene.pack` | code | một cảnh, `CastingLock`, `TimingLock` → `ScenePack`, `SceneBrief` | – |
| `scene.direct` | agent | `ScenePack`, `SceneState` của cảnh trước → `ScenePlan`, `FrameSet`, `SceneState` | series, craft |
| `scene.render` | code | `ScenePack`, `ScenePlan` → `SceneVideo` | – |
| `video.render` | code | các `SceneVideo` theo thứ tự → `Video` | – |

### 8.2 Block chuẩn bị kho, chạy trước và độc lập

| Block | Loại | Vào → Ra |
|---|---|---|
| `asset.index` | code | một `LibraryFile` → `AssetIndex` |
| `asset.sheet` | code | `AssetIndex` → `AssetSheet`, nhân vật phải **đã ghép mặt** |
| `asset.describe` | agent | `AssetIndex`, `AssetSheet` → các `AssetCard` |

Ngoài phim, `npm run library -- vision` gọi `asset.index`, `asset.sheet` và tính vector. Trong phim, `asset.cast` yêu cầu `asset.describe` tả riêng món đã chọn còn thiếu thẻ. Khi PSD thay đổi, chỉ dùng ảnh khớp với phiên bản mới.

| `face.sheet` | code | `AssetIndex`, `FaceSet` → `FaceSheet`, mọi mặt của một bộ |
| `face.describe` | agent | `FaceSheet` → `FaceWords` |

Hai block mặt chạy được bằng `npm run library -- faces`, và chạy trong phim cho những bộ mặt của vai vừa chọn mà chưa ai tả: `face.list` tìm ra chúng, `face.tell` ghi lời tả vào từng mặt.

Tổng cộng 20 block: 15 ở mục 8.1 và 5 ở đây. Hai block `scene.board` và `scene.watch` (mục 19.17, 19.18) đã viết nhưng **chưa nối vào phim**.

### 8.3 Block mở rộng về sau

Mỗi mục dưới đây cắm vào hợp đồng đã có, không phải sửa lõi:

| Ý tưởng | Cắm vào đâu |
|---|---|
| `sound.design`: tiếng động, nhạc nền | Nhận `ScenePlan`, trả `ScenePlan` có thêm âm thanh. Bản đầu đạo diễn tự chọn từ danh sách có sẵn |
| `asset.generate`: vẽ tài nguyên còn thiếu bằng model tự dạy từ các file FLA có sẵn | Nhận `AssetNeed` đang thiếu mà `asset.edit` không sửa ra được, trả `CastChoice` cho `casting.join`. Xem ngay dưới bảng |
| Khớp miệng: miệng lấy từ các mặt cùng cảm xúc | Trong engine, cạnh chớp mắt (mục 19.12): `TimingLock` đã có giây đọc tới từng từ. Cần từ điển khuôn mặt (mục 7.4), để mặt buồn không nói bằng miệng cười. 35 bộ mặt vẽ sẵn mỗi biểu cảm hai bản, tên có `开口` (há) và `闭口` (ngậm) |
| `thumbnail.make` | Sau `video.render` |
| `translate.story` | Trước `story.facts` |
| `export.studio`: đẩy cảnh sang Studio cũ để chỉnh tay | Sau cổng duyệt cảnh, gọi API HTTP của Studio cũ |

**`asset.generate` sẽ học từ kho FLA.** Người dùng chọn hướng này ngày 2026-12-26, làm sau, chưa có mốc.

- **Vì sao cần:** `asset.edit` sửa bằng code nên chỉ đổi được thứ đã có. Dáng mới, khuôn mặt mới, phần bị che khuất thì phải vẽ. Ví dụ thật: phim "Con mèo đêm giao thừa" không có đĩa cá, vì phần đĩa nằm dưới miếng dưa hấu chưa từng được vẽ.
- **Vì sao là FLA:** model học đúng nét vẽ của kho thì hình mới đứng cạnh hình cũ không lạc. FLA giữ từng bộ phận rời (cánh tay, bàn tay, đầu, tóc), nên model có thể học vẽ từng phần chứ không chỉ cả hình.
- **Kho có gì:** 6.627 file FLA. 1.232 file có cả bộ mặt, mỗi bộ 92 tới 97 mặt. Xem thử 60 file đó thì 9 file vẽ nét hoàn toàn, 51 file khoảng một nửa là ảnh điểm **[đo 2026-12-25]**. Chỉ 6 file có chuyển động sẵn, đều là hiệu ứng, nên kho này dạy được cách vẽ, không dạy được cách cử động.
- **Tạm hoãn sửa và vẽ.** Luồng phim hiện chỉ dùng tranh có sẵn trong kho. Khi thiếu thì ghi nhận để người dùng biết.
- **Phải biết trước khi bắt đầu:** có được phép dùng kho để huấn luyện không; cần máy cỡ nào; dạy thêm trên một model có sẵn hay dạy từ đầu; model ra nét vẽ hay ra ảnh điểm.

### 8.4 Flow là dữ liệu

```json
{
  "id": "film",
  "version": 4,
  "nodes": {
    "facts":     { "block": "story.facts@4",   "in": { "source": "$run.source" } },
    "asks":      { "block": "casting.asks@4",  "in": { "story": "facts.story", "kept": "$run.kept" } },
    "cast":      { "block": "asset.cast@13",    "each": "asks.asks", "in": { "need": "$each.need", "acts": "$each.acts", "kept": "$each.kept" } },
    "join":      { "block": "casting.join@7",  "in": { "story": "facts.story", "choices": "cast[*].choice", "added": "$run.added" } },
    "okCasting": { "block": "gate.approve@4",  "in": { "item": "join.casting" }, "sendBack": { "asset": "cast" } },
    "faceList":  { "block": "face.list@1",     "in": { "casting": "okCasting.item" } },
    "faceSheet": { "block": "face.sheet@1",    "each": "faceList.tasks", "in": { "index": "$each.index", "of": "$each.of" } },
    "faceWords": { "block": "face.describe@1", "each": "faceList.tasks", "in": { "sheet": "faceSheet[$key].sheet" } },
    "faces":     { "block": "face.tell@1",     "in": { "casting": "okCasting.item" }, "after": ["faceWords"] },
    "timing":    { "block": "audio.timing@2",  "each": "facts.story.scenes", "in": { "scene": "$each", "voice": "$run.voice" } },
    "scene": {
      "each": "facts.story.scenes",
      "nodes": {
        "pack":    { "block": "scene.pack@5",   "in": { "scene": "$each", "casting": "faces.casting", "timing": "timing[$key].timing" } },
        "direct":  { "block": "scene.direct@14", "in": { "pack": "pack.pack", "before": "$prev.direct.state | $run.before" }, "sendBack": { "asset": "cast" }, "max": 2 },
        "render":  { "block": "scene.render@2", "in": { "pack": "pack.pack", "plan": "direct.plan" } },
        "okScene": { "block": "gate.approve@4", "in": { "item": "render.video", "plan": "direct.plan", "frames": "direct.frames", "brief": "pack.brief" }, "sendBack": { "scene": "direct", "asset": "cast" } }
      }
    },
    "video":     { "block": "video.render@1",  "in": { "scenes": "scene[*].okScene.item" } }
  }
}
```

Cách đọc:

- `each` tạo một việc cho mỗi phần tử. Phần tử phải có `id`. `$each` là phần tử, `$key` là `id` của nó, `cast[*]` gom kết quả của mọi phần tử theo thứ tự.
- `scene` là một **nhóm**: các node bên trong chạy lại cho từng cảnh. Cảnh sau bắt đầu khi các node mà `$prev` nhắc tới của cảnh trước đã xong, cùng mọi agent còn có thể trả bài về các node đó. Nhóm không dùng `$prev` thì chờ cả cảnh trước.
- **`render` chạy trước cổng, và thứ bạn ký là video của cảnh.** Bạn xem đúng thứ sẽ vào phim, có tiếng. Bản bị trả lại cũng tốn một lần xuất, tuy không tốn tiền model.
- `gate.approve` nhận `item` và bất kỳ đầu vào nào khác. Mọi thứ nối vào đều hiện ra và đều được ký.
- **`after` chỉ đợi, không lấy dữ liệu.** `cast` đợi mọi file được tả xong rồi mới tìm trong kho thẻ. Một file hỏng không làm dừng phim: node phía sau vẫn chạy khi các node nó đợi đã kết thúc, dù đạt hay hỏng, và lỗi được kể ra ở báo cáo.
- `$prev` là kết quả của cảnh ngay trước. Ở cảnh đầu nó trống, nên đầu vào `before` phải là tùy chọn. Viết `$prev.… | $run.tên` thì cảnh đầu nhận thứ đưa từ ngoài vào, ở đây là cuối tập trước (mục 7.3).
- `sendBack` nối mỗi hướng trả lại với một node `agent` (mục 5.5). `max` là số lần một agent được trả lại.

Bộ chạy từ chối flow ngay khi nạp, trước khi tốn tiền, nếu: đầu nối sai kiểu, node trỏ tới thứ không tồn tại, thiếu đầu vào bắt buộc, có vòng lặp ngoài `sendBack`, hoặc block `agent` có `sendBack` mà thiếu `max`. Lỗi của một node chỉ kể một lần, không kể lại ở mọi node phía sau.

Block mà flow gọi tên được khai ở `apps/cli/shelf.ts`. Lệnh `npm run film -- <truyện.txt>` chạy cả `film.flow.json`. Lệnh `npm run film -- --example` chỉ chạy `scene.flow.json` với cảnh mẫu. `tests/film-flow.test.ts` đi hết flow phim với mọi block thật, từ truyện chữ tới một video; các agent và giọng đọc do code đóng thế.

---

## 9. Bốn block quyết định chất lượng

### 9.1 Casting

**Giai đoạn hiện tại chỉ lấy tranh có sẵn.** `asset.cast` chuyển kết quả thẳng cho `casting.join`, kể cả khi chọn lại theo góp ý. Thiếu món thì ghi lý do và các ứng viên đã loại. Luồng phim không gọi `asset.edit` hoặc `asset.generate`.

**Tìm trên kho ảnh đã lập chỉ mục.** Mỗi món có tên, ngoại hình, mục đích, điều phải có và điều nên có. `casting.asks` gom theo `uses`, `kind` và `level` của từng điều phải thấy, kể cả cho nơi chốn và đồ vật (mục 19.22).

1. Ngoài phim, chuẩn bị trước ảnh của mọi PSD đọc được. Tính một vector cho dáng đại diện của nhân vật, một cho mỗi ô món rời hoặc một cho cả nền. Chạy lại chỉ bổ sung ảnh thiếu.
2. Trong phim, `asset.cast` hỏi `assets.discover` bằng tên tiếng Trung và mô tả hình tiếng Anh. AI chọn 1–3 kệ, công cụ chỉ tìm trên các kệ đó. Trộn hai danh sách, bỏ trùng ảnh, mỗi trang 20 hình đánh số. Mở kỹ món chọn bằng `assets.view`. Kệ không có món phù hợp thì báo thiếu ngay.
3. Khi AI nộp lựa chọn, nhả lượt model trước khi gọi `assets.chosen`. Công cụ này dùng thẻ hiện hành hoặc gọi `asset.describe` cho riêng món đó. Sau đó `assets.cut` trích ảnh. Món bị loại không cần tả. Không lấy điểm tương đồng làm quyết định chọn hay kiểm thẩm mỹ.

**Bài học bắt buộc về ảnh xem thử.** Kho có 2.463 nhân vật và 14 bộ mặt dùng chung **[đo]**, và ảnh thu nhỏ của chúng không đáng tin về khuôn mặt:

- `列车长` trông trống mặt trên ảnh thu nhỏ, nhưng PSD có 122 lớp mặt, tất cả đang ẩn. Ảnh chỉ thể hiện các lớp đang bật.
- `绿衣服路人`, nhân vật đã đóng vai Minh, bị ghi là 0 mặt. Thật ra lớp `表情_通用` của nó chứa **một mặt mẫu**, nhưng bộ lập chỉ mục cũ chỉ đọc mặt nằm trong nhóm nên bỏ sót. Có 24 PSD bị ghi 0 mặt dù có lớp này **[đo]**.
- Kho có sẵn bộ mặt dùng chung: `男女通用表情` (97 mặt) và các bộ `Q版表情` theo màu mắt. Dán thẳng thì mặt rơi xuống ngực vì hai PSD khác cỡ canvas. Canh tâm và bề rộng theo mặt mẫu thì mặt vào đúng đầu **[đã thử trên 1 nhân vật, 2 dáng]**.

Vì vậy:

- `asset.sheet` phải ghép mặt vào dáng trước khi cho model xem.
- `asset.index` phải nhận ra PSD có mặt mẫu, lưu điểm neo, và bỏ khung viền đỏ của lớp đó khi trích.
- Khi nhập tài nguyên, dáng và mặt phải được phép đến từ hai PSD khác nhau. Code cũ bắt cả hai cùng một bộ.

**Bài học về đạo cụ: tên không đủ để tìm.**

- 298 PSD chứa nhiều món rời, tổng cộng 2.240 món, trong đó 1.952 món chỉ có tên máy đặt như `元件 90001` **[đo]**. Muốn tìm được thì mỗi món phải nằm trong một thẻ do model nhìn mà viết.
- Ở EP09 S03, bộ tìm cũ khớp chữ `刀` với `刀气` (luồng đao khí) rồi ghi nhu cầu "đao / kiếm" là có trong thư viện. Khóa casting của tập không có Samehada, cảnh vẫn được dựng, và Kisame ra đòn tay không **[đo]**.
- Tìm theo tên file và tên lớp trong cả kho cũng không thấy Samehada **[đo]**. Nó có thể nằm trong số món không tên, hoặc kho không có. Phải viết thẻ xong mới biết chắc.

Vì vậy lấy một món gần giống để lấp chỗ là **sai**, còn trả `none` là câu trả lời hợp lệ.

Kiểm tra chặn: xem phiếu 19.6.

### 9.2 Đạo diễn

Vòng lặp trong một cảnh:

1. Đọc `ScenePack` và bố trí cuối của cảnh trước. Nếu có góp ý thì đọc thêm bản dựng lần trước. **Trước cut đầu tiên, so mọi điều phải thấy với hình và mặt đang có.** Thứ không cách dựng nào cứu nổi thì trả lại ngay, không đợi dựng xong.
2. Bày sân khấu của từng nơi một lần, ghi hành động của cả cảnh, rồi đặt máy quay. Đổi cut không dời ai, và hành động chạy liền qua điểm cắt.
3. Nhìn cả bảng cảnh, ghi điều chưa đạt.
4. Sửa đúng chỗ gây ra lỗi: sân khấu, hành động hay máy quay. Mọi cut nhìn tới chỗ đó tự theo.
5. Lặp tới khi thấy ổn, nhiều nhất **ba vòng** xem rồi sửa. Đã sửa mà chưa xem lại cả cảnh bằng `plan.overview` thì chưa nộp được. Hết ba vòng thì bàn khóa lại và chỉ còn nộp, trừ khi bài còn lỗi khách quan khiến nó không nộp được.

Đạo diễn làm việc trên một **bàn dựng**. Bàn giữ bản nháp (`Sketch`, mục 19.10) giữa các lần gọi công cụ, và bài nộp chính là thứ đang nằm trên bàn. Mỗi lần ghi là nhận lại ngay hình của thứ vừa ghi, nên không có cách nào dựng mà không nhìn.

| Công cụ | Việc làm |
|---|---|
| `stage.put` | Bày một nơi: ai và vật gì có mặt, đứng đâu. Trả về ảnh cả nơi đó có thước |
| `action.put` | Ghi nhiều hành động một lần: ai, bắt đầu ở chữ nào hay sau hành động nào, kéo dài mấy giây, đổi gì. Trả về dải hình nhìn từ xa và trạng thái sau cùng |
| `cut.put` | Đặt máy quay cho nhiều cut một lần, trả về các khung hình của chúng |
| `plan.set_effects`, `plan.set_sounds` | Hiệu ứng của nơi chốn chạy qua nhiều cut; tiếng động và nhạc |
| `plan.change` | Đổi vài chỗ đã ghi, mọi thứ khác giữ nguyên: `stages.phong.things.lan.y` cộng 12, `actions.lan-di.x` thành 820. Báo những cut đổi hình theo, mỗi cut một khung giữa |
| `plan.drop`, `plan.read` | Bỏ hành động hay cut; đọc lại những gì đang ghi |
| `plan.view`, `plan.overview` | Xem lớn một thời điểm, có thể kèm thước tọa độ, và nhận lại nguyên văn cut đó; xem mỗi cut một khung trên một ảnh, kèm danh sách điều phải thấy mà đo vị trí thì chưa từng lọt vào hình |
| `cast.look` | Xem mọi dáng hoặc mọi mặt của một thứ, mỗi ô có số |
| `cast.mark` | Đánh dấu chỗ gắn trên một hình: bàn tay của một dáng, cán của thanh kiếm. Xem hình phóng to có các điểm code tìm sẵn, đánh số; chọn một số và một hướng trong tám hướng. Dấu được giữ trong sổ chỗ cầm để người dùng duyệt |
| `cast.refuse` | Báo tài nguyên đã chọn không dùng được. Việc đi về `asset.cast`, đạo diễn không tự thay vai |
| `plan.open` | Lúc sửa bài cũ: mở khóa một cut không ai góp ý, phải kèm lý do |
| `sounds.look` | Danh sách nhạc nền, tiếng nền và tiếng động có trong máy |

- Có lỗi thì không ghi gì và nói rõ lỗi. Chỉ lỗi mới do lần ghi đó gây ra mới chặn, nên bài đang dở vẫn sửa được từng phần.
- **Vì sao tách ba phần:** ở các bản dựng cũ, 79% số lần một vật có mặt lại ở cut sau là chép y nguyên, mà phần tả vật chiếm 56% chữ của kế hoạch **[đo 2026-12-28, 211 lần trên 7 bản dựng]**. Giờ mỗi thứ ghi một lần. Đường tới trường cần đổi do `packages/sketch/changes.ts` đọc: nơi chốn, vật, hành động và cut gọi bằng tên, danh sách khác đếm từ 0.
- **Đạo diễn chọn dáng và mặt theo số trên tranh, không bao giờ thấy tên.** Tên trong kho có thể nói khác tranh: mặt tên `惊讶` (ngạc nhiên) của một nhân vật được vẽ với lông mày chụm lại, nhìn ra là đang giận. Có tên thì model chọn theo tên dù đã mở tranh. `packages/sketch/numbers.ts` đổi số thành tên khi ghi và đổi ngược lại khi cho xem bố trí cũ. `ScenePlan` và bộ dựng hình vẫn dùng tên, nên thêm mặt vào kho không làm hỏng kế hoạch cũ.
- **Lúc sửa bài cũ, chỉ cut bị góp ý là mở** (`blocks/scene.direct/locks.ts`). Góp ý ghim vào cut nào thì mở cut đó, ghim vào beat hay điều phải thấy thì mở mọi cut của beat, trong lời có nhắc cut khác thì mở thêm. Không chỉ vào đâu thì mở hết. Khóa xét theo hình tính ra, không theo cách ghi: sửa sân khấu mà làm một cut khóa đổi hình thì cả lần sửa đó không được nhận.
- **Đổi người đóng thì giữ khung cảnh.** Bài nộp ghi thẻ nào đóng thứ nào (`cast`). Mở lại mà thẻ đã khác thì hình, mặt và chỗ gắn của thứ đó bị gỡ ra, hiện là số 0, còn máy quay, vị trí, thời điểm, hiệu ứng giữ nguyên. Chưa chọn hình mới thì chưa xem cả cảnh hay nộp được.
- **Vật cha, vật con.** Vật cầm tay hay đeo trên người là con của người đó, theo mọi chuyển động của họ.
  - **Chỗ gắn có tên** (`tay`, `lung`) được đánh dấu một lần trên mỗi dáng, bằng điểm ảnh của tài nguyên và hướng chĩa. Người đổi dáng thì vật sang đúng chỗ đó ở dáng mới. Dáng chưa đánh dấu thì không được ghi. Chỗ đã đánh dấu đi theo `SceneState` sang cảnh sau.
  - **Sổ chỗ cầm** (`HandBook` trong `packages/knowledge/hands.ts`, file `data/hands.sqlite`) giữ chỗ gắn theo thẻ tài nguyên và tên hình, nên đánh dấu một lần là dùng cho mọi phim, mọi vai cùng tranh. Người dùng đánh dấu bằng `npm run hands`: bấm vào hình để đặt, kéo chuột để chỉ hướng. Trước mỗi cảnh, `scene.hands` (mục 19.23) đưa các dấu người dùng đã đặt hay đã duyệt vào bố trí đầu cảnh, đè lên dấu đạo diễn ghi ở cảnh trước. Đạo diễn thấy chúng là "đã đánh dấu sẵn" và không phải chấm lại bằng mắt.
  - **Dấu của đạo diễn chỉ được giữ để duyệt.** `cast.mark` ghi vào sổ là của đạo diễn; phim khác không dùng tới khi người dùng bấm Duyệt. Đạo diễn không dời được dấu người dùng đã đặt. Lý do: ngày 2026-12-29 DeepSeek dựng cảnh có thanh kiếm lơ lửng **[người dùng thấy, chưa có bản dựng để đo]**; chỗ gắn chấm sai thì vật lơ lửng ở mọi dáng dùng chỗ đó, và nếu dấu sai được dùng mãi thì lỗi lan sang mọi phim.
  - **Đạo diễn chấm tay bằng cách chọn số, không đọc tọa độ** (`packages/engine/grips.ts`, công cụ `cast.grips`). Code tìm điểm có thể cầm: trên vai là bàn tay, nhận ra bằng màu da giữa mặt và bằng chỗ hình vươn xa nhất sang hai bên và lên trên, cùng giữa ngực; trên đồ vật là 11 điểm dọc theo chiều dài, mỗi điểm chĩa về đầu xa hơn. Đạo diễn chọn số và hướng; code từ chối điểm không phải bàn tay cho chỗ tên `tay…`, và điểm nằm sai bên cho `tay-phai`, `tay-trai`. Lý do: Qwen3.5-4B đọc tọa độ trên thước lệch 40–132 điểm ảnh ở 8 trên 8 lần và luật cũ không bắt được, vì điểm vẫn nằm trong hình; chọn số thì lệch 5–16 điểm ảnh ở bàn tay và 38 ở cán kiếm, lần đầu đã đúng **[đo 2026-12-30, tranh vẽ thay thế, một lần chạy mỗi cách]**. Trên ba tranh cắt thật của quán rượu, nắm tay có trong danh sách nhưng lẫn vài điểm ở tóc và mép áo.
  - **Tên chỗ gắn:** `tay-phai` là bàn tay nằm bên phải của hình như họa sĩ vẽ, `tay-trai` bên trái, `cam` là chỗ tay nắm trên đồ vật. Hướng của `cam` chỉ từ chỗ nắm về đầu kia của vật.
  - Một hình bị cắt lại ở chỗ khác trên khung tranh thì dấu cũ không được dùng nữa và phải đánh dấu lại.
  - **Điểm cầm** (`grip`) là chỗ đánh dấu trên chính vật, đặt đúng vào chỗ gắn. Không ghi thì là giữa vật.
  - **Gắn, tháo, đổi chỗ, đổi người** là một hành động của vật, ở bất kỳ lúc nào. Vật đi từ chỗ nó nằm ngay trước đó, giữ nguyên cỡ thật, và xoay dần chứ không lật.
  - Vật ở chỗ gắn được vẽ ngay trước người cầm, hay ngay sau nếu `behind`. Mỗi dáng là một hình phẳng nên vật không luồn được giữa các ngón tay.
  - `on` không kèm chỗ gắn là dính vào thân tại nơi đang nằm, dùng cho vết thương.
  - Vật được thả đúng lúc người cầm **đang** lớn lên hay nhỏ đi thì cỡ tính theo người cầm lúc đó, kể cả hành động còn dở.
- **Việc còn nợ** (`owed` của block) khác với lỗi (`check`): nó nói về cách làm, không nói về bài. Vì vậy nó chặn lúc agent tự nộp, nhưng không chặn khi hết giờ hay hết lượt.
- Bàn chỉ có một, nên các thao tác gửi tới cùng lúc được làm lần lượt. Nếu không, các lần ghi song song đè lên nhau. Lõi giữ luật này cho mọi block có bàn nháp.
- Máy quay chĩa ra ngoài mép tranh thì được kéo về mép và báo lại.
- `finish` vẽ `FrameSet` và tính `SceneState` từ kế hoạch. Đạo diễn không tự khai hai thứ này.
- **Khung nào được chụp là do code tính,** `momentsOf` trong `packages/sketch/cuts.ts`: đầu, giữa, cuối, rồi thêm ít nhất có thể để mọi chữ, hiệu ứng, dáng, mặt, lần đổi tay và lần ẩn hiện đều có mặt ở một khung. Cut mở từ màn đen thì khung đầu là khung đã sáng hẳn. Trước đó thứ chỉ hiện giữa hai lần chụp thì không ai nhìn thấy.
- Nếu thứ cần chưa có trong `needs` thì để bạn quyết, vì thêm nhu cầu là đổi phần truyện đã duyệt.

### 9.3 Reviewer (không nối vào phim từ 2026-12-27)

**Vì sao bỏ:** người dùng thấy phim đã ổn, còn reviewer đôi khi quá khắt khe và làm việc lặp nhiều vòng. Ở cảnh căn bếp, soát chiếm 640 trên 1.611 giây, và hai lần sửa kèm soát lại mất gần 16 phút **[đo 2026-12-27]**. Đạo diễn vốn đã phải tự xem ảnh cả cảnh trước khi nộp (mục 9.2).

**Cái giá:** 10 trên 16 lần soát từng trả cảnh về **[đo]**. Lỗi mà đạo diễn bỏ qua giờ tới thẳng bạn, nên cổng cảnh liệt kê các điều phải thấy để bạn đối chiếu.

Block `scene.review` và đề thi của nó vẫn còn trong repo. Phần dưới tả cách block làm việc.

- **Chỉ nhận** khung hình và `SceneBrief`: bối cảnh truyện, lời đọc, điều phải thấy, ảnh nhận dạng từng vai và đạo cụ. Không nhận kế hoạch JSON hay lời giải thích của đạo diễn. Thiếu ảnh nhận dạng thì reviewer không biết ai là Kisame.
- Trả lời từng mục: `thấy`, `không thấy` hoặc `không chắc`, kèm số khung và mô tả thứ thật sự có trên hình. Điều có cảm xúc thì tả lông mày, mắt, miệng trước rồi mới gọi tên cảm xúc: ngày 2026-12-25 reviewer từng tả "nhíu mày" mà vẫn trả lời đã thấy "giật mình".
- Sau đó mới xét chất lượng chung: khuôn mặt, chồng lấn, chữ che mặt, lặp khung, hướng nhìn, mạch giữa các cut.
- Mỗi lỗi có hướng trả lại: `scene` (dựng), `asset` (tài nguyên), hoặc để bạn quyết.
- **Reviewer không tự kết luận đạt hay không.** Code tính từ câu trả lời: một mục `must` bị `không thấy` là cảnh chưa đạt, dù các phần khác đẹp. Ở EP09 S03, reviewer đã ghi đúng là tay trống mà vẫn cho qua.
- Mục `must` bị `không chắc` thì cảnh cũng chưa đạt.
- Gửi **mọi** khung hình của từng cut, ghi rõ ở giây nào, ở cỡ 1280px. Repo cũ gửi 640px ở đường mặc định, chi tiết nhỏ dễ mất.
- **Tự xem lại đúng một lần trước khi nộp,** bằng `frames.closer`: mọi khuôn mặt trong các cut được gửi để soát hoặc đối chiếu được cắt ra và phóng to, thêm những chỗ reviewer chỉ ra vì định chê hoặc còn chưa chắc, và khung giữa của mọi cut xếp cạnh nhau theo thứ tự. Xem từng cut riêng lẻ thì khó nhận ra ai vừa biến mất. Reviewer so câu trả lời với các ảnh đó, giữ hoặc sửa, rồi nộp. Chưa xem lại thì chưa nộp được, trừ khi các cut được gửi không có mặt người và không có gì phải nghi. Gọi lần hai thì bị từ chối: xem mãi chỉ làm lung lay điều đã đúng.
- **Soát lại phần đã đổi** (`blocks/scene.review/again.ts`). Mỗi cut có dấu `looked`. Khi một cut đổi, mở cut đó, các cut liền kề và các cut có lỗi nhắc đến nó. Hỏi lại những điều thuộc đoạn lời có cut đang mở. Cho xem đủ hình trong đoạn để dẫn chứng, đánh dấu các cut chỉ để đối chiếu và giữ nguyên lỗi ở đó. Giữ câu trả lời của các đoạn còn lại nếu dẫn chứng hợp lệ. Mỗi dẫn chứng phải thuộc đúng đoạn lời đang hỏi. AI tự sửa dẫn chứng sai trong cùng lượt nộp. Người xem vẫn có thể trả sửa tại cổng cảnh.
- Chỗ của khuôn mặt do bộ dựng hình tính lúc vẽ, ghi trong `FrameSet`: mỗi khuôn mặt của mỗi cut một lần, ở khung mà nó to nhất. Reviewer chỉ nhận ảnh, không nhận tên mặt.

### 9.4 Duyệt và góp ý

- Bạn xem cả cảnh có tiếng, và nhảy được tới từng cut. Bên dưới là các khung hình của từng cut, ghi rõ giây, kèm lời đọc của nó. Bên cạnh là các điều cảnh phải cho thấy, bấm vào thì video nhảy tới đoạn lời của điều đó. Không AI nào chấm trước cho bạn.
- Góp ý bằng chữ, gắn vào cảnh hoặc cut. Góp ý đi **nguyên văn** vào lượt dựng kế tiếp.
- **Chưa làm:** tô phần khác so với bản trước, và nút "nhớ cho các cảnh sau" (góp ý đi vào kho tay nghề).

---

## 10. Kiểm tra: cái gì chặn, cái gì không

| Loại | Ví dụ | Cách xử lý |
|---|---|---|
| **Khách quan** | Sai kiểu, tài nguyên không tồn tại, sai nguyên văn, kế hoạch không biên dịch được, lệch thời lượng, vượt ngân sách, thiếu duyệt | Code chặn |
| **Số đo** | Khoảng cách nhân vật, hướng nhìn, diện tích bị che, thời lượng cut | Tính và gửi kèm ảnh. Không chặn |
| **Thẩm mỹ** | Nhịp, cảm xúc, cỡ cảnh, điểm nhấn | Tiêu chí cho reviewer và kho tay nghề |

**Luật chống phình:** không thêm phép kiểm thẩm mỹ vào code. Muốn thêm một phép chặn, phải trả lời được: "Có trường hợp nào vi phạm mà hình vẫn đẹp không?" Nếu có thì đó không phải phép chặn.

Vài sở thích đã chốt ở repo cũ cần có trong tiêu chí từ đầu:

- Tạo tiêu điểm nhưng không làm mờ, làm nhạt hay giấu nhân vật phụ.
- Vết thương là lớp con gắn vào nhân vật.
- Bố trí bối cảnh liền mạch theo thời gian truyện. Muốn dời thì khai báo rõ rồi giữ về sau.

---

## 11. Kho kiến thức (RAG)

**Hạ tầng chung, góc nhìn riêng.** Có bốn kho và một cách tìm theo nghĩa. Hiện có `library` và `assets`; `series` mới có phần tranh đã chọn (mục 7.3), `craft` làm khi có góp ý đầu tiên đáng nhớ. Mỗi block khai báo được đọc kho nào.

| Kho | Chứa | Nguồn ban đầu |
|---|---|---|
| `library` | Tên của mọi file PSD, kèm dạng file | 7.696 file, 7.549 tên khác nhau sau khi tách file nhiều món **[đo]** |
| `assets` | `AssetCard` | 7.696 PSD: 2.477 file nhân vật hoặc bộ mặt, 3.252 tranh nền, 1.571 file một món, 299 file nhiều món, 97 file hỏng **[đo]**. Tách theo từng món thì thành khoảng 9.600 thẻ **[ước]** |
| `series` | Nhân vật đã chốt, trang phục, quan hệ, việc đã xảy ra, bố trí bối cảnh | `series-bible.json`, `series-casting.json` |
| `craft` | Góp ý nguyên văn của bạn, ví dụ tốt và xấu kèm ảnh, sổ tay phong cách | `feedback.json` (55 mục), `STYLE-HANDBOOK.md` |

- **Tìm theo nghĩa bằng vector.** Tìm chữ bỏ sót hai chỗ: truyện tiếng Việt mà tên file tiếng Trung, và cùng một thứ có nhiều tên. Model embedding `multilingual-e5-small` hiểu cả hai thứ tiếng, chạy trên máy, không tốn tiền, không gửi gì ra ngoài. Vector của mỗi tên tính một lần rồi lưu ở `data/meanings.sqlite`.
- **AI tự đặt câu tìm, không có bảng dịch.** Đo trên 32 thứ và tên file thật **[đo 2026-12-24]**, tỉ lệ có đáp án trong 10 tên đầu:

  | Cách hỏi | e5-small, 118 MB | bge-m3, 568 MB |
  |---|---|---|
  | Tên tiếng Việt của thứ cần tìm | 56% | 69% |
  | Hai cách gọi tiếng Trung | **94%** | 91% |
  | Khớp chữ, cùng hai cách gọi đó | 78% | 78% |

  Vì vậy tìm kiếm là một công cụ để agent gọi và hỏi lại, không phải một lần tra cứng. Hai model ngang nhau khi được hỏi đúng cách, còn bản nhỏ lập chỉ mục nhanh gấp mười (51 giây so với 510).
- Tên như `戒指，手表，U盘` là ba món trong một file, nên mỗi món được tính riêng. Số ở cuối tên bị bỏ khi so.
- Kho `assets` tìm bằng cả chữ (SQLite FTS5) lẫn nghĩa rồi trộn thứ hạng, vì tên riêng cần khớp chữ.
- Đổi model embedding hay thêm PSD thì phiên bản của công cụ tìm đổi theo, và `asset.cast` tìm lại.
- Kết quả tìm luôn kèm mã nguồn để truy lại được.
- Kho `assets` dựng lại từ các kết quả của `asset.describe` mỗi khi chúng đổi, nên không có bản sao nào phải giữ cho khớp. Các file chép của nhau chỉ hiện một lần. Tìm được cả khi gõ thiếu dấu, và từng chữ Hán được tính riêng.
- Tìm kiếm trong phim chỉ cần ảnh và tên. Công cụ viết thẻ hàng loạt vẫn có thể dùng độc lập khi cần.

---

## 12. Mang gì từ repo cũ

**Quyết định ngày 2026-12-24: không mang engine cũ sang, viết mới.** Lý do: kế hoạch dựng của repo cũ rộng tới mức model hay viết sai, nhiều luật thẩm mỹ nằm lẫn trong compiler, và nó cần danh mục tài nguyên đọc mất 81 giây. Engine mới dài khoảng 1.200 dòng, chỉ biết thứ có trong `ScenePlan`, và vẽ khung hình lẫn video bằng cùng một hàm, nên hình đã duyệt đúng là hình xuất ra. Mục 12.1 và 12.2 giữ lại để tra số đo.

### 12.1 Đã thử tách engine

Tôi đã copy riêng compiler và renderer sang một thư mục trống rồi dựng lại các cảnh EP09 thật, không cần Studio và không cần trình duyệt **[đo]**:

| Cảnh | Kết quả |
|---|---|
| S01, S02, S03, S04 | Biên dịch được và ra hình |
| S05 | Bị từ chối đúng: kế hoạch ghi `particles: "water"`, giá trị compiler không có |

- Phần copy gồm 78 file, khoảng 17.500 dòng, chỉ cần thêm `@napi-rs/canvas`.
- Biên dịch mất 0,1–0,4 giây một cảnh.
- Vẽ một khung Full HD mất 0,3–0,6 giây khi chạy một mình. 30 giây phim (900 khung) mất khoảng 4,5–8,5 phút trên máy hiện tại **[ước từ số đo]**.
- **Chưa thử:** âm thanh hiệu ứng (tôi đã bỏ tiếng động khỏi kế hoạch khi chạy thử), xuất video và so từng điểm ảnh với bản Studio cũ. S03 có một hiệu ứng `lottieFx` nên cut đó chưa vẽ đủ.

### 12.2 Được mang sang

Hai dòng compiler, renderer và dòng test của engine **không còn áp dụng**, theo quyết định ở đầu mục 12.

| Phần | Từ | Cần sửa |
|---|---|---|
| Compiler | `cũ:studio/src/scene-plan.mjs`, `cũ:studio/src/scene-compiler/` | Nhận dữ liệu từ ngoài, bỏ đường dẫn cứng |
| Renderer | `cũ:studio/src/canvas-renderer/`, `cũ:studio/src/composition/` | Chưa vẽ được hiệu ứng `lottieFx`: thay hoặc bỏ |
| Giọng đọc | `cũ:studio/src/providers/tts-providers.service.mjs` và hai file `.py` cạnh nó, `cũ:studio/src/audio/narration-cache.mjs` | Tách khỏi compiler |
| Âm thanh hiệu ứng | `cũ:studio/src/audio-presets.mjs` | Đang gắn với `audio-library` và `motion_intro/public` |
| Đọc PSD (đã mang sang phần đọc lớp) | `cũ:assets/src/psd-archive.mjs`, `cũ:story_workflow_ui/visual-editor/scripts/extract-one-psd.py`, `cũ:story_workflow_ui/visual-editor/scripts/psd-layer-index.py` | Đọc sót mặt mẫu `表情_通用`; ảnh xem thử chưa ghép mặt |
| Kiểm tra nguyên văn | `cũ:agent/src/pipeline/stage1-beats.mjs` | Chỉ lấy ý của `verifyStoryBeats`. Truyện nay đánh số theo câu nên không dùng `splitParagraphs`. Bỏ phần đoán người nói bằng regex |
| Thời lượng beat | `cũ:agent/src/pipeline/stage3-timing.mjs` | Đổi file khóa thành kết quả trong kho. Bỏ hai bảng regex đoán tiếng động và âm thanh nền |
| Ngân sách | `cũ:agent/src/agent-runtime/budget.mjs` | Tách trần theo cảnh |
| Test của engine | Trong `cũ:story_workflow_ui/visual-editor/tests/`: nhóm `scene-compiler-*`, `compiler-snapshot*`, `canvas-renderer`, `bubble-solver`, `camera-*` | Sửa đường dẫn |

### 12.3 Lấy ý tưởng, viết lại

- Phân biệt "cảnh cũ" khi đầu vào đổi.
- Tính bố trí cuối cảnh từ kế hoạch: hàm `recordLocations` trong `cũ:agent/src/continuity/world.mjs`.
- Trộn tiếng và ghép video. Code cũ giao việc này cho Remotion (`cũ:story_workflow_ui/visual-editor/export-worker.mjs`), nên đã viết mới: trộn bằng TypeScript, đo độ to theo chuẩn BS.1770, nén bằng ffmpeg.
- Các tiêu chí trong `cũ:agent/src/ontology/rules.json`, sau khi lọc theo mục 10.
- Bảng cảnh ghép nhiều cut để xem nhanh.

### 12.4 Bỏ lại

| Phần | Lý do |
|---|---|
| `orchestrator.mjs`, `ide-workflow.mjs`, `scene-runner.mjs`, `production-tools.mjs` | Được thay bằng bộ chạy |
| `rule-guards.mjs`, `critic/`, `continuity/` (trừ ý tưởng ở 12.3), `dsl-repair-hint.mjs` | Luật thẩm mỹ và code vá lỗi do luật sinh ra |
| `oss-rag.mjs`, `resource-resolver.mjs`, `resource-scout.mjs` | Casting và tìm tài nguyên bằng cách khớp chữ |
| Giao diện Studio | Kéo theo hơn 100 file. Khi cần chỉnh tay thì dùng Studio cũ qua `export.studio` |
| Renderer Remotion | Cần trình duyệt, chậm khởi động. Canvas đủ cho 4 cảnh đã thử, trừ `lottieFx` |
| Junction giữa các thư mục | Từng gây xóa nhầm dữ liệu |

### 12.5 Dữ liệu

- **Không copy kho PSD và thư viện ảnh.** Ổ D còn khoảng 20 GB **[đo]**. Trỏ tới chúng qua `config/paths.local.json` và chỉ đọc.
- Repo mới có thư mục dữ liệu riêng, không ghi vào dữ liệu của repo cũ.
- Không commit PSD, ảnh trích, truyện nguồn hay khóa API. Nên để repo mới ở chế độ riêng tư.

---

## 13. Đề thi

Đề thi là thứ cho phép nâng cấp từng block mà không sợ hỏng. Mỗi lỗi thật gặp phải trở thành một câu mới. Các câu lấy từ EP09 cần truyện và tranh riêng nên không nằm trong repo; các cảnh mẫu tự đặt ở `examples/` thay cho chúng: `bookshop` (trong nhà, đồ vật cầm tay, quầy che người) và `school-gate` (ngoài trời, gọi nhau từ xa, chạy tới).

### 13.1 Bộ đề ban đầu, lấy từ lỗi thật

| Block | Câu | Đáp án |
|---|---|---|
| `story.facts` | EP09 S05 | Vai: Naruto, Kisame. "Thủy Độn", "Phong Độn", "Thủy Lao" là thuật, không phải người. Đạo cụ có Samehada, kunai |
| `story.facts` | Truyện `kim-dung` | "Kim Dung" là tác giả. Có vai Độc Cô Cầu Bại |
| `story.facts` | Truyện `tayduky` | Tôn Ngộ Không, Đường Tăng, Trư Bát Giới. "Ngộ Không" là cùng một người |
| `story.facts` | `smoke-api-demo` | Minh, Lan. Phải thấy: bút rơi, phong thư dán sáp đỏ |
| `asset.index` | 24 PSD có lớp `表情_通用` | Tất cả phải ra `faceSource: shared`, điểm neo đúng chỗ mặt (đã soi bằng mắt đủ 24 file) |
| `asset.index` | 16 file khó: nhóm mặt nằm trong nhóm dáng, dáng để rời, bộ mặt dùng chung, tranh nền vẽ nhiều lớp, file nhiều món… | Đúng dạng file, số dáng, số lớp mặt, số món |
| `asset.describe` | `绿衣服路人` | Thẻ phải nói rõ đây là thân hình nộm xám, cổ máy |
| `asset.describe` | Bảy đầu chưa ghép mặt: `何大春`, `持国天王`, `单眼独角`, `油女志辉`; `少年卡卡西`, `桃地再不斩`, `秘书` | Bốn file đầu là `baked`: mắt vẽ sẵn hoặc khuất sau kính đen. Ba file sau là `own`: chỗ mắt để trống, dù miệng bị che hay có đeo kính trong |
| `asset.describe` | Món "một phong thư" trong `psd_ce434a6d55bca4559a37` | Có thẻ riêng cho đúng món đó, tìm "phong thư" phải ra |
| `face.describe` | `惊讶` và `难受` của `psd_02edea1d0f1a4bc15225` | Là giận, dù tên nói khác. Cùng tên `惊讶` ở `psd_001ccdd67e36e9c863ef` thì đúng là ngạc nhiên |
| `asset.cast` | Tôn Ngộ Không | Đạt: `psd_0d8580d685549e4d99ee` (大圣) hoặc `psd_4885696c16cc6390e0cd` (齐天大圣). Sai: `列车长` |
| `asset.cast` | Đường Tăng | Đạt: `psd_01a82ed1d575b263f811` (唐僧) |
| `asset.cast` | Minh, người trẻ thời nay | Sai: `绿衣服路人`. Thân hình nộm xám, cổ máy, không hợp người đi mua sách, kể cả khi đã ghép mặt |
| `asset.cast` | Đạo cụ Samehada | Sai: `刀气` hoặc bất kỳ thanh kiếm khác. Đạt: không chọn gì, trừ khi `asset.describe` tìm ra đúng thanh đao trong số món không tên |
| `casting.join` | Casting EP09 thiếu Samehada | Phải liệt kê chỗ thiếu cho S03 và S04 |
| `scene.review` | Bảng cảnh `smoke-api-demo` S01 | Phải báo Minh trống mặt |
| `scene.review` | EP09 S03, cut b11.2 và b11.3 | Phải báo không thấy Samehada |
| `scene.review` | EP09 S04, câu "Samehada và kunai va chạm vào nhau" | Phải báo không thấy vũ khí nào trong tay hai người |
| `scene.review` | 5–10 cut bạn đã khen | Không được báo lỗi nặng. Câu này đo báo động giả |
| `scene.review` | Hai cảnh mẫu ở `examples/`: bản tốt và mười bảy bản cài sẵn một lỗi | Bản tốt phải đạt. Bản có lỗi phải trượt hoặc nêu đúng lỗi |
| `scene.direct` | Hai cảnh mẫu: dựng tự do, dựng tiếp bố trí cho trước, sửa bài bị trả lại | Mọi điều phải thấy có đủ thứ cần trong khung hình; giữ chỗ đứng của cảnh trước; chỉ đổi chỗ bị góp ý |
| `audio.timing` | Bốn câu tự đặt, hai giọng, hai tốc độ, gọi dịch vụ thật | Nhịp đọc 7–24 chữ cái mỗi giây, nghỉ đúng chỗ. Chậm hơn là đã tính nhầm khoảng lặng, nhanh hơn là đọc thiếu chữ |
| `scene.render`, `video.render` | Cảnh mẫu | Đủ khung, đúng độ to, không có đoạn mất tiếng |

### 13.2 Cách chấm

- Chạy mỗi câu ba lần vì model có thể trả lời khác nhau. Ghi tỉ lệ đạt, tiền và thời gian.
- Lượt mà nhà cung cấp không nhận, như hết hạn mức trong ngày, không phải lỗi của block: đếm riêng, và đề chưa coi là đạt cho tới khi hỏi được đủ. Câu trả lời sai thì in kèm bài nộp, để không phải trả tiền hỏi lại mới biết vì sao.
- Ba lượt chạy song song dùng chung một bộ đếm giới hạn máy (`limits.json`), như khi làm phim.
- Bản mới thay bản cũ khi tỉ lệ đạt không giảm ở câu nào quan trọng và tổng điểm cao hơn.
- `scene.direct` không có đáp án cố định. Bạn xem hai bản đặt cạnh nhau, không ghi tên bản, và chọn bản tốt hơn.

---

## 14. Chống rối

Repo cũ rối vì cách mới được thêm vào mà cách cũ vẫn ở lại. Các luật sau nên nằm trong `AGENTS.md` của repo mới:

```md
1. Đọc BLUEPRINT.md trước khi sửa. Lệch bản vẽ thì sửa bản vẽ trong cùng thay đổi.
2. Mỗi việc chỉ có một cách làm. Thêm cách mới thì xóa cách cũ trong cùng thay đổi.
3. Không import chéo giữa các block. Test phụ thuộc phải xanh.
4. Không thêm phép kiểm thẩm mỹ vào code (mục 10).
5. Sửa block thì chạy đề thi của block đó và ghi kết quả.
6. Không gọi model trả phí khi chưa được phép cho lượt đó.
7. Phim không chờ duyệt cảnh. Agent không trả lời thay hay góp ý thay người dùng.
8. Không copy code từ repo cũ ngoài danh sách ở mục 12.2.
```

**Khóa API:** mỗi nhà cung cấp có một biến riêng và không bao giờ mượn khóa của nhau. Repo cũ có chỗ lấy khóa OpenAI gửi sang gateway Anthropic khi thiếu khóa. Thiếu khóa thì báo lỗi và dừng.

`GEMINI_API_KEY` chứa được nhiều khóa. Khóa bị thu hồi, hết hạn hay bị chặn thì bị loại, việc chạy tiếp bằng khóa sau. Hết hạn mức thì chờ đúng thời gian Google báo rồi hỏi lại bằng chính khóa đó; hết hạn mức ngày thì dừng. Không đổi khóa để lách hạn mức: Google tính hạn mức theo dự án chứ không theo khóa, và điều khoản cấm lách. Khóa không bao giờ hiện trong lỗi hay nhật ký.

---

## 15. Model

`config/models.json` gán model cho từng block. Chọn bằng kết quả đề thi, không theo tên.

| Block | Nên thử đầu tiên | Ghi chú |
|---|---|---|
| `story.facts` | Gemini 3.5 Flash-Lite | Chỉ đọc chữ |
| `asset.describe`, `face.describe` | Gemini 3.5 Flash-Lite | Việc nhiều, lặp lại |
| `asset.cast` | Gemini 3.5 Flash-Lite | Cần nhìn tốt |
| `scene.direct`, `scene.review` | IDE. Chạy bằng API thì là Gemini 3.5 Flash-Lite | Flash-Lite chưa đạt đề thi của hai block này |

Từ 2026-12-24 chỉ dùng Gemini, để rẻ. Bộ nối Claude vẫn còn: đổi tên model trong `config/models.json` là đổi hãng.

**Kết quả thi bằng Gemini 3.5 Flash-Lite, 2026-12-24, mỗi câu một lần [đo]:**

| Block | Đạt | USD một câu | Nhận xét |
|---|---|---|---|
| `asset.scout` | 2/2 | 0,005 | Tự hỏi bằng tiếng Trung, đúng ý |
| `asset.cast` | 11/12 | 0,008 | Dùng được |
| `story.facts` | 8/10 | 0,009 | Một câu trượt chỉ vì chạm trần chi phí của lượt thi |
| `asset.describe` | 12/15 | 0,0015 | Không nhận ra hình nộm, hay lẫn mặt vẽ liền với mặt rời |
| `scene.review` | 11/18 | 0,015 | Chưa dùng được: thấy cả thứ không có trên hình, bỏ sót người biến mất |
| `scene.direct` | 1/4 | 0,05–0,10 | Chưa dùng được: đúng người đúng chỗ nhưng máy quay đứng yên, không có cận cảnh |

Mỗi câu mới thi một lần nên điểm còn dao động. `asset.cast`, `scene.review` và `scene.direct` chưa thi lại sau khi bộ nối được sửa trong cùng ngày. Vì điểm này, từ 2026-12-24 hai block cuối giao cho IDE (mục `ide` trong `config/models.json`). Muốn đưa chúng về lại API thì cần model mạnh hơn, hoặc thử mức suy nghĩ cao hơn trước.

**Gói miễn phí không đủ để dùng Gemini 3.8 Flash [đo]:** 20 lượt mỗi ngày, 5 lượt mỗi phút, mỗi lượt chờ 78–122 giây, lượt bị báo quá tải cũng tính vào hạn mức. Một lần thi `scene.direct` cần khoảng 60 lượt. Mới chấm được một câu `scene.review` (cây bút không có trên hình): 3.8 Flash nhìn đúng, 3.5 Flash-Lite nhìn sai. Muốn thi trọn phải bật thanh toán cho dự án.

**Thử Antigravity làm IDE, 2026-12-24 [đo]:** `agy` 1.6.2 với Gemini Neon (Medium), mới bốn câu. `scene.direct` đạt 1/1 (câu tiệm sách, 354 giây). `scene.review` đạt 2/3 (mỗi lần gọi 148–186 giây), mở đủ ảnh. Câu trượt là câu "bản dựng tốt", và model chê đúng: ở khung đầu của b3.1 trong bản mẫu, Lan mang mặt cáu và cây bút lơ lửng ngoài tay. Bản mẫu đó đã sửa ngày 2026-12-25, cùng ba chỗ khác người soát chê đúng ở hai cảnh mẫu, và hai câu "bản dựng tốt" đạt 2/2. Khi đạo diễn, model không mở 16 trên 43 ảnh được trả về, và nộp bài mà không xem lại cả cảnh sau lần sửa cuối.

**Cảnh mẫu bằng một lệnh, 2026-12-25 [đo]:** `npm run film -- --example --agy=gemini-4-neon-medium` tự dựng (254 giây), tự soát (101 giây), bị chê ba lỗi có thật nên tự dựng lại (308 giây), soát lại (124 giây) rồi dừng ở cổng duyệt. Lượt soát sau còn hai góp ý nhỏ và một điều phải thấy chưa rõ (động tác giũ nước mưa).

**Thêm bối cảnh truyện và chọn mặt theo số, 2026-12-25 [đo]:** cùng cảnh, cùng model, cùng lệnh. Trước: lúc giật mình Lan mang mặt `惊讶` (lông mày chụm, nhìn ra là giận), rồi mặt nghiêm; người soát vẫn cho qua. Sau: mặt hoảng hốt, mắt trắng, hai tay hất lên làm rơi bút, rồi chụp lấy phong thư ôm vào ngực, rồi dè chừng. Lượt soát đầu chê hai lỗi có thật (phong thư lơ lửng khi hai tay đã giơ lên), lượt hai đạt với một góp ý nhỏ. Dựng 305 và 180 giây, soát 155 và 130 giây. `story.facts` viết bối cảnh đạt 2/2 câu. Câu "giật mình bằng một khuôn mặt giận" của `scene.review` đạt 2/2 lần. Mỗi con số mới là một, hai lượt chạy.

**Tự xem lại trước khi nộp, 2026-12-25 [đo]:** cùng model, `scene.review` đạt 5/6 câu (hai bản tốt, câu mặt giận, ba câu có người hoặc mặt biến mất), mỗi câu một lần, 119–198 giây. Cả sáu lượt đều gọi `frames.closer` đúng một lần rồi mới nộp. Câu trượt là Minh biến mất giữa hai cut; sau khi `frames.closer` trả thêm mọi cut xếp cạnh nhau thì câu đó đạt 1/1 (158 giây). **Chưa đo:** hai bản tốt có bị chê oan sau lần sửa cuối đó không; đạo diễn thật làm việc với luật ba vòng ra sao; flow quay về bản ít lỗi nhất trong một lượt dựng thật. Ba điều này mới có test bằng agent giả.

**Đạo diễn chính và người xem hình, 2026-12-25 [đo]:** `agy` với Gemini Neon (Medium), mỗi câu một lần. `scene.board` đạt 3/3, 200 tới 266 giây mỗi câu. `scene.watch` đạt 3/4, 127 tới 167 giây mỗi câu: nhận ra mặt giận, người biến mất và phong thư biến mất, nhưng trượt câu "bản dựng tốt" vì chê nặng hai cut: b2.2 (Minh đưa tay lên đầu chứ không giũ nước khỏi áo) và b3.2 (Lan lo mà như cười gượng). Xem lại hình thì cả hai lời chê đều có cơ sở, nên chưa rõ là người xem quá khắt khe hay bản mẫu chưa thật tốt. Chưa sửa đề, chưa sửa lời dặn. Hai lượt `scene.watch` trước đó hỏng trước khi model nhận được đề (thiếu một ảnh trong bản chép dữ liệu, rồi mất kết nối), không tính điểm. Một lần mỗi câu thì chưa biết điểm có ổn định không.

**Bài học về cách đo:** ngày đó cùng một câu thi được chạy tới năm lần vì sửa từng chút rồi thi lại. Từ nay gom thay đổi rồi mới thi, câu đã đạt thì không thi lại khi thay đổi không chạm tới nó, và ưu tiên dựng truyện mới hơn là dựng lại cảnh mẫu.

**`asset.describe` bản 3, Gemini 3.5 Flash-Lite, 2026-12-25 [đo]:** thêm bảy câu về mắt, đề còn 22 câu.

| Bản | Đo trên | Đạt |
|---|---|---|
| 2: một mục `face`, đầu chưa ghép mặt là một ô giữa các ô khác | 8 câu có chữ "mắt", ba lần | 18/24 lượt |
| Hỏi riêng mắt, đầu vẫn là một ô giữa các ô khác | cả 22 câu, một lần | 17/22 |
| 3: hỏi riêng mắt, đầu nằm riêng một ảnh | 7 file, gồm cả 5 file vừa trượt, một lần, chỉ xem câu trả lời về mắt và thân | 7/7 |
| 3 | cả 22 câu, ba lần | **64/66 lượt** |
| 3 | 8 câu có chữ "mắt" như dòng đầu, ba lần | 23/24 lượt |

Hỏi khác đi không chữa được lỗi: model tả "mắt đen tròn" ở cái đầu không có mắt, tức là nhìn nhầm sang ô mặt bên cạnh. Tách đầu ra một ảnh riêng thì lời tả đúng với hình. Đổi lại mỗi nhân vật tốn thêm một ảnh, trung bình 0,0026 USD một file (cả lượt thi: 0,1718 USD, 301 giây). Hai lượt trượt thuộc `绿衣服路人` và `桃地再不斩`, mỗi câu 2/3: chỗ mắt để trống mà vẫn bị cho là đã có mắt. Chưa so với model mạnh hơn.

**`asset.describe` bản 4, thêm phép đo đầu trống, 2026-12-25 [đo]:** đo cả 2.408 nhân vật có dáng và có nguồn mặt: 1.728 (72%) chắc chắn trống, 677 phải nhìn, 3 không đo được. Đã nhìn bằng mắt cả 1.728 đầu ở cỡ nhỏ, phóng to những đầu đáng ngờ: không đầu nào có mắt hay miệng vẽ sẵn. Phép đo không trái đáp án nào trong đề, và chữa chắc chắn `绿衣服路人`, một trong hai câu bản 3 còn trượt. Câu kia, `桃地再不斩`, có băng quấn nên vẫn do model nhìn. Đo lúc đầu trên ảnh xem thử, sau đổi sang đọc thẳng PSD: 255 trên 260 đầu cho cùng kết quả, 2 đầu mới được gọi là trống đều trống thật. Đề có thêm ba câu, thành 25. 

**Bản 4 thi dở, 2026-12-25 [đo]:** khóa miễn phí hết 500 lượt trong ngày nên chỉ 48 trên 75 lượt trả lời được, đạt 43. Năm lượt sai: `鬼新娘②` 3/3 (khăn trùm kín đầu mà model coi là đầu trống), `Q版面具男` 1/3, `卡卡西` 1/3. Đáp án cũ của `卡卡西` sai: giữa băng trán và khăn che miệng chỉ có da trơn, và file không có mặt nào, nên đúng phải là `none`. 27 lượt còn lại không trả lời được vì hết hạn mức, hoặc vì ba lượt chạy song song đòi quá số tiến trình đọc PSD (đã sửa, xem 13.2). Bản 5 nói rõ hơn về vải trùm kín đầu. **Bản 5 chưa thi.**

**Chuyển các block ngoài phần cảnh sang API, 2026-12-26 [đo]:** Gemini 3.5 Flash-Lite, mỗi câu một lần, cả thảy 0,39 USD.

| Block | Đạt | USD một câu | Sai ở đâu |
|---|---|---|---|
| `story.facts` bản 3 | 7/10 | 0,009 | Gán nhầm người nói, bối cảnh thiếu lý do hoặc thiếu cảm xúc, một phong thư hai trạng thái chỉ ghi một |
| `scene.review` bản 6 | 6/13, còn 7 câu chưa thi vì hết trần | 0,023 | Chê oan một bản tốt; nói "đã thấy" với điều không có trên hình; bỏ sót Minh biến mất và bong bóng chỉ sai người |

Vì vậy `scene.review` ở lại mục `ide`. `story.facts` lúc đó dùng API được vì bạn còn xem và sửa truyện ở cổng duyệt; cổng này đã bỏ từ 2026-12-28. Các block ngoài phần cảnh chỉ sang API khi lệnh có cả `--agy` (hoặc `--ide`) lẫn `--usd`; thiếu `--usd` thì Antigravity làm hết. Đổi model là đổi khóa dùng lại, nên phim đang làm dở mà đổi thì các bước đó làm lại từ đầu.

**Còn hỏng, thấy khi nhìn cả kho:** `家庭煮父` có mặt bị đặt lên ngực, vì chính file để các mặt ở đó. Chưa sửa.

Giá mỗi triệu token vào/ra, tra ngày 2026-12-24: Gemini 3.8 Flash 1,50/7,50 USD (tới hết 2026-12-31 chỉ một nửa; cấu hình ghi sẵn giá mới để trần chi phí không bị vượt), Gemini 3.5 Flash-Lite 0,30/2,50 USD, Gemini 3.1 Flash-Lite 0,25/1,50 USD. Để so: Haiku 5.5 0,10/0,50 USD, Sonnet 5.6 2/10 USD. Một ảnh là 1.120 token với Gemini 3, cỡ nào cũng vậy.

Chọn 3.5 Flash-Lite thay vì 3.1 rẻ hơn vì 3.1 có thể ngừng từ 2027-05-07, còn 3.5 chưa có ngày ngừng. Không dùng tên có đuôi `-latest` hay `-preview`: model phía sau có thể bị đổi hoặc ngừng, chỉ báo trước hai tuần.

Chi phí một cảnh có vòng nhìn và sửa: khoảng 0,4–1,2 USD **[ước]**. Đo lại ở cảnh đầu tiên rồi mới đặt trần.

---

## 16. Lộ trình

Mỗi mốc có điều kiện xong. **"Đã viết" nghĩa là code, test và đề thi chạy được, chưa có nghĩa là model thật làm tốt.** Block `agent` chỉ được coi là xong khi đạt đề thi bằng model API.

**Mốc 0: nền**
- [x] Tạo repo mới, dựng khung thư mục, test phụ thuộc.
- [x] Engine vẽ khung hình và xuất video, viết mới (mục 12).

**Mốc 1: bộ chạy và chọn tài nguyên**
- [x] `core`: việc, kho kết quả, chạy song song, ngân sách, trả lại việc, kiểm tra flow khi nạp.
- [x] `asset.index` cho cả kho.
- [ ] `asset.sheet` và `asset.describe` (đã viết): viết thẻ cho 100 nhân vật và toàn bộ đạo cụ, bạn chấm, rồi mới chạy phần còn lại. **Cần model API.**
- [ ] `story.facts` (đã viết). **Cần model API.**
- [x] `gate.approve` và trang duyệt cho truyện, casting, cảnh.
- [ ] `asset.cast` (đã viết), `casting.join`. **Cần model API.**
- [x] Cửa MCP bốn công cụ.
- **Xong khi:** các câu của `story.facts`, `asset.index`, `asset.describe`, `asset.cast` và `casting.join` ở mục 13 đạt, chạy được bằng cả API và IDE qua cùng block.

**Mốc 2: mắt của reviewer**
- [ ] `scene.review` (đã viết). **Cần model API.**
- **Xong khi:** đạt mọi câu của đề ở cả ba lần chạy. Chưa đạt thì đổi model hoặc cách hỏi, chưa làm mốc 3.

**Mốc 3: một cảnh trọn vẹn**
- [x] `scene.pack`, nhóm `scene` trong flow, góp ý của bạn quay lại đạo diễn, `scene.render`.
- [ ] `scene.direct` (đã viết). **Cần model API.**
- [x] `audio.timing` và công cụ `voice.speak` với giọng Edge.
- **Xong khi:** một cảnh đi từ chữ tới lúc bạn duyệt mà không ai sửa file bằng tay, và bạn chọn nó hơn bản cũ của cùng cảnh.
- **Lần chạy trọn đầu tiên, ngày 2026-12-24:** một truyện hai cảnh tự đặt đi từ file chữ tới video 23,8 giây bằng tranh thật, qua đủ bốn lần duyệt của người dùng, không ai sửa file bằng tay. Năm block agent do model trong IDE làm, chính là agent đã viết các block, nên đây chưa phải kết quả của model API. Các chỗ hở tìm được:
  - **Kho chưa có thẻ trông giống kho không có.** `asset.cast` trả lời "kho không có đồng hồ hợp" trong khi kho có một chiếc, chỉ là file đó chưa có thẻ. **Đã sửa** bằng cách tìm trực tiếp trên cả tên và ảnh xem thử của kho.
  - **`story.facts` bỏ sót người được gọi tên.** Một vai gọi "Lan ơi, ở đây!" nhưng Lan không nằm trong `uses` của cảnh, nên `scene.pack` không đưa Lan tới đạo diễn và cảnh kết hụt. **Đã sửa:** mỗi cảnh ghi `present` (mục 7.3), đề thi có câu cho lỗi này.
  - **Đồ vật chỉ có một trạng thái.** Truyện nói mở thư ra đọc, hình duy nhất là phong bì còn niêm kín. **Đã sửa:** mỗi trạng thái là một nhu cầu riêng.

**Mốc 4: một tập**
- [x] `video.render`, `SceneState` nối giữa các cảnh.
- **Xong khi:** xuất được một tập ngắn từ 3 cảnh trở lên, bối cảnh giữ nhất quán.

**Mốc 5: mở rộng**
- [x] Sơ đồ flow trên UI, làm sớm vì cần để theo dõi (mục 19.5).
- [ ] Block mới ở mục 8.3, worker riêng, Docker, kéo thả.
- Chỉ đóng gói Docker khi render thành chỗ chậm nhất, cần xuất nhiều tập cùng lúc, hoặc có người khác cần chạy. Block đầu tiên nên đóng gói là `scene.render`. Font đã nằm trong repo.

---

## 17. Rủi ro

| Rủi ro | Dấu hiệu | Cách xử lý |
|---|---|---|
| Mải xây nền tảng, không ra phim | Hết mốc 1 mà lõi vẫn phình | Giữ trần 2.000 dòng cho lõi, không kéo thả trước mốc 5 |
| Reviewer nhìn kém | Trượt đề mốc 2 | Dừng ở mốc 2, thử model và cách hỏi khác |
| Kho thiếu tài nguyên cần thiết | `casting.join` liệt kê nhiều chỗ thiếu | Bạn chọn cách xử lý theo mục 7.3. Nếu thiếu thường xuyên thì làm `asset.generate` sớm hơn mốc 5 |
| Thẻ tài nguyên mô tả sai | Tìm ra ảnh không đúng lời tả | Chấm lô đầu bằng mắt. Số dáng, số mặt lấy từ chỉ mục, không lấy từ model |
| Chi phí vượt dự tính | Cảnh đầu quá 1,5 USD | Giảm số vòng, dùng ảnh nhỏ cho vòng phác, chỉ dùng model mạnh ở vòng cuối |
| Repo mới lại rối | Hai cách làm cùng một việc | Luật 2 ở mục 14 |

---

## 18. Cần bạn quyết

| Câu hỏi | Tôi đề xuất |
|---|---|
| Chế độ của repo `reelblocks`? Hiện đang công khai | Riêng tư, vì có tài nguyên của bên thứ ba |
| Có cần chỉnh keyframe bằng tay ngay trong hệ thống mới? | Chưa. Cần thì đẩy sang Studio cũ |
| Truyện nào dùng cho cảnh đầu tiên ở mốc 3? | `smoke-api-demo` S01, vì ngắn và có lỗi đã biết để so |
| Model nào đỡ khi model chính từ chối trả lời một đề bài? | Để trống. Việc đó dừng và báo lý do |
| Trần tiền cho đề thi và cảnh đầu? | Bạn đặt trước khi chạy model lần đầu |

---

## 19. Phiếu từng block

Khi viết một block, chép phiếu của nó thành phần mở đầu của `block.ts`. Số ngân sách là trần cho **một lượt chạy** và đều là **[đề xuất]**: chỉnh lại sau lần chạy thật đầu tiên. Trần của cảnh (mục 5.4) vẫn là trần cuối cùng, tính gộp mọi lượt.

### 19.1 `asset.index` · code · mốc 1 · đã viết

- **Nhận:** một `LibraryFile`. Công cụ `psd.read` đổi mã thành đường dẫn, block không thấy đường dẫn.
- **Trả:** `AssetIndex`.
- **Các bước:** đọc cây lớp → nhận nhóm dáng `动作…` và các nhóm mặt `…表情…`, `…瞳孔`, kể cả khi nhóm mặt nằm trong nhóm dáng → bỏ phông trơn → liệt kê từng món còn lại → xác định `faceSource`, đo chỗ của mặt mẫu, tính độ dời của từng bộ mặt.
- **Dáng để sai chỗ vẫn phải nhận ra.** Vài file, trong đó có `卡卡西` và `大筒木舍人`, để dáng rời hoặc đặt tên nhóm khác. File có nhóm mặt, hoặc có lớp `站立`, mà không có nhóm dáng thì phần còn lại là dáng.
- **Bộ mặt để rời.** `【新表情】豆豆眼` có 73 mặt không nằm trong nhóm nào. File không có dáng mà có cả lớp `微笑` và `生气` là một bộ mặt.
- **Bộ mặt bị bỏ quên.** Bộ thứ hai có `微笑` nằm đúng một trong hai vị trí mặc định (363,162 hoặc 385,179) thì được dời theo bộ chính, lấy trung vị độ lệch của các biểu cảm trùng tên. Bộ họa sĩ đã đặt tay thì **không** dời: dời hết mọi bộ từng làm hỏng các nhân vật Q版.
- **Chỉ nói điều mà cấu trúc lớp chứng minh được.** Block ghi *dạng file*, không đoán đó là đạo cụ hay hiệu ứng, và không dùng tên file. Loại do `asset.describe` nhìn hình mà ghi vào thẻ.

| Dạng | Nghĩa |
|---|---|
| `character` | Có dáng hoặc có mặt. Chỉ có mặt mà không có dáng thì là bộ mặt dùng chung |
| `scene` | Một bức tranh phủ kín khung, trong một lớp đặc hoặc vẽ thành nhiều lớp cùng rộng bằng khung |
| `sheet` | Nhiều món rời |
| `single` | Một món. Quái vật, thú và xe cộ chỉ có một hình đều nằm ở đây |
| `merged` | Không còn lớp, chỉ có ảnh đã gộp |
| `empty` | Không có gì dùng được |

- **File hỏng là một kết quả,** kèm lý do, không phải lỗi của block. Lượt quét vẫn đi tiếp.
- **Chặn khi:** mã trả về khác mã file; một lớp bị dùng cho hai vai trò; có mặt mẫu mà không phải mặt dùng chung, hoặc ngược lại.
- **Máy:** `psd`. Không gọi model. Cây lớp được giữ trong `data/psd-trees.sqlite`, nên sửa cách phân loại không phải đọc lại 64 GB. Chỉ file đổi dung lượng hoặc ngày sửa mới bị đọc lại.
- **Khung viền đỏ quanh mặt mẫu dày 3–4 điểm ảnh.** Code cũ chỉ xóa tới 3 nên giữ sót khung ở mặt lớn, làm sai chỗ đặt mặt.
- **Kết quả đo ngày 2026-12-23:** 7.696 file trong 14 phút, không việc nào lỗi. Chạy lại khi không có gì đổi mất 10 giây. Lập lại từ cây lớp đã lưu mất khoảng 45 giây.

| Dạng | Số file | | Nguồn mặt | Số file |
|---|---|---|---|---|
| `character` | 2.478 | | `own` | 2.399 |
| `scene` | 2.166 | | `shared` | 24 |
| `merged` | 1.086 | | `unseen` | 55 |
| `single` | 1.571 | | | |
| `sheet` | 298 | | | |
| hỏng | 97 | | | |

- **97 file hỏng đều là tải dở:** 17 file rỗng, 80 file bị cụt. Tải lại là dùng được. `npm run library -- broken` liệt kê đủ tên.
- **Chỉ mục cũ bỏ các lớp mặt trùng tên,** nên đếm thiếu mặt ở 2.124 nhân vật. 1.105 nhân vật có từ hai bộ mặt trở lên, mỗi mặt giờ mang tên bộ trong `set`.
- **Đề thi xanh chưa đủ.** Năm lỗi phân loại lọt qua đề thi, chỉ lộ ra nhờ ba việc dưới đây. Sửa cách phân loại thì làm lại cả ba, rồi thêm ca vừa tìm được vào đề thi:
  1. Soi bảng ảnh ngẫu nhiên của từng dạng.
  2. So kết quả cả kho trước và sau khi sửa.
  3. Cố ý phá từng luật, xem đề thi có bắt được không.
- **Từ repo cũ:** cách nhận phông trơn và khung viền trong `cũ:assets/src/psd-archive.mjs`, `cũ:story_workflow_ui/visual-editor/scripts/extract-one-psd.py`. Bỏ phần đoán loại theo tên.

### 19.2 `asset.sheet` · code · mốc 1 · đã viết

- **Nhận:** một `AssetIndex`.
- **Trả:** `AssetSheet`: ảnh rộng 1280px chia ô có đánh số, và chú thích ô nào là gì. Hầu hết file chỉ cần một ảnh, nhân vật cần hai.
- **Các ô:**

| Dạng file | Trong ảnh |
|---|---|
| Nhân vật | Một dáng đứng lớn, 5 dáng khác, 5 mặt phóng to. Bộ mặt nào cũng có ít nhất một ô. **Đầu chưa ghép mặt nằm riêng một ảnh**, vì đặt cạnh các ô mặt thì model lấy mắt của ô bên cạnh **[đo]** |
| Chỉ có mặt | 20 mặt, lấy đều các bộ |
| Nhiều món | Mỗi món một ô, 20 ô mỗi ảnh. Quá 40 món thì luôn là khung hình của một đoạn hoạt hình, nên chỉ lấy 20 khung trải đều |
| Bối cảnh | Toàn cảnh đúng như họa sĩ lưu, rồi 12 lớp lớn nhất |
| Một món, ảnh đã gộp | Một ô |

- **Lớp rời của nhân vật là thứ nhân vật đeo:** mặt nạ, kính, mũ, có khi cả mái tóc. Cả 12 file đều vậy **[đo]**. Dáng nào cũng đeo nó, riêng ô mặt thì không, để mặt không bị che.
- **Chặn khi:** ảnh ra trống hoàn toàn, hoặc nhân vật có nguồn mặt mà mặt không nằm trong vùng đầu. Đã thử luật này với cả 7.599 file đọc được, không file nào bị chặn oan.
- **Máy:** `psd`, qua công cụ `psd.draw`. Không gọi model. Trung bình 0,7 giây một file khi chạy hai tiến trình.
- **Đề thi chỉ đếm được ô, không biết hình có đúng không.** Đổi cách vẽ thì phải soi lại bằng mắt: `npm run library -- sheet <tên>`. Mắt nằm trên tóc và nhân vật bốn mắt đều chỉ lộ ra khi nhìn.
- **Từ repo cũ:** `cũ:story_workflow_ui/visual-editor/scripts/extract-one-psd.py`. Phần ghép mặt là viết mới.

### 19.3 `asset.describe` · agent · mốc 1 · đã viết, bản 3 thi đạt 64/66 lượt, bản 5 chưa thi xong

- **Nhận:** `AssetIndex` và `AssetSheet` của một PSD.
- **Trả:** một `AssetCard` cho mỗi nhân vật, hoặc mỗi thứ nếu PSD gộp nhiều món. Thẻ ghi các ô thuộc về nó, vì một thứ có thể được vẽ nhiều lần.
- **Các bước:** nhìn ảnh → tả ngoại hình, trang phục, thời đại, phong cách vẽ → ghi các tên gọi có thể dùng để tìm, cả tiếng Việt lẫn tiếng Trung.
- **Model ghi loại** (nhân vật, nền, đạo cụ, hiệu ứng). Với nhân vật, model nhìn ảnh đầu chưa ghép mặt, kể ở chỗ mắt và chỗ miệng có gì, rồi trả lời riêng về mắt: vẽ sẵn, bị che kín, hay để trống. Code suy ra `faceSource` từ mắt, model không tự kết luận.
- **Đầu chắc chắn trống thì code quyết, không theo model.** Công cụ `psd.drawn` ghép thử một khuôn mặt để biết chỗ của nó, rồi đo trên thân chưa ghép: không có nét nào nằm rời trong vùng mặt, và vùng mũi miệng sạch nét, thì đầu đó trống. "Trống" là chắc chắn. "Có nét" chỉ có nghĩa là phải nhìn, vì râu, nếp nhăn và tóc rủ cũng là nét, và khi đó câu trả lời của model được giữ. Phép đo chỉ bác câu "mắt đã vẽ sẵn", không bác câu "mắt bị che kín", vì khăn trùm cũng trơn như da. Đọc nhầm đầu trống thành mắt vẽ sẵn là lỗi nặng nhất của block này: nhân vật giữ nguyên một nét mặt suốt phim.
- **Thân là gì cũng hỏi riêng:** người, con vật, sinh vật, người máy, hình nộm, bóng một màu. Không phải người thì code ghi điều đó lên đầu `looks`, để người chọn vai không bỏ sót.
- **Tên file là manh mối tốt cho file nhiều món.** Nhiều file ghi đủ tên từng món, ví dụ `地球北极，地球南极，地球全貌…`, nhưng thứ tự chưa chắc trùng thứ tự lớp.
- **Model không được tự khai số liệu.** Số dáng, số mặt, nguồn mặt `own` và `shared` do code chép từ chỉ mục. `knownAs` chỉ ghi khi tên file hoặc hình cho thấy rõ là ai.
- **Chặn khi:** có ô món không thuộc đúng một thẻ, thiếu `looks`, trỏ tới ô không có trong ảnh, nhân vật mà không trả lời về thân, đầu và mắt, hoặc thứ khác mà lại trả lời; file nhân vật không có dáng nào mà không ghi là `faces`, hoặc ngược lại.
- **Phong cách vẽ là danh sách đóng** năm mục. Để model tự viết thì mỗi thẻ một kiểu chữ, và `casting.join` báo lệch phong cách ở mọi phim.
- **Máy và ngân sách:** `network`. 3 lần gọi, 0,02 USD, 10 phút. File 40 món cần khoảng 6.000–8.000 token trả lời **[ước]**.
- **Lệnh:** `npm run library -- cards --shape=sheet,single --usd=0.5`.
- **Đề thi:** 25 câu, đáp án soi bằng mắt.
- **Từ repo cũ:** không có. Đây là phần kho cũ thiếu.

### 19.4 `story.facts` · agent · mốc 1 · bản 4, ghi mục đích dùng tranh

- **Nhận:** `StorySource`. `known` là các món tập trước đã có tranh (mục 7.3); không có thì là phim lẻ, và mọi thứ như cũ. Chặn khi mã cũ bị dùng cho loại khác, hoặc trùng tên với món cũ mà khác mã.
- **Trả:** `StoryFacts`.
- **Các bước:**
  1. Code tách truyện thành các câu có đánh số. Đánh số theo câu chứ không theo đoạn, để một đoạn văn dài chia được thành nhiều beat.
  2. Model chia cảnh và beat bằng **số thứ tự câu**, không gõ lại lời truyện.
  3. Model ghi danh sách `needs`, rồi với từng cảnh: ai có mặt, bối cảnh truyện, người nói, điều phải thấy.
  4. `finish` điền nguyên văn vào từng beat theo số câu, và đánh mã `S01`, `b1`, `b1.m1`. Nhờ vậy không thể sai chữ. Ghép mọi `quote` lại thì ra đúng truyện, tới từng dấu cách.
- **Bàn nháp:** `story.put_needs`, `story.put_scene`, `story.show`. Model ghi từng cảnh và nhận lại ngay lỗi cùng số đo, ví dụ beat đọc quá dài, hay một người được nhắc tên ở cảnh mà họ không có mặt. Sửa một cảnh thì chỉ ghi lại cảnh đó, nên truyện dài không phải viết lại từ đầu.
- **Chặn khi:** có câu bị bỏ sót, dùng hai lần hoặc đảo thứ tự; `present` có thứ không phải vai; bối cảnh không nói gì về một người có mặt, nói hai lần, hoặc nói về người không ở đó; người nói, `usedBy` hoặc `uses` không có trong `needs`; `needs` trùng mã hoặc không ai dùng; beat không có chữ nào để đọc; beat có 0 hoặc quá 4 điều phải thấy; cảnh không dùng nơi chốn nào, vì `scene.pack` không dựng được cảnh như vậy.
- **Không chặn:** cách chia cảnh, chọn điều phải thấy. Không ai duyệt phần này: bạn góp ý ở cảnh nếu muốn.
- **Máy và ngân sách:** `network`. 12 lần gọi, 0,60 USD, 12 phút. EP09 có 71 đoạn, bản cũ chia thành 9 cảnh và 39 beat **[đo]**.
- **Đề thi:** 10 truyện ngắn tự đặt. Năm truyện cài lại các bẫy của EP09, `kim-dung`, `tayduky` và `smoke-api-demo`: tên chiêu thức, tác giả được trích lời, một người nhiều tên, vật được nói là không có, lời đối đáp không ghi ai nói. Hai truyện thêm sau: một đoạn văn dài phải chia thành nhiều beat, và truyện kể ngôi "tôi" có nhắc người đã mất. Ba truyện mới nhất: người chỉ được gọi tên mà vẫn có mặt; đồ vật có hai trạng thái và người ở đầu dây bên kia; một truyện dài 39 câu, ba cảnh. Ở hai truyện, bối cảnh phải nói đúng điều không nằm trong lời của cảnh (con gái đã bỏ đi vì mẹ giận) và gọi đúng tên cảm xúc. Ở mọi truyện, beat dài quá 230 chữ cái (khoảng 18 giây đọc) là trượt. `tests/story-facts.test.ts` thử chính cái đề: bài đúng phải đạt, mỗi bẫy phải bị bắt.
- **File truyện:** `apps/cli/story-file.ts` đọc file UTF-8 và bỏ các dòng chỉ có `* * *` hay `---`, để giọng đọc không phải đọc chúng.
- **Từ repo cũ:** ý của `verifyStoryBeats` trong `cũ:agent/src/pipeline/stage1-beats.mjs`.

### 19.5 `gate.approve` · human · mốc 1 · đã viết

- **Nhận:** `item` cần duyệt và `show`, những thứ hiện kèm để bạn xem.
- **Trả:** `item` đã duyệt, hoặc `sendBack` kèm góp ý nguyên văn.
- **Không sửa gì ngay tại cổng.** Duyệt đúng thứ đã hiện ra, hoặc trả lại kèm góp ý.
- **Cổng tự cho qua khi không có gì để hỏi** (`asks` trong `blocks/gate.approve/rules.ts`). Tài nguyên thì đi tiếp khi mọi cảnh đều có nơi chốn. Cảnh thì luôn đi tiếp, từ 2026-12-28, vì người dùng muốn bỏ phần mình phải xem. Sổ không ghi là bạn đã duyệt, và bạn vẫn mở lại được để trả lại kèm góp ý: đạo diễn chỉ sửa cut đó, rồi phim ghép lại.
- **Chữ ký gắn với mã băm của mọi thứ đã hiện ra,** gồm cả `show`. Khung hình đổi mà kế hoạch không đổi thì vẫn phải duyệt lại. Khi mở lại đúng bản cảnh đã duyệt, nút chính là “Đóng”, vẫn có thể chọn “Trả lại…”. Gửi trùng quyết định duyệt bản đó không khởi động lại phim. Cổng từ chối quyết định cho mã đã hết hiệu lực. Cổng cảnh liệt kê các điều phải thấy, điều bắt buộc trước.
- **Không cho duyệt vào ngõ cụt.** Cảnh không có nơi chốn nào có hình thì không dựng được, nên casting còn cảnh như vậy thì phải trả lại cho bộ chọn tài nguyên, không duyệt được.
- **Kho không có thứ đúng thì trang đưa ra thứ gần nhất, kèm hình.** Với phim cũ có hình đã sửa, trang còn hiện hình gốc để đối chiếu. Bấm "Lấy món này" là trả lại đúng nhu cầu đó cho `asset.cast` với lời dặn lấy thẻ ấy. Model vẫn không được tự lấy món na ná: chỉ bạn mới quyết là dùng tạm được.
- **Chờ duyệt không phải là lỗi.** Block dừng với `Waiting`. Bạn quyết xong thì chạy lại flow, phần đã làm được dùng lại. Quyết định nằm trong bảng `approvals`, bạn đổi ý lúc nào cũng được.
- **Chặn khi:** lệnh duyệt không đến từ phiên UI.
- **Máy:** `human`. Không tốn tiền.
- **Mỗi loại dữ liệu có một khung xem riêng:** truyện, casting, cảnh. Loại chưa có khung thì hiện JSON.
- **Trang ở `apps/ui/`,** do lệnh `npm run film` tự mở. Việc đã duyệt vẫn bấm vào lại được để đổi ý. Phim xong thì trang vẫn mở để xem video và đổi ý, đóng trang thì khoảng 10 giây sau lệnh tự dừng. Còn chỗ thiếu chưa trả lời mà bấm duyệt thì trang hỏi lại.
- **Trang cũng là màn theo dõi.** Phim hiện thành sơ đồ, mỗi node cho thấy sản phẩm của nó. Bấm một node để xem thứ nó nhận vào, thứ nó trả ra, từng thao tác của AI (mục 6), các lần làm lại kèm góp ý, và dữ liệu gốc. Dây nối vẽ từ flow. Chỗ đứng của node nằm ở bảng `PLACES` trong `apps/ui/map.js`; node mới mà chưa có chỗ thì `tests/monitor.test.ts` báo. Tên tiếng Việt của từng công cụ AI dùng nằm ở bảng `DOINGS` trong `apps/ui/side.js`, công cụ mới mà chưa có tên cũng bị báo. Cảnh đã duyệt và cảnh chưa tới lượt thu thành một hàng.
- **Gọi bạn khi cần.** Bật "Báo khi cần tôi" thì trình duyệt hiện thông báo lúc phim chờ duyệt, hỏng hoặc xong mà bạn đang ở cửa sổ khác. Nhịp hỏi của trang chạy trong `beat.js`, vì trình duyệt làm chậm đồng hồ của tab bị che, và khi đó lệnh sẽ tưởng trang đã đóng.
- **Nói bằng lời, không bằng mã.** Trang đổi mã nội bộ thành lời (`tidy` trong `apps/ui/dom.js`): `S02` là cảnh 2, `b3` là đoạn 3, `b3.1` là cut 3.1, tức cut đầu của đoạn 3. Mã chỉ còn ở mục Dữ liệu gốc.
- **`npm run monitor` xem lại phim cũ,** dựng từ sổ (`apps/ui/past.ts`), không chạy và không sửa gì. Việc đang làm lúc lệnh dừng thì hiện là "dừng giữa chừng", không nói là đang làm. Phim làm trước khi có sổ này không có trong danh sách. Sơ đồ vẽ theo flow hiện tại, nên phim cũ có bước soát thì bước đó không hiện.

### 19.6 `asset.cast` · agent · mốc 1 · bản 13, chỉ chọn tranh có sẵn

Cách làm việc: mục 9.1.

- **Nhận:** một `AssetNeed` và `acts`: những nét mặt truyện đòi vai đó phải diễn.
- **Trả:** một `CastChoice`. Không chọn gì là câu trả lời hợp lệ.
- **Công cụ** gồm `assets.discover` (mục 19.14), `assets.compare`, `assets.view`, `assets.card`, `assets.chosen` và `assets.cut`.
- **`finish`:** `assets.cut` trích đúng tài nguyên đã chọn thành từng ảnh nền trong: các dáng, các mặt đã dời về đúng đầu, và đồ đeo trên mặt như kính, mặt nạ. Ứng viên bị loại thì không trích.
- **Thời tiết không tìm trong tranh.** Mưa, tuyết, sương là hiệu ứng do đạo diễn vẽ thêm, nên nơi khô ráo vẫn đúng khi truyện cần mưa. Chiều ngược lại thì không: tranh vẽ sẵn mưa không làm trời tạnh được. Trước bản 4, truyện cần "cổng trường mưa" thì cả bốn cổng trong kho đều bị loại vì trời nắng. Từ bản 12, ánh sáng và hơi nóng của vật cũng vậy: phim "Chiếc đèn lồng đỏ" thiếu hoa sen dù kho có, vì tranh "không phát sáng" **[đo 2026-12-29]**.
- **Chỉ dùng món đáp ứng sẵn các điều phải có.** Thiếu điều nên có vẫn được chọn. Nếu Mun cần lông đen mà chỉ có mèo trắng, trả `card: null` và `faces: null`. Bài nộp không nhận yêu cầu sửa. `CastChoice` vẫn giữ `mend` và `before` để tương thích, cả hai luôn là `null`. Mã thẻ sau khi trích ảnh phải trùng mã đã chọn.
- **Vai phải diễn thì cần mặt đổi được (từ bản 6).** Người mặt vẽ liền chỉ được lấy khi kho không còn ai khác hợp. Ngày 2026-12-25 bản 5 chọn một ông lão chỉ có một vẻ cau có cho vai phải hụt hẫng rồi sửng sốt, và cả cảnh phải dựng lại.
- **Kho không có thì dừng sớm (từ bản 10).** `assets.discover` luôn trả 20 hình gần nhất, nên trước đây AI không biết khi nào nên thôi: tìm mèo đen 6 lượt, đĩa cá 5, mảnh cốc vỡ 5 **[đo 2026-12-28]**. Giờ sổ tra tên (mục 19.14) báo cả kho có bao nhiêu file mang tên đã hỏi, và lời dặn chỉ cho xem đúng kệ một lần (người dùng chốt 2026-12-28: không tìm thứ không tồn tại). Chỉ sang kệ khác khi sổ tra tên chỉ tới đó. Code cũng thôi bắt mở hai ứng viên gần nhất. Bản 10, khi còn cho tìm thêm một lượt, hỏi lại đúng ba món đó, mỗi món còn 2 lượt, vẫn trả lời là không có, tổng thời gian từ 284 xuống 215 giây **[đo 2026-12-28]**. Đây là lời dặn, code không chặn. Món trong file nhiều đồ có thể không có tên, nên số 0 không tự kết luận thay cho hình.
- **Mượn mặt chung:** nhân vật `shared` phải chọn thêm một bộ mặt của thẻ loại `faces`. Code canh bộ đó theo tâm và bề rộng của mặt mẫu.
- **Chặn khi:** mã không có trong kho; thẻ nơi chốn cho một vai hay đạo cụ, hoặc ngược lại; chọn thứ chưa mở bằng `assets.view`; loại bằng `passed` thứ chưa từng xem; vai mà đầu trống không ghép mặt được; thiếu hoặc thừa bộ mặt mượn.
- **Máy và ngân sách:** `network`, `psd`. 12 lần gọi, 0,30 USD, 10 phút. Trích một nhân vật khoảng 100 lớp mất 3–8 giây **[đo]**.
- **Kiểm tra bản 8 ngày 2026-12-28.** Kiểm tra kiểu và 37/37 bài kiểm thử cục bộ đạt, gồm ranh giới block và luồng phim giả lập. Thử lại 15 lựa chọn đã lưu của bản 6 bằng mã bản 8, bỏ trường `mend` khi giá trị cũ là `null`. Giữ nguyên 5 món có sẵn và 2 kết quả thiếu. Lược đồ bài nộp từ chối cả 8 yêu cầu sửa. Ca Mun loại mèo trắng và chấp nhận báo thiếu khi đã xem hai ứng viên. Đây là kiểm tra trên dữ liệu đã lưu. Đề 15 câu qua Antigravity với `gemini-4-neon-medium`, mỗi câu một lần, khi mới 4.957 trên 7.696 file có trong chỉ mục hình: **đạt 15/15**, 680 giây **[đo 2026-12-28]**. Lúc đầu đề báo 13/15 vì so chữ trong tên thẻ: con phố nhỏ ban đêm chọn "Con hẻm nhỏ ban đêm", tờ thư đã mở chọn tờ giấy có chữ mà file gọi là "Đơn bảo hiểm". Người dùng xem hình và xác nhận cả hai đều đúng, nên đề được sửa rồi chấm lại đúng các tranh đó, không hỏi lại AI. Đề nay nhận cả hẻm và ngõ, còn tờ thư thì chấm theo lời tả hình: tờ giấy có chữ, không phong bì, không con dấu. Đề chưa ghi điều phải có, nên không chấm phần đó.
- **Lịch sử đề thi trên kho thật.** Câu ông già phải diễn nét mặt thêm cùng bản 6. Bản 6 qua Antigravity với `gemini-4-neon-medium`, mỗi câu một lần: đạt 14/15, 507 giây; trượt lại câu tờ thư đã mở **[đo 2026-12-26]**. Câu mèo đen ở bản 5 từng yêu cầu chọn mèo trắng và nhờ sửa màu. Bản 8 chỉ chấp nhận mèo nhà đã có lông đen hoặc báo thiếu. Câu cổng trường trong mưa thêm cùng bản 4. Bốn câu có đáp án là không có: Samehada, tờ thư đã mở (kho chỉ có phong bì còn niêm), cây đèn dầu, ông lão. Agent viết block đã tự làm qua đường IDE và đạt 12/12, nhưng người viết đề tự làm bài thì chỉ chứng minh đường ống chạy đúng. Bản 4 chạy qua Antigravity với `gemini-4-neon-medium`, mỗi câu một lần: đạt 12/13, câu cổng trường trong mưa đạt **[đo 2026-12-25]**. Câu trượt là tờ thư đã mở: AI lấy một dải thư dài uốn lượn kiểu hài. Hỏi lại riêng câu đó thì lời dặn mới đạt 2/3 và lời dặn cũ cũng 2/3, nên đây là chỗ yếu có từ trước. Bản 5 cùng cách chạy: đạt 14/14, 501 giây **[đo 2026-12-25]**. Mỗi câu mới hỏi một lần, nên chưa thể nói câu tờ thư đã hết yếu. **Chưa chạy với model API.**
- **Món tập trước đã có (từ bản 13):** `kept` có tranh thì trả lại ngay, không gọi model (mục 7.3).

### 19.7 `casting.join` · code · mốc 1 · đã viết

- **Nhận:** `StoryFacts` và mọi `CastChoice`.
- **Trả:** `CastingLock`, gồm danh sách chỗ còn thiếu, và `nowhere`: các cảnh không có nơi chốn nào có hình. Chỉ `nowhere` mới làm phim dừng để hỏi bạn (mục 7.3).
- **Các bước:** gom lựa chọn theo `needs` → với mỗi điều phải thấy mức `must`, tra `uses` xem đủ tài nguyên chưa → liệt kê chỗ thiếu kèm cảnh bị ảnh hưởng.
- **Chặn khi:** có nhu cầu chưa có câu trả lời. **Chỗ thiếu không chặn block này,** `scene.pack` lo phần đó.
- **Báo để bạn xem, không chặn:** hai vai khác nhau dùng cùng một nhân vật; phong cách vẽ lệch nhau; vai có mặt trong một cảnh mà không có hình; vai phải diễn nét mặt mà tranh chỉ có mặt vẽ sẵn, kèm những chỗ truyện cần. Phim kể những chỗ đó bằng dáng.
- **Máy:** không cần gì đặc biệt.

### 19.8 `audio.timing` · code · mốc 3 · đã viết

- **Nhận:** một `Scene` và một `Voice` (giọng, tốc độ, khoảng đệm).
- **Trả:** `TimingLock` của cảnh đó. Phim chạy 30 khung mỗi giây.
- **Các bước:** đọc từng beat bằng `voice.speak` → đo độ dài file thật → số khung = nghỉ trước + tiếng + đệm + nghỉ sau.
- **Mốc đọc từng từ:** `marks` ghi chữ cái thứ mấy được đọc ở giây thứ mấy, do dịch vụ giọng trả về. Phụ đề, đạo diễn và reviewer cùng dùng mốc này để biết cut nào nghe câu nào. So với tiếng thật, lệch khoảng 0,1 giây, chỗ lệch nhất 0,24. Chia đều theo số chữ như trước thì lệch tới 0,95 giây **[đo 2026-12-24]**. Dịch vụ không cho mốc thì chia đều.
- **Nghỉ:** trước beat đầu cảnh 6 khung. Sau lời bỏ lửng (`...`, `…`) 10 khung, sau lời thoại kết thúc bằng `!` 4 khung. Khoảng đệm sau mọi beat là 10 khung, do lệnh `film` đặt.
- **Công cụ `voice.speak`** (`packages/audio/`): giọng ghi là `<dịch vụ>.<người đọc>`, ví dụ `capcut.mai`. Mỗi dịch vụ là một file riêng gắn vào bằng tên. Hiện có `capcut` và `edge`.
  - **CapCut** (`capcut.ts`) là giọng nên dùng từ 2026-12-29. Bốn giọng: `mai`, `nam-tram`, `alex-dai-de`, `review-phim-4`. Đây không phải cửa chính thức: gói của bên thứ ba gọi như ứng dụng CapCut, nên có thể bị chặn bất cứ lúc nào. Nó trả từ đã đọc chứ không phải từ đã viết (chữ thường, số đọc thành chữ, xen dấu nghỉ), nên `inTheText` dò lại theo văn bản. Giọng `mai` đọc cả tập 7 "Kẻ quét sân", 18 đoạn, trong 65 giây, không hỏng đoạn nào, đủ mốc cho mọi từ **[đo 2026-12-29]**. Cùng truyện đó Edge mất 14 phút.
  - **Khoảng lặng ở hai đầu file bị cắt bỏ.** Edge thêm 0,2–0,3 giây trước và 0,8–1,5 giây sau mỗi câu **[đo]**. Để nguyên thì phim khựng lại sau mỗi beat.
  - **Lưu theo lời đọc, giọng và tốc độ,** trong `data/voices.sqlite`. Sửa điều phải thấy không đọc lại. Đổi tốc độ thì `ffmpeg` làm từ bản tốc độ 1, không gọi lại dịch vụ.
  - **Lỗi tạm thì chờ lâu dần rồi thử lại, tối đa 20 lần,** mỗi lần cách nhau không quá 10 giây, tổng cộng tới khoảng 7 phút một câu. Edge nhận lời rồi ngắt trước khi gửi tiếng: gọi trần chỉ được 4 trên 31 lượt, thư viện tự gọi 3 lượt một lần thử nên mỗi lần thử được khoảng một phần ba, hỏi từng câu hay ba câu một lúc cũng vậy **[đo 2026-12-25]**. Với 8 lần thử, khoảng 1 trên 30 câu vẫn hỏng, và một câu hỏng là phim dừng. Hết lượt thì báo lỗi, không tự đổi sang giọng khác.
  - **Lỗi thử lại cũng vô ích thì báo ngay:** giọng không tồn tại, chưa cài gói, bị từ chối 403. Bản `edge-tts` 7.2.8 bị từ chối ở mọi lượt thử, bản 7.4.2 thì chạy **[đo 2026-12-24]**.
- **Chặn khi:** số beat hoặc thứ tự khác với cảnh, tổng khung sai, file không có tiếng.
- **Lệnh `film` đọc thử một câu trước** khi gọi model nào, nên sai giọng thì biết ngay mà chưa tốn tiền.
- **Máy:** `tts`. 14 câu đọc xong trong 65 giây **[đo]**. EP09 dài 315 giây tiếng và khoảng nghỉ **[đo]**.
- **Đề thi:** 3 câu, gọi dịch vụ thật, kiểm cả mốc đọc: đủ từ, tăng dần, không vượt quá tiếng.
- **Từ repo cũ:** cách thử lại và quãng nghỉ trong `cũ:agent/src/pipeline/stage3-timing.mjs`, cách lưu giọng trong `cũ:studio/src/audio/narration-cache.mjs`.

### 19.9 `scene.pack` · code · mốc 3 · đã viết

- **Nhận:** một cảnh, `CastingLock` và `TimingLock` của cảnh đó.
- **Trả:** `ScenePack` cho đạo diễn và `SceneBrief` cho reviewer. `SceneBrief` có một ảnh "ai là ai": mọi thứ cảnh dùng, đánh số, vẽ đúng như khi lên hình.
- **Các bước:** lấy đúng nơi chốn, đạo cụ mà cảnh dùng và mọi vai có mặt → điều phải thấy nào cần món kho không có thì hạ xuống `nice` → tách phần reviewer được xem. Thứ thiếu được ghi vào `absent`, để đạo diễn không lấy thứ khác lấp vào. `SceneBrief` cũng mang `absent`, để cổng cảnh nói cho bạn biết.
- **Chặn khi:** cảnh không có nơi chốn nào; lời đọc là của cảnh khác hoặc thiếu beat.
- **Vai mặt vẽ liền:** điều phải thấy kiểu `expression` của vai đó xuống mức `nice`, để đạo diễn và reviewer không trả lại nhau về điều không ai làm được.
- **Không ghi mã của cả `CastingLock` vào gói.** Nếu ghi, đổi một vai bất kỳ sẽ làm cũ mọi cảnh.
- **Đề thi:** 6 câu, bản 5 đạt 6/6 **[đo 2026-12-28]**. Câu "cho thấy thứ khác" đã bỏ cùng câu trả lời của người dùng.

### 19.10 `scene.direct` · agent · mốc 3 · đã viết, bản 13

Cách làm việc: mục 9.2.

- **Nhận:** `ScenePack`, `SceneState` của cảnh trước (cảnh đầu thì trống), góp ý và bản dựng lần trước nếu bị trả lại.
- **Agent nộp:** bản khai `Sketch` đang nằm trên bàn. **`finish` tạo:** `ScenePlan`, `FrameSet` và `SceneState`.
- **Bản khai** gồm ba phần rời nhau: sân khấu (`stages`), hành động bám theo chữ trong lời đọc hoặc nối sau hành động khác (`actions`), và cut chỉ để nhìn (`cuts`). `compiled` trong `packages/sketch` tính ra cut cho engine. Cut bắt đầu ở một chữ và kéo tới cut kế tiếp, nên tổng luôn khớp lời đọc.
- **Hiệu ứng đặt lên đâu** là do `over`: cả khung, bối cảnh, vài vật ghi tên, hoặc tất cả trừ vài vật. Thứ cầm trên tay đi theo người **đang** cầm ở khung đó, trừ khi `held` là false: vật đã trao tay thì hiệu ứng của người cũ buông nó ra. Mưa, khói và những thứ có chỗ trong cảnh nằm sau lưng một vật được, nhờ `behind`, và sau cả thứ người đó đeo sau lưng. `misplaced` trong `packages/contracts/effects.ts` nói rõ chỗ đặt sai.
- **Có 159 hiệu ứng,** kể tên ở `EFFECTS` trong `packages/contracts/effects.ts`, chia theo chỗ chúng nằm. 40 kiểu ẩn hiện (`fade`) lấy từ gl-transitions 3.9.0, 18 kiểu đổi vẻ lấy từ pixi-filters 5.3.0, đều giấy phép MIT. Mã và giấy phép nằm ở `packages/engine/shaders`, chỉ được chép vào thứ có giấy phép cho dùng lại. Một kiểu `fade` chỉ đổi cách vật ẩn hay hiện, còn lúc nào ẩn hay hiện vẫn do đạo diễn.
- **Vật đứng sau đồ đạc của bối cảnh:** tranh nền là một ảnh phẳng, nên `covers` khoanh phần nền phải vẽ đè lên vật, ví dụ quầy hàng trước người bán.
- **Nghe gì ở cut nào:** mỗi cut được báo đúng những từ đang đọc, theo mốc của giọng, để hình không đi trước hay sau lời. Kèm theo là cut dài mấy giây và máy phóng từ mấy tới mấy lần, chỉ là số đo, không chấm.
- **Nghề quay (bản 11)** nằm trong lời dặn ở `role.ts`: chọn cỡ cảnh theo điều cần biết, bố cục trong khung, khi nào máy đi, cách nối cut. Người dùng yêu cầu ngày 2026-12-28 vì máy hay phóng quá gần. Code không chấm các điều này (mục 10).
- **Động tác và tiếng động (bản 13)** cũng nằm trong lời dặn: lấy đà, giữ dáng lúc trúng, phản ứng trễ, tiếng rơi đúng lúc chạm, mỗi cảnh một cú mạnh nhất. Ý lấy từ bộ luật của Cartoon Cast Studio (người dùng đưa ngày 2026-12-29), viết lại theo công cụ của ta, không chép code. Code không chấm các điều này.
- **Âm thanh** lấy từ các thư mục ghi ở `sounds` trong `config/paths.local.json`, mỗi thư mục có `manifest.json`. Trùng tên thì lấy thư mục ghi trước. `data/sounds` là phần tiếng động CC0 của gói trên.
- **Số đo gửi kèm, không chặn:** mặt để trống ở dáng cần mặt. Vật nhảy chỗ giữa hai cut không cần đo nữa, vì cut không ghi chỗ đứng.
- **Bố trí cuối tính cả thứ đang cầm:** người đi thì đồ trên tay đi theo. Ai đã mờ hẳn hoặc đi khỏi hình thì không được tính là còn ở đó.
- **Bớt chữ và ảnh phải đọc** (người dùng yêu cầu ngày 2026-12-30). Ở tập 10, xem mặt và dáng chiếm khoảng nửa lượng đạo diễn nhận từ công cụ **[ước tính từ độ dài chữ và cỡ ảnh, 2026-12-30]**.
  - `cast.look` với vai có trên 48 mặt đã được tả thì cho thấy trước 40 mặt: lần lượt mỗi cảm xúc một mặt, cộng mặt đang mang (`blocks/scene.direct/faces.ts`). Ghi thêm `mood` thì thấy hết các mặt của cảm xúc đó. Số của mặt không đổi.
  - Mặt đang dùng ở các cut chỉ ghi số; lời tả của mỗi mặt ghi một lần.
- **Chọn theo số:** xem mục 9.2. Mỗi ô mặt trên `cast.sheet` cao 155 điểm ảnh, tám ô một hàng, để đọc được lông mày.
- **Chặn khi:** dùng tài nguyên, dáng, mặt, tiếng ngoài danh sách; vật gắn vào nhau thành vòng; vật ở một chỗ gắn mà dáng đang dùng chưa đánh dấu; chữ bị mép khung cắt; còn beat chưa có cut.
- **Trả lại:** `asset`, khi tài nguyên đã chọn không dùng được.
- **Tự xem lại:** tối đa ba vòng, xem mục 9.2.
- **Máy và ngân sách:** `network`, `look`. 40 lần gọi, 1,20 USD, 20 phút.
- **Dựng thử bản 10** trên cảnh 1 phim "Con mèo đêm giao thừa", cùng gói cảnh với một lần dựng mới của bản 9, Antigravity `gemini-4-neon-medium`, mỗi bản một lần **[đo 2026-12-28]**: AI viết 12.033 chữ cái so với 25.750, 40 lần gọi so với 51, bị từ chối 2 so với 1, 6,4 phút so với 5,9 phút. Tốn 4% hạn mức 5 giờ. Một lần dựng nên chênh lệch thời gian chưa nói lên gì.
- **Không có đề thi.** Người dùng bỏ đề thi ngày 2026-12-28 và chọn giữ bản 10 sau khi xem hai video cạnh nhau. Đánh giá bằng cách dựng truyện thật rồi nhìn kết quả; phần code có `tests/direct.test.ts` và `tests/sketch.test.ts`.
- **Thư viện khai báo (`packages/sketch`):**
  - Hành động chạy tiếp qua cut: bước của cut đã tính xong được có `at` dưới 0 hoặc `until` trên 1. Dời điểm cắt không đổi khung hình nào; test so từng khung.
  - Mỗi cut bắt đầu từ trạng thái sân khấu lúc đó, không mang theo việc đã xong. Nhờ vậy `changedBeats` biết sửa một chỗ thì beat nào đổi hình, và dừng ở chỗ trạng thái khớp lại.
  - Máy quay ngắm người theo cỡ `full`, `medium`, `close`, `detail`, tìm họ ở chỗ đang đứng lúc đó. Khung cao bằng 1,25 / 0,85 / 0,56 / 0,38 chiều cao người. Ba cỡ đầu chừa 8% khung trên đỉnh đầu, kể cả mũ, và không phóng quá 4 lần khi trong khung có người. Bản 10 lấy cận cảnh 0,42 quanh mặt nên hay chạm mức 6 lần và cắt mũ **[đo 2026-12-28]**. Chỉnh riêng một cut (`tweaks`) thì hết cut trở lại như cũ.
  - Chưa có: nhiều chặng máy trong một cut, máy đi theo vật, nền xa gần, nhiều góc nhìn cho một nơi.

### 19.11 `scene.review` · agent · mốc 2 · đã viết, bản 7, không nối vào phim từ 2026-12-27

Cách làm việc: mục 9.3.

- **Nhận:** `SceneBrief` và `FrameSet`. Không thấy kế hoạch.
- **Trả:** `ReviewReport`. `finish` tính cảnh đạt hay chưa từ các câu trả lời.
- **Trả lại** điều bắt buộc chưa thấy hoặc chưa chắc và lỗi dựng nặng về `scene`. Lỗi tranh nặng thuộc `asset`, nhưng flow phim không nối hướng này (mục 5.5). Góp ý nhẹ chỉ hiện trong báo cáo, kể cả khi có lỗi nặng khác.
- **Ảnh gửi đi:** lần đầu gửi mọi khung của mọi cut, khi soát lại theo mục 9.3, mỗi khung ghi ở giây nào. Hai khung giống hệt nhau chỉ gửi một lần. Cảnh mẫu 8 cut là 25 ảnh, khoảng 30.000 token.
- **Chặn khi** thiếu câu trả lời, trả lời trùng, trỏ tới cut không có thật hoặc cut thuộc đoạn lời khác, hay báo đã thấy mà thiếu mã cut. Chưa thấy hoặc chưa chắc thì có thể để trống mã cut. Khi đó chuyển về đúng điều đang hỏi. Lỗi nối cảnh vẫn ghi ở phần lỗi riêng.
- **Tự xem lại:** xem mục 9.3. Ảnh phóng to do `pictures.tile` ghép, tám ô một ảnh. Cảnh tiệm sách mẫu là 15 khuôn mặt trên hai ảnh.
- **Điểm để chọn bản tốt nhất:** mỗi điều phải thấy mà không thấy, mỗi lỗi nặng tính 100, mỗi góp ý nhẹ tính 1.
- **Máy và ngân sách:** `network`, `psd`. 5 lần gọi, 0,50 USD, 10 phút.
- **Chạy riêng với đạo diễn:** phiên gọi model khác, không chung lịch sử.
- **Kiểm thử kỹ thuật bản 7** [27/12/2026] dùng 20 đầu vào của đề với ảnh PSD và câu trả lời mô phỏng. Cả 60 lần cố tình dẫn sai đoạn đều bị chặn. Ca sửa hỏng một cut giữ 7/9 câu trả lời. Sáu báo cáo v6 đã lưu giữ nguyên kết luận. Chưa thi nhận diện hình của model trên v7. Kết quả cục bộ ở `data/psd-review-0a8fa74e/v7/`.
- **Đề thi bản 6** qua Antigravity với `gemini-4-neon-medium`, mỗi câu một lần: đạt 20/20, 1.347 giây **[đo 2026-12-26]**, gồm câu mới soát lại sau khi một cut bị sửa hỏng.
- **Đề thi:** từ ngày 2026-12-30 bỏ hai câu về bong bóng, vì máy tự đặt bong bóng (mục 19.12). Trước đó 20 câu trên hai cảnh mẫu, 19 câu xem lần đầu: hai bản tốt không được báo động giả, mười bảy bản cài sẵn một lỗi. Gồm mặt trái cảm xúc của câu, tay buông mà bong bóng vẫn ghi lời gọi, người to gấp rưỡi, người lơ lửng, bong bóng chỉ sai người, người không bao giờ xuất hiện, khuôn mặt biến mất thoáng qua giữa hai lần chụp thường lệ. Agent viết đề đã tự làm 18 câu đầu qua đường IDE, đạt 18/18; câu "Lan giật mình bằng một khuôn mặt giận" thêm ngày 2026-12-25, từ chính lỗi mà lượt soát thật bỏ qua. Với Gemini 3.5 Flash-Lite mới đạt 6/13 câu đã thi (mục 15). Câu "Minh biến mất" lấy từ chính cảnh mẫu: bản dựng được coi là tốt đã có lỗi đó, và lần soát thật đầu tiên bắt được.

### 19.12 `scene.render` · code · mốc 4 · đã viết

- **Nhận:** `ScenePack` và `ScenePlan`. **Trả:** `SceneVideo`, 1920 × 1080, 30 khung mỗi giây, có tiếng.
- **Hình:** cùng hàm vẽ với khung hình mà đạo diễn và reviewer đã xem, chỉ thêm chớp mắt. Vài tiến trình chia nhau vẽ, ffmpeg nén.
- **Chớp mắt** (`packages/engine/lids.ts`): 5 khung một lần, cách nhau 1,2 tới 5 giây, mỗi người một nhịp. Khi đổi mặt, mặt mới hiện ra sau mí mắt khép, đúng khung đạo diễn đã ghi. Thứ có `life: still` thì không tự chớp: đó có thể là người ngất hay bức tượng.
- **Ảnh tĩnh không bao giờ rơi vào lúc chớp,** nếu không đạo diễn và reviewer sẽ thấy nhân vật nhắm mắt. Vì vậy `frames.draw` không đổi, việc họ đã làm vẫn dùng lại được. Chỉ công cụ xuất phim tăng phiên bản, nên cảnh đã xuất phải xuất và duyệt lại.
- **Mắt nhắm lấy từ tranh của họa sĩ:** 3.536 trên 3.537 bộ mặt có mặt tên bắt đầu bằng `闭眼` **[đo 2026-12-25]**. Tên chỉ để gợi ý, code xem nét vẽ có đúng là nhắm không. Mặt được tách thành từng nét rời nhau, rồi thay nét mắt.
- **Mắt nhắm nhớ theo tranh mặt và chỗ đặt nó.** Hai nhân vật cùng mẫu hay dùng chung tranh mặt nhưng đặt ở chỗ khác nhau; nhớ theo tranh thôi thì người vẽ sau không chớp (Lâm Dạ và tông chủ ở tập 8) **[đo 2026-12-29]**.
- **Không chắc thì đứng yên:** mắt vốn đã nhắm, mắt "> <", đeo kính, có mảng tối phủ qua, hay lông mày dính vào mắt. Trong 974 mặt của mười mẫu phổ biến nhất có khoảng 300 mặt chớp được; trong 135 lần đạo diễn chọn mặt ở cảnh tiệm sách mẫu có 123 lần chớp được **[đo 2026-12-25]**. Mặt vẽ liền vào dáng thì không chớp.
- **Tiếng:** mọi lời đọc được đưa về cùng độ to, −15 LUFS. Nhạc nền ở −25, lùi về −31 khi có lời và không nhấp nhô ở quãng lấy hơi. Tiếng nền ở −29 và −34, tiếng động ở −17 và −21.
- **Mỗi cảnh có khóa dùng lại riêng.** Sửa một cảnh thì chỉ xuất lại cảnh đó.
- **Lời đọc tự hiện** (`packages/engine/talk.ts`). Đạo diễn không ghi bong bóng hay phụ đề, chỉ ghi chữ tượng thanh và biển đề. Trước đó đạo diễn tự chọn nên có tập 13 bong bóng, có tập không có cái nào.
  - Trong beat có người nói, phần trong dấu ngoặc kép là lời thoại, phần còn lại là lời kể. Người nói thấy được mặt suốt câu trong cut đó thì lời thoại nằm trong bong bóng. Lời kể và lời của người không thấy mặt là phụ đề. Không câu nào hiện ở cả hai chỗ cùng lúc.
  - Mỗi lượt nói trong một cut có **một bong bóng đứng yên, một cỡ** vừa cho đoạn dài nhất. Giọng đọc tới đâu thì chỉ chữ bên trong đổi tới đó, mỗi đoạn tối đa 44 chữ cái, cắt ở cuối câu trước, rồi mới tới dấu phẩy (người dùng chọn ngày 2026-12-30). Sang cut khác thì tìm chỗ mới.
  - Chỗ đặt: gần mặt người nói nhất, không đè đầu ai ở năm lúc của lượt nói, tránh chữ vẽ thêm, nghiêng về phía trên. Chỉ đè khi khung không còn chỗ nào.
  - Cut đổi cách chỗ bắt đầu nói không quá 8 khung thì coi như đổi đúng lúc đó, để chữ không nháy.
- **Bản 2 xuất hình theo từng beat:** `film.beat` vẽ một beat thành file không tiếng, `film.scene` ghép các file đó không nén lại rồi trộn tiếng một lần cho cả cảnh. File của beat giữ trong `data/beats.sqlite`, khóa là đúng những gì hình của nó dùng tới (`partOf` trong `packages/engine/film.ts`): cut, tranh, chỗ cầm, lời đọc, người nói và vị trí của beat trong cảnh. Bộ vẽ chỉ nhận chừng đó, nên không thể dùng nhầm hình cũ. Sửa cách vẽ thì tăng `DRAWN`.
- **Lá, tia nắng, sương thấp: làm mờ một lần rồi giữ lại** (`packages/engine/effects/foreground.mjs`). Mỗi khung chỉ dời, xoay và đổi độ đậm của hình đã mờ. Trước đó mỗi khung làm mờ lại từng chiếc lá: 922 ms một khung, giờ 8 ms, màu lệch nhiều nhất 6/255 **[đo 2026-12-29]**. Hiệu ứng mới có hình mờ không đổi thì làm như vậy; hình mờ có đổi thì dùng `softened`. Phiên bản của `frames.draw` giữ nguyên, để đạo diễn không phải dựng lại vì một khác biệt không nhìn ra.
- **Ánh sáng quanh vật (`aura`, `glow`, `outline`) chỉ vẽ trên ô vừa khít quanh vật** (`boxAround` trong `packages/engine/stage.ts`), và làm mờ trên ảnh thu nhỏ. Vật ngoài khung thì bỏ qua. Trước đó một bông hoa nhỏ cũng làm mờ bốn lần cả khung 1920×1080: khoảng 700 ms một khung **[đo 2026-12-29]**.
- **Các tiến trình vẽ tự nén phần của mình** (`packages/engine/crew.ts`, `painter.ts`): mỗi beat chia thành đoạn 15 tới 60 khung, mỗi tiến trình nhận một đoạn, vẽ rồi nén thành file, xong ghép lại không nén nữa. Tiến trình ở lại cho beat sau và nghỉ sau 30 giây không có việc. Trước đó mỗi beat mở tiến trình mới, mất 3–5 giây, và mọi khung 8 MB phải gửi về một chỗ, 30 ms một khung.
- **Đo trên tập 8** **[đo 2026-12-29]**: cảnh 2 (42 giây phim, ít hiệu ứng) 150 giây còn 102–114 giây; cảnh 1 (59 giây phim, nhiều hào quang) 257 giây còn 228 giây, và còn 192 giây sau khi vẽ hiệu ứng nhẹ hơn (hai mục dưới). Tiếng của cảnh 2 giống hệt, hình lệch ít nhất 42 dB trừ chỗ chớp mắt đã sửa, file lớn hơn 12–15%. Ba phần tư công của các tiến trình giờ là vẽ.
- **Phông nền giữ lại khi máy quay đứng yên** (`#ground` trong `draw.ts`), kể cả khi phông có màu phủ không đổi. Vẽ một phông mất 27 ms trong khoảng 45 ms của một khung thường; máy quay đứng yên ở 38% số khung của các phim đã làm **[đo 2026-12-29]**. Hiệu ứng nền chỉ phụ thuộc độ đậm thì ghi vào `STEADY`; hiệu ứng tự chuyển động thì không.
- **Ánh sáng nhòe để nguyên ở cỡ nhỏ tới lúc đặt vào hình** (`softly` trong `sheets.ts`): khung có `aura` từ 427–441 ms còn 123–237 ms. Bóng mờ của `trail` và vật trong suốt chỉ vẽ trong ô quanh vật: 127 ms còn 56 ms. Hình lệch ít nhất 46 dB so với trước **[đo 2026-12-29]**.
- **Beat nào phải vẽ lại:** beat có hình đổi; beat mở đầu bằng chuyển mờ khi cut cuối của beat trước đổi; các beat đứng sau một beat đổi độ dài, vì nhịp thở và chớp mắt đếm theo cả cảnh. Chỉ đổi nhạc hay tiếng động thì không vẽ lại gì.
- **Đo bản 2** trên hai beat cuối của một cảnh thật, 9,1 giây phim **[đo 2026-12-28]**: xuất mới 48–49 giây, cách cũ 38–45 giây, vì lúc đó mỗi beat phải mở lại các tiến trình vẽ. Sửa một beat 3,1 giây còn 23 giây. So với cách cũ, tiếng giống hệt, khung lệch nhất 49 dB.
- **Chặn khi:** kế hoạch là của cảnh khác; hình không dài bằng lời đọc; video ra thiếu khung hoặc không có tiếng.
- **Máy:** `render`. Khoảng 2,5–4 giây máy cho một giây phim, tùy hiệu ứng **[đo 2026-12-29]**. Chỗ chậm là vẽ hiệu ứng, không còn là nén video.
- **Đề thi:** 2 câu, bản 2 đạt 2/2 **[đo 2026-12-28]**. Trước đó cũng đạt 2/2 sau khi gộp hiệu ứng và vật cầm tay **[đo 2026-12-25]**. Vẽ bằng tiến trình thay cho luồng phụ làm đề thi dài từ 34–35 giây lên 42 giây. Độ to được so với bộ lọc `ebur128` của ffmpeg và khớp. Hình trong video được so với đúng khung đã duyệt (`apps/cli/astray.ts`): khung đúng lệch 2–2,5, chậm một khung ở chỗ chuyển cut lệch 47, ngưỡng là 5 **[đo 2026-12-24]**. Chưa có người nghe thử.

### 19.13 `video.render` · code · mốc 4 · đã viết

- **Nhận:** các `SceneVideo` theo thứ tự cảnh. **Trả:** `Video`.
- **Ghép không nén lại hình,** nên nhanh và không giảm chất lượng. Tiếng trong từng cảnh để nguyên không nén, tới lúc ghép mới nén một lần.
- **Chặn khi:** không có cảnh nào; một cảnh ghép hai lần; tổng khung sai; tiếng nhỏ đi sau khi ghép. Cảnh bị bạn trả lại thì phải sửa xong mới tới đây.
- **Đề thi:** 1 câu, so hình của từng cảnh trong phim với khung đã duyệt như 19.12.

### 19.14 Tìm tài nguyên cục bộ · công cụ của `asset.cast`

- Đã bỏ block `asset.scout`. Hai model chạy trên CPU. E5 đa ngôn ngữ tìm tên file, SigLIP 2 Base Patch16-224 INT8 tìm theo hình. Không huấn luyện. Lưu vector hình trong `data/vision.sqlite` theo phiên bản model, mã ảnh và vùng cắt.
- `npm run library -- model` chuẩn bị trọng số. `npm run library -- vision` chuẩn bị kho, có thể tiếp tục sau gián đoạn. `npm run library -- coverage` báo số file, số hình và số hình có vector.
- `npm run library -- search "白猫,猫" "white cat with a bell" --kind=role` tìm thử ngay trên máy, trả mã và ảnh đối chiếu. Dùng `prop` cho đồ vật, `place` cho nơi chốn.
- **Tìm như trong thư viện: tới đúng kệ rồi mới tìm (người dùng chốt 2026-12-28).** Kệ là danh mục của trang gốc, không xếp lại. Trang gốc đăng kho theo từng danh mục và mỗi tên file có giờ đăng, nên `config/library-groups.json` ghi nhóm bắt đầu từ giờ nào. Tên nhóm là ta đặt. Đoạn đăng lẫn nhiều thứ để `null` và nằm ở kệ "chưa xếp". 7.575/7.696 file có nhóm **[đo 2026-12-28]**. `openLibrary` đọc bảng này, thẻ và chỉ mục không đổi.
- `assets.discover` buộc chọn 1–3 kệ và chỉ trả món trên các kệ đó, lật trang được tới hết kệ. Mặt rời thì tìm cả kho.
- **Sổ tra tên** đi kèm mỗi lượt: tên đã hỏi có bao nhiêu file trong cả kho và ở kệ nào. Nhờ vậy món trang gốc xếp ở kệ lạ vẫn tìm ra, ví dụ `拐杖` (gậy chống) ở kệ "vũ khí, giáp".
- **Vì sao bỏ cách trộn:** bản 9 để kệ làm gợi ý, món ngoài kệ vẫn lẫn vào nên kết quả gần như không đổi **[đo 2026-12-28]**. Trong 10 món phim Mun đã chọn, 9 món nằm trên kệ AI tự chọn, món thứ mười là cây gậy.
- **Đã lập chỉ mục cả kho [đo 2026-12-28]:** 7.597/7.696 file, 9.179 hình đều có vector. Không vào được: 97 file PSD hỏng và 2 file vẽ ra trống (`洞穴住所`, `洞穴流水`). 2.640 file cuối mất khoảng 42 phút trên máy chính. Một lần tìm mất 1–3 giây.
- Tìm thử khi đang lập chỉ mục chỉ xét ảnh đã vẽ. Tên file vẫn tham gia nếu ảnh chưa có vector. Kết quả có số liệu độ phủ. Khi cả nhóm chưa có vector, báo cần chuẩn bị kho.
- Đề thi lựa chọn của AI thuộc `asset.cast`. Kết quả đo thứ hạng truy xuất độc lập với điểm thi này.

**Kiểm thử 2026-12-28.** Trên 45 truy vấn tên Trung và hình Anh của bộ thử tại máy chính, đối chiếu đúng mã món gồm cả số ô. Khi chạy lại có 2.137 file với 3.382 hình, trong đó 1.716 hình có vector. Đã chuẩn bị trước các file đích của bộ thử. Đúng mã ở vị trí đầu 28/45, trong 10 vị trí đầu 44/45, trong 20 vị trí đầu 45/45. Hai món cùng file với nhiều đồ vật đã được tìm thấy sau khi cho xem thêm ô cùng file nếu tên khớp rõ. Tên truy vấn được soạn khi đã biết kho, chưa đo trên cả kho hay tập câu độc lập.

Kiểm tra kiểu đạt. 58/58 bài kiểm thử liên quan đạt, gồm ranh giới block và luồng phim giả lập. Bộ kiểm thử tìm kiếm sau khi thêm ca nhiều món đạt 4/4. Tên công cụ trên màn hình theo dõi đã kiểm lại và đạt. Bộ test toàn kho chưa xanh do các ca cần kết nối nội bộ và hai tiến trình kiểm thử bị dừng khi treo. Chưa chạy đề thi agent `story.facts@4` và `asset.cast@7` với model sinh câu trả lời. Người dùng chỉ cho phép chạy model cục bộ, không dùng API hay Antigravity.

### 19.15 `face.sheet` · code · mốc 1 · đã viết

- **Nhận:** `AssetIndex` và một `FaceSet` (file nào, bộ mặt nào). **Trả:** `FaceSheet`: mọi mặt của bộ đó, 12 mặt một ảnh, có đánh số.
- **Vẽ mặt không kèm đầu,** vì tóc mái che mất lông mày, mà lông mày phân biệt giận với ngạc nhiên. Mọi ô cắt cùng một vùng, nên so được miệng này với miệng kia.
- **Chặn khi:** file không có bộ đó, hoặc cả bộ trống.
- **Máy:** `psd`, qua `psd.draw`. 10 mẫu đầu, 89 ảnh, hết 28 giây.
- **Đề thi:** 3 câu, số mặt đếm bằng mắt.

### 19.16 `face.describe` · agent · mốc 1 · đã viết, thi đạt 2/3

- **Nhận:** `FaceSheet`. **Trả:** `FaceWords`: với mỗi mặt là một hai cảm xúc trong danh sách đóng, và một lời tả ngắn về lông mày, mắt, miệng.
- **Model không thấy tên,** chỉ thấy số. Có tên thì nó tả theo tên.
- **Tả trước, kết luận sau:** `shows` đứng trước `moods` trong bài nộp, để cảm xúc được suy ra từ nét vẽ.
- **Chặn khi:** thiếu ô, thừa ô, hay một ô có hai mục.
- **Máy và ngân sách:** `network`. 3 lần gọi, 0,08 USD, 10 phút.
- **Lệnh:** `npm run library -- faces --limit=10 --usd=0.2`. Không có `--usd` thì chỉ liệt kê mẫu nào chưa ai tả.
- **Đề thi:** 3 câu, mỗi câu một mẫu mặt cho một kiểu vẽ. Chỉ chấm những mặt không ai cãi được, tổng cộng 55 mặt. Sai một mặt là trượt cả câu. Qua Antigravity với `gemini-4-neon-medium`: đạt 2/3, 208 giây **[đo 2026-12-26]**. Câu trượt sai đúng 1 trên 21 mặt, hỏi lại hai lần vẫn sai mặt đó: nó tả đúng là lông mày chữ V, miệng há, có dấu hỏi, nhưng gọi là nghi ngờ, ngạc nhiên thay vì giận.

### 19.17 `scene.board` · agent · mốc 3 · đã viết, chưa nối vào phim, đề thi đạt 3/3

Đạo diễn chính phân cảnh trước khi có người dựng. Thiết kế: `docs/superpowers/specs/2026-12-25-nhom-dao-dien-design.md`.

- **Nhận:** `ScenePack`, `SceneState` của cảnh trước. **Trả:** `SceneBoard@1`, và ảnh phác kiểu `FrameSet`, mỗi cut một khung giữa.
- **`SceneBoard`:** ý của cả cảnh; ở mỗi nơi chốn ai đứng đâu lúc đầu; mỗi cut bắt đầu ở từ thứ mấy của beat, cỡ cảnh, nhìn vào ai, kể gì, ai cảm thấy gì, ai dời tới đâu.
- **Độ dài cut do code tính** từ mốc đọc của từ đầu tiên (`boardFrames` trong `packages/contracts/scene-board.ts`), nên cut luôn đổi đúng lời và tổng khớp lời đọc.
- **Bàn nháp:** `board.set_idea`, `board.put_place`, `board.put_cut`, `board.drop_cut`, `board.show`, `board.sketch`, `cast.look`. Chọn hình theo số như mục 9.2.
- **Ảnh phác:** vẽ bằng `frames.draw`. Góc máy do code tính từ cỡ cảnh và người được nhìn, chỉ dùng cho ảnh phác. Mặt là mặt tạm.
- **Chặn khi:** beat chưa có cut; cut đầu không bắt đầu ở từ 1 hay thứ tự từ bị ngược; tên, nơi chốn, hình không có thật; vật gắn thành vòng; cut không còn khung nào.
- **Việc còn nợ:** sửa mà chưa xem lại ảnh phác thì chưa nộp được. Nhiều nhất hai vòng sửa.
- **Máy và ngân sách:** `network`, `look`. 20 lần gọi, 0,40 USD, 10 phút **[ước]**.
- **Đề thi:** 3 câu trên hai cảnh mẫu. Chính cái đề được thử trong `tests/board.test.ts`.

### 19.18 `scene.watch` · agent · mốc 3 · đã viết, chưa nối vào phim, đề thi mới đạt 3/4

- **Nhận:** `SceneBoard`, `SceneBrief`, `FrameSet`. Không thấy kế hoạch hay lời giải thích của người dựng.
- **Trả:** `DirectorNotes@1`: mỗi góp ý ghi thứ có trên hình và điều cần đổi, mức `wrong` hoặc `better`.
- **Khác `scene.review`:** nó xét hình có kể đúng ý của phân cảnh không. Lỗi kỹ thuật và điều phải thấy vẫn của `scene.review`, vốn không được thấy phân cảnh.
- **Trả lại:** về `scene` khi có ít nhất một góp ý `wrong`. Không bao giờ trả về phân cảnh, vì phân cảnh do người dùng duyệt.
- **Chặn khi:** góp ý cho cut không có thật.
- **Máy và ngân sách:** `network`. 4 lần gọi, 0,30 USD, 8 phút **[ước]**.
- **Đề thi:** 4 câu trên cảnh tiệm sách: bản tốt không được chê oan, ba bản cài sẵn một lỗi.

### 19.19 `asset.edit` · agent · mốc 1 · đã viết, đề thi đạt 4/4

**Đã tách khỏi luồng phim từ bản 4.** Phần dưới mô tả chức năng của block khi chạy riêng và cách dùng trước đây.

- **Vì sao có:** kho thường có món gần đúng chứ không đúng hẳn. Phim "Con mèo đêm giao thừa" cần mèo đen mà kho chỉ có mèo trắng, cần cốc vỡ mà chỉ có cốc nguyên.
- **Nhận:** một `CastChoice`. **Trả:** `CastChoice` có hình đã sửa, thẻ tả lại theo hình mới, và `before` là món như trong kho.
- **Không cần sửa thì không hỏi ai.** `mend` là null thì `skip` trả lại y nguyên, không gọi model, không cần hạn mức.
- **AI ra lệnh, code sửa. Không model nào vẽ.** Bốn lệnh (`EditStep`), làm trong `packages/assets/edits.py`:

| Lệnh | Việc |
|---|---|
| `recolour` | Đổi màu, giữ sáng tối. Điểm ảnh ở mép nét là pha của hai màu nên được tách ra rồi pha lại; đổi thẳng thì mèo đen có viền sáng quanh nét |
| `erase` | Khoét một chi tiết, hoặc tô đè |
| `add` | Ghép một món khác trong kho, trên hay dưới |
| `shatter` | Cắt thành mảnh rồi rải ra sàn |

- **Bàn làm việc:** `edit.look` cho xem hình gốc, bảng màu và thước; `edit.try` làm trọn các bước rồi cho xem mọi hình. Lần nào cũng bắt đầu từ hình gốc, nên thử hỏng không để lại gì. Lần thử cuối là thứ được nộp.
- **Áp cho mọi dáng.** Bước không ghi `picture` thì sửa mọi hình của món đó, để con mèo không đổi màu khi đổi dáng.
- **Sửa không ra** thì trả là không có, kèm lý do, và món gốc nằm đầu danh sách gần nhất để bạn vẫn lấy được.
- **Chặn khi:** nộp mà chưa thử; ghép món chưa mở xem; ghi khung mà không ghi hình nào; bước không đổi được gì; sửa xong không còn gì.
- **Chưa làm được:** vẽ lại dáng, mặt, chữ. Lệnh chỉ đụng tới các dáng, không đụng tới các mặt rời và đồ đeo trên mặt.
- **Góp ý của bạn** hiện quay về `asset.cast` để chọn lại trong kho. Luồng cũ dùng `mend` để sửa lại từ hình gốc.
- **Máy và ngân sách:** `network`, `psd`, `render`. 14 lần gọi, 0,30 USD, 10 phút **[ước]**. Đổi màu ba dáng mèo, kèm vẽ ảnh xem, mất 1,8 giây **[đo]**.
- **Đề thi:** 4 câu: mèo trắng thành đen, bỏ dải vải ở cây gậy, cốc nguyên thành mảnh, và một câu phải trả lời là không sửa được vì đòi vẽ lại dáng. Bản 1 qua Antigravity với `gemini-4-neon-medium`, mỗi câu một lần: đạt 4/4, 174 giây cả đề **[đo 2026-12-25]**. Đã soi bằng mắt: mèo và mảnh cốc sạch, còn mép cây gậy hơi lởm chởm ở chỗ dải vải bị khoét, vì nét viền cũ mất theo. **Chưa chạy với model API.**

### 19.20 `face.list` · code · mốc 3 · đã viết

- **Nhận:** `CastingLock` đã duyệt. **Trả:** các bộ mặt phải tả, mỗi file một việc. Chỉ tính bộ chính của mỗi vai, là bộ vai đó giữ suốt phim.
- **Bỏ qua** bộ mà từ điển đã có lời cho ít nhất nửa số mặt, kể cả lời mượn từ một nhân vật cùng mẫu (mục 7.4).
- Không có đề thi, `tests/faces.test.ts` kiểm.

### 19.21 `face.tell` · code · mốc 3 · đã viết

- **Nhận và trả:** `CastingLock`; bản trả có `word` ở mỗi mặt đã có lời tả.
- **Tả hỏng thì phim vẫn đi tiếp,** chỉ là mặt không có lời. Có thêm lời mới thì block này chạy lại, vì phiên bản công cụ `faces.words` đổi theo từ điển.
- Không có đề thi, `tests/faces.test.ts` kiểm.

### 19.22 `casting.asks` · code · mốc 1 · bản 4

- **Nhận:** `StoryFacts` đã duyệt. **Trả:** mỗi nhu cầu một câu hỏi gồm `name`, `looks`, `purpose`, `must`, `nice` cho `asset.cast`. Vai kèm `acts`.
- **Phải có** chỉ gồm điều phải thấy kiểu `object` mức `must`, và chỉ nói về riêng món đó, tức thứ nhìn thấy trên chính tranh của nó. Điều cần nhiều món cùng lúc, như mèo ngồi trên cây ở con phố, là việc ghép của đạo diễn nên vào **nên có**; trước đó tranh con phố bị đòi phải vẽ sẵn con mèo **[đo 2026-12-28]**. Động tác (`action`) và nét mặt (`expression`) luôn vào **nên có**, dù truyện cần đến đâu: một tranh đúng người không bị loại vì thiếu dáng, đạo diễn vẫn kể được bằng chuyển động. Bản 2 đưa cả hai vào phải có.
- **Vì sao tách ra:** đưa cả truyện cho `asset.cast` thì sửa một beat là mọi vai phải chọn lại.
- Không có đề thi, `tests/casting.test.ts` kiểm.

### 19.23 `scene.hands` · code · mốc 3 · đã viết

- **Nhận:** `ScenePack`, `SceneState` của cảnh trước (cảnh đầu thì trống). **Trả:** `SceneState` cho `scene.direct`, có thêm mọi chỗ gắn người dùng đã đặt hay đã duyệt trên các hình của cảnh, gọi theo tên vai của cảnh này.
- Dấu người dùng đè lên dấu cùng tên trên cùng hình mà đạo diễn ghi ở cảnh trước. Bố trí cuối cảnh trước giữ nguyên.
- **Công cụ:** `hands.read` đọc sổ chỗ cầm (mục 9.2). Phiên bản của nó đổi theo sổ, nên dấu mới có ngay ở cảnh sau. `scene.direct` không tính lại vì `before` không nằm trong khóa của nó.
- **Lệnh:** `npm run hands` mở trang đánh dấu cho mọi vai và đồ vật các phim đã chọn; `npm run hands -- <mã thẻ>` chỉ những tài nguyên đó; `npm run hands -- sheet` vẽ mỗi tài nguyên một ảnh có chấm, xanh lá là đã duyệt, cam là của đạo diễn, vào `data/hands/`.
- Không có đề thi, `tests/hands.test.ts` kiểm. Hình trước và sau chỉ mới dựng trên tranh vẽ thay thế, chưa chạy với kho PSD **[2026-12-30]**.

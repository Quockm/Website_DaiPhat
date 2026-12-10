# CẨM NANG HƯỚNG DẪN VẬN HÀNH CHI TIẾT — BỘ PHẬN TƯ VẤN & CSKH (ZALO OA)

**Hệ thống Quản trị Đào tạo & Sát hạch Lái xe Đại Phát — Tiến Thành**
- **Đối tượng áp dụng**: Chuyên viên Tư vấn & Chăm sóc học viên trực Zalo Official Account, Cán bộ vận hành Trợ lý AI và Chiến dịch gửi tin tự động ZNS (`Role: Tư vấn`).
- **Phạm vi nghiệp vụ chuẩn của Bộ phận Tư vấn trên hệ thống**:
  - Bộ phận **`Tư vấn`** chuyên trách **chăm sóc, giải đáp, hướng dẫn học Lý thuyết Online, gửi thông báo ZNS lộ trình học – lịch thi và tra cứu tiến độ 360°** cho học viên của Trung tâm.
  - Tài khoản `Tư vấn` **không tham gia nhập hồ sơ tuyển sinh** (việc nhập hồ sơ đầu vào thuộc về `Tuyển sinh Văn phòng` và `Tuyển sinh Sân`) và xem màn hình `Tra cứu Học viên` (`/students`) ở **Chế độ Chỉ xem an toàn**, đảm bảo không bao giờ làm sai lệch dữ liệu đào tạo hay công nợ.

---

## I. TỔNG QUAN VAI TRÒ, DANH MỤC CHỨC NĂNG & LUỒNG CHĂM SÓC HỌC VIÊN

### 1. Trách nhiệm cốt lõi trong đường ống toàn Trung tâm
Bộ phận **Tư vấn & CSKH (Zalo OA)** là **cầu nối giao tiếp trực tiếp 24/7** giữa Trung tâm Đại Phát – Tiến Thành với hàng nghìn học viên qua nền tảng Zalo Official Account chính thức:
1. **Trực Hộp thư Tư vấn Trực tiếp (`/zalo-oa/inbox`)**: Tiếp nhận và phản hồi tin nhắn/hình ảnh của học viên theo thời gian thực (chuông báo nổi toàn hệ thống), tự động đối chiếu SĐT/CCCD với hồ sơ đào tạo gốc để trả lời chính xác Mã khóa, Giáo viên, Lịch học, Lịch thi, Trạng thái bằng lái và Công nợ trong vòng 3 giây.
2. **Phối hợp cùng Trợ lý AI Tự động & Xử lý Phiếu lỗi Học Online (`/zalo-oa/ai-bot`)**: Vận hành AI trực tự động (24/7 hoặc Ngoài giờ hành chính), huấn luyện Kho kiến thức FAQ chỉ bằng 1 cú click **`• Dạy AI`** ngay từ đoạn chat thực tế, và xử lý dứt điểm các **Phiếu hỗ trợ kỹ thuật Học Lý thuyết Online** kèm tự động nhắn Zalo báo kết quả lại cho học viên.
3. **Phát hành & Hẹn giờ các Chiến dịch Zalo ZNS chính thống**:
   - **ZNS Thông báo Trúng tuyển** (`/zalo-oa/admission-notice`) khi học viên vừa vào khóa.
   - **ZNS Học Online Ô tô 2 Giai đoạn** (`/zalo-oa/oto`): Gửi Giai đoạn 1 ngay ngày khai giảng và **tự động hẹn giờ gửi Giai đoạn 2 (`+7 ngày`)** vào Hàng đợi mà không sợ gửi trùng.
   - **ZNS Chiến dịch Mô tô** (`/zalo-oa/moto`) & **ZNS Nhắc lịch thi Tốt nghiệp / Sát hạch** (`/zalo-oa/exam-reminder` — hẹn tự động nhắc trước ngày thi `1–3 ngày`).
4. **Kiểm soát Hàng đợi tự động & Xử lý Lỗi Số điện thoại theo Giáo viên (`/zalo-oa/oto-queue` & `/history`)**: Theo dõi các tin hẹn giờ sắp bắn, xuất file Excel đa sheet tách riêng danh sách học viên sai/thiếu SĐT theo từng Giáo viên để bổ sung và bấm gửi bù 1 chạm.

### 2. Sơ đồ luồng vận hành Zalo OA, Trợ lý AI & Chiến dịch ZNS

```mermaid
flowchart TD
    subgraph INBOX["LUỒNG 1: HỘP THƯ TƯ VẤN TRỰC TIẾP & TRỢ LÝ AI 24/7"]
        A["Học viên nhắn tin / gửi ảnh vào Zalo OA Đại Phát"] --> B{"Chế độ AI & Nội dung câu hỏi?"}
        B -- "Hỏi FAQ / Lịch học / Tiến độ hồ sơ" --> C1["Trợ lý AI tự tra cứu CSDL & trả lời tự nhiên sau 4s gom tin"]
        B -- "Báo lỗi không vào được Web Học Online" --> C2["AI xin Số CCCD -> Tự tạo Phiếu Kỹ thuật (#ID) & báo Zalo Admin"]
        B -- "Hỏi Tiền bạc / STK / Xin gặp nhân viên" --> C3["CHỐT CHẶN AN TOÀN: AI tự tắt trên hội thoại, gắn Tag & báo nhân viên!"]
        C2 --> D1["NV/Kỹ thuật xử lý tại tab Hỗ trợ Kỹ thuật -> Bấm Hoàn tất -> Tự nhắn Zalo báo HV học lại"]
        C3 --> D2["Tư vấn viên nhận chuông báo nổi -> Mở Inbox + Cột Hồ sơ HV 360° trả lời trực tiếp"]
        C1 -. "Khi NV gõ trả lời trực tiếp" .-> D3["AI tự động Tạm nhường NV trong 60 phút + NV bấm nút Dạy AI để lưu FAQ mới"]
    end

    subgraph ZNS["LUỒNG 2: CHIẾN DỊCH ZNS LỘ TRÌNH HỌC & NHẮC LỊCH THI"]
        E1["1. Vào khóa mới -> ZNS Thông báo Trúng tuyển (/zalo-oa/admission-notice)"] --> E2["2A. Khóa Ô tô -> Gửi GĐ1 ngay & Tự xếp Hàng chờ GĐ2 sau +7 ngày (/zalo-oa/oto)"]
        E1 --> E3["2B. Khóa Mô tô -> Lọc DS duyệt thi & Gửi ZNS Mô tô (/zalo-oa/moto)"]
        E2 --> E4["Hàng đợi tự động bắn GĐ2 đúng giờ hẹn (/zalo-oa/oto-queue)"]
        E3 & E4 --> E5["3. Trước kỳ thi TN / SH 1-3 ngày -> ZNS Nhắc Lịch Thi kèm SBD & Giờ tập trung (/zalo-oa/exam-reminder)"]
        E5 --> E6["Lịch sử ZNS (/zalo-oa/history): Xuất Excel lỗi tách theo từng GV -> Sửa SĐT -> Bấm Gửi lại lỗi"]
    end
```

### 3. Bảng tổng hợp các màn hình làm việc của `Bộ phận Tư vấn & CSKH`

| Khu vực trên Menu | Tên chức năng | Đường dẫn URL | Quyền hạn & Nghiệp vụ của Tư vấn |
| :--- | :--- | :--- | :--- |
| **0. Bàn làm việc chung** | `Tổng quan` / `Lịch biểu` | `/`, `/calendar` | Xem các khóa sắp khai giảng, lịch học Lý thuyết/Cabin/DAT & lịch thi |
| **0. Bàn làm việc chung** | `Tra cứu Học viên` | `/students` | **Chế độ Chỉ xem** tiến độ 8 môn, kết quả TN/SH, trạng thái bằng GPLX & HĐĐT |
| **6. Tư vấn & CSKH (Zalo OA)** | `Hộp thư Tư vấn` | `/zalo-oa/inbox` | Chat trực tiếp văn bản/hình ảnh, gắn Tag, dùng gợi ý AI & liên kết hồ sơ HV |
| **6. Tư vấn & CSKH (Zalo OA)** | `Trợ lý AI Tự động → Cấu hình & Kho kiến thức` | `/zalo-oa/ai-bot` (`?tab=kb`) | Quản lý chế độ AI, bổ sung câu hỏi FAQ & thử nghiệm Playground |
| **6. Tư vấn & CSKH (Zalo OA)** | `Trợ lý AI Tự động → Hỗ trợ Kỹ thuật Online` | `/zalo-oa/ai-bot?tab=tech` | Xử lý phiếu báo lỗi tài khoản Học Online & tự động gửi Zalo báo kết quả |
| **6. Tư vấn & CSKH (Zalo OA)** | `Chiến dịch ZNS → Thông báo Trúng tuyển` | `/zalo-oa/admission-notice` | Gửi ngay hoặc hẹn giờ ZNS báo trúng tuyển & ngày khai giảng (Mẫu `631653`) |
| **6. Tư vấn & CSKH (Zalo OA)** | `Chiến dịch ZNS → Học Online Ô tô (GĐ1 & GĐ2)` | `/zalo-oa/oto` & `?tab=gd2` | Gửi ZNS hướng dẫn Học Online GĐ1 (`592002`) & hẹn tự động GĐ2 (`591528`) |
| **6. Tư vấn & CSKH (Zalo OA)** | `Chiến dịch ZNS → Chiến dịch Mô tô` | `/zalo-oa/moto` | Đối chiếu file lọc duyệt thi & gửi ZNS lịch học/thi Mô tô A1, A (`591410`) |
| **6. Tư vấn & CSKH (Zalo OA)** | `Chiến dịch ZNS → Nhắc lịch thi (TN & SH)` | `/zalo-oa/exam-reminder` | Kéo thí sinh từ Lịch thi hệ thống & hẹn gửi nhắc thi trước 1–3 ngày (`587059`) |
| **6. Tư vấn & CSKH (Zalo OA)** | `Hàng đợi & Lịch sử → Hàng đợi gửi tự động` | `/zalo-oa/oto-queue` | Theo dõi, đổi giờ hẹn cả khóa, sửa SĐT hoặc bấm bắn ngay các tin đang chờ |
| **6. Tư vấn & CSKH (Zalo OA)** | `Hàng đợi & Lịch sử → Lịch sử gửi ZNS` | `/zalo-oa/history` | Kiểm tra log Thành công/Thất bại, xuất Excel lỗi theo GV & gửi lại tin lỗi |
| **5. Văn thư & Lưu trữ** | `Ổ NAS (Backup_Server_D)` | `/nas` | Tra cứu tài liệu tham khảo (khi máy tính được Admin cấp quyền IP/MAC) |

*(Lưu ý: Mục `Cấu hình & Webhook Zalo` `/zalo-oa/config` được khóa bảo mật riêng cho `Admin` quản lý Token & Secret Key).*

---

## II. HƯỚNG DẪN CHI TIẾT HỘP THƯ TƯ VẤN & TRỢ LÝ AI TỰ ĐỘNG

### Chức năng 1: Hộp thư Tư vấn Trực tiếp (`/zalo-oa/inbox`)

#### 1. Cơ chế Chuông báo & Thẻ nổi Tin nhắn mới toàn hệ thống
- Dù bạn đang mở trang `Lịch biểu` hay `Tra cứu Học viên`, hễ có học viên nhắn tin vào Zalo OA:
  1. Hệ thống phát **âm báo chuông nhẹ** và bật **Thẻ thông báo nổi ở góc dưới bên phải** hiển thị ảnh đại diện + nội dung tin vừa đến -> Bấm **`Trả lời ngay`** để nhảy thẳng vào đúng cuộc trò chuyện đó!
  2. Trên thanh Header góc trên bên phải luôn có nút **`Zalo OA`** kèm số đếm đỏ nhấp nháy tổng tin chưa đọc.

#### 2. Hướng dẫn thao tác trên Bố cục 3 Cột của Hộp thư (`/zalo-oa/inbox`)

- **Cột 1 (Bên trái) — Quản lý Danh sách Hội thoại**:
  - **4 Tab lọc ưu tiên công việc**:
    - **`Cần hỗ trợ (SL)`** *(Ưu tiên xử lý số 1)*: Tự động gom tất cả các khách đang cần người thật giải quyết (*Liên quan tiền bạc*, *Hỗ trợ kỹ thuật Online*, *Cần nhân viên hỗ trợ*).
    - **`Chưa đọc (SL)`**: Các tin nhắn mới chưa mở xem.
    - **`Còn 48h`**: Các khách hàng vừa tương tác trong vòng 48 giờ gần nhất (theo chính sách Zalo OA, trong khung 48h này Trung tâm được phép gửi tin nhắn tư vấn & hình ảnh hoàn toàn miễn phí!).
    - **`Tất cả`**: Toàn bộ lịch sử khách hàng.
  - Ô tìm kiếm cho phép tìm theo **Tên hiển thị Zalo**, **Số điện thoại**, **Số CCCD** đã liên kết hoặc nội dung tin nhắn.

- **Cột 2 (Ở giữa) — Trò chuyện, Phối hợp với AI & Mẫu câu nhanh**:
  1. **Kiểm tra trạng thái khung 48h trên Header**:
     - Huy hiệu xanh `Còn Xh trả lời miễn phí`: Chat văn bản và gửi ảnh bình thường.
     - Huy hiệu cam `Ngoài khung 48h tư vấn`: Khách đã quá 48h chưa nhắn lại (cần chờ khách nhắn trước hoặc gửi qua kênh thông báo ZNS theo SĐT).
  2. **Công tắc điều phối AI trên từng khách hàng** (góc phải Header hội thoại):
     - **`AI: Bật`** (màu xanh): AI đang hỗ trợ trả lời tự động cho khách này.
     - **`AI: Tạm nhường NV`** (màu vàng): **Cơ chế rất thông minh** — Ngay khoảnh khắc bạn gõ gửi 1 tin nhắn trực tiếp cho khách (hoặc trả lời trên App Zalo OA điện thoại), AI tự động chuyển sang trạng thái nhường quyền cho bạn trong **60 phút** để không nhảy vào nói leo khi bạn đang tư vấn! Muốn AI trực lại ngay, chỉ cần bấm 1 lần vào nút này để bật lại `AI: Bật`.
     - **`AI: Tắt`** (màu xám): Tắt hẳn AI cho riêng khách hàng này (AI cũng tự động chuyển sang `Tắt` khi phát hiện khách hỏi chuyện tiền bạc/công nợ).
  3. **Gắn Thẻ phân loại hội thoại (`CustomerTag`)**:
     - Chọn 1 trong 8 nhãn màu trên dropdown Header (`Chưa phân loại`, `Hỗ trợ kỹ thuật Online`, `Liên quan tiền bạc`, `Cần nhân viên hỗ trợ`, `Tư vấn khóa mới`, `Học viên đang học`, `Hỏi lịch thi`, `Đã xử lý`) để bàn giao ca trực rõ ràng giữa các nhân viên.
  4. **Soạn tin siêu tốc bằng `✨ Gợi ý AI` & `Mẫu câu nhanh`**:
     - Bấm **`✨ Gợi ý AI`**: AI sẽ đọc 20 tin nhắn gần nhất (kể cả **đọc hiểu ảnh chụp màn hình lỗi** mà học viên vừa gửi!) để soạn sẵn một câu trả lời lịch sự, chuẩn xác đặt vào ô nhập liệu — bạn chỉ việc đọc lướt, chỉnh sửa nếu muốn rồi nhấn **`Enter`** để gửi!
     - Bấm vào các nút **Mẫu câu nhanh** trên thanh soạn thảo để chèn câu trả lời thường gặp trong 1 chạm, hoặc bấm **`+ Mẫu câu`** để tự tạo thêm mẫu câu dùng chung cho cả phòng.
     - Bấm biểu tượng **Hình ảnh** để gửi ảnh hướng dẫn (`.jpg, .png`) cho học viên (`Enter` để gửi tin, `Shift + Enter` để xuống dòng).
  5. **Huấn luyện AI ngay từ câu trả lời hay của bạn (`• Dạy AI`)**:
     - Dưới mỗi tin nhắn do bạn trả lời đều có nút nhỏ **`• Dạy AI`**. Khi bạn vừa giải đáp một tình huống mới rất chuẩn, hãy bấm **`• Dạy AI`** -> Hệ thống tự lấy câu hỏi của học viên ghép với câu trả lời của bạn để lưu thẳng vào **Kho Kiến thức**, lần sau gặp câu hỏi tương tự AI sẽ tự biết trả lời y hệt bạn!

- **Cột 3 (Bên phải) — `Liên kết Hồ sơ Học viên` (Tra cứu 360° không cần rời khung chat)**:
  - Nếu trong đoạn chat học viên có nhắn số điện thoại hoặc số CCCD, hệ thống tự động nhận diện, hoặc bạn nhập **`Số điện thoại học viên`** / **`Số CCCD`** vào Cột 3 rồi bấm **`Lưu & Đối chiếu Học viên`**.
  - Ngay lập tức khung **`Hồ sơ tìm thấy`** bên dưới sẽ hiện đầy đủ thẻ học viên từ CSDL Đào tạo: **Họ tên, Mã khóa, Hạng xe, Tên Giáo viên hướng dẫn, Ngày Khai giảng, Ngày Bế giảng, Ngày Sát hạch dự kiến**, và đặc biệt hiện cảnh báo đỏ **`Còn nợ: ... đ`** nếu học viên chưa đóng đủ học phí!

---

### Chức năng 2: Trợ lý AI Tự động, Kho Kiến thức & Xử lý Lỗi Học Online (`/zalo-oa/ai-bot`)

#### 1. Quy tắc An toàn Tài chính của Trợ lý AI (Tư vấn viên cần nắm rõ)
- Mọi tin nhắn do AI trả lời đều mở đầu minh bạch bằng dòng: `🤖 Đây là AI tự động của Trung tâm Đại Phát.`
- **Chốt chặn Tiền bạc tự động**: Khi khách nhắn hỏi *giá học phí, xin số tài khoản chuyển khoản, hỏi công nợ, hoàn phí, giảm giá* (hoặc yêu cầu *gặp nhân viên thật*), AI **tuyệt đối không bao giờ tự báo giá hay đọc số tài khoản**, mà sẽ lịch sự báo chờ chuyên viên hỗ trợ, đồng thời **tự động tắt AI trên cuộc hội thoại đó**, đổi nhãn sang **`Liên quan tiền bạc`** / **`Cần nhân viên hỗ trợ`** (đưa lên tab `Cần hỗ trợ` ở Hộp thư) và bắn thông báo về Zalo quản trị!

#### 2. Quản lý `Tab 1: Cấu hình & Tư duy` & `Tab 2: Kho Kiến thức`
- **Tại `Tab Cấu hình & Tư duy`**:
  - Chọn 1 trong **4 chế độ vận hành**:
    1. `Tắt AI` (*Thủ công hoàn toàn*)
    2. `Chỉ gợi ý trả lời` (*Copilot* — AI không tự nhắn cho khách, chỉ hỗ trợ khi nhân viên bấm `✨ Gợi ý AI`)
    3. `Tự động ngoài giờ` *(Khuyên dùng khi ban ngày có nhân viên trực: AI tự trực buổi tối, trưa/chiều sau giờ hành chính `07:30 – 17:30` và Chủ nhật)*
    4. `Tự động 24/7` *(AI trực toàn thời gian, tự nhường 60 phút khi nhân viên nhảy vào chat)*
  - Chế độ **`Chờ gom tin (Debounce 4 giây)`**: Khi học viên có thói quen gõ tách 3–4 dòng ngắn liên tiếp (*"Chào trung tâm" / "Cho em hỏi" / "Em khóa K07 chừng nào thi ạ"*), AI biết chờ đủ 4 giây gom trọn ý rồi mới trả lời gọn trong 1 tin duy nhất.
  - Bấm **`Lưu cấu hình`** sau khi thay đổi.
- **Tại `Tab Kho Kiến thức` (`?tab=kb`)**:
  - Có sẵn 12 mục hướng dẫn chuẩn (đặc biệt là trọn bộ quy định **Học Lý thuyết Online** tại `https://portal.gdnndaiphat.edu.vn`: phải mở bằng trình duyệt Chrome/Safari ngoài Zalo, Tài khoản = `Số CCCD`, Mật khẩu mặc định = `123456`, thứ tự học 5 môn *Đạo đức -> Kỹ thuật -> Pháp luật -> Cấu tạo -> Mô phỏng*, phải đạt `>= 70%` nội dung và `>= 70%` thời gian mới mở khóa môn tiếp theo).
  - Bấm **`+ Thêm câu hỏi`** để bổ sung quy định/thông báo mới, hoặc gạt công tắc `Đang bật / Đã tắt` cho từng mục.
- **Tại `Tab Thử nghiệm Chat AI` (`?tab=playground`)**:
  - Trước khi bật AI cho khách thật, bạn có thể gõ thử các câu hỏi hóc búa tại đây để kiểm tra cách AI suy luận và gọi công cụ tra cứu CSDL.

#### 3. Quy trình Xử lý Phiếu báo lỗi Học Online tại `Tab 3: Hỗ trợ Kỹ thuật Online` (`?tab=tech`)
Khi học viên nhắn Zalo báo *"Em đăng nhập web học online báo sai mật khẩu / bị khóa tài khoản / không nhận camera"*:
1. **Bước tự động của AI**: AI tự hỏi Số CCCD của học viên -> Đối chiếu CSDL lấy đúng Họ tên & Khóa học -> Tự động lập một **Phiếu Hỗ trợ Kỹ thuật (`#ID`)** ở trạng thái **`⏳ Chờ xử lý`**.
2. **Bước xử lý của Nhân viên / Kỹ thuật**:
   - Mở **`Trợ lý AI Tự động → Hỗ trợ Kỹ thuật Online`** (`/zalo-oa/ai-bot?tab=tech`), lọc tab **`Chờ xử lý`**.
   - Xem `Số CCCD`, `Khóa học` và `Nội dung lỗi gặp phải` của học viên -> Kiểm tra reset mật khẩu hoặc kích hoạt lại tài khoản trên cổng học Online.
   - Bấm trực tiếp vào nút **`⏳ Chờ xử lý`** trên dòng phiếu đó để mở hộp thoại **`Hoàn tất xử lý Phiếu Hỗ trợ Học Online`**:
     - Nhập kết quả vào ô `Kết quả xử lý kỹ thuật` (có sẵn gợi ý: *"Đã kiểm tra & kích hoạt/đặt lại mật khẩu mặc định 123456"*).
     - **Giữ dấu tích** ở ô: **`Tự động gửi tin nhắn báo kết quả xử lý qua Zalo OA cho học viên để đăng nhập học lại ngay`**.
     - Bấm **`Xác nhận Hoàn tất`** -> Hệ thống đóng phiếu sang `Đã xử lý`, đồng thời **tự động nhắn ngay một tin Zalo cho học viên** báo đã reset xong kèm đường link học lại mà bạn không cần quay qua Hộp thư gõ tay!

---

## III. HƯỚNG DẪN CHI TIẾT 4 CHIẾN DỊCH GỬI TIN ZALO ZNS, HÀNG ĐỢI & LỊCH SỬ

### Quy tắc Vàng chung cho cả 4 màn hình gửi ZNS (`Trúng tuyển`, `Ô tô`, `Mô tô`, `Nhắc thi`)
1. **3 Nguồn nạp danh sách linh hoạt**:
   - **Cách 1 (Nhanh nhất)**: Chọn trực tiếp từ **`Chọn khóa hệ thống...`** (hoặc **`Chọn lịch thi hệ thống...`** ở trang Nhắc thi) — dữ liệu tự đổ ra kèm SĐT, CCCD, Khóa, Ngày khai giảng/bế giảng.
   - **Cách 2**: Bấm **`Tải Excel / CSV`** (`.xlsx, .xls, .csv`). Hệ thống tự nhận diện mọi kiểu tên cột tiếng Việt (`Họ tên`, `Ngày sinh`, `CCCD` tự bù số 0 đủ 12 số, `SĐT` tự đổi `+84/84` về `0xxx`, `Giáo viên/Đầu mối`...).
   - **Cách 3**: Mở lại file vừa làm hôm trước từ dropdown **`Lô file gần đây...`**.
2. **Sửa Số điện thoại thiếu/sai ngay trên bảng & Xuất file lỗi tách theo Giáo viên**:
   - Học viên nào bị thiếu hoặc sai định dạng SĐT sẽ được **tô nền màu hồng** ngay trên bảng. Nếu biết SĐT đúng, bạn gõ trực tiếp vào ô SĐT trên dòng đó là trạng thái chuyển ngay sang `Chờ gửi`!
   - Nếu có nhiều học viên thiếu SĐT: Bấm nút **`Xuất lỗi GV`** -> Hệ thống xuất ngay 1 file Excel thông minh gồm Sheet tổng hợp và **tự động tách riêng từng Sheet theo tên từng Giáo viên hướng dẫn** để bạn gửi cho từng thầy bổ sung SĐT cực nhanh!

---

### Chiến dịch 1: ZNS Thông báo Trúng tuyển (`/zalo-oa/admission-notice`)
- **Khi nào gửi?**: Ngay sau khi khóa học được Phòng Đào tạo duyệt chốt danh sách mở lớp.
- **Các bước thực hiện**:
  1. Chọn khóa tại **`Chọn khóa hệ thống...`** (hoặc `Tải Excel / CSV`).
  2. Kiểm tra các ô thông số tự điền: **`Khóa học`**, **`Hạng GPLX`**, **`Ngày khai giảng`**, **`Mã hồ sơ`** (`Lấy theo CCCD` hoặc `Ghép [Khóa]-[STT]`), **`ID Mẫu ZNS`** (mặc định `631653`).
  3. Chọn **`Thời điểm gửi`**:
     - Chọn **`Gửi ngay`** -> Bấm **`Gửi thông báo (SL)`** để bắn tin tức thì.
     - Hoặc chọn **`Hẹn giờ gửi...`** -> Chọn ngày giờ mong muốn (ví dụ `08:00` sáng mai) -> Bấm **`Hẹn gửi (SL)`** để đưa vào Hàng đợi tự động.

---

### Chiến dịch 2: ZNS Học Online Ô tô 2 Giai đoạn (`/zalo-oa/oto` & `?tab=gd2`)
Đây là quy trình tự động hóa đặc thù dành cho học viên **Ô tô** học Lý thuyết Online chia làm 2 học phần:
1. Tại tab đầu trang **`Gửi tin GĐ1 & Xếp lịch GĐ2`**, chọn khóa Ô tô trong **`Chọn khóa hệ thống...`** (hoặc tải file Excel).
2. Kiểm tra mốc ngày tự động:
   - Ngay khi có **`Ngày khai giảng`**, hệ thống tự động tính sẵn **`Bắt đầu Học phần 2 = Khai giảng + 7 ngày`** (lúc `08:00` sáng) và **`Ngày bế giảng = Khai giảng + 19 ngày`** (bạn có thể chỉnh lại ngày nếu khóa có lịch riêng).
3. Tại ô **`Chế độ gửi`**, chọn chế độ chuẩn khuyên dùng: **`GĐ1 ngay + Hẹn GĐ2`**.
   - **Cơ chế chống bắn trùng tiết kiệm chi phí**: Hệ thống tự kiểm tra lịch sử của khóa đó; học viên nào đã nhận GĐ1 trước đây sẽ hiện nhãn `Đã gửi GĐ1 • Chờ GĐ2` hoặc `Đã hoàn tất GĐ1 & GĐ2` và **tự động được bỏ qua** không gửi trùng lại!
4. Bấm **`Phát hành (SL)`** -> Xác nhận:
   - Hệ thống **gửi ngay lập tức** tin ZNS Giai đoạn 1 (Mẫu `592002`) cho toàn bộ học viên hợp lệ.
   - Đồng thời **tự động xếp toàn bộ học viên đó vào Hàng chờ GĐ2** (Mẫu `591528`) để đúng `08:00` sáng ngày bắt đầu Học phần 2 hệ thống tự động bắn tiếp tin Giai đoạn 2 mà nhân viên không cần nhớ lịch làm tay!

---

### Chiến dịch 3: Chiến dịch ZNS Mô tô (`/zalo-oa/moto`)
1. Chọn khóa Mô tô (`A1 / A`) hoặc bấm **`Tải Excel / CSV`** nạp danh sách khóa.
2. **(Bước lọc danh sách được duyệt thi — Tùy chọn)**: Nếu kỳ này chỉ một số học viên trong khóa đủ điều kiện dự thi, bấm nút màu cam **`File lọc`** -> Chọn file Excel danh sách duyệt thi có cột `CCCD` (và cột `Nội dung SH`):
   - Những học viên không nằm trong file lọc sẽ tự chuyển sang trạng thái **`Bỏ qua`** (không gửi).
   - Những học viên trong file lọc có ghi chú `"lỗi"` ở cột Nội dung SH cũng tự động bị chặn lại (`Lỗi: Nội dung SH`).
3. Kiểm tra thông tin **`Khai giảng`**, **`Bế giảng`**, **`Ngày cấp GXN`**, **`Tập trung & Ngày thi`** (mặc định `06:30`), **`Tên sân thi`**, **`Địa chỉ sân thi`**, **`Địa điểm học`** (Mẫu ZNS mặc định `591410`).
4. Bấm **`Phát hành (SL)`** để gửi thông báo đến toàn bộ học viên Mô tô hợp lệ.

---

### Chiến dịch 4: ZNS Nhắc Lịch Thi — Tốt nghiệp & Sát hạch (`/zalo-oa/exam-reminder`)
1. Chọn trực tiếp kỳ thi sắp diễn ra tại dropdown **`Chọn lịch thi hệ thống...`** (hệ thống tự kéo toàn bộ danh sách thí sinh của kỳ thi đó kèm theo **Số báo danh `SBD`** và **Số điện thoại**, đồng thời tự nhận diện kỳ đó là **`Sát hạch`** hay **`Tốt nghiệp`**!), hoặc tải từ file Excel + `File lọc`.
2. Kiểm tra **`Ngày thi`**, **`Giờ tập trung`** (mặc định `06:30`), **`Tên sân thi`**, **`Địa chỉ sân thi`**.
3. Chọn **`Chế độ gửi`** linh hoạt:
   - **`Hẹn trước ngày thi 1–3 ngày`** *(Khuyên dùng)*: Chọn `Trước 2 ngày` (hoặc `1`, `3` ngày) lúc `08:00` sáng -> Bấm **`Hẹn nhắc thi (SL)`**. Hệ thống tự động cất vào Hàng đợi, đúng sáng trước ngày thi 2 hôm sẽ tự động bắn tin ZNS nhắc từng thí sinh kèm đúng Số báo danh của người đó!
   - Hoặc chọn **`Gửi ngay lập tức`** / **`Chọn ngày giờ cụ thể`**.

---

### Chức năng 5: Quản lý Hàng đợi gửi tự động (`/zalo-oa/oto-queue`) & Lịch sử ZNS (`/zalo-oa/history`)

#### 1. Quản lý & Điều chỉnh tin hẹn giờ tại `Hàng đợi gửi tự động` (`/zalo-oa/oto-queue`)
- Hiển thị toàn bộ các tin ZNS đang xếp lịch chờ đến giờ bắn (`Ô tô GĐ2`, `Hẹn thông báo Trúng tuyển`, `Hẹn Nhắc lịch thi`).
- **Các thao tác điều hành thực tế**:
  - **Dời lịch học phần 2 của cả một khóa**: Bấm nút **`Đổi giờ hẹn khóa`** -> Chọn Mã khóa cần dời -> Chọn Ngày & Giờ hẹn mới -> Lưu (toàn bộ học viên đang chờ của khóa đó được cập nhật giờ bắn mới trong 1 giây!).
  - **Bắn sớm cho 1 học viên cần học gấp**: Tìm học viên trên bảng -> Bấm nút **`Gửi GĐ2 ngay`**.
  - **Sửa SĐT trước giờ bắn**: Bấm **`Sửa`** trên dòng học viên để cập nhật lại SĐT hoặc thông tin khóa, hoặc bấm biểu tượng **Thùng rác** để hủy lịch hẹn của học viên xin bảo lưu.

#### 2. Đối soát & Gửi bù tin lỗi tại `Lịch sử gửi ZNS` (`/zalo-oa/history`)
- Sau mỗi đợt phát hành chiến dịch, mở `/zalo-oa/history` và chọn tab **`Thất bại (SL)`** (có thể lọc riêng theo từng loại Chiến dịch và khoảng ngày):
  1. **Trường hợp lỗi hàng loạt do mạng/Zalo gián đoạn hoặc vừa sửa SĐT**: Bấm nút **`Gửi lại lỗi`** trên thanh công cụ để hệ thống tự động chạy gửi lại lần lượt toàn bộ các tin bị lỗi đang hiển thị.
  2. **Trường hợp học viên dùng số Zalo khác với SĐT đăng ký hồ sơ**: Bấm nút **`Chi tiết`** trên dòng bị lỗi của học viên đó -> Xem nguyên nhân lỗi Zalo trả về -> **Gõ Số điện thoại Zalo mới** ngay vào ô SĐT trong cửa sổ Popup -> Bấm **`Gửi lại ZNS`** ngay tại chỗ!
  3. Bấm **`Xuất lỗi GV`** (gửi danh sách lỗi cho Giáo viên xác minh lại SĐT) hoặc **`Xuất Excel`** để lưu báo cáo tổng kết chiến dịch CSKH hằng tháng.

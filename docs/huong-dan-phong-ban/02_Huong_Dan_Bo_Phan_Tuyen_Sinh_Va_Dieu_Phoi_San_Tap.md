# CẨM NANG HƯỚNG DẪN VẬN HÀNH CHI TIẾT — BỘ PHẬN TUYỂN SINH & ĐIỀU PHỐI SÂN TẬP

**Hệ thống Quản trị Đào tạo & Sát hạch Lái xe Đại Phát — Tiến Thành**
- **Đối tượng áp dụng**: Nhân viên Tuyển sinh tại Sân & Nhân viên Điều phối Sân tập (`Role: Tuyển sinh Sân`).
- **Nhãn nguồn hồ sơ tự động**: Mọi hồ sơ học viên nhập từ tài khoản này đều tự động gắn nhãn **`Bên Sân`** (`Sân` — màu vàng cam) để Ban Giám đốc và Phòng Kế toán đối soát riêng nguồn thu tại Sân so với Văn phòng.

---

## I. TỔNG QUAN VAI TRÒ, DANH MỤC CHỨC NĂNG & LUỒNG NGHIỆP VỤ

### 1. Trách nhiệm cốt lõi của Bộ phận Tuyển sinh & Điều phối Sân tập
Bộ phận tại Sân đảm nhận **3 mảng nghiệp vụ trực tiếp ngoài hiện trường**:
1. **Tuyển sinh tại Sân (`/admissions/*`)**: Tiếp nhận hồ sơ học viên đăng ký trực tiếp tại sân tập (Mô tô & Ô tô), lưu vào Hàng chờ hoặc phân vào Khóa đang mở, trình duyệt bàn giao sang Phòng Đào tạo.
2. **Điều phối Thuê xe tập sân nội bộ & Quét QR Xe (`/yard-practice`)**: Quản lý bảng lưới giờ tập xe trong sân hằng ngày, in & dán tem QR lên từng xe để Giáo viên quét **Check-in (Lần 1)** / **Check-out (Lần 2)** tính giờ tự động, cắt xe nghỉ bảo dưỡng, và chốt bảng kê thu tiền thuê xe bàn giao Phòng Kế toán.
3. **Điều phối Lịch tập xe thiết bị Sân thi Sát hạch (`/exams/testing/practice`) & Hỗ trợ Check-in ngày thi (`/exams/checkin`)**: Mở ngày tập xe cảm biến trước kỳ sát hạch, gửi link đặt lịch cho Giáo viên, xác nhận ca `Đã tập`, xuất báo cáo thu tiền và hỗ trợ bấm duyệt/quét cổng ngày thi Sát hạch.

### 2. Sơ đồ luồng vận hành tại Sân tập & Sân sát hạch

```mermaid
flowchart TD
    subgraph TS["MẢNG 1: TUYỂN SINH TẠI SÂN"]
        T1["Tiếp nhận HV tại Sân -> Nhập Hàng chờ (/admissions/queue) hoặc Khóa đang mở"]
        T2["Tự động gắn nhãn nguồn: Bên Sân"]
        T3["Đủ chỉ tiêu khóa -> Bấm Gửi duyệt bàn giao Phòng Đào tạo"]
        T1 --> T2 --> T3
    end

    subgraph SAN["MẢNG 2: THUÊ XE TẬP SÂN NỘI BỘ & MÃ QR XE (/yard-practice)"]
        Y1["In bộ tem QR dán lên từng xe tập sân (/s/car/code)"]
        Y2["GV đặt lịch trước qua Link chia sẻ hoặc Walk-in tại sân"]
        Y3["Quét QR Lần 1: Check-in Bắt đầu tập (Ghi giờ vào thực tế)"]
        Y4["Quét QR Lần 2: Check-out Kết thúc tập (Tự chốt phút & làm tròn giờ tính tiền)"]
        Y5["Cuối ngày/tuần: Mở Tính tiền -> Xuất Excel 3 Sheet bàn giao Kế toán"]
        Y1 --> Y2 --> Y3 --> Y4 --> Y5
    end

    subgraph SH["MẢNG 3: LỊCH TẬP XE CẢM BIẾN SÂN THI SÁT HẠCH (/exams/testing/practice)"]
        P1["Bấm Mở ngày tập trước kỳ thi -> Chọn Sân, Ngày & Xe mở"]
        P2["Gửi Link chia sẻ rút gọn (/s/shortCode) lên nhóm Zalo cho GV tự đặt ca"]
        P3["Tại sân thi: Bấm xác nhận ca Đã tập & Cắt khung giờ nghỉ/bảo trì"]
        P4["Mở Thu tiền -> Xuất Excel / PDF có khung chữ ký 3 bộ phận"]
        P1 --> P2 --> P3 --> P4
    end
```

### 3. Bảng tổng hợp các màn hình được phân quyền cho `Tuyển sinh Sân`

| Khu vực trên Menu trái | Tên chức năng trên Menu | Đường dẫn URL | Mục đích sử dụng chính |
| :--- | :--- | :--- | :--- |
| **0. Bàn làm việc chung** | `Tổng quan` / `Lịch biểu` / `Tra cứu Học viên` | `/`, `/calendar`, `/students` | Xem lịch thi, lịch tập xe & tra cứu tiến độ học viên (**Chỉ xem**) |
| **1. Tuyển sinh & Sân tập** | `Tuyển sinh` *(5 màn hình con)* | `/admissions/*` | Nhập hồ sơ Hàng chờ, Mô tô, Ô tô (nhãn `Bên Sân`), gửi duyệt khóa |
| **1. Tuyển sinh & Sân tập** | `Điều phối Sân tập → Thuê xe tập sân & QR` | `/yard-practice` | Bảng lưới thuê xe sân tập hằng ngày, quét QR Check-in/out & Tính tiền |
| **1. Tuyển sinh & Sân tập** | `Điều phối Sân tập → Lịch tập & Sân sát hạch` | `/exams/testing/practice` | Mở ngày tập xe chip sân sát hạch, gửi link GV đặt giờ & chốt Thu tiền |
| **3. Khảo thí & Sát hạch** | `Checkin Sát Hạch` *(Bàn Duyệt & Trạm Quét)* | `/exams/checkin`, `/exams/checkin/scanner` | Phối hợp cùng Khảo thí quét cổng LT/TH & bấm duyệt nhanh ngày thi SH |
| **5. Văn thư & Lưu trữ** | `Ổ NAS` | `/nas` | Truy cập thư mục lưu trữ NAS khi thiết bị đã được Admin cấp quyền |
| **6. Tư vấn & CSKH (Zalo OA)** | `Hộp thư Tư vấn` | `/zalo-oa/inbox` | Phản hồi tin nhắn học viên hỏi lịch tập sân trên Zalo OA |

---

## II. HƯỚNG DẪN NGHIỆP VỤ 1: TUYỂN SINH TẠI SÂN (`/admissions/*`)

### 1. Quy trình nhập hồ sơ tại Sân
1. **Nhập vào Hàng chờ (`/admissions/queue`)**:
   - Chọn cơ sở **`Đại Phát`** hoặc **`Tiến Thành`** -> Chọn **`Hạng nhập`** (`A1`, `A`, `B-TD`, `B-SS`, `C1`, `C`, `D2`).
   - Kiểm tra góc phải màn hình hiển thị đúng huy hiệu màu cam: **`{Tên nhân viên} · Bên Sân`**.
   - Điền `Họ và tên *`, `Ngày sinh (dd-mm-yyyy) *`, `Số điện thoại *`, `Số CCCD *`, `Người nộp / Đầu mối`, `Ghi chú`, tích `Đã thanh toán` / `Có Hợp đồng` (nếu đã thu tại sân) -> nhấn **`Enter`** (`Lưu vào Hàng chờ`).
2. **Nhập trực tiếp hoặc đổ vào Khóa Mô tô (`/admissions/moto`) & Khóa Ô tô (`/admissions/oto`)**:
   - Với **Mô tô**: Chọn thẻ khóa `Đang tuyển sinh` -> nhập ở thanh nhập nhanh hoặc bấm **`Lấy từ Hàng chờ`** -> **`Chọn đủ X chỗ trống`** -> **`Đổ vào khóa`**.
   - Với **Ô tô**: Chọn thẻ khóa -> bấm chọn biển số xe trên dải **`Chọn nhanh xe:`** -> nhập trực tiếp vào các dòng Slot trống `1..5` của từng khối **`Xe — Giáo viên`** (tên Chủ xe được điền sẵn ở ô `Người nộp`) -> bấm **`Lưu`**.
3. **Tra cứu riêng hồ sơ Bên Sân (`/admissions/students`)**:
   - Tại bộ lọc `Nguồn TK nhập`, chọn **`🏁 Tuyển sinh bên Sân`** -> bấm **`Tìm kiếm`** để kiểm tra và đối chiếu toàn bộ danh sách hồ sơ do bộ phận Sân tiếp nhận trong ngày/tháng.
4. **Chốt khóa bàn giao Đào tạo**:
   - Khi khóa đã nhập đủ chỉ tiêu, bấm nút **`Gửi duyệt`**.
   - **Lưu ý quan trọng**: Sau khi khóa chuyển sang `Chờ duyệt` hoặc `Đang đào tạo`, bộ phận Tuyển sinh Sân **không thể tự sửa/xóa** học viên trong khóa đó nữa (cần liên hệ Phòng Đào tạo nếu muốn điều chỉnh; phần in Hợp đồng Word `/records/contracts` do Tuyển sinh Văn phòng / Văn thư phụ trách).

---

## III. HƯỚNG DẪN NGHIỆP VỤ 2: THUÊ XE TẬP SÂN & MÃ QR XE (`/yard-practice`)

Đây là màn hình vận hành chủ lực hằng ngày tại sân tập nội bộ. Lịch sân tập **tự động mở cho mọi ngày** theo khung giờ mở/đóng sân mà không cần tạo ngày thủ công, đồng thời bảng lưới **tự động làm mới mỗi 8 giây** khi có Giáo viên quét QR ngoài sân.

### 1. Thiết lập ban đầu (Sân tập, Danh sách Xe & In bộ tem QR dán xe)
Bấm vào nút **`Công cụ & Danh mục ▾`** ở góc trên bên phải màn hình `/yard-practice`:
1. **`Quản lý Sân tập`**:
   - Khai báo `Tên sân tập *`, `Địa điểm`, `Giờ mở sân hằng ngày *` (ví dụ `06:00`), `Giờ đóng sân hằng ngày *` (ví dụ `20:00`).
   - Cấu hình **`Quy tắc tính giờ khi Check-out QR`**:
     - *Làm tròn theo nấc 30 phút (Mặc định)*: Tối thiểu `0.5 giờ`, cộng thêm theo từng nấc 30 phút.
     - *Làm tròn theo nấc 1 giờ*: Tối thiểu `1 giờ`.
     - *Tính chính xác theo từng phút*: Quy đổi thập phân chính xác (`phút / 60`).
   - Cấu hình **`Ân hạn trả xe trễ (phút)`** (từ `0` đến `30` phút, mặc định `15 phút`): Ví dụ GV tập 38 phút với ân hạn 10 phút ở nấc 30 phút vẫn chỉ tính `0.5 giờ`, giúp tránh tranh cãi khi GV đánh xe về bãi trễ vài phút.
2. **`Danh sách Xe & Mã QR`**:
   - Thêm xe tập sân (hỗ trợ chọn gợi ý biển số từ danh sách phương tiện Trung tâm), gán `Hạng xe` (`B STD`, `B SS`, `C1`, `C`, `D2`), `Số thứ tự xe` (ví dụ Xe số 01, 02...) và `Sân tập *`.
   - Hệ thống tự động sinh một mã QR định danh duy nhất cho từng xe (`/s/car/{mã}`). Nếu tem cũ bị rách hoặc muốn vô hiệu hóa mã cũ, bấm **`Đổi mã QR mới`**.
3. **`In bộ tem QR dán xe (A4)`**:
   - Lọc sân -> bấm **`Chọn tất cả`** (hoặc tích lẻ từng xe mới thêm) -> bấm **`In X tem QR (A4)`**.
   - Trang in dàn chuẩn 2 cột trên khổ A4, mỗi tem in to rõ **Số xe, Biển số, Hạng xe, Mã QR** kèm dòng hướng dẫn: *"Quét Lần 1: Bắt đầu tập (Check-in) — Quét Lần 2: Trả xe & chốt giờ (Check-out)"*. Ép plastic và dán cố định trên taplo/kính từng xe.

### 2. Chia sẻ bảng lịch cho Giáo viên xem & đặt trước
- Bấm nút **`Chia sẻ`** trên thanh công cụ -> bấm **`Sao chép`** để lấy đường link rút gọn (`/s/{mã}`) gửi vào nhóm Zalo Giáo viên (hoặc bấm **`Hiện mã QR`** để dán bảng thông báo tại phòng điều hành sân).
- Giáo viên mở link trên điện thoại sẽ thấy ngay xe nào đang trống, xe nào đang tập theo thời gian thực để chủ động đăng ký trước.

### 3. Quy trình Quét Mã QR Check-in (Lần 1) & Check-out (Lần 2)
Hệ thống hỗ trợ **3 cách quét linh hoạt**:
- **Cách 1 (Giáo viên tự quét bằng điện thoại ngoài xe)**: Mở Camera điện thoại hoặc Zalo quét trực tiếp lên tem QR dán trên xe (`/s/car/[code]`).
- **Cách 2 (Dùng Súng bắn mã QR USB tại bàn điều phối)**: Đứng tại màn hình `/yard-practice`, bóp cò súng quét mã thẻ xe — trang web có **bộ bắt súng QR toàn cục** tự động nhận mã ngay lập tức mà không cần bấm mở ô tìm kiếm!
- **Cách 3 (Điều phối viên thao tác trên máy tính/máy tính bảng)**: Bấm nút xanh lá **`Quét QR Xe`** trên đầu trang (để bật Camera hoặc gõ số xe/biển số), hoặc bấm trực tiếp biểu tượng **`QrCode`** ngay đầu dòng chiếc xe đó trên bảng lưới.

#### Diễn biến trên hệ thống khi quét:
1. **Quét Lần 1 — Bắt đầu nhận xe (`Check-in`)**:
   - Cửa sổ Check-in hiện lên:
     - **Trường hợp GV đã đặt lịch trước** (quét đúng khung giờ hoặc sớm trong vòng **25 phút** trước giờ đặt, tức từ phút `:35`): Hệ thống tự báo **`📅 Có lịch đặt trước: {Tên GV}`** và tích sẵn vào ca đó. Nếu GV lên xe sớm và khung giờ trước đang trống, hệ thống tự động nối giờ bắt đầu về thời điểm thực tế.
     - **Trường hợp khách vãng lai chưa đặt trước (Walk-in)**: Chọn tên `Giáo viên` (hoặc `Đầu mối` / `Tự nhập tên`), chọn thời lượng dự kiến giữ ô trên bảng (`1 giờ`, `2 giờ`, `3 giờ`, `4 giờ`).
   - Bấm nút lớn **`BẮT ĐẦU TẬP (CHECK-IN HH:mm)`** -> Ô lịch trên bảng chuyển sang trạng thái **`Đang tập`** (chấm xanh nhấp nháy trên thanh tiêu đề báo `{n} đang tập`).
2. **Bảo vệ chống quét đúp 8 giây**:
   - Nếu trong vòng 8 giây đầu sau khi Check-in mà lỡ tay quét trúng mã QR thêm lần nữa, hệ thống **không** tự ý kết thúc ca mà hiện cảnh báo hỏi bạn muốn **`Giữ ca đang tập`** hay **`Check-out ngay`**.
3. **Quét Lần 2 — Trả xe & tự động chốt tiền (`Check-out`)**:
   - Khi tập xong, quét lại đúng mã QR trên xe đó -> hệ thống **chốt Check-out ngay lập tức**:
     - Tính chính xác số phút thực tập (`Giờ ra - Giờ vào`) và quy đổi ra **`Giờ tính tiền`** theo quy tắc làm tròn & ân hạn của sân.
     - **Tự động co / giãn ô lịch trên bảng lưới**: Nếu GV đăng ký 3 tiếng nhưng mới tập 1 tiếng đã trả xe, hệ thống tự thu gọn ô lịch về đúng 1 tiếng để **giải phóng ngay 2 tiếng trống còn lại** cho xe nhận khách mới!

### 4. Đặt lịch hộ, Điều chỉnh khi GV quên quét QR & Cắt xe bảo dưỡng
- **Đặt lịch hộ trên bảng lưới**: Bấm vào bất kỳ **ô giờ trống** nào -> chọn `Giáo viên` hoặc `Đầu mối` (có nút `Quản lý Đầu mối` ngay bên cạnh để thêm đầu mối ngoài), chọn `Giờ bắt đầu` — `Giờ kết thúc` -> bấm **`Lưu đăng ký`**.
- **Xử lý khi Giáo viên quên quét QR lúc lên hoặc xuống xe**:
  1. Bấm trực tiếp vào ô ca tập đó trên bảng lưới để mở cửa sổ **Chi tiết & Điều chỉnh ca tập**.
  2. Dùng nút **`Bắt đầu tập (Check-in hộ)`** hoặc **`Chốt Đã tập (Check-out hộ)`**.
  3. Tại khung **`Điều chỉnh khung giờ / số giờ tính tiền (nếu GV quên quét QR)`**: Chỉnh lại chính xác `Giờ bắt đầu`, `Số cột giờ lịch`, **`Giờ tính tiền`** (cho phép chỉnh lẻ từng nấc `0.25` giờ, ví dụ `1.5` giờ) và ghi rõ lý do vào `Ghi chú điều chỉnh` -> bấm **`Lưu điều chỉnh`**.
- **Cắt xe nghỉ bảo dưỡng / đi đăng kiểm**:
  1. Bấm biểu tượng vòng tròn gạch chéo (**`Ban`**) ở đầu dòng xe bên cột trái -> mở cửa sổ **`Cắt nguyên xe theo ngày`**.
  2. Chọn cắt ngay hôm nay, tích nhanh trên lưới 14 ngày tới, hoặc chọn `Từ ngày` → `Đến ngày` rồi bấm **`Cắt khoảng này`**. *(Nếu ngày cắt đã có lịch GV đặt trước, hệ thống sẽ liệt kê cảnh báo và hỏi xác nhận trước khi hủy các ca bị trùng)*.
  3. Khi xe sửa xong sớm hơn dự kiến, bấm nút **`Mở lại ngay`** ngay trên dòng xe bị cắt.

### 5. Đối soát Thu tiền & Xuất Báo cáo Excel 3 Sheet bàn giao Kế toán
1. Bấm nút màu tím **`Tính tiền ({tổng ca})`** trên thanh công cụ.
2. *(Lần đầu hoặc khi đổi giá)*: Kiểm tra bảng `Đơn giá thuê xe tập sân (VNĐ / Giờ)` cho từng hạng (`B STD`, `B SS`, `C1`, `C`, `D2`) -> bấm **`Lưu đơn giá`**.
3. Chọn chế độ xem **`Theo ngày đang xem`** (chốt ca cuối ngày) hoặc **`Theo khoảng ngày`** (`Từ ngày` → `Đến ngày` -> bấm **`Tải dữ liệu`** để tổng kết tuần/tháng), có thể lọc riêng từng Giáo viên / Đầu mối.
4. Đối chiếu 2 con số quan trọng:
   - **`Tổng dự thu`**: Tổng tiền bao gồm cả các ca đang đặt / đang tập chưa kết thúc.
   - **`Thực thu (Đã Check-out / Đã tập)`**: Số tiền thực tế đã hoàn thành ca tập để thu ngân đối chiếu tiền mặt/chuyển khoản.
5. Bấm **`Xuất Excel Bảng kê`** (hoặc vào `Công cụ & Danh mục ▾` → `Xuất báo cáo Excel`): Hệ thống tải về tệp `ThueXeTapSan_{YYYY-MM-DD}.xlsx` gồm **3 Sheet chuyên nghiệp** (*1. Lịch tập sân Bảng lưới màu*, *2. Tổng hợp Thu tiền theo GV/Đầu mối*, *3. Nhật ký Quét QR Chi tiết từng phút*) để gửi Phòng Kế toán.

---

## IV. HƯỚNG DẪN NGHIỆP VỤ 3: LỊCH TẬP XE & SÂN THI SÁT HẠCH (`/exams/testing/practice`)

Khác với sân tập nội bộ mở mỗi ngày, **Sân thi Sát hạch** (thuê xe gắn thiết bị chấm điểm cảm biến) chỉ mở vào các ngày cụ thể trước đợt thi.

### 1. Thiết lập danh mục Sân thi & Xe sát hạch (làm 1 lần)
Bấm nút **`Công cụ ▾`** ở góc phải màn hình `/exams/testing/practice` để mở thanh công cụ nâng cao:
- **`Quản lý Sân thi`**: Thêm tên sân thi (ví dụ *Sân thi Củ Chi*, *Sân thi Tiến Thành...*), địa điểm và khung giờ hoạt động mặc định (ví dụ `6:00` đến `16:00`).
- **`Quản lý Xe thi`**: Khai báo danh sách các xe gắn chip cảm biến của từng sân theo hạng (`B`, `B.01`, `C1`, `C`, `D2`).
- **`Quản lý Đầu mối`**: Cập nhật danh sách các đầu mối/trường liên kết thuê xe.
- **`Telegram`**: Cấu hình Bot Telegram (có nút **`Tự tìm Chat ID`** trong 30 giây) để mỗi khi có Giáo viên vừa đặt ca tập mới trên điện thoại, tin nhắn báo ngay về nhóm Telegram điều phối!

### 2. Mở ngày tập trước kỳ thi Sát hạch (Wizard 3 bước)
1. Bấm nút màu tím **`Mở ngày tập`** ở góc trên bên phải.
2. **Bước 1**: Chọn **Sân thi sát hạch** cần mở lịch.
3. **Bước 2**: Tích chọn các ngày mở tập trên lịch tháng (hoặc dùng nút chọn nhanh `1 ngày`, `2 ngày`, `3 ngày liên tiếp`, `5 ngày`, `Từ ngày → Đến ngày`).
4. **Bước 3**: Kiểm tra bảng ma trận **`[Xe × Ngày]`** — nếu có chiếc xe nào bận bảo trì ở một ngày cụ thể, bỏ tích ô đó để cắt riêng xe đó -> bấm **Lưu**. *(Ngay khi lưu, các ngày mở tập này cũng tự động xuất hiện trên màn hình `Lịch biểu` `/calendar` toàn trung tâm)*.

### 3. Cắt khung giờ lẻ (nghỉ trưa / bảo trì chip) & Gửi link cho Giáo viên đặt ca
- **Cắt khung giờ lẻ**: Trên dòng xe cần khóa giờ, bấm nút **`🔒 Cắt`** ở cột bên trái -> chọn tab `Cắt khung giờ tập` -> bấm nhanh **`Cắt nghỉ trưa (11H-13H)`**, `Cắt buổi sáng`, `Cắt buổi chiều` hoặc chọn giờ tùy ý (có thể áp dụng cho nhiều ngày cùng lúc).
- **Gửi link đặt lịch cảm ứng cho Giáo viên**:
  - Bấm nút **`Chia sẻ`** -> sao chép link rút gọn `/s/{mã}` gửi vào nhóm Zalo.
  - Trên giao diện điện thoại của Giáo viên: Giáo viên chỉ cần bấm **`Lưu tên 1 lần để đặt nhanh`**, chọn chế độ **`Dạng thẻ chạm`** hoặc **`Bảng ngang`**, chạm vào ô **`+ Đặt`**, chọn số giờ (`1 giờ`..`8 giờ`) và bấm **`Xác nhận đặt`**. Giáo viên chỉ đặt được vào ô trống, tuyệt đối không xóa/sửa được ca của người khác.

### 4. Xác nhận ca `Đã tập` tại sân & Xuất báo cáo Thu tiền
1. Trong ngày tập tại sân sát hạch: Khi Giáo viên hoàn thành ca thuê xe cảm biến, điều phối viên bấm vào ô ca tập đó trên bảng lưới -> bấm nút **`Đã tập`** (ô lịch hiện dấu **`✓ Đã tập`**). Nếu khách báo hủy sớm thì bấm **`Hủy ca`** để nhả ô trống cho người khác đặt.
2. Cuối ngày tập, bấm nút **`Thu tiền ({số ca})`**:
   - Kiểm tra đơn giá VNĐ/giờ theo từng hạng xe thi (`B`, `B.01`, `C1`, `C`, `D2`).
   - Đối chiếu cột **`Dự thu`** và **`Thực thu - Đã tập`**.
   - Bấm **`Xuất Excel (Bảng tập xe & Thu tiền)`** (gồm 2 Sheet: *Bảng lưới màu A4 ngang* + *Bảng thu tiền theo ngày*) hoặc bấm **`Xuất PDF thu tiền`** (bản PDF A4 ngang có sẵn khung ký xác nhận 3 bên: **`NGƯỜI LẬP BIỂU` — `THỦ QUỸ / THU NGÂN` — `BAN GIÁM ĐỐC`**) để ký chốt và nộp về Phòng Kế toán.

---

## V. PHỐI HỢP HỖ TRỢ NGÀY THI SÁT HẠCH (`/exams/checkin`)

Vào ngày tổ chức kỳ thi Sát hạch, nhân viên Điều phối Sân được cấp quyền truy cập **`Khảo thí & Sát hạch → Checkin Sát Hạch`**:
- **Tại Trạm Quét Cổng (`/exams/checkin/scanner`)**: Cắm súng bắn mã QR USB vào máy tính xách tay tại cổng **Lý thuyết (LT — Trên)** hoặc **Thực hành (TH — Dưới)** để quét mã QR trên CCCD / Thẻ dự thi của học viên (lưu ý chuyển bộ gõ Unikey/EVKey sang chế độ **Tiếng Anh `E`** để súng quét chuẩn 100%).
- **Tại Bàn Duyệt Máy tính bảng (`/exams/checkin`)**: Cầm iPad/Tablet chọn đúng `Ngày sát hạch`, lọc ca/hạng và bấm duyệt nhanh học viên vào phòng thi theo thời gian thực.

---

## VI. CHECKLIST CÔNG VIỆC HẰNG NGÀY CỦA ĐIỀU PHỐI SÂN

- [ ] **Đầu giờ sáng**: Mở `/yard-practice`, kiểm tra các xe cần bảo dưỡng trong ngày để bấm **`Cắt nguyên xe theo ngày`** trước khi Giáo viên đặt trùng.
- [ ] **Trong giờ hoạt động sân**: Theo dõi huy hiệu **`{n} đang tập`** trên màn hình `/yard-practice`; nhắc Giáo viên quét tem QR Lần 2 khi trả xe (hoặc bấm `Check-out hộ` + điều chỉnh `Giờ tính tiền` ngay nếu GV quên quét).
- [ ] **Với hồ sơ Tuyển sinh nhận tại sân**: Nhập ngay vào `/admissions/queue` trong ngày để không sót hồ sơ giấy, kiểm tra đúng nhãn **`Bên Sân`**.
- [ ] **Cuối ngày**: Mở **`Tính tiền`** trên `/yard-practice` (và **`Thu tiền`** trên `/exams/testing/practice` nếu có mở sân sát hạch), kiểm tra không còn xe nào treo trạng thái `Đang tập` qua đêm, xuất file Excel/PDF đối soát tiền thu gửi **Phòng Kế toán**.

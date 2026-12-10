# CẨM NANG HƯỚNG DẪN VẬN HÀNH CHI TIẾT — BỘ PHẬN TUYỂN SINH VĂN PHÒNG

**Hệ thống Quản trị Đào tạo & Sát hạch Lái xe Đại Phát — Tiến Thành**
- **Đối tượng áp dụng**: Nhân viên & Tổ trưởng **Bộ phận Tuyển sinh Văn phòng** (`Role: Tuyển sinh Văn phòng`).
- **Nhãn nguồn hồ sơ tự động trên hệ thống**: Mọi hồ sơ do tài khoản bộ phận này nhập đều tự động gắn nhãn **`Văn phòng`** (`VP` — màu xanh dương) kèm họ tên nhân viên nhập để phân tách minh bạch với hồ sơ nhập từ Sân tập.

---

## I. TỔNG QUAN VAI TRÒ, DANH MỤC CHỨC NĂNG & LUỒNG NGHIỆP VỤ

### 1. Trách nhiệm cốt lõi trong đường ống toàn Trung tâm
Bộ phận **Tuyển sinh Văn phòng** là **cửa ngõ tiếp nhận hồ sơ đầu vào tại văn phòng** cho cả hệ **Mô tô (`A1`, `A`)** và hệ **Ô tô (`B-TD`, `B-SS`, `C1`, `C`, `D2`)**:
1. Tiếp nhận hồ sơ học viên mới liên tục vào **Hàng chờ Tuyển sinh (`HANG_CHO`)** hoặc nhập trực tiếp vào các khóa đang ở trạng thái **`Đang tuyển sinh`**.
2. Phân bổ học viên từ Hàng chờ vào đúng Khóa học (và gán đúng Xe / Giáo viên đối với hệ Ô tô) trong phạm vi **Lưu lượng kế hoạch** do Phòng Đào tạo mở.
3. Rà soát địa chỉ, số điện thoại, học phí và **xuất in bộ Hợp đồng đào tạo, Phiếu thu, Biên bản thanh lý** (`.docx` / `.zip`).
4. Bấm **`Gửi duyệt`** chốt danh sách khóa để **bàn giao chính thức sang Phòng Đào tạo** quản lý.
5. Phối hợp trực **Hộp thư Tư vấn Zalo OA**, gửi **Thông báo Trúng tuyển (Zalo ZNS)** và hỗ trợ đối soát **Hoá đơn điện tử / Sổ sách khóa học**.

### 2. Sơ đồ luồng làm việc chuẩn của Tuyển sinh Văn phòng

```mermaid
flowchart TD
    A["Phòng Đào tạo tạo khóa & Duyệt mở Đang tuyển sinh"] --> B{"Khóa đã mở hay chưa?"}
    B -- "Chưa mở khóa hoặc khóa đã đầy" --> C["1. Nhập hồ sơ vào Hàng chờ Tuyển sinh (/admissions/queue)"]
    B -- "Khóa Đang tuyển sinh & còn chỉ tiêu" --> D1["2A. Nhập thẳng khóa Mô tô (/admissions/moto)"]
    B -- "Khóa Ô tô Đang tuyển sinh & đã gán Xe/GV" --> D2["2B. Nhập theo Slot Xe - Giáo viên (/admissions/oto)"]
    C -- "Khi khóa mở: Tích chọn & Đổ vào khóa" --> D1
    C -- "Khi khóa mở: Tích chọn, chọn Xe & Đổ vào khóa" --> D2
    D1 --> E["3. Kiểm tra Địa chỉ, Học phí & In Hợp đồng Word/ZIP (/records/contracts)"]
    D2 --> E
    E --> F["4. Bấm nút Gửi duyệt -> Khóa chuyển sang Chờ duyệt"]
    F --> G["Phòng Đào tạo phê duyệt chốt -> Đang đào tạo (Khóa quyền sửa/xóa của Tuyển sinh)"]
    G -. "Sau khi chốt khóa" .-> H["5. Gửi ZNS Thông báo Trúng tuyển & Tra cứu hỗ trợ HV (/students)"]
```

### 3. Bảng tổng hợp các màn hình được phân quyền cho `Tuyển sinh Văn phòng`

| Khu vực trên Menu trái | Tên chức năng trên Menu | Đường dẫn URL | Quyền hạn cụ thể |
| :--- | :--- | :--- | :--- |
| **0. Bàn làm việc chung** | `Tổng quan` | `/` | Xem chỉ số khóa đang mở, lưu lượng Ô tô & tiến độ 2 cơ sở |
| **0. Bàn làm việc chung** | `Lịch biểu` | `/calendar` | Xem lịch tháng Khai giảng, Lý thuyết, Cabin, DAT, Thi TN & SH |
| **0. Bàn làm việc chung** | `Tra cứu Học viên` | `/students` | **Chế độ Chỉ xem** tiến độ học tập, cấp bằng + Tick cột `HĐĐT` |
| **1. Tuyển sinh & Sân tập** | `Tuyển sinh → Hàng chờ Tuyển sinh` | `/admissions/queue` | Nhập mới, sửa, xóa hồ sơ chờ & đổ hàng loạt vào khóa |
| **1. Tuyển sinh & Sân tập** | `Tuyển sinh → Tuyển sinh Mô tô` | `/admissions/moto` | Nhập học viên A1/A, kéo từ Hàng chờ & bấm `Gửi duyệt` |
| **1. Tuyển sinh & Sân tập** | `Tuyển sinh → Tuyển sinh Ô tô` | `/admissions/oto` | Nhập học viên theo từng Xe/GV, kéo Hàng chờ & bấm `Gửi duyệt` |
| **1. Tuyển sinh & Sân tập** | `Tuyển sinh → Danh sách Tuyển sinh` | `/admissions/students` | Tra cứu tổng hợp 500 hồ sơ mới nhất trên mọi khóa & hàng chờ |
| **1. Tuyển sinh & Sân tập** | `Tuyển sinh → Đợt TS đã tạo` | `/admissions/list` | Theo dõi tỷ lệ lấp đầy chỉ tiêu các khóa đang mở & `Gửi duyệt` |
| **1. Tuyển sinh & Sân tập** | `Hợp đồng Đào tạo` | `/records/contracts` | Sửa SĐT/Địa chỉ/Học phí & xuất Word/ZIP Hợp đồng, Phiếu thu, Thanh lý |
| **4. Phòng Kế toán** | `Hoá đơn điện tử` | `/invoices` | Phối hợp kiểm tra/xuất hoá đơn điện tử học viên Văn phòng |
| **5. Văn thư & Lưu trữ** | `Theo dõi Sổ sách Khóa` | `/courses/records-tracking` | Theo dõi tình trạng đủ/thiếu Hợp đồng & hồ sơ từng khóa |
| **5. Văn thư & Lưu trữ** | `Lưu trữ Báo cáo` / `Công văn` / `Ổ NAS` | `/records/*`, `/nas` | Tra cứu công văn, biểu mẫu và kho lưu trữ NAS (khi máy được duyệt) |
| **6. Tư vấn & CSKH (Zalo OA)** | `Hộp thư Tư vấn` / `Trợ lý AI` / `ZNS` | `/zalo-oa/*` | Chat hỗ trợ học viên & gửi ZNS Thông báo Trúng tuyển |

> [!IMPORTANT]
> **Quy tắc khóa bàn giao bắt buộc**: Khi một khóa học (dù là **Mô tô** hay **Ô tô**) đã được bấm **`Gửi duyệt`** (chuyển sang `Chờ duyệt`) hoặc được Phòng Đào tạo duyệt sang **`Đang đào tạo`**, hệ thống sẽ **khóa hoàn toàn quyền Thêm / Sửa / Xóa học viên** của tài khoản Tuyển sinh trên khóa đó để bảo vệ danh sách báo cáo Sở (BC1). Nếu phát hiện sai sót thông tin sau khi chốt khóa, nhân viên Tuyển sinh cần báo **Phòng Đào tạo** điều chỉnh.

---

## II. HƯỚNG DẪN BÀN LÀM VIỆC CHUNG (DÙNG HẰNG NGÀY)

### 1. Màn hình Tổng quan (`/`)
- **Mục đích**: Nắm nhanh khóa nào sắp khai giảng, khóa nào đang mở tuyển sinh ở từng cơ sở (`Đại Phát` hoặc `Tiến Thành`) để tư vấn đúng ngày khai giảng cho học viên.
- **Cách thao tác**:
  1. Ở góc trên bên trái, bấm chuyển giữa **`Đại Phát`** và **`Tiến Thành`** để xem đúng số liệu cơ sở.
  2. Góc trên bên phải có nút lối tắt **`Hàng chờ Tuyển sinh`** để nhảy thẳng vào màn hình nhập hồ sơ nhanh trong 1 giây.
  3. Tại bảng **`Tiến độ khóa đang mở`** bên dưới:
     - Chuyển tab **`Ô tô`** hoặc **`Mô tô`**.
     - Chọn bộ lọc giai đoạn **`Đang tuyển sinh / Chưa KG`** để lọc riêng các khóa sắp mở và kiểm tra cột **`Khai giảng`**, **`Bế giảng`**, **`Sát hạch`** dự kiến.
- **Mẹo tìm nhanh màn hình**: Bấm tổ hợp phím **`Ctrl + K`** ở bất kỳ đâu trên web -> gõ từ khóa (ví dụ `hang cho`, `hop dong`, `oto`) -> nhấn `Enter` để chuyển trang tức thì.

### 2. Màn hình Lịch biểu tổng hợp (`/calendar`)
- **Mục đích**: Xem lịch tháng trực quan (`CN → T7`) để báo chính xác cho học viên lịch Khai giảng (màu vàng), lịch học Lý thuyết (xanh dương), Cabin (cam), Sa hình (xanh lá), chạy DAT (tím) và lịch thi Tốt nghiệp / Sát hạch (đỏ).
- **Cách thao tác**:
  1. Chọn cơ sở **`Đại Phát`** hoặc **`Tiến Thành`**.
  2. Dùng nút **`←`** / **`→`** hoặc bấm thẳng vào nhãn **`Tháng M/YYYY`** để chọn tháng cần tra cứu; bấm **`Hôm nay`** để quay về tháng hiện tại.
  3. Bấm trực tiếp vào bất kỳ thẻ sự kiện nào trên ô ngày để mở cửa sổ **`Chi tiết sự kiện`** (xem Mã khóa, Hạng, Trạng thái, Sĩ số học viên, Số xe phân bổ).

### 3. Màn hình Tra cứu Học viên (`/students`)
- **Mục đích**: Khi học viên đã nhập học gọi điện hoặc nhắn Zalo hỏi *"Hồ sơ em tới đâu rồi? Em học đủ môn chưa? Có bằng lái chưa? Xuất hoá đơn chưa?"*, nhân viên mở màn hình này tra cứu trong 3 giây.
- **Cách thao tác từng bước**:
  1. Chọn **Dropdown Hạng** (`Hạng B`, `Hạng B01`, `Hạng C1`, `Hạng A1`, `Hạng A`).
  2. Chọn **Dropdown Khóa** (`Tất cả Khóa` hoặc chọn 1 khóa cụ thể).
  3. Gõ **Họ tên**, **Số CCCD** hoặc **Mã ĐK** vào ô `"Tìm Tên, CCCD, Mã ĐK..."`.
  4. Đọc kết quả trên dòng học viên:
     - **Badge Cấp bằng ngay dưới tên**:
       - `⏳ Đạt SH • Chờ cấp bằng` (vàng): Đã thi đậu Sát hạch, đang chờ Sở in bằng.
       - `● Bằng đã về TT (Số GPLX)` (xanh dương): Bằng đã có tại trung tâm, có thể báo học viên lên nhận (nhớ kiểm tra công nợ bên Kế toán).
       - `✓ Đã phát bằng (Ngày trả)` (xanh lá): Học viên đã ký nhận bằng.
     - **Cột `Tiến độ (8 mục)` (với Ô tô)**: Bấm nút **`Xem X/8`** để mở hộp thoại xem chi tiết học viên đã hoàn thành những môn nào trong 8 mục (*Kiểm tra Xăng dầu, Pháp luật, Kỹ thuật, Đạo đức, Cấu tạo, Mô phỏng, Cabin, DAT*) và thiếu môn nào.
     - **Cột `HĐĐT`**: Hiển thị dấu tick nếu học viên đã xuất Hoá đơn điện tử (rê chuột vào dấu tick để xem ngày xuất & số tiền hoá đơn).

---

## III. HƯỚNG DẪN CHI TIẾT CÁC CHỨC NĂNG CHUYÊN TRÁCH TUYỂN SINH VĂN PHÒNG

### Chức năng 1: Hàng chờ Tuyển sinh (`/admissions/queue`)

#### 1. Khi nào sử dụng?
- Sử dụng mỗi ngày khi tiếp nhận hồ sơ mới mà **chưa cần phân ngay vào khóa** (ví dụ: Phòng Đào tạo chưa mở khóa đợt tới, khóa hiện tại đã kín chỗ, hoặc muốn gom đủ hồ sơ theo từng Đầu mối rồi mới đổ vào khóa một lượt).
- Toàn bộ hồ sơ ở đây được lưu an toàn với mã `HANG_CHO` và **chưa bị khóa chỉnh sửa**.

#### 2. Giải thích giao diện & các nút bấm
- **Thanh chọn Cơ sở & Hạng ở đầu trang**:
  - Công tắc cơ sở: **`Đại Phát (số lượng)`** | **`Tiến Thành (số lượng)`** — chọn học viên đăng ký thuộc trung tâm nào.
  - Dropdown **`Hạng nhập:`**: Chọn 1 trong 7 hạng (`Hạng A1 (Mô tô)`, `Hạng A (Mô tô)`, `Hạng B-TD (Số tự động)`, `Hạng B-SS (Số sàn)`, `Hạng C1 (Tải)`, `Hạng C`, `Hạng D2`).
  - Huy hiệu góc phải hiển thị rõ: **`{Tên của bạn} · Văn phòng`**.
  - Nút chuyển nhanh **`Qua Tuyển sinh Mô tô →`** hoặc **`Qua Tuyển sinh Ô tô →`**.
- **Khung Form nhập hồ sơ liên hoàn**:
  - Nút **`Ghim Người nộp`** (mặc định đang **Bật**): Khi nhập một xấp hồ sơ của cùng 1 Giáo viên / Đầu mối gửi lên, hệ thống tự giữ nguyên tên `Người nộp` cho dòng tiếp theo để không phải gõ lại.
  - 6 ô nhập liệu:
    1. `Họ và tên học viên *`: Gõ thường hay hoa đều được — khi chuyển sang ô kế tiếp, hệ thống tự động chuẩn hóa viết hoa chữ cái đầu tiếng Việt (ví dụ `nguyễn văn an` → `Nguyễn Văn An`).
    2. `Ngày sinh (dd-mm-yyyy) *`: Chỉ cần gõ liền 8 chữ số (ví dụ `15082001`), hệ thống tự chèn dấu gạch ngang thành `15-08-2001`.
    3. `Số điện thoại *`: Nhập SĐT di động 10 số của học viên (dùng để gửi Zalo ZNS Trúng tuyển & Nhắc lịch thi).
    4. `Số CCCD *`: Nhập chính xác 12 chữ số Căn cước công dân (bắt buộc không trùng với hồ sơ cùng hạng đang nằm trong Hàng chờ).
    5. `Người nộp / Đầu mối`: Gõ vài ký tự đầu để chọn từ danh sách gợi ý (Giáo viên / Chủ xe / Đầu mối).
    6. `Ghi chú`: Ghi chú đặc biệt (ví dụ: *Học viên xin thi cuối tháng, thiếu ảnh 3x4, chuyển qua Tiến Thành...*).
  - 2 ô tích trạng thái thu nhận ban đầu:
    - `Đã thanh toán`: Tích vào nếu học viên đã đóng đủ học phí theo định mức hạng (hệ thống tự ghi nhận `Đã nộp = định mức`, `Còn nợ = 0`).
    - `Có Hợp đồng`: Tích vào nếu đã thu bản cứng hợp đồng ký tươi.
  - Nút **`Lưu vào Hàng chờ (Enter)`**.

#### 3. Quy trình thao tác từng bước
- **Nghiệp vụ A — Nhập liên hoàn tập hồ sơ mới**:
  1. Chọn đúng cơ sở (`Đại Phát` hoặc `Tiến Thành`) và `Hạng nhập` (ví dụ `Hạng B-TD (Số tự động)`).
  2. Nhập lần lượt `Họ và tên` → `Tab` → `Ngày sinh` → `Tab` → `SĐT` → `Tab` → `CCCD` → `Tab` → `Người nộp` → `Ghi chú`.
  3. Tích `Đã thanh toán` / `Có Hợp đồng` (nếu có) rồi nhấn phím **`Enter`** (hoặc bấm **`Lưu vào Hàng chờ (Enter)`**).
  4. Con trỏ chuột tự động nhảy về ô `Họ và tên` để bạn gõ ngay người tiếp theo mà không cần chạm chuột.
- **Nghiệp vụ B — Sửa hoặc Xóa hồ sơ trong Hàng chờ**:
  1. Dùng thanh lọc bên dưới (`Tất cả hạng`, `Tất cả nguồn TK` / `TK Văn phòng` / `TK Bên Sân`, ô tìm kiếm `"Tìm tên, CCCD, ghi chú..."`) để tìm học viên.
  2. Bấm biểu tượng **Cây bút (`Sửa`)** ở cột `Thao tác` cuối dòng -> sửa trực tiếp các ô ngay trên dòng -> bấm lưu. Hoặc bấm biểu tượng **Thùng rác (`Xóa`)** nếu hồ sơ nhập nhầm/rút hồ sơ.
- **Nghiệp vụ C — Đổ hàng loạt học viên từ Hàng chờ vào Khóa chính thức**:
  1. Ở thanh lọc bảng dưới, lọc theo **1 hạng cụ thể** (ví dụ `Hạng A1` hoặc `Hạng B-TD`).
  2. Tích vào ô vuông đầu dòng của từng học viên (hoặc tích ô vuông trên tiêu đề cột để chọn tất cả).
  3. Thanh hành động màu xanh lá sẽ bật lên hiển thị: `Đã chọn X hồ sơ chờ`:
     - Mở dropdown **`-- Chọn khóa Đang tuyển sinh để đổ vào --`** (chỉ những khóa cùng cơ sở, đúng hạng và còn chỉ tiêu trống mới hiện ra, kèm số `Còn nhận Y HV`).
     - *(Riêng khóa Ô tô đã phân xe)*: Chọn thêm dropdown **`Xe {Biển số} ({Tên Giáo viên})`** nếu muốn gán thẳng nhóm học viên này vào xe của giáo viên đó.
  4. Bấm nút **`Đổ vào khóa`**. Hệ thống kiểm tra tự động trong 1 giao dịch an toàn: nếu có học viên trùng CCCD với người đã có trong khóa hoặc lệch nhóm hạng, hệ thống sẽ báo rõ tên học viên bị trùng và không làm sai lệch dữ liệu.

---

### Chức năng 2: Tuyển sinh Mô tô (`/admissions/moto`)

#### 1. Mục đích
Quản lý chuyên biệt việc nhập học viên hạng **`A1`** và **`A`** trực tiếp vào các khóa Mô tô đã được Phòng Đào tạo duyệt mở `Đang tuyển sinh`, lấy hồ sơ Mô tô từ Hàng chờ sang khóa, và trình khóa lên Phòng Đào tạo chốt danh sách.

#### 2. Giải thích giao diện & các nút bấm
- **Thanh lọc khóa phía trên**:
  - Công tắc **`Đại Phát`** | **`Tiến Thành`**.
  - Dropdown **Tháng** (`Tháng MM/YYYY (X khóa · Y đang TS)`), Dropdown **Hạng** (`Mọi hạng`, `Hạng A1`, `Hạng A`), ô tích **`Chỉ khóa Đang TS`**, ô tìm `"Tìm mã / tên khóa..."`.
  - Nút **`Hàng Chờ Tuyển Sinh`** góc phải (có con số báo tổng hồ sơ Mô tô đang nằm chờ chưa phân khóa).
- **Lưới Thẻ Khóa Mô tô**:
  - Bấm chọn vào thẻ khóa cần làm việc. Mỗi thẻ ghi rõ: Tên khóa, Hạng, Ngày khai giảng (`KG`), Trạng thái, thanh tiến độ sĩ số `Đã có: X / Y HV` và số chỗ `Còn nhận Z HV`.
- **Khung làm việc của Khóa đang chọn**:
  - **Thanh tiêu đề màu tối**: Hiển thị Mã khóa, chỉ tiêu còn nhận, nút màu xanh lá **`Lấy từ Hàng chờ (N)`** và nút màu cam **`Gửi duyệt`**.
  - **Thanh nhập nhanh `FastMotoEntryBar`**: Nhập trực tiếp `Họ và tên *`, `Ngày sinh *`, `Số điện thoại *`, `Số CCCD *`, `Người nộp / Đầu mối`, tích `Đã thanh toán` / `Có Hợp đồng`, nút `Ghim Người nộp` và nút **`Lưu Học Viên (Enter) · Còn Z chỗ`**.

#### 3. Quy trình thao tác từng bước
1. **Bước 1 — Chọn khóa Mô tô**: Tích vào `Chỉ khóa Đang TS` và bấm vào thẻ khóa Mô tô cần nhập. *(Lưu ý: Khóa Mô tô mới tạo ở trạng thái `Chờ duyệt` bắt buộc phải đợi Phòng Đào tạo bấm duyệt mở sang `Đang tuyển sinh` thì thanh nhập mới mở khóa)*.
2. **Bước 2 — Đổ hồ sơ từ Hàng chờ vào khóa (nếu đã nhập trước ở Hàng chờ)**:
   - Bấm nút **`Lấy từ Hàng chờ (N)`**.
   - Trong cửa sổ hiện ra, bấm nút tiện ích **`Chọn đủ Z chỗ trống`** (hệ thống tự tích đúng số hồ sơ đầu tiên vừa khít chỉ tiêu còn lại của khóa) hoặc tự tìm/tích từng người -> bấm **`Đổ vào khóa`**.
3. **Bước 3 — Nhập bổ sung trực tiếp**: Điền thông tin vào thanh nhập nhanh và nhấn `Enter` cho đến khi đủ chỉ tiêu.
4. **Bước 4 — Chốt khóa bàn giao sang Phòng Đào tạo**:
   - Kiểm tra kỹ lại cột `CCCD`, `Ngày sinh`, `Số ĐT` của toàn bộ học viên trong bảng.
   - Bấm nút **`Gửi duyệt`** ở góc phải thanh tiêu đề khóa.
   - Khóa sẽ chuyển ngay sang trạng thái **`Chờ duyệt`** (đồng thời ẩn nút Sửa/Xóa của Tuyển sinh) để Phòng Đào tạo kiểm duyệt chốt chính thức.

---

### Chức năng 3: Tuyển sinh Ô tô (`/admissions/oto`)

#### 1. Mục đích & Điểm khác biệt quan trọng so với Mô tô
Với đào tạo Ô tô (`B-TD`, `B-SS`, `C1`, `C`, `D2`), mỗi khóa học được gắn với danh sách **Xe tập lái & Giáo viên hướng dẫn**, mỗi xe có định mức cố định (thông thường **5 học viên / 1 xe**). Màn hình `/admissions/oto` chia sẵn từng **Khối Xe — Giáo viên** gồm đúng các dòng Slot trống `1..5` để nhân viên nhập học viên gắn trực tiếp vào từng xe!

#### 2. Giải thích giao diện & các nút bấm
- **Thanh lọc đầu trang**: Chọn cơ sở `Đại Phát` / `Tiến Thành`, lọc Tháng, lọc Hạng, ô tích **`Chỉ khóa còn trống`**, tìm mã/tên khóa và nút **`Hàng Chờ Tuyển Sinh`**.
- **Thẻ khóa Ô tô**: Hiển thị rõ 2 thông số nguồn lực **`SL Xe: X`** và **`SL GV: Y`** cùng số chỗ `Còn nhận`. *(Nếu bấm vào một khóa thấy khung cảnh báo đỏ `"Khóa này chưa được phân công xe nào!"`, hãy báo Phòng Đào tạo vào `/allocations` phân công xe & giáo viên trước)*.
- **Thanh điều khiển khóa Ô tô**:
  - Nút **`Lấy từ Hàng chờ (N)`**: Mở hộp thoại kéo học viên Ô tô cùng nhóm hạng từ Hàng chờ vào một xe cụ thể hoặc gán chung vào khóa.
  - Nút **`Gửi duyệt`**: Chốt danh sách học viên cả khóa trình Phòng Đào tạo.
  - Nút **`Mở tất cả (X xe)`** / **`Thu gọn các xe`**: Mở bung hoặc đóng gọn toàn bộ các khối xe.
  - **Dải chip `Chọn nhanh xe:`**: Hiển thị từng biển số xe kèm tỷ lệ lấp đầy (ví dụ `51A-123.45 3/5` màu xanh = còn 2 chỗ; `5/5` màu đỏ = đã đủ). Bấm vào biển số nào màn hình tự cuộn thẳng tới khối xe đó!
- **Khối nhập theo từng Xe (`Xe: {Biển số} (Chủ xe: ...) — GV: {Tên GV}`)**:
  - Các dòng đã có học viên: Hiện đầy đủ thông tin, trạng thái `✓ Đã TT`, `✓ Có HĐ`, nút **`Sửa`** và nút **`Xóa`**.
  - Các dòng Slot còn trống: Là hàng ô nhập trực tiếp ngay trên bảng. Đặc biệt ô **`Người nộp`** được **tự động điền sẵn tên Chủ xe** của chiếc xe đó (bạn vẫn có thể sửa lại nếu người nộp là đầu mối khác), kèm nút **`Lưu`**.

#### 3. Quy trình thao tác từng bước
1. Chọn cơ sở -> bấm chọn thẻ khóa Ô tô cần nhập.
2. Bấm vào biển số xe cần nhập trên dải **`Chọn nhanh xe:`** để nhảy tới khối xe đó.
3. Trên dòng Slot trống đầu tiên của xe:
   - Nhập `Họ tên`, `Ngày sinh (dd-mm-yyyy)`, `SĐT`, `CCCD`, kiểm tra tên `Người nộp` (mặc định là Chủ xe), tích `Đã TT` / `Có HĐ`.
   - Bấm **`Lưu`** (hoặc nhấn `Enter`): Dòng vừa lưu chuyển thành học viên chính thức và con trỏ tự động nhảy xuống ô `Họ tên` của Slot trống tiếp theo ngay bên dưới!
4. Nếu kéo từ Hàng chờ bằng nút **`Lấy từ Hàng chờ`**: Chọn biển số xe đích ở dropdown chọn xe -> bấm **`Chọn đủ X chỗ trống`** -> bấm **`Đổ X học viên vào khóa`**.
5. Khi khóa đã nhập đủ lưu lượng (hoặc đến hạn chốt khóa khai giảng): Rà soát lại một lượt các xe rồi bấm nút **`Gửi duyệt`** để bàn giao khóa sang Phòng Đào tạo. *(Ngay sau khi Gửi duyệt, khóa chuyển sang `Chờ duyệt` và tự rút khỏi danh sách thẻ đang mở để nhân viên không nhập nhầm thêm)*.

---

### Chức năng 4: Danh sách Tuyển sinh (`/admissions/students`) & Đợt TS đã tạo (`/admissions/list`)

#### 1. Tra cứu tổng hợp tại `Danh sách Tuyển sinh` (`/admissions/students`)
- **Công dụng**: Xem và lọc xuyên suốt 500 hồ sơ tuyển sinh mới nhất trên toàn hệ thống (bao gồm cả học viên đang ở `Hàng chờ` lẫn học viên đã phân khóa).
- **5 Bộ lọc chuyên sâu**:
  1. `Tìm kiếm`: Gõ Họ tên, số CCCD, tên Người nhập hoặc nội dung Ghi chú.
  2. `Loại / Hạng`: Lọc riêng `A1`, `A`, `B-TD`, `B-SS`, `C1`, `C`, `D2`, `D`.
  3. `Trung tâm`: `Đại Phát` hoặc `Tiến Thành`.
  4. `Trạng thái / Hàng chờ`: Lọc riêng `⏳ Hàng chờ (Chưa phân khóa)`, `Đang tuyển sinh`, `Chờ duyệt`, `Đang đào tạo`, `Đã sát hạch`.
  5. `Nguồn TK nhập`: Tách bạch rõ hồ sơ do **`🏢 Tuyển sinh Văn phòng`** nhập hay **`🏁 Tuyển sinh bên Sân`** nhập.
- Bấm **`Tìm kiếm`** để lọc, hoặc **`Xóa lọc`** để đưa về mặc định; kiểm tra nhanh 3 cột cuối bảng: `TT` (Thanh toán), `HĐ` (Hợp đồng giấy), `HĐĐT` (Hoá đơn điện tử).

#### 2. Quản lý tiến độ lấp đầy khóa tại `Đợt TS đã tạo` (`/admissions/list`)
- **Công dụng**: Nhìn tổng thể trên 1 bảng duy nhất tất cả các khóa đang mở tuyển sinh ở cả Đại Phát & Tiến Thành, ưu tiên khóa sắp tới ngày Khai giảng lên đầu.
- **Thao tác trên từng dòng khóa**:
  - Xem thanh tiến độ `Tiến Độ Nhập Hồ Sơ` (`Đã nhập / Lưu lượng`).
  - Bấm nút **`Nhập HS`** (hoặc **`Xem / Sửa HS`** khi đã đầy): Tự động mở đúng màn hình Tuyển sinh Mô tô hoặc Ô tô của khóa đó.
  - Bấm nút **`Gửi Duyệt`** ngay tại cột cuối cùng khi khóa đã gom đủ học viên mà không cần phải mở vào bên trong khóa.

---

### Chức năng 5: In Hợp đồng Đào tạo, Phiếu thu & Biên bản Thanh lý (`/records/contracts`)

#### 1. Mục đích
Tự động trộn thông tin học viên của từng khóa vào đúng mẫu file Word chuẩn pháp lý của Trung tâm (`.docx` cho cá nhân hoặc `.zip` cả khóa), đồng thời kiểm soát chặt chẽ nhật ký in ấn chống in trùng lặp.

#### 2. Quy trình thao tác từng bước
1. **Bước 1 — Chọn Hệ & Khóa học**:
   - Chọn tab **`Ô tô (B, C)`** hoặc **`Mô tô (A1, A)`**.
   - Tìm mã khóa và chọn khóa học tại dropdown **`-- Chọn khóa --`**.
   - Hệ thống sẽ **tự động chọn đúng bộ Mẫu biểu Word** khớp với hạng của khóa (ví dụ khóa `B-TD` tự khớp *Hợp đồng & Phụ lục B01 / B-TD*, *Phiếu thu B01 / B-TD*, *Biên bản thanh lý Ô tô*; khóa `A1` tự khớp *Hợp đồng & Phụ lục Hạng A1* và *Biên bản thanh lý Mô tô*).
2. **Bước 2 — Bổ sung Địa chỉ cư trú, SĐT & Học phí trên bảng học viên**:
   - Trên bảng `Danh sách học viên` bên dưới, gõ trực tiếp **`Địa chỉ cư trú`** (bắt buộc để in lên hợp đồng), kiểm tra **`SĐT`** và **`Học phí`** (VNĐ).
   - Khi bạn sửa bất kỳ ô nào trên dòng, nút biểu tượng **Đĩa mềm (`Lưu thay đổi`)** sẽ hiện ra bên cạnh ô Học phí -> bấm lưu (hoặc bấm thẳng nút in cá nhân, hệ thống cũng tự lưu trước khi xuất file!).
3. **Bước 3 — Xuất file Word in ấn**:
   - **In lẻ từng học viên** (cột `In cá nhân` cuối mỗi dòng):
     - Bấm **`HĐ`** để tải file `{HọTên}_Hợp đồng.docx`.
     - Bấm **`Phiếu thu`** *(chỉ có ở hệ Ô tô)* để tải file Phiếu thu `.docx`.
     - Bấm **`Thanh lý`** để tải Biên bản thanh lý hợp đồng `.docx`.
   - **In hàng loạt cả khóa (1 cú nhấp ở góc phải phía trên)**:
     - Bấm **`Hàng loạt HĐ (.ZIP)`**, **`Hàng loạt Phiếu thu`** hoặc **`Hàng loạt Thanh lý`** để tải về 1 file nén `.zip` chứa toàn bộ file Word của các học viên trong khóa (đánh số thứ tự `01_HoTen_CCCD.docx`).

> [!WARNING]
> **Cơ chế Khóa chống in trùng 2 lần (`Đã in`)**:
> - Mỗi học viên đã xuất file thành công sẽ hiện huy hiệu xanh **`✓ HĐ`**, **`✓ PT`**, **`✓ TL`** ở cột `Đã in`.
> - Nếu bấm in cá nhân lần thứ 2 cho cùng loại biểu mẫu, hệ thống sẽ chặn và báo: *"Học viên đã được in biểu mẫu này rồi"*. Khi bấm in hàng loạt `.ZIP`, hệ thống cũng tự động bỏ qua những người đã in trước đó để không tốn giấy in trùng.
> - **Cách xử lý khi cần sửa địa chỉ và in lại**: Bấm vào đường link **`Mở khóa in lại ↗`** ngay trên đầu bảng học viên (hoặc nhờ bộ phận Quản lý Sổ sách tại `/records/logbook?tab=logs`) để mở khóa cấp phép in lại cho học viên đó.

---

## IV. PHỐI HỢP LIÊN PHÒNG BAN & CHECKLIST HẰNG NGÀY

### 1. Phối hợp trên Zalo OA & Gửi ZNS Trúng tuyển (`/zalo-oa/*`)
- **Trực Hộp thư Tư vấn (`/zalo-oa/inbox`)**: Khi có chấm đỏ tin nhắn mới bên menu trái, vào phản hồi thắc mắc của học viên; dùng màn hình **`Tra cứu Học viên` (`/students`)** ở tab bên cạnh để kiểm tra tiến độ/lịch thi trả lời chính xác.
- **Gửi ZNS Thông báo Trúng tuyển (`/zalo-oa/admission-notice`)**: Sau khi khóa đã chốt danh sách học viên có đủ `SĐT` 10 số hợp lệ, chọn khóa để gửi tin nhắn Zalo ZNS chính thức thông báo trúng tuyển và lịch khai giảng tới điện thoại từng học viên.

### 2. Checklist kiểm tra trước khi bấm `Gửi duyệt` bàn giao Khóa sang Phòng Đào tạo
- [ ] Đã kiểm tra không còn học viên nào bị **trống số CCCD** hoặc CCCD thiếu chữ số (đủ 12 số).
- [ ] Đã nhập đủ **Số điện thoại 10 số** để hệ thống gửi được thông báo Zalo ZNS tự động.
- [ ] Với khóa **Ô tô**: Tất cả học viên đã được gán đúng vào khối **Xe — Giáo viên** (không để sót ở nhóm *"Hồ sơ chưa gán xe"*).
- [ ] Đã tích đúng trạng thái **`Đã thanh toán` (`TT`)** và **`Có Hợp đồng` (`HĐ`)** cho các hồ sơ đã thu tại Văn phòng để **Phòng Kế toán** đối soát công nợ & xuất Hoá đơn điện tử chính xác.

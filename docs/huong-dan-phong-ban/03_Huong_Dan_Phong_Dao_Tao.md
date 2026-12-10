# CẨM NANG HƯỚNG DẪN VẬN HÀNH CHI TIẾT — PHÒNG ĐÀO TẠO

**Hệ thống Quản trị Đào tạo & Sát hạch Lái xe Đại Phát — Tiến Thành**
- **Đối tượng áp dụng**: Trưởng phòng & Chuyên viên **Phòng Đào tạo** (`Role: Đào tạo`).
- **Vị trí trung tâm**: Phòng Đào tạo là **đơn vị chủ quản toàn bộ vòng đời khóa học, phương tiện, đội ngũ giáo viên và sổ sách chuyên môn** — từ lúc khởi tạo khóa, mở chỉ tiêu cho Tuyển sinh, nhận bàn giao khóa để đào tạo, làm Thẻ học viên, làm Giáo án/DAT, tạo mã VietQR lệ phí sát hạch cho tới khi chuyển học viên đủ điều kiện sang Khảo thí.

---

## I. TỔNG QUAN DANH MỤC CHỨC NĂNG & SƠ ĐỒ LUỒNG NGHIỆP VỤ PHÒNG ĐÀO TẠO

### 1. Sơ đồ luồng vận hành khép kín của Phòng Đào tạo

```mermaid
flowchart TD
    subgraph G1["GIAI ĐOẠN 1: CHUẨN BỊ NGUỒN LỰC & MỞ KHÓA"]
        R1["Cập nhật Đội ngũ Giáo viên (/teachers) & Phương tiện - DAT (/cars, /cars/dat)"]
        R2["Tạo Khóa Mới 3 Bước (/courses/create) -> Trạng thái: Chờ duyệt"]
        R3["Duyệt Chặng 1 (/courses/approval): Duyệt Xe + Duyệt GV -> Mở Đang tuyển sinh"]
        R1 --> R2 --> R3
    end

    subgraph G2["GIAI ĐOẠN 2: NHẬN BÀN GIAO TỪ TUYỂN SINH & QUẢN LÝ ĐÀO TẠO"]
        D1["Tuyển sinh nhập đủ HV & Gửi duyệt -> Đào tạo Duyệt Chặng 2 -> Đang đào tạo"]
        D2["Theo dõi Biểu đồ Gantt (/courses) & Điều chỉnh Phân công Xe/GV (/allocations)"]
        D3["In Thẻ Đào Tạo Ô tô A4 9 thẻ từ ảnh NAS (/courses/training-cards)"]
        D4["Làm Giáo án Mô tô/Ô tô, Bóc tách Phiên DAT Bài 7-12 & Lưu ZIP lên NAS (/lesson-plans/*)"]
        D5["Cập nhật 8 mục Tiến độ học viên (/students) & Cấp phép in lại Sổ sách (/records/logbook)"]
        D1 --> D2 --> D3 --> D4 --> D5
    end

    subgraph G3["GIAI ĐOẠN 3: BÀN GIAO KHẢO THÍ, VIETQR SÁT HẠCH & LƯU TRỮ"]
        H1["Ô tô đủ 8/8 mục (/students) -> Tự động đẩy sang Xét ĐK Tốt nghiệp (/exams/graduation)"]
        H2["Mô tô hoàn thiện 3 hồ sơ -> Kéo thẳng sang Xét ĐK Sát hạch (/exams/testing)"]
        H3["Tạo mã QR Lệ phí Sát hạch & Xuất PDF/ZIP theo Đầu mối Giáo viên (/courses/qr-generator)"]
        H4["Bàn giao hồ sơ gốc Giáo viên & Xe sang Văn thư Lưu trữ (/teachers/handover, /cars/handover)"]
        D5 --> H1
        D5 --> H2
        H2 --> H3
        R1 -. "Hồ sơ pháp lý" .-> H4
    end

    R3 -- "Mở cổng cho Tuyển sinh nhập HS" --> D1
```

### 2. Danh mục 15 màn hình chuyên trách trong khu vực `Phòng Đào tạo` & `Bàn làm việc chung`

| Nhóm chức năng | Tên màn hình trên Menu | Đường dẫn URL | Chức năng cốt lõi |
| :--- | :--- | :--- | :--- |
| **Bàn làm việc chung** | `Tổng quan` / `Lịch biểu` | `/`, `/calendar` | Theo dõi lưu lượng đào tạo (trần 1000 HV Ô tô), sửa nhanh ngày khóa |
| **Bàn làm việc chung** | `Tra cứu Học viên` | `/students` | **Toàn quyền chỉnh sửa** 8 môn Ô tô, 3 hồ sơ Mô tô, Upload Khóa, HĐ & GPLX |
| **Quản lý Khóa học** | `Tạo khóa mới` | `/courses/create` | Mở khóa Ô tô / Mô tô theo cơ sở, tự tính định mức Xe & Giáo viên |
| **Quản lý Khóa học** | `Khóa chờ duyệt` | `/courses/approval` | Phê duyệt 2 chặng: *Chặng 1 Mở tuyển sinh* & *Chặng 2 Chốt vào Đào tạo* |
| **Quản lý Khóa học** | `Tiến độ đào tạo` | `/courses`, `/courses/[id]` | Biểu đồ Gantt theo từng ngày trong tháng, sửa lịch trình LT/SH/Cabin/DAT |
| **Quản lý Khóa học** | `Phân công Xe & GV` | `/allocations` | Thêm/gỡ Xe tập lái & Giáo viên trống theo đúng cơ sở của khóa |
| **Quản lý Khóa học** | `Tạo Thẻ Đào Tạo` | `/courses/training-cards` | Tự quét ảnh `.jp2` từ NAS đổi sang `.jpg`, ghép XML BC1, in A4 9 thẻ Ô tô |
| **Quản lý Khóa học** | `Tạo mã QR` | `/courses/qr-generator` | Ghép DS Lệ phí + DS Giáo viên + Word VietQR, kiểm định CCCD & xuất PDF/ZIP |
| **Đội ngũ Giáo viên** | `Danh sách Giáo viên` | `/teachers` | Quản lý hồ sơ chuyên môn, bằng cấp NVSP/GVTH & cảnh báo hạn GPLX ≤ 3 tháng |
| **Đội ngũ Giáo viên** | `Bàn giao Giáo viên` | `/teachers/handover` | Checklist thu 5 loại hồ sơ gốc GV bàn giao sang Nhân sự / Văn thư |
| **Phương tiện & DAT** | `Danh sách Phương tiện` | `/cars` | Quản lý xe tập lái, chủ xe, IMEI & cảnh báo hạn GPTL / Phí DAT ≤ 30 ngày |
| **Phương tiện & DAT** | `Thiết bị DAT` | `/cars/dat` | Sổ theo dõi ngày bàn giao & số lượng thiết bị DAT cho Giáo viên / Chủ xe |
| **Phương tiện & DAT** | `Bàn giao Phương tiện` | `/cars/handover` | Checklist thu 4 giấy tờ pháp lý xe tập lái bàn giao Nhân sự đăng ký MST |
| **Giáo án & Sổ lên lớp** | `Giáo án Mô tô` | `/lesson-plans/moto` | Tự sinh thời khóa biểu A1 (2 ngày) / A (10 ngày) né Chủ Nhật, xuất ZIP lưu NAS |
| **Giáo án & Sổ lên lớp** | `Giáo án Ô tô` | `/lesson-plans/oto` | Bóc tách tự động file `.csv/.pdf` phiên DAT vào Bài 7→12, xuất ZIP lưu NAS |
| **Giáo án & Sổ lên lớp** | `Sổ sách Đào tạo` | `/records/logbook` | Kiểm tra tiến độ QĐ/Giáo án/Hợp đồng từng khóa & mở khóa cấp phép in lại |

*(Ngoài khu vực Phòng Đào tạo, vai trò `Đào tạo` còn được cấp quyền phối hợp toàn diện trên các khu vực Tuyển sinh, Khảo thí - Sát hạch, Văn thư Lưu trữ và Hỗ trợ Kỹ thuật Zalo OA).*

---

## II. HƯỚNG DẪN CHI TIẾT NHÓM 1: QUẢN LÝ KHÓA HỌC

### Chức năng 1: Tạo Khóa Đào Tạo Mới (`/courses/create`)

#### 1. Mục đích & Quy tắc định mức tự động
Khởi tạo khóa đào tạo mới cho cơ sở **`Đại Phát`** hoặc **`Tiến Thành`**, tự động kiểm soát trần lưu lượng đang học và tính số lượng Xe / Giáo viên bắt buộc:
- **Trần lưu lượng đang đào tạo**:
  - Khóa **Ô tô**: Tối đa **`1.000 HV`** mỗi cơ sở (chỉ tính các khóa đã tới ngày Khai giảng và chưa qua ngày Bế giảng).
  - Khóa **Mô tô Hạng A1**: Khai giảng thực tế **`200 HV`** (Sân Chi 20 xe).
  - Khóa **Mô tô Hạng A**: Khai giảng thực tế **`300 HV`** (Sân Đành + Sân Chi 49 xe).
- **Định mức Xe & Giáo viên tự động (Khóa Ô tô)**:
  - Hạng `B-SS`, `B-TD`: **`5 học viên / 1 xe & 1 GV`** (`Số xe = làm tròn lên(Lưu lượng / 5)`).
  - Hạng `C1`, `C`, `D2`, `D`: **`8 học viên / 1 xe & 1 GV`** (`Số xe = làm tròn lên(Lưu lượng / 8)`).
  - Hạng `A1`, `A` (Mô tô): **Không cần gán xe** (bỏ qua Bước 2), gán Giáo viên là **tùy chọn**.

#### 2. Quy trình thao tác 3 bước
1. **Bước 1 — Thông tin Khóa Đào tạo**:
   - Ở góc trên bên phải, chọn **`Trung tâm:`** (`Đại Phát` hoặc `Tiến Thành`). *(Lưu ý: Đổi Trung tâm hoặc Hạng sẽ reset danh sách Xe/GV đã chọn để không bao giờ lấy nhầm xe của cơ sở kia)*.
   - Bấm công tắc chọn **`Khóa Ô tô`** hoặc **`Khóa Mô tô (A1, A)`**.
   - Điền các trường:
     - `Mã Khóa *` (ví dụ `79106K26B0106` hoặc mã nội bộ `B01_K26` — hệ thống chặn tuyệt đối nếu trùng mã khóa đã có).
     - `Tên Khóa *` (ví dụ `B01_K06`).
     - `Hạng` (`B-SS`, `B-TD`, `C1`, `C`, `D2`, `D` hoặc `A1`, `A`).
     - `Lưu lượng (Số HV) *`: Ngay khi gõ số, dòng bên dưới báo ngay `Yêu cầu chọn: X Xe & X GV`.
     - `Ngày Khai giảng`, `Ngày Bế giảng`, `Ngày Tốt nghiệp dự kiến`, `Ngày Sát hạch dự kiến`.
     - Khung **Lịch trình chi tiết**: Điền ngày Bắt đầu & Kết thúc cho `Lý thuyết`, `Sa hình`, và (với Ô tô) `Cabin`, `DAT`.
   - Bấm **`Tiếp tục (Chọn Xe)`** (hoặc **`Tiếp tục (Bước GV / Mở khóa)`** nếu là Mô tô).
2. **Bước 2 — Phân bổ Phương tiện *(Chỉ Khóa Ô tô)***:
   - Bấm nút tiện ích **`Chọn nhanh đủ X xe`** (hệ thống tự ưu tiên chọn các xe đúng hạng đang rảnh, chưa đứng khóa nào khác).
   - Nếu khóa hạng `B-SS` hoặc `C1` cần ghép thêm xe số tự động để dạy bài thực hành tự động: bấm nút **`Chọn thêm xe B-STD`** -> tích chọn biển số -> bấm **`Xong`**.
   - Quan sát cột phải **`Chỉ tiêu Tuyển sinh`**: Hệ thống tự nhân số xe của từng Chủ xe với định mức để báo trước hạn ngạch nhận hồ sơ theo từng đầu mối chủ xe.
   - Bấm **`Tiếp tục (Chọn GV)`**.
3. **Bước 3 — Phân bổ Giáo viên & Mở khóa**:
   - Bấm **`Chọn nhanh đủ X GV`** (hoặc tìm tên giáo viên tích thủ công; các giáo viên đang đứng khóa khác sẽ hiện cảnh báo đỏ `Đang bận: {Tên khóa}`).
   - Bấm nút **`Mở Khóa`**. Khóa mới được tạo với trạng thái **`Chờ duyệt`** và tự động chuyển màn hình sang `/courses/approval`.

---

### Chức năng 2: Phê Duyệt Khóa Học 2 Chặng (`/courses/approval`)

Đây là **"van kiểm soát chất lượng"** giữa Phòng Đào tạo và Bộ phận Tuyển sinh, hoạt động theo đúng 2 chặng:

#### Chặng 1 — Duyệt Mở Tuyển Sinh (Khi khóa mới tạo, Sĩ số = `0 HV`)
1. Tại `/courses/approval`, lọc tab cơ sở (`Tất cả` / `Đại Phát` / `Tiến Thành`).
2. **Với Khóa Mô tô**: Cột tiến độ báo `✓ Mô tô (Sẵn sàng mở khóa)` -> bấm thẳng nút **`Duyệt mở tuyển sinh`** trên dòng khóa.
3. **Với Khóa Ô tô**:
   - Bấm nút **`Chi tiết Duyệt`** ở cuối dòng khóa.
   - Kiểm tra bảng **Danh sách Xe** (Hạn Đăng kiểm, Hạn GPTL, Hạn phí DAT) -> bấm nút **`Duyệt Xe`**.
   - Kiểm tra bảng **Danh sách Giáo viên** (Hạng GVTH, Hạn GPLX) -> bấm nút **`Duyệt GV`**.
   - Bấm nút chính **`DUYỆT MỞ TUYỂN SINH`**.
4. **Kết quả**: Khóa chuyển sang **`Đang tuyển sinh`** và lập tức mở cổng nhận hồ sơ trên màn hình của Bộ phận Tuyển sinh (`/admissions/oto`, `/admissions/moto`) với đúng các khối Xe — Giáo viên vừa duyệt!

#### Chặng 2 — Duyệt Chốt Hồ Sơ Chuyển Vào Đào Tạo (Sau khi Tuyển sinh bấm `Gửi Duyệt`, Sĩ số `> 0 HV`)
1. Khi Tuyển sinh nhập xong học viên và bấm `Gửi Duyệt`, khóa xuất hiện lại tại `/courses/approval` kèm nhãn `📋 Chờ duyệt HS (N)`.
2. Bấm **`Chi tiết Duyệt`** để rà soát bảng `Danh sách Học viên trong khóa` (các ô thiếu CCCD hoặc SĐT sẽ hiện dấu `-` để phát hiện ngay).
3. Bấm **`Duyệt Hồ sơ`** (tùy chọn) rồi bấm **`DUYỆT VÀO ĐÀO TẠO`** (hoặc bấm nhanh `Duyệt vào Đào tạo` ngoài bảng).
4. **Kết quả bàn giao**:
   - Khóa chính thức chuyển sang **`Đang đào tạo`** (`DuyetHoSo = 1`).
   - **Khóa cứng quyền Thêm / Sửa / Xóa của Tuyển sinh** và khóa cứng 4 trường định danh đối với Kế toán. Từ thời điểm này, **chỉ Phòng Đào tạo và Admin** mới có quyền sửa thông tin định danh học viên của khóa.
   - Nếu trong khóa vẫn còn học viên thiếu số CCCD, hệ thống tự bắn cảnh báo lên **Chuông thông báo** nhắc thu bổ sung trước kỳ thi.
*(Mẹo: Bấm nút **`Đã duyệt`** ở góc trên bên phải để xem nhanh toàn bộ danh sách khóa Ô tô & Mô tô đang tuyển sinh / đang đào tạo).*

---

### Chức năng 3: Tiến Độ Đào Tạo Biểu Đồ Gantt (`/courses`) & Chi Tiết Khóa (`/courses/[id]`)

1. **Cách đọc và điều hành Biểu đồ Gantt (`/courses`)**:
   - Chọn hệ **`Ô tô`** hoặc **`Mô tô`**, chọn cơ sở **`Đại Phát`** hoặc **`Tiến Thành`**.
   - Dùng bộ điều hướng tháng **`< Tháng M/YYYY >`** hoặc bấm **`Hôm nay`** (bảng tự động cuộn ngang tới đúng cột ngày hôm nay có đường kẻ dọc màu đỏ).
   - Màu sắc tiến độ từng ngày: **Xanh lá** = *Lý thuyết*, **Vàng** = *Sa hình*, **Cam** = *Cabin*, **Xanh dương** = *Chạy DAT*, **Xám** = *Đã bế giảng* (hệ thống tự ẩn khóa đã bế giảng quá 2 tháng cho gọn bảng; muốn tra cứu khóa cũ hơn chỉ cần tích ô **`Đã bế giảng`**).
2. **Chỉnh sửa lịch ngày khóa học (`Sửa ngày`)**:
   - Bấm nút **`Sửa ngày`** ngay dưới tên khóa trên bảng Gantt (hoặc vào `/courses/[id]` bấm **`Chỉnh sửa Ngày & Khóa`**).
   - Cập nhật Mã/Tên khóa, Lưu lượng, Trạng thái quản lý, Ngày Khai giảng / Bế giảng / Tốt nghiệp / Sát hạch và ngày Bắt đầu — Kết thúc của 4 giai đoạn học -> bấm **`Lưu Chỉnh Sửa Ngày`**. Mọi thay đổi tự động cập nhật đồng bộ ra cả `Tổng quan (/)` và `Lịch biểu (/calendar)`.

---

### Chức năng 4: Phân Công Xe & Giáo Viên (`/allocations`)

1. Chọn cơ sở (`Tất cả` / `Đại Phát` / `Tiến Thành`) và chọn khóa học tại dropdown **`-- Chọn một khóa học --`**.
2. **Cột trái (`Xe Được Phân Công`)**: Bấm **`+ Thêm Xe`** -> tìm biển số trong danh sách **xe trống cùng cơ sở** -> bấm **`Thêm`** -> `Đóng`. Muốn rút xe ra khỏi khóa thì bấm biểu tượng thùng rác đỏ cạnh xe đó.
3. **Cột phải (`Giáo viên Phân Công`)**: Bấm **`+ Thêm GV`** -> chọn giáo viên trống cùng cơ sở -> bấm **`Thêm`** -> `Đóng`.
4. Bấm nút **`Lưu Phân Công`** ở góc phải trên để áp dụng ngay lập tức.

---

### Chức năng 5: Cập Nhật Tiến Độ 8 Môn & Quản Lý Học Viên (`/students`)

Trên màn hình `Bàn làm việc chung → Tra cứu Học viên (/students)`, tài khoản **Phòng Đào tạo** có **đầy đủ quyền chỉnh sửa chuyên môn**:
1. **Với Học viên Ô tô (`Hạng B`, `Hạng B01`, `Hạng C1`)**:
   - **Cách 1 — Tick nhanh trên bảng**: Bấm nút dấu **`✓`** cạnh nút `Quản lý X/8` để đánh dấu hoàn thành nhanh cả 8/8 mục, hoặc bấm **`Quản lý X/8`** để tick từng môn lẻ (*Kiểm tra Xăng dầu, Pháp luật, Kỹ thuật, Đạo đức, Cấu tạo, Mô phỏng, Cabin, DAT*).
   - **Cách 2 — Upload chứng từ hàng loạt cả khóa (`Upload Khóa`)**:
     - Chọn Hạng -> Chọn **1 Khóa cụ thể** -> nút **`Upload Khóa`** sẽ xuất hiện ở góc phải thanh lọc.
     - Chọn toàn bộ tệp PDF/Ảnh chứng từ của học viên trong khóa theo đúng quy tắc đặt tên **`{12_số_CCCD}_{MãMôn}.pdf`** (trong đó Mã môn gồm: `_X` = Xăng dầu, `_PL` = Pháp luật, `_KT` = Kỹ thuật, `_DD` = Đạo đức, `_CT` = Cấu tạo, `_MP` = Mô phỏng, `_CB` = Cabin, `_D` = DAT; ví dụ: `079203004567_D.pdf`). Hệ thống tự động gắn file vào đúng học viên và tự bật dấu tick môn đó!
   - Nhập/cập nhật trực tiếp trên dòng các cột: `Số HĐ`, `Ngày ký HĐ`, `Số TLHĐ`, `Ngày ký TLHĐ`, `Ngày Tốt Nghiệp`, `Ngày Sát Hạch`, `Số hiệu GPLX`, `Số vào sổ`, `Số QĐ cấp`.
   - **Tự động bàn giao sang Tốt nghiệp**: Ngay giây phút học viên Ô tô đạt đủ **`8/8` mục**, hệ thống tự động đẩy hồ sơ học viên đó sang CSDL Khảo thí (`graduation_students`) để sẵn sàng xét dự thi Tốt nghiệp!
2. **Với Học viên Mô tô (`Hạng A1`, `Hạng A`)**:
   - Tick kiểm tra đủ 3 cột hồ sơ: **`Hợp đồng`**, **`Quyết định`**, **`Giáo án`** -> Cột Trạng thái bật huy hiệu xanh **`Hoàn thiện`**, mở khóa cột kết quả **`Sát hạch`** và cho phép Khảo thí kéo khóa Mô tô sang dự thi Sát hạch.

---

### Chức năng 6: Tạo Thẻ Đào Tạo Học Viên Ô Tô — In A4 9 Thẻ (`/courses/training-cards`)

> [!NOTE]
> Chức năng này **chỉ áp dụng cho các khóa Ô tô** (`B01/B-TD, B/B-SS, C1, C, D2, D`) theo quy chuẩn phù hiệu học viên tập lái xe Ô tô (TT 14/2025/TT-BXD); hệ thống tự động ẩn và chặn khóa Mô tô.

#### Quy trình thao tác từng bước
1. **Bước 1 — Chọn khóa Ô tô**:
   - Tại cột trái `1. Chọn Khóa Ô Tô Cần Tạo Thẻ`, chọn tab **`Khóa Ô tô`** (hoặc `Thư mục Ô tô NAS`), lọc Trung tâm/Hạng và bấm vào khóa cần in thẻ (các khóa đã có thư mục ảnh trên NAS sẽ hiện huy hiệu xanh **`Có ảnh NAS`**).
   - Hệ thống tự động đọc thư mục `GPLX_DATA/GPLX_ANH/CSDT/ANH_CM/{Mã_Khóa}` trên ổ NAS, tự động giải mã ảnh chuẩn Sở **`.jp2` sang `.jpg` sắc nét** và tự tìm file XML BC1 trên NAS để ghép Họ tên học viên.
2. **Bước 2 — Xử lý nếu khóa mới chưa ghép được Họ tên hoặc thiếu ảnh lẻ**:
   - Nếu trên thẻ hiện mã đăng ký `79106-...` màu hồng (do chưa đẩy BC1 lên NAS): Bấm nút **`Nạp File Học Viên`** (chọn file `.xls/.xlsx` kết xuất từ FPT) **hoặc** bấm **`Nạp XML BC1`** (chọn file `.xml`). *Chỉ cần nạp 1 lần duy nhất, hệ thống lưu đồng bộ vào SQL Server cho mọi máy khác cùng in!*
   - Nếu muốn sửa cách ngắt dòng Họ tên dài: **Bấm thẳng chuột vào tên học viên ngay trên hình thẻ xem trước** -> gõ sửa -> click ra ngoài để tự lưu.
   - Nếu học viên thiếu ảnh hoặc cần đổi ảnh 3×4 đẹp hơn: Bấm nút **`Tải ảnh bù`** ở bảng dưới (hoặc **bấm thẳng vào khung ảnh 3×4 trên thẻ**) để chọn ảnh từ máy tính.
3. **Bước 3 — Chọn quy cách vỏ thẻ & In chuẩn A4 (3×3 = 9 thẻ/tờ)**:
   - Chọn `Kích thước chuẩn mỗi thẻ`: Mặc định **`Vừa khít vỏ thẻ đeo Đại Phát (93.5 × 59.5 mm • Ảnh chuẩn 3×4 cm)`**, `A4 Khổ Ngang`, `Rãnh cắt: 3 mm`, `Nền xanh Trung tâm` (hoặc `Nền trắng Phụ lục XX`).
   - Tích chọn tất cả hoặc tích lẻ các học viên cần in bù ở bảng cuối trang.
   - Bấm nút **`In / Xuất PDF A4 (X thẻ • Y trang)`** -> Trong hộp thoại in của trình duyệt, đặt **`Scale (Tỷ lệ) = 100%`**, **`Margins (Lề) = Default / None`** để kích thước thẻ in ra khớp tuyệt đối từng milimet với vỏ nhựa đeo thẻ!

---

### Chức năng 7: Tạo Mã QR — Hồ Sơ Sát Hạch & Mã VietQR Theo Giáo Viên (`/courses/qr-generator`)

Công cụ ghép tự động danh sách lệ phí sát hạch với đầu mối Giáo viên và giải mã hàng loạt ảnh VietQR từ file Word của CSGT để xuất phiếu thu phí PDF A4 Ngang gửi từng Giáo viên.

#### Quy trình 2 bước chi tiết
1. **BƯỚC 1 — Nhập File & Kiểm Định Tự Động**:
   - Kéo thả hoặc bấm chọn bộ tệp của kỳ sát hạch vào 3 ô:
     - **`1. DS Đầu Vào (Lệ phí)`** *(Bắt buộc — `.xlsx / .xls / .csv` có cột CCCD, Thành tiền/Lệ phí, Ngày thi)*.
     - **`2. DS Sát Hạch (Giáo viên / SĐT)`** *(Bắt buộc — `.xlsx / .xls / .csv` có cột CCCD, Giáo viên/Đầu mối, SĐT)*. *(Nếu lỡ chọn ngược vị trí File 1 và File 2, hệ thống tự động nhận diện và đảo lại chuẩn 100%)*.
     - **`3. File Word (Ảnh Mã VietQR)`** *(Tùy chọn — chọn 1 hoặc nhiều file `.docx` / `.zip` chứa mã VietQR; có thể nạp ngay hoặc nạp bổ sung ở Bước 2)*.
   - Bấm nút **`1. Đọc Dữ Liệu & Kiểm Định`**:
     - Hệ thống tự chọn đúng Sheet theo ngày trên tên file, tự bù số `0` đầu cho CCCD bị Excel cắt, giải mã toàn bộ ảnh QR qua 3 tầng xử lý ảnh và bóc tách chuẩn EMVCo (**Nội dung thu** `Thi Luật / Thi Hình / Thi Đường / Cấp GPLX` từ Tag 62 và **Tiền quét QR** từ Tag 54).
     - Bấm vào 4 thẻ KPI (`Tổng hồ sơ`, `Đầy đủ (GV + QR)`, `Thiếu Giáo viên`, `Thiếu / Lỗi QR`) để lọc kiểm tra ngay các dòng thiếu thông tin.
   - Bấm nút xanh lá **`2. Đồng Bộ Vào CSDL & Sang Bước 2`** để lưu lên SQL Server VPS (`DP_SH_System.dbo.qr_fee_students`) và chuyển sang Bước 2. *(Trường hợp chỉ muốn xuất nhanh không lưu CSDL thì bấm `Chuyển nhanh sang Bước 2`)*.
2. **BƯỚC 2 — Thống Kê Đầu Mối, Kiểm Tra QR & Xuất PDF / ZIP / Link Zalo**:
   - Chọn **`Kỳ sát hạch:`** (ví dụ `23/11/2026 (Moto)` hoặc `04/12/2026 (Oto)`). Nếu lúc nãy chưa nạp file Word QR hoặc có thêm file Word môn khác, bấm nút cam **`Nạp bổ sung ảnh QR từ Word vào CSDL`**.
   - **Kiểm định an toàn tuyệt đối**: Bấm nút **`Kiểm tra QR`** -> Hệ thống quét kiểm tra toàn bộ học viên đang tích xem chuỗi EMVCo VietQR có hợp lệ và **nhúng khớp 100% số CCCD** của chính học viên đó không (chặn hoàn toàn rủi ro nhầm QR tiền của người này sang người khác).
   - Nếu học viên nào hoãn thi hoặc đã nộp riêng không cần đưa vào phiếu thu của Giáo viên: Tích chọn dòng đó và bấm **`Bỏ qua`** (muốn đưa lại thì bấm **`Khôi phục`**).
   - **Xem nhanh & Quét thử QR**: Bấm vào bất kỳ dòng học viên nào trên bảng để xem hình mã VietQR thật bên dưới (bấm vào ảnh QR để phóng to quét thử bằng App Ngân hàng, xem rõ lời nhắn chuyển khoản gốc).
   - **4 Chế độ Xuất file & Chia sẻ**:
     1. **`Xuất tất cả PDF theo Giáo viên (.ZIP)`** *(Nút tím trên cùng)*: Chỉ 1 cú nhấp, hệ thống tự động tách riêng mỗi Giáo viên 1 file `DanhSach_{Ten_GV}.pdf` chuẩn A4 Ngang (tự loại bỏ học viên `Bỏ qua`) và tải về 1 file nén `.zip` duy nhất!
     2. **`In PDF DS Chọn` / `Tải PDF`**: Lọc 1 Giáo viên ở cột bên trái -> mở xem/in trực tiếp hoặc tải file PDF A4 Ngang của riêng Giáo viên đó (trên tiêu đề PDF tự cộng sẵn **Tổng tiền quét QR đợt này**).
     3. **`Link Chia Sẻ`**: Tạo đường dẫn công khai `/share/qr/{token}` -> bấm **`Copy Link`** gửi thẳng qua Zalo cho Giáo viên mở xem/tải PDF trên điện thoại mà không cần đăng nhập!
     4. **`Xuất Excel`**: Xuất bảng Excel 11 cột (giữ nguyên số `0` đầu của CCCD và chuỗi VietQR gốc).

---

## III. HƯỚNG DẪN CHI TIẾT NHÓM 2: ĐỘI NGŨ GIÁO VIÊN & PHƯƠNG TIỆN — DAT

### 1. Quản lý Danh sách Giáo viên (`/teachers`) & Bàn giao Giáo viên (`/teachers/handover`)
- **Tại `/teachers`**:
  - Chuyển giữa 3 tab cơ sở: **`Đại Phát`** | **`Tiến Thành`** | **`Đã thanh lý`** (giáo viên nghỉ việc chuyển vào `Đã thanh lý` để giữ lịch sử khóa cũ mà không hiện khi phân công khóa mới).
  - Theo dõi định kỳ 2 chip cảnh báo: **`Sắp hết hạn`** (hạn GPLX còn **≤ 3 tháng**) và **`Hết hạn`** (đồng bộ trực tiếp lên Chuông thông báo hệ thống).
  - Bấm **`+ Thêm giáo viên`** (hoặc nút bút chì sửa): Điền đủ Tab `1. THÔNG TIN CƠ BẢN` và Tab `2. CHUYÊN MÔN & BẰNG CẤP` (`Hạng GPLX`, `Ngày hết hạn GPLX`, `Hạng GVTH`, `Bậc NVSP`) -> **`Lưu thay đổi`**.
- **Tại `/teachers/handover` (Bàn giao hồ sơ gốc GV sang Văn thư Lưu trữ)**:
  - Khi thu đủ hồ sơ giấy của Giáo viên, tích trực tiếp vào 5 cột trên dòng: `CCCD`, `GPLX(ĐT)`, `Bằng TN`, `NVSP`, `GVTH` (tự động lưu ngay khi tích).
  - Chuyển dropdown `Trạng thái Bàn giao` sang **`Đã bàn giao`**. Khi Bộ phận Lưu trữ scan đủ 9 tệp chứng chỉ lên `/archive?tab=teachers` và bấm xác nhận, dòng giáo viên sẽ bật xanh **`✓ Đã XN`**.

### 2. Quản lý Phương tiện (`/cars`), Thiết bị DAT (`/cars/dat`) & Bàn giao Phương tiện (`/cars/handover`)
- **Tại `/cars`**:
  - Dùng chip **`Sắp hết hạn`** (cảnh báo trước **30 ngày**) và **`Hết hạn`** để kiểm soát đồng thời **Hạn Giấy phép xe tập lái (`Giấy PTL`)** và **Hạn Phí duy trì DAT (`Phí ĐAT`)**. *(Nếu xe không gắn DAT, ghi chữ `"Không lắp"` để hệ thống không báo quá hạn)*.
  - Khi thêm/sửa xe (`+ Thêm xe`), bắt buộc chọn đúng trường **`Hạng đào tạo`** (`B-TD`, `B-SS`, `C1`, `C`, `D2`, `D`) ở Tab 2 để hệ thống gợi ý đúng hạng khi mở khóa và phân công xe!
- **Tại `/cars/dat`**:
  - Bấm **`+ Thêm lịch nhận`** mỗi khi cấp/nhận thiết bị DAT cho Chủ xe / Giáo viên (ghi rõ Ngày nhận, Số lượng, Người nhận, Số Seri/IMEI & Biển số lắp đặt). Lịch này tự động hiển thị trên `Lịch biểu (/calendar)`.
- **Tại `/cars/handover`**:
  - Tích đủ 4 giấy tờ pháp lý xe do Đào tạo thu (`CCCD` chủ xe, `Cà vẹt/Thế chấp`, giấy đi đường `Ngân hàng`, sổ `Đăng kiểm`), sau đó đổi trạng thái sang **`Đã bàn giao`** để Nhân sự/Lưu trữ scan lưu kho và đăng ký Mã số thuế xe hợp đồng (`✓ Đã ĐK`).

---

## IV. HƯỚNG DẪN CHI TIẾT NHÓM 3: GIÁO ÁN, PHIÊN DAT & SỔ SÁCH ĐÀO TẠO

### 1. Giáo án & Sổ lên lớp Mô tô (`/lesson-plans/moto`)
1. Lọc hạng (`Hạng A1` hoặc `Hạng A`) -> chọn khóa học tại `-- Chọn khóa --`.
2. Chọn `GV Lý thuyết` (có ô tích lọc riêng `GV A`), `GV Thực hành`, kiểm tra ngày Khai giảng / Bế giảng / Thi dự kiến.
3. Mở tab **`Thời khóa biểu`** kiểm tra lịch buổi học tự sinh (tự động né ngày Chủ Nhật: **A1 = 2 ngày** gồm 1 LT + 1 TH; **A = 10 ngày** gồm 2 LT + 8 TH).
4. Bấm nút đen **`Trọn bộ ZIP`**: Hệ thống tải về gói `{MaKhoa}.zip` gồm đủ 3 file (*Giáo án Word + Bìa Word + Sổ lên lớp Excel*), đồng thời **tự động lưu bản sao lên ổ NAS** (`Luu_Tru_Giao_an/Giao_an_Moto/...`) và đánh dấu hoàn thành bên Sổ sách khóa học!

### 2. Giáo án, Sổ theo dõi & Bóc tách Phiên DAT Ô tô (`/lesson-plans/oto`)
1. Chọn khóa Ô tô -> Kiểm tra `Mẫu Giáo án Word`, `Mẫu Sổ theo dõi Excel`, chọn `Giáo viên phụ trách`, `Biển số xe tập lái`.
2. Kiểm tra/chỉnh ngày Bắt đầu — Kết thúc của 3 chặng (`1. Lý thuyết`, `2. Sa hình`, `3. Đường trường DAT`) -> bấm **`Lưu 3 chặng`** nếu có thay đổi.
3. **Nạp & Bóc tách dữ liệu hành trình DAT vào Bài 7 → Bài 12**:
   - Bấm nút **`Tải DAT hàng loạt`** -> chọn cùng lúc toàn bộ các file `.csv` hoặc `.pdf` xuất từ hệ thống DAT của các học viên trong khóa.
   - Hệ thống tự động ghép file vào đúng học viên theo CCCD/Họ tên trên tên file (hoặc tự đọc nội dung bên trong PDF để tìm CCCD!), tự động phân loại phiên ban đêm vào **Bài 10**, phiên số tự động vào **Bài 12**, và rải đều các phiên thường vào **Bài 7, 8, 9, 11** (tối đa 5 phiên/bài), đồng thời tự đánh dấu hoàn thành môn `DT_DAT` cho học viên!
   - Có thể bấm **`Chi tiết DAT`** trên từng học viên để kiểm tra hoặc sửa tay Ngày / Giờ / Km của từng phiên rồi bấm **`Lưu phiên DAT`**.
4. Bấm **`Trọn bộ ZIP`** để xuất cả *Giáo án Word* + *Sổ theo dõi Excel (đã điền sẵn toàn bộ bảng phiên DAT)* và tự động backup lên ổ NAS (`Luu_Tru_Giao_an/Giao_an_Oto/...`).

### 3. Sổ sách Đào tạo & Cấp phép In lại Hợp đồng (`/records/logbook`)
- **Tab 1 (`Tiến độ Sổ sách theo Khóa`)**: Rà soát nhanh từng khóa đã đủ 3 trụ cột chưa: `Quyết định khóa (5/5 file)`, `Giáo án & Sổ (✓ Đã lưu NAS)`, `Hợp đồng ĐT (X/Y HV)`. Bấm các nút mở nhanh cuối dòng để nhảy thẳng sang trang xử lý mục còn thiếu, hoặc bấm **`Theo dõi Đầy Đủ 6 Nhóm Sổ Sách & BC →`** (`/courses/records-tracking`).
- **Tab 2 (`Nhật ký In ấn & Cấp phép In lại`)**: Khi bộ phận Tuyển sinh báo cần in lại Hợp đồng / Phiếu thu / Thanh lý cho học viên (do kẹt giấy hoặc vừa cập nhật lại địa chỉ/CCCD), tìm học viên tại đây -> bấm **`Cho in lại`** -> nhập mật khẩu tài khoản Đào tạo của bạn để xác nhận mở khóa in.

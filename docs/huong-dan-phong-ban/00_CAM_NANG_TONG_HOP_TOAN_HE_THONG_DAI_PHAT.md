# CẨM NANG TỔNG HỢP VẬN HÀNH TOÀN HỆ THỐNG ĐÀO TẠO & SÁT HẠCH LÁI XE ĐẠI PHÁT — TIẾN THÀNH

**TÀI LIỆU TỔNG HỢP ĐẦY ĐỦ (MASTER HANDBOOK — TRỌN BỘ 8 PHÒNG BAN & ĐƯỜNG ỐNG LIÊN THÔNG)**
- **Phạm vi tài liệu**: Bao gồm **Kiến trúc tổng thể & Sơ đồ đường ống liên phòng ban toàn Trung tâm**, **Ma trận phân quyền 8 nhóm vai trò**, **Hướng dẫn Bàn làm việc chung**, cùng **100% nội dung hướng dẫn chi tiết từng chức năng, từng luồng nghiệp vụ, từng nút bấm và biểu mẫu** của cả **8 Phòng ban / Bộ phận** trên hệ thống Web Quản trị Đại Phát.
- **Hai cơ sở quản lý đồng bộ**: **Trung tâm Đại Phát** & **Trung tâm Tiến Thành**.

---

## MỞ ĐẦU: KIẾN TRÚC TỔNG THỂ, LUỒNG LIÊN PHÒNG BAN & MỤC LỤC HỆ THỐNG

### 1. Kiến trúc 8 Khu vực Nghiệp vụ & Cơ sở dữ liệu Liên thông
Hệ thống Web Quản trị Đào tạo & Sát hạch Lái xe Đại Phát được tổ chức thành **8 khu vực chức năng gọn gàng trên Thanh điều hướng bên trái (Sidebar)**, vận hành trên kiến trúc dữ liệu kép tự động đồng bộ hai chiều:
1. **CSDL Đào tạo – Tuyển sinh – Kế toán gốc (`dp_system`)**: Quản lý khóa học (`App_Khoa`), hồ sơ học viên 360° & 8 môn đào tạo (`App_HocVien_V2`), đội ngũ giáo viên, phương tiện & thiết bị DAT, hoá đơn điện tử, định mức học phí, tài khoản nhân sự, bảo mật OTP thiết bị và hệ thống Zalo OA / AI / ZNS.
2. **CSDL Khảo thí – Sát hạch – Check-in – Cấp bằng (`DP_SH_System`)**: Quản lý lịch thi `TN / SH / KT_XE / TAP_XE`, quy trình 6 bước Tốt nghiệp Ô tô, quy trình 7 bước Sát hạch Ô tô & Mô tô, kho ảnh 3x4 độc lập theo CCCD, giải mã & nội suy mã VietQR lệ phí Sở, Check-in Sát hạch thời gian thực (`SQL Realtime SSE < 10ms`), KQSH, cấp bằng GPLX PET và Kho tủ hồ sơ Vắng/Rớt.
3. **Lưu trữ Kép (`VPS Cache + Synology NAS SFTP`)**: Mọi văn bản quyết định, báo cáo `BC1 / TN / BC2 / SH`, giáo án `.zip`, hồ sơ scan Giáo viên & Phương tiện đều được lưu đệm tốc độ cao trên máy chủ Web đồng thời truyền SFTP tự động về ổ đĩa mạng **Synology NAS (`/Web_DaoTao_Files` & `/Backup_Server_D`)**.

### 2. Sơ đồ Đường ống Vận hành Tổng thể Liên Phòng Ban (Từ Mở khóa đến Trả bằng GPLX)

```mermaid
flowchart TD
    P_ADMIN["QUẢN TRỊ HỆ THỐNG (Admin): Cấp tài khoản 8 vai trò, Định mức Học phí, RBAC động, OTP Thiết bị & Duyệt IP/MAC NAS"] --> P_DT1

    P_DT1["1. PHÒNG ĐÀO TẠO: Mở khóa mới (/courses/create) -> Phân công Xe & GV (/allocations) -> Duyệt Chặng 1 mở Đang tuyển sinh (/courses/approval)"] --> P_TS_VP
    P_DT1 --> P_TS_SAN

    P_TS_VP["2A. TUYỂN SINH VĂN PHÒNG (Nhãn VP): Nhập Hàng chờ (/admissions/queue) -> Đổ vào khóa Mô tô / Ô tô -> In Hợp đồng (/records/contracts) -> Gửi duyệt"] --> P_DT2
    P_TS_SAN["2B. TUYỂN SINH & SÂN TẬP (Nhãn Bên Sân): Nhập hồ sơ Sân + Điều phối Thuê xe sân tập Quét QR & Sân sát hạch (/yard-practice)"] --> P_DT2

    P_DT2["3. PHÒNG ĐÀO TẠO: Phê duyệt Chặng 2 -> Khóa chuyển sang ĐANG ĐÀO TẠO (Khóa quyền sửa/xóa của Tuyển sinh)"] --> P_DT3
    P_DT3["Quản lý Tiến độ Gantt (/courses), Thẻ Đào tạo A4 (/courses/training-cards), Giáo án & 4 Sổ (/lesson-plans), Tạo mã VietQR (/courses/qr-generator) & Chấm đủ 8 môn (/students)"]

    P_DT2 -. "Sau khi mở khóa" .-> P_ZALO["6. TƯ VẤN & CSKH (Zalo OA): Gửi ZNS Trúng tuyển -> ZNS Học Online Ô tô GĐ1 & Hẹn GĐ2 -> Trực Inbox + Trợ lý AI & Xử lý lỗi Online (/zalo-oa/*)"]
    P_DT2 -. "Đối soát tài chính" .-> P_KT["5. PHÒNG KẾ TOÁN: Thu học phí & Khóa công nợ -> Xuất Hoá đơn điện tử tự động Tick HV (/invoices) -> Quyết toán Thuê xe sân & Kiểm định VietQR SH"]
    P_DT2 -. "Kiểm soát pháp lý" .-> P_LT["7. VĂN THƯ & LƯU TRỮ: Lưu trữ BC1 theo Khóa -> Theo dõi Bảng kiểm 6 nhóm Sổ sách (/courses/records-tracking) -> Hồ sơ GV/Xe & Ổ NAS"]

    P_DT3 -- "Hệ Ô TÔ (Đủ 8 môn -> Tự đồng bộ sang TN)" --> P_KT_TN["4A. KHẢO THÍ - TỐT NGHIỆP (Chỉ Ô tô - 6 bước): Xét 4 ĐK -> Biên bản TN chèn Ảnh 3x4 -> Thi & Tự tính điểm -> Liên thông kết quả"]
    P_DT3 -- "Hệ MÔ TÔ A1, A (Miễn thi TN -> Kéo thẳng)" --> P_KT_SH

    P_KT_TN -- "ĐẠT TN (Đủ >= 18 ngày)" --> P_KT_SH["4B. KHẢO THÍ - SÁT HẠCH (Ô tô + Mô tô - 7 bước): Xét ĐK -> Nạp SBD -> Quét VietQR Sở, In Biên bản SH 2 mặt & Thẻ A4"]
    P_KT_TN -- "RỚT / VẮNG TN" --> P_VR["Kho Tủ Hồ sơ Vắng / Rớt TN & SH (/absent/*) -> Xếp Ngăn/Cục tủ -> Xuất kho đẩy thẳng vào kỳ thi lại"]

    P_KT_SH --> P_CHECKIN["Ngày thi Sát hạch: Trạm Quét Cổng Súng QR LT/TH (/exams/checkin/scanner) <--> Bàn Duyệt Tablet 1 chạm (/exams/checkin)"]
    P_CHECKIN --> P_KQSH["Upload File KQSH của Sở (/exams/testing/scores)"]
    P_KQSH -- "VẮNG / RỚT SH (Tự tính môn bảo lưu)" --> P_VR
    P_VR -. "Đăng ký thi lại" .-> P_KT_SH
    P_KQSH -- "ĐẠT SÁT HẠCH" --> P_GPLX["Cấp bằng & Trả GPLX PET (/exams/testing/licenses): Import Số GPLX -> Kiểm tra Chốt chặn Công nợ Đỏ Kế toán (ConNo = 0) -> Ký nhận trả bằng!"]
```

### 3. Bảng Ma trận 8 Phòng ban, Tệp Tài liệu Riêng & Chức năng Trọng tâm

| Thứ tự | Phòng ban / Bộ phận | Vai trò hệ thống (`Role`) | Tên file Hướng dẫn riêng | Nhóm nghiệp vụ trọng tâm |
| :---: | :--- | :--- | :--- | :--- |
| **Phần I** | **Bộ phận Tuyển sinh Văn phòng** | `Tuyển sinh Văn phòng` | `01_Huong_Dan_Bo_Phan_Tuyen_Sinh_Van_Phong` | Hàng chờ TS (nhãn `VP`), TS Mô tô, TS Ô tô theo Xe/GV, In Hợp đồng/Phiếu thu, `Gửi duyệt` bàn giao Đào tạo |
| **Phần II** | **Bộ phận Tuyển sinh & Điều phối Sân tập** | `Tuyển sinh Sân` | `02_Huong_Dan_Bo_Phan_Tuyen_Sinh_Va_Dieu_Phoi_San_Tap` | Nhập hồ sơ đầu sân (nhãn `Bên Sân`), Lịch thuê xe sân tập, Quét QR Check-in/out tính giờ, Lịch sân sát hạch, Hỗ trợ Check-in SH |
| **Phần III** | **Phòng Đào tạo** | `Đào tạo` | `03_Huong_Dan_Phong_Dao_Tao` | Mở khóa, Phân bổ Xe/GV, Duyệt khóa 2 chặng, Tiến độ Gantt, Thẻ ĐT A4, Giáo án & 4 Sổ, Tạo mã VietQR, Tiến độ 8 môn HV, Quản lý GV & Xe/DAT |
| **Phần IV** | **Bộ phận Khảo thí & Sát hạch** | `Khảo thí` | `04_Huong_Dan_Bo_Phan_Khao_Thi_Va_Sat_Hach` | Lịch thi & KT Xe, 6 bước Tốt nghiệp (Chỉ Ô tô), 7 bước Sát hạch (Ô tô + Mô tô), Check-in Tablet & Trạm Quét Súng QR, KQSH, Cấp bằng GPLX, Kho VR |
| **Phần V** | **Phòng Kế toán** | `Kế toán` | `05_Huong_Dan_Phong_Ke_Toan` | Hoá đơn điện tử tự động Tick HV, Đối soát & thu học phí sau chốt khóa, Quyết toán giờ thuê xe sân tập, Kiểm định tiền EMVCo VietQR, Chốt chặn nợ trước trả bằng |
| **Phần VI** | **Bộ phận Văn thư & Lưu trữ** | `Lưu trữ` | `06_Huong_Dan_Bo_Phan_Van_Thu_Va_Luu_Tru` | Bảng kiểm 6 trụ cột Sổ sách khóa, Lưu trữ `BC1` theo Khóa & `TN / BC2 / SH` theo Kỳ thi, Hồ sơ pháp lý GV (9 mục) & Xe (6 mục + 5 ảnh), Công văn, Ổ NAS |
| **Phần VII** | **Bộ phận Tư vấn & CSKH (Zalo OA)** | `Tư vấn` | `07_Huong_Dan_Bo_Phan_Tu_Van_Va_CSKH_Zalo_OA` | Hộp thư Zalo OA 3 cột, Trợ lý AI 24/7 & Kho FAQ, Xử lý Phiếu lỗi Học Online, 4 Chiến dịch ZNS, Hàng đợi hẹn giờ tự động & Xuất lỗi SĐT theo GV |
| **Phần VIII** | **Quản trị Hệ thống (Admin)** | `Admin` | `08_Huong_Dan_Quan_Tri_He_Thong_Admin` | Định mức Học phí 8 hạng, Quản lý Tài khoản, Bảo mật OTP Thiết bị & Bot Telegram, Khóa CSDL, Ma trận Phân quyền Động RBAC, Duyệt IP/MAC NAS & Webhook Zalo |

### 4. Mẹo Điều hướng Toàn cục dành cho Mọi Phòng ban
1. **Phím tắt tìm kiếm màn hình tức thì (`Ctrl + K`)**: Ở bất kỳ trang nào trên hệ thống, nhấn tổ hợp phím **`Ctrl + K`** (hoặc bấm vào ô `Tìm chức năng...` ở đầu thanh Menu trái) -> Gõ tên nghiệp vụ (ví dụ `hang cho`, `hop dong`, `checkin`, `hoa don`, `zalo`, `nas`) -> Nhấn `Enter` để nhảy thẳng tới chức năng đó trong 1 giây.
2. **Thu gọn / Mở rộng Menu theo Phòng ban**: Trên thanh Menu trái, mỗi khu vực phòng ban đều có thể bấm đóng/mở gọn gàng (hoặc bấm nút thu gọn tất cả ở góc trên Menu), hệ thống tự động ghi nhớ bố cục yêu thích trên máy tính của bạn.
3. **Chuyển đổi nhanh 2 Cơ sở `Đại Phát` & `Tiến Thành`**: Trên các trang Tổng quan, Lịch biểu, Khóa học, Hàng chờ, Giáo viên, Phương tiện và Kho lưu trữ đều có công tắc chuyển đổi trực tiếp số liệu giữa hai cơ sở.


---

# PHẦN I: BỘ PHẬN TUYỂN SINH VĂN PHÒNG (VAI TRÒ: TUYỂN SINH VĂN PHÒNG)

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

---

# PHẦN II: BỘ PHẬN TUYỂN SINH & ĐIỀU PHỐI SÂN TẬP (VAI TRÒ: TUYỂN SINH SÂN)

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

---

# PHẦN III: PHÒNG ĐÀO TẠO (VAI TRÒ: ĐÀO TẠO)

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

---

# PHẦN IV: BỘ PHẬN KHẢO THÍ & SÁT HẠCH (VAI TRÒ: KHẢO THÍ)

**Hệ thống Quản trị Đào tạo & Sát hạch Lái xe Đại Phát — Tiến Thành**
- **Đối tượng áp dụng**: Chuyên viên Khảo thí, Tổ điều phối phòng thi, Trực bàn Check-in Tablet, Trực Trạm Quét Cổng và Cán bộ Quản lý Cấp bằng & Kho Vắng/Rớt (`Role: Khảo thí`).
- **Kiến trúc cơ sở dữ liệu liên thông tự động**: Mọi thao tác tại phân hệ Khảo thí & Sát hạch trên CSDL chuyên trách `DP_SH_System` được đồng bộ hai chiều tức thời với CSDL Đào tạo – Kế toán gốc `dp_system` (`App_HocVien_V2`), đảm bảo hồ sơ từ lúc hoàn thành khóa học đến lúc ký nhận bằng GPLX PET liền mạch 100%.

---

## I. TỔNG QUAN VAI TRÒ, DANH MỤC CHỨC NĂNG & ĐƯỜNG ỐNG NGHIỆP VỤ

### 1. Trách nhiệm cốt lõi trong đường ống toàn Trung tâm
Bộ phận **Khảo thí & Sát hạch** tiếp nhận đầu ra từ **Phòng Đào tạo** để tổ chức trọn vẹn 2 kỳ thi lớn (**Tốt nghiệp** và **Sát hạch**), quản lý cấp phát bằng lái xe (**GPLX PET**) và quản trị vòng đời **Kho hồ sơ Vắng / Rớt**:
1. **Lập lịch thi & Kiểm tra xe**: Khởi tạo lịch thi Tốt nghiệp (`TN`), Sát hạch (`SH`), Lịch tập xe sa hình (`TAP_XE`) và Kiểm tra xe chip định kỳ (`KT_XE`).
2. **Tổ chức Kỳ thi Tốt nghiệp (`CHỈ ÁP DỤNG HẠNG Ô TÔ`)**: Nạp khóa Ô tô đã học xong 8 môn -> Xét đủ 4 điều kiện hồ sơ -> Xuất Biên bản Tốt nghiệp có chèn Ảnh 3x4 & Điểm tối đa Lý thuyết tùy chỉnh theo hạng -> Xuất DS dự thi & Nhắc Zalo -> Chấm điểm tự động theo ngưỡng từng hạng -> Đẩy học viên **`ĐẠT`** sang Phòng chờ Sát hạch và đẩy học viên **`RỚT / VẮNG`** vào Kho VR Tốt nghiệp.
3. **Tổ chức Kỳ thi Sát hạch (`Ô TÔ ĐẠT TN + MÔ TÔ KÉO THẲNG TỪ ĐÀO TẠO`)**: Xét điều kiện Sát hạch (kiểm tra quy tắc `>= 18 ngày` từ ngày Đạt TN đối với Ô tô; kéo khóa Mô tô `A1/A` đi thẳng không qua TN) -> Nạp SBD / NDSH -> Nạp 6 nguồn dữ liệu & Quét file Word VietQR lệ phí Sở để xuất **Biên bản Sát hạch 2 mặt** + **Thẻ dự Sát hạch A4 (10 thẻ/tờ)** có lưu trữ hậu kiểm vĩnh viễn.
4. **Điều hành Check-in Ngày thi Sát hạch thời gian thực (`SQL Realtime SSE < 10ms`)**: Quét thí sinh bằng Súng QR USB / Camera tại **Trạm Quét Cổng (`LT Trên / TH Dưới`)** và bấm duyệt 1 chạm trên **Bàn Duyệt Máy tính bảng (`5 chế độ bảng`)**.
5. **Xử lý Kết quả KQSH, Cấp bằng GPLX & Kho Vắng/Rớt**: Upload file Excel `KQSH` của Sở GTVT để tự động chuyển thí sinh **`ĐẠT`** sang màn hình **Cấp bằng & Trả GPLX** (có chốt chặn cảnh báo đỏ nếu học viên còn nợ học phí `ConNo > 0`), đồng thời tự động bóc tách môn rớt/môn bảo lưu đẩy thí sinh **`VẮNG / RỚT`** vào **Kho VR Sát hạch** chờ xuất kho thi lại.

### 2. Sơ đồ luồng phân nhánh Ô tô vs Mô tô tại Bộ phận Khảo thí & Sát hạch

```mermaid
flowchart TD
    A["Khởi tạo Lịch thi TN / SH (/exams/schedule) & Lịch Tập/KT Xe (/exams/car-inspection)"] --> B1["Luồng Ô TÔ (B01, B, C1, C, D...): Hoàn thành 8 môn Đào tạo"]
    A --> B2["Luồng MÔ TÔ (A1, A): Khóa Đang đào tạo (Miễn thi Tốt nghiệp)"]

    subgraph TN["GIAI ĐOẠN 1: KỲ THI TỐT NGHIỆP (CHỈ HẠNG Ô TÔ — 6 BƯỚC)"]
        B1 --> C1["Bước 1: Nạp khóa Ô tô / Upload Excel (/exams/graduation/upload)"]
        C1 --> C2["Bước 2: Phòng chờ Xét 4 ĐK & Xếp ngày thi TN (/exams/graduation/eligibility)"]
        C2 --> C3["Bước 3: Biên bản TN chèn Ảnh 3x4 & Điểm tối đa LT (/exams/graduation/minutes)"]
        C3 --> C4["Bước 4: Danh sách dự thi TN & Nhắc lịch ZNS (/exams/graduation/students)"]
        C4 --> C5["Bước 5: Nhập/Import điểm & Tự tính Đạt/Rớt (/exams/graduation/scores)"]
        C5 --> C6["Bước 6: Thống kê & Liên thông kết quả (/exams/graduation/stats)"]
    end

    C6 -- "KQ = RỚT / VẮNG" --> VR_TN["Kho VR Tốt nghiệp (/absent/graduation) -> Xuất kho thi lại TN"]
    VR_TN -. "Xếp kỳ TN mới" .-> C4
    C6 -- "KQ = ĐẠT (Chờ đủ >= 18 ngày)" --> SH1
    B2 -- "Bấm nút Kéo HV Khóa Mô tô" --> SH1

    subgraph SH["GIAI ĐOẠN 2: KỲ THI SÁT HẠCH & CẤP BẰNG GPLX (Ô TÔ + MÔ TÔ — 7 BƯỚC)"]
        SH1["Bước 1: Phòng chờ Xét ĐK Sát hạch & Xếp lịch SH (/exams/testing/eligibility)"] --> SH2["Bước 2: DS dự thi SH & Nạp SBD/NDSH (/exams/testing/students)"]
        SH2 --> SH3["Bước 3: Quét VietQR Sở, In Biên bản SH 2 mặt & Thẻ A4 (/exams/testing/minutes)"]
        SH3 --> SH4A["Bước 4A: Trạm Quét Cổng Súng QR LT/TH (/exams/checkin/scanner)"]
        SH4A <--> SH4B["Bước 4B: Bàn Duyệt Check-in Tablet 1 chạm (/exams/checkin)"]
        SH4B --> SH5["Bước 5: Nhật ký giờ Check-in LT & TH (/exams/testing/supervision)"]
        SH5 --> SH6["Bước 6: Upload File KQSH của Sở (/exams/testing/scores & /stats)"]
        SH6 -- "KQSH = ĐẠT" --> SH7["Bước 7: Import Số GPLX & Bàn giao Bằng - Kiểm tra Nợ đỏ (/exams/testing/licenses)"]
    end

    SH6 -- "KQSH = RỚT / VẮNG (Tự gợi ý môn thi lại)" --> VR_SH["Kho VR Sát hạch (/absent/testing) & Sơ đồ Tủ (/absent/storage)"]
    VR_SH -. "Xuất kho & Giữ môn đã đạt" .-> SH2
```

### 3. Danh mục đầy đủ các màn hình của Bộ phận Khảo thí & Sát hạch

| Nhóm nghiệp vụ trên Menu | Tên chức năng | Đường dẫn URL | Vai trò trong quy trình |
| :--- | :--- | :--- | :--- |
| **0. Bàn làm việc chung** | `Tổng quan` / `Lịch biểu` / `Tra cứu Học viên` | `/`, `/calendar`, `/students` | Xem lịch tổng thể & tra cứu hồ sơ 360° (Chế độ Chỉ xem tại `/students`) |
| **Lịch thi & Kiểm tra xe** | `Lịch thi tổng hợp` | `/exams/schedule` | Tạo kỳ thi `TN` / `SH` & phát thông báo toàn hệ thống |
| **Lịch thi & Kiểm tra xe** | `Kiểm tra xe định kỳ` | `/exams/car-inspection` | Tạo lịch `Kiểm tra xe` (`KT_XE`) & `Lịch tập xe` (`TAP_XE`) |
| **Tốt nghiệp (Ô tô)** | `1. Upload & Xét điều kiện` | `/exams/graduation/upload` & `/eligibility` | Nạp khóa Ô tô / Excel mới / Thi lại -> Xét 4 cờ hồ sơ & Xếp ngày thi TN |
| **Tốt nghiệp (Ô tô)** | `2. Biên bản & DS dự thi` | `/exams/graduation/minutes` & `/students` | Quét ảnh 3x4 NAS, cấu hình điểm tối đa LT, xuất Word/ZIP Biên bản & DS thi |
| **Tốt nghiệp (Ô tô)** | `3. Điểm thi & Thống kê TN` | `/exams/graduation/scores` & `/stats` | Chấm/Import điểm 4 môn, tự tính Đạt/Rớt & liên thông sang SH / Kho VR TN |
| **Checkin Sát Hạch** | `Bàn Duyệt Check-in` | `/exams/checkin` | Bàn điều phối 2 cột trên Máy tính bảng (5 chế độ, duyệt 1 chạm SSE) |
| **Checkin Sát Hạch** | `Trạm Quét Cổng (LT/TH)` | `/exams/checkin/scanner` | Màn hình cổng quét Súng QR USB / Camera cho trạm Lý thuyết & Thực hành |
| **Sát hạch & Cấp bằng** | `1. Xét ĐK & DS dự thi` | `/exams/testing/eligibility` & `/students` | Xét Ô tô Đạt TN (`>= 18 ngày`), kéo khóa Mô tô, xếp lịch & nạp SBD |
| **Sát hạch & Cấp bằng** | `2. Biên bản & Thẻ thi SH` | `/exams/testing/minutes` | Nạp 6 nguồn file, giải mã & nội suy VietQR, in Biên bản SH & Thẻ A4 10 thẻ |
| **Sát hạch & Cấp bằng** | `3. Nhật ký Check-in SH` | `/exams/testing/supervision` | Đối soát giờ quét & giờ duyệt LT/TH, xuất Excel 2 sheet |
| **Sát hạch & Cấp bằng** | `4. Kết quả & Thống kê KQSH` | `/exams/testing/scores` & `/stats` | Upload file KQSH của Sở, thống kê tỷ lệ GV & đẩy tự động Đạt / VR SH |
| **Sát hạch & Cấp bằng** | `5. Cấp bằng & Trả GPLX` | `/exams/testing/licenses` | Import Số hiệu GPLX PET, kiểm soát cảnh báo nợ học phí & ký nhận trả bằng |
| **Hồ sơ Vắng / Rớt** | `VR Tốt nghiệp` / `VR Sát hạch` / `Ngăn xếp tủ` | `/absent/graduation`, `/testing`, `/storage` | Quản lý tồn kho vật lý theo Cục/Ngăn tủ, cảnh báo `> 60 ngày` & xuất kho thi lại |
| **Phối hợp liên phòng** | `Điều phối Sân tập` / `Tạo mã QR` / `Nhắc lịch thi ZNS` | `/yard-practice`, `/courses/qr-generator`, `/zalo-oa/exam-reminder` | Phối hợp lịch thuê xe chip, danh sách thu lệ phí VietQR & gửi Zalo nhắc lịch thi |

---

## II. NHÓM 1: QUẢN LÝ LỊCH THI & KIỂM TRA XE ĐỊNH KỲ

### Chức năng 1: Lịch thi tổng hợp (`/exams/schedule`)
- **Khi nào thực hiện?**: Thực hiện **đầu tiên** ngay khi có thông báo ngày thi Tốt nghiệp hoặc quyết định mở kỳ Sát hạch của Sở. Mọi dropdown chọn ngày thi ở các bước sau đều lấy nguồn từ danh sách này.
- **Các bước tạo Lịch thi mới (Cột bên trái)**:
  1. **`Loại kỳ thi`**: Chọn `Thi Tốt Nghiệp` (huy hiệu xanh dương `TN`) hoặc `Thi Sát Hạch` (huy hiệu tím `SH`).
  2. **`Ngày thi *`**: Chọn chính xác ngày diễn ra kỳ thi.
  3. **`Tên / Ghi chú kỳ thi *`**: Nhập tên dễ nhận biết (ví dụ: `Kỳ thi Sát hạch Ô tô Khóa K05 + Thi lại` hoặc `Kỳ Sát hạch Mô tô A1 Đợt 2`).
  4. **`Sân Thi`**: Nhập địa điểm tổ chức (ví dụ: `Sân sát hạch Đại Phát`).
  5. **`Số lượng học viên dự kiến`**: Nhập chỉ tiêu dự kiến (ví dụ `280`).
  6. Bấm nút **`Tạo Lịch Thi`**:
     - Hệ thống lưu lịch vào `DP_SH_System.dbo.exam_schedules` và **tự động bắn thông báo chuông hệ thống** tới Phòng Đào tạo, Khảo thí và Tuyển sinh.
- **Thao tác trên Bảng Danh sách Lịch thi (Cột bên phải)**:
  - Bấm nút **`Gửi nhắc lịch thi ZNS`** để chuyển thẳng sang màn hình gửi tin nhắn Zalo nhắc giờ có mặt và giấy tờ cần mang theo cho thí sinh.
  - Bấm biểu tượng **Thùng rác** ở cuối dòng (có hộp thoại xác nhận) nếu muốn hủy lịch thi tạo nhầm.

### Chức năng 2: Kiểm tra xe định kỳ & Lịch tập xe (`/exams/car-inspection`)
- **Mục đích**: Lên lịch kiểm chuẩn thiết bị chấm điểm tự động trên xe sát hạch (xe chip) hoặc lịch tập xe sa hình trước kỳ thi để Bộ phận Phương tiện và Phòng Đào tạo nắm lịch điều xe.
- **Cách thao tác**:
  1. Chọn **`Loại lịch *`**: `Kiểm tra xe` (`KT_XE`) hoặc `Lịch tập xe` (`TAP_XE`).
  2. Chọn **`Ngày kiểm tra *`** / **`Ngày tập xe *`**, nhập **`Tên đợt / Nội dung *`**, **`Sân / Địa điểm`**.
  3. Bấm **`Tạo Lịch Kiểm Tra Xe`** (hoặc **`Tạo Lịch Tập Xe`**) -> Hệ thống tự gửi thông báo đến bộ phận quản lý Phương tiện & Đào tạo.
  4. Ở bảng bên phải, dùng 3 tab **`Tất cả`** | **`Kiểm tra xe`** | **`Lịch tập xe`** để lọc tra cứu nhanh.

---

## III. NHÓM 2: QUY TRÌNH TỐT NGHIỆP 6 BƯỚC (`CHỈ ÁP DỤNG HẠNG Ô TÔ`)

> [!IMPORTANT]
> **Quy tắc phân luồng bắt buộc**: Toàn bộ phân hệ Tốt nghiệp (`/exams/graduation/*`) **chỉ dành riêng cho học viên các hạng Ô tô** (`B01, B-TD, B, B-SS, B1, B2, C1, C, D1, D2, D, E`). Học viên **Mô tô (`A1, A`)** được hệ thống tự động chặn khỏi Tốt nghiệp vì theo quy định Mô tô không thi Tốt nghiệp mà kéo thẳng vào **Phòng chờ Xét điều kiện Sát hạch** (`/exams/testing/eligibility`).

Trên đầu tất cả các trang Tốt nghiệp đều có thanh **`GraduationWorkflowBar` gồm 6 bước nối tiếp nhau**:

### Bước 1: Nạp dữ liệu Khóa Đào tạo & Upload Excel (`/exams/graduation/upload`)
Màn hình cung cấp **3 khối nạp dữ liệu** tùy theo tình huống thực tế:

#### 1. Khối 1 — Cách chuẩn quy trình: Nạp Học viên từ Khóa Đào tạo vào Phòng chờ Xét ĐK
1. Gõ mã khóa (ví dụ `K05`, `B`, `C1`) vào ô **`Tìm nhanh khóa đào tạo`** rồi chọn khóa trong dropdown **`Chọn Khóa đào tạo cần xét Tốt nghiệp`** *(dropdown tự động ẩn các khóa Mô tô và các khóa chưa chuyển sang `Đang đào tạo`)*.
2. **Tùy chọn tích nhanh**:
   - Nếu **Không tích** ô `Tự động đánh dấu Đủ 4 điều kiện...`: Hệ thống tự động đọc 8 cột tiến độ học tập bên Đào tạo (`App_HocVien_V2`) để suy ra 4 cờ điều kiện (đủ 4 môn LT -> bật `5 PDF LT`; có DAT -> bật `File DAT`; đủ Mô phỏng + Cabin -> bật `File Mô phỏng`; có KT Xăng dầu -> bật `Đủ Xăng/Dầu`).
   - Nếu **Tích chọn** ô `Tự động đánh dấu Đủ 4 điều kiện...`: Toàn bộ học viên của khóa sẽ được bật sẵn cả 4 cờ điều kiện khi vào Phòng chờ.
3. Bấm **`Đưa Vào Phòng Chờ Xét ĐK`**: Hệ thống nạp danh sách vào Phòng chờ (tuyệt đối không ghi đè những học viên đã từng `ĐẠT`) và tự chuyển sang **Bước 2**.

#### 2. Khối 2A — Upload Excel Danh sách Học viên Mới (`.xlsx, .xls`)
- Dùng khi cần nạp danh sách tổng hợp nhiều khóa từ file Excel ngoài.
- Bấm **`Tải mẫu Excel`** ở góc trên để lấy file chuẩn `Mau_Upload_DanhSach_TotNghiep.xlsx` (`STT, SBD, CCCD, Họ và tên, Ngày sinh, Hạng`). Hệ thống tự dò dòng tiêu đề trong 12 dòng đầu (chỉ bắt buộc cột `CCCD`, tự đối chiếu CSDL gốc để lấy thêm Mã khóa và Hạng).
- Tại ô **`Đích đến sau khi Upload`**: Khuyên chọn **`★ Đưa vào Phòng chờ Xét điều kiện trước (Khuyên dùng)`** rồi bấm **`Upload Danh Sách Mới`**.

#### 3. Khối 2B — Upload Excel Học viên Thi lại Tốt nghiệp (`Rớt / Vắng`)
- *(Lưu ý: Cách nhanh nhất là xuất kho trực tiếp từ `/absent/graduation`; Khối 2B dùng khi bạn có sẵn danh sách thi lại trên file Excel)*.
- **Bắt buộc** chọn **`Ngày thi Tốt nghiệp mới`** trên dropdown -> Chọn file Excel -> Bấm **`Upload & Xếp Lịch Thi Lại`**.
- Hệ thống tự động gắn nhãn `Thi lại`, bật đủ 4 cờ điều kiện, **xóa sạch điểm Rớt/Vắng kỳ cũ** và đưa thẳng vào Danh sách dự thi của kỳ mới (**Bước 4**).

---

### Bước 2: Phòng chờ Xét điều kiện & Xếp lịch thi TN (`/exams/graduation/eligibility`)
- **Mục đích**: Kiểm tra rà soát 4 điều kiện hồ sơ của từng học viên Ô tô đang chờ thi và gán ngày thi Tốt nghiệp chính thức.
- **Điều kiện để hệ thống tính `Đủ điều kiện`**:
  1. Đủ cả 4 cột dấu tích xanh trên bảng: **`5 PDF Lý Thuyết`**, **`File DAT`**, **`File Mô Phỏng`**, **`Đủ Xăng/Dầu`**.
  2. Nếu hồ sơ có ngày hoàn tất (`file_completion_date`), ngày hoàn tất phải **nhỏ hơn hoặc bằng** ngày thi TN đang chọn.
- **Thao tác từng bước**:
  1. Dùng bộ lọc **`Khóa học`**, **`Hạng`**, hoặc bấm 3 nút pill **`Tất cả`** | **`Đủ ĐK`** | **`Chưa đủ`** để lọc danh sách.
  2. Tích bật/tắt trực tiếp từng ô điều kiện trên dòng học viên (lưu tức thì không cần bấm nút Lưu), hoặc bấm **`Tick đủ ĐK (X HV chọn)`** / **`Tick đủ ĐK cả danh sách`** để duyệt nhanh theo lô.
  3. Tích chọn checkbox đầu dòng các học viên đủ điều kiện -> Chọn kỳ thi tại ô **`-- Chọn ngày thi TN --`** ở góc phải -> Bấm **`Xác nhận xếp lịch`**.
     - *(Nếu vô tình chọn lẫn học viên chưa đủ điều kiện, hệ thống sẽ bật cảnh báo rõ số lượng `X/Y học viên CHƯA ĐỦ ĐIỀU KIỆN` để bạn kiểm tra lại hoặc xác nhận cho phép ngoại lệ)*.

---

### Bước 3: Xuất Biên bản Tốt nghiệp & Chèn Ảnh chân dung 3x4 (`/exams/graduation/minutes`)
Đây là chức năng tự động điền thông tin học viên, điểm tối đa Lý thuyết theo hạng và **chèn ảnh chân dung 3x4** vào đúng khung ảnh trên mẫu Word Biên bản Tốt nghiệp.

#### 1. Đồng bộ & Ghép Ảnh 3x4 cho học viên
- Ngay khi mở trang, hệ thống tự động kéo các học viên Ô tô vừa hoàn thành đủ 8 môn bên Đào tạo vào danh sách và tự chạy ngầm quét ảnh thiếu trên NAS.
- Nếu cần bổ sung ảnh:
  - **Cách 1 (Từ Ổ NAS)**: Bấm **`Quét ảnh 3x4 từ NAS`** -> Hệ thống quét kho `ANH_CM` trên Synology NAS, tự động giải mã cả ảnh `.jp2 / .j2k` (định dạng phần mềm Sở) lẫn `.jpg / .png` sang ảnh chuẩn 3x4.
  - **Cách 2 (Từ Máy tính)**: Bấm **`Tải nhiều ảnh 3x4`** -> Chọn hàng loạt file ảnh (`.jpg, .png, .webp, .jp2`). Hệ thống tự động nhận diện người theo **Số CCCD trong tên file**, **Mã ĐK (`79106-...`)**, hoặc **Họ tên không dấu**. Với cá nhân lẻ, bấm nút **`Tải ảnh` / `Đổi ảnh`** ngay trên dòng của học viên đó.

#### 2. Cấu hình Điểm tối đa Lý thuyết theo Hạng (Tùy chỉnh linh hoạt khi Luật thay đổi)
- Tại thanh **`Điểm tối đa Lý thuyết theo Hạng:`**:
  - Mặc định chuẩn hiện hành: **`Hạng B01 = 30`**, **`Hạng B / B2 = 30`**, **`Hạng C1 = 35`**, **`Hạng C = 40`**, **`Hạng D / E = 45`**.
  - Khi quy chế thi thay đổi, bạn chỉ cần sửa con số tại ô hạng tương ứng rồi bấm **`Lưu mức điểm`** (lưu vĩnh viễn vào CSDL cho toàn bộ các đợt in sau; bấm **`Mặc định`** nếu muốn khôi phục chuẩn gốc).

#### 3. Cấu hình mẫu & Kết xuất file Word / ZIP
1. Chọn nhóm học viên cần in: **`Hàng chờ thi TN`** (chờ xếp lịch) hoặc **`Đã xếp lịch TN`** (chọn tiếp `Ngày thi TN` cụ thể).
2. Chọn **`Mẫu xuất:`**:
   - `Biên bản Tổng hợp KQ HTKH (Có chèn Ảnh 3x4 • 1 trang/HV)`
   - `Bộ 3 Biên bản chấm Thực hành (Chữ chi • Hình • Đường)`
   - `Trọn bộ cả 2 mẫu (BB Tổng hợp có Ảnh 3x4 + 3 BB Thực hành)`
3. Kiểm tra **`Ngày in trên BB`**, **`Cách ghi Khóa`** (`Mã Sở + Tên khóa` / `Chỉ Tên khóa` / `Chỉ Mã khóa Sở`), tích **`Điền tên GV`** và tích **`Tự đánh SBD (001..)`** nếu danh sách chưa có SBD.
4. Tích chọn học viên (hoặc chọn tất cả) và bấm 1 trong 2 nút kết xuất:
   - **`Xuất 1 File Word Gộp In (N HV)`**: Gộp toàn bộ `N` học viên thành **1 file `.docx` liên tục** (mỗi học viên 1 trang độc lập) để mở Word bấm `Ctrl + P` in một mạch cả trăm tờ!
   - **`Tải Gói .ZIP Từng Học Viên (N HV)`**: Xuất gói `.zip` tách riêng từng file Word của từng học viên (hoặc trọn bộ Biên bản Tổng hợp + 3 Biên bản Thực hành).
   - *(Nếu học viên chưa có ảnh 3x4, hệ thống vẫn xuất Word bình thường và chừa sẵn khung viền `Ảnh 3x4` để dán ảnh giấy)*.

---

### Bước 4: Danh sách dự thi Tốt nghiệp (`/exams/graduation/students`)
1. Chọn **`Ngày thi`** trên bộ lọc để xem danh sách chính thức của kỳ thi đó.
2. Bấm **`Xuất Excel (N)`** để tải file `Danh_Sach_Du_Thi_TN_{Ngày}.xlsx` phục vụ niêm yết phòng thi và điểm danh.
3. Bấm **`Gửi Zalo Nhắc Lịch TN`** nếu muốn gửi tin nhắn ZNS thông báo lịch thi cho học viên.
4. Nếu học viên xin hoãn thi trước giờ thi: Tích chọn học viên -> bấm **`Trả về Phòng chờ (X)`** (hoặc bấm icon thùng rác cuối dòng) để rút tên khỏi kỳ thi này và trả về Bước 2 chờ kỳ sau.
5. Khi thi xong, bấm **`Sang Nhập Điểm Kỳ Này →`** để chuyển sang Bước 5.

---

### Bước 5: Nhập điểm & Xét kết quả Tốt nghiệp (`/exams/graduation/scores`)

#### 1. Bảng ngưỡng điểm chuẩn tự động xét `ĐẠT / RỚT / VẮNG` theo Hạng
Hệ thống tự động chấm kết quả tổng hợp dựa trên điểm 4 môn theo đúng chuẩn từng hạng:

| Nhóm Hạng GPLX | Môn Luật (Lý thuyết) | Môn Mô phỏng | Môn Sa hình | Môn Đường trường |
| :--- | :---: | :---: | :---: | :---: |
| **`B01`, `B-TD`, `B`, `B-SS`, `B1`, `B2`** | **>= 27** (/30) | **>= 35** (/50) | **>= 80** (/100) | **>= 80** (/100) |
| **`C1`** | **>= 32** (/35) | **>= 35** (/50) | **>= 80** (/100) | **>= 80** (/100) |
| **`C`** | **>= 36** (/40) | **>= 35** (/50) | **>= 80** (/100) | **>= 80** (/100) |
| **`D`, `D1`, `D2`, `E`** | **>= 41** (/45) | **>= 35** (/50) | **>= 80** (/100) | **>= 80** (/100) |

- Gõ chữ **`V`** hoặc **`VẮNG`** vào bất kỳ môn nào -> Hệ thống tự xếp loại **`VẮNG`**.
- Bất kỳ 1 môn nào thấp hơn điểm chuẩn -> Tự xếp loại **`RỚT`**. Đủ cả 4 môn đạt chuẩn -> Tự xếp loại **`ĐẠT`**.

#### 2. Hai cách nhập điểm
- **Cách 1 — Chấm trực tiếp trên bảng (nhanh cho kỳ ít người hoặc sửa lẻ)**:
  - Bấm nút **`Chấm điểm`** trên dòng học viên -> Gõ điểm 4 ô (`Luật`, `Mô phỏng`, `Hình`, `Đường`), để cột Kết quả ở chế độ `Tự tính` -> Nhấn phím **`Enter`** (hoặc bấm **`Lưu`**).
- **Cách 2 — Nhập hàng loạt qua Excel (chuẩn cho kỳ đông học viên)**:
  1. Chọn đúng **Kỳ thi** trên bộ lọc -> Bấm **`Xuất Excel / Mẫu điểm`** để tải file `Bang_Diem_Tot_Nghiep_{Ngày}.xlsx` đã điền sẵn danh sách thí sinh kỳ đó.
  2. Điền điểm 4 cột (`Điểm Luật`, `Điểm Mô phỏng`, `Điểm Hình`, `Điểm Đường`) trên Excel (có thể bỏ trống cột `Kết quả` để phần mềm tự tính, hoặc gõ `V` cho thí sinh vắng).
  3. Bấm **`Import Excel Điểm`** -> Chọn file vừa điền -> Hệ thống chấm toàn bộ danh sách trong 2 giây!

---

### Bước 6: Thống kê Tốt nghiệp & Bàn giao sang Sát hạch / Kho VR (`/exams/graduation/stats`)
1. Chọn **Kỳ thi Tốt nghiệp** vừa chấm điểm xong để kiểm tra 5 thẻ KPI (`Tổng Học Viên`, `Đủ điều kiện`, `Thi Đạt`, `Rớt / Vắng`, `Tỷ lệ Đạt %`) và bảng phân tích theo từng hạng.
2. Bấm nút chính **`Liên thông Đạt → SH & Rớt → VR`**:
   - Toàn bộ học viên **`ĐẠT`**: Được ghi nhận `NgayThiDat_TN` vào hồ sơ gốc `App_HocVien_V2` và **chuyển thẳng sang Phòng chờ Xét điều kiện Sát hạch** (`/exams/testing/eligibility`).
   - Toàn bộ học viên **`RỚT` hoặc `VẮNG`**: Được **đưa tự động vào Kho VR Tốt nghiệp** (`/absent/graduation`) ở trạng thái `Đang lưu kho` (chờ Văn thư/Khảo thí xếp vào Ngăn tủ và hẹn ngày thi lại).

---

## IV. NHÓM 3: QUY TRÌNH SÁT HẠCH & CẤP BẰNG 7 BƯỚC (`Ô TÔ + MÔ TÔ`)

Trên đầu các màn hình Sát hạch có thanh **`TestingWorkflowBar` gồm 7 bước chuẩn**:

### Bước 1: Phòng chờ Xét điều kiện Sát hạch (`/exams/testing/eligibility`)
Đây là điểm hội tụ của **2 luồng hồ sơ**:
- **Luồng 1 — Học viên Ô tô đã Đạt Tốt nghiệp**: Hệ thống tự động đồng bộ sang đây mỗi khi mở trang (với nội dung mặc định `SH lần đầu L+H+Đ`).
- **Luồng 2 — Học viên Mô tô (`A1, A`) kéo trực tiếp từ Đào tạo**:
  1. Bấm nút **`Kéo HV Khóa Mô tô`** trên góc phải Header.
  2. Chọn khóa Mô tô cần đưa đi sát hạch trong hộp thoại -> Bấm **`Kéo vào Phòng chờ SH`**.
  3. Toàn bộ học viên khóa Mô tô được nạp vào Phòng chờ với nội dung `SH lần đầu L+H` và bật sẵn `Sức khỏe hợp lệ` + `Hồ sơ đạt`.

#### Quy trình xét điều kiện & xếp lịch Sát hạch
1. **Chọn kỳ thi mục tiêu trước**: Tại khung cấu hình phía trên, chọn **`Ngày dự kiến thi Sát hạch`** (`-- Chọn kỳ thi Sát hạch --`).
2. **Kiểm tra khoảng cách ngày tối thiểu của Ô tô**:
   - Ô **`Tối thiểu Ô tô (ngày)`** mặc định là **`18`** ngày *(khoảng cách từ Ngày thi Đạt Tốt nghiệp đến Ngày thi Sát hạch phải `>= 18 ngày`)*.
   - Học viên Ô tô nào chưa đủ 18 ngày sẽ hiện cảnh báo rõ `Chờ đủ 18 ngày (Mới X ngày)` và bị khóa checkbox xếp lịch để tránh xếp nhầm hồ sơ sai quy chế Sở. *(Mô tô được miễn hoàn toàn điều kiện 18 ngày này)*.
3. **Duyệt Giấy khám sức khỏe & Hồ sơ**:
   - Kiểm tra 2 nút gạt **`Sức khỏe hợp lệ`** và **`Hồ sơ đạt`** trên từng dòng, hoặc bấm nút **`Duyệt nhanh KSK & Hồ sơ`** trên Header để bật hàng loạt cho danh sách đang lọc.
4. **Xếp lịch thi**:
   - Tích chọn các học viên `Đủ điều kiện` -> Bấm **`Xác nhận Xếp lịch (X)`**.
   - *(Đối với thí sinh thi lại xuất hiện trong Phòng chờ, hệ thống tự động gán sẵn nội dung thi lại được gợi ý từ kỳ KQSH trước như `SH lại H+Đ` và xóa SBD cũ)*.

---

### Bước 2: Danh sách dự thi Sát hạch & Nạp SBD (`/exams/testing/students`)
1. Chọn phân hệ **`Ô tô`** hoặc **`Mô tô (A1, A)`** và chọn **`Ngày thi`** cần làm việc.
2. Khi Sở trả danh sách Số báo danh (`SBD`), bấm nút **`Nhập SBD / Excel`**:
   - Chọn **Kỳ thi Sát hạch áp dụng** -> Chọn file Excel `.xlsx / .xls` (chỉ cần có cột `CCCD` và các cột `SBD`, `STT`, `NĐSH`, `Giáo viên`, `Trường`, `Ghép`, `PET`...) -> Bấm **`Xác nhận Nhập dữ liệu`**.
3. Bấm **`Xuất Excel`** để tải danh sách dự thi chuẩn theo kỳ (`Danh_Sach_Du_Thi_SH_...xlsx`).
4. *(Tùy chọn tương thích cũ)* Nút **`Đẩy lên DEMO1`**: Chỉ dùng nếu cần đồng bộ ngược lên Google Sheet cũ (trước khi xóa tab `CHECK_IN` cũ trên Sheet, hệ thống luôn tự sao lưu toàn bộ lịch sử về SQL Server).

---

### Bước 3: Biên bản Sát hạch, Thẻ dự Sát hạch A4 & Quét Mã VietQR (`/exams/testing/minutes`)
Đây là phân hệ chuyên sâu thay thế hoàn toàn phần mềm Python Desktop cũ, tự động ghép Ảnh 3x4 + SBD + Mã VietQR lệ phí từng môn để xuất Biên bản Sát hạch 2 mặt và Thẻ dự Sát hạch A4, đồng thời **lưu trữ đóng băng 100% dữ liệu đã in** để hậu kiểm bất kỳ lúc nào.

#### A. Trình tự chuẩn tại `Tab 2: Nạp dữ liệu & Quét QR` (6 ô Upload chuyên biệt)
Để chuẩn bị dữ liệu cho một kỳ Sát hạch mới, thực hiện nạp file theo thứ tự tại **Tab 2**:
1. **Ô `1. Danh Sách Gốc (.xlsx)`**: Nạp danh sách học viên nền tảng của kỳ thi (Họ tên, CCCD, Ngày sinh, Hạng, Ngày thi, Trường/Đơn vị).
2. **Ô `2. Cập nhật SBD & PET`**: Nạp file phân Số báo danh (`SBD`) và thông tin bằng ghép thẻ nhựa `PET (GTL)` (nếu file gốc chưa có SBD).
3. **Ô `3. Hồ Sơ Gốc (XML / Excel có ảnh)`**:
   - Chọn một hoặc nhiều file **`.xml` (BC1 / BC2 xuất từ phần mềm Sở)** hoặc file **`.xlsx` Hồ sơ gốc có nhúng ảnh ở cột V**.
   - Hệ thống tự động trích xuất và **lưu cộng dồn vĩnh viễn ảnh chân dung 3x4 theo CCCD** vào CSDL (`testing_student_portraits`). Học viên thi lại ở các kỳ sau luôn có sẵn ảnh mà không cần nạp lại XML cũ! *(Nếu vẫn thiếu ảnh, hệ thống tự tìm tiếp trong kho NAS `ANH_CM`)*.
4. **Ô `4. Mẫu 06 (Danh Sách Sát Hạch)`**: Nạp file Mẫu 06 để cập nhật thứ tự `STT` chuẩn, `NDSH` (Nội dung sát hạch) và cột môn đã `ĐẠT` từ kỳ trước (`dau_luat`, `dau_hinh`).
5. **Ô `5. Danh Sách Giáo Viên`**: Nạp file phân công Giáo viên/Đầu mối để phần mềm tự chia tách file Biên bản và Thẻ thi theo từng Giáo viên.
6. **Ô `6. Quét Mã VietQR (File Word)`**:
   - Bấm **`Thư mục QR`** (chọn nguyên thư mục chứa các file `.docx` mã QR lệ phí của Sở) hoặc **`File .docx/.zip`**.
   - Hệ thống tự quét mọi ảnh VietQR trong file Word, đọc số tiền chuẩn EMVCo (Tag `54`) để phân đúng vào 4 cột lệ phí:
     - **Lý thuyết (`qr_lt`)**: `60.000đ` (Mô tô) | `100.000đ` (Ô tô)
     - **Sa hình (`qr_hinh`)**: `70.000đ` (Mô tô) | `350.000đ` (Ô tô)
     - **Đường trường (`qr_duong`)**: `80.000đ`
     - **Lệ phí cấp bằng PET (`qr_gplx`)**: `115.000đ`
   - **Cơ chế tự động nội suy mã VietQR thiếu**: Nếu học viên thi nhiều môn nhưng file Word chỉ có 1 mã QR mẫu, hệ thống tự động sinh đủ các mã VietQR môn còn thiếu từ mã gốc của chính học viên đó và tính lại chuẩn mã kiểm tra ngân hàng **`CRC-16/CCITT-FALSE` (`6304`)** chính xác tuyệt đối!

#### B. Kiểm tra dữ liệu & Xử lý lệch CCCD trước khi in
1. Bấm nút **`Đơn vị & Sân thi`** trên Header nếu cần thêm mới **Đơn vị Đào tạo** (kèm tên viết tắt) hoặc **Sân thi / Trung tâm Sát hạch**.
2. Bấm nút **`Kiểm tra & Gộp CCCD`** trên Header:
   - Xem tổng kết học viên nào đang thiếu SBD, thiếu QR, thiếu Giáo viên.
   - Nếu có trường hợp CCCD trong file Word QR bị mất số `0` đầu hoặc gõ lệch 1 số so với Hồ sơ gốc, chọn cặp đối chiếu ngay trên hộp thoại và bấm **`Gộp CCCD & Chuyển QR`** -> Hệ thống chuyển toàn bộ mã QR về đúng CCCD chuẩn và ghi nhớ quy tắc gộp cho các lần sau.

#### C. Kết xuất Biên bản, Thẻ dự Sát hạch A4 & Tra cứu nhanh QR (`Tab 1`)
Chuyển sang **`Tab 1: Danh sách thi & Kết xuất`**:
1. Chọn **`Kỳ Sát hạch / Ngày thi`**, **`Đơn vị Đào tạo`**, **`Sân thi`**, nhập **`Ngày in / Tháng in`**.
2. Chọn **`Tiêu đề thẻ`** (`Không màu` hoặc `Màu xanh`) và **`Chia thẻ`** (`Theo từng Giáo viên` hoặc `Gộp chung Mẫu 06`).
3. Nhìn 5 thẻ chỉ số ngay trên bảng (`Tổng HV`, `SBD`, `Đủ VietQR`, `Có GV`, `Ảnh 3x4`) — có thể bấm vào bất kỳ thẻ nào để lọc riêng những thí sinh còn thiếu mục đó.
4. Sử dụng các nút kết xuất:
   - **`Tạo Biên Bản`**: Xuất gói `.zip` / `.docx` **Biên bản Tổng hợp KQ Sát hạch 2 mặt** (Mặt 1 có Ảnh 3x4 + các mã VietQR đóng phí đúng theo NDSH; Mặt 2 có **Mã QR STT 3 chữ số** `001, 002...` ở góc trên để quét cổng siêu tốc).
   - **`Tạo Thẻ Thi`**: Xuất **Thẻ dự sát hạch lái xe khổ A4 (dàn chuẩn 10 thẻ/trang A4)**.
   - **`In Tất Cả`**: Tải 1 gói `.zip` chứa trọn bộ cả Biên bản Sát hạch lẫn Thẻ dự thi A4.
   - **`Xuất Danh Sách Thi`**: Xuất file Excel `.xlsx` tổng hợp đầy đủ SBD, NDSH, GV, trạng thái QR & Ảnh.
   - **`In lẻ`**: Gõ nhanh `STT`, `SBD` hoặc `CCCD` vào ô `In lẻ` rồi bấm **`In lẻ`** (hoặc bấm nút `In lẻ` ngay trên dòng thí sinh) để tải tức thì Biên bản + Thẻ của riêng 1 người.
5. **Xem nhanh Mã VietQR của bất kỳ học viên nào trong 2 giây**:
   - Bấm nút **`Xem nhanh Mã QR học viên`** trên góc phải Header (hoặc nút **`Xem QR`** trên dòng học viên) -> Gõ Tên / CCCD / SBD -> Màn hình hiện rõ từng mã VietQR lệ phí lớn để học viên đưa điện thoại mở App Ngân hàng quét thanh toán trực tiếp ngay trên màn hình hoặc bấm `Tải ảnh QR`.

#### D. Hậu kiểm tại `Tab 3: Kho Lưu Trữ Kiểm Tra Lại`
- Mọi file Biên bản, Thẻ thi, Danh sách Excel, File Word QR đã tạo đều được lưu đóng băng tại **Tab 3**. Khi Thanh tra hoặc lãnh đạo cần kiểm tra lại một kỳ thi cũ, chỉ cần mở Tab 3, chọn kỳ thi, bấm **`Đối chiếu`** để xem biên bản kiểm tra dữ liệu lúc in hoặc bấm **`Tải lại`** để lấy đúng bản in gốc.

---

### Bước 4: Vận hành Ngày thi — Trạm Quét Cổng & Bàn Duyệt Check-in Tablet

Trong ngày thi Sát hạch, hệ thống phối hợp trực tiếp giữa **Máy tính gắn Súng QR tại Cổng phòng thi** (`/exams/checkin/scanner`) và **Máy tính bảng của Cán bộ điều phối** (`/exams/checkin`) với tốc độ truyền tin trực tiếp dưới `10ms` (`SQL REALTIME`).

#### A. Hướng dẫn cho Cán bộ trực Trạm Quét Cổng (`/exams/checkin/scanner`)
1. **Thiết lập đầu buổi thi (chỉ mất 15 giây)**:
   - Mở `/exams/checkin/scanner`, chọn đúng **`Kỳ thi`** trên thanh Topbar, kiểm tra đèn xanh **`SQL REALTIME`**.
   - Chọn đúng vị trí trạm đang ngồi bằng 2 nút lớn:
     - **`TRẠM LÝ THUYẾT (LT ▲)`** (màu xanh dương — cổng lên phòng thi Lý thuyết / Mô phỏng).
     - **`TRẠM THỰC HÀNH (TH ▼)`** (màu xanh ngọc — cổng xuống sân thi Sa hình / Đường trường).
   - Giữ nút **`Chặn chéo LT↔TH`** ở trạng thái **BẬT** (để cảnh báo ngay nếu thí sinh vừa quét trạm kia lại chạy nhầm sang trạm này), bật biểu tượng **Loa** để nghe âm báo.
   - *(Tùy chọn)* Nếu đặt máy tại cổng cho thí sinh tự đưa thẻ vào súng quét: Bấm **`Khóa (F12)`** để khóa toàn bộ nút cấu hình. Khi cần mở khóa, nhấn `F12` hoặc nhập mã PIN **`88889999`**.
2. **Thao tác quét thí sinh vào thi**:
   - **Không cần click chuột vào ô nhập!** Cơ chế **Nam châm Súng QR** tự động hút tín hiệu súng bắn ở bất kỳ đâu trên trang và **tự động khử lỗi bộ gõ tiếng Việt Unikey/EVKey** (không bao giờ bị biến số thành chữ `ă, â, ê, ô, đ` hay nhảy sang trang web khác).
   - Súng QR (hoặc **`Camera QR`** webcam) quét được **mọi loại mã** thí sinh mang theo:
     1. **Mã QR trên thẻ CCCD gắn chip** của thí sinh.
     2. **Mã QR STT 3 chữ số** ở góc trên Mặt 2 tờ Biên bản Sát hạch.
     3. Kể cả quét nhầm vào **Mã VietQR đóng tiền** ở Mặt 1 Biên bản, hệ thống vẫn nhận diện đúng thí sinh!
   - **Trường hợp CCCD/Thẻ bị trầy mờ không quét được**: Gõ nhanh **SBD**, **STT**, **4 số cuối CCCD** vào ô quét rồi nhấn `Enter` (nếu trùng 4 số cuối, chạm chọn đúng người trong danh sách gợi ý bật lên), hoặc tìm ở cột **`DS Kỳ thi`** bên phải rồi bấm nút **`+ LT`** / **`+ TH`**.
3. **Quan sát phản hồi tức thì trên màn hình**:
   - Giữa màn hình bật lên **Thẻ Hero cỡ lớn** chiếm 50% màn hình hiển thị **Ảnh chân dung 3x4**, **`SỐ THỨ TỰ`** khổng lồ, `SBD`, `Hạng`, `Họ tên`, `4 số cuối CCCD` gạch chân rõ ràng để giám thị đối chiếu khuôn mặt trong 1 giây.
   - Dải băng **`HÀNG CHỜ`** phía trên chỉ hiện gọn các ô số **`STT`** vừa quét: Màu **Vàng** = Đang chờ bàn Tablet duyệt; chuyển sang **Xanh lá** ngay khoảnh khắc bàn Tablet bấm duyệt!

#### B. Hướng dẫn cho Cán bộ trực Bàn Duyệt Máy tính bảng (`/exams/checkin`)
1. **Thiết lập giao diện Máy tính bảng**:
   - Mở `/exams/checkin` trên iPad / Tablet Android -> Bấm nút **`Tablet`** ở góc phải Topbar để bật chế độ toàn màn hình (ẩn thanh menu trái cho không gian bấm rộng tối đa).
   - Chọn đúng **`Kỳ thi Sát hạch`**.
   - Chọn **1 trong 5 Chế độ Bảng 2 Cột** phù hợp với ca trực:
     - **`Ô tô • Đại Phát`**: Cột trái = `MỚI & LẠI 3 MÔN` | Cột phải = `SH LẠI (1–2 MÔN)` (chỉ HV Đại Phát).
     - **`Ô tô • Tiến Thành`**: Cột trái = `MỚI & LẠI 3 MÔN` | Cột phải = `SH LẠI (1–2 MÔN)` (chỉ HV Tiến Thành).
     - **`Ô tô • Đa Đơn Vị`**: Cột trái = `ĐẠI PHÁT` | Cột phải = `TIẾN THÀNH & ĐV KHÁC`.
     - **`Mô tô • A1 & A`**: Cột trái = `HỒ SƠ MỚI` | Cột phải = `VẮNG RỚT (THI LẠI)`.
     - **`Mô tô • Chỉ A1`**: Cột trái = `HỒ SƠ MỚI (A1)` | Cột phải = `VẮNG RỚT (A1)`.
   - Có thể lọc hẹp thêm theo **Nút Hạng động** (`Hạng B`, `Hạng C1`, `Hạng A1m`...) và **Trạm quét** (`Tất cả trạm` | `▲ LT` | `▼ TH`).
2. **Thao tác bấm duyệt siêu tốc**:
   - Mặc định chế độ **`Chạm thẻ để duyệt nhanh (1 chạm)`** đang **BẬT** (đèn xanh lá): Hễ Trạm Quét Cổng bắn mã lên tab **`CHỜ DUYỆT`**, cán bộ kiểm hồ sơ xong chỉ cần **chạm nhẹ 1 lần vào thẻ thí sinh** -> Thẻ biến mất khỏi `CHỜ DUYỆT` với độ trễ `0ms` và chuyển sang tab **`ĐÃ DUYỆT`**!
   - Nếu lỡ tay chạm nhầm: Bấm ngay nút **`Hoàn tác`** trên thanh thông báo nổi ở đáy màn hình trong vòng **6 giây** (hoặc qua tab `ĐÃ DUYỆT` bấm **`Về chờ`**).
   - **Duyệt cả tốp theo Hạng**: Bấm nút **`Duyệt cả nhóm (N)`** trên thanh tiêu đề nhóm hạng -> Chạm lần 2 để xác nhận duyệt nguyên nhóm vào phòng thi.
   - **Xem Ảnh lớn & VietQR thu phí ngay trên Tablet**: Chạm vào **Ảnh 3x4** hoặc biểu tượng **Mã QR** trên thẻ thí sinh -> Mở ngay cửa sổ Ảnh lớn kèm đầy đủ các mã VietQR lệ phí của thí sinh đó để hỗ trợ đóng phí tại chỗ.
   - **Đánh dấu hồ sơ trục trặc**: Bấm biểu tượng **Tam giác cảnh báo** trên thẻ để chuyển thí sinh sang tab **`BÁO LỖI`** xử lý riêng, không làm nghẽn hàng chờ chính.
3. **Kiểm soát Thí sinh Vắng & Thống kê Giáo viên cuối buổi**:
   - Bấm **`DS Vắng`** (hoặc chạm thẳng vào ô KPI **`Vắng`**) để xem danh sách thí sinh chưa có mặt, lọc theo Giáo viên để gọi điện đôn đốc, hoặc xuất Excel.
   - Bấm **`Thống kê GV`** để xem và xuất Excel tỷ lệ thí sinh Có mặt / Vắng của từng Giáo viên hướng dẫn.

---

### Bước 5: Nhật ký Check-in Sát hạch (`/exams/testing/supervision`)
- Dùng sau buổi thi (hoặc trong giờ thi) để tra cứu tổng hợp lịch sử điểm danh của toàn kỳ:
  1. Chọn **Ngày thi** và bộ lọc Đơn vị (`Tất cả`, `Ô tô ĐP`, `Ô tô TT`, `Mô tô`).
  2. Chuyển đổi giữa 2 góc nhìn: **`Tổng hợp theo Học viên`** (xem rõ giờ quét LT đầu tiên, giờ duyệt LT, giờ quét TH, giờ duyệt TH của từng người) và **`Nhật ký từng lượt quét`** (log chi tiết theo giây).
  3. Bấm **`Xuất Excel Đối soát`** để tải file báo cáo gồm 2 sheet (`Tong_Hop_Checkin` và `Chi_Tiet_Luot_Quet`).
  4. *(Trường hợp đặc biệt)* Nếu buổi thi quét nhầm vào một ngày lịch tạm, bấm **`Gán sang Ngày thi khác`** để chuyển toàn bộ nhật ký Check-in về đúng ngày kỳ thi chính thức.

---

### Bước 6: Upload File KQSH, Thống kê & Tự động Phân luồng Đạt / Vắng Rớt (`/exams/testing/scores` & `/stats`)
Sau khi kết thúc kỳ sát hạch và nhận file Excel kết quả sát hạch (`KQSH`) từ Hội đồng thi của Sở:
1. Mở `/exams/testing/scores`, chọn đúng **`Kỳ Sát Hạch`** trên dropdown.
2. Bấm nút **`Upload File KQSH`** -> Chọn file `.xls` hoặc `.xlsx` biểu mẫu KQSH của Sở GTVT.
3. **Hệ thống tự động đọc điểm từng môn (`Lý thuyết`, `Mô phỏng`, `Hình`, `Đường`) và thực thi đồng bộ liên phòng ban**:
   - **Với học viên `ĐẠT`**:
     - Ghi nhận `SH_KetQua = 'ĐẠT'`, `NgayThiDat_SH` vào hồ sơ gốc `App_HocVien_V2`.
     - Khởi tạo trạng thái cấp bằng `CHO_CAP` (`Chờ Sở cấp bằng`) -> **Đưa thẳng sang màn hình Bước 7 (`/exams/testing/licenses`)**.
     - Tự động đóng các hồ sơ tồn kho cũ của học viên đó trong Kho VR Sát hạch thành `Đã thi đạt`.
   - **Với học viên `VẮNG` hoặc `RỚT`**:
     - Tự động phân tích môn nào đã đậu, môn nào bị trượt (ví dụ: `Rớt Đường (Đã đạt: LT+MP+Hình)`) và **tự tính sẵn nội dung thi lại bảo lưu môn đậu** (ví dụ: `SH lại Đ`, `SH lại H+Đ`).
     - **Đẩy tự động vào Kho VR Sát hạch (`/absent/testing`)** ở trạng thái `Đang lưu kho` kèm ghi chú gợi ý môn thi lại!
4. Chuyển qua tab **`Thống kê Tỷ lệ & Giáo viên`** (`/exams/testing/stats`) để xem bảng xếp hạng tỷ lệ Đạt / Rớt theo từng Giáo viên và từng môn thi, bấm **`Xuất Excel GV`** để gửi báo cáo Ban Giám đốc.

---

### Bước 7: Quản lý Cấp bằng & Bàn giao GPLX (`/exams/testing/licenses`)
Màn hình quản lý toàn bộ học viên đã thi **ĐẠT Sát hạch** qua **3 chặng trạng thái vòng đời bằng lái**:
`1. Chờ Sở cấp bằng (CHO_CAP)` -> `2. Đã có bằng tại TT (DA_VE_TT)` -> `3. Đã phát bằng HV (DA_TRA_HV)`.

#### 1. Khi Sở GTVT gửi danh sách Số hiệu GPLX và phôi bằng PET về Trung tâm
1. Chuẩn bị file Excel (`.xlsx, .xls, .csv`) có cột **`CCCD`** và cột **`Số GPLX`** (`gplx / số bằng / số hiệu`), tùy chọn cột `Ngày cấp / Ngày về`.
2. Bấm nút **`Import Số GPLX (.XLSX)`** -> Chọn file:
   - Hệ thống tự động điền Số hiệu GPLX cho từng học viên và **tự động chuyển trạng thái từ `Chờ Sở cấp bằng` sang `Đã có bằng tại TT` (`DA_VE_TT`)** (đồng bộ ngay lên `/students` để Tư vấn / Tuyển sinh thấy bằng đã về).
3. Bấm **`Xuất DS Ký Nhận`** để in cuốn sổ danh sách có sẵn cột trống **`Ký nhận`** đặt tại quầy phát bằng.

#### 2. Khi Học viên lên Trung tâm nhận bằng GPLX (Quy tắc Kiểm soát Công nợ Đỏ)
1. Gõ **Họ tên**, **CCCD** hoặc **Số GPLX** vào ô tìm kiếm.
2. **Kiểm tra cột Công nợ trước khi giao bằng**:
   - Nếu hiện huy hiệu xanh lá **`Hoàn tất`** (`Nợ = 0đ`): Bấm nút **`Trả bằng`** -> Kiểm tra ngày bàn giao, ghi tên người nhận (nếu nhận thay) -> Lưu chuyển sang **`Đã phát bằng HV` (`DA_TRA_HV`)**. Có thể tích chọn nhiều học viên hết nợ và bấm **`Xác nhận Đã trả bằng (HV hết nợ)`** để duyệt hàng loạt.
   - Nếu hiện **Huy hiệu cảnh báo ĐỎ `Nợ {Số tiền}đ`**:
     > [!CAUTION]
     > **Chốt chặn chống thất thoát học phí**: Học viên đang còn nợ học phí (`ConNo > 0`) sẽ bị hệ thống **tự động loại ra khỏi thao tác trả bằng hàng loạt** và **khóa cứng nút Lưu trả bằng lẻ** kèm khung cảnh báo đỏ rực!
     > - **Cách xử lý chuẩn**: Hướng dẫn học viên qua **Phòng Kế toán** đóng nốt phần công nợ còn thiếu. Ngay khi Kế toán cập nhật `Còn nợ = 0đ`, cảnh báo đỏ sẽ tự biến mất.
     > - **Trường hợp ngoại lệ có xác nhận của Kế toán**: Cán bộ phát bằng bắt buộc phải tích chọn cam kết chịu trách nhiệm: *"Tôi xác nhận Kế toán đã kiểm tra thu đủ hoặc duyệt cho phép bàn giao bằng GPLX cho học viên này"* và ghi rõ số phiếu thu/tên kế toán duyệt vào ô `Ghi chú bàn giao` thì hệ thống mới mở khóa cho lưu.

---

## V. NHÓM 4: QUẢN TRỊ KHO HỒ SƠ VẮNG / RỚT & SƠ ĐỒ NGĂN XẾP TỦ

### 1. Thiết lập Sơ đồ Ngăn xếp Tủ lưu kho (`/absent/storage`)
- Dùng để số hóa chính xác các ngăn tủ/cục hồ sơ vật lý chứa hồ sơ Vắng/Rớt tại phòng Khảo thí – Lưu trữ:
  - **Khởi tạo nhanh cả dãy tủ**: Bấm **`Tạo loạt`** -> Nhập Tiền tố tên `CỤC SỐ`, Mã `CS`, Từ số `1` đến `30`, Đệm `2 chữ số` -> Bấm **`Khởi tạo hàng loạt`** để tạo ngay `CỤC SỐ 01`..`CỤC SỐ 30`.
  - **Xem Sơ đồ Tủ trực quan**: Chế độ **`Sơ đồ Tủ`** hiển thị từng ngăn kèm thanh dung lượng (chuẩn 120 bộ/ngăn), tách rõ số bộ `TN` và `SH` đang nằm trong ngăn.
  - Bấm vào bất kỳ ngăn nào để mở **Cửa sổ Kiểm kê Ngăn**: Xem toàn bộ hồ sơ đang cất trong ngăn đó, hỗ trợ **`Chuyển ngăn`** hoặc chọn ngày thi mới để **`Xuất kho`** ngay tại chỗ.
  - *(Bảo vệ an toàn: Nếu đổi tên ngăn, toàn bộ hồ sơ bên trong tự động cập nhật theo tên mới; nếu ngăn đang còn hồ sơ, hệ thống chặn không cho xóa ngăn)*.

### 2. Quản lý Kho VR Tốt nghiệp (`/absent/graduation`) & Kho VR Sát hạch (`/absent/testing`)
Hai kho vận hành thống nhất theo quy trình **3 bước khép kín**:

#### Bước A — Tiếp nhận & Xếp hồ sơ vào Ngăn tủ
1. Sau mỗi kỳ thi TN hoặc KQSH, hồ sơ Vắng/Rớt đã tự động chảy vào kho ở mục **`Chưa xếp ngăn`** (nếu cần quét bù các kỳ cũ, bấm **`Tiện ích → Đồng bộ từ KQ Thi`** hoặc **`Nhập từ Excel`**).
2. Bấm vào thẻ KPI **`Chưa xếp ngăn`** để lọc toàn bộ hồ sơ mới về kho.
3. Cầm xấp hồ sơ giấy cất vào ngăn tủ thực tế (ví dụ `CỤC SỐ 05`), sau đó trên phần mềm tích chọn đúng các học viên đó -> Bấm nút **`Xếp ngăn`** trên thanh công cụ nổi -> Chọn `CỤC SỐ 05` -> Xác nhận. Khi cần rút hồ sơ giấy của ai, chỉ cần gõ CCCD/Tên là biết ngay hồ sơ nằm ở Cục số mấy!

#### Bước B — Theo dõi Cảnh báo Tồn kho quá hạn `> 60 ngày`
- Thẻ KPI thứ 5 **`Tồn kho > 60 ngày`** tự động đếm và gắn huy hiệu đỏ cho những học viên Vắng/Rớt đã nằm kho trên 2 tháng chưa đăng ký thi lại. Định kỳ hằng tuần, bấm vào thẻ này và bấm **`Tiện ích → Xuất danh sách Excel`** gửi cho Giáo viên / Bộ phận Tư vấn Zalo liên hệ nhắc học viên đăng ký thi lại trước khi hết hạn giấy khám sức khỏe hoặc hết hạn kết quả bảo lưu.

#### Bước C — Xuất kho & Đẩy thẳng vào Danh sách Dự thi lại
Khi học viên đăng ký thi lại (và đã hoàn tất đóng phí thi lại theo quy định của Phòng Kế toán):
1. Tìm học viên trong Kho VR (`TN` hoặc `SH`), tích chọn một hoặc nhiều học viên -> Bấm **`Xuất kho`** (hoặc nút **`Xuất kho & Xếp kỳ thi lại`** trên dòng học viên).
2. Trong hộp thoại hiện ra:
   - Chọn **`Ngày kỳ thi lại mục tiêu *`** (gợi ý sẵn các lịch thi `TN` hoặc `SH` sắp tới đã tạo ở `/exams/schedule`).
   - Giữ nguyên dấu tích ở ô **`Đồng thời xếp thẳng vào Danh sách dự thi {Tốt Nghiệp / Sát Hạch}`**.
   - Ghi chú biên lai đóng phí thi lại (nếu có) và bấm **`Xác nhận xuất kho`**.
3. **Kết quả liên thông tự động**:
   - Hồ sơ trong kho chuyển sang **`Đã xuất kho`** (ghi nhận ngày xuất & kỳ thi lại mục tiêu).
   - **Nếu là VR Tốt nghiệp**: Học viên xuất hiện ngay tại **Danh sách dự thi Tốt nghiệp (`/exams/graduation/students`)** của ngày thi mới, gắn nhãn `Thi lại`, xóa điểm trượt cũ.
   - **Nếu là VR Sát hạch**: Học viên xuất hiện ngay tại **Danh sách dự thi Sát hạch (`/exams/testing/students`)** của ngày thi mới, **tự động điền sẵn Nội dung sát hạch thi lại chuẩn** (bảo lưu các môn đã đạt ở kỳ trước, ví dụ `SH lại H+Đ`) để sẵn sàng nhận SBD mới và in Biên bản Sát hạch!
   - *(Nếu sau khi xuất kho học viên đột xuất xin hoãn không thi nữa, chỉ cần lọc tab `Đã xuất kho` và bấm nút **`Nhập lại kho`** trên dòng học viên đó để cất hồ sơ trở lại ngăn tủ cũ)*.

---

# PHẦN V: PHÒNG KẾ TOÁN (VAI TRÒ: KẾ TOÁN)

**Hệ thống Quản trị Đào tạo & Sát hạch Lái xe Đại Phát — Tiến Thành**
- **Đối tượng áp dụng**: Kế toán trưởng, Kế toán thu học phí, Kế toán thuế / Hoá đơn điện tử và Kế toán đối soát sân tập – sát hạch (`Role: Kế toán`).
- **Đặc quyền giao diện riêng trên Menu trái**: Hệ thống thiết kế khu vực **`Phòng Kế toán`** riêng biệt gồm `Hoá đơn điện tử`, `Đối soát Học phí TS` (`/admissions/students?dept=ke-toan`), `Lệ phí & Mã VietQR SH` (`/courses/qr-generator?dept=ke-toan`), đồng thời liên thông trực tiếp với bảng tính tiền **Thuê xe sân tập**, **Kho Vắng/Rớt** và **Chốt chặn công nợ đỏ trước khi bàn giao bằng GPLX**.

---

## I. TỔNG QUAN VAI TRÒ, DANH MỤC CHỨC NĂNG & LUỒNG KIỂM SOÁT TÀI CHÍNH

### 1. Trách nhiệm cốt lõi trong đường ống toàn Trung tâm
Phòng **Kế toán** là bộ phận **kiểm soát dòng tiền và khóa chốt công nợ xuyên suốt vòng đời của một học viên** từ ngày nộp hồ sơ cho đến ngày cầm bằng lái xe ra về:
1. **Đối soát & Thu học phí đầu vào**: Kiểm tra tình trạng thu học phí (`Đã thanh toán` / `Còn nợ`), nguồn tuyển sinh (`Văn phòng` hay `Bên Sân`), Đầu mối nộp hồ sơ; tiếp tục thu bổ sung và cập nhật công nợ ngay cả sau khi khóa học đã chốt chuyển sang `Đang đào tạo` (trong khi thông tin định danh pháp lý của học viên vẫn được khóa an toàn).
2. **Quản lý & Xuất Hoá đơn điện tử (`Mô tô & Ô tô`)**: Nhập lẻ hoặc Import bảng kê Excel Hoá đơn điện tử để hệ thống **tự động đối soát CCCD 12 số và đánh dấu tick `HĐĐT`** lên hồ sơ học viên toàn trung tâm (đồng thời tự điền bù Địa chỉ thiếu cho học viên).
3. **Đối soát Doanh thu Thuê xe Sân tập theo giờ quét QR**: Thiết lập đơn giá thuê xe theo hạng (`VNĐ/giờ`), kiểm tra nhật ký quét QR Check-in / Check-out thực tế và xuất bảng kê **`Dự thu`** vs **`Thực thu`** theo từng Giáo viên / Đầu mối.
4. **Đối soát Lệ phí Sát hạch & Mã VietQR ngân hàng**: Kiểm định bảng biểu phí sát hạch khớp với ảnh mã VietQR trong file Word của Sở (bóc tách số tiền chuẩn EMVCo Tag `54` & kiểm tra chống lệch CCCD trong mã QR), xuất bảng kê thu phí PDF / Link chia sẻ theo từng Giáo viên.
5. **Kiểm soát Công nợ cuối kỳ trước khi phát bằng GPLX**: Rà soát danh sách học viên thi Đạt Sát hạch nhưng còn nợ học phí (`ConNo > 0`); hệ thống tự động bật **Cảnh báo đỏ & Khóa trả bằng** tại bộ phận Cấp bằng cho đến khi học viên hoàn tất nghĩa vụ tài chính với Phòng Kế toán.

### 2. Sơ đồ luồng kiểm soát tài chính khép kín của Phòng Kế toán

```mermaid
flowchart TD
    A["1. Hồ sơ mới từ Tuyển sinh VP & Tuyển sinh Sân"] --> B["2. Đối soát Học phí & Nguồn nộp (/admissions/students?dept=ke-toan)"]
    B --> C{"Đã đóng đủ Học phí định mức?"}
    C -- "Đã đóng đủ" --> D1["Tick Đã thanh toán -> DaNop = Định mức, ConNo = 0"]
    C -- "Chưa đóng / Đóng thiếu" --> D2["Treo công nợ ConNo > 0 trên hồ sơ gốc"]

    D1 --> E["3. Quản lý & Import Hoá đơn điện tử (/invoices) -> Tự động Tick HĐĐT lên hồ sơ HV"]
    D2 --> E

    F["4. Thuê xe Sân tập quét QR vào/ra (/yard-practice)"] --> G["Mở Bảng kê Tính tiền -> Đối soát Dự thu & Thực thu theo Giáo viên"]

    H["5. Trước kỳ thi Sát hạch & Thi lại (/absent/*)"] --> I["Kiểm định Lệ phí & Mã VietQR chuẩn EMVCo (/courses/qr-generator?dept=ke-toan)"]
    I --> J["Xuất PDF / Link chia sẻ bảng thu lệ phí SH theo từng Đầu mối / Giáo viên"]

    E --> K["6. Học viên thi ĐẠT Sát hạch -> Chuyển sang Cấp bằng GPLX (/exams/testing/licenses)"]
    J --> K
    K --> L{"Kiểm tra ConNo trước khi trả bằng PET"}
    L -- "ConNo = 0 (Huy hiệu xanh Đủ học phí)" --> M["Cho phép Bộ phận Cấp bằng bàn giao GPLX bình thường"]
    L -- "ConNo > 0 (Huy hiệu ĐỎ Cảnh báo nợ)" --> N["Hệ thống KHÓA TRẢ BẰNG -> Yêu cầu HV qua Kế toán thu dứt điểm công nợ"]
```

### 3. Bảng tổng hợp các màn hình làm việc của `Phòng Kế toán`

| Khu vực trên Menu | Tên chức năng | Đường dẫn URL | Quyền hạn & Nghiệp vụ của Kế toán |
| :--- | :--- | :--- | :--- |
| **0. Bàn làm việc chung** | `Tổng quan` / `Lịch biểu` | `/`, `/calendar` | Theo dõi tiến độ các khóa khai giảng, bế giảng, lịch thi 2 cơ sở |
| **0. Bàn làm việc chung** | `Tra cứu Học viên` | `/students` | Xem hồ sơ 360° (Chỉ xem dữ liệu ĐT) + **Được quyền Tick/Bỏ tick cột `HĐĐT`** |
| **4. Phòng Kế toán** | `Hoá đơn điện tử` | `/invoices` | **Toàn quyền** Thêm, Sửa, Xóa, Import/Export Excel HĐĐT & Đồng bộ Tick HV |
| **4. Phòng Kế toán** | `Đối soát Học phí TS` | `/admissions/students?dept=ke-toan` | Lọc đối soát 500 hồ sơ mới nhất theo nguồn `VP` / `Sân`, trạng thái `TT`, `HĐ`, `HĐĐT` |
| **4. Phòng Kế toán** | `Lệ phí & Mã VietQR SH` | `/courses/qr-generator?dept=ke-toan` | Kiểm định file lệ phí & Word VietQR, đối soát số tiền EMVCo, xuất PDF theo GV |
| **1. Tuyển sinh & Sân tập** | `Hàng chờ / TS Mô tô / TS Ô tô` | `/admissions/queue`, `/moto`, `/oto` | Cập nhật thu học phí, công nợ & ghi chú tài chính *(Khóa sửa Họ tên/CCCD khi đã vào ĐT)* |
| **1. Tuyển sinh & Sân tập** | `Điều phối Sân tập` | `/yard-practice` & `/testing` | Cấu hình đơn giá thuê xe `VNĐ/giờ`, điều chỉnh giờ tính tiền & xuất Excel Bảng kê thu tiền |
| **3. Khảo thí & Sát hạch** | `Cấp bằng & Trả GPLX` | `/exams/testing/licenses` | **Chế độ Chỉ xem & Đối soát công nợ** trước khi trả bằng, lọc danh sách `Đang còn nợ` |
| **3. Khảo thí & Sát hạch** | `Hồ sơ Vắng / Rớt` | `/absent/graduation`, `/testing` | Theo dõi học viên đăng ký xuất kho thi lại để đối soát thu phí thi lại |
| **5. Văn thư & Lưu trữ** | `Theo dõi Sổ sách` / `Lưu trữ BC` / `Ổ NAS` | `/courses/records-tracking`, `/records/*`, `/nas` | Đối chiếu Hợp đồng/Phiếu thu, Báo cáo khóa/kỳ thi và truy cập chứng từ trên Ổ NAS |

---

## II. HƯỚNG DẪN CHI TIẾT CÁC CHỨC NĂNG NGHIỆP VỤ PHÒNG KẾ TOÁN

### Chức năng 1: Quản lý Hoá đơn điện tử — Mô tô & Ô tô (`/invoices`)

#### 1. Mục đích & Cơ chế đồng bộ thông minh
- Quản lý tập trung toàn bộ Hoá đơn điện tử đã phát hành cho học viên cả 2 hệ **Mô tô (`A1, A`)** và **Ô tô (`B-TD, B-SS, C1, C, D`)** tại cả 2 trung tâm (`Đại Phát` và `Tiến Thành`).
- **Tự động đối soát 2 chiều theo CCCD 12 số**:
  - Ngay khi Kế toán thêm mới hoặc Import Excel hoá đơn, hệ thống tự tìm học viên có cùng số CCCD trong bảng `App_HocVien_V2` để **bật dấu tick `Đã xuất HĐĐT`**, tự lấy `Mã khóa` gắn vào hoá đơn, và nếu hồ sơ học viên đang bị trống `Địa chỉ` thì tự lấy `Địa chỉ` trên hoá đơn điền bù vào hồ sơ học viên!

#### 2. Giải thích 4 Thẻ KPI & Thanh Bộ lọc
- **4 Thẻ KPI đầu trang**:
  1. **`Tổng hoá đơn điện tử`**: Tổng số lượng hoá đơn & Tổng doanh thu xuất hoá đơn (`₫`).
  2. **`Hoá đơn Mô tô (A1 · A)`**: Tổng số lượng & Tổng tiền khối Mô tô.
  3. **`Hoá đơn Ô tô (B · C · D)`**: Tổng số lượng & Tổng tiền khối Ô tô.
  4. **`Đã khớp & Tick trên QL Học viên`**: Số lượng hoá đơn đã khớp được với hồ sơ học viên trong khóa và tỷ lệ `% khớp CCCD`.
- **Thanh phân loại & tìm kiếm**:
  - 3 nút chuyển nhanh: **`Tất cả`** | **`Mô tô (A1/A)`** | **`Ô tô (B/C/D)`**.
  - Ô **`Tìm kiếm`**: Gõ Họ tên, Số CCCD, Nội dung lệnh chuyển khoản, Mã khóa hoặc Số hoá đơn -> Nhấn `Enter` (hoặc bấm nút **`Lọc`**).
  - Các bộ lọc chuyên sâu: **`Hạng`**, **`Tháng xuất`** (`Tháng MM/YYYY`), khoảng ngày **`Từ ngày` -> `Đến ngày`**, và **`Trạng thái Học viên`** (`✓ Đã khớp & tick HV` hoặc `Chưa có trong DS HV` — rất hữu ích để phát hiện học viên đã thu tiền xuất hoá đơn nhưng Tuyển sinh chưa nhập hồ sơ lên web!).

#### 3. Thao tác A — Thêm lẻ 1 Hoá đơn điện tử (Tự điền thông tin từ CCCD)
1. Bấm nút **`+ Thêm hoá đơn`** màu tím ở góc phải.
2. Tại ô **`Số CCCD (nhập để tự điền HV) *`**: Gõ đủ 12 số CCCD của học viên rồi nhấn phím `Tab` (click ra ngoài ô):
   - Hệ thống tự động tra cứu CSDL và **điền sẵn** `Họ và tên` (IN HOA), `Ngày sinh`, `Địa chỉ`, `Mã khóa`, `Phân loại`, `Hạng ĐT`, `Trung tâm` và **mức tiền mặc định chuẩn** (`A1 = 135.000đ`, `A = 235.000đ`, `Ô tô = 6.000.000đ` — Kế toán có thể gõ sửa lại đúng số tiền thực xuất).
3. Kiểm tra/nhập thêm:
   - **`Ngày xuất *`**, **`Số / Ký hiệu HĐĐT`**.
   - **`Hình thức xuất`** (ví dụ: `Chuyển khoản ĐP (XHĐ)` hoặc `Tiền mặt (XHĐ)`).
   - **`Lệnh chuyển khoản trung tâm`** (sao chép nội dung sao kê ngân hàng để sau này tra cứu đối chiếu).
4. Bấm **`Lưu & Tự động Tick HV`**.

#### 4. Thao tác B — Import Bảng kê Hoá đơn điện tử hàng loạt từ Excel (`.xlsx, .xls`)
1. Chuẩn bị file Excel bảng kê xuất từ phần mềm hoá đơn điện tử (hoặc bảng theo dõi kế toán). Hệ thống tự tìm sheet có chữ `HOÁ ĐƠN` (hoặc sheet đầu tiên) và tự dò dòng tiêu đề trong 15 dòng đầu có chứa cột **`CCCD`** và **`Họ tên`**.
   - **Các cột hệ thống tự động nhận diện**: `Ngày xuất`, `Số tiền / Thành tiền`, `Hạng`, `Tên học viên / Họ và tên`, `Ngày sinh`, `CCCD / CMND` *(nếu Excel làm mất số `0` ở đầu còn 11 số, hệ thống tự động bù lại số `0` chuẩn 12 số!)*, `Địa chỉ`, `Hình thức`, `Lệnh chuyển khoản / Nội dung`, `Mã khóa`, `Số hóa đơn / Số HĐ`.
2. Bấm nút **`Import Excel`** -> Chọn file `.xlsx` hoặc `.xls`.
3. Hệ thống tự động lọc chống trùng (bỏ qua những dòng trùng đồng thời `CCCD + Ngày xuất + Số tiền`), thêm mới toàn bộ hoá đơn hợp lệ và báo rõ: *"Đã thêm mới X hoá đơn (bỏ qua Y dòng trùng) và tự động tick sang Quản lý Học viên!"*.

#### 5. Thao tác C — Đồng bộ bù & Xuất báo cáo Excel
- **Khi nào bấm nút `Đồng bộ Tick HV`?**: Khi Kế toán xuất hoá đơn trước (lúc học viên mới chuyển khoản giữ chỗ), vài ngày sau Tuyển sinh mới nhập hồ sơ học viên vào khóa. Chỉ cần bấm **`Đồng bộ Tick HV`**, hệ thống sẽ quét khớp lại toàn bộ những hoá đơn đang ở trạng thái `Chưa xếp khóa` để tick xanh `Đã tick HV` ngay lập tức!
- **Xuất báo cáo**: Lọc theo Tháng / Khoảng ngày / Hệ Mô tô hoặc Ô tô -> Bấm **`Xuất Excel`** để tải file `Hoa_Don_Dien_Tu_{Loai}_{Ngay}.xlsx` gồm đầy đủ 14 cột phục vụ quyết toán nội bộ.

---

### Chức năng 2: Đối soát Học phí Tuyển sinh & Cập nhật Công nợ Khóa học (`/admissions/students?dept=ke-toan` & `/admissions/*`)

#### 1. Rà soát tổng hợp tại `Đối soát Học phí TS` (`/admissions/students?dept=ke-toan`)
1. Mở menu **`Phòng Kế toán → Đối soát Học phí TS`**.
2. Sử dụng các bộ lọc tài chính chuyên dụng:
   - **`Nguồn TK nhập`**: Tách riêng hồ sơ do **`🏢 Tuyển sinh Văn phòng`** nhập hay do **`🏁 Tuyển sinh bên Sân`** nhập để đối soát quỹ tiền mặt/chuyển khoản với từng bộ phận.
   - **`Trung tâm`**: `Đại Phát` hoặc `Tiến Thành`.
   - **`Loại / Hạng`** & **`Trạng thái / Hàng chờ`**.
   - Ô **`Tìm kiếm`**: Tìm theo tên **Đầu mối / Người nộp**, tên nhân viên nhập, hoặc tên/CCCD học viên.
3. Kiểm tra nhanh **3 cột dấu tích ở cuối bảng**:
   - Cột **`TT`** (*Thanh toán*): Dấu `✓` xanh báo hiệu học viên đã được xác nhận thu học phí (`DaNop > 0` / `Đã thanh toán`). Ô trống là hồ sơ chưa thu tiền.
   - Cột **`HĐ`** (*Hợp đồng*): Dấu `✓` báo hiệu đã nộp bản cứng Hợp đồng đào tạo.
   - Cột **`HĐĐT`** (*Hoá đơn điện tử*): Dấu `✓` báo hiệu đã xuất HĐĐT (rê chuột vào dấu `✓` để xem ngay ngày xuất và số tiền hoá đơn).

#### 2. Cập nhật thu học phí & Quy tắc Bảo vệ Hồ sơ sau khi chốt khóa
- Để cập nhật trạng thái đóng học phí của học viên trong từng khóa hoặc trong Hàng chờ, Kế toán mở trực tiếp khóa đó tại **`Tuyển sinh Mô tô`** (`/admissions/moto`), **`Tuyển sinh Ô tô`** (`/admissions/oto`) hoặc **`Hàng chờ Tuyển sinh`** (`/admissions/queue`):
  - Tích chọn **`Đã thanh toán` (`Đã TT`)**: Hệ thống tự động lấy **Định mức học phí chuẩn của hạng xe** (cấu hình tại bảng `App_CauHinh_Khoa`), ghi nhận `Đã nộp = Định mức` và **`Còn nợ = 0đ`**.
  - Bỏ tích **`Đã thanh toán`** (hoặc hồ sơ nợ phí): Hệ thống tự treo công nợ `Còn nợ = Định mức` để cảnh báo ở khâu trả bằng cuối khóa.

> [!IMPORTANT]
> **Cơ chế phân quyền thông minh riêng cho Phòng Kế toán khi khóa đã chuyển sang `Đang đào tạo`**:
> - Khi một khóa học đã chuyển sang trạng thái **`Chờ duyệt` / `Đang đào tạo` / `Đã bế giảng`**:
>   1. Tài khoản **Tuyển sinh** bị khóa hoàn toàn (không sửa/xóa được nữa).
>   2. Tài khoản **Phòng Kế toán** **VẪN ĐƯỢC MỞ QUYỀN** cập nhật các thông tin tài chính (`Đã thanh toán`, `Đã nộp`, `Còn nợ`, `Có Hợp đồng`, `Người nộp / Đầu mối`, `Ghi chú`) để thu công nợ bổ sung trong suốt quá trình học!
>   3. Đồng thời, hệ thống tự động **khóa cứng 4 trường nhân thân pháp lý (`Họ tên`, `Ngày sinh`, `Số CCCD`, `Số điện thoại`)** và **khóa nút Xóa học viên** đối với tài khoản Kế toán nhằm đảm bảo Kế toán thao tác thu tiền thoải mái mà không bao giờ sợ vô tình làm lệch dữ liệu báo cáo Sở GTVT.

#### 3. Tick nhanh trạng thái HĐĐT trên màn hình `Tra cứu Học viên` (`/students`)
- Khi tra cứu theo từng Khóa học tại `/students`, tất cả các cột tiến độ học tập 8 môn đều ở **`Chế độ Tra cứu (Chỉ xem)`**, riêng cột cuối cùng **`HĐĐT`** được mở khóa cho Phòng Kế toán để có thể tích chọn / bỏ tích đánh dấu xuất hoá đơn trực tiếp trên danh sách khóa.

---

### Chức năng 3: Đối soát Doanh thu Thuê xe Sân tập theo Giờ Quét QR (`/yard-practice`)

Khi bộ phận Điều phối Sân tập vận hành lịch đặt xe và quét mã QR Check-in (lúc nhận xe) / Check-out (lúc trả xe), toàn bộ số phút thực tập được ghi nhận tự động để Phòng Kế toán đối soát thu tiền.

#### Các bước lập Bảng kê & Quyết toán tiền thuê xe sân tập
1. Mở **`Tuyển sinh & Sân tập → Điều phối Sân tập → Lịch thuê xe sân tập`** (`/yard-practice`).
2. Bấm nút **`Tính tiền (SL)`** trên thanh công cụ phía trên để mở hộp thoại **`Bảng kê Giờ tập thực tế & Thu tiền Xe tập sân`**.
3. **Bước A — Thiết lập / Kiểm tra Đơn giá thuê xe theo giờ (`Khối 1`)**:
   - Kiểm tra ô đơn giá (`VNĐ / Giờ`) của từng hạng xe (`B-TD`, `B-SS`, `C1`...).
   - Nếu có điều chỉnh biểu giá mới, nhập số tiền mới rồi bấm **`Lưu đơn giá`** để hệ thống áp dụng tính thành tiền tự động.
4. **Bước B — Chọn kỳ quyết toán & Đầu mối cần thu (`Khối 2`)**:
   - Chọn **`Theo ngày đang xem`** (đối soát cuối ngày) hoặc chọn **`Theo khoảng ngày`** -> chọn `Từ ngày` đến `Đến ngày` -> bấm **`Tải dữ liệu`** (đối soát theo tuần/tháng).
   - Chọn một **Giáo viên / Đầu mối** cụ thể trong ô lọc nếu muốn xuất phiếu thu riêng cho giáo viên đó, hoặc để `Tất cả Giáo viên / Đầu mối`.
5. **Bước C — Đọc 4 Chỉ số Doanh thu & Kiểm tra ca lệch (`Khối 3, 4, 5`)**:
   - **`Tổng giờ tính tiền (Thực tập QR)`**: Tổng số giờ quy đổi từ thời gian quét QR thực tế.
   - **`Tổng dự thu`**: Tổng tiền của toàn bộ các ca đã đăng ký (bao gồm cả ca đang tập hoặc quên chưa bấm Check-out, không tính ca đã hủy).
   - **`Thực thu (Đã Check-out / Đã tập)`**: Số tiền chắc chắn đã chốt xong thời lượng tập.
   - *Xử lý trường hợp Giáo viên quên quét QR trả xe*: Nếu thấy `Dự thu` cao hơn `Thực thu`, xem bảng chi tiết bên dưới để tìm ca chưa Check-out -> Click vào ca đó trên lưới lịch -> Bấm **`Chốt Đã tập (Check-out hộ)`** hoặc nhập lại **`Giờ tính tiền`** thực tế (bước nhảy `0.25` giờ = 15 phút) kèm `Ghi chú điều chỉnh` rồi bấm **`Lưu điều chỉnh`**.
6. **Bước D — Xuất bảng kê Excel**:
   - Bấm nút **`Xuất Excel Bảng kê`** ở góc phải trên hộp thoại để tải file `.xlsx` gồm bảng Tổng hợp thu tiền theo từng Giáo viên và Nhật ký chi tiết từng ca tập.

---

### Chức năng 4: Đối soát Lệ phí Sát hạch & Kiểm định Mã VietQR (`/courses/qr-generator?dept=ke-toan`)

Trước mỗi kỳ thi Sát hạch (cả thí sinh thi mới lẫn thí sinh xuất kho Vắng/Rớt thi lại), Trung tâm Sát hạch phát hành bảng biểu phí và các file Word chứa mã VietQR nộp lệ phí cho từng thí sinh. Phòng Kế toán sử dụng công cụ này để **kiểm định độ chính xác của mã tiền VietQR** và tách bảng kê thu tiền theo từng Giáo viên / Đầu mối.

#### Quy trình 2 Bước đối soát tại `/courses/qr-generator?dept=ke-toan`
1. **Tại `Tab 1: Nhập File & Kiểm Định`** *(nếu Phòng Đào tạo chưa nạp sẵn vào CSDL)*:
   - Tải lên **File 1 (`DS Đầu Vào - Lệ phí` `.xlsx/.csv`)**, **File 2 (`DS Sát Hạch - Giáo viên / SĐT` `.xlsx/.csv`)** *(nếu lỡ chọn nhầm vị trí File 1 và File 2, hệ thống tự động nhận biết và đảo lại chuẩn xác)*, và **File 3 (`File Word / .ZIP chứa ảnh Mã VietQR`)**.
   - Bấm **`1. Đọc Dữ Liệu & Kiểm Định`** -> Kiểm tra 4 thẻ KPI (`Tổng hồ sơ`, `Đầy đủ`, `Thiếu Giáo viên`, `Thiếu / Lỗi QR`) -> Bấm **`2. Đồng Bộ Vào CSDL & Sang Bước 2`**.
2. **Tại `Tab 2: Thống Kê Đầu Mối & Xuất PDF`** *(đối soát thu phí trực tiếp trên CSDL)*:
   - Chọn **`Kỳ sát hạch`** trên dropdown (ví dụ `23/11/2026 (Moto)` hoặc kỳ Ô tô).
   - **Kiểm định an toàn tài chính bằng nút `Kiểm tra QR`**:
     - Bấm **`Chọn hết`** -> Bấm nút **`Kiểm tra QR`**.
     - Hệ thống giải mã trực tiếp cấu trúc ngân hàng **EMVCo TLV** bên trong từng mã VietQR để kiểm tra:
       1. Số CCCD nhúng trong nội dung chuyển khoản của mã VietQR **có khớp 100% với số CCCD của học viên hay không** (ngăn chặn tuyệt đối rủi ro dán nhầm mã QR khiến học viên này đóng lệ phí cho hồ sơ người khác!).
       2. Số tiền thực tế trong **EMVCo Tag `54`** có khớp với tổng lệ phí các môn thi (`Thi Luật`, `Mô phỏng`, `Thi Hình`, `Thi Đường`, `Lệ phí cấp GPLX`) trên bảng Excel hay không.
   - **Xử lý học viên xin hoãn nộp phí**: Tích chọn học viên hoãn thi -> Bấm nút **`Bỏ qua`** để loại số tiền của học viên đó ra khỏi **`Tổng tiền quét QR`** và không in vào phiếu thu của Giáo viên (khi học viên đóng lại, bấm **`Khôi phục`**).
   - **Phát hành bảng thu lệ phí cho từng Giáo viên / Đầu mối**:
     - Chọn tên Giáo viên ở cột bên trái (xem ngay số lượng học viên & **`Tổng tiền quét QR: ... đ`** của giáo viên đó) -> Bấm **`Tải PDF`** (khổ A4 ngang có sẵn mã VietQR từng học viên) hoặc bấm **`Link Chia Sẻ`** để copy đường link gửi qua Zalo cho Giáo viên tự mở xem và thu phí.
     - Hoặc bấm **`Xuất tất cả PDF theo Giáo viên (.ZIP)`** và **`Xuất Excel`** để lưu chứng từ kế toán cả kỳ sát hạch.

---

### Chức năng 5: Kiểm soát Công nợ Đỏ trước khi Bàn giao Bằng GPLX (`/exams/testing/licenses`)

Đây là **chốt chặn tài chính cuối cùng** bảo đảm không thất thoát học phí trước khi học viên nhận bằng lái xe:

1. Mở **`Khảo thí & Sát hạch → Sát hạch & Cấp bằng → 5. Cấp bằng & Trả GPLX`** (`/exams/testing/licenses`).
   - *(Tại màn hình này, tài khoản `Kế toán` được thiết kế ở **chế độ Chỉ xem & Đối soát công nợ** để tránh bấm nhầm trạng thái phát bằng vật lý của bộ phận Cấp bằng)*.
2. Tại thanh bộ lọc, chọn dropdown Công nợ: **`Đang còn nợ học phí (SL)`**.
   - Bảng lập tức lọc ra toàn bộ những học viên **đã thi ĐẠT Sát hạch** (đang chờ bằng về hoặc bằng đã về Trung tâm) nhưng trên hồ sơ gốc vẫn còn **`ConNo > 0`**, hiển thị bằng **Huy hiệu đỏ `Nợ X.XXX.XXXđ`**.
3. Bấm **`Xuất DS Ký Nhận`** để tải file Excel `Danh_Sach_Cap_Bang_GPLX.xlsx` (có đầy đủ cột `Đã nộp`, `Còn nợ học phí`, `Số GPLX`, `Giáo viên/Đầu mối`) gửi thông báo nhắc thu công nợ trước ngày trả bằng.
4. **Quy trình phối hợp giải tỏa công nợ khi học viên lên lấy bằng**:
   - Khi học viên có nợ lên quầy nhận bằng, phần mềm của cán bộ Cấp bằng sẽ **bị khóa đỏ không cho trả bằng** và hướng dẫn học viên sang Phòng Kế toán.
   - Kế toán kiểm tra phiếu thu/sao kê, mở hồ sơ học viên đó cập nhật **`Đã thanh toán` (`Còn nợ = 0đ`)** (hoặc xác nhận cho cán bộ Cấp bằng ghi số phiếu thu ngoại lệ). Ngay khi Kế toán lưu `Còn nợ = 0đ`, cán bộ Cấp bằng bấm **`Làm mới`** sẽ thấy huy hiệu chuyển sang màu xanh **`Đủ học phí`** và mở khóa bàn giao bằng ngay lập tức!

---

# PHẦN VI: BỘ PHẬN VĂN THƯ & LƯU TRỮ (VAI TRÒ: LƯU TRỮ)

**Hệ thống Quản trị Đào tạo & Sát hạch Lái xe Đại Phát — Tiến Thành**
- **Đối tượng áp dụng**: Chuyên viên Văn thư, Cán bộ Lưu trữ hồ sơ khóa học – kỳ thi, Quản lý hồ sơ pháp lý Giáo viên – Phương tiện và Quản lý Kho lưu trữ số NAS (`Role: Lưu trữ`).
- **Kiến trúc Lưu trữ Kép (`VPS + Synology NAS`)**: Toàn bộ tệp tin được tải lên từ Web Đào tạo đều được ghi đồng thời vào bộ đệm tốc độ cao trên máy chủ Web và đồng bộ tự động qua giao thức bảo mật **SFTP** về ổ đĩa mạng trung tâm **Synology NAS (`/Web_DaoTao_Files` & `/Backup_Server_D`)**, đảm bảo an toàn dữ liệu tuyệt đối phục vụ thanh tra, hậu kiểm nhiều năm.

---

## I. TỔNG QUAN VAI TRÒ, DANH MỤC CHỨC NĂNG & LUỒNG LƯU TRỮ

### 1. Trách nhiệm cốt lõi trong đường ống toàn Trung tâm
Bộ phận **Văn thư & Lưu trữ** chịu trách nhiệm **chuẩn hóa, kiểm định độ đầy đủ 100% và lưu trữ vĩnh viễn** toàn bộ hồ sơ pháp lý của Trung tâm theo đúng quy chuẩn thanh tra Sở GTVT và Phòng CSGT:
1. **Kiểm soát Bảng kiểm Sổ sách của từng Khóa học (`6 trụ cột với Ô tô / 5 trụ cột với Mô tô`)**: Đảm bảo mọi khóa từ lúc mở khóa đến lúc bế giảng không bị sót bất kỳ văn bản nào (*Quyết định, Báo cáo BC1/BC2, Giáo án, Bộ 4 Sổ đào tạo, Hợp đồng & Thanh lý, Thẻ đào tạo*), đặc biệt xử lý dứt điểm các khóa báo đỏ **`Cần bổ sung gấp`** (trước hoặc sau bế giảng 14 ngày).
2. **Lưu trữ Báo cáo phân tách đúng bản chất (`BC1 theo Khóa` vs `Tốt nghiệp, BC2, Sát hạch theo Kỳ thi`)**:
   - **`Lưu trữ BC1`**: Lưu **theo từng Mã khóa đào tạo** (6 đầu mục từ Thông báo chiêu sinh, QĐ mở khóa đến file XML/PDF BC1).
   - **`Lưu trữ Tốt nghiệp`**, **`Lưu trữ BC2`**, **`Lưu trữ Sát hạch`**: Lưu **theo từng Ngày Kỳ thi (`KY_TN_...`, `KY_SH_...`)** kèm kho biểu mẫu `.docx` xuất tự động và nút tải trọn bộ `.ZIP`.
3. **Quản trị Hồ sơ Pháp lý Nhân sự & Phương tiện trên NAS**: Lưu trữ và theo dõi hạn giấy tờ cho từng **Giáo viên (`9 mục`)**, **Nhân viên (`4 mục`)**, **Giấy tờ xe tập lái (`6 mục`)** và **Hình ảnh xe & Thiết bị DAT (`5 góc chụp`)**.
4. **Quản lý Công văn chung, Kho Tủ hồ sơ Vắng/Rớt, Cấp bằng & Khai thác Ổ NAS**: Lưu trữ công văn/quyết định hành chính chung, sắp xếp sơ đồ Ngăn/Cục tủ hồ sơ Vắng/Rớt vật lý, phối hợp trả bằng GPLX và khai thác trực tiếp kho dữ liệu gốc trên **Ổ NAS** (với cơ chế bảo mật cấp quyền theo từng máy tính `IP / MAC`).

### 2. Sơ đồ luồng kiểm định & lưu trữ hồ sơ chuẩn

```mermaid
flowchart TD
    A["1. Phòng Đào tạo mở khóa & Tuyển sinh bàn giao danh sách"] --> B["2. Lưu trữ BC1 THEO KHÓA (/records/exam-archive?tab=BC1)"]
    B -- "Tải lên mục số 5 (Hồ sơ BC1)" --> C["Tự động bật cờ HasBC1 = 1 trên Bảng Theo dõi Sổ sách Khóa"]

    D["3. Trong quá trình đào tạo: In Hợp đồng, Giáo án, 4 Sổ, Thẻ ĐT"] --> E["Bảng kiểm Theo dõi Sổ sách Khóa (/courses/records-tracking)"]
    C --> E
    E -- "Cảnh báo khóa <= 14 ngày sắp Bế giảng chưa đủ 100%" --> F["Mở Modal Kiểm tra & Tick sổ -> Bấm 6 lối tắt đi bổ sung ngay"]

    G["4. Tổ chức Kỳ thi Tốt nghiệp (Ô tô) & Kỳ thi Sát hạch (Ô tô + Mô tô)"] --> H1["Lưu trữ Tốt nghiệp THEO KỲ TN (?tab=TOT_NGHIEP - 13 mục)"]
    G --> H2["Lưu trữ BC2 THEO KỲ TN & KỲ SH (?tab=BC2 - 6 mục KQĐT & BC2)"]
    G --> H3["Lưu trữ Sát hạch THEO KỲ SH (?tab=SAT_HACH - 9 mục Mẫu 02,03,06,KQSH)"]

    I["5. Hồ sơ thường trực toàn Trung tâm"] --> I1["Hồ sơ GV (9 mục), NV (4 mục), Xe (6 mục + 5 góc ảnh) (/archive)"]
    I --> I2["Công văn & Quyết định chung (/records/documents)"]
    I --> I3["Sơ đồ Ngăn xếp Tủ Vắng/Rớt (/absent/storage) & Trả bằng GPLX (/exams/testing/licenses)"]

    H1 & H2 & H3 & I1 & I2 --> J["Đồng bộ SFTP hai chiều về Ổ NAS (/nas - Bảo vệ khóa ghi & Duyệt IP/MAC)"]
```

### 3. Bảng tổng hợp các màn hình làm việc của `Bộ phận Văn thư & Lưu trữ`

| Khu vực trên Menu | Tên chức năng | Đường dẫn URL | Vai trò & Quyền hạn của Văn thư – Lưu trữ |
| :--- | :--- | :--- | :--- |
| **0. Bàn làm việc chung** | `Tổng quan` / `Lịch biểu` / `Tra cứu HV` | `/`, `/calendar`, `/students` | Xem lịch khóa học, lịch thi và tra cứu tiến độ/bằng lái của học viên |
| **5. Văn thư & Lưu trữ** | `Theo dõi Sổ sách Khóa` | `/courses/records-tracking` | Kiểm tra & đánh dấu hoàn thành 6 nhóm sổ sách từng khóa, lọc khóa thiếu |
| **5. Văn thư & Lưu trữ** | `Lưu trữ Báo cáo → 1. Lưu trữ BC1` | `/records/exam-archive?tab=BC1` | Xuất mẫu Word & tải lên 6 văn bản mở khóa + BC1 **theo từng Khóa** |
| **5. Văn thư & Lưu trữ** | `Lưu trữ Báo cáo → 2. Lưu trữ Tốt nghiệp` | `/records/exam-archive?tab=TOT_NGHIEP` | Xuất 9 mẫu QĐ/BB Hội đồng (11.0–11.9) & lưu 13 mục **theo Kỳ Tốt nghiệp** |
| **5. Văn thư & Lưu trữ** | `Lưu trữ Báo cáo → 3. Lưu trữ BC2` | `/records/exam-archive?tab=BC2` | Lưu QĐ HTKH, KQĐT, PDKQĐT, BC2 đi & KQBC2 Sở duyệt **theo Kỳ TN / Kỳ SH** |
| **5. Văn thư & Lưu trữ** | `Lưu trữ Báo cáo → 4. Lưu trữ Sát hạch` | `/records/exam-archive?tab=SAT_HACH` | Lưu Mẫu 02, Mẫu 03, Mẫu 06 CSGT, KQSH, BBTH **theo Kỳ Sát hạch** |
| **5. Văn thư & Lưu trữ** | `Hồ sơ Lưu trữ GV & Xe` | `/archive?tab=teachers` & `?tab=cars` | Tải lên, xem trực tiếp PDF/Ảnh & kiểm soát đủ bộ hồ sơ GV, NV, Xe, DAT |
| **5. Văn thư & Lưu trữ** | `Công văn chung` | `/records/documents` | Lưu trữ & tra cứu Công văn chung, Quyết định chung của Trung tâm |
| **5. Văn thư & Lưu trữ** | `Ổ NAS (Backup_Server_D)` | `/nas` | Duyệt cây thư mục NAS, xem trước Excel/XML/PDF/Ảnh, tải `.ZIP` & tải tệp lên |
| **Phối hợp liên phòng** | `Hợp đồng` / `Giáo án & Sổ` / `Thẻ ĐT` / `Tạo mã QR` | `/records/contracts`, `/lesson-plans`, `/records/logbook`, `/courses/training-cards` | Hỗ trợ in ấn Hợp đồng, Sổ lên lớp, Thẻ đào tạo A4 & lưu trữ bản cứng |
| **Phối hợp Khảo thí** | `Cấp bằng GPLX` & `Kho Tủ Vắng/Rớt` | `/exams/testing/licenses`, `/absent/*` | Quản lý sơ đồ Ngăn xếp tủ hồ sơ Vắng/Rớt vật lý & cập nhật bàn giao GPLX |

---

## II. HƯỚNG DẪN CHI TIẾT CÁC CHỨC NĂNG CHUYÊN TRÁCH VĂN THƯ & LƯU TRỮ

### Chức năng 1: Theo dõi Sổ sách Khóa học (`/courses/records-tracking`)

#### 1. Hiểu rõ 6 Trụ cột Hồ sơ được hệ thống chấm điểm tự động trên mỗi khóa
Mỗi khóa học trên bảng được chấm tỷ lệ hoàn thành `0% -> 100%` dựa trên **6 trụ cột** đối với khóa **Ô tô** (riêng khóa **Mô tô** được miễn Thẻ đào tạo nên chấm trên **5 trụ cột**):

| Trụ cột trên bảng | Tiêu chí để hệ thống báo Xanh (`Đạt`) | Cơ chế tự động liên thông |
| :--- | :--- | :--- |
| **`1. Quyết Định`** | Đủ `5/5` văn bản mở khóa bắt buộc hoặc đã được Văn thư kiểm tra tick xác nhận | Tự động đếm số tệp đã tải lên trong thư mục `Quyet_dinh/{MaKhoa}` của tab `Lưu trữ BC1` |
| **`2. Báo Cáo (BC)`** | Đủ cả huy hiệu **`BC1`** và **`BC2`** (kèm `MK` - Báo cáo mở khóa) | Khi bạn tải tệp mục số 5 ở tab `Lưu trữ BC1`, cờ **`BC1`** ở đây **tự động bật xanh**! |
| **`3. Giáo Án & Xe/GV`** | Khóa đã được gán Giáo viên (và Xe với Ô tô) + Đã xuất/lưu bộ Giáo án | Tự động phát hiện gói `.zip` giáo án trên NAS (`Luu_Tru_Giao_an/.../{MaKhoa}.zip`) hoặc log in ấn |
| **`4. Sổ Sách (4 Sổ)`** | Đã in, ký đóng dấu và tick đủ **4 cuốn sổ**: *Sổ lên lớp LT, Sổ Thực hành, Sổ Điểm danh/DAT, Sổ cấp Chứng chỉ* | Văn thư mở Modal khóa bấm **`Tick đủ cả 4 sổ`** sau khi kiểm tra đủ bản cứng lưu tủ |
| **`5. Hợp Đồng & TL`** | Số bộ Hợp đồng / Thanh lý đã in đạt `>= Sĩ số khóa` hoặc được tick xác nhận đủ bản cứng | Tự động đếm số học viên đã in Hợp đồng từ nhật ký `print_logs` so với tổng sĩ số khóa |
| **`6. Thẻ ĐT`** | *(Mô tô: `Miễn thẻ`)* • **Ô tô**: Đã in phát Thẻ học viên tập lái A4 và tick xác nhận | Có lối tắt mở thẳng sang trang `Tạo Thẻ Đào Tạo Ô Tô A4` của đúng khóa đó |

#### 2. Quy trình rà soát hằng tuần cho Văn thư
1. Mở **`Văn thư & Lưu trữ → Theo dõi Sổ sách Khóa`** (`/courses/records-tracking`).
2. **Ưu tiên số 1 — Xử lý thẻ cảnh báo đỏ `Cần bổ sung gấp`**:
   - Bấm vào thẻ KPI thứ 4 **`Cần bổ sung gấp`**: Hệ thống lọc ngay các khóa **đã bế giảng** hoặc **chỉ còn dưới 14 ngày nữa là bế giảng** nhưng hồ sơ chưa đạt `100%`.
3. **Ưu tiên số 2 — Lọc theo từng loại giấy tờ đang thiếu**:
   - Dùng dropdown **`Lọc theo mục còn thiếu`** (ví dụ chọn `Thiếu Quyết định / BC1`, `Thiếu 4 Sổ`, `Thiếu Hợp đồng`...) để gom việc làm một lượt cho nhiều khóa.
4. **Thao tác kiểm tra & hoàn thiện trên từng khóa**:
   - Bấm nút **`Kiểm tra & Tick sổ`** ở cuối dòng khóa học -> Mở hộp thoại chi tiết của khóa đó:
     - Phía trên cùng có **6 nút lối tắt thông minh** truyền sẵn mã khóa: `1. Lưu trữ BC1`, `2. Mở Giáo án & Xuất Sổ`, `3. In Hợp đồng & Thanh lý`, `4. Phân công Xe & GV`, `5. Tạo Thẻ Đào Tạo Ô Tô A4`, `6. Mở Ổ NAS`. Thiếu mục nào, bấm thẳng nút đó để đi xuất/tải lên ngay!
     - Sau khi đã kiểm đủ hồ sơ giấy lưu tủ, tích xác nhận vào **Khối A** (Hồ sơ cứng & BC1/BC2), **Khối B** (4 Sổ sách — có nút `Tick đủ cả 4 sổ`), ghi chú nhắc việc vào **Khối 4** (nếu chờ chữ ký ai) -> Bấm **`Lưu Trạng Thái Sổ Sách`**.
5. Cuối tuần/tháng, bấm **`Xuất Excel (SL)`** trên góc phải để xuất báo cáo tình trạng sổ sách toàn trung tâm trình Ban Giám đốc.

---

### Chức năng 2: Lưu trữ Báo cáo — 4 Phân hệ Chuẩn (`BC1`, `Tốt nghiệp`, `BC2`, `Sát hạch`) (`/records/exam-archive`)

> [!IMPORTANT]
> **Nguyên tắc tổ chức lưu trữ cốt lõi của Trung tâm**:
> - **Chỉ có `1. Lưu trữ BC1` là lưu THEO TỪNG KHÓA ĐÀO TẠO** (vì mở khóa nào thì nộp thông báo chiêu sinh, quyết định mở khóa và BC1 cho riêng khóa đó).
> - **Cả 3 mục còn lại (`2. Lưu trữ Tốt nghiệp`, `3. Lưu trữ BC2`, `4. Lưu trữ Sát hạch`) đều lưu THEO NGÀY KỲ THI** (`Kỳ Tốt nghiệp` hoặc `Kỳ Sát hạch` — vì một kỳ thi TN hoặc SH có thể ghép học viên của nhiều khóa dự thi chung và nộp chung một bộ BC2 / hồ sơ kỳ thi!).

Màn hình hỗ trợ tải lên mọi định dạng hồ sơ nghiệp vụ (`.pdf, .doc, .docx, .xls, .xlsx, .xlsm, .csv, .xml, .zip, .txt, .jpg, .png` — dung lượng tới `50 MB/tệp`) và tự động đồng bộ SFTP về NAS.

#### 1. Tab `1. Lưu trữ BC1` (`Theo Khóa` — `/records/exam-archive?tab=BC1`)
1. Chọn bộ lọc Hệ (`Tất cả hạng` | `Khóa Ô tô` | `Khóa Mô tô`), gõ nhanh mã khóa vào ô tìm kiếm rồi chọn khóa trong dropdown **`-- Chọn Khóa đào tạo --`**.
2. Hoàn thiện **6 đầu mục hồ sơ của khóa** (5 mục bắt buộc + 1 mục bổ sung nếu có):
   - **Mục 1 (`Thông báo chiêu sinh`)**, **Mục 2 (`Quyết định mở khóa đào tạo`)**, **Mục 3 (`Báo cáo mở khóa`)**: Đều có sẵn nút **`Tải mẫu`** để tải ngay file Word `.docx` đã trộn tự động thông tin khóa học! Sau khi trình ký đóng dấu (scan PDF hoặc lưu bản chính thức), bấm **`Tải lên`** để lưu vào hệ thống.
   - **Mục 4 (`Kế hoạch & Tiến độ đào tạo khóa`)**: Tải file `.docx / .xlsx / .pdf`.
   - **Mục 5 (`Báo cáo BC1 / ĐKKH & Danh sách học viên nộp Sở`)**: Tải file `.xml / .zip / .pdf / .xlsx` kết xuất từ phần mềm Sở. *(Ngay khi tải xong mục này, tiến độ `BC1` bên trang Theo dõi Sổ sách tự động chuyển sang Hoàn thành!)*.
   - **Mục 6 (`QĐ / Kế hoạch ĐT bổ sung Xe, GV, DAT - Nếu có`)**: Mục tùy chọn dùng khi khóa có công văn điều chỉnh bổ sung giáo viên/xe giữa khóa.

#### 2. Tab `2. Lưu trữ Tốt nghiệp` (`Theo Kỳ TN` — `/records/exam-archive?tab=TOT_NGHIEP`)
1. Chọn **`-- Chọn Kỳ Tốt nghiệp --`** trên dropdown. *(Nếu muốn mở trước một ngày kỳ thi chưa có trong danh sách, bấm nút **`+ Thêm ngày kỳ thi`** -> nhập ngày `dd-mm-yyyy` & tên kỳ -> bấm **`Mở kỳ lưu trữ này`**)*.
2. Hoàn thiện **13 đầu mục hồ sơ kỳ thi Tốt nghiệp Ô tô**:
   - **Nhóm A — Bộ Quyết định & Biên bản Hội đồng thi (`9 văn bản từ 11.0 đến 11.9`)**:
     - Gồm: `11.0 Bìa bộ QĐ`, `11.1 QĐ thành lập Hội đồng`, `11.2 QĐ Ban chức năng coi & chấm thi`, `11.3 BB họp Hội đồng lần 1`, `11.4 QĐ công nhận thí sinh đủ ĐK`, `11.5 Thông báo tổ chức kỳ TN`, `11.6 BB họp Hội đồng lần 2`, `11.7 BB tổng hợp kết quả kỳ TN`, `11.8/11.9 QĐ công nhận KQ & cấp Giấy CN HTKH`.
     - **Tiện ích tự động**: Cả 9 mục này đều có nút **`Tải mẫu`** xuất sẵn biểu mẫu Word chuẩn để Văn thư/Khảo thí điền ký nhanh!
   - **Nhóm B — Danh sách & Bảng điểm (`4 mục`)**: `Danh sách thí sinh dự kiểm tra HTKH`, `Bảng tổng hợp kết quả thi HTKH & Điểm phòng thi`, cùng 2 mục tùy chọn (`Báo cáo hoàn thành DAT/Mô phỏng`, `Bản lưu Giấy xác nhận HTKH & Sổ theo dõi`).

#### 3. Tab `3. Lưu trữ BC2` (`Theo Kỳ TN & SH` — `/records/exam-archive?tab=BC2`)
1. Chọn bộ lọc loại kỳ (`Tất cả` | `Theo Kỳ Tốt nghiệp` | `Theo Kỳ Sát hạch`), sau đó chọn đúng kỳ thi trên dropdown (hoặc bấm `+ Thêm ngày kỳ thi`).
2. Tải lên tuần tự **6 đầu mục hồ sơ Báo cáo 2 đi & về**:
   1. `1. Quyết định công nhận Hoàn thành khóa học (QĐ HTKH)` (`.docx / .pdf / .zip`)
   2. `2. File Kết quả đào tạo gửi Sở (KQĐT)` (`.xml / .zip`)
   3. `3. File Phê duyệt KQĐT Sở trả về (PDKQDT)` (`.xml / .zip`)
   4. `4. File Kết xuất Báo cáo 2 gửi Sở (BC2 đi)` (`.xml / .zip`)
   5. `5. File Kết quả thẩm định BC2 từ Sở trả về (KQBC2)` (`.xml / .zip`)
   6. `6. Báo cáo tổng hợp & Sổ theo dõi KQHT đợt thi` *(Tùy chọn — `.xlsx / .pdf / .zip`)*

#### 4. Tab `4. Lưu trữ Sát hạch` (`Theo Kỳ SH` — `/records/exam-archive?tab=SAT_HACH`)
1. Chọn **`-- Chọn Kỳ Sát hạch --`** (hoặc bấm `+ Thêm ngày kỳ thi`).
2. Tải lên **9 đầu mục hồ sơ kỳ Sát hạch**:
   - **Trước kỳ sát hạch (`Nhóm A`)**: `1. Mẫu 02 — Báo cáo đề nghị tổ chức SH`, `2. Mẫu 03 — Danh sách thí sinh dự SH`, `3. Mẫu 06 CSGT — DS thí sinh dự SH để cấp GPLX`, `4. Mẫu Thống kê thí sinh & DS ghép tay lái / SBD`, `5. Biên bản kiểm tra hồ sơ dự SH`, `6. DS chốt thanh toán lệ phí & File Mã QR` *(tùy chọn)*.
   - **Sau kỳ sát hạch (`Nhóm B`)**: `7. Bảng điểm Kết quả Sát hạch chính thức (File KQSH)`, `8. Biên bản tổng hợp kết quả kỳ Sát hạch (BBTH ký đóng dấu)`, `9. Hồ sơ Biên bản SH học viên / BC đề nghị cấp bằng & DS Vắng rớt` *(tùy chọn)*.

#### 5. Tải trọn bộ hồ sơ phục vụ Đoàn kiểm tra trong 1 cú click
- Ở bất kỳ tab nào trong 4 tab trên, ngay khi đã có tệp lưu trữ, góc trên bên phải sẽ xuất hiện nút màu đen **`Tải trọn bộ (.ZIP)`**. Khi Đoàn thanh tra yêu cầu xuất trình hồ sơ của Khóa `K05` hoặc Kỳ Sát hạch `23-11-2026`, Văn thư chỉ cần chọn khóa/kỳ đó và bấm **`Tải trọn bộ (.ZIP)`** là có ngay toàn bộ tập hồ sơ đầy đủ, đặt tên chuẩn hóa!

---

### Chức năng 3: Hồ sơ Lưu trữ Giáo viên, Nhân viên & Phương tiện (`/archive`)

Màn hình số hóa toàn bộ hồ sơ nhân sự và đội xe của cả 2 cơ sở (`Đại Phát` | `Tiến Thành`), chia làm **2 nhóm trên Menu trái** tương ứng **4 chế độ lưu trữ**:

#### 1. Hồ sơ Nhân sự (`/archive?tab=teachers` & `?tab=staff`)
- Chuyển đổi bằng nút gạt trên đầu trang giữa:
  - **`Giáo viên (9 mục)`**:
    1. `CCCD` • 2. `GPLX` • 3. `Bằng tốt nghiệp` • 4. `Chứng chỉ Nghiệp vụ sư phạm (NVSP)` • 5. `Giấy chứng nhận Giáo viên dạy thực hành (GVTH)` • 6. `Sơ yếu lý lịch` • 7. `Đơn xin việc` • 8. `Giấy khám sức khỏe` • 9. `Hợp đồng lao động`.
  - **`Nhân viên (4 mục)`**:
    1. `Sơ yếu lý lịch` • 2. `Đơn xin việc` • 3. `Giấy khám sức khỏe` • 4. `Hợp đồng lao động`.

#### 2. Hồ sơ Phương tiện & Hình ảnh DAT (`/archive?tab=cars` & `?tab=car_images`)
- Chuyển đổi bằng nút gạt trên đầu trang giữa:
  - **`Giấy tờ xe (6 mục)`** (`.pdf, .png, .jpg, .webp`):
    1. `Cà vẹt xe (Đăng ký xe)` • 2. `CCCD chủ xe` • 3. `Giấy chứng nhận đăng kiểm` • 4. `Giấy chứng nhận bảo hiểm` • 5. `Giấy thế chấp ngân hàng (nếu có)` • 6. `Hợp đồng thuê xe`.
  - **`Hình ảnh & DAT (5 góc)`** (`.jpg, .png, .webp`):
    1. `Hình chụp mặt trước` • 2. `Hình chụp mặt sau` • 3. `Hình chụp bên trái` • 4. `Hình chụp bên phải` • 5. `Hình chụp thiết bị DAT lắp trên xe`.

#### 3. Cách thao tác tải lên, xem trực tiếp & theo dõi hạn giấy tờ
1. Chọn cơ sở **`Đại Phát`** hoặc **`Tiến Thành`**, chọn bộ lọc **`Chưa có hồ sơ`** hoặc **`Chưa đủ hồ sơ`** để biết ngay giáo viên nào / xe nào đang thiếu giấy tờ scan.
2. Click vào thẻ của Giáo viên hoặc Biển số xe -> Mở **Không gian Lưu trữ 2 Cột (`ArchiveWorkspaceModal`)**:
   - **Cột trái**: Chọn từng đầu mục giấy tờ -> Bấm tải tệp hoặc **kéo-thả trực tiếp nhiều file PDF/Ảnh** vào mục đó (cũng có thể cập nhật Ảnh đại diện Avatar cho Giáo viên/Xe).
   - **Cột phải**: Xem trực tiếp file PDF và Hình ảnh ngay trên web mà không cần tải về (hỗ trợ Phóng to `50% -> 300%`, Xoay ảnh `90°` nếu ảnh chụp bị ngang, chuyển trang `< / >`, Tải xuống hoặc Xóa tệp cũ khi thay giấy tờ gia hạn mới).
3. **Lưu ý gia hạn giấy tờ định kỳ**:
   - Trên tiêu đề hồ sơ Xe hiển thị rõ **`Hạn GPTL`** (Giấy phép tập lái) và **`Hạn DAT`**. Khi hệ thống phát cảnh báo vàng **`Sắp hết hạn (<= 30 ngày)`** hoặc đỏ **`Quá hạn`** trên Chuông thông báo hệ thống (và tại danh sách `/teachers`, `/cars`), Văn thư phối hợp Phòng Đào tạo thu bản scan giấy tờ mới tải đè/bổ sung vào đây và cập nhật ngày hạn mới.

---

### Chức năng 4: Công văn chung & Quyết định chung (`/records/documents`)

- **Mục đích**: Lưu trữ tập trung các văn bản hành chính dùng chung không gắn riêng với một khóa học lẻ (ví dụ: Công văn chỉ đạo từ Sở GTVT / Cục Đường bộ, Quy chế trung tâm, Quyết định bổ nhiệm, Thông báo nghỉ lễ...).
- **Cách thao tác**:
  1. Chọn tab **`Tất cả`**, **`Công văn chung`** hoặc **`Quyết định chung`**.
  2. Bấm nút **`Tải Công văn`** (màu tím) hoặc **`Tải Quyết định`** (màu xanh lá) — hoặc **kéo-thả trực tiếp nhiều file** (`.pdf, .doc, .docx, .xls, .xlsx, .png, .jpg`) vào bảng.
  3. Khi cần tìm văn bản cũ: Lọc theo định dạng (`PDF`, `Word`, `Excel`, `Hình ảnh`) và gõ số hiệu hoặc từ khóa tên văn bản vào ô **`Tìm tên văn bản, số hiệu...`** -> Bấm **`Mở xem`** trực tiếp trên trình duyệt hoặc **`Tải`**.

---

### Chức năng 5: Khai thác Ổ NAS (`Backup_Server_D` & `Kho tệp Web`) và Quy trình Xin cấp quyền Máy tính (`/nas`)

Màn hình `/nas` cho phép Văn thư – Lưu trữ duyệt trực tiếp cây thư mục của ổ đĩa mạng Synology NAS ngay trên trình duyệt web mà không cần cài phần mềm FTP hay mở mạng SMB nội bộ.

#### 1. Quy trình Xin cấp quyền IP / MAC lần đầu trên máy tính làm việc
Vì ổ NAS chứa toàn bộ dữ liệu gốc nhạy cảm của Trung tâm, hệ thống áp dụng **Hàng rào bảo mật phần cứng theo từng máy tính (`MAC-ID + IP`)**:
1. Lần đầu tiên bạn mở `/nas` trên máy tính làm việc (hoặc khi mạng văn phòng đổi sang đường truyền IP mới nếu Admin đang bật khóa chặt IP), màn hình sẽ hiện cổng **`Kiểm Soát Quyền Truy Cập Ổ NAS Theo Máy Tính (IP / MAC)`**.
2. Bạn điền 2 thông tin:
   - **`Tên máy tính / Vị trí làm việc *`**: Ghi rõ để Admin nhận biết (ví dụ: `Máy Văn thư Lưu trữ - Bàn số 2`).
   - **`Lý do / Nhu cầu truy cập Ổ NAS`**: Ví dụ `Tra cứu và lưu trữ hồ sơ BC1, BC2, scan giấy tờ GV & Xe`.
3. Bấm **`Gửi yêu cầu cấp quyền truy cập`**:
   - Yêu cầu được báo đỏ ngay lên màn hình của **Admin**.
   - Bạn giữ nguyên trang (hệ thống tự kiểm tra ngầm mỗi **7 giây**, hoặc bấm `Kiểm tra phê duyệt ngay`). Ngay khoảnh khắc Admin bấm `Cho phép (Allow)`, cửa sổ duyệt Ổ NAS sẽ tự động mở ra và ghi nhớ máy tính của bạn cho các lần làm việc sau!

#### 2. Hướng dẫn sử dụng 2 Phân vùng & Các công cụ xem trước thông minh trên Ổ NAS
1. **Chuyển đổi giữa 2 Phân vùng gốc**:
   - **`Backup Server D` (`/Backup_Server_D`)**: Kho dữ liệu lịch sử & sao lưu từ Server D (chứa toàn bộ thư mục Khóa cũ, Kết xuất XML BC1/BC2, kho ảnh gốc `ANH_CM`, mẫu biểu FPT...).
     - *Cơ chế chống xóa/ghi đè nhầm*: Mặc định phân vùng này luôn bật **`Khóa bảo vệ: Bật`**. Với tài khoản `Lưu trữ` (được phép Tạo thư mục & Tải tệp lên), khi cần chép thêm tài liệu vào đây bạn phải bấm nút công tắc mở sang **`Đã mở khóa ghi`** trước khi tải lên. *(Quyền Đổi tên và Xóa tệp gốc trên NAS chỉ dành riêng cho tài khoản `Admin` để phòng ngừa mất dữ liệu)*.
   - **`Kho tệp Web Đào tạo` (`/Web_DaoTao_Files`)**: Chứa toàn bộ cây thư mục tệp đính kèm do các phòng ban tải lên từ hệ thống Web.
2. **Tìm kiếm nhanh & `Tìm sâu` toàn cây thư mục**:
   - Gõ từ khóa vào ô tìm kiếm để lọc tức thì trong thư mục đang mở.
   - Bấm nút **`Tìm sâu`** để hệ thống quét đệ quy xuyên qua 4 tầng thư mục con bên dưới nhằm tìm chính xác file theo Mã khóa, Ngày kỳ thi hoặc Tên học viên.
3. **Xem trước trực tiếp trên Web (Không cần tải về máy)**:
   - Click thẳng vào bất kỳ tệp nào để mở cửa sổ Xem trước (dùng phím mũi tên `←` / `→` để lướt nhanh qua các file kế tiếp, nhấn `Esc` để đóng):
     - **File Excel / CSV (`<= 25 MB`)**: Xem trực tiếp từng Sheet bảng tính kèm ô tìm kiếm lọc dòng ngay trên web!
     - **File XML BC1 / BC2 của Sở**: Hệ thống tự động thu gọn các đoạn mã ảnh chân dung Base64 dài thành dòng tóm tắt gọn gàng, giúp mở file XML nặng hàng chục MB mượt tức thì để tra cứu thẻ `CCCD / HỌ TÊN` không bao giờ treo máy!
     - **File PDF & Hình ảnh**: Đọc trực tiếp PDF, phóng to/thu nhỏ `40% -> 350%` và xoay ảnh `90°`.
4. **Tải hàng loạt dưới dạng `.ZIP`**:
   - Tích chọn nhiều tệp và thư mục -> Bấm **`Tải xuống .ZIP`** để hệ thống nén trực tiếp trên máy chủ và tải về 1 gói duy nhất.

---

# PHẦN VII: BỘ PHẬN TƯ VẤN & CSKH (ZALO OA) (VAI TRÒ: TƯ VẤN)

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

---

# PHẦN VIII: QUẢN TRỊ HỆ THỐNG (ADMIN) (VAI TRÒ: ADMIN)

**Hệ thống Quản trị Đào tạo & Sát hạch Lái xe Đại Phát — Tiến Thành**
- **Đối tượng áp dụng**: Ban Giám đốc & Quản trị viên Hệ thống (`Role: Admin`).
- **Đặc quyền tối cao & Cơ chế bảo vệ**: Tài khoản `Admin` sở hữu toàn quyền truy cập trên tất cả **8 khu vực phòng ban**, là vai trò duy nhất được mở khu vực **`Quản trị Hệ thống (/settings)`**, **`Cấu hình & Webhook Zalo OA (/zalo-oa/config)`**, phê duyệt **Mã OTP Thiết bị đăng nhập mới**, phê duyệt **Cặp máy tính IP/MAC truy cập Ổ NAS** và cấp phép **In lại sổ sách đào tạo**. Hệ thống tích hợp sẵn khóa an toàn chống Admin tự khóa hoặc tự hạ quyền của chính mình.

---

## I. TỔNG QUAN VAI TRÒ, KIẾN TRÚC BẢO MẬT 3 LỚP & DANH MỤC CHỨC NĂNG ADMIN

### 1. Trách nhiệm cốt lõi của Quản trị Hệ thống (`Admin`)
1. **Quản trị Nhân sự & Nhãn nguồn Hồ sơ (`/settings` → Tab `Tài khoản`)**: Khởi tạo tài khoản cho nhân viên 8 phòng ban, gán đúng `Nhóm quyền (RBAC)` và **`Bộ phận / Nguồn hồ sơ`** (`Tuyển sinh Văn phòng` hay `Tuyển sinh Sân`), đặt lại mật khẩu và khóa tức thời nhân sự nghỉ việc (thu hồi phiên đăng nhập ngay lập tức).
2. **Điều chỉnh Ma trận Phân quyền Động (`RBAC` — 24 phân hệ × 8 vai trò)**: Bật/tắt quyền truy cập từng phân hệ cho từng phòng ban ngay trên giao diện web, áp dụng tức thời toàn hệ thống mà không cần khởi động lại máy chủ.
3. **Vận hành Hàng rào Bảo mật Thiết bị 2 Lớp (`OTP Đăng nhập` + `IP/MAC Ổ NAS`)**:
   - **Lớp 1 — Bảo mật OTP Thiết bị Đăng nhập & Bot Telegram Admin**: Mọi nhân viên đăng nhập trên máy tính lạ / trình duyệt mới đều bị chặn ở màn hình chờ OTP; Admin duyệt cấp mã 6 số ngay trên điện thoại qua **Telegram Bot** (hoặc trên Web) và có thể thu hồi quyền máy tính từ xa bất kỳ lúc nào.
   - **Lớp 2 — Kiểm soát IP / MAC truy cập Ổ NAS (`/nas`)**: Phê duyệt từng máy tính cụ thể được phép đọc kho dữ liệu gốc Synology NAS (hỗ trợ khóa chặt theo cả `Máy + Địa chỉ IP` hoặc cho phép `IP động`), cũng là vai trò duy nhất có quyền Đổi tên / Xóa tệp trên NAS.
4. **Thiết lập Định mức Đào tạo – Học phí & Hạ tầng CSDL – API**: Cấu hình định mức học phí chuẩn 8 hạng xe (căn cứ tính công nợ toàn trung tâm), định mức học viên/xe, mở khóa cấu hình SQL Server / Google Sheets / Drive bằng mật khẩu Admin, và quản lý OAuth Token / Webhook Zalo OA.

### 2. Sơ đồ kiến trúc phân quyền & bảo mật đa tầng dưới quyền điều khiển của Admin

```mermaid
flowchart TD
    A["Nhân sự đăng nhập tại /login"] --> B{"Lớp 1: Máy tính đã được Admin tin cậy (TRUSTED)?"}
    B -- "Máy mới / Lạ (Khi bật Bảo mật OTP)" --> C["Chặn tại Bước 2 OTP -> Bắn tin nhắn về Bot Telegram Admin"]
    C -- "Admin bấm Xác nhận trên Telegram / Web (/settings?tab=bao_mat_otp)" --> D["Cấp mã OTP 6 số (Hiệu lực 10 phút) -> Máy được ghi nhận TRUSTED"]
    B -- "Máy đã TRUSTED (hoặc TK Admin)" --> E["Vào Hệ thống theo Ma trận Phân quyền Động RBAC (24 phân hệ x 8 vai trò)"]
    D --> E

    E --> F1["Tác vụ thường ngày theo Phòng ban (Tuyển sinh, Đào tạo, Khảo thí, Kế toán, Tư vấn...)"]
    E --> F2["Truy cập Kho dữ liệu gốc Ổ NAS (/nas)"]
    F2 --> G{"Lớp 2: Máy + Địa chỉ IP đã được duyệt NAS?"}
    G -- "Chưa duyệt hoặc bị đổi IP mạng lạ" --> H["Chặn cổng IP/MAC NAS -> Nhân viên gửi yêu cầu kèm Tên máy & Lý do"]
    H -- "Admin bấm Cho phép tại nút Cấp quyền IP/MAC (/nas)" --> I["Mở quyền truy cập NAS (Nhân viên chỉ Xem/Tải; Lưu trữ/ĐT được Tải lên; Chỉ Admin được Xóa)"]
    G -- "Đã duyệt hợp lệ" --> I

    AdminAct["Admin bấm Khóa TK hoặc Thu hồi quyền Thiết bị"] -. "Xóa Cache phiên tức thì (<15s)" .-> Kick["Cưỡng bức đăng xuất máy nhân viên ngay lập tức!"]
```

### 3. Bảng tổng hợp các khu vực quản trị chuyên biệt của `Admin`

| Phân khu quản trị | Tên màn hình / Tab | Đường dẫn URL | Chức năng cốt lõi |
| :--- | :--- | :--- | :--- |
| **Cấu hình Hệ thống** | `Tab 1: Tham số Đào tạo` | `/settings` | Định mức HV/xe (`B=5, C=8`), **Định mức Học phí 8 hạng**, Khung ngày ĐT & km DAT |
| **Cấu hình Hệ thống** | `Tab 2: Tài khoản` | `/settings` (`UsersTab`) | Tạo tài khoản, đổi nóng Nhóm quyền & Bộ phận nguồn hồ sơ, Đổi mật khẩu, Khóa TK |
| **Cấu hình Hệ thống** | `Tab 3: Bảo mật OTP & Tele` | `/settings?tab=bao_mat_otp` | Bật/tắt OTP máy lạ, kết nối Bot Telegram Admin, cấp OTP 6 số & thu hồi thiết bị |
| **Cấu hình Hệ thống** | `Tab 4: Kết nối CSDL` | `/settings` (`csdl`) | Xem/mở khóa bằng MK Admin cho cấu hình SQL Server, Google Sheets, Drive, Zalo API |
| **Cấu hình Hệ thống** | `Tab 5: Phân quyền (RBAC)` | `/settings` (`phan_quyen`) | Ma trận phân quyền động **24 phân hệ × 8 vai trò**, lưu nóng & khôi phục mặc định |
| **Cấu hình Hệ thống** | `Tab 6: Thông báo` | `/settings` (`thong_bao`) | Bật/tắt & bấm `Test` 6 luồng thông báo đẩy trên trình duyệt |
| **Bảo mật Ổ NAS** | `Cấp quyền & Lịch sử IP/MAC` | `/nas` | Duyệt/từ chối/thu hồi máy tính truy cập NAS, khóa IP tĩnh/động, mở khóa xóa tệp NAS |
| **Hạ tầng Zalo OA** | `Cấu hình & Webhook Zalo` | `/zalo-oa/config` | Quản lý App ID, Secret Key, làm mới OAuth v4 Token, kiểm tra 6 mẫu ZNS & Webhook |
| **Kiểm soát Đặc biệt** | `Nhật ký In & Duyệt khóa` | `/records/logbook?tab=logs`, `/courses/approval` | Cấp phép mở khóa **In lại sổ sách** cho Đào tạo; toàn quyền duyệt/mở khóa mọi khóa học |

---

## II. HƯỚNG DẪN CHI TIẾT 6 TAB TRONG `CẤU HÌNH HỆ THỐNG` (`/settings`)

### Tab 1: Tham số Đào tạo (`Định mức Phân bổ, Học phí & Thời gian`)
1. **Khối `Định mức Phân bổ`**:
   - Thiết lập số lượng học viên tối đa gán trên 1 xe / 1 giáo viên: Mặc định **`Hạng B1, B2 = 5 HV/xe`**, **`Hạng C = 8 HV/xe`**.
2. **Khối `Định mức Học phí` *(Cực kỳ quan trọng — Căn cứ tính Công nợ toàn Trung tâm)***:
   - Gồm 8 ô nhập mức học phí chuẩn (`VNĐ`) cho 8 hạng: **`Hạng B-SS`**, **`Hạng B-TD`**, **`Hạng C1`**, **`Hạng C`**, **`Hạng D2`**, **`Hạng D`**, **`Hạng A1`**, **`Hạng A`**.
   - Khi sửa mức học phí tại đây và bấm **`Lưu Cấu Hình`** ở góc trên phải, giá trị được cập nhật trực tiếp vào bảng `App_CauHinh_Khoa` — mọi hồ sơ tuyển sinh mới hoặc đối soát công nợ của Phòng Kế toán sẽ áp dụng định mức mới này.
3. **Khối `Khung thời gian Đào tạo`**:
   - Thiết lập tham số chuẩn: `Thời gian Lý thuyết (Hạng B)` (mặc định `15` ngày), `Thời gian Thực hành (Hạng B)` (`80` ngày), `Số km DAT tối thiểu (B1, B2)` (`810` km).

---

### Tab 2: Quản lý Tài khoản Nhân sự (`Tài khoản`)

#### 1. Quy trình Tạo tài khoản mới cho nhân viên (Phân biệt rõ `Nhóm quyền` & `Bộ phận nguồn hồ sơ`)
1. Bấm nút **`+ Tạo Tài khoản`** ở góc phải bảng nhân sự.
2. Điền đầy đủ 5 trường trong hộp thoại:
   - **`Họ và Tên nhân sự *`**: Ghi đầy đủ có dấu (ví dụ: `Nguyễn Thị Lan` — tên này sẽ in vào cột `Người nhập` trên mọi hồ sơ và nhật ký kiểm toán).
   - **`Tên đăng nhập *`**: Từ `3–50` ký tự viết liền không dấu, chỉ gồm chữ cái, chữ số và dấu `._-` (ví dụ: `lan.tuyensinh`).
   - **`Mật khẩu *`**: Tối thiểu `8` ký tự trên form (mã hóa chuẩn bảo mật `bcrypt` 10 vòng).
   - **`Nhóm quyền nghiệp vụ`**: Chọn 1 trong **8 vai trò chuẩn**:
     `Admin` • `Đào tạo` • `Khảo thí` • `Tuyển sinh Văn phòng` • `Tuyển sinh Sân` • `Kế toán` • `Lưu trữ` • `Tư vấn`.
   - **`Bộ phận / Nhãn nguồn nhập hồ sơ`**: Hệ thống tự gợi ý theo nhóm quyền vừa chọn, nhưng Admin cần đặc biệt lưu ý đối với nhân sự Tuyển sinh:
     - Chọn **`Tuyển sinh Văn phòng`** -> Hồ sơ nhân viên này nhập sẽ tự động gắn nhãn xanh **`Văn phòng` (`VP`)**.
     - Chọn **`Tuyển sinh Sân`** -> Hồ sơ nhân viên này nhập sẽ tự động gắn nhãn cam **`Bên Sân` (`Sân`)**.
3. Bấm **`Lưu Tài khoản`**.

#### 2. Thay đổi nóng Quyền hạn, Đặt lại Mật khẩu & Khóa nhân sự nghỉ việc
- **Đổi nóng Nhóm quyền / Bộ phận ngay trên bảng**: Chọn trực tiếp giá trị mới tại dropdown cột `Nhóm quyền (RBAC)` hoặc `Bộ phận / Nguồn hồ sơ` trên dòng nhân viên đó -> Hệ thống tự lưu và áp dụng ngay cho phiên làm việc của nhân viên!
- **Cấp lại mật khẩu khi nhân viên quên**: Bấm nút **`Đổi MK`** trên dòng nhân viên -> Nhập mật khẩu mới -> Bấm **`Cập nhật mật khẩu`**.
- **Khóa tài khoản tức thời**: Bấm nút **`Khóa`** trên dòng nhân viên nghỉ việc hoặc tạm đình chỉ -> Trạng thái chuyển sang `Đã khóa`, đồng thời hệ thống tự động xóa bộ đệm phiên (`invalidateUserSessionCache`), vô hiệu hóa quyền thao tác của tài khoản đó ngay lập tức! *(Khi cần mở lại, bấm **`Mở khóa`**)*.
- *(Cơ chế tự bảo vệ: Hệ thống chặn không cho phép tài khoản Admin đang đăng nhập tự bấm Khóa hoặc tự hạ nhóm quyền `Admin` của chính mình)*.

---

### Tab 3: Bảo mật OTP Thiết bị & Bot Telegram Admin (`Bảo mật OTP & Tele`)

Đây là hàng rào chống lộ mật khẩu từ bên ngoài: Ngay cả khi kẻ lạ biết được tài khoản và mật khẩu của nhân viên, họ vẫn **không thể đăng nhập trên máy tính/điện thoại lạ** nếu không có mã OTP 6 chữ số do đích thân Admin phê duyệt!

#### 1. Hướng dẫn Kết nối Bot Telegram Admin trong 1 phút *(Làm 1 lần duy nhất)*
*(Lưu ý: Bot Telegram Bảo mật Admin hoạt động độc lập hoàn toàn với Bot thông báo lịch Thuê xe sân tập)*:
1. Mở Telegram trên điện thoại của Admin, tìm `@BotFather` -> Gõ `/newbot` để tạo 1 bot riêng (ví dụ `DaiPhat_Admin_OTP_Bot`) và copy chuỗi **`Bot Token`**.
2. Dán chuỗi Token vào ô **`Bot Token Telegram Admin`** tại Tab `Bảo mật OTP & Tele`.
3. Mở con Bot vừa tạo trên điện thoại của bạn và bấm nút **`Start` (`/start`)** một lần.
4. Quay lại màn hình Web, bấm nút **`Dò Chat ID`** nằm ngay cạnh ô `Admin Chat ID`:
   - Hệ thống tự động bắt chính xác `Chat ID` Telegram của bạn điền vào ô, tự bật công tắc kết nối và tự lưu cấu hình!
5. Bấm **`Gửi tin nhắn Test Telegram Admin`** để kiểm tra điện thoại nhận tin báo thành công.
6. Bật công tắc **`Bắt buộc OTP khi vào lần đầu / đổi máy`** và công tắc **`Nhận thông báo & Duyệt OTP qua Telegram Admin`** -> Bấm **`Lưu cấu hình OTP & Telegram`**.

#### 2. Quy trình Duyệt cấp OTP khi Nhân viên đăng nhập máy mới (2 Cách siêu nhanh)
Khi nhân viên đăng nhập lần đầu trên máy tính làm việc, màn hình của nhân viên dừng ở bước **`Xác thực Thiết bị Truy cập`** (hiện rõ `MAC-ID Máy`, Tên trình duyệt, Địa chỉ IP) và chờ Admin duyệt:
- **Cách 1 — Duyệt ngay trên Điện thoại qua Telegram *(Nhanh nhất, dù Admin đang đi công tác)***:
  - Điện thoại Admin nhận ngay tin nhắn Telegram ghi rõ: *Nhân viên nào, Bộ phận nào, Máy tính / Trình duyệt gì, IP nào vừa xin đăng nhập*, kèm nút bấm trực tiếp trên tin nhắn **`Xác nhận & Cấp OTP`**.
  - Admin bấm nút đó ngay trên Telegram -> Bot trả về **Mã OTP 6 chữ số** -> Admin chuyển mã 6 số đó cho nhân viên nhập là xong!
- **Cách 2 — Duyệt trên Web tại `/settings?tab=bao_mat_otp`**:
  - Tab `Bảo mật OTP & Tele` hiện huy hiệu số đỏ đếm yêu cầu chờ duyệt (danh sách tự làm mới mỗi 8 giây).
  - Tại sub-tab **`Chờ duyệt / Đang nhập OTP`**, bấm nút **`Duyệt & Lấy OTP`** -> Cửa sổ hiện **Mã OTP 6 số cỡ lớn** (có hiệu lực `10 phút`, cho phép nhập sai tối đa `5 lần`) -> Bấm nút **`Copy câu nhắn Zalo`** để dán gửi qua Zalo cho nhân viên!

#### 3. Cách Thu hồi quyền máy tính từ xa (Khi nhân viên đổi máy hoặc nghỉ việc)
1. Chuyển sang sub-tab **`Đang tin cậy vĩnh viễn`**.
2. Tìm tên nhân viên hoặc mã `MAC-ID` của máy tính cần ngắt kết nối -> Bấm nút **`Thu hồi quyền`**:
   - Ngay lập tức (trong vòng `< 15 giây`), trình duyệt trên máy tính đó **bị cưỡng bức đăng xuất văng ra màn hình đăng nhập** kèm thông báo thiết bị đã bị thu hồi quyền truy cập!
3. *(Mẹo mở nhanh không cần gõ OTP)*: Với máy tính đã nằm trong tab `Đã thu hồi / Từ chối` mà bạn muốn mở quyền trở lại ngay cho nhân viên, bấm nút **`Mở lại`** -> Màn hình đang chờ của nhân viên sẽ tự động đăng nhập thẳng vào trang chủ mà không cần gõ 6 số!

---

### Tab 4: Kết nối CSDL & Hạ tầng Tích hợp (`Kết nối CSDL`)
- Hiển thị trạng thái kết nối thời gian thực của 4 hệ thống nền tảng: **`Cấu hình SQL Server`**, **`Kết nối Google Sheets (demo1)`**, **`Kết nối Google Drive`** và **`Zalo Official Account (API)`**.
- **Quy trình Mở khóa bảo mật**:
  - Mặc định mọi thông số nhạy cảm đều bị che (`••••••••••••`) ở chế độ **`🔒 Chỉ đọc`**.
  - Khi cần chỉnh sửa thông số kết nối, bấm nút **`Sửa cấu hình`** -> Nhập **Mật khẩu tài khoản Admin đang đăng nhập** vào hộp thoại xác thực -> Hệ thống kiểm chứng mật khẩu trên Server rồi mới mở sang **`Chế độ sửa`**. Sau khi kiểm tra bằng nút **`Kiểm tra kết nối`**, bấm **`Khóa cấu hình`** để đóng an toàn trở lại.

---

### Tab 5: Ma trận Phân quyền Động (`Phân quyền (RBAC)`)
- Cho phép Admin tùy biến linh hoạt quyền truy cập của **8 vai trò** trên toàn bộ **24 phân hệ chức năng** mà không cần sửa code:
  1. Dùng dải **9 nút lọc Khu vực phòng ban** ở đầu bảng (`Tất cả`, `Bàn làm việc chung`, `Tuyển sinh & Sân tập`, `Phòng Đào tạo`, `Khảo thí & Sát hạch`, `Phòng Kế toán`, `Văn thư & Lưu trữ`, `Tư vấn & CSKH (Zalo OA)`, `Quản trị Hệ thống`) để thu gọn đúng nhóm cần chỉnh.
  2. Click vào từng ô giao điểm giữa **Phân hệ** và **Vai trò** để Bật (dấu tick xanh) hoặc Tắt quyền truy cập. *(Di chuột vào tên phân hệ có nút nhanh `Tất cả` để bật/tắt cả hàng)*.
  3. Mọi ô vừa thay đổi chưa lưu sẽ được **tô viền vàng nổi bật** và đếm số lượng trên nút **`Lưu Phân Quyền (X thay đổi)`**.
  4. Bấm **`Lưu Phân Quyền`** (hoặc **`Lưu Cấu Hình`** góc trên phải):
     - Thanh Menu trái, bộ chặn đường dẫn URL và toàn bộ API Server cập nhật quyền mới **ngay tức thì**!
     - Phía trên bảng luôn ghi rõ dấu vết kiểm toán: *`Lưu lần cuối: Ngày giờ • Họ tên Admin thực hiện`*.
  5. Nếu muốn quay về thiết kế chuẩn ban đầu của hệ thống, bấm nút **`Mặc định`** và xác nhận.
  - *(Chốt chặn an toàn cứng: Cột `Admin` luôn được khóa bật toàn quyền, và dòng `Cấu hình hệ thống` luôn gắn ổ khóa không cho phép tích nhầm cho 7 vai trò nhân viên)*.

---

### Tab 6: Cấu hình Thông báo Đẩy (`Thông báo`)
- Cho phép bật/tắt 6 kênh thông báo nổi trên trình duyệt (`Các khóa vừa tạo`, `Các khóa cần duyệt`, `Xe sắp hết hạn`, `Giáo viên sắp hết hạn`, `Tạo ngày thi Sát hạch`, `Tạo ngày kiểm tra xe`) và bấm nút **`Test`** bên cạnh từng kênh để kiểm tra giao diện chuông báo ngay lập tức.

---

## III. HAI NGHIỆP VỤ QUẢN TRỊ ĐẶC QUYỀN KHÁC CỦA ADMIN

### 1. Phê duyệt Máy tính (IP / MAC) truy cập Ổ NAS & Quản lý Tệp gốc (`/nas`)

> [!NOTE]
> **Phân biệt rõ 2 lớp bảo mật Thiết bị**:
> - **OTP Đăng nhập (`/settings?tab=bao_mat_otp`)**: Xác thực máy tính được đăng nhập vào phần mềm Web (không khóa cứng theo IP Wi-Fi để nhân viên dùng laptop linh hoạt).
> - **Cấp quyền IP/MAC Ổ NAS (`/nas`)**: Là lớp khóa bảo vệ riêng thứ hai dành cho kho dữ liệu gốc trên Synology NAS — mặc định **khóa chặt cả dấu vân tay Máy tính lẫn Địa chỉ IP mạng văn phòng**!

#### Các bước Admin duyệt & quản lý truy cập Ổ NAS
1. Mở **`Văn thư & Lưu trữ → Ổ NAS (Backup_Server_D)`** (`/nas`).
2. Quan sát góc trên bên phải thanh công cụ có nút **`Cấp quyền & Lịch sử IP/MAC`** (khi có nhân viên gửi yêu cầu, nút này hiện huy hiệu số đỏ và tự cập nhật mỗi 20 giây). Bấm vào nút để mở hộp thoại quản trị 3 Tab:
   - **Tab `1. Yêu cầu chờ duyệt`**:
     - Kiểm tra: Tài khoản nào xin, `Tên máy tính / Vị trí bàn làm việc` nhân viên khai báo, `Lý do`, `Địa chỉ IP` và mã `MAC-ID` / `LAN MAC`.
     - **Tùy chọn khóa IP (`Khóa chặt theo cả IP + Máy`)**:
       - **Giữ dấu tích (Mặc định — Bảo mật cao nhất cho máy bàn cố định)**: Nếu ai đó mang máy tính này ra quán cà phê hoặc đổi sang mạng Wi-Fi khác IP đã duyệt, hệ thống tự động chặn lại ngay và ghi nhật ký cảnh báo `BLOCKED_IP_CHANGE`!
       - **Bỏ dấu tích (Cho phép IP động)**: Dùng khi mạng Internet tại văn phòng hay tự đổi IP WAN sau mỗi lần khởi động lại modem — hệ thống vẫn khóa chặt theo đúng chiếc máy tính đó nhưng cho phép IP thay đổi linh hoạt.
     - Bấm **`Cho phép (Allow)`** (màn hình máy nhân viên sẽ tự mở khóa sau vài giây) hoặc **`Từ chối`**.
   - **Tab `2. Thiết bị đã đăng ký`**: Cho phép bấm **`Thu hồi quyền`** bất kỳ máy nào, hoặc chuyển đổi chế độ `Cho phép IP động` <-> `Bật lại khóa chặt IP`.
   - **Tab `3. Lịch sử cho phép IP / MAC`**: Nhật ký kiểm toán đầy đủ mọi phiên truy cập, cấp quyền, thu hồi và các lần chặn đổi IP bất thường.
3. **Đặc quyền Đổi tên & Xóa tệp trên Ổ NAS (Chỉ dành cho Admin)**:
   - Để xóa hoặc đổi tên thư mục/tệp trên phân vùng `Backup Server D`, Admin bấm công tắc trên thanh công cụ từ **`Khóa bảo vệ: Bật`** sang **`Đã mở khóa ghi`**, sau đó mới thực hiện đổi tên hoặc xóa. Xong việc nên bấm khóa bảo vệ trở lại ngay để tránh thao tác nhầm.

---

### 2. Quản trị Kết nối API, OAuth v4 Token & Webhook Zalo OA (`/zalo-oa/config`)

Màn hình này nằm ở cuối khu vực `Tư vấn & CSKH (Zalo OA)` và **chỉ hiển thị cho tài khoản `Admin`**:
1. **Theo dõi hạn Token & Kiểm tra sức khỏe kết nối (`Khối 1`)**:
   - Kiểm tra huy hiệu **`Hạn Token`** ở góc phải: Nếu sắp hết hạn hoặc báo đỏ, bấm nút **`Làm mới Token`** để hệ thống tự động dùng `Refresh Token` xin cấp cặp Token mới từ máy chủ Zalo.
   - Bấm nút **`Kiểm tra`** để test đồng thời kết nối Zalo OA và kiểm tra trạng thái hoạt động của toàn bộ **6 Mẫu tin ZNS** (`Trúng tuyển`, `Ô tô GĐ1`, `Ô tô GĐ2`, `Mô tô`, `Nhắc thi SH`, `Nhắc thi TN`).
2. **Cấu hình Webhook nhận tin nhắn Hộp thư Tư vấn (`Khối 2.5`)**:
   - Bấm **`Sao chép Webhook URL`** (`https://www.quantridaiphat.com.vn/api/zalo/webhook`) để cấu hình trên cổng `developers.zalo.me` với các sự kiện: `user_send_text`, `user_send_image`, `oa_send_text`, `follow`.
3. **Cấp quyền lại từ đầu qua chuẩn OAuth v4 PKCE (`Khối 3`)**:
   - Khi đổi App Zalo hoặc Refresh Token hết hiệu lực hoàn toàn: Mở khung **`Cấp quyền OAuth v4 (Callback URL)`** -> Bấm **`Mở trang cấp quyền`** -> Đăng nhập tài khoản Admin Zalo OA bấm Đồng ý -> Copy đường link kết quả (hoặc mã `?code=...`) dán vào ô và bấm **`Đổi Token`** -> Bấm **`Lưu cấu hình`**.

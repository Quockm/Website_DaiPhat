# CẨM NANG HƯỚNG DẪN VẬN HÀNH CHI TIẾT — BỘ PHẬN KHẢO THÍ & SÁT HẠCH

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

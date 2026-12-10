# CẨM NANG HƯỚNG DẪN VẬN HÀNH CHI TIẾT — BỘ PHẬN VĂN THƯ & LƯU TRỮ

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

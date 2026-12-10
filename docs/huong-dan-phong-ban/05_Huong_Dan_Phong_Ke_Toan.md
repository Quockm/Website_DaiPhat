# CẨM NANG HƯỚNG DẪN VẬN HÀNH CHI TIẾT — PHÒNG KẾ TOÁN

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

# CẨM NANG HƯỚNG DẪN VẬN HÀNH CHI TIẾT — QUẢN TRỊ HỆ THỐNG (ADMIN)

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

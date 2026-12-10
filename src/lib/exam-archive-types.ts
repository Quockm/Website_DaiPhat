export type ExamArchiveCategory = "BC1" | "TOT_NGHIEP" | "BC2" | "SAT_HACH";

export interface ExamArchiveDocDef {
  id: string;
  group: string;
  name: string;
  acceptHint: string;
  template?: string;
  optional?: boolean;
}

export const BC1_ARCHIVE_DOCS: ExamArchiveDocDef[] = [
  {
    id: "Thong_Bao_Chieu_Sinh",
    group: "A. Mở khóa & Kế hoạch đào tạo",
    name: "1. Thông báo chiêu sinh",
    acceptHint: ".DOCX / .PDF",
    template: "Thong_Bao_Chieu_Sinh.docx",
  },
  {
    id: "Quyet_Dinh_Mo_Khoa",
    group: "A. Mở khóa & Kế hoạch đào tạo",
    name: "2. Quyết định mở khóa đào tạo",
    acceptHint: ".DOCX / .PDF",
    template: "Quyet_Dinh_Mo_Khoa.docx",
  },
  {
    id: "Bao_Cao_Mo_Khoa",
    group: "A. Mở khóa & Kế hoạch đào tạo",
    name: "3. Báo cáo mở khóa / Tiếp nhận BC mở khóa",
    acceptHint: ".DOCX / .DOC / .PDF",
    template: "Bao_Cao_Mo_Khoa.docx",
  },
  {
    id: "Ke_Hoach_Dao_Tao",
    group: "B. Hồ sơ Báo cáo 1 (BC1) & Điều chỉnh đào tạo",
    name: "4. Kế hoạch & Tiến độ đào tạo khóa",
    acceptHint: ".DOCX / .XLSX / .PDF",
  },
  {
    id: "BC1_Ho_So_Khoa",
    group: "B. Hồ sơ Báo cáo 1 (BC1) & Điều chỉnh đào tạo",
    name: "5. Báo cáo BC1 / ĐKKH & Danh sách học viên nộp Sở",
    acceptHint: ".XML / .ZIP / .PDF / .XLS / .XLSX",
  },
  {
    id: "KH_Bo_Sung_Dieu_Chinh",
    group: "B. Hồ sơ Báo cáo 1 (BC1) & Điều chỉnh đào tạo",
    name: "6. QĐ / Kế hoạch ĐT bổ sung Xe, GV, DAT (Nếu có)",
    acceptHint: ".DOCX / .PDF",
    optional: true,
  },
];

export const GRADUATION_ARCHIVE_DOCS: ExamArchiveDocDef[] = [
  {
    id: "11_0_Bia_Quyet_Dinh",
    group: "A. Hội đồng & Quyết định Tốt nghiệp",
    name: "11.0 Bìa bộ Quyết định kỳ thi Tốt nghiệp",
    acceptHint: ".DOCX / .PDF",
    template: "11_0_Bia_Quyet_Dinh.docx",
  },
  {
    id: "11_1_QD_Thanh_Lap_Hoi_Dong",
    group: "A. Hội đồng & Quyết định Tốt nghiệp",
    name: "11.1 Quyết định thành lập Hội đồng xét / thi HTKH",
    acceptHint: ".DOCX / .PDF",
    template: "11_1_QD_Thanh_Lap_Hoi_Dong.docx",
  },
  {
    id: "11_2_QD_Ban_Chuc_Nang",
    group: "A. Hội đồng & Quyết định Tốt nghiệp",
    name: "11.2 Quyết định Ban chức năng, phân công coi & chấm thi",
    acceptHint: ".DOCX / .PDF",
    template: "11_2_QD_Ban_Chuc_Nang.docx",
  },
  {
    id: "11_3_BB_Hop_Hoi_Dong_Lan_1",
    group: "A. Hội đồng & Quyết định Tốt nghiệp",
    name: "11.3 Biên bản họp Hội đồng thi lần thứ 1",
    acceptHint: ".DOCX / .PDF",
    template: "11_3_BB_Hop_Hoi_Dong_Lan_1.docx",
  },
  {
    id: "11_4_QD_Cong_Nhan_Du_DK",
    group: "A. Hội đồng & Quyết định Tốt nghiệp",
    name: "11.4 Quyết định công nhận thí sinh đủ điều kiện dự thi",
    acceptHint: ".DOCX / .PDF",
    template: "11_4_QD_Cong_Nhan_Du_DK.docx",
  },
  {
    id: "11_5_TB_Ky_Tot_Nghiep",
    group: "A. Hội đồng & Quyết định Tốt nghiệp",
    name: "11.5 Thông báo tổ chức kỳ thi Tốt nghiệp",
    acceptHint: ".DOCX / .PDF",
    template: "11_5_TB_Ky_Tot_Nghiep.docx",
  },
  {
    id: "11_6_BB_Hop_Hoi_Dong_Lan_2",
    group: "A. Hội đồng & Quyết định Tốt nghiệp",
    name: "11.6 Biên bản họp Hội đồng thi lần thứ 2",
    acceptHint: ".DOCX / .PDF",
    template: "11_6_BB_Hop_Hoi_Dong_Lan_2.docx",
  },
  {
    id: "11_7_BB_Tong_Hop_Ket_Qua",
    group: "A. Hội đồng & Quyết định Tốt nghiệp",
    name: "11.7 Biên bản tổng hợp kết quả kỳ Tốt nghiệp",
    acceptHint: ".DOCX / .PDF",
    template: "11_7_BB_Tong_Hop_Ket_Qua.docx",
  },
  {
    id: "11_9_QD_Cong_Nhan_Va_Cap_Giay",
    group: "A. Hội đồng & Quyết định Tốt nghiệp",
    name: "11.8/11.9 QĐ công nhận kết quả & cấp Giấy chứng nhận HTKH",
    acceptHint: ".DOCX / .PDF",
    template: "11_9_QD_Cong_Nhan_Va_Cap_Giay.docx",
  },
  {
    id: "DS_Kiem_Tra_HTKH",
    group: "B. Danh sách, Bảng điểm & Sổ HTKH",
    name: "Danh sách thí sinh dự kiểm tra HTKH",
    acceptHint: ".XLSX / .XLS / .PDF",
  },
  {
    id: "DS_Ket_Qua_HTKH",
    group: "B. Danh sách, Bảng điểm & Sổ HTKH",
    name: "Bảng tổng hợp kết quả thi HTKH & Điểm phòng thi",
    acceptHint: ".XLSX / .CSV / .PDF / .ZIP",
  },
  {
    id: "Bao_Cao_DAT_HTKH",
    group: "B. Danh sách, Bảng điểm & Sổ HTKH",
    name: "Báo cáo hoàn thành DAT / Mô phỏng xét HTKH",
    acceptHint: ".XLSX / .XLSM / .PDF",
    optional: true,
  },
  {
    id: "So_Cap_Giay_XN_HTKH",
    group: "B. Danh sách, Bảng điểm & Sổ HTKH",
    name: "Bản lưu Giấy xác nhận HTKH & Sổ theo dõi cấp GXN HTKH",
    acceptHint: ".PDF / .DOCX / .ZIP",
    optional: true,
  },
];

export const BC2_ARCHIVE_DOCS: ExamArchiveDocDef[] = [
  {
    id: "QD_HTKH_Khoa",
    group: "A. Quyết định HTKH & Kết quả đào tạo (KQĐT)",
    name: "1. Quyết định công nhận Hoàn thành khóa học (QĐ HTKH)",
    acceptHint: ".DOCX / .PDF / .ZIP",
  },
  {
    id: "KQDT_Gui_So",
    group: "A. Quyết định HTKH & Kết quả đào tạo (KQĐT)",
    name: "2. File Kết quả đào tạo gửi Sở (KQĐT)",
    acceptHint: ".XML / .ZIP",
  },
  {
    id: "PDKQDT_So_Duyet",
    group: "A. Quyết định HTKH & Kết quả đào tạo (KQĐT)",
    name: "3. File Phê duyệt KQĐT Sở trả về (PDKQDT)",
    acceptHint: ".XML / .ZIP",
  },
  {
    id: "BC2_Ket_Xuat_Di",
    group: "B. Hồ sơ Báo cáo 2 (BC2 đi & KQBC2 Sở duyệt)",
    name: "4. File Kết xuất Báo cáo 2 gửi Sở (BC2 đi)",
    acceptHint: ".XML / .ZIP",
  },
  {
    id: "KQBC2_So_Tra_Ve",
    group: "B. Hồ sơ Báo cáo 2 (BC2 đi & KQBC2 Sở duyệt)",
    name: "5. File Kết quả thẩm định BC2 từ Sở trả về (KQBC2)",
    acceptHint: ".XML / .ZIP",
  },
  {
    id: "So_Theo_Doi_KQHT",
    group: "B. Hồ sơ Báo cáo 2 (BC2 đi & KQBC2 Sở duyệt)",
    name: "6. Báo cáo tổng hợp & Sổ theo dõi KQHT đợt thi",
    acceptHint: ".XLSX / .PDF / .ZIP",
    optional: true,
  },
];

export const TESTING_ARCHIVE_DOCS: ExamArchiveDocDef[] = [
  {
    id: "Mau_02_BC_De_Nghi_SH",
    group: "A. Hồ sơ Đăng ký dự Sát hạch",
    name: "1. Mẫu 02 — Báo cáo đề nghị tổ chức Sát hạch",
    acceptHint: ".DOCX / .PDF",
  },
  {
    id: "Mau_03_DS_Thi_Sinh_SH",
    group: "A. Hồ sơ Đăng ký dự Sát hạch",
    name: "2. Mẫu 03 — Danh sách thí sinh dự Sát hạch",
    acceptHint: ".XLSX / .XLS / .PDF",
  },
  {
    id: "Mau_06_CSGT_Cap_GPLX",
    group: "A. Hồ sơ Đăng ký dự Sát hạch",
    name: "3. Mẫu 06 CSGT — Danh sách thí sinh dự SH để cấp GPLX",
    acceptHint: ".XLSX / .XLS / .PDF",
  },
  {
    id: "Mau_Thong_Ke_Ghep_Xe",
    group: "A. Hồ sơ Đăng ký dự Sát hạch",
    name: "4. Mẫu Thống kê thí sinh & Danh sách ghép tay lái / SBD",
    acceptHint: ".DOCX / .XLSX / .PDF",
  },
  {
    id: "BB_Kiem_Tra_Ho_So_SH",
    group: "A. Hồ sơ Đăng ký dự Sát hạch",
    name: "5. Biên bản kiểm tra hồ sơ dự Sát hạch",
    acceptHint: ".DOCX / .PDF",
  },
  {
    id: "DS_Chot_Le_Phi_QR",
    group: "A. Hồ sơ Đăng ký dự Sát hạch",
    name: "6. Danh sách chốt thanh toán lệ phí & File Mã QR kỳ thi",
    acceptHint: ".XLSX / .DOCX / .ZIP",
    optional: true,
  },
  {
    id: "Bang_Diem_KQSH",
    group: "B. Kết quả KQSH, Biên bản Tổng hợp & Đề nghị Cấp bằng",
    name: "7. Bảng điểm Kết quả Sát hạch chính thức (File KQSH)",
    acceptHint: ".XLS / .XLSX / .XLSM / .PDF",
  },
  {
    id: "BBTH_Ky_Sat_Hach",
    group: "B. Kết quả KQSH, Biên bản Tổng hợp & Đề nghị Cấp bằng",
    name: "8. Biên bản tổng hợp kết quả kỳ Sát hạch (BBTH ký đóng dấu)",
    acceptHint: ".PDF / .DOCX",
  },
  {
    id: "Ho_So_BBSH_De_Nghi_Cap_Bang",
    group: "B. Kết quả KQSH, Biên bản Tổng hợp & Đề nghị Cấp bằng",
    name: "9. Hồ sơ Biên bản SH học viên / BC đề nghị cấp bằng & DS Vắng rớt",
    acceptHint: ".PDF / .DOCX / .XLSX / .ZIP",
    optional: true,
  },
];

export function getArchiveDocsByCategory(
  cat: ExamArchiveCategory
): ExamArchiveDocDef[] {
  if (cat === "BC1") return BC1_ARCHIVE_DOCS;
  if (cat === "TOT_NGHIEP") return GRADUATION_ARCHIVE_DOCS;
  if (cat === "BC2") return BC2_ARCHIVE_DOCS;
  return TESTING_ARCHIVE_DOCS;
}

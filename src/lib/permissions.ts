export const TIEN_THANH_OTO_ROLE = "Tiến Thành (Ô tô)" as const;
export const TIEN_THANH_CENTER_NAME = "Tiến Thành" as const;

export const ROLES = [
  "Admin",
  "Ban Giám đốc",
  "Đào tạo",
  "Đào tạo - Tuyển sinh",
  "Khảo thí",
  "Tuyển sinh Văn phòng",
  "Tuyển sinh Sân",
  "Kế toán",
  "Nhân sự",
  "Đội xe",
  "Lưu trữ",
  "Tư vấn",
  TIEN_THANH_OTO_ROLE,
] as const;

export type AppRole = (typeof ROLES)[number] | "Tuyển Sinh";

/**
 * Bản đồ phân quyền động: { [functionId]: danh_sách_role_được_phép }
 */
export type RbacMatrixMap = Record<string, string[]>;

export interface RoleMatrixDefinition {
  id: string;
  name: string;
  group: string;
  description: string;
  roles: string[];
  adminOnly?: boolean;
}

export const ROLE_META: Record<
  string,
  { label: string; defaultBoPhan: string; summary: string; badgeClass: string }
> = {
  Admin: {
    label: "Admin (Quản trị hệ thống)",
    defaultBoPhan: "Quản trị hệ thống",
    summary: "Toàn quyền hệ thống, quản lý tài khoản, phân quyền RBAC, duyệt IP/MAC NAS và cấu hình API/CSDL.",
    badgeClass: "bg-slate-900 text-white border-slate-800",
  },
  "Ban Giám đốc": {
    label: "Ban Giám đốc",
    defaultBoPhan: "Ban Giám đốc",
    summary: "Toàn quyền theo dõi và điều hành tất cả các phân hệ nghiệp vụ (trừ Cấu hình hệ thống & Phân quyền Admin).",
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
  },
  "Đào tạo": {
    label: "Phòng Đào tạo",
    defaultBoPhan: "Phòng Đào tạo",
    summary: "Quản lý khóa học, duyệt khóa, xe & giáo viên, thẻ đào tạo, giáo án, kỳ thi, tốt nghiệp, sát hạch, vắng rớt.",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  "Đào tạo - Tuyển sinh": {
    label: "Đào tạo & Tuyển sinh",
    defaultBoPhan: "Phòng Đào tạo - Tuyển sinh",
    summary: "Kiêm nhiệm toàn bộ nghiệp vụ Phòng Đào tạo và Tuyển sinh (nhập hồ sơ, mở khóa, giáo án, khảo thí, sổ sách, Zalo).",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  "Khảo thí": {
    label: "Bộ phận Khảo thí - Sát hạch",
    defaultBoPhan: "Bộ phận Khảo thí",
    summary: "Lịch thi, xét điều kiện, danh sách thi, giám sát & nhập điểm Tốt nghiệp / Sát hạch, Vắng rớt, Sân tập.",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
  },
  "Tuyển sinh Văn phòng": {
    label: "Tuyển sinh Văn phòng",
    defaultBoPhan: "Tuyển sinh Văn phòng",
    summary: "Nhập hồ sơ Ô tô/Mô tô (gắn nhãn Văn phòng), in hợp đồng, tư vấn Zalo OA & gửi ZNS Trúng tuyển.",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  "Tuyển sinh Sân": {
    label: "Tuyển sinh & Điều phối Sân",
    defaultBoPhan: "Tuyển sinh Sân",
    summary: "Nhập hồ sơ tại Sân (gắn nhãn Bên Sân), quản lý lịch thuê xe tập sân & check-in QR, Hộp thư Zalo.",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  "Kế toán": {
    label: "Phòng Kế toán",
    defaultBoPhan: "Phòng Kế toán",
    summary: "Quản lý thu học phí/công nợ tuyển sinh, hoá đơn điện tử, đối soát giờ thuê xe sân tập, hợp đồng & lệ phí thi lại.",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  "Nhân sự": {
    label: "Phòng Nhân sự",
    defaultBoPhan: "Phòng Nhân sự",
    summary: "Quản lý đội ngũ Giáo viên, hồ sơ & bàn giao giáo viên, theo dõi sổ sách, tra cứu học viên và kho tệp NAS.",
    badgeClass: "bg-pink-50 text-pink-700 border-pink-200",
  },
  "Đội xe": {
    label: "Đội xe",
    defaultBoPhan: "Đội xe",
    summary: "Quản lý phương tiện tập lái & thiết bị DAT, điều phối sân tập / thuê xe QR, lịch kiểm tra xe và kho tệp NAS.",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
  },
  "Lưu trữ": {
    label: "Hồ sơ & Lưu trữ Văn thư",
    defaultBoPhan: "Bộ phận Lưu trữ",
    summary: "Quản lý tủ hồ sơ Vắng rớt, Sổ sách - Quyết định - Công văn, Lưu trữ NAS, Bàn giao Xe/GV & Cấp bằng GPLX.",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
  },
  "Tư vấn": {
    label: "Tư vấn & Hỗ trợ Zalo OA",
    defaultBoPhan: "Bộ phận Tư vấn",
    summary: "Trực Hộp thư hỗ trợ học viên Zalo OA, quản lý FAQ Trợ lý AI, xử lý phản hồi Ticket học Online, tra cứu tiến độ học viên và gửi ZNS.",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  [TIEN_THANH_OTO_ROLE]: {
    label: "Tiến Thành — Đào tạo & Tuyển sinh Ô tô (Khóa cứng)",
    defaultBoPhan: "Tuyển sinh & Đào tạo Tiến Thành",
    summary:
      "Khóa cứng phạm vi riêng Trung tâm Tiến Thành: Tạo khóa Ô tô, Tiến độ & ngày khóa Ô tô, Tuyển sinh Ô tô, Giáo án Ô tô, Quản lý Xe và Quản lý Giáo viên (chỉ xem/thao tác dữ liệu Tiến Thành, chặn toàn bộ tính năng khác).",
    badgeClass: "bg-cyan-50 text-cyan-800 border-cyan-300",
  },
};

export function normalizeRole(rawRole?: string | null): string {
  const r = (rawRole || "").trim();
  if (r === "Tuyển Sinh") return "Tuyển sinh Văn phòng";
  return r;
}

export function isTienThanhOtoScopedRole(rawRole?: string | null): boolean {
  return normalizeRole(rawRole) === TIEN_THANH_OTO_ROLE;
}

export function isMotoLicenseHang(rawHang?: string | null): boolean {
  const h = String(rawHang || "").trim().toUpperCase();
  return h === "A1" || h === "A" || h === "A2";
}

export function getDefaultHomePathForRole(rawRole?: string | null): string {
  if (isTienThanhOtoScopedRole(rawRole)) {
    return "/admissions/oto";
  }
  return "/";
}

export const ADMISSION_ROLES = [
  "Đào tạo - Tuyển sinh",
  "Tuyển sinh Văn phòng",
  "Tuyển sinh Sân",
  "Tuyển Sinh",
];

export const CUSTOMER_CARE_ROLES = [
  "Admin",
  "Ban Giám đốc",
  "Đào tạo",
  "Đào tạo - Tuyển sinh",
  "Tuyển sinh Văn phòng",
  "Tuyển sinh Sân",
  "Tuyển Sinh",
  "Tư vấn",
];

export const RBAC_DEPARTMENT_GROUPS = [
  "Bàn làm việc chung",
  "Tuyển sinh & Sân tập",
  "Phòng Đào tạo",
  "Khảo thí & Sát hạch",
  "Phòng Kế toán",
  "Văn thư & Lưu trữ",
  "Tư vấn & CSKH (Zalo OA)",
  "Quản trị Hệ thống",
] as const;

export const DEFAULT_ROLE_MATRIX: RoleMatrixDefinition[] = [
  // 0. Bàn làm việc chung (Dùng chung toàn Trung tâm)
  {
    id: "tra_cuu_hoc_vien",
    name: "Tra cứu & Theo dõi Học viên",
    group: "Bàn làm việc chung",
    description: "Tra cứu tiến độ học tập, thi Tốt nghiệp/Sát hạch, công nợ, HĐĐT và trạng thái cấp bằng GPLX của học viên",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Tuyển sinh Văn phòng",
      "Tuyển sinh Sân",
      "Kế toán",
      "Nhân sự",
      "Đội xe",
      "Lưu trữ",
      "Tư vấn",
    ],
  },

  // 1. Bộ phận Tuyển sinh & Điều phối Sân tập
  {
    id: "tuyen_sinh",
    name: "Tuyển sinh",
    group: "Tuyển sinh & Sân tập",
    description: "Hàng chờ, Tuyển sinh Mô tô / Ô tô, Danh sách học viên tuyển sinh (khi khóa đang tuyển sinh)",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo - Tuyển sinh",
      "Tuyển sinh Văn phòng",
      "Tuyển sinh Sân",
      "Kế toán",
    ],
  },
  {
    id: "thue_xe",
    name: "Điều phối Sân tập & Thuê xe",
    group: "Tuyển sinh & Sân tập",
    description: "Lịch thuê xe tập sân, Check-in QR & Lịch tập xe sân sát hạch",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Kế toán",
      "Đội xe",
      "Tuyển sinh Sân",
    ],
  },

  // 2. Phòng Đào tạo
  {
    id: "dao_tao_khoa",
    name: "Tạo khóa, Duyệt khóa & Phân bổ",
    group: "Phòng Đào tạo",
    description: "Mở khóa mới, Phê duyệt danh sách khóa, Chỉnh sửa khóa, Phân công Xe & Giáo viên",
    roles: ["Admin", "Ban Giám đốc", "Đào tạo", "Đào tạo - Tuyển sinh"],
  },
  {
    id: "dao_tao",
    name: "Tiến độ Đào tạo Khóa học",
    group: "Phòng Đào tạo",
    description: "Xem danh sách khóa đào tạo và theo dõi tiến độ tổng hợp từng khóa",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Kế toán",
      "Lưu trữ",
    ],
  },
  {
    id: "tao_the_dao_tao",
    name: "Tạo Thẻ Đào Tạo Học Viên",
    group: "Phòng Đào tạo",
    description: "Quét ảnh học viên từ NAS & xuất in Thẻ học viên tập lái A4 (9 thẻ)",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Lưu trữ",
    ],
  },
  {
    id: "tao_ma_qr",
    name: "Tạo mã QR (Hồ sơ SH & VietQR)",
    group: "Phòng Đào tạo",
    description: "Ghép danh sách lệ phí & đầu mối/giáo viên, giải mã file Word VietQR, kiểm định CCCD và xuất PDF thu phí theo Giáo viên",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Kế toán",
      "Lưu trữ",
    ],
  },
  {
    id: "giao_vien",
    name: "Đội ngũ Giáo viên",
    group: "Phòng Đào tạo",
    description: "Danh sách giáo viên, Hồ sơ lưu trữ & Bàn giao giáo viên",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Nhân sự",
      "Lưu trữ",
    ],
  },
  {
    id: "phuong_tien",
    name: "Phương tiện & Thiết bị DAT",
    group: "Phòng Đào tạo",
    description: "Danh sách xe tập lái, Thiết bị DAT, Lưu trữ & Bàn giao xe",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Đội xe",
      "Lưu trữ",
    ],
  },

  // 3. Bộ phận Khảo thí & Sát hạch
  {
    id: "quan_ly_ky_thi",
    name: "Lịch thi & Kiểm tra xe",
    group: "Khảo thí & Sát hạch",
    description: "Lịch thi tổng hợp & Lịch tập / Kiểm tra xe định kỳ",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Đội xe",
    ],
  },
  {
    id: "tot_nghiep",
    name: "Tốt nghiệp (Ô tô)",
    group: "Khảo thí & Sát hạch",
    description: "Upload dữ liệu, Xét điều kiện, Biên bản, Danh sách dự thi & Điểm thi Tốt nghiệp (chỉ áp dụng hạng Ô tô Đại Phát)",
    roles: ["Admin", "Ban Giám đốc", "Đào tạo", "Đào tạo - Tuyển sinh", "Khảo thí"],
  },
  {
    id: "checkin_tot_nghiep",
    name: "Checkin Tốt Nghiệp & In Bill",
    group: "Khảo thí & Sát hạch",
    description: "Máy quét CCCD xuất Biên lai nhiệt thu phí ngày thi TN & Máy duyệt hồ sơ dò theo STT / thi song song Luật - Hình",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Tuyển sinh Sân",
      "Kế toán",
    ],
  },
  {
    id: "checkin_sat_hach",
    name: "Checkin Sát Hạch & Trạm Quét",
    group: "Khảo thí & Sát hạch",
    description: "Bàn điều phối Check-in ngày thi Sát hạch trực tiếp & Trạm quét cổng LT/TH",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Tuyển sinh Sân",
    ],
  },
  {
    id: "sat_hach",
    name: "Sát hạch",
    group: "Khảo thí & Sát hạch",
    description: "Xét điều kiện (Ô tô Đạt TN & Mô tô), Biên bản & Thẻ thi SH, Nhật ký Check-in & Kết quả KQSH",
    roles: ["Admin", "Ban Giám đốc", "Đào tạo", "Đào tạo - Tuyển sinh", "Khảo thí"],
  },
  {
    id: "cap_bang",
    name: "Cấp bằng & Bàn giao GPLX",
    group: "Khảo thí & Sát hạch",
    description: "Quản lý danh sách Đạt Sát hạch chờ Sở cấp bằng, cập nhật Số GPLX và bàn giao bằng cho học viên",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Lưu trữ",
      "Kế toán",
    ],
  },
  {
    id: "vang_rot",
    name: "Hồ sơ Vắng / Rớt",
    group: "Khảo thí & Sát hạch",
    description: "Hồ sơ Vắng rớt Tốt nghiệp, Sát hạch & Quản lý ngăn xếp tủ lưu trữ",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Lưu trữ",
      "Kế toán",
    ],
  },

  // 4. Phòng Kế toán
  {
    id: "hoa_don_dien_tu",
    name: "Hoá đơn điện tử",
    group: "Phòng Kế toán",
    description: "Quản lý xuất hoá đơn điện tử học viên Mô tô & Ô tô và đối soát tài chính",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Kế toán",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Tuyển sinh Văn phòng",
    ],
  },

  // 5. Bộ phận Văn thư & Lưu trữ
  {
    id: "theo_doi_so_sach",
    name: "Theo dõi Sổ Sách Khóa Học",
    group: "Văn thư & Lưu trữ",
    description: "Theo dõi tiến độ Quyết định, Báo cáo BC1/BC2, Giáo án, 4 Sổ sách, Hợp đồng & Thẻ ĐT của từng khóa",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Tuyển sinh Văn phòng",
      "Kế toán",
      "Nhân sự",
      "Lưu trữ",
    ],
  },
  {
    id: "so_sach",
    name: "Sổ sách, Hợp đồng & Báo cáo",
    group: "Văn thư & Lưu trữ",
    description: "Lưu trữ Báo cáo BC1/BC2, Công văn chung, Giáo án Mô tô/Ô tô, Hợp đồng ĐT & Sổ lên lớp",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Kế toán",
      "Nhân sự",
      "Lưu trữ",
      "Tuyển sinh Văn phòng",
    ],
  },
  {
    id: "o_nas",
    name: "Ổ NAS — Backup Server D",
    group: "Văn thư & Lưu trữ",
    description: "Truy cập Backup Server D & Kho tệp NAS (kèm kiểm duyệt IP/MAC từng máy)",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Tuyển sinh Văn phòng",
      "Tuyển sinh Sân",
      "Kế toán",
      "Nhân sự",
      "Đội xe",
      "Lưu trữ",
      "Tư vấn",
    ],
  },

  // 6. Bộ phận Tư vấn & CSKH (Zalo OA)
  {
    id: "zalo_inbox",
    name: "Hộp thư Tư vấn",
    group: "Tư vấn & CSKH (Zalo OA)",
    description: "Nhắn tin tư vấn trực tiếp học viên qua Zalo Official Account",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Tuyển sinh Văn phòng",
      "Tuyển sinh Sân",
      "Tư vấn",
    ],
  },
  {
    id: "zalo_ai_bot",
    name: "Trợ lý AI Tự động",
    group: "Tư vấn & CSKH (Zalo OA)",
    description: "Cấu hình kịch bản FAQ & Chatbot AI trả lời tự động Zalo OA",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Tuyển sinh Văn phòng",
      "Tư vấn",
    ],
  },
  {
    id: "zalo_zns",
    name: "Thông báo Zalo ZNS",
    group: "Tư vấn & CSKH (Zalo OA)",
    description: "Gửi ZNS Trúng tuyển, Học Online Ô tô, Chiến dịch Mô tô & Nhắc lịch thi",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Tuyển sinh Văn phòng",
      "Tư vấn",
    ],
  },
  {
    id: "zalo_oa",
    name: "Quản lý Zalo OA",
    group: "Tư vấn & CSKH (Zalo OA)",
    description: "Hàng đợi gửi tin tự động & Báo cáo lịch sử gửi tin ZNS",
    roles: [
      "Admin",
      "Ban Giám đốc",
      "Đào tạo",
      "Đào tạo - Tuyển sinh",
      "Khảo thí",
      "Tuyển sinh Văn phòng",
      "Tư vấn",
    ],
  },
  {
    id: "zalo_config",
    name: "Cấu hình & Webhook Zalo",
    group: "Tư vấn & CSKH (Zalo OA)",
    description: "Quản lý OAuth Token, Secret Key & Webhook Zalo OA",
    roles: ["Admin"],
  },

  // 7. Quản trị Hệ thống
  {
    id: "cau_hinh",
    name: "Cấu hình hệ thống",
    group: "Quản trị Hệ thống",
    description: "Quản lý tài khoản, Tham số học phí, CSDL & Ma trận phân quyền RBAC (Khóa cố định Admin)",
    roles: ["Admin"],
    adminOnly: true,
  },
];

// Tương thích ngược với các nơi import ROLE_MATRIX
export const ROLE_MATRIX = DEFAULT_ROLE_MATRIX;

export function getDefaultRbacMatrixMap(): RbacMatrixMap {
  const map: RbacMatrixMap = {};
  for (const item of DEFAULT_ROLE_MATRIX) {
    map[item.id] = Array.from(new Set(["Admin", ...item.roles.map(normalizeRole)]));
  }
  return map;
}

// Lưu trữ bản đồ phân quyền động phía Client (được AppShell đồng bộ từ Server Layout)
let clientRbacMatrixCache: RbacMatrixMap | null = null;

export function setClientRbacMatrix(matrix?: RbacMatrixMap | null) {
  if (matrix && typeof matrix === "object") {
    clientRbacMatrixCache = matrix;
  }
}

export function getActiveClientRbacMatrix(): RbacMatrixMap | null {
  return clientRbacMatrixCache;
}

export function isRoleAllowedForModule(
  rawRole: string,
  moduleId: string,
  customMatrix?: RbacMatrixMap | null
): boolean {
  const role = normalizeRole(rawRole);
  if (!role || role === "Guest") return false;
  if (role === "Admin") return true;
  // Vai trò khóa cứng Tiến Thành (Ô tô) không mở quyền theo module chung để tránh lộ sang Mô tô / Đại Phát / Khóa chờ duyệt / Phân công
  if (isTienThanhOtoScopedRole(role)) return false;

  const def = DEFAULT_ROLE_MATRIX.find((m) => m.id === moduleId || m.name === moduleId);
  if (!def) return false;
  if (def.adminOnly) return false;

  const activeMap = customMatrix || clientRbacMatrixCache;
  const allowedList = activeMap?.[def.id] ?? def.roles;
  return allowedList.map(normalizeRole).includes(role);
}

/**
 * Ánh xạ đường dẫn URL trang sang đúng mã phân hệ trong Ma trận Phân quyền (RBAC)
 */
export function resolveModuleIdForPath(rawPath: string): string | null {
  const [rawPathname, queryString] = rawPath.split("?");
  const pathname = rawPathname || "/";

  if (
    pathname === "/" ||
    pathname.startsWith("/calendar") ||
    pathname.startsWith("/forbidden")
  ) {
    return "__PUBLIC_AUTH__";
  }

  if (pathname.startsWith("/settings")) {
    return "cau_hinh";
  }

  if (pathname.startsWith("/zalo-oa/config")) {
    return "zalo_config";
  }

  if (pathname.startsWith("/admissions/approval")) {
    return "dao_tao_khoa";
  }
  if (pathname.startsWith("/admissions")) {
    return "tuyen_sinh";
  }

  if (pathname.startsWith("/courses/training-cards")) {
    return "tao_the_dao_tao";
  }
  if (pathname.startsWith("/courses/qr-generator")) {
    return "tao_ma_qr";
  }
  if (pathname.startsWith("/courses/records-tracking")) {
    return "theo_doi_so_sach";
  }
  if (
    pathname.startsWith("/courses/create") ||
    pathname.startsWith("/courses/approval") ||
    pathname.startsWith("/allocations") ||
    pathname.startsWith("/assignments")
  ) {
    return "dao_tao_khoa";
  }
  if (pathname.startsWith("/students")) {
    return "tra_cuu_hoc_vien";
  }
  if (pathname.startsWith("/courses")) {
    return "dao_tao";
  }

  if (
    pathname.startsWith("/yard-practice") ||
    pathname.startsWith("/exams/testing/practice")
  ) {
    return "thue_xe";
  }

  if (pathname.startsWith("/invoices")) {
    return "hoa_don_dien_tu";
  }

  if (
    pathname.startsWith("/exams/schedule") ||
    pathname.startsWith("/exams/car-inspection")
  ) {
    return "quan_ly_ky_thi";
  }
  if (pathname.startsWith("/exams/checkin")) {
    return "checkin_sat_hach";
  }
  if (pathname.startsWith("/exams/graduation/checkin")) {
    return "__GRAD_CHECKIN_OR_TN__";
  }
  if (pathname.startsWith("/exams/graduation")) {
    return "tot_nghiep";
  }
  if (pathname.startsWith("/exams/testing/licenses")) {
    return "cap_bang";
  }
  if (pathname.startsWith("/exams/testing")) {
    return "sat_hach";
  }
  if (pathname.startsWith("/exams")) {
    return "quan_ly_ky_thi";
  }

  if (pathname.startsWith("/absent")) {
    return "vang_rot";
  }

  if (pathname.startsWith("/teachers")) {
    return "giao_vien";
  }
  if (pathname.startsWith("/cars")) {
    return "phuong_tien";
  }
  if (pathname.startsWith("/archive")) {
    const sp = new URLSearchParams(queryString || "");
    const tab = sp.get("tab");
    if (tab === "cars" || tab === "car_images") return "phuong_tien";
    if (tab === "teachers") return "giao_vien";
    // Không truyền ?tab=... -> cho phép nếu có quyền Giáo viên HOẶC Phương tiện
    return "__ARCHIVE_ANY__";
  }

  if (pathname.startsWith("/nas")) {
    return "o_nas";
  }

  if (pathname.startsWith("/records/exam-archive")) {
    return "__EXAM_ARCHIVE_ANY__";
  }
  if (pathname.startsWith("/records") || pathname.startsWith("/lesson-plans")) {
    return "so_sach";
  }

  if (pathname.startsWith("/zalo-oa/inbox")) {
    return "__ZALO_INBOX_OR_OA__";
  }
  if (pathname.startsWith("/zalo-oa/ai-bot")) {
    return "zalo_ai_bot";
  }
  if (
    pathname.startsWith("/zalo-oa/journey") ||
    pathname.startsWith("/zalo-oa/campaigns") ||
    pathname.startsWith("/zalo-oa/admission-notice") ||
    pathname.startsWith("/zalo-oa/exam-reminder") ||
    pathname.startsWith("/zalo-oa/sa-hinh") ||
    pathname.startsWith("/zalo-oa/oto") && !pathname.startsWith("/zalo-oa/oto-queue") ||
    pathname.startsWith("/zalo-oa/moto")
  ) {
    return "zalo_zns";
  }
  if (
    pathname.startsWith("/zalo-oa/oto-queue") ||
    pathname.startsWith("/zalo-oa/groups")
  ) {
    return "__ZALO_ZNS_OR_OA__";
  }
  if (
    pathname.startsWith("/zalo-oa/history") ||
    pathname === "/zalo-oa"
  ) {
    return "zalo_oa";
  }

  return null;
}

/**
 * Kiểm tra tài khoản có được tick quyền nhận thông báo & xử lý tin nhắn Zalo OA chưa đọc hay không
 * (Bật khi vai trò được tick "Hộp thư Tư vấn" [zalo_inbox] HOẶC "Quản lý Zalo OA" [zalo_oa])
 */
export function canReceiveZaloAlerts(
  rawRole: string,
  customMatrix?: RbacMatrixMap | null
): boolean {
  const role = normalizeRole(rawRole);
  if (!role || role === "Guest") return false;
  if (role === "Admin") return true;
  return (
    isRoleAllowedForModule(role, "zalo_inbox", customMatrix) ||
    isRoleAllowedForModule(role, "zalo_oa", customMatrix)
  );
}

export function hasPermission(
  rawRole: string,
  functionIdOrHref: string,
  customMatrix?: RbacMatrixMap | null
): boolean {
  const role = normalizeRole(rawRole);
  if (!role || role === "Guest") return false;
  if (role === "Admin") return true;

  if (isTienThanhOtoScopedRole(role)) {
    const cleanTarget = (functionIdOrHref || "").split("?")[0];
    return (
      cleanTarget === "/admissions/oto" ||
      cleanTarget === "/courses/create" ||
      cleanTarget === "/courses" ||
      cleanTarget === "/lesson-plans/oto" ||
      cleanTarget === "/cars" ||
      cleanTarget === "/teachers"
    );
  }

  if (functionIdOrHref === "Tổng quan" || functionIdOrHref === "Lịch biểu") {
    return true;
  }

  if (functionIdOrHref.startsWith("/")) {
    return canAccessPath(role, functionIdOrHref, customMatrix);
  }

  if (functionIdOrHref === "Zalo OA") {
    return (
      isRoleAllowedForModule(role, "zalo_inbox", customMatrix) ||
      isRoleAllowedForModule(role, "zalo_ai_bot", customMatrix) ||
      isRoleAllowedForModule(role, "zalo_zns", customMatrix) ||
      isRoleAllowedForModule(role, "zalo_oa", customMatrix) ||
      isRoleAllowedForModule(role, "zalo_config", customMatrix)
    );
  }

  return isRoleAllowedForModule(role, functionIdOrHref, customMatrix);
}

/**
 * Kiểm tra quyền truy cập ở mức URL trang (dùng trong proxy.ts, Sidebar và CommandPalette)
 */
export function canAccessPath(
  rawRole: string,
  rawPath: string,
  customMatrix?: RbacMatrixMap | null
): boolean {
  const role = normalizeRole(rawRole);
  if (!role || role === "Guest") return false;
  if (role === "Admin") return true;

  if (isTienThanhOtoScopedRole(role)) {
    const [rawPathname, qs] = (rawPath || "").split("?");
    const pathname = rawPathname || "/";
    if (qs) {
      const sp = new URLSearchParams(qs);
      if (sp.get("dept") === "ke-toan") return false;
    }
    return (
      pathname === "/forbidden" ||
      pathname === "/admissions/oto" ||
      pathname === "/courses/create" ||
      pathname === "/courses" ||
      pathname === "/lesson-plans/oto" ||
      pathname === "/cars" ||
      pathname === "/teachers"
    );
  }

  // Các lối tắt chuyên biệt của khu vực Phòng Kế toán (?dept=ke-toan) chỉ hiển thị cho vai trò Kế toán (và Admin) để không nhân đôi menu ở phòng ban khác
  if (rawPath.includes("?")) {
    const [, qs] = rawPath.split("?");
    const sp = new URLSearchParams(qs || "");
    if (sp.get("dept") === "ke-toan" && role !== "Kế toán") {
      return false;
    }
  }

  const moduleId = resolveModuleIdForPath(rawPath);
  if (!moduleId) return false;
  if (moduleId === "__PUBLIC_AUTH__") return true;
  if (moduleId === "__ZALO_INBOX_OR_OA__") {
    return canReceiveZaloAlerts(role, customMatrix);
  }
  if (moduleId === "__ZALO_ZNS_OR_OA__") {
    return (
      isRoleAllowedForModule(role, "zalo_zns", customMatrix) ||
      isRoleAllowedForModule(role, "zalo_oa", customMatrix)
    );
  }
  if (moduleId === "__ARCHIVE_ANY__") {
    return (
      isRoleAllowedForModule(role, "giao_vien", customMatrix) ||
      isRoleAllowedForModule(role, "phuong_tien", customMatrix)
    );
  }
  if (moduleId === "__EXAM_ARCHIVE_ANY__") {
    return (
      isRoleAllowedForModule(role, "so_sach", customMatrix) ||
      isRoleAllowedForModule(role, "tot_nghiep", customMatrix) ||
      isRoleAllowedForModule(role, "sat_hach", customMatrix)
    );
  }
  if (moduleId === "__GRAD_CHECKIN_OR_TN__") {
    return (
      isRoleAllowedForModule(role, "checkin_tot_nghiep", customMatrix) ||
      isRoleAllowedForModule(role, "tot_nghiep", customMatrix)
    );
  }

  return isRoleAllowedForModule(role, moduleId, customMatrix);
}

/**
 * Kiểm tra quyền gọi API Route (/api/*) theo Ma trận Phân quyền động
 */
export function canAccessApiPath(
  rawRole: string,
  pathname: string,
  customMatrix?: RbacMatrixMap | null
): boolean {
  const role = normalizeRole(rawRole);
  if (!role || role === "Guest") return false;
  if (role === "Admin") return true;

  if (isTienThanhOtoScopedRole(role)) {
    return (
      pathname === "/api/me" ||
      pathname === "/api/logout" ||
      pathname === "/api/rbac" ||
      pathname.startsWith("/api/export/course-decision") ||
      pathname === "/api/export/document-preview" ||
      pathname === "/api/export/docx" ||
      pathname === "/api/export/xlsx" ||
      pathname === "/api/export/oto/zip" ||
      pathname === "/api/upload" ||
      pathname.startsWith("/api/files/Luu_Tru_Giao_an/Giao_an_Oto/") ||
      pathname.startsWith("/api/files/Ho_so_Hoc_vien/")
    );
  }

  if (
    pathname === "/api/me" ||
    pathname === "/api/logout" ||
    pathname === "/api/rbac" ||
    pathname === "/api/zalo/unread" ||
    pathname === "/api/notifications"
  ) {
    return true;
  }

  if (pathname.startsWith("/api/setup") || pathname.startsWith("/api/zalo/callback")) {
    return false;
  }

  if (pathname.startsWith("/api/nas/")) {
    return isRoleAllowedForModule(role, "o_nas", customMatrix);
  }

  if (pathname.startsWith("/api/training-cards/")) {
    return isRoleAllowedForModule(role, "tao_the_dao_tao", customMatrix);
  }

  if (pathname.startsWith("/api/qr-generator")) {
    return (
      isRoleAllowedForModule(role, "tao_ma_qr", customMatrix) ||
      isRoleAllowedForModule(role, "dao_tao", customMatrix)
    );
  }

  if (
    pathname.startsWith("/api/graduation/checkin") ||
    pathname.startsWith("/api/graduation/minutes/photo")
  ) {
    return (
      isRoleAllowedForModule(role, "checkin_tot_nghiep", customMatrix) ||
      isRoleAllowedForModule(role, "tot_nghiep", customMatrix) ||
      isRoleAllowedForModule(role, "dao_tao", customMatrix)
    );
  }

  if (pathname.startsWith("/api/graduation/")) {
    return (
      isRoleAllowedForModule(role, "tot_nghiep", customMatrix) ||
      isRoleAllowedForModule(role, "checkin_tot_nghiep", customMatrix) ||
      isRoleAllowedForModule(role, "dao_tao", customMatrix) ||
      isRoleAllowedForModule(role, "so_sach", customMatrix)
    );
  }

  if (pathname.startsWith("/api/testing/checkin")) {
    return (
      isRoleAllowedForModule(role, "checkin_sat_hach", customMatrix) ||
      isRoleAllowedForModule(role, "sat_hach", customMatrix)
    );
  }

  if (pathname.startsWith("/api/testing/minutes/portrait")) {
    return (
      isRoleAllowedForModule(role, "checkin_sat_hach", customMatrix) ||
      isRoleAllowedForModule(role, "sat_hach", customMatrix) ||
      isRoleAllowedForModule(role, "cap_bang", customMatrix)
    );
  }

  if (pathname.startsWith("/api/testing/")) {
    return (
      isRoleAllowedForModule(role, "sat_hach", customMatrix) ||
      isRoleAllowedForModule(role, "cap_bang", customMatrix)
    );
  }

  if (
    pathname.startsWith("/api/decisions/") ||
    pathname.startsWith("/api/exam-archive/") ||
    pathname.startsWith("/api/documents/") ||
    pathname.startsWith("/api/export/contracts") ||
    pathname.startsWith("/api/logs/prints")
  ) {
    return (
      isRoleAllowedForModule(role, "so_sach", customMatrix) ||
      isRoleAllowedForModule(role, "tot_nghiep", customMatrix) ||
      isRoleAllowedForModule(role, "sat_hach", customMatrix)
    );
  }

  if (
    pathname.startsWith("/api/export/yard-practice") ||
    pathname.startsWith("/api/export/practice")
  ) {
    return isRoleAllowedForModule(role, "thue_xe", customMatrix);
  }

  if (pathname.startsWith("/api/export/")) {
    return (
      isRoleAllowedForModule(role, "dao_tao_khoa", customMatrix) ||
      isRoleAllowedForModule(role, "dao_tao", customMatrix) ||
      isRoleAllowedForModule(role, "tuyen_sinh", customMatrix) ||
      isRoleAllowedForModule(role, "hoa_don_dien_tu", customMatrix) ||
      isRoleAllowedForModule(role, "tot_nghiep", customMatrix) ||
      isRoleAllowedForModule(role, "sat_hach", customMatrix) ||
      isRoleAllowedForModule(role, "so_sach", customMatrix)
    );
  }

  if (pathname.startsWith("/api/upload")) {
    return (
      isRoleAllowedForModule(role, "tuyen_sinh", customMatrix) ||
      isRoleAllowedForModule(role, "dao_tao", customMatrix) ||
      isRoleAllowedForModule(role, "giao_vien", customMatrix) ||
      isRoleAllowedForModule(role, "phuong_tien", customMatrix) ||
      isRoleAllowedForModule(role, "so_sach", customMatrix)
    );
  }

  if (
    pathname.startsWith("/api/files/") ||
    pathname.startsWith("/api/images/portraits/") ||
    pathname.startsWith("/api/proxy-image")
  ) {
    return true;
  }

  return false;
}

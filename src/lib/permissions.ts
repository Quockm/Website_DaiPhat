export const ROLES = [
  "Admin",
  "Đào tạo",
  "Khảo thí",
  "Tuyển sinh Văn phòng",
  "Tuyển sinh Sân",
  "Kế toán",
  "Lưu trữ",
  "Tư vấn",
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
  "Đào tạo": {
    label: "Phòng Đào tạo",
    defaultBoPhan: "Phòng Đào tạo",
    summary: "Quản lý khóa học, duyệt khóa, xe & giáo viên, thẻ đào tạo, giáo án, kỳ thi, tốt nghiệp, sát hạch, vắng rớt.",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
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
  "Lưu trữ": {
    label: "Hồ sơ & Lưu trữ Văn thư",
    defaultBoPhan: "Bộ phận Lưu trữ",
    summary: "Quản lý tủ hồ sơ Vắng rớt, Sổ sách - Quyết định - Công văn, Lưu trữ NAS & Bàn giao hồ sơ Xe/Giáo viên.",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
  },
  "Tư vấn": {
    label: "Tư vấn & CSKH Zalo OA",
    defaultBoPhan: "Bộ phận Tư vấn",
    summary: "Trực Hộp thư Zalo OA, câu hỏi FAQ Trợ lý AI, gửi chiến dịch thông báo ZNS và tiếp nhận hồ sơ tuyển sinh.",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

export function normalizeRole(rawRole?: string | null): string {
  const r = (rawRole || "").trim();
  if (r === "Tuyển Sinh") return "Tuyển sinh Văn phòng";
  return r;
}

export const ADMISSION_ROLES = [
  "Tuyển sinh Văn phòng",
  "Tuyển sinh Sân",
  "Tuyển Sinh",
];

export const CUSTOMER_CARE_ROLES = [
  "Admin",
  "Đào tạo",
  "Tuyển sinh Văn phòng",
  "Tuyển sinh Sân",
  "Tuyển Sinh",
  "Tư vấn",
];

export const DEFAULT_ROLE_MATRIX: RoleMatrixDefinition[] = [
  // 1. Nhóm Tuyển sinh & Đào tạo
  {
    id: "tuyen_sinh",
    name: "Tuyển sinh",
    group: "Tuyển sinh & Đào tạo",
    description: "Hàng chờ, Tuyển sinh Mô tô / Ô tô, Danh sách học viên tuyển sinh",
    roles: ["Admin", "Đào tạo", "Tuyển sinh Văn phòng", "Tuyển sinh Sân", "Kế toán", "Tư vấn"],
  },
  {
    id: "dao_tao_khoa",
    name: "Tạo khóa, Duyệt khóa & Phân bổ",
    group: "Tuyển sinh & Đào tạo",
    description: "Mở khóa mới, Phê duyệt danh sách khóa, Phân công Xe & Giáo viên",
    roles: ["Admin", "Đào tạo"],
  },
  {
    id: "dao_tao",
    name: "Tiến độ Đào tạo & Theo dõi HV",
    group: "Tuyển sinh & Đào tạo",
    description: "Xem tiến độ đào tạo các khóa, Tra cứu & theo dõi hồ sơ học viên",
    roles: ["Admin", "Đào tạo", "Khảo thí", "Kế toán", "Lưu trữ"],
  },
  {
    id: "tao_the_dao_tao",
    name: "Tạo Thẻ Đào Tạo Học Viên",
    group: "Tuyển sinh & Đào tạo",
    description: "Quét ảnh học viên từ NAS & xuất in Thẻ học viên tập lái A4 (9 thẻ)",
    roles: ["Admin", "Đào tạo", "Khảo thí", "Lưu trữ"],
  },
  {
    id: "theo_doi_so_sach",
    name: "Theo dõi Sổ Sách Khóa Học",
    group: "Tuyển sinh & Đào tạo",
    description: "Theo dõi tiến độ Quyết định, Báo cáo BC1/BC2, Giáo án, 4 Sổ sách, Hợp đồng & Thẻ ĐT của từng khóa",
    roles: ["Admin", "Đào tạo", "Khảo thí", "Tuyển sinh Văn phòng", "Kế toán", "Lưu trữ"],
  },
  {
    id: "thue_xe",
    name: "Thuê xe (Tập sân & Sân thi)",
    group: "Tuyển sinh & Đào tạo",
    description: "Lịch thuê xe tập sân, Check-in QR & Lịch tập xe sân sát hạch",
    roles: ["Admin", "Đào tạo", "Khảo thí", "Kế toán", "Tuyển sinh Sân"],
  },
  {
    id: "hoa_don_dien_tu",
    name: "Hoá đơn điện tử",
    group: "Tuyển sinh & Đào tạo",
    description: "Quản lý xuất hoá đơn điện tử học viên Mô tô & Ô tô",
    roles: ["Admin", "Kế toán", "Đào tạo", "Tuyển sinh Văn phòng", "Lưu trữ"],
  },

  // 2. Nhóm Khảo thí & Hậu kiểm
  {
    id: "quan_ly_ky_thi",
    name: "Quản lý kỳ thi",
    group: "Khảo thí & Hậu kiểm",
    description: "Lịch thi tổng hợp & Lịch tập / Kiểm tra xe định kỳ",
    roles: ["Admin", "Đào tạo", "Khảo thí"],
  },
  {
    id: "tot_nghiep",
    name: "Tốt nghiệp",
    group: "Khảo thí & Hậu kiểm",
    description: "Upload dữ liệu, Xét điều kiện, Danh sách dự thi & Điểm thi Tốt nghiệp",
    roles: ["Admin", "Đào tạo", "Khảo thí"],
  },
  {
    id: "sat_hach",
    name: "Sát hạch",
    group: "Khảo thí & Hậu kiểm",
    description: "Xét điều kiện, Giám sát phòng thi & Nhập điểm / Thống kê Sát hạch",
    roles: ["Admin", "Đào tạo", "Khảo thí"],
  },
  {
    id: "vang_rot",
    name: "Vắng Rớt",
    group: "Khảo thí & Hậu kiểm",
    description: "Hồ sơ Vắng rớt Tốt nghiệp, Sát hạch & Quản lý ngăn xếp tủ lưu trữ",
    roles: ["Admin", "Đào tạo", "Khảo thí", "Lưu trữ", "Kế toán"],
  },

  // 3. Nhóm Chăm sóc khách hàng (Zalo OA)
  {
    id: "zalo_inbox",
    name: "Hộp thư Tư vấn",
    group: "Chăm sóc khách hàng",
    description: "Nhắn tin tư vấn trực tiếp học viên qua Zalo Official Account",
    roles: ["Admin", "Đào tạo", "Tuyển sinh Văn phòng", "Tuyển sinh Sân", "Tư vấn"],
  },
  {
    id: "zalo_ai_bot",
    name: "Trợ lý AI Tự động",
    group: "Chăm sóc khách hàng",
    description: "Cấu hình kịch bản FAQ & Chatbot AI trả lời tự động Zalo OA",
    roles: ["Admin", "Đào tạo", "Tuyển sinh Văn phòng", "Tư vấn"],
  },
  {
    id: "zalo_zns",
    name: "Thông báo Zalo ZNS",
    group: "Chăm sóc khách hàng",
    description: "Gửi ZNS Trúng tuyển, Học Online Ô tô, Chiến dịch Mô tô & Nhắc lịch thi",
    roles: ["Admin", "Đào tạo", "Khảo thí", "Tuyển sinh Văn phòng", "Tư vấn"],
  },
  {
    id: "zalo_oa",
    name: "Quản lý Zalo OA",
    group: "Chăm sóc khách hàng",
    description: "Hàng đợi gửi tin tự động & Báo cáo lịch sử gửi tin ZNS",
    roles: ["Admin", "Đào tạo", "Khảo thí", "Tuyển sinh Văn phòng", "Tư vấn"],
  },
  {
    id: "zalo_config",
    name: "Cấu hình & Webhook Zalo",
    group: "Chăm sóc khách hàng",
    description: "Quản lý OAuth Token, Secret Key & Webhook Zalo OA",
    roles: ["Admin"],
  },

  // 4. Nhóm Nguồn lực, Sổ sách & Hệ thống
  {
    id: "giao_vien",
    name: "Giáo viên",
    group: "Nguồn lực & Hệ thống",
    description: "Danh sách giáo viên, Hồ sơ lưu trữ & Bàn giao giáo viên",
    roles: ["Admin", "Đào tạo", "Lưu trữ"],
  },
  {
    id: "phuong_tien",
    name: "Phương tiện",
    group: "Nguồn lực & Hệ thống",
    description: "Danh sách xe tập lái, Thiết bị DAT, Lưu trữ & Bàn giao xe",
    roles: ["Admin", "Đào tạo", "Lưu trữ"],
  },
  {
    id: "so_sach",
    name: "Sổ sách",
    group: "Nguồn lực & Hệ thống",
    description: "Quyết định khóa, Công văn, Giáo án Mô tô/Ô tô, Hợp đồng ĐT & Sổ lên lớp",
    roles: ["Admin", "Đào tạo", "Kế toán", "Lưu trữ", "Tuyển sinh Văn phòng"],
  },
  {
    id: "o_nas",
    name: "Ổ NAS",
    group: "Nguồn lực & Hệ thống",
    description: "Truy cập Backup Server D & Kho tệp NAS (kèm kiểm duyệt IP/MAC từng máy)",
    roles: [
      "Admin",
      "Đào tạo",
      "Khảo thí",
      "Tuyển sinh Văn phòng",
      "Tuyển sinh Sân",
      "Kế toán",
      "Lưu trữ",
      "Tư vấn",
    ],
  },
  {
    id: "cau_hinh",
    name: "Cấu hình hệ thống",
    group: "Nguồn lực & Hệ thống",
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
  if (pathname.startsWith("/courses") || pathname.startsWith("/students")) {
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
  if (pathname.startsWith("/exams/graduation")) {
    return "tot_nghiep";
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
    pathname.startsWith("/zalo-oa/admission-notice") ||
    pathname.startsWith("/zalo-oa/exam-reminder") ||
    pathname.startsWith("/zalo-oa/oto") && !pathname.startsWith("/zalo-oa/oto-queue") ||
    pathname.startsWith("/zalo-oa/moto")
  ) {
    return "zalo_zns";
  }
  if (pathname.startsWith("/zalo-oa/oto-queue")) {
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

  if (pathname.startsWith("/api/testing/")) {
    return isRoleAllowedForModule(role, "sat_hach", customMatrix);
  }

  if (
    pathname.startsWith("/api/decisions/") ||
    pathname.startsWith("/api/documents/") ||
    pathname.startsWith("/api/export/contracts") ||
    pathname.startsWith("/api/logs/prints")
  ) {
    return isRoleAllowedForModule(role, "so_sach", customMatrix);
  }

  if (
    pathname.startsWith("/api/export/yard-practice") ||
    pathname.startsWith("/api/export/practice")
  ) {
    return isRoleAllowedForModule(role, "thue_xe", customMatrix);
  }

  if (pathname.startsWith("/api/export/")) {
    return (
      isRoleAllowedForModule(role, "dao_tao", customMatrix) ||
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

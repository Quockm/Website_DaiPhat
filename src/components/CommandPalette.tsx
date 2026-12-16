"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { hasPermission, type RbacMatrixMap } from "@/lib/permissions";
import {
  Search,
  LayoutDashboard,
  CalendarDays,
  UserPlus,
  GraduationCap,
  KeyRound,
  PencilLine,
  UserMinus,
  Briefcase,
  Car,
  Library,
  MessageSquare,
  Settings,
  CornerDownLeft,
  ArrowUpDown,
  X,
  HardDrive,
} from "lucide-react";

function normalizeText(str: string) {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

type CommandEntry = {
  id: string;
  label: string;
  group: string;
  permissionKey: string;
  href: string;
  keywords?: string;
  icon: any;
};

const ALL_COMMANDS: CommandEntry[] = [
  // 0. Bàn làm việc chung
  { id: "home", label: "Tổng quan hệ thống", group: "Bàn làm việc chung", permissionKey: "Tổng quan", href: "/", keywords: "dashboard trang chu thong ke", icon: LayoutDashboard },
  { id: "calendar", label: "Lịch biểu tổng hợp", group: "Bàn làm việc chung", permissionKey: "Lịch biểu", href: "/calendar", keywords: "lich bieu thang", icon: CalendarDays },
  { id: "students", label: "Tra cứu & Theo dõi Học viên", group: "Bàn làm việc chung", permissionKey: "/students", href: "/students", keywords: "tra cuu ho so hoc vien cccd tien do cong no", icon: GraduationCap },

  // 1. Tuyển sinh & Sân tập
  { id: "adm-queue", label: "Hàng chờ Tuyển sinh", group: "Tuyển sinh & Sân tập", permissionKey: "Tuyển sinh", href: "/admissions/queue", keywords: "nhap ho so cho phan khoa hang cho", icon: UserPlus },
  { id: "adm-moto", label: "Tuyển sinh Mô tô", group: "Tuyển sinh & Sân tập", permissionKey: "Tuyển sinh", href: "/admissions/moto", keywords: "xe may a1 a", icon: UserPlus },
  { id: "adm-oto", label: "Tuyển sinh Ô tô", group: "Tuyển sinh & Sân tập", permissionKey: "Tuyển sinh", href: "/admissions/oto", keywords: "oto b c1", icon: UserPlus },
  { id: "adm-students", label: "Danh sách Tuyển sinh", group: "Tuyển sinh & Sân tập", permissionKey: "Tuyển sinh", href: "/admissions/students", keywords: "tra cuu hoc vien tuyen sinh", icon: UserPlus },
  { id: "adm-list", label: "Đợt tuyển sinh đã tạo", group: "Tuyển sinh & Sân tập", permissionKey: "Tuyển sinh", href: "/admissions/list", keywords: "dot tuyen sinh", icon: UserPlus },
  { id: "rec-contracts", label: "Hợp đồng Đào tạo", group: "Tuyển sinh & Sân tập", permissionKey: "Sổ sách", href: "/records/contracts", keywords: "in hop dong tuyen sinh", icon: Library },
  { id: "yard-practice", label: "Thuê xe tập sân & Mã QR xe", group: "Tuyển sinh & Sân tập", permissionKey: "Thuê xe", href: "/yard-practice", keywords: "thue xe san tap checkin qr cat xe", icon: KeyRound },
  { id: "exam-practice", label: "Lịch tập xe & Sân thi Sát hạch", group: "Tuyển sinh & Sân tập", permissionKey: "Thuê xe", href: "/exams/testing/practice", keywords: "lich tap xe san thi cam ung", icon: KeyRound },

  // 2. Phòng Đào tạo
  { id: "course-create", label: "Tạo khóa đào tạo mới", group: "Phòng Đào tạo", permissionKey: "Đào tạo", href: "/courses/create", keywords: "mo khoa moi", icon: GraduationCap },
  { id: "course-approval", label: "Danh sách khóa chờ duyệt", group: "Phòng Đào tạo", permissionKey: "Đào tạo", href: "/courses/approval", keywords: "phe duyet khoa", icon: GraduationCap },
  { id: "course-progress", label: "Tiến độ đào tạo các khóa", group: "Phòng Đào tạo", permissionKey: "Đào tạo", href: "/courses", keywords: "tien do gantt lich khoa", icon: GraduationCap },
  { id: "allocations", label: "Phân công Xe & Giáo viên", group: "Phòng Đào tạo", permissionKey: "Đào tạo", href: "/allocations", keywords: "phan bo xe gv", icon: GraduationCap },
  { id: "training-cards", label: "Tạo Thẻ Đào Tạo Học Viên Ô Tô & Mô Tô (In A4 9 thẻ)", group: "Phòng Đào tạo", permissionKey: "/courses/training-cards", href: "/courses/training-cards", keywords: "tao the dao tao oto moto xe may a1 the hoc vien the tap lai in the a4 jp2 jpg", icon: GraduationCap },
  { id: "qr-generator", label: "Tạo mã QR (Quản lý Hồ sơ Sát hạch & Mã VietQR theo Giáo viên)", group: "Phòng Đào tạo", permissionKey: "/courses/qr-generator", href: "/courses/qr-generator", keywords: "tao ma qr vietqr le phi sat hach giao vien dau moi word pdf", icon: GraduationCap },
  { id: "teachers", label: "Danh sách Giáo viên", group: "Phòng Đào tạo", permissionKey: "Giáo viên", href: "/teachers", keywords: "giang vien cccd gplx", icon: Briefcase },
  { id: "teachers-handover", label: "Bàn giao hồ sơ Giáo viên", group: "Phòng Đào tạo", permissionKey: "Giáo viên", href: "/teachers/handover", keywords: "ban giao gv", icon: Briefcase },
  { id: "cars", label: "Danh sách Phương tiện tập lái", group: "Phòng Đào tạo", permissionKey: "Phương tiện", href: "/cars", keywords: "xe tap lai bien so dang kiem bao hiem", icon: Car },
  { id: "cars-dat", label: "Danh sách thiết bị DAT", group: "Phòng Đào tạo", permissionKey: "Phương tiện", href: "/cars/dat", keywords: "thiet bi giam sat hanh trinh dat", icon: Car },
  { id: "cars-handover", label: "Bàn giao Phương tiện", group: "Phòng Đào tạo", permissionKey: "Phương tiện", href: "/cars/handover", keywords: "ban giao xe", icon: Car },
  { id: "rec-lp-moto", label: "Giáo án Mô tô", group: "Phòng Đào tạo", permissionKey: "Sổ sách", href: "/lesson-plans/moto", keywords: "giao an xe may", icon: Library },
  { id: "rec-lp-oto", label: "Giáo án Ô tô", group: "Phòng Đào tạo", permissionKey: "Sổ sách", href: "/lesson-plans/oto", keywords: "giao an oto", icon: Library },
  { id: "rec-logbook", label: "Sổ sách Đào tạo & Sổ lên lớp", group: "Phòng Đào tạo", permissionKey: "Sổ sách", href: "/records/logbook", keywords: "so len lop so sach dao tao", icon: Library },

  // 3. Khảo thí & Sát hạch
  { id: "exam-schedule", label: "Lịch thi tổng hợp", group: "Khảo thí & Sát hạch", permissionKey: "Quản lý kỳ thi", href: "/exams/schedule", keywords: "lich thi", icon: CalendarDays },
  { id: "exam-car-inspect", label: "Kiểm tra xe định kỳ", group: "Khảo thí & Sát hạch", permissionKey: "Quản lý kỳ thi", href: "/exams/car-inspection", keywords: "ktra xe kiem tra xe lich tap xe", icon: Car },
  { id: "grad-upload", label: "Nạp dữ liệu & Upload Tốt nghiệp", group: "Khảo thí & Sát hạch", permissionKey: "Tốt nghiệp", href: "/exams/graduation/upload", keywords: "tot nghiep xml excel", icon: GraduationCap },
  { id: "grad-elig", label: "Xét điều kiện dự thi Tốt nghiệp", group: "Khảo thí & Sát hạch", permissionKey: "Tốt nghiệp", href: "/exams/graduation/eligibility", keywords: "xet du thi tn", icon: GraduationCap },
  { id: "grad-minutes", label: "Biên bản Tốt nghiệp (Chèn thông tin & Ảnh 3x4 học viên)", group: "Khảo thí & Sát hạch", permissionKey: "Tốt nghiệp", href: "/exams/graduation/minutes", keywords: "bien ban tot nghiep chen hinh anh 3x4 htkh", icon: GraduationCap },
  { id: "grad-students", label: "Danh sách dự thi Tốt nghiệp", group: "Khảo thí & Sát hạch", permissionKey: "Tốt nghiệp", href: "/exams/graduation/students", keywords: "ds thi tn stt", icon: GraduationCap },
  { id: "grad-checkin-roster", label: "Checkin Tốt Nghiệp — Danh sách thi Tốt nghiệp (Thêm/Sửa & Đồng bộ 2 máy)", group: "Khảo thí & Sát hạch", permissionKey: "/exams/graduation/checkin/roster", href: "/exams/graduation/checkin/roster", keywords: "danh sach thi tot nghiep them sua dong bo may quet may duyet stt", icon: GraduationCap },
  { id: "grad-checkin-admin", label: "Checkin Tốt Nghiệp — Máy Duyệt Hồ Sơ (Dò STT & Thi song song Luật/Hình)", group: "Khảo thí & Sát hạch", permissionKey: "/exams/graduation/checkin", href: "/exams/graduation/checkin", keywords: "checkin tot nghiep duyet ho so stt thi song song luat hinh oto dai phat", icon: GraduationCap },
  { id: "grad-checkin-scanner", label: "Checkin Tốt Nghiệp — Máy Quét CCCD & In Biên Lai Nhiệt (K80/K58)", group: "Khảo thí & Sát hạch", permissionKey: "/exams/graduation/checkin/scanner", href: "/exams/graduation/checkin/scanner", keywords: "quet cccd in bill bien lai nhiet thu tien ngay thi tot nghiep k80 k58", icon: GraduationCap },
  { id: "grad-scores", label: "Cập nhật điểm thi Tốt nghiệp", group: "Khảo thí & Sát hạch", permissionKey: "Tốt nghiệp", href: "/exams/graduation/scores", keywords: "diem tn stt", icon: GraduationCap },
  { id: "grad-stats", label: "Thống kê kết quả Tốt nghiệp", group: "Khảo thí & Sát hạch", permissionKey: "Tốt nghiệp", href: "/exams/graduation/stats", keywords: "bao cao tn", icon: GraduationCap },
  { id: "test-checkin-live", label: "Checkin Sát Hạch (Bấm duyệt nhanh trên Máy tính bảng)", group: "Khảo thí & Sát hạch", permissionKey: "/exams/checkin", href: "/exams/checkin", keywords: "checkin sat hach duyet nhanh tablet may tinh bang oto moto sql realtime", icon: PencilLine },
  { id: "test-checkin-scanner", label: "Trạm Quét Cổng Sát Hạch (LT Trên / TH Dưới • Súng QR & Camera)", group: "Khảo thí & Sát hạch", permissionKey: "/exams/checkin", href: "/exams/checkin/scanner", keywords: "tram quet cong qr cccd lt tren th duoi sung quet camera checkin", icon: PencilLine },
  { id: "test-elig", label: "Xét điều kiện dự thi Sát hạch", group: "Khảo thí & Sát hạch", permissionKey: "Sát hạch", href: "/exams/testing/eligibility", keywords: "xet du thi sh", icon: PencilLine },
  { id: "test-students", label: "Danh sách dự thi Sát hạch", group: "Khảo thí & Sát hạch", permissionKey: "Sát hạch", href: "/exams/testing/students", keywords: "ds thi sh", icon: PencilLine },
  { id: "test-minutes", label: "Biên bản & Thẻ thi Sát hạch (Quét VietQR Word + Ảnh 3x4)", group: "Khảo thí & Sát hạch", permissionKey: "Sát hạch", href: "/exams/testing/minutes", keywords: "bien ban sat hach the du thi qr code vietqr in the gv mau 06", icon: PencilLine },
  { id: "test-supervision", label: "Nhật ký Check-in Sát hạch (Lịch sử giờ quét LT & TH)", group: "Khảo thí & Sát hạch", permissionKey: "Sát hạch", href: "/exams/testing/supervision", keywords: "nhat ky checkin sat hach lich su gio quet", icon: PencilLine },
  { id: "test-scores", label: "Kết quả KQSH & Thống kê Sát hạch", group: "Khảo thí & Sát hạch", permissionKey: "Sát hạch", href: "/exams/testing/scores", keywords: "kqsh ket qua sat hach thong ke", icon: PencilLine },
  { id: "test-licenses", label: "Cấp bằng & Trả GPLX cho Học viên", group: "Khảo thí & Sát hạch", permissionKey: "/exams/testing/licenses", href: "/exams/testing/licenses", keywords: "cap bang tra bang gplx so gplx", icon: PencilLine },
  { id: "abs-grad", label: "Vắng Rớt Tốt nghiệp (VR TN)", group: "Khảo thí & Sát hạch", permissionKey: "Vắng Rớt", href: "/absent/graduation", keywords: "thi lai vang rot tn", icon: UserMinus },
  { id: "abs-test", label: "Vắng Rớt Sát hạch (VR SH)", group: "Khảo thí & Sát hạch", permissionKey: "Vắng Rớt", href: "/absent/testing", keywords: "thi lai vang rot sh", icon: UserMinus },
  { id: "abs-storage", label: "Ngăn xếp tủ hồ sơ Vắng/Rớt", group: "Khảo thí & Sát hạch", permissionKey: "Vắng Rớt", href: "/absent/storage", keywords: "luu kho ho so ngan xep", icon: UserMinus },

  // 4. Phòng Kế toán
  { id: "invoices", label: "Hoá đơn điện tử (Mô tô & Ô tô)", group: "Phòng Kế toán", permissionKey: "Hoá đơn điện tử", href: "/invoices", keywords: "hoadondientu hoa don dien tu xhd ke toan moto oto", icon: Library },
  { id: "acc-tuition", label: "Đối soát Học phí Tuyển sinh", group: "Phòng Kế toán", permissionKey: "/admissions/students?dept=ke-toan", href: "/admissions/students?dept=ke-toan", keywords: "doi soat hoc phi cong no ke toan", icon: Library },
  { id: "acc-qr-fee", label: "Lệ phí & Mã VietQR Sát hạch", group: "Phòng Kế toán", permissionKey: "/courses/qr-generator?dept=ke-toan", href: "/courses/qr-generator?dept=ke-toan", keywords: "le phi vietqr sat hach ke toan", icon: Library },

  // 5. Văn thư & Lưu trữ
  { id: "course-records-tracking", label: "Theo dõi Sổ Sách Khóa Học (QĐ, BC1/BC2, Giáo án, Sổ, HĐ)", group: "Văn thư & Lưu trữ", permissionKey: "/courses/records-tracking", href: "/courses/records-tracking", keywords: "theo doi so sach quyet dinh bc1 bc2 giao an hop dong bo sung thieu", icon: Library },
  { id: "rep-bc1", label: "Lưu trữ BC1 (Theo Khóa)", group: "Văn thư & Lưu trữ", permissionKey: "/records/exam-archive", href: "/records/exam-archive?tab=BC1", keywords: "luu tru bao cao bc1 mo khoa", icon: Library },
  { id: "rep-tn", label: "Lưu trữ Tốt nghiệp (Theo Kỳ TN)", group: "Văn thư & Lưu trữ", permissionKey: "/records/exam-archive", href: "/records/exam-archive?tab=TOT_NGHIEP", keywords: "luu tru bao cao tot nghiep htkh", icon: Library },
  { id: "rep-bc2", label: "Lưu trữ BC2 (Theo Kỳ TN & SH)", group: "Văn thư & Lưu trữ", permissionKey: "/records/exam-archive", href: "/records/exam-archive?tab=BC2", keywords: "luu tru bao cao bc2 kqdt", icon: Library },
  { id: "rep-sh", label: "Lưu trữ Sát hạch (Theo Kỳ SH)", group: "Văn thư & Lưu trữ", permissionKey: "/records/exam-archive", href: "/records/exam-archive?tab=SAT_HACH", keywords: "luu tru bao cao sat hach kqsh", icon: Library },
  { id: "teachers-archive", label: "Hồ sơ lưu trữ Giáo viên", group: "Văn thư & Lưu trữ", permissionKey: "Giáo viên", href: "/archive?tab=teachers", keywords: "file dinh kem gv luu tru", icon: Briefcase },
  { id: "cars-archive", label: "Hồ sơ lưu trữ Phương tiện", group: "Văn thư & Lưu trữ", permissionKey: "Phương tiện", href: "/archive?tab=cars", keywords: "file xe luu tru", icon: Car },
  { id: "rec-docs", label: "Công văn chung", group: "Văn thư & Lưu trữ", permissionKey: "Sổ sách", href: "/records/documents", keywords: "cong van van ban", icon: Library },
  { id: "nas-explorer", label: "Ổ NAS — Lưu trữ & Backup Server D", group: "Văn thư & Lưu trữ", permissionKey: "/nas", href: "/nas", keywords: "o nas synology backup server d luu tru file bc1 bc2", icon: HardDrive },

  // 6. Tư vấn & CSKH (Zalo OA)
  { id: "zalo-inbox", label: "Hộp thư Tư vấn — Trò chuyện Zalo OA", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Hộp thư Tư vấn", href: "/zalo-oa/inbox", keywords: "chat nhan tin tu van hop thu cskh zalo oa", icon: MessageSquare },
  { id: "zalo-ai-bot", label: "Trợ lý AI Tự động — Chatbot Tư vấn Zalo OA", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Trợ lý AI Tự động", href: "/zalo-oa/ai-bot", keywords: "ai bot chatbot tu dong tra loi gemini openai faq zalo oa", icon: MessageSquare },
  { id: "zalo-journey", label: "Lộ trình ZNS 6 Giai đoạn liên tục", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Thông báo Zalo ZNS", href: "/zalo-oa/journey", keywords: "lo trinh zns 6 giai doan lien tuc trung tuyen hoc online sa hinh tot nghiep sat hach", icon: MessageSquare },
  { id: "zalo-groups", label: "Nhóm Zalo khóa học (Link, QR & Thông báo 0đ)", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Quản lý Zalo OA", href: "/zalo-oa/groups", keywords: "nhom zalo gmf khoa khai giang tu tao tu dong group qr 0d", icon: MessageSquare },
  { id: "zalo-campaigns", label: "Chiến dịch đơn lẻ (Zalo ZNS)", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Thông báo Zalo ZNS", href: "/zalo-oa/campaigns", keywords: "chien dich don le gui tin le zalo zns", icon: MessageSquare },
  { id: "zalo-admission", label: "Thông báo Trúng tuyển (Zalo ZNS)", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Thông báo Zalo ZNS", href: "/zalo-oa/campaigns?tab=admission", keywords: "trung tuyen nhap hoc zalo zns 631653", icon: MessageSquare },
  { id: "zalo-oto", label: "Học Online Ô tô — Gửi ZNS GĐ1", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Thông báo Zalo ZNS", href: "/zalo-oa/campaigns?tab=oto", keywords: "tin nhan zalo oto hoc online gd1 592002", icon: MessageSquare },
  { id: "zalo-oto-gd2", label: "Học Online Ô tô (GĐ2 — Đã gửi GĐ1 chờ GĐ2)", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Thông báo Zalo ZNS", href: "/zalo-oa/campaigns?tab=oto-gd2", keywords: "hang cho gd2 hoc phan 2 da gui gd1 591528", icon: MessageSquare },
  { id: "zalo-sa-hinh", label: "Thông báo Học Sa hình (Zalo ZNS)", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Thông báo Zalo ZNS", href: "/zalo-oa/campaigns?tab=sa-hinh", keywords: "hoc sa hinh lich hoc thuc hanh zalo zns 681215", icon: MessageSquare },
  { id: "zalo-exam", label: "Nhắc lịch thi Tốt nghiệp & Sát hạch (ZNS)", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Thông báo Zalo ZNS", href: "/zalo-oa/campaigns?tab=exam", keywords: "nhac lich thi sat hach tot nghiep zalo zns 681200 591410", icon: MessageSquare },
  { id: "zalo-moto", label: "Chiến dịch ZNS Mô tô", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Thông báo Zalo ZNS", href: "/zalo-oa/campaigns?tab=moto", keywords: "tin nhan zalo moto 591410", icon: MessageSquare },
  { id: "zalo-queue", label: "Hàng đợi hẹn giờ ZNS tự động", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Quản lý Zalo OA", href: "/zalo-oa/oto-queue", keywords: "hang doi hen gio gd2 zalo", icon: MessageSquare },
  { id: "zalo-history", label: "Lịch sử & Báo cáo Zalo ZNS", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Quản lý Zalo OA", href: "/zalo-oa/history", keywords: "bao cao zns gui lai tin loi", icon: MessageSquare },
  { id: "zalo-config", label: "Cấu hình API & Webhook Zalo OA", group: "Tư vấn & CSKH (Zalo OA)", permissionKey: "Quản lý Zalo OA", href: "/zalo-oa/config", keywords: "token refresh oauth template webhook zalo", icon: MessageSquare },

  // 7. Quản trị Hệ thống
  { id: "settings", label: "Cấu hình hệ thống, Tài khoản & Phân quyền RBAC", group: "Quản trị Hệ thống", permissionKey: "Cấu hình", href: "/settings", keywords: "cai dat user phan quyen otp", icon: Settings },
];

export function openCommandPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("open-command-palette"));
  }
}

export default function CommandPalette({
  userRole = "Guest",
  rbacMatrix,
}: {
  userRole?: string;
  rbacMatrix?: RbacMatrixMap | null;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const permittedCommands = useMemo(
    () =>
      ALL_COMMANDS.filter((cmd) =>
        hasPermission(userRole, cmd.href, rbacMatrix)
      ),
    [userRole, rbacMatrix]
  );

  const filtered = useMemo(() => {
    const q = normalizeText(query.trim());
    if (!q) return permittedCommands;
    return permittedCommands.filter((cmd) => {
      const hay = normalizeText(`${cmd.label} ${cmd.group} ${cmd.keywords || ""}`);
      return q.split(/\s+/).every((token) => hay.includes(token));
    });
  }, [permittedCommands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    const onCustomOpen = () => setOpen(true);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("open-command-palette", onCustomOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("open-command-palette", onCustomOpen);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery("");
    }
  }, [open]);

  const handleSelect = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === "Enter" && filtered[selectedIndex]) {
      e.preventDefault();
      handleSelect(filtered[selectedIndex].href);
    }
  };

  useEffect(() => {
    if (!listRef.current) return;
    const activeEl = listRef.current.querySelector(`[data-cmd-index="${selectedIndex}"]`);
    if (activeEl && "scrollIntoView" in activeEl) {
      (activeEl as HTMLElement).scrollIntoView({ block: "nearest" });
    }
  }, [selectedIndex]);

  if (!open) return null;

  // Group items while preserving global index for keyboard navigation
  const grouped: { group: string; items: { entry: CommandEntry; flatIdx: number }[] }[] = [];
  filtered.forEach((entry, idx) => {
    let bucket = grouped.find((g) => g.group === entry.group);
    if (!bucket) {
      bucket = { group: entry.group, items: [] };
      grouped.push(bucket);
    }
    bucket.items.push({ entry, flatIdx: idx });
  });

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center pt-[10vh] sm:pt-[13vh] px-3 bg-slate-950/45 backdrop-blur-[2px]"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_64px_-12px_rgba(15,23,42,0.32)] overflow-hidden animate-ui-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Thanh tìm kiếm */}
        <div className="flex items-center gap-2.5 border-b border-slate-200/80 px-4 py-3">
          <Search className="w-4 h-4 text-indigo-600 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Nhập tên chức năng để chuyển trang nhanh (VD: hàng chờ, thuê xe, sát hạch)..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Xóa từ khóa"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="hidden sm:inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            ESC
          </button>
        </div>

        {/* Danh sách kết quả */}
        <div ref={listRef} className="max-h-[380px] overflow-y-auto p-2">
          {grouped.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-slate-700">
                Không tìm thấy chức năng phù hợp với &ldquo;{query}&rdquo;
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Thử gõ từ khóa ngắn hơn như &ldquo;xe&rdquo;, &ldquo;moto&rdquo;, &ldquo;điểm&rdquo;...
              </p>
            </div>
          ) : (
            grouped.map((bucket) => (
              <div key={bucket.group} className="mb-2.5 last:mb-0">
                <div className="px-2.5 py-1.5 mb-1 rounded-lg bg-slate-100/90 border-l-[3px] border-indigo-500 text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                  {bucket.group}
                </div>
                <div className="space-y-0.5">
                  {bucket.items.map(({ entry, flatIdx }) => {
                    const Icon = entry.icon;
                    const isSelected = flatIdx === selectedIndex;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        data-cmd-index={flatIdx}
                        onMouseEnter={() => setSelectedIndex(flatIdx)}
                        onClick={() => handleSelect(entry.href)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors cursor-pointer ${isSelected
                          ? "bg-indigo-50/90 text-indigo-950"
                          : "text-slate-700 hover:bg-slate-50"
                          }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`flex h-7 w-7 items-center justify-center rounded-lg border shrink-0 transition-colors ${isSelected
                              ? "border-indigo-200 bg-white text-indigo-600 shadow-2xs"
                              : "border-slate-200/70 bg-slate-50 text-slate-500"
                              }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <span className={`truncate ${isSelected ? "font-semibold" : "font-medium"}`}>
                            {entry.label}
                          </span>
                        </div>
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 shrink-0">
                            Mở <CornerDownLeft className="w-3 h-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Chân hướng dẫn phím tắt */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/80 px-4 py-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <ArrowUpDown className="w-3 h-3 text-slate-400" /> Di chuyển
            </span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="w-3 h-3 text-slate-400" /> Chọn trang
            </span>
          </div>
          <span className="text-slate-400 hidden sm:inline">Nhấn Ctrl + K mọi lúc để mở</span>
        </div>
      </div>
    </div>
  );
}

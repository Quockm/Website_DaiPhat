"use client";

import {
  getDefaultHomePathForRole,
  hasPermission,
  isTienThanhOtoScopedRole,
  type RbacMatrixMap,
} from "@/lib/permissions";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, useEffect, useMemo } from "react";
import Image from "next/image";
import logoImage from "../../public/logodp.png";
import { openCommandPalette } from "./CommandPalette";
import {
  LayoutDashboard,
  CalendarDays,
  GraduationCap,
  Settings,
  LogOut,
  PencilLine,
  UserPlus,
  Briefcase,
  Library,
  ChevronRight,
  ChevronDown,
  MessagesSquare,
  Bot,
  BellRing,
  UserMinus,
  Car,
  KeyRound,
  Search,
  ReceiptText,
  HardDrive,
  ClipboardCheck,
  FolderArchive,
  UserCheck,
  FileSignature,
  FileText,
  Users,
  Wallet,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";

type SubItem = {
  name: string;
  href: string;
  implemented?: boolean;
  exactMatchOnly?: boolean;
  matchPrefixes?: string[];
};

type NavItem = {
  name: string;
  section: string;
  href?: string;
  icon: any;
  subItems?: SubItem[];
};

const ALWAYS_OPEN_SECTION = "Bàn làm việc chung";
const COLLAPSED_STORAGE_KEY = "daiphat_sidebar_collapsed_depts_v1";

const navItems: NavItem[] = [
  // ================= 0. BÀN LÀM VIỆC CHUNG (DÙNG CHUNG MỌI PHÒNG BAN) =================
  {
    name: "Tổng quan",
    section: ALWAYS_OPEN_SECTION,
    href: "/",
    icon: LayoutDashboard,
  },
  {
    name: "Lịch biểu",
    section: ALWAYS_OPEN_SECTION,
    href: "/calendar",
    icon: CalendarDays,
  },
  {
    name: "Tra cứu Học viên",
    section: ALWAYS_OPEN_SECTION,
    href: "/students",
    icon: Users,
  },

  // ================= 1. TUYỂN SINH & SÂN TẬP =================
  {
    name: "Tuyển sinh",
    section: "Tuyển sinh & Sân tập",
    icon: UserPlus,
    subItems: [
      { name: "Hàng chờ Tuyển sinh", href: "/admissions/queue", implemented: true },
      { name: "Tuyển sinh Mô tô", href: "/admissions/moto", implemented: true },
      { name: "Tuyển sinh Ô tô", href: "/admissions/oto", implemented: true },
      { name: "Danh sách Tuyển sinh", href: "/admissions/students", implemented: true },
      { name: "Đợt TS đã tạo", href: "/admissions/list", implemented: true },
    ],
  },
  {
    name: "Hợp đồng Đào tạo",
    section: "Tuyển sinh & Sân tập",
    href: "/records/contracts",
    icon: FileSignature,
  },
  {
    name: "Điều phối Sân tập",
    section: "Tuyển sinh & Sân tập",
    icon: KeyRound,
    subItems: [
      { name: "Thuê xe tập sân & QR", href: "/yard-practice", implemented: true },
      { name: "Lịch tập & Sân sát hạch", href: "/exams/testing/practice", implemented: true },
    ],
  },

  // ================= 2. PHÒNG ĐÀO TẠO =================
  {
    name: "Quản lý Khóa học",
    section: "Phòng Đào tạo",
    icon: GraduationCap,
    subItems: [
      { name: "Tạo khóa mới", href: "/courses/create", implemented: true },
      { name: "Khóa chờ duyệt", href: "/courses/approval", implemented: true },
      { name: "Tiến độ đào tạo", href: "/courses", implemented: true },
      { name: "Phân công Xe & GV", href: "/allocations", implemented: true },
      { name: "Tạo Thẻ Đào Tạo", href: "/courses/training-cards", implemented: true },
      { name: "Tạo mã QR", href: "/courses/qr-generator", implemented: true },
    ],
  },
  {
    name: "Đội ngũ Giáo viên",
    section: "Phòng Đào tạo",
    icon: Briefcase,
    subItems: [
      { name: "Danh sách Giáo viên", href: "/teachers", implemented: true, exactMatchOnly: true },
      { name: "Bàn giao Giáo viên", href: "/teachers/handover", implemented: true },
    ],
  },
  {
    name: "Phương tiện & DAT",
    section: "Phòng Đào tạo",
    icon: Car,
    subItems: [
      { name: "Danh sách Phương tiện", href: "/cars", implemented: true, exactMatchOnly: true },
      { name: "Thiết bị DAT", href: "/cars/dat", implemented: true },
      { name: "Bàn giao Phương tiện", href: "/cars/handover", implemented: true },
    ],
  },
  {
    name: "Giáo án & Sổ lên lớp",
    section: "Phòng Đào tạo",
    icon: Library,
    subItems: [
      { name: "Giáo án Mô tô", href: "/lesson-plans/moto", implemented: true },
      { name: "Giáo án Ô tô", href: "/lesson-plans/oto", implemented: true },
      { name: "Sổ sách Đào tạo", href: "/records/logbook", implemented: true },
    ],
  },

  // ================= 3. KHẢO THÍ & SÁT HẠCH =================
  {
    name: "Lịch thi & Kiểm tra xe",
    section: "Khảo thí & Sát hạch",
    icon: CalendarDays,
    subItems: [
      { name: "Lịch thi tổng hợp", href: "/exams/schedule", implemented: true },
      { name: "Kiểm tra xe định kỳ", href: "/exams/car-inspection", implemented: true },
    ],
  },
  {
    name: "Tốt nghiệp (Ô tô)",
    section: "Khảo thí & Sát hạch",
    icon: GraduationCap,
    subItems: [
      {
        name: "1. Upload & Xét điều kiện",
        href: "/exams/graduation/upload",
        implemented: true,
        matchPrefixes: ["/exams/graduation/upload", "/exams/graduation/eligibility"],
      },
      {
        name: "2. Biên bản & DS dự thi",
        href: "/exams/graduation/minutes",
        implemented: true,
        matchPrefixes: ["/exams/graduation/minutes", "/exams/graduation/students"],
      },
      {
        name: "3. Điểm thi & Thống kê TN",
        href: "/exams/graduation/scores",
        implemented: true,
        matchPrefixes: ["/exams/graduation/scores", "/exams/graduation/stats"],
      },
    ],
  },
  {
    name: "Checkin Tốt Nghiệp",
    section: "Khảo thí & Sát hạch",
    icon: ClipboardCheck,
    subItems: [
      {
        name: "Danh sách thi Tốt nghiệp",
        href: "/exams/graduation/checkin/roster",
        implemented: true,
      },
      {
        name: "Máy Duyệt Hồ Sơ TN",
        href: "/exams/graduation/checkin",
        implemented: true,
        exactMatchOnly: true,
      },
      {
        name: "Máy Quét CCCD & In Bill",
        href: "/exams/graduation/checkin/scanner",
        implemented: true,
      },
    ],
  },
  {
    name: "Checkin Sát Hạch",
    section: "Khảo thí & Sát hạch",
    icon: UserCheck,
    subItems: [
      { name: "Bàn Duyệt Check-in", href: "/exams/checkin", implemented: true, exactMatchOnly: true },
      { name: "Trạm Quét Cổng (LT/TH)", href: "/exams/checkin/scanner", implemented: true },
    ],
  },
  {
    name: "Sát hạch & Cấp bằng",
    section: "Khảo thí & Sát hạch",
    icon: PencilLine,
    subItems: [
      {
        name: "1. Xét ĐK & DS dự thi",
        href: "/exams/testing/eligibility",
        implemented: true,
        matchPrefixes: ["/exams/testing/eligibility", "/exams/testing/students"],
      },
      { name: "2. Biên bản & Thẻ thi SH", href: "/exams/testing/minutes", implemented: true },
      { name: "3. Nhật ký Check-in SH", href: "/exams/testing/supervision", implemented: true },
      {
        name: "4. Kết quả & Thống kê KQSH",
        href: "/exams/testing/scores",
        implemented: true,
        matchPrefixes: [
          "/exams/testing/scores",
          "/exams/testing/stats",
          "/exams/testing/point",
        ],
      },
      { name: "5. Cấp bằng & Trả GPLX", href: "/exams/testing/licenses", implemented: true },
    ],
  },
  {
    name: "Hồ sơ Vắng / Rớt",
    section: "Khảo thí & Sát hạch",
    icon: UserMinus,
    subItems: [
      { name: "VR Tốt nghiệp", href: "/absent/graduation", implemented: true },
      { name: "VR Sát hạch", href: "/absent/testing", implemented: true },
      { name: "Ngăn xếp tủ Vắng/Rớt", href: "/absent/storage", implemented: true },
    ],
  },

  // ================= 4. PHÒNG KẾ TOÁN =================
  {
    name: "Hoá đơn điện tử",
    section: "Phòng Kế toán",
    href: "/invoices",
    icon: ReceiptText,
  },
  {
    name: "Đối soát & Lệ phí",
    section: "Phòng Kế toán",
    icon: Wallet,
    subItems: [
      {
        name: "Đối soát Học phí TS",
        href: "/admissions/students?dept=ke-toan",
        implemented: true,
      },
      {
        name: "Lệ phí & Mã VietQR SH",
        href: "/courses/qr-generator?dept=ke-toan",
        implemented: true,
      },
    ],
  },

  // ================= 5. VĂN THƯ & LƯU TRỮ =================
  {
    name: "Theo dõi Sổ sách Khóa",
    section: "Văn thư & Lưu trữ",
    href: "/courses/records-tracking",
    icon: ClipboardCheck,
  },
  {
    name: "Lưu trữ Báo cáo",
    section: "Văn thư & Lưu trữ",
    icon: FolderArchive,
    subItems: [
      { name: "Lưu trữ BC1 (Theo Khóa)", href: "/records/exam-archive?tab=BC1", implemented: true },
      { name: "Lưu trữ Tốt nghiệp", href: "/records/exam-archive?tab=TOT_NGHIEP", implemented: true },
      { name: "Lưu trữ BC2", href: "/records/exam-archive?tab=BC2", implemented: true },
      { name: "Lưu trữ Sát hạch", href: "/records/exam-archive?tab=SAT_HACH", implemented: true },
    ],
  },
  {
    name: "Hồ sơ Lưu trữ GV & Xe",
    section: "Văn thư & Lưu trữ",
    icon: FolderArchive,
    subItems: [
      { name: "Lưu trữ Giáo viên", href: "/archive?tab=teachers", implemented: true },
      { name: "Lưu trữ Phương tiện", href: "/archive?tab=cars", implemented: true },
    ],
  },
  {
    name: "Công văn chung",
    section: "Văn thư & Lưu trữ",
    href: "/records/documents",
    icon: FileText,
  },
  {
    name: "Ổ NAS",
    section: "Văn thư & Lưu trữ",
    href: "/nas",
    icon: HardDrive,
  },

  // ================= 6. TƯ VẤN & CSKH (ZALO OA) =================
  {
    name: "Hộp thư Tư vấn",
    section: "Tư vấn & CSKH (Zalo OA)",
    href: "/zalo-oa/inbox",
    icon: MessagesSquare,
  },
  {
    name: "Trợ lý AI Tự động",
    section: "Tư vấn & CSKH (Zalo OA)",
    href: "/zalo-oa/ai-bot",
    icon: Bot,
  },
  {
    name: "Chiến dịch & Quản lý ZNS",
    section: "Tư vấn & CSKH (Zalo OA)",
    icon: BellRing,
    subItems: [
      { name: "Lộ trình ZNS 6 Giai đoạn", href: "/zalo-oa/journey", implemented: true },
      { name: "Nhóm Zalo khóa học", href: "/zalo-oa/groups", implemented: true },
      {
        name: "Chiến dịch đơn lẻ",
        href: "/zalo-oa/campaigns",
        implemented: true,
        matchPrefixes: [
          "/zalo-oa/campaigns",
          "/zalo-oa/admission-notice",
          "/zalo-oa/oto",
          "/zalo-oa/moto",
          "/zalo-oa/sa-hinh",
          "/zalo-oa/exam-reminder",
        ],
      },
      { name: "Hàng đợi hẹn giờ tự động", href: "/zalo-oa/oto-queue", implemented: true },
      { name: "Lịch sử & Báo cáo ZNS", href: "/zalo-oa/history", implemented: true },
      { name: "Cấu hình & Webhook OA", href: "/zalo-oa/config", implemented: true },
    ],
  },

  // ================= 7. QUẢN TRỊ HỆ THỐNG =================
  {
    name: "Cấu hình & Phân quyền",
    section: "Quản trị Hệ thống",
    href: "/settings",
    icon: Settings,
  },
];

function isSubItemMatch(
  sub: SubItem,
  pathname: string,
  currentTab: string | null,
  currentDept: string | null
) {
  if (sub.href.includes("?")) {
    const [basePath, queryStr] = sub.href.split("?");
    if (pathname !== basePath) return false;
    const params = new URLSearchParams(queryStr);
    const targetDept = params.get("dept");
    if (targetDept) {
      return currentDept === targetDept;
    }
    const targetTab = params.get("tab");
    const defaultTab =
      basePath === "/archive"
        ? "teachers"
        : basePath === "/records/exam-archive"
          ? "BC1"
          : "";
    return (currentTab || defaultTab) === targetTab;
  }

  // Nếu đang mở lối tắt có ?dept=ke-toan thì chỉ highlight mục bên Phòng Kế toán, không highlight trùng mục gốc
  if (
    currentDept === "ke-toan" &&
    (sub.href === "/admissions/students" || sub.href === "/courses/qr-generator")
  ) {
    return false;
  }

  if (sub.href === "/zalo-oa/oto") {
    return pathname === "/zalo-oa/oto" && currentTab !== "gd2";
  }

  if (sub.matchPrefixes && sub.matchPrefixes.length > 0) {
    return sub.matchPrefixes.some(
      (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
    );
  }

  if (sub.href === "/courses") {
    return (
      pathname === "/courses" ||
      (pathname.startsWith("/courses/") &&
        !pathname.startsWith("/courses/create") &&
        !pathname.startsWith("/courses/approval") &&
        !pathname.startsWith("/courses/training-cards") &&
        !pathname.startsWith("/courses/qr-generator") &&
        !pathname.startsWith("/courses/records-tracking"))
    );
  }

  return sub.exactMatchOnly
    ? pathname === sub.href
    : pathname === sub.href || pathname.startsWith(sub.href + "/");
}

function isNavItemActive(
  item: NavItem,
  pathname: string,
  currentTab: string | null,
  currentDept: string | null
): boolean {
  if (item.subItems) {
    return item.subItems.some((sub) =>
      isSubItemMatch(sub, pathname, currentTab, currentDept)
    );
  }
  if (!item.href) return false;
  return item.href === "/"
    ? pathname === "/"
    : pathname === item.href || pathname.startsWith(item.href + "/");
}

function NavGroup({
  item,
  pathname,
  currentTab,
  currentDept,
  centerSuffix,
  badgeCount,
}: {
  item: NavItem;
  pathname: string;
  currentTab: string | null;
  currentDept: string | null;
  centerSuffix: string;
  badgeCount?: number;
}) {
  const withCenter = (href?: string) => {
    if (!href || !centerSuffix || href.includes("?")) return href || "#";
    const centerAware = new Set([
      "/",
      "/calendar",
      "/students",
      "/courses",
      "/courses/records-tracking",
      "/teachers",
      "/cars",
      "/admissions/queue",
    ]);
    return centerAware.has(href) ? `${href}${centerSuffix}` : href;
  };
  const isActiveGroup = isNavItemActive(item, pathname, currentTab, currentDept);

  const [isOpen, setIsOpen] = useState(isActiveGroup);

  useEffect(() => {
    if (isActiveGroup) setIsOpen(true);
  }, [isActiveGroup, pathname, currentTab, currentDept]);

  const Icon = item.icon;

  if (!item.subItems) {
    const isActive = isActiveGroup;
    return (
      <Link
        href={withCenter(item.href)}
        className={`group relative flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[13.5px] font-medium leading-snug transition-all min-w-0 ${
          isActive
            ? "bg-indigo-500/15 text-white font-semibold"
            : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {isActive && (
            <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-indigo-400" />
          )}
          <Icon
            className={`h-4 w-4 shrink-0 transition-colors ${
              isActive ? "text-indigo-400" : "text-slate-500 group-hover:text-slate-300"
            }`}
          />
          <span className="min-w-0 truncate">{item.name}</span>
        </div>
        {badgeCount && badgeCount > 0 ? (
          <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10.5px] font-extrabold leading-none shrink-0">
            {badgeCount > 99 ? "99+" : badgeCount}
          </span>
        ) : null}
      </Link>
    );
  }

  return (
    <div className="flex flex-col">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[13.5px] font-medium leading-snug transition-all w-full text-left cursor-pointer ${
          isActiveGroup && !isOpen
            ? "bg-slate-800/80 text-white"
            : isActiveGroup
              ? "text-slate-100 hover:bg-slate-800/50"
              : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon
            className={`h-4 w-4 shrink-0 transition-colors ${
              isActiveGroup ? "text-indigo-400" : "text-slate-500 group-hover:text-slate-300"
            }`}
          />
          <span className="min-w-0 truncate">{item.name}</span>
        </div>
        <ChevronRight
          className={`h-3.5 w-3.5 text-slate-500 shrink-0 transition-transform duration-150 ${
            isOpen ? "rotate-90 text-slate-400" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div className="ml-4 pl-2.5 border-l border-slate-800 flex flex-col gap-0.5 mt-0.5 mb-1">
          {item.subItems.map((sub) => {
            const isSubActive = isSubItemMatch(sub, pathname, currentTab, currentDept);
            return (
              <Link
                key={sub.href}
                href={withCenter(sub.href)}
                className={`relative flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] leading-snug transition-colors min-w-0 ${
                  isSubActive
                    ? "bg-indigo-500/15 text-indigo-300 font-semibold"
                    : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/50"
                }`}
              >
                {isSubActive && (
                  <span className="absolute -left-[11px] top-1.5 bottom-1.5 w-0.5 rounded-full bg-indigo-400" />
                )}
                <span className="min-w-0 truncate">{sub.name}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Sidebar({
  userRole = "Guest",
  rbacMatrix,
  zaloUnreadCount = 0,
}: {
  userRole?: string;
  rbacMatrix?: RbacMatrixMap | null;
  zaloUnreadCount?: number;
}) {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const currentTab = searchParams?.get("tab") || null;
  const currentDept = searchParams?.get("dept") || null;
  const currentCenter = searchParams?.get("center");
  const isTienThanhOtoOnly = isTienThanhOtoScopedRole(userRole);
  const centerSuffix =
    isTienThanhOtoOnly || currentCenter === "Tiến Thành"
      ? `?center=${encodeURIComponent("Tiến Thành")}`
      : "";

  const permittedNavItems = useMemo(
    () =>
      navItems
        .map((item) => {
          if (item.subItems) {
            const allowedSubs = item.subItems
              .filter((sub) => hasPermission(userRole, sub.href, rbacMatrix))
              .map((sub) =>
                isTienThanhOtoOnly && sub.href === "/courses"
                  ? { ...sub, name: "Lịch & Điều chỉnh ngày khóa" }
                  : sub
              );
            if (allowedSubs.length === 0) return null;
            return { ...item, subItems: allowedSubs };
          }
          return hasPermission(userRole, item.href || item.name, rbacMatrix) ? item : null;
        })
        .filter((item): item is NavItem => item !== null),
    [userRole, rbacMatrix, isTienThanhOtoOnly]
  );

  const sections = useMemo(() => {
    const grouped: { title: string; items: NavItem[] }[] = [];
    permittedNavItems.forEach((item) => {
      let sec = grouped.find((s) => s.title === item.section);
      if (!sec) {
        sec = { title: item.section, items: [] };
        grouped.push(sec);
      }
      sec.items.push(item);
    });
    return grouped;
  }, [permittedNavItems]);

  const collapsibleSectionTitles = useMemo(
    () =>
      sections
        .map((s) => s.title)
        .filter((title) => title !== ALWAYS_OPEN_SECTION),
    [sections]
  );

  const activeSectionTitle = useMemo(() => {
    for (const sec of sections) {
      if (
        sec.items.some((item) =>
          isNavItemActive(item, pathname, currentTab, currentDept)
        )
      ) {
        return sec.title;
      }
    }
    return null;
  }, [sections, pathname, currentTab, currentDept]);

  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(COLLAPSED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          setCollapsedSections(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Tự động mở khu vực Phòng ban đang chứa trang hiện tại
  useEffect(() => {
    if (activeSectionTitle && activeSectionTitle !== ALWAYS_OPEN_SECTION) {
      setCollapsedSections((prev) => {
        if (!prev[activeSectionTitle]) return prev;
        const next = { ...prev, [activeSectionTitle]: false };
        try {
          localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    }
  }, [activeSectionTitle]);

  const toggleSection = (title: string) => {
    if (title === ALWAYS_OPEN_SECTION) return;
    setCollapsedSections((prev) => {
      const next = { ...prev, [title]: !prev[title] };
      try {
        localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const anyCollapsibleOpen = collapsibleSectionTitles.some(
    (t) => !collapsedSections[t]
  );

  const handleToggleAllSections = () => {
    const collapseAll = anyCollapsibleOpen;
    const next: Record<string, boolean> = {};
    for (const title of collapsibleSectionTitles) {
      // Khi thu gọn tất cả, vẫn giữ mở khu vực đang chứa trang hiện tại nếu muốn hoặc thu gọn gọn gàng
      next[title] = collapseAll;
    }
    setCollapsedSections(next);
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-slate-950 text-slate-300 border-r border-slate-800/80 select-none">
      {/* Thương hiệu */}
      <div className="flex h-14 items-center justify-between border-b border-slate-800/80 px-4 shrink-0">
        <Link
          href={getDefaultHomePathForRole(userRole)}
          className="flex items-center gap-2.5 hover:opacity-90 transition-opacity min-w-0"
        >
          <div className="w-8 h-8 rounded-lg bg-white/95 p-0.5 flex items-center justify-center shrink-0 shadow-xs">
            <Image
              src={logoImage}
              alt="Logo Đại Phát"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="flex flex-col min-w-0 leading-tight">
            <span className="text-sm font-bold text-white tracking-tight truncate">
              {isTienThanhOtoOnly ? "Tiến Thành" : "Đại Phát"}
            </span>
            <span className="text-[11px] text-slate-500 font-medium truncate">
              {isTienThanhOtoOnly
                ? "Khóa & Tuyển sinh Ô tô"
                : "Quản trị Theo Phòng Ban"}
            </span>
          </div>
        </Link>
      </div>

      {/* Nút mở Bảng lệnh nhanh (Command Palette) + Thu gọn/Mở rộng Phòng ban */}
      <div className="px-3 pt-3 pb-1 shrink-0 flex items-center gap-1.5">
        <button
          type="button"
          onClick={openCommandPalette}
          className="flex flex-1 min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-900 hover:border-slate-700 px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="truncate">Tìm nhanh...</span>
          </span>
          <kbd className="rounded border border-slate-700/80 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 shrink-0">
            Ctrl K
          </kbd>
        </button>

        {collapsibleSectionTitles.length >= 2 && (
          <button
            type="button"
            onClick={handleToggleAllSections}
            title={
              anyCollapsibleOpen
                ? "Thu gọn tất cả khu vực phòng ban"
                : "Mở rộng tất cả khu vực phòng ban"
            }
            className="p-1.5 rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-800 text-slate-400 hover:text-slate-100 transition-colors cursor-pointer shrink-0"
          >
            {anyCollapsibleOpen ? (
              <ChevronsDownUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronsUpDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Cây điều hướng phân theo Khu vực Phòng ban */}
      <div className="flex-1 overflow-y-auto overscroll-contain py-2 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent">
        <nav className="flex flex-col gap-3 px-3">
          {sections.map((section) => {
            const isAlwaysOpen = section.title === ALWAYS_OPEN_SECTION;
            const isCollapsed = !isAlwaysOpen && Boolean(collapsedSections[section.title]);
            const isSectionActive = activeSectionTitle === section.title;
            const hasSectionUnread =
              section.items.some((it) => it.href === "/zalo-oa/inbox") &&
              zaloUnreadCount > 0;

            return (
              <div
                key={section.title}
                className={`flex flex-col ${
                  !isAlwaysOpen ? "pt-2" : ""
                }`}
              >
                {isAlwaysOpen ? (
                  <div
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-r-lg rounded-l-xs border-y border-r border-l-[3px] text-[11px] font-extrabold uppercase tracking-wider ${
                      isSectionActive
                        ? "bg-slate-800/95 border-y-slate-700 border-r-slate-700 border-l-indigo-400 text-white"
                        : "bg-slate-900 border-y-slate-800/90 border-r-slate-800/90 border-l-slate-500 text-slate-200"
                    }`}
                  >
                    <span className="truncate">{section.title}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleSection(section.title)}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-r-lg rounded-l-xs border-y border-r border-l-[3px] text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
                      isSectionActive
                        ? "bg-slate-800/95 border-y-slate-700 border-r-slate-700 border-l-indigo-400 text-white shadow-xs"
                        : "bg-slate-900/95 border-y-slate-800/90 border-r-slate-800/90 border-l-slate-500 text-slate-200 hover:bg-slate-800/80 hover:text-white hover:border-l-slate-300"
                    }`}
                  >
                    <span className="truncate">{section.title}</span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {isCollapsed && hasSectionUnread && (
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9.5px] font-extrabold leading-none">
                          {zaloUnreadCount > 99 ? "99+" : zaloUnreadCount}
                        </span>
                      )}
                      {isCollapsed && isSectionActive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                      )}
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-150 ${
                          isCollapsed
                            ? "-rotate-90 text-slate-400 group-hover:text-slate-200"
                            : isSectionActive
                              ? "text-indigo-300"
                              : "text-slate-400 group-hover:text-slate-200"
                        }`}
                      />
                    </span>
                  </button>
                )}

                {!isCollapsed && (
                  <div className="mt-1 ml-2 pl-2 border-l border-slate-800/80 flex flex-col gap-0.5">
                    {section.items.map((item) => (
                      <NavGroup
                        key={`${section.title}_${item.name}`}
                        item={item}
                        pathname={pathname}
                        currentTab={currentTab}
                        currentDept={currentDept}
                        centerSuffix={centerSuffix}
                        badgeCount={
                          item.href === "/zalo-oa/inbox"
                            ? zaloUnreadCount
                            : undefined
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Nút đăng xuất tinh gọn */}
      <div className="border-t border-slate-800/80 p-3 shrink-0">
        <button
          onClick={async () => {
            await fetch("/api/logout", { method: "POST" });
            window.location.href = "/login";
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-slate-400 transition-colors hover:bg-slate-900 hover:text-rose-400 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          Đăng xuất
        </button>
      </div>
    </div>
  );
}

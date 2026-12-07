"use client";

import { hasPermission, type RbacMatrixMap } from "@/lib/permissions";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, useEffect } from "react";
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
  MessageSquare,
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
} from "lucide-react";

type SubItem = {
  name: string;
  href: string;
  implemented?: boolean;
  exactMatchOnly?: boolean;
};

type NavItem = {
  name: string;
  section: string;
  href?: string;
  icon: any;
  subItems?: SubItem[];
};

const navItems: NavItem[] = [
  { name: "Tổng quan", section: "Bàn làm việc", href: "/", icon: LayoutDashboard },
  { name: "Lịch biểu", section: "Bàn làm việc", href: "/calendar", icon: CalendarDays },
  {
    name: "Tuyển sinh",
    section: "Tuyển sinh & Đào tạo",
    icon: UserPlus,
    subItems: [
      { name: "Hàng Chờ Tuyển Sinh", href: "/admissions/queue", implemented: true },
      { name: "Tuyển sinh Moto", href: "/admissions/moto", implemented: true },
      { name: "Tuyển sinh Oto", href: "/admissions/oto", implemented: true },
      { name: "Danh sách Tuyển Sinh", href: "/admissions/students", implemented: true },
      { name: "Danh sách đã tạo", href: "/admissions/list", implemented: true },
    ],
  },
  {
    name: "Đào tạo",
    section: "Tuyển sinh & Đào tạo",
    icon: GraduationCap,
    subItems: [
      { name: "Tạo khóa", href: "/courses/create", implemented: true },
      { name: "Danh Sách Chờ Duyệt", href: "/courses/approval", implemented: true },
      { name: "Tiến độ đào tạo", href: "/courses", implemented: true },
      { name: "Phân công Xe & GV", href: "/allocations", implemented: true },
      { name: "Theo dõi HV", href: "/students", implemented: true },
      { name: "Tạo Thẻ Đào Tạo", href: "/courses/training-cards", implemented: true },
    ],
  },
  {
    name: "Theo dõi Sổ Sách",
    section: "Tuyển sinh & Đào tạo",
    href: "/courses/records-tracking",
    icon: ClipboardCheck,
  },
  {
    name: "Thuê xe",
    section: "Tuyển sinh & Đào tạo",
    icon: KeyRound,
    subItems: [
      { name: "Thuê xe tập sân", href: "/yard-practice", implemented: true },
      { name: "Lịch tập xe & Sân thi", href: "/exams/testing/practice", implemented: true },
    ],
  },
  {
    name: "Hoá đơn điện tử",
    section: "Tuyển sinh & Đào tạo",
    href: "/invoices",
    icon: ReceiptText,
  },
  {
    name: "Quản lý kỳ thi",
    section: "Khảo thí & Hậu kiểm",
    icon: CalendarDays,
    subItems: [
      { name: "Lịch thi", href: "/exams/schedule", implemented: true },
      { name: "Lịch tập & Ktra xe", href: "/exams/car-inspection", implemented: true },
    ],
  },
  {
    name: "Tốt nghiệp",
    section: "Khảo thí & Hậu kiểm",
    icon: GraduationCap,
    subItems: [
      { name: "Upload dữ liệu", href: "/exams/graduation/upload", implemented: true },
      { name: "Xét điều kiện dự thi", href: "/exams/graduation/eligibility", implemented: true },
      { name: "Danh sách dự thi", href: "/exams/graduation/students", implemented: true },
      { name: "Cập nhật điểm thi", href: "/exams/graduation/scores", implemented: true },
      { name: "Thống kê kết quả", href: "/exams/graduation/stats", implemented: true },
    ],
  },
  {
    name: "Sát hạch",
    section: "Khảo thí & Hậu kiểm",
    icon: PencilLine,
    subItems: [
      { name: "Xét điều kiện dự thi", href: "/exams/testing/eligibility", implemented: true },
      { name: "Danh sách dự thi", href: "/exams/testing/students", implemented: true },
      { name: "Quản lý thi Sát hạch", href: "/exams/testing/supervision", implemented: true },
      { name: "Kết quả & Thống kê KQSH", href: "/exams/testing/scores", implemented: true },
    ],
  },
  {
    name: "Vắng Rớt",
    section: "Khảo thí & Hậu kiểm",
    icon: UserMinus,
    subItems: [
      { name: "VR TN", href: "/absent/graduation", implemented: true },
      { name: "VR SH", href: "/absent/testing", implemented: true },
      { name: "Quản lý ngăn xếp", href: "/absent/storage", implemented: true },
    ],
  },
  {
    name: "Hộp thư Tư vấn",
    section: "Chăm sóc khách hàng",
    href: "/zalo-oa/inbox",
    icon: MessagesSquare,
  },
  {
    name: "Trợ lý AI Tự động",
    section: "Chăm sóc khách hàng",
    href: "/zalo-oa/ai-bot",
    icon: Bot,
  },
  {
    name: "Thông báo Zalo ZNS",
    section: "Chăm sóc khách hàng",
    icon: BellRing,
    subItems: [
      { name: "Thông báo Trúng tuyển", href: "/zalo-oa/admission-notice", implemented: true },
      { name: "Học Online Ô tô (GĐ1)", href: "/zalo-oa/oto", implemented: true, exactMatchOnly: true },
      { name: "Hàng chờ Ô tô GĐ2", href: "/zalo-oa/oto?tab=gd2", implemented: true },
      { name: "Chiến dịch Mô tô", href: "/zalo-oa/moto", implemented: true },
      { name: "Nhắc lịch thi TN & SH", href: "/zalo-oa/exam-reminder", implemented: true },
    ],
  },
  {
    name: "Quản lý Zalo OA",
    section: "Chăm sóc khách hàng",
    icon: MessageSquare,
    subItems: [
      { name: "Hàng chờ GĐ2 & Hẹn giờ", href: "/zalo-oa/oto-queue", implemented: true },
      { name: "Lịch sử & Báo cáo", href: "/zalo-oa/history", implemented: true },
      { name: "Cấu hình & Webhook", href: "/zalo-oa/config", implemented: true },
    ],
  },
  {
    name: "Giáo viên",
    section: "Nguồn lực & Hệ thống",
    icon: Briefcase,
    subItems: [
      { name: "Danh sách giáo viên", href: "/teachers", implemented: true, exactMatchOnly: true },
      { name: "Lưu trữ Giáo viên", href: "/archive?tab=teachers", implemented: true },
      { name: "Bàn giao", href: "/teachers/handover", implemented: true },
    ],
  },
  {
    name: "Phương tiện",
    section: "Nguồn lực & Hệ thống",
    icon: Car,
    subItems: [
      { name: "Danh sách phương tiện", href: "/cars", implemented: true, exactMatchOnly: true },
      { name: "Danh sách DAT", href: "/cars/dat", implemented: true },
      { name: "Lưu trữ Phương tiện", href: "/archive?tab=cars", implemented: true },
      { name: "Bàn giao", href: "/cars/handover", implemented: true },
    ],
  },
  {
    name: "Sổ sách",
    section: "Nguồn lực & Hệ thống",
    icon: Library,
    subItems: [
      { name: "Quyết định khóa", href: "/records/decisions", implemented: true },
      { name: "Công văn chung", href: "/records/documents", implemented: true },
      { name: "Giáo án MOTO", href: "/lesson-plans/moto", implemented: true },
      { name: "Giáo án OTO", href: "/lesson-plans/oto", implemented: true },
      { name: "Hợp đồng ĐT", href: "/records/contracts", implemented: true },
      { name: "Quản lý Sổ Sách", href: "/records/logbook", implemented: true },
    ],
  },
  { name: "Ổ NAS", section: "Nguồn lực & Hệ thống", href: "/nas", icon: HardDrive },
  { name: "Cấu hình", section: "Nguồn lực & Hệ thống", href: "/settings", icon: Settings },
];

function isSubItemMatch(sub: SubItem, pathname: string, currentTab: string | null) {
  if (sub.href.includes("?")) {
    const [basePath, queryStr] = sub.href.split("?");
    const params = new URLSearchParams(queryStr);
    const targetTab = params.get("tab");
    if (pathname !== basePath) return false;
    const defaultTab = basePath === "/archive" ? "teachers" : "";
    return (currentTab || defaultTab) === targetTab;
  }
  if (sub.href === "/zalo-oa/oto") {
    return pathname === "/zalo-oa/oto" && currentTab !== "gd2";
  }
  if (sub.href === "/exams/testing/scores") {
    return (
      pathname.startsWith("/exams/testing/scores") ||
      pathname.startsWith("/exams/testing/stats") ||
      pathname.startsWith("/exams/testing/point")
    );
  }
  if (sub.href === "/courses") {
    return (
      pathname === "/courses" ||
      (pathname.startsWith("/courses/") &&
        !pathname.startsWith("/courses/create") &&
        !pathname.startsWith("/courses/approval") &&
        !pathname.startsWith("/courses/training-cards") &&
        !pathname.startsWith("/courses/records-tracking"))
    );
  }
  return sub.exactMatchOnly
    ? pathname === sub.href
    : pathname === sub.href || pathname.startsWith(sub.href + "/");
}

function NavGroup({
  item,
  pathname,
  currentTab,
  centerSuffix,
  badgeCount,
}: {
  item: NavItem;
  pathname: string;
  currentTab: string | null;
  centerSuffix: string;
  badgeCount?: number;
}) {
  const withCenter = (href?: string) => {
    if (!href || !centerSuffix || href.includes("?")) return href || "#";
    const centerAware = new Set([
      "/",
      "/calendar",
      "/courses",
      "/courses/records-tracking",
      "/teachers",
      "/cars",
      "/admissions/queue",
    ]);
    return centerAware.has(href) ? `${href}${centerSuffix}` : href;
  };
  const isActiveGroup =
    item.subItems?.some((sub) => isSubItemMatch(sub, pathname, currentTab)) || false;

  const [isOpen, setIsOpen] = useState(isActiveGroup);

  useEffect(() => {
    if (isActiveGroup) setIsOpen(true);
  }, [isActiveGroup, pathname, currentTab]);

  const Icon = item.icon;

  if (!item.subItems) {
    const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href || "");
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
            const isSubActive = isSubItemMatch(sub, pathname, currentTab);
            return (
              <Link
                key={sub.name}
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
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams?.get("tab") || null;
  const currentCenter = searchParams?.get("center");
  const centerSuffix =
    currentCenter === "Tiến Thành"
      ? `?center=${encodeURIComponent("Tiến Thành")}`
      : "";

  const permittedNavItems = navItems
    .map((item) => {
      if (item.subItems) {
        const allowedSubs = item.subItems.filter((sub) =>
          hasPermission(userRole, sub.href, rbacMatrix)
        );
        if (allowedSubs.length === 0) return null;
        return { ...item, subItems: allowedSubs };
      }
      return hasPermission(userRole, item.href || item.name, rbacMatrix) ? item : null;
    })
    .filter((item): item is NavItem => item !== null);

  // Nhóm menu theo Section để dễ quét mắt (chuẩn Linear / Stripe / Vercel)
  const sections: { title: string; items: NavItem[] }[] = [];
  permittedNavItems.forEach((item) => {
    let sec = sections.find((s) => s.title === item.section);
    if (!sec) {
      sec = { title: item.section, items: [] };
      sections.push(sec);
    }
    sec.items.push(item);
  });

  return (
    <div className="flex h-full w-full flex-col bg-slate-950 text-slate-300 border-r border-slate-800/80 select-none">
      {/* Thương hiệu */}
      <div className="flex h-14 items-center justify-between border-b border-slate-800/80 px-4 shrink-0">
        <Link
          href="/"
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
              Đại Phát
            </span>
            <span className="text-[11px] text-slate-500 font-medium truncate">
              Quản trị Đào tạo
            </span>
          </div>
        </Link>
      </div>

      {/* Nút mở Bảng lệnh nhanh (Command Palette) */}
      <div className="px-3 pt-3 pb-1 shrink-0">
        <button
          type="button"
          onClick={openCommandPalette}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/90 hover:bg-slate-900 hover:border-slate-700 px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="truncate">Tìm nhanh...</span>
          </span>
          <kbd className="rounded border border-slate-700/80 bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 shrink-0">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Cây điều hướng phân nhóm */}
      <div className="flex-1 overflow-y-auto overscroll-contain py-2 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent">
        <nav className="flex flex-col gap-4 px-3">
          {sections.map((section) => (
            <div key={section.title} className="flex flex-col gap-0.5">
              <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                {section.title}
              </div>
              {section.items.map((item) => (
                <NavGroup
                  key={item.name}
                  item={item}
                  pathname={pathname}
                  currentTab={currentTab}
                  centerSuffix={centerSuffix}
                  badgeCount={item.href === "/zalo-oa/inbox" ? zaloUnreadCount : undefined}
                />
              ))}
            </div>
          ))}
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

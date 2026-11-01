"use client";

import { hasPermission } from "@/lib/permissions";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, useEffect } from "react";
import Image from "next/image";
import logoImage from "../../public/logodp.png";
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
  ChevronDown,
  ChevronRight,
  Circle,
  Users,
  MessageSquare,
  FolderOpen,
  UserMinus,
  Car,
  ArrowRightLeft,
  Search,
  X
} from "lucide-react";

function normalizeText(str: string) {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

type SubItem = {
  name: string;
  href: string;
  implemented?: boolean;
  exactMatchOnly?: boolean;
};

type NavItem = {
  name: string;
  href?: string;
  icon: any;
  subItems?: SubItem[];
};

const navItems: NavItem[] = [
  { name: "Tổng quan", href: "/", icon: LayoutDashboard },
  { name: "Lịch biểu", href: "/calendar", icon: CalendarDays },
  { 
    name: "Tuyển sinh", 
    icon: UserPlus,
    subItems: [
      { name: "Tuyển sinh Moto", href: "/admissions/moto", implemented: true },
      { name: "Tuyển sinh Oto", href: "/admissions/oto", implemented: true },
      { name: "Danh sách Tuyển Sinh", href: "/admissions/students", implemented: true },
      { name: "Danh sách đã tạo", href: "/admissions/list", implemented: true },
    ]
  },
  { 
    name: "Quản lý kỳ thi", 
    icon: CalendarDays,
    subItems: [
      { name: "Lịch thi", href: "/exams/schedule", implemented: true },
      { name: "Lịch ktra xe", href: "/exams/car-inspection", implemented: true },
    ]
  },
  { 
    name: "Đào tạo", 
    icon: GraduationCap,
    subItems: [
      { name: "Tạo khóa", href: "/courses/create", implemented: true },
      { name: "Danh Sách Chờ Duyệt", href: "/courses/approval", implemented: true },
      { name: "Tiến độ đào tạo", href: "/courses", implemented: true },
      { name: "Phân công Xe & GV", href: "/allocations", implemented: true },
      { name: "Theo dõi HV", href: "/students", implemented: true },
    ]
  },
  { 
    name: "Tốt nghiệp", 
    icon: GraduationCap,
    subItems: [
      { name: "Upload dữ liệu", href: "/exams/graduation/upload", implemented: true },
      { name: "Xét điều kiện dự thi", href: "/exams/graduation/eligibility", implemented: true },
      { name: "Danh sách dự thi", href: "/exams/graduation/students", implemented: true },
      { name: "Cập nhật điểm thi", href: "/exams/graduation/scores", implemented: true },
      { name: "Thống kê kết quả", href: "/exams/graduation/stats", implemented: true },
    ]
  },
  {
    name: "Sát hạch",
    icon: PencilLine,
    subItems: [
      { name: "Lịch Xe & Sân thi", href: "/exams/testing/practice", implemented: true },
      { name: "Xét điều kiện dự thi", href: "/exams/testing/eligibility", implemented: true },
      { name: "Danh sách dự thi", href: "/exams/testing/students", implemented: true },
      { name: "Thống kê kết quả", href: "/exams/testing/stats", implemented: true },
    ]
  },
  { 
    name: "Vắng Rớt", 
    icon: UserMinus,
    subItems: [
      { name: "VR TN", href: "/absent/graduation", implemented: true },
      { name: "VR SH", href: "/absent/testing", implemented: true },
      { name: "Quản lý ngăn xếp", href: "/absent/storage", implemented: true },
    ]
  },
  { 
    name: "Giáo viên", 
    icon: Briefcase,
    subItems: [
      {
        name: "Danh sách giáo viên",
        href: "/teachers",
        implemented: true,
        exactMatchOnly: true
      },
      {
        name: "Lưu trữ Giáo viên",
        href: "/archive?tab=teachers",
        implemented: true
      },
      {
        name: "Bàn giao",
        href: "/teachers/handover",
        implemented: true
      }
    ]
  },
  { 
    name: "Phương tiện", 
    icon: Car,
    subItems: [
      {
        name: "Danh sách phương tiện",
        href: "/cars",
        implemented: true,
        exactMatchOnly: true
      },
      {
        name: "Danh sách DAT",
        href: "/cars/dat",
        implemented: true
      },
      {
        name: "Lưu trữ Phương tiện",
        href: "/archive?tab=cars",
        implemented: true
      },
      {
        name: "Bàn giao",
        href: "/cars/handover",
        implemented: true
      }
    ]
  },
  { 
    name: "Sổ sách", 
    icon: Library,
    subItems: [
      { name: "Quyết định khóa", href: "/records/decisions", implemented: true },
      { name: "Công văn chung", href: "/records/documents", implemented: true },
      { name: "Giáo án MOTO", href: "/lesson-plans/moto", implemented: true },
      { name: "Giáo án OTO", href: "/lesson-plans/oto", implemented: true },
      { name: "Hợp đồng ĐT", href: "/records/contracts", implemented: true },
      { name: "Quản lý Sổ Sách", href: "/records/logbook", implemented: true },
    ]
  },
  { 
    name: "Zalo OA", 
    icon: MessageSquare,
    subItems: [
      { name: "Chiến dịch ZNS Moto", href: "/zalo-oa/moto", implemented: true },
      { name: "Chiến dịch ZNS Oto", href: "/zalo-oa/oto", implemented: true },
      { name: "Cấu hình API", href: "/zalo-oa/config", implemented: true },
      { name: "Lịch sử & Báo cáo", href: "/zalo-oa/history", implemented: true },
      { name: "Hàng đợi (GĐ2)", href: "/zalo-oa/oto-queue", implemented: true },
    ]
  },
  { 
    name: "Chuyển đổi", 
    icon: ArrowRightLeft,
    subItems: [
      { name: "Chuyển Đổi XML Moto", href: "/migrate-moto", implemented: true },
      { name: "Chuyển Đổi XML Oto", href: "/migrate-oto", implemented: true },
    ]
  },
  { 
    name: "Nhân sự", 
    icon: Users,
    subItems: [
      { name: "Danh sách nhân sự", href: "/hr/staff-list", implemented: true },
      { name: "Cấu hình Lương", href: "/hr/salary-config", implemented: true },
      { name: "Bảng Lương", href: "/hr/payroll", implemented: true },
      { name: "Danh sách bàn giao", href: "/hr/handover", implemented: true },
      { name: "Thông tin nhân sự", href: "/hr/staff-info", implemented: true },
    ]
  },
  { name: "Cấu hình", href: "/settings", icon: Settings },
];

function isSubItemMatch(sub: SubItem, pathname: string, currentTab: string | null) {
  if (sub.href.includes("?")) {
    const [basePath, queryStr] = sub.href.split("?");
    const params = new URLSearchParams(queryStr);
    const targetTab = params.get("tab");
    if (pathname !== basePath) return false;
    return (currentTab || "teachers") === targetTab;
  }
  return sub.exactMatchOnly
    ? pathname === sub.href
    : (pathname === sub.href || pathname.startsWith(sub.href + "/"));
}

function NavGroup({
  item,
  pathname,
  currentTab,
  forceOpen = false,
}: {
  item: NavItem;
  pathname: string;
  currentTab: string | null;
  forceOpen?: boolean;
}) {
  // Check if any subItem is active
  const isActiveGroup = item.subItems?.some(sub => isSubItemMatch(sub, pathname, currentTab)) || false;
  
  // Auto-expand if active
  const [isOpen, setIsOpen] = useState(isActiveGroup);
  
  useEffect(() => {
    if (isActiveGroup) setIsOpen(true);
  }, [isActiveGroup, pathname, currentTab]);

  const effectiveOpen = forceOpen || isOpen;
  const Icon = item.icon;

  if (!item.subItems) {
    const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href || "");
    return (
      <Link
        href={item.href || "#"}
        className={`flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium transition-all ${
          isActive
            ? "bg-indigo-600 text-white shadow-md shadow-indigo-900/20"
            : "text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        }`}
      >
        <Icon className={`h-4 w-4 ${isActive ? "text-white" : "text-slate-500"}`} />
        {item.name}
      </Link>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        onClick={() => setIsOpen(!effectiveOpen)}
        className={`flex items-center justify-between rounded-lg px-2 py-2 text-sm font-medium transition-all w-full ${
          isActiveGroup && !effectiveOpen
            ? "bg-slate-800 text-white"
            : "text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        }`}
      >
        <div className="flex items-center gap-2">
          <Icon className={`h-4 w-4 ${isActiveGroup && !effectiveOpen ? "text-indigo-400" : "text-slate-500"}`} />
          {item.name}
        </div>
        {effectiveOpen ? <ChevronDown className="h-4 w-4 text-slate-500" /> : <ChevronRight className="h-4 w-4 text-slate-500" />}
      </button>
      
      {effectiveOpen && (
        <div className="ml-4 pl-3 border-l border-slate-700/50 flex flex-col gap-1 mt-1">
          {item.subItems.map((sub) => {
            const isSubActive = isSubItemMatch(sub, pathname, currentTab);
            return (
              <Link
                key={sub.name}
                href={sub.href}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-all ${
                  isSubActive
                    ? "bg-indigo-600/10 text-indigo-400 font-semibold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
                }`}
              >
                <div className="flex items-center justify-center w-4 h-4">
                  <Circle className={`h-1.5 w-1.5 fill-current ${isSubActive ? "text-indigo-400" : "text-slate-500"}`} />
                </div>
                <span>{sub.name}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Sidebar({ userRole = 'Guest' }: { userRole?: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams?.get("tab") || null;
  const [menuSearch, setMenuSearch] = useState("");

  const permittedNavItems = navItems.filter(item => hasPermission(userRole, item.name));
  const normalizedQuery = normalizeText(menuSearch.trim());

  const filteredNavItems = !normalizedQuery
    ? permittedNavItems
    : permittedNavItems
        .map((item) => {
          const groupMatch = normalizeText(item.name).includes(normalizedQuery);
          if (!item.subItems) {
            return groupMatch ? item : null;
          }
          const matchingSubs = item.subItems.filter((sub) =>
            normalizeText(sub.name).includes(normalizedQuery)
          );
          if (groupMatch) return item;
          if (matchingSubs.length > 0) {
            return { ...item, subItems: matchingSubs };
          }
          return null;
        })
        .filter(Boolean) as NavItem[];

  return (
    <div className="flex h-full w-full flex-col bg-slate-900 text-slate-300 shadow-xl">
      <div className="flex h-16 items-center justify-center border-b border-slate-800 px-6 shrink-0">
        <Link href="/" className="text-xl font-bold text-white flex items-center gap-3 hover:opacity-90 transition-opacity">
          <div className="w-10 h-10 overflow-hidden rounded-lg flex items-center justify-center">
            <Image src={logoImage} alt="Logo Đại Phát" className="w-full h-full object-contain p-0.5" />
          </div>
          Đại Phát
        </Link>
      </div>
      <div className="px-4 pt-3 pb-1 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={menuSearch}
            onChange={(e) => setMenuSearch(e.target.value)}
            placeholder="Tìm nhanh chức năng..."
            aria-label="Tìm nhanh chức năng"
            className="w-full bg-slate-800/90 border border-slate-700/80 focus:border-indigo-500 rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-colors"
          />
          {menuSearch && (
            <button
              type="button"
              onClick={() => setMenuSearch("")}
              aria-label="Xóa tìm kiếm menu"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto py-3 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent">
        <nav className="flex flex-col gap-1.5 px-4">
          {filteredNavItems.map((item) => (
            <NavGroup
              key={item.name}
              item={item}
              pathname={pathname}
              currentTab={currentTab}
              forceOpen={Boolean(normalizedQuery)}
            />
          ))}
          {filteredNavItems.length === 0 && (
            <div className="px-2 py-6 text-center text-xs text-slate-500">
              Không tìm thấy mục nào phù hợp với &ldquo;{menuSearch}&rdquo;
            </div>
          )}
        </nav>
      </div>
      <div className="border-t border-slate-800 p-4 shrink-0">
        <button 
          onClick={async () => {
            await fetch('/api/logout', { method: 'POST' });
            window.location.href = '/login';
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-slate-400 transition-all hover:bg-slate-800 hover:text-red-400"
        >
          <LogOut className="h-4 w-4" />
          Đăng xuất
        </button>
      </div>
    </div>
  );
}

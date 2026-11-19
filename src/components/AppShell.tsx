"use client";

import { useState, useEffect } from "react";
import Sidebar from "./Sidebar";
import { Menu, LogOut, PlusCircle, UserPlus, CheckCircle2, CalendarDays } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { SessionPayload } from "@/lib/auth";
import Link from "next/link";

export default function AppShell({ children, user }: { children: React.ReactNode, user?: SessionPayload | null }) {
  // null = theo kích thước màn hình (đóng trên điện thoại, mở từ tablet trở lên)
  const [sidebarOverride, setSidebarOverride] = useState<boolean | null>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const center = searchParams?.get('center') || 'Đại Phát';
  let pageTitle = "Hệ thống Quản lý";

  // More-specific paths before broader prefixes
  if (pathname === "/") {
    pageTitle = `Tổng quan - ${center}`;
  } else if (pathname?.startsWith('/calendar')) {
    pageTitle = `Lịch biểu - ${center}`;
  } else if (pathname?.startsWith('/admissions/list')) {
    pageTitle = "Danh sách đã tạo";
  } else if (pathname?.startsWith('/admissions/moto')) {
    pageTitle = "Tuyển sinh Moto";
  } else if (pathname?.startsWith('/admissions/oto')) {
    pageTitle = "Tuyển sinh Oto";
  } else if (pathname?.startsWith('/admissions/students')) {
    pageTitle = "Danh sách Tuyển Sinh";
  } else if (pathname?.startsWith('/admissions')) {
    pageTitle = "Tuyển sinh";
  } else if (pathname?.startsWith('/courses/create')) {
    pageTitle = "Tạo khóa";
  } else if (pathname?.startsWith('/courses/approval')) {
    pageTitle = "Danh Sách Chờ Duyệt";
  } else if (pathname?.match(/^\/courses\/[^/]+$/)) {
    pageTitle = "Chi tiết khóa học";
  } else if (pathname?.startsWith('/courses')) {
    pageTitle = "Tiến độ đào tạo";
  } else if (pathname?.startsWith('/students')) {
    pageTitle = "Theo dõi HV";
  } else if (pathname?.startsWith('/exams/testing/practice')) {
    pageTitle = "Lịch thuê xe & Sân thi (SH)";
  } else if (pathname?.startsWith('/exams/testing/eligibility')) {
    pageTitle = "Xét điều kiện dự thi (SH)";
  } else if (pathname?.startsWith('/exams/testing/students')) {
    pageTitle = "Danh sách dự thi (SH)";
  } else if (pathname?.startsWith('/exams/testing/supervision')) {
    pageTitle = "Quản lý & Giám sát thi Sát hạch";
  } else if (pathname?.startsWith('/exams/testing/point')) {
    pageTitle = "Nhập điểm Sát hạch";
  } else if (pathname?.startsWith('/exams/testing/stats')) {
    pageTitle = "Thống kê kết quả Sát hạch";
  } else if (pathname?.startsWith('/exams/testing/scores')) {
    pageTitle = "Nhập điểm & Kết quả Sát hạch";
  } else if (pathname?.startsWith('/exams/testing')) {
    pageTitle = "Sát hạch";
  } else if (pathname?.startsWith('/exams/graduation/upload')) {
    pageTitle = "Upload dữ liệu (TN)";
  } else if (pathname?.startsWith('/exams/graduation/eligibility')) {
    pageTitle = "Xét điều kiện dự thi (TN)";
  } else if (pathname?.startsWith('/exams/graduation/students')) {
    pageTitle = "Danh sách dự thi (TN)";
  } else if (pathname?.startsWith('/exams/graduation/scores')) {
    pageTitle = "Cập nhật điểm thi (TN)";
  } else if (pathname?.startsWith('/exams/graduation/stats')) {
    pageTitle = "Thống kê kết quả (TN)";
  } else if (pathname?.startsWith('/exams/graduation')) {
    pageTitle = "Tốt nghiệp";
  } else if (pathname?.startsWith('/exams/schedule')) {
    pageTitle = "Lịch thi";
  } else if (pathname?.startsWith('/exams/car-inspection')) {
    pageTitle = "Lịch ktra xe";
  } else if (pathname?.startsWith('/exams')) {
    pageTitle = "Quản lý kỳ thi";
  } else if (pathname?.startsWith('/absent/graduation')) {
    pageTitle = "VR TN";
  } else if (pathname?.startsWith('/absent/testing')) {
    pageTitle = "VR SH";
  } else if (pathname?.startsWith('/absent/storage')) {
    pageTitle = "Quản lý ngăn xếp";
  } else if (pathname?.startsWith('/absent')) {
    pageTitle = "Vắng Rớt";
  } else if (pathname?.startsWith('/teachers/handover')) {
    pageTitle = `Bàn giao Giáo viên - ${center}`;
  } else if (pathname?.startsWith('/teachers')) {
    pageTitle = `Danh sách giáo viên - ${center}`;
  } else if (pathname?.startsWith('/cars/dat')) {
    pageTitle = "Danh sách DAT";
  } else if (pathname?.startsWith('/cars/handover')) {
    pageTitle = `Bàn giao Phương tiện - ${center}`;
  } else if (pathname?.startsWith('/cars')) {
    pageTitle = `Danh sách phương tiện - ${center}`;
  } else if (pathname?.startsWith('/records/contracts')) {
    pageTitle = "Hợp đồng ĐT";
  } else if (pathname?.startsWith('/records/decisions')) {
    pageTitle = "Quyết định khóa";
  } else if (pathname?.startsWith('/records/documents')) {
    pageTitle = "Công văn chung";
  } else if (pathname?.startsWith('/records/logbook')) {
    pageTitle = "Quản lý Sổ Sách";
  } else if (pathname?.startsWith('/records')) {
    pageTitle = "Sổ sách";
  } else if (pathname?.startsWith('/lesson-plans/moto')) {
    pageTitle = "Giáo án MOTO";
  } else if (pathname?.startsWith('/lesson-plans/oto')) {
    pageTitle = "Giáo án OTO";
  } else if (pathname?.startsWith('/lesson-plans')) {
    pageTitle = "Giáo án";
  } else if (pathname?.startsWith('/zalo-oa/moto')) {
    pageTitle = "Chiến dịch ZNS Moto";
  } else if (pathname?.startsWith('/zalo-oa/oto-queue')) {
    pageTitle = "Hàng đợi (GĐ2)";
  } else if (pathname?.startsWith('/zalo-oa/oto')) {
    pageTitle = "Chiến dịch ZNS Oto";
  } else if (pathname?.startsWith('/zalo-oa/config')) {
    pageTitle = "Cấu hình API";
  } else if (pathname?.startsWith('/zalo-oa/history')) {
    pageTitle = "Lịch sử & Báo cáo";
  } else if (pathname?.startsWith('/zalo-oa')) {
    pageTitle = "Zalo OA";
  } else if (pathname?.startsWith('/archive')) {
    const tab = searchParams?.get('tab') || 'teachers';
    if (tab === 'cars' || tab === 'car_images') {
      pageTitle = `Lưu trữ Phương tiện - ${center}`;
    } else if (tab === 'staff') {
      pageTitle = `Lưu trữ Nhân viên - ${center}`;
    } else {
      pageTitle = `Lưu trữ Giáo viên - ${center}`;
    }
  } else if (pathname?.startsWith('/settings')) {
    pageTitle = "Cấu hình";
  } else if (pathname?.startsWith('/allocations')) {
    pageTitle = "Phân công Xe & GV";
  } else if (pathname?.startsWith('/assignments')) {
    pageTitle = "Phân công nguồn lực";
  }

  // Đóng menu sau khi chọn trang trên điện thoại / màn hình hẹp
  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setSidebarOverride(false);
    }
  }, [pathname]);

  if (
    pathname?.includes('/print/') ||
    pathname === '/login' ||
    pathname?.startsWith('/share/') ||
    pathname?.startsWith('/s/') ||
    pathname?.startsWith('/exams/testing/point') ||
    (pathname?.startsWith('/exams/testing/supervision') && searchParams?.get('fullscreen') === '1')
  ) {
    return <>{children}</>;
  }

  const sidebarOpenClass = sidebarOverride === true
    ? "translate-x-0 w-64 shadow-2xl lg:shadow-none"
    : sidebarOverride === false
      ? "-translate-x-full w-64 lg:translate-x-0 lg:w-0 lg:shadow-none"
      : "-translate-x-full w-64 lg:translate-x-0 lg:w-64 lg:shadow-none";

  const toggleSidebar = () => {
    const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
    const isOpen = sidebarOverride === true || (sidebarOverride === null && isDesktop);
    setSidebarOverride(!isOpen);
  };

  return (
    <div className="flex h-dvh bg-slate-50 text-slate-900 overflow-hidden">
      {sidebarOverride === true && (
        <div 
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px] z-40 lg:hidden transition-opacity" 
          onClick={() => setSidebarOverride(false)} 
        />
      )}

      <div 
        className={`fixed inset-y-0 left-0 z-50 h-full shrink-0 bg-slate-900 transition-all duration-300 ease-in-out lg:static overflow-hidden ${sidebarOpenClass}`}
      >
        <div className="w-64 h-full">
          <Sidebar userRole={user?.role || 'Guest'} />
        </div>
      </div>
      
      <main className="flex-1 flex flex-col h-dvh min-w-0 bg-slate-50">
        <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200/90 min-h-14 py-2 flex items-center px-3 sm:px-5 lg:px-6 shrink-0 gap-2">
          <button 
            onClick={toggleSidebar}
            className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 shrink-0 cursor-pointer"
            title="Ẩn / Hiện thanh điều hướng"
            aria-label="Mở hoặc đóng menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          
          <h2 className="text-base sm:text-lg font-bold text-slate-800 truncate min-w-0 flex-1 leading-snug" title={pageTitle}>
            {pageTitle}
          </h2>
          
          <div className="ml-auto flex items-center gap-2 shrink-0">
            <div className="hidden 2xl:flex items-center gap-1.5 mr-1">
              <Link
                href="/courses/create"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${
                  pathname?.startsWith("/courses/create")
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-indigo-50 text-indigo-700 border-indigo-100 hover:bg-indigo-100"
                }`}
                title="Tạo khóa đào tạo mới"
              >
                <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                Tạo khóa
              </Link>
              <Link
                href="/admissions/oto"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${
                  pathname?.startsWith("/admissions/oto")
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
                title="Nhập hồ sơ tuyển sinh Ô tô"
              >
                <UserPlus className={`w-3.5 h-3.5 shrink-0 ${pathname?.startsWith("/admissions/oto") ? "text-white" : "text-indigo-600"}`} />
                TS Ô tô
              </Link>
              <Link
                href="/admissions/moto"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${
                  pathname?.startsWith("/admissions/moto")
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
                title="Nhập hồ sơ tuyển sinh Mô tô"
              >
                <UserPlus className={`w-3.5 h-3.5 shrink-0 ${pathname?.startsWith("/admissions/moto") ? "text-white" : "text-emerald-600"}`} />
                TS Mô tô
              </Link>
              <Link
                href="/courses/approval"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${
                  pathname?.startsWith("/courses/approval")
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
                title="Danh sách khóa chờ duyệt"
              >
                <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${pathname?.startsWith("/courses/approval") ? "text-white" : "text-amber-600"}`} />
                Chờ duyệt
              </Link>
              <Link
                href="/calendar"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${
                  pathname?.startsWith("/calendar")
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
                title="Xem lịch biểu"
              >
                <CalendarDays className={`w-3.5 h-3.5 shrink-0 ${pathname?.startsWith("/calendar") ? "text-white" : "text-slate-500"}`} />
                Lịch biểu
              </Link>
            </div>
            {user && (
              <div className="flex items-center gap-2 sm:gap-2.5 pl-2 border-l border-slate-200">
                <div className="hidden sm:flex flex-col items-end leading-tight max-w-[150px]">
                  <span className="text-xs sm:text-sm font-semibold text-slate-800 truncate w-full text-right">{user.fullName}</span>
                  <span className="text-[11px] text-slate-500 font-medium">{user.role}</span>
                </div>
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-700 font-bold text-sm border border-indigo-200/80 uppercase shrink-0">
                  {(user.fullName || user.username || "?").charAt(0)}
                </div>
                <button
                  onClick={async () => {
                    await fetch('/api/logout', { method: 'POST' });
                    window.location.href = '/login';
                  }}
                  className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors shrink-0 cursor-pointer"
                  title="Đăng xuất"
                >
                  <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              </div>
            )}
          </div>
        </header>
        <div className="flex-1 min-w-0 w-full overflow-x-hidden overflow-y-auto p-3 sm:p-5 lg:p-6 relative">
          {children}
        </div>
      </main>
    </div>
  );
}

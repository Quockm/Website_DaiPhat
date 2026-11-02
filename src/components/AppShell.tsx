"use client";

import { useState, useEffect } from "react";
import Sidebar from "./Sidebar";
import { Menu, LogOut, Bell, PlusCircle, UserPlus, CheckCircle2, CalendarDays } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { SessionPayload } from "@/lib/auth";
import { getPendingHandoversCount } from "@/actions/handover";
import Link from "next/link";

export default function AppShell({ children, user }: { children: React.ReactNode, user?: SessionPayload | null }) {
  // null = theo kích thước màn hình (đóng trên điện thoại, mở từ tablet trở lên)
  const [sidebarOverride, setSidebarOverride] = useState<boolean | null>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pendingHandovers, setPendingHandovers] = useState(0);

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
    pageTitle = "Lịch Xe & Sân thi (SH)";
  } else if (pathname?.startsWith('/exams/testing/eligibility')) {
    pageTitle = "Xét điều kiện dự thi (SH)";
  } else if (pathname?.startsWith('/exams/testing/students')) {
    pageTitle = "Danh sách dự thi (SH)";
  } else if (pathname?.startsWith('/exams/testing/stats')) {
    pageTitle = "Thống kê kết quả (SH)";
  } else if (pathname?.startsWith('/exams/testing/scores')) {
    pageTitle = "Cập nhật điểm thi (SH)";
  } else if (pathname?.startsWith('/exams/testing/upload')) {
    pageTitle = "Upload dữ liệu (SH)";
  } else if (pathname?.startsWith('/exams/testing/qr')) {
    pageTitle = "Quản lý Mã QR";
  } else if (pathname?.startsWith('/exams/testing/print')) {
    pageTitle = "In hồ sơ & Thẻ dự thi";
  } else if (pathname?.startsWith('/exams/testing/payments')) {
    pageTitle = "Tick Thanh toán";
  } else if (pathname?.startsWith('/exams/testing/checkin')) {
    pageTitle = "Lịch sử Quét (Check-in)";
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
  } else if (pathname?.startsWith('/hr/payroll')) {
    pageTitle = "Bảng Lương";
  } else if (pathname?.startsWith('/hr/salary-config')) {
    pageTitle = "Cấu hình Lương";
  } else if (pathname?.startsWith('/hr/staff-list')) {
    pageTitle = "Danh sách nhân sự";
  } else if (pathname?.startsWith('/hr/staff-info')) {
    pageTitle = "Thông tin nhân sự";
  } else if (pathname?.startsWith('/hr/handover')) {
    pageTitle = "Danh sách bàn giao";
  } else if (pathname?.startsWith('/hr')) {
    pageTitle = "Nhân sự";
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
  } else if (pathname?.startsWith('/migrate-moto')) {
    pageTitle = "Chuyển Đổi XML Moto";
  } else if (pathname?.startsWith('/migrate-oto')) {
    pageTitle = "Chuyển Đổi XML Oto";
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

  // Lấy số lượng hồ sơ chờ duyệt
  useEffect(() => {
    if (user?.role === 'HR' || user?.role === 'Admin') {
      getPendingHandoversCount().then(res => {
        if (res.success && res.data) {
          setPendingHandovers(res.data.total);
        }
      });
    }
  }, [user?.role]);

  // Đóng menu sau khi chọn trang trên điện thoại
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) {
      setSidebarOverride(false);
    }
  }, [pathname]);

  if (pathname?.includes('/print/') || pathname === '/login' || pathname?.startsWith('/share/')) {
    return <>{children}</>;
  }

  const sidebarOpenClass = sidebarOverride === true
    ? "translate-x-0 w-64 shadow-2xl md:shadow-none"
    : sidebarOverride === false
      ? "-translate-x-full w-64 md:translate-x-0 md:w-0 md:shadow-none"
      : "-translate-x-full w-64 md:translate-x-0 md:w-64 md:shadow-none";

  const toggleSidebar = () => {
    const isDesktop = window.matchMedia("(min-width: 768px)").matches;
    const isOpen = sidebarOverride === true || (sidebarOverride === null && isDesktop);
    setSidebarOverride(!isOpen);
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 overflow-hidden">
      {sidebarOverride === true && (
        <div 
          className="fixed inset-0 bg-black/60 z-40 md:hidden transition-opacity" 
          onClick={() => setSidebarOverride(false)} 
        />
      )}

      <div 
        className={`fixed inset-y-0 left-0 z-50 h-full shrink-0 bg-slate-900 transition-all duration-300 ease-in-out md:static overflow-hidden ${sidebarOpenClass}`}
      >
        <div className="w-64 h-full">
          <Sidebar userRole={user?.role || 'Guest'} />
        </div>
      </div>
      
      <main className="flex-1 flex flex-col h-dvh min-w-0 bg-slate-50">
        <header className="bg-white border-b h-14 sm:h-16 flex items-center px-3 sm:px-4 lg:px-6 shadow-sm shrink-0 gap-1">
          <button 
            onClick={toggleSidebar}
            className="p-2 mr-1 sm:mr-3 hover:bg-slate-100 rounded-md transition-colors text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 shrink-0"
            title="Menu"
            aria-label="Mở hoặc đóng menu"
          >
            <Menu className="w-6 h-6" />
          </button>
          
          <h2 className="text-base sm:text-lg lg:text-xl font-extrabold text-slate-800 truncate min-w-0">{pageTitle}</h2>
          
          <div className="ml-auto flex items-center gap-2 md:gap-4">
            <div className="hidden xl:flex items-center gap-1.5 mr-1">
              <Link
                href="/courses/create"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                  pathname?.startsWith("/courses/create")
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                    : "bg-indigo-50 text-indigo-700 border-indigo-100 hover:bg-indigo-100"
                }`}
                title="Tạo khóa đào tạo mới"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Tạo khóa
              </Link>
              <Link
                href="/admissions/oto"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                  pathname?.startsWith("/admissions/oto")
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
                title="Nhập hồ sơ tuyển sinh Ô tô"
              >
                <UserPlus className="w-3.5 h-3.5 text-indigo-600" />
                TS Ô tô
              </Link>
              <Link
                href="/admissions/moto"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                  pathname?.startsWith("/admissions/moto")
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
                title="Nhập hồ sơ tuyển sinh Mô tô"
              >
                <UserPlus className="w-3.5 h-3.5 text-emerald-600" />
                TS Mô tô
              </Link>
              <Link
                href="/courses/approval"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                  pathname?.startsWith("/courses/approval")
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
                title="Danh sách khóa chờ duyệt"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-600" />
                Chờ duyệt
              </Link>
              <Link
                href="/calendar"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                  pathname?.startsWith("/calendar")
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
                title="Xem lịch biểu"
              >
                <CalendarDays className="w-3.5 h-3.5 text-slate-500" />
                Lịch biểu
              </Link>
            </div>
            {pendingHandovers > 0 && !pathname?.includes('/hr/handover') && (
              <Link href="/hr/handover" className="relative p-2 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 rounded-full transition-colors mr-1 sm:mr-2" title="Có hồ sơ bàn giao chờ duyệt">
                <Bell className="w-5 h-5 sm:w-6 sm:h-6" />
                <span className="absolute top-1 right-1 flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center rounded-full bg-rose-500 text-[10px] sm:text-xs font-bold text-white ring-2 ring-white animate-pulse">
                  {pendingHandovers > 99 ? '99+' : pendingHandovers}
                </span>
              </Link>
            )}
            
            {user && (
              <div className="flex items-center gap-3">
                <div className="flex flex-col items-end hidden sm:flex">
                  <span className="text-sm font-semibold text-slate-700">{user.fullName}</span>
                  <span className="text-xs text-slate-500">{user.role}</span>
                </div>
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold border border-indigo-200 uppercase shrink-0">
                  {(user.fullName || user.username || "?").charAt(0)}
                </div>
                <button
                  onClick={async () => {
                    await fetch('/api/logout', { method: 'POST' });
                    window.location.href = '/login';
                  }}
                  className="ml-2 p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                  title="Đăng xuất"
                >
                  <LogOut className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        </header>
        <div className="flex-1 min-w-0 w-full overflow-x-hidden overflow-y-auto p-3 sm:p-4 lg:p-6 relative">
          {children}
        </div>
      </main>
    </div>
  );
}

"use client";

import { useState, useEffect } from "react";
import Sidebar from "./Sidebar";
import CommandPalette, { openCommandPalette } from "./CommandPalette";
import ZaloUnreadNotifier from "./ZaloUnreadNotifier";
import SystemNotificationBell from "./SystemNotificationBell";
import DisplayScaleControl from "./DisplayScaleControl";
import { ToastProvider } from "./ui/toast";
import { FloatingTableScrollbar } from "./ui/FloatingTableScrollbar";
import { PanelLeft, LogOut, Search, ChevronRight } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { SessionPayload } from "@/lib/auth";
import { setClientRbacMatrix, type RbacMatrixMap } from "@/lib/permissions";

export default function AppShell({
  children,
  user,
  initialRbacMatrix,
}: {
  children: React.ReactNode;
  user?: SessionPayload | null;
  initialRbacMatrix?: RbacMatrixMap | null;
}) {
  // null = theo kích thước màn hình (đóng trên điện thoại, mở từ tablet trở lên)
  const [sidebarOverride, setSidebarOverride] = useState<boolean | null>(null);
  const [rbacMatrix, setRbacMatrix] = useState<RbacMatrixMap | null>(
    initialRbacMatrix || null
  );
  const [zaloUnreadCount, setZaloUnreadCount] = useState<number>(0);
  const pathname = usePathname();
  const searchParams = useSearchParams();

  if (initialRbacMatrix) {
    setClientRbacMatrix(initialRbacMatrix);
  }

  useEffect(() => {
    if (initialRbacMatrix) {
      setClientRbacMatrix(initialRbacMatrix);
      setRbacMatrix(initialRbacMatrix);
    }
  }, [initialRbacMatrix]);

  useEffect(() => {
    const onRbacUpdated = (ev: Event) => {
      const customEv = ev as CustomEvent<RbacMatrixMap>;
      if (customEv.detail) {
        setClientRbacMatrix(customEv.detail);
        setRbacMatrix(customEv.detail);
      }
    };
    window.addEventListener("rbac-matrix-updated", onRbacUpdated);
    return () => window.removeEventListener("rbac-matrix-updated", onRbacUpdated);
  }, []);

  const center = searchParams?.get("center") || "Đại Phát";
  let sectionGroup = "";
  let pageTitle = "Hệ thống Quản lý";

  if (pathname === "/") {
    sectionGroup = "Bàn làm việc";
    pageTitle = `Tổng quan ${center}`;
  } else if (pathname?.startsWith("/calendar")) {
    sectionGroup = "Bàn làm việc";
    pageTitle = `Lịch biểu ${center}`;
  } else if (pathname?.startsWith("/admissions/queue")) {
    sectionGroup = "Tuyển sinh";
    pageTitle = "Hàng Chờ Tuyển Sinh";
  } else if (pathname?.startsWith("/admissions/list")) {
    sectionGroup = "Tuyển sinh";
    pageTitle = "Danh sách đã tạo";
  } else if (pathname?.startsWith("/admissions/moto")) {
    sectionGroup = "Tuyển sinh";
    pageTitle = "Tuyển sinh Moto";
  } else if (pathname?.startsWith("/admissions/oto")) {
    sectionGroup = "Tuyển sinh";
    pageTitle = "Tuyển sinh Ô tô";
  } else if (pathname?.startsWith("/admissions/students")) {
    sectionGroup = "Tuyển sinh";
    pageTitle = "Danh sách Tuyển Sinh";
  } else if (pathname?.startsWith("/admissions")) {
    pageTitle = "Tuyển sinh";
  } else if (pathname?.startsWith("/courses/create")) {
    sectionGroup = "Đào tạo";
    pageTitle = "Tạo khóa mới";
  } else if (pathname?.startsWith("/courses/approval")) {
    sectionGroup = "Đào tạo";
    pageTitle = "Danh Sách Chờ Duyệt";
  } else if (pathname?.startsWith("/courses/training-cards")) {
    sectionGroup = "Đào tạo";
    pageTitle = "Tạo Thẻ Đào Tạo";
  } else if (pathname?.startsWith("/courses/records-tracking")) {
    sectionGroup = "Tuyển sinh & Đào tạo";
    pageTitle = "Theo dõi Sổ Sách Khóa Học";
  } else if (pathname?.match(/^\/courses\/[^/]+$/)) {
    sectionGroup = "Đào tạo";
    pageTitle = "Chi tiết khóa học";
  } else if (pathname?.startsWith("/courses")) {
    sectionGroup = "Đào tạo";
    pageTitle = "Tiến độ đào tạo";
  } else if (pathname?.startsWith("/students")) {
    sectionGroup = "Đào tạo";
    pageTitle = "Theo dõi Học viên";
  } else if (pathname?.startsWith("/allocations")) {
    sectionGroup = "Đào tạo";
    pageTitle = "Phân công Xe & Giáo viên";
  } else if (pathname?.startsWith("/yard-practice")) {
    sectionGroup = "Thuê xe";
    pageTitle = "Thuê xe tập sân";
  } else if (pathname?.startsWith("/exams/testing/practice")) {
    sectionGroup = "Thuê xe";
    pageTitle = "Lịch tập xe & Sân thi";
  } else if (pathname?.startsWith("/exams/testing/eligibility")) {
    sectionGroup = "Sát hạch";
    pageTitle = "Xét điều kiện dự thi";
  } else if (pathname?.startsWith("/exams/testing/students")) {
    sectionGroup = "Sát hạch";
    pageTitle = "Danh sách dự thi";
  } else if (pathname?.startsWith("/exams/testing/supervision")) {
    sectionGroup = "Sát hạch";
    pageTitle = "Nhật ký Check-in Sát hạch";
  } else if (pathname?.startsWith("/exams/testing/stats")) {
    sectionGroup = "Sát hạch";
    pageTitle = "Thống kê kết quả KQSH";
  } else if (pathname?.startsWith("/exams/testing/scores")) {
    sectionGroup = "Sát hạch";
    pageTitle = "Kết quả & Thống kê KQSH";
  } else if (pathname?.startsWith("/exams/testing")) {
    pageTitle = "Sát hạch";
  } else if (pathname?.startsWith("/exams/graduation/upload")) {
    sectionGroup = "Tốt nghiệp";
    pageTitle = "Upload dữ liệu";
  } else if (pathname?.startsWith("/exams/graduation/eligibility")) {
    sectionGroup = "Tốt nghiệp";
    pageTitle = "Xét điều kiện dự thi";
  } else if (pathname?.startsWith("/exams/graduation/students")) {
    sectionGroup = "Tốt nghiệp";
    pageTitle = "Danh sách dự thi";
  } else if (pathname?.startsWith("/exams/graduation/scores")) {
    sectionGroup = "Tốt nghiệp";
    pageTitle = "Cập nhật điểm thi";
  } else if (pathname?.startsWith("/exams/graduation/stats")) {
    sectionGroup = "Tốt nghiệp";
    pageTitle = "Thống kê kết quả";
  } else if (pathname?.startsWith("/exams/graduation")) {
    pageTitle = "Tốt nghiệp";
  } else if (pathname?.startsWith("/exams/schedule")) {
    sectionGroup = "Quản lý kỳ thi";
    pageTitle = "Lịch thi";
  } else if (pathname?.startsWith("/exams/car-inspection")) {
    sectionGroup = "Quản lý kỳ thi";
    pageTitle = "Lịch tập & kiểm tra xe";
  } else if (pathname?.startsWith("/exams")) {
    pageTitle = "Quản lý kỳ thi";
  } else if (pathname?.startsWith("/absent/graduation")) {
    sectionGroup = "Vắng Rớt";
    pageTitle = "VR Tốt nghiệp";
  } else if (pathname?.startsWith("/absent/testing")) {
    sectionGroup = "Vắng Rớt";
    pageTitle = "VR Sát hạch";
  } else if (pathname?.startsWith("/absent/storage")) {
    sectionGroup = "Vắng Rớt";
    pageTitle = "Quản lý ngăn xếp";
  } else if (pathname?.startsWith("/absent")) {
    pageTitle = "Vắng Rớt";
  } else if (pathname?.startsWith("/teachers/handover")) {
    sectionGroup = "Giáo viên";
    pageTitle = `Bàn giao hồ sơ (${center})`;
  } else if (pathname?.startsWith("/teachers")) {
    sectionGroup = "Giáo viên";
    pageTitle = `Danh sách giáo viên (${center})`;
  } else if (pathname?.startsWith("/cars/dat")) {
    sectionGroup = "Phương tiện";
    pageTitle = "Danh sách DAT";
  } else if (pathname?.startsWith("/cars/handover")) {
    sectionGroup = "Phương tiện";
    pageTitle = `Bàn giao phương tiện (${center})`;
  } else if (pathname?.startsWith("/cars")) {
    sectionGroup = "Phương tiện";
    pageTitle = `Danh sách phương tiện (${center})`;
  } else if (pathname?.startsWith("/records/contracts")) {
    sectionGroup = "Sổ sách";
    pageTitle = "Hợp đồng Đào tạo";
  } else if (pathname?.startsWith("/records/decisions")) {
    sectionGroup = "Sổ sách";
    pageTitle = "Quyết định khóa";
  } else if (pathname?.startsWith("/records/documents")) {
    sectionGroup = "Sổ sách";
    pageTitle = "Công văn chung";
  } else if (pathname?.startsWith("/records/logbook")) {
    sectionGroup = "Sổ sách";
    pageTitle = "Quản lý Sổ Sách";
  } else if (pathname?.startsWith("/records")) {
    pageTitle = "Sổ sách";
  } else if (pathname?.startsWith("/lesson-plans/moto")) {
    sectionGroup = "Sổ sách";
    pageTitle = "Giáo án MOTO";
  } else if (pathname?.startsWith("/lesson-plans/oto")) {
    sectionGroup = "Sổ sách";
    pageTitle = "Giáo án OTO";
  } else if (pathname?.startsWith("/lesson-plans")) {
    pageTitle = "Giáo án";
  } else if (pathname?.startsWith("/zalo-oa/inbox")) {
    sectionGroup = "Chăm sóc khách hàng";
    pageTitle = "Hộp thư Tư vấn Zalo OA";
  } else if (pathname?.startsWith("/zalo-oa/ai-bot")) {
    sectionGroup = "Chăm sóc khách hàng";
    pageTitle = "Trợ lý AI Tự động";
  } else if (pathname?.startsWith("/zalo-oa/admission-notice")) {
    sectionGroup = "Thông báo Zalo ZNS";
    pageTitle = "Thông báo Trúng tuyển";
  } else if (pathname?.startsWith("/zalo-oa/exam-reminder")) {
    sectionGroup = "Thông báo Zalo ZNS";
    pageTitle = "Nhắc lịch thi TN & SH";
  } else if (pathname?.startsWith("/zalo-oa/moto")) {
    sectionGroup = "Thông báo Zalo ZNS";
    pageTitle = "Chiến dịch Mô tô";
  } else if (pathname?.startsWith("/zalo-oa/oto-queue")) {
    sectionGroup = "Quản lý Zalo OA";
    pageTitle = "Hàng chờ GĐ2 & Hẹn giờ tự động";
  } else if (pathname?.startsWith("/zalo-oa/oto")) {
    sectionGroup = "Thông báo Zalo ZNS";
    pageTitle =
      searchParams?.get("tab") === "gd2"
        ? "Hàng chờ Ô tô GĐ2 (Đã gửi GĐ1 → Chờ GĐ2)"
        : "Học Online Ô tô (GĐ1 & GĐ2)";
  } else if (pathname?.startsWith("/zalo-oa/config")) {
    sectionGroup = "Quản lý Zalo OA";
    pageTitle = "Cấu hình & Webhook";
  } else if (pathname?.startsWith("/zalo-oa/history")) {
    sectionGroup = "Quản lý Zalo OA";
    pageTitle = "Lịch sử & Báo cáo";
  } else if (pathname?.startsWith("/zalo-oa")) {
    sectionGroup = "Chăm sóc khách hàng";
    pageTitle = "Zalo OA";
  } else if (pathname?.startsWith("/archive")) {
    sectionGroup = "Lưu trữ";
    const tab = searchParams?.get("tab") || "teachers";
    if (tab === "cars" || tab === "car_images") {
      pageTitle = `Phương tiện (${center})`;
    } else if (tab === "staff") {
      pageTitle = `Nhân viên (${center})`;
    } else {
      pageTitle = `Giáo viên (${center})`;
    }
  } else if (pathname?.startsWith("/settings")) {
    sectionGroup = "Hệ thống";
    pageTitle = "Cấu hình";
  } else if (pathname?.startsWith("/assignments")) {
    sectionGroup = "Đào tạo";
    pageTitle = "Phân công nguồn lực";
  } else if (pathname?.startsWith("/invoices")) {
    sectionGroup = "Tuyển sinh & Kế toán";
    pageTitle = "Hoá đơn điện tử";
  } else if (pathname?.startsWith("/nas")) {
    sectionGroup = "Nguồn lực & Hệ thống";
    pageTitle = "Ổ NAS";
  }

  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setSidebarOverride(false);
    }
  }, [pathname]);

  if (
    pathname?.includes("/print/") ||
    pathname === "/login" ||
    pathname?.startsWith("/share/") ||
    pathname?.startsWith("/s/") ||
    pathname?.startsWith("/exams/testing/point") ||
    (pathname?.startsWith("/exams/testing/supervision") &&
      searchParams?.get("fullscreen") === "1")
  ) {
    return <ToastProvider>{children}</ToastProvider>;
  }

  const sidebarOpenClass =
    sidebarOverride === true
      ? "translate-x-0 w-60 shadow-2xl lg:shadow-none"
      : sidebarOverride === false
        ? "-translate-x-full w-60 lg:translate-x-0 lg:w-0 lg:shadow-none"
        : "-translate-x-full w-60 lg:translate-x-0 lg:w-60 lg:shadow-none";

  const toggleSidebar = () => {
    const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
    const isOpen =
      sidebarOverride === true || (sidebarOverride === null && isDesktop);
    setSidebarOverride(!isOpen);
  };

  return (
    <ToastProvider>
      <div className="flex h-dvh bg-[#f8fafc] text-slate-900 overflow-hidden">
        <CommandPalette userRole={user?.role || "Guest"} rbacMatrix={rbacMatrix} />

        {sidebarOverride === true && (
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-[1px] z-40 lg:hidden transition-opacity"
            onClick={() => setSidebarOverride(false)}
          />
        )}

        <div
          className={`fixed inset-y-0 left-0 z-50 h-full shrink-0 bg-slate-950 transition-all duration-200 ease-out lg:static overflow-hidden ${sidebarOpenClass}`}
        >
          <div className="w-60 h-full">
            <Sidebar
              userRole={user?.role || "Guest"}
              rbacMatrix={rbacMatrix}
              zaloUnreadCount={zaloUnreadCount}
            />
          </div>
        </div>

        <main className="flex-1 flex flex-col h-dvh min-w-0 bg-[#f8fafc]">
          <header className="bg-white/90 backdrop-blur-md border-b border-slate-200/80 h-14 flex items-center px-3 sm:px-5 lg:px-6 shrink-0 gap-2.5 z-20">
            <button
              onClick={toggleSidebar}
              className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors text-slate-500 hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 shrink-0 cursor-pointer"
              title="Ẩn / Hiện thanh điều hướng"
              aria-label="Mở hoặc đóng menu"
            >
              <PanelLeft className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </button>

            <div className="h-4 w-px bg-slate-200 hidden sm:block shrink-0" />

            {/* Breadcrumb ngữ cảnh hiện đại */}
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {sectionGroup && (
                <>
                  <span className="hidden md:inline text-xs font-medium text-slate-400 whitespace-nowrap">
                    {sectionGroup}
                  </span>
                  <ChevronRight className="hidden md:inline w-3.5 h-3.5 text-slate-300 shrink-0" />
                </>
              )}
              <h2
                className="text-sm sm:text-[15px] font-semibold text-slate-900 truncate min-w-0 leading-snug"
                title={pageTitle}
              >
                {pageTitle}
              </h2>
            </div>

            {/* Cụm phải: Tìm kiếm nhanh (Ctrl+K) + Thông báo Zalo OA chưa đọc + Tài khoản */}
            <div className="ml-auto flex items-center gap-2 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={openCommandPalette}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200/90 bg-slate-50/80 hover:bg-slate-100/80 hover:border-slate-300 px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                title="Tìm nhanh chức năng (Ctrl + K)"
              >
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="hidden sm:inline font-medium">Chuyển nhanh...</span>
                <kbd className="hidden md:inline-block rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-slate-400 shadow-2xs">
                  Ctrl K
                </kbd>
              </button>

              <DisplayScaleControl />

              <ZaloUnreadNotifier
                userRole={user?.role || "Guest"}
                rbacMatrix={rbacMatrix}
                onUnreadCountChange={setZaloUnreadCount}
              />

              <SystemNotificationBell enabled={Boolean(user)} />

              {user && (
                <div className="flex items-center gap-2 pl-1 sm:pl-2 sm:border-l sm:border-slate-200/80">
                  <div className="hidden sm:flex flex-col items-end leading-tight max-w-[170px]">
                    <span className="text-xs font-semibold text-slate-800 truncate w-full text-right">
                      {user.fullName}
                    </span>
                    <span className="text-[11px] text-slate-400 font-medium truncate w-full text-right">
                      {user.boPhan || user.role}
                    </span>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-700 font-semibold text-xs border border-indigo-200/80 uppercase shrink-0">
                    {(user.fullName || user.username || "?").charAt(0)}
                  </div>
                  <button
                    onClick={async () => {
                      await fetch("/api/logout", { method: "POST" });
                      window.location.href = "/login";
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors shrink-0 cursor-pointer"
                    title="Đăng xuất"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </header>

          <div
            id="app-main-scroll"
            className="flex-1 min-w-0 w-full overflow-x-hidden overflow-y-auto p-3 sm:p-5 lg:p-6 relative"
          >
            {children}
          </div>
          <FloatingTableScrollbar />
        </main>
      </div>
    </ToastProvider>
  );
}

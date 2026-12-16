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
import {
  canReceiveZaloAlerts,
  isTienThanhOtoScopedRole,
  setClientRbacMatrix,
  type RbacMatrixMap,
} from "@/lib/permissions";
import type { UserNotificationFlags } from "@/lib/notification-prefs";

export default function AppShell({
  children,
  user,
  initialRbacMatrix,
  initialNotifFlags,
}: {
  children: React.ReactNode;
  user?: SessionPayload | null;
  initialRbacMatrix?: RbacMatrixMap | null;
  initialNotifFlags?: UserNotificationFlags | null;
}) {
  // null = theo kích thước màn hình (đóng trên điện thoại, mở từ tablet trở lên)
  const [sidebarOverride, setSidebarOverride] = useState<boolean | null>(null);
  const [rbacMatrix, setRbacMatrix] = useState<RbacMatrixMap | null>(
    initialRbacMatrix || null
  );
  const [notifFlags, setNotifFlags] = useState<UserNotificationFlags | null>(
    initialNotifFlags || null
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
    if (initialNotifFlags) {
      setNotifFlags(initialNotifFlags);
    }
  }, [initialNotifFlags]);

  useEffect(() => {
    const onRbacUpdated = (ev: Event) => {
      const customEv = ev as CustomEvent<RbacMatrixMap>;
      if (customEv.detail) {
        setClientRbacMatrix(customEv.detail);
        setRbacMatrix(customEv.detail);
      }
    };
    const onNotifFlagsUpdated = (ev: Event) => {
      const customEv = ev as CustomEvent<{
        userId: number;
        flags: UserNotificationFlags;
      }>;
      if (customEv.detail && user?.id && customEv.detail.userId === user.id) {
        setNotifFlags(customEv.detail.flags);
      }
    };
    window.addEventListener("rbac-matrix-updated", onRbacUpdated);
    window.addEventListener("user-notif-flags-updated", onNotifFlagsUpdated);
    return () => {
      window.removeEventListener("rbac-matrix-updated", onRbacUpdated);
      window.removeEventListener("user-notif-flags-updated", onNotifFlagsUpdated);
    };
  }, [user?.id]);

  const zaloAlertsAllowed =
    Boolean(user) &&
    Boolean(notifFlags?.zalo) &&
    canReceiveZaloAlerts(user?.role || "Guest", rbacMatrix);

  const systemBellAllowed =
    Boolean(user) &&
    (user?.role === "Admin" ||
      Boolean(
        notifFlags?.car ||
          notifFlags?.teacher ||
          notifFlags?.courseExam ||
          notifFlags?.zalo
      ));

  const center = isTienThanhOtoScopedRole(user?.role)
    ? "Tiến Thành"
    : searchParams?.get("center") || "Đại Phát";
  const deptParam = searchParams?.get("dept") || "";
  let sectionGroup = "";
  let pageTitle = "Hệ thống Quản lý";

  if (pathname === "/") {
    sectionGroup = "Bàn làm việc chung";
    pageTitle = `Tổng quan ${center}`;
  } else if (pathname?.startsWith("/calendar")) {
    sectionGroup = "Bàn làm việc chung";
    pageTitle = `Lịch biểu ${center}`;
  } else if (pathname?.startsWith("/students")) {
    sectionGroup = "Bàn làm việc chung";
    pageTitle = "Tra cứu Học viên";
  } else if (pathname?.startsWith("/admissions/queue")) {
    sectionGroup = "Tuyển sinh & Sân tập";
    pageTitle = "Hàng chờ Tuyển sinh";
  } else if (pathname?.startsWith("/admissions/list")) {
    sectionGroup = "Tuyển sinh & Sân tập";
    pageTitle = "Đợt tuyển sinh đã tạo";
  } else if (pathname?.startsWith("/admissions/moto")) {
    sectionGroup = "Tuyển sinh & Sân tập";
    pageTitle = "Tuyển sinh Mô tô";
  } else if (pathname?.startsWith("/admissions/oto")) {
    sectionGroup = "Tuyển sinh & Sân tập";
    pageTitle = "Tuyển sinh Ô tô";
  } else if (pathname?.startsWith("/admissions/students")) {
    sectionGroup =
      deptParam === "ke-toan" ? "Phòng Kế toán" : "Tuyển sinh & Sân tập";
    pageTitle =
      deptParam === "ke-toan"
        ? "Đối soát Học phí Tuyển sinh"
        : "Danh sách Tuyển sinh";
  } else if (pathname?.startsWith("/admissions")) {
    sectionGroup = "Tuyển sinh & Sân tập";
    pageTitle = "Tuyển sinh";
  } else if (pathname?.startsWith("/records/contracts")) {
    sectionGroup = "Tuyển sinh & Sân tập";
    pageTitle = "Hợp đồng Đào tạo";
  } else if (pathname?.startsWith("/yard-practice")) {
    sectionGroup = "Tuyển sinh & Sân tập";
    pageTitle = "Thuê xe tập sân & QR";
  } else if (pathname?.startsWith("/exams/testing/practice")) {
    sectionGroup = "Tuyển sinh & Sân tập";
    pageTitle = "Lịch tập & Sân sát hạch";
  } else if (pathname?.startsWith("/courses/create")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Tạo khóa mới";
  } else if (pathname?.startsWith("/courses/approval")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Khóa chờ duyệt";
  } else if (pathname?.startsWith("/courses/training-cards")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Tạo Thẻ Đào Tạo";
  } else if (pathname?.startsWith("/courses/qr-generator")) {
    sectionGroup =
      deptParam === "ke-toan" ? "Phòng Kế toán" : "Phòng Đào tạo";
    pageTitle =
      deptParam === "ke-toan"
        ? "Lệ phí & Mã VietQR Sát hạch"
        : "Tạo mã QR";
  } else if (pathname?.startsWith("/courses/records-tracking")) {
    sectionGroup = "Văn thư & Lưu trữ";
    pageTitle = "Theo dõi Sổ Sách Khóa Học";
  } else if (pathname?.match(/^\/courses\/[^/]+$/)) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Chi tiết khóa học";
  } else if (pathname?.startsWith("/courses")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Tiến độ đào tạo";
  } else if (pathname?.startsWith("/allocations") || pathname?.startsWith("/assignments")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Phân công Xe & Giáo viên";
  } else if (pathname?.startsWith("/teachers/handover")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = `Bàn giao Giáo viên (${center})`;
  } else if (pathname?.startsWith("/teachers")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = `Danh sách Giáo viên (${center})`;
  } else if (pathname?.startsWith("/cars/dat")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Thiết bị DAT";
  } else if (pathname?.startsWith("/cars/handover")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = `Bàn giao Phương tiện (${center})`;
  } else if (pathname?.startsWith("/cars")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = `Danh sách Phương tiện (${center})`;
  } else if (pathname?.startsWith("/lesson-plans/moto")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Giáo án Mô tô";
  } else if (pathname?.startsWith("/lesson-plans/oto")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Giáo án Ô tô";
  } else if (pathname?.startsWith("/lesson-plans")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Giáo án";
  } else if (pathname?.startsWith("/records/logbook")) {
    sectionGroup = "Phòng Đào tạo";
    pageTitle = "Sổ sách Đào tạo";
  } else if (pathname?.startsWith("/exams/checkin/scanner")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Trạm Quét Cổng Sát Hạch";
  } else if (pathname?.startsWith("/exams/checkin")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Checkin Sát Hạch";
  } else if (pathname?.startsWith("/exams/testing/eligibility")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Xét điều kiện dự thi Sát hạch";
  } else if (pathname?.startsWith("/exams/testing/students")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Danh sách dự thi Sát hạch";
  } else if (pathname?.startsWith("/exams/testing/minutes")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Biên bản & Thẻ thi Sát hạch";
  } else if (pathname?.startsWith("/exams/testing/licenses")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Cấp bằng & Trả GPLX";
  } else if (pathname?.startsWith("/exams/testing/supervision")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Nhật ký Check-in Sát hạch";
  } else if (pathname?.startsWith("/exams/testing/stats")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Thống kê kết quả KQSH";
  } else if (pathname?.startsWith("/exams/testing/scores")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Kết quả & Thống kê KQSH";
  } else if (pathname?.startsWith("/exams/testing")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Sát hạch";
  } else if (pathname?.startsWith("/exams/graduation/checkin/roster")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Danh sách Thi Tốt Nghiệp";
  } else if (pathname?.startsWith("/exams/graduation/checkin/scanner")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Máy Quét CCCD & In Bill Tốt Nghiệp";
  } else if (pathname?.startsWith("/exams/graduation/checkin")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Máy Duyệt Hồ Sơ Checkin Tốt Nghiệp";
  } else if (pathname?.startsWith("/exams/graduation/upload")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Nạp dữ liệu Tốt nghiệp";
  } else if (pathname?.startsWith("/exams/graduation/eligibility")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Xét điều kiện Tốt nghiệp";
  } else if (pathname?.startsWith("/exams/graduation/minutes")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Biên bản Tốt nghiệp";
  } else if (pathname?.startsWith("/exams/graduation/students")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Danh sách dự thi Tốt nghiệp";
  } else if (pathname?.startsWith("/exams/graduation/scores")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Cập nhật điểm thi Tốt nghiệp";
  } else if (pathname?.startsWith("/exams/graduation/stats")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Thống kê Tốt nghiệp";
  } else if (pathname?.startsWith("/exams/graduation")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Tốt nghiệp (Ô tô)";
  } else if (pathname?.startsWith("/exams/schedule")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Lịch thi tổng hợp";
  } else if (pathname?.startsWith("/exams/car-inspection")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Kiểm tra xe định kỳ";
  } else if (pathname?.startsWith("/exams")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Quản lý kỳ thi";
  } else if (pathname?.startsWith("/absent/graduation")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Vắng Rớt Tốt nghiệp";
  } else if (pathname?.startsWith("/absent/testing")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Vắng Rớt Sát hạch";
  } else if (pathname?.startsWith("/absent/storage")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Ngăn xếp tủ Vắng/Rớt";
  } else if (pathname?.startsWith("/absent")) {
    sectionGroup = "Khảo thí & Sát hạch";
    pageTitle = "Hồ sơ Vắng / Rớt";
  } else if (pathname?.startsWith("/invoices")) {
    sectionGroup = "Phòng Kế toán";
    pageTitle = "Hoá đơn điện tử";
  } else if (pathname?.startsWith("/records/exam-archive")) {
    sectionGroup = "Văn thư & Lưu trữ";
    const tab = searchParams?.get("tab") || "BC1";
    const tabLabel =
      tab === "TOT_NGHIEP"
        ? "Lưu trữ Tốt nghiệp"
        : tab === "BC2"
          ? "Lưu trữ BC2"
          : tab === "SAT_HACH"
            ? "Lưu trữ Sát hạch"
            : "Lưu trữ BC1 (Theo Khóa)";
    pageTitle = tabLabel;
  } else if (pathname?.startsWith("/records/decisions")) {
    sectionGroup = "Văn thư & Lưu trữ";
    pageTitle = "Lưu trữ BC1";
  } else if (pathname?.startsWith("/records/documents")) {
    sectionGroup = "Văn thư & Lưu trữ";
    pageTitle = "Công văn chung";
  } else if (pathname?.startsWith("/records")) {
    sectionGroup = "Văn thư & Lưu trữ";
    pageTitle = "Văn thư & Sổ sách";
  } else if (pathname?.startsWith("/archive")) {
    sectionGroup = "Văn thư & Lưu trữ";
    const tab = searchParams?.get("tab") || "teachers";
    if (tab === "cars" || tab === "car_images") {
      pageTitle = `Hồ sơ lưu trữ Phương tiện (${center})`;
    } else if (tab === "staff") {
      pageTitle = `Hồ sơ lưu trữ Nhân viên (${center})`;
    } else {
      pageTitle = `Hồ sơ lưu trữ Giáo viên (${center})`;
    }
  } else if (pathname?.startsWith("/nas")) {
    sectionGroup = "Văn thư & Lưu trữ";
    pageTitle = "Ổ NAS — Backup Server D";
  } else if (pathname?.startsWith("/zalo-oa/inbox")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Hộp thư Tư vấn Zalo OA";
  } else if (pathname?.startsWith("/zalo-oa/ai-bot")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Trợ lý AI Tự động";
  } else if (pathname?.startsWith("/zalo-oa/journey")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Lộ trình ZNS 6 Giai đoạn";
  } else if (pathname?.startsWith("/zalo-oa/groups")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Nhóm Zalo khóa học";
  } else if (pathname?.startsWith("/zalo-oa/campaigns")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Chiến dịch đơn lẻ (ZNS)";
  } else if (pathname?.startsWith("/zalo-oa/admission-notice")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Thông báo Trúng tuyển (ZNS)";
  } else if (pathname?.startsWith("/zalo-oa/exam-reminder")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Nhắc lịch thi TN & SH (ZNS)";
  } else if (pathname?.startsWith("/zalo-oa/sa-hinh")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Thông báo Học Sa hình (ZNS)";
  } else if (pathname?.startsWith("/zalo-oa/moto")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Chiến dịch ZNS Mô tô";
  } else if (pathname?.startsWith("/zalo-oa/oto-queue")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Hàng đợi hẹn giờ ZNS tự động";
  } else if (pathname?.startsWith("/zalo-oa/oto")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle =
      searchParams?.get("tab") === "gd2"
        ? "Học Online Ô tô (GĐ2 — Chờ gửi)"
        : "Học Online Ô tô (GĐ1)";
  } else if (pathname?.startsWith("/zalo-oa/config")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Cấu hình & Webhook Zalo OA";
  } else if (pathname?.startsWith("/zalo-oa/history")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Lịch sử & Báo cáo ZNS";
  } else if (pathname?.startsWith("/zalo-oa")) {
    sectionGroup = "Tư vấn & CSKH (Zalo OA)";
    pageTitle = "Zalo OA";
  } else if (pathname?.startsWith("/settings")) {
    sectionGroup = "Quản trị Hệ thống";
    pageTitle = "Cấu hình & Phân quyền";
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
      searchParams?.get("fullscreen") === "1") ||
    (pathname?.startsWith("/exams/checkin") &&
      searchParams?.get("fullscreen") === "1") ||
    (pathname?.startsWith("/exams/graduation/checkin") &&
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
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-[1px] z-[48] lg:hidden transition-opacity"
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
          <header className="relative bg-white/90 backdrop-blur-md border-b border-slate-200/80 h-14 flex items-center px-3 sm:px-5 lg:px-6 shrink-0 gap-2.5 z-[45]">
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
                  <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-md border border-slate-300/80 bg-slate-100 text-slate-800 text-[11px] font-bold uppercase tracking-wide whitespace-nowrap">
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
                zaloEnabled={zaloAlertsAllowed}
                onUnreadCountChange={setZaloUnreadCount}
              />

              <SystemNotificationBell
                enabled={systemBellAllowed}
                initialAllowedFlags={
                  notifFlags
                    ? { ...notifFlags, isAdmin: user?.role === "Admin" }
                    : undefined
                }
              />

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

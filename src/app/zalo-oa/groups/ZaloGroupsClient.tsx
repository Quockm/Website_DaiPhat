"use client";

import React, { useMemo, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  Archive,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  History,
  Link2,
  Loader2,
  MessageSquareText,
  Pencil,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  checkZaloGroupQuota,
  getZaloGroupDashboardData,
  saveManualCourseZaloGroup,
  setManualCourseZaloGroupStatus,
  type CourseGroupRow,
  type ZaloGmfQuotaItem,
  type ZaloGroupDashboardData,
} from "@/actions/zalo-groups";
import { ActionMenu } from "@/components/ui/action-menu";
import { useToast } from "@/components/ui/toast";

type TabKey = "courses" | "logs";
type StatusFilter = "ALL" | "ACTIVE" | "NONE" | "UPCOMING_OR_ACTIVE" | "CLOSED";
type MessageTemplateKey = "welcome" | "lt_cb" | "sh_dat" | "exam" | "full";

function formatDateTimeVn(iso?: string | null) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour12: false,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function buildShareUrl(baseCode: string, maKhoa: string): string {
  const path = `/s/${encodeURIComponent(baseCode || "tiendo")}/${encodeURIComponent(maKhoa)}`;
  if (typeof window !== "undefined") {
    return `${window.location.origin}${path}`;
  }
  return path;
}

function buildCourseNotificationText(
  key: MessageTemplateKey,
  c: CourseGroupRow,
  shareBaseCode: string
): string {
  const shareUrl = buildShareUrl(shareBaseCode, c.maKhoa);
  const groupUrl = c.groupLink || "";
  const isMoto = c.courseType === "MOTO";

  switch (key) {
    case "welcome":
      return [
        `📢 THÔNG BÁO KHAI GIẢNG KHÓA ${c.maKhoa} (${c.hangXe}) — ${c.trungTam}`,
        `• Ngày khai giảng: ${c.ngayKhaiGiang || "Đang cập nhật"}`,
        `• Bế giảng dự kiến: ${c.ngayBeGiang || "Đang cập nhật"}`,
        `• Thi Sát hạch dự kiến: ${c.ngaySatHach || "Đang cập nhật"}`,
        groupUrl ? `💬 Link Nhóm Zalo lớp: ${groupUrl}` : "",
        `🔗 Xem tiến độ khóa trực tuyến: ${shareUrl}`,
        `Anh/chị học viên vui lòng theo dõi lịch học và thông báo thi tại nhóm này!`,
      ]
        .filter(Boolean)
        .join("\n");

    case "lt_cb":
      return [
        `📘 THÔNG BÁO LỊCH HỌC LÝ THUYẾT${!isMoto ? " & CABIN" : ""} — KHÓA ${c.maKhoa} (${c.hangXe})`,
        `• Lý thuyết: ${c.ltBd || "—"} → ${c.ltKt || "—"}`,
        ...(!isMoto
          ? [`• Cabin điện tử: ${c.cbBd || "—"} → ${c.cbKt || "—"}`]
          : []),
        `🔗 Chi tiết tiến độ khóa: ${shareUrl}`,
        `Anh/chị sắp xếp thời gian tham gia đầy đủ đúng quy định để đủ điều kiện thi.`,
      ].join("\n");

    case "sh_dat":
      return [
        `🚗 THÔNG BÁO LỊCH THỰC HÀNH${!isMoto ? " SA HÌNH & CHẠY DAT" : " SA HÌNH"} — KHÓA ${c.maKhoa} (${c.hangXe})`,
        `• Thực hành Sa hình: ${c.shBd || "—"} → ${c.shKt || "—"}`,
        ...(!isMoto
          ? [`• Chạy đường trường DAT: ${c.datBd || "—"} → ${c.datKt || "—"}`]
          : []),
        `• Dự kiến Bế giảng: ${c.ngayBeGiang || "Đang cập nhật"}`,
        `🔗 Xem danh sách Xe & Giáo viên phân công: ${shareUrl}`,
      ].join("\n");

    case "exam":
      return [
        `🎯 NHẮC LỊCH THI TỐT NGHIỆP & SÁT HẠCH — KHÓA ${c.maKhoa} (${c.hangXe})`,
        ...(c.ngayTotNghiep ? [`• Thi Tốt nghiệp: ${c.ngayTotNghiep}`] : []),
        `• Thi Sát hạch dự kiến: ${c.ngaySatHach || "Đang cập nhật"}`,
        `• Lưu ý: Mang theo CCCD bản gốc khi đi thi và có mặt đúng giờ theo lịch thông báo của Trung tâm.`,
        `🔗 Tra cứu tiến độ khóa: ${shareUrl}`,
      ].join("\n");

    case "full":
    default:
      return [
        `📅 LỊCH ĐÀO TẠO TOÀN KHÓA ${c.maKhoa} (${c.hangXe}) — ${c.trungTam}`,
        `• Khai giảng: ${c.ngayKhaiGiang || "—"}`,
        `• Lý thuyết: ${c.ltBd || "—"} → ${c.ltKt || "—"}`,
        `• Sa hình: ${c.shBd || "—"} → ${c.shKt || "—"}`,
        ...(!isMoto
          ? [
              `• Cabin: ${c.cbBd || "—"} → ${c.cbKt || "—"}`,
              `• Chạy DAT: ${c.datBd || "—"} → ${c.datKt || "—"}`,
            ]
          : []),
        `• Bế giảng: ${c.ngayBeGiang || "—"}`,
        ...(c.ngayTotNghiep ? [`• Thi Tốt nghiệp: ${c.ngayTotNghiep}`] : []),
        `• Thi Sát hạch: ${c.ngaySatHach || "Đang cập nhật"}`,
        groupUrl ? `💬 Nhóm Zalo lớp: ${groupUrl}` : "",
        `🔗 Theo dõi trực tuyến: ${shareUrl}`,
      ]
        .filter(Boolean)
        .join("\n");
  }
}

export default function ZaloGroupsClient({
  initialData,
}: {
  initialData: ZaloGroupDashboardData;
}) {
  const { toast } = useToast();
  const [data, setData] = useState<ZaloGroupDashboardData>(initialData);
  const [activeTab, setActiveTab] = useState<TabKey>("courses");

  // Filters
  const [search, setSearch] = useState("");
  const [centerFilter, setCenterFilter] = useState("Tất cả");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "OTO" | "MOTO">("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  const [refreshing, setRefreshing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modals (Phương án A)
  const [linkModal, setLinkModal] = useState<{
    course: CourseGroupRow;
    groupName: string;
    groupLink: string;
    note: string;
  } | null>(null);
  const [savingLink, setSavingLink] = useState(false);

  const [msgModal, setMsgModal] = useState<{
    course: CourseGroupRow;
    templateKey: MessageTemplateKey;
    text: string;
  } | null>(null);

  const [qrModal, setQrModal] = useState<CourseGroupRow | null>(null);

  // Optional GMF OA fallback section inside Tab 2
  const [showGmfAdvanced, setShowGmfAdvanced] = useState(false);
  const [quotas, setQuotas] = useState<ZaloGmfQuotaItem[] | null>(null);
  const [checkingQuota, setCheckingQuota] = useState(false);
  const [quotaError, setQuotaError] = useState<string | null>(null);

  const refreshDashboard = async () => {
    setRefreshing(true);
    try {
      const next = await getZaloGroupDashboardData();
      setData(next);
    } catch (err: any) {
      toast({
        title: "Không tải lại được dữ liệu",
        description: err?.message || "Lỗi kết nối CSDL",
        type: "error",
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopy = async (text: string, key: string, successTitle = "Đã sao chép") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      toast({ title: successTitle, type: "success" });
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      toast({ title: "Trình duyệt chưa cho phép copy tự động", type: "error" });
    }
  };

  const openLinkModal = (course: CourseGroupRow) => {
    const isTT = course.trungTam.toLowerCase().includes("tiến thành");
    const defaultName =
      course.groupName || `${isTT ? "TT" : "ĐP"} ${course.maKhoa}`.trim();
    setLinkModal({
      course,
      groupName: defaultName,
      groupLink: course.groupLink || "",
      note: course.closeReason || "",
    });
  };

  const handleSaveGroupLink = async () => {
    if (!linkModal) return;
    setSavingLink(true);
    const res = await saveManualCourseZaloGroup({
      maKhoa: linkModal.course.maKhoa,
      groupLink: linkModal.groupLink,
      groupName: linkModal.groupName,
      note: linkModal.note,
    });
    setSavingLink(false);

    if (res.success) {
      setLinkModal(null);
      toast({
        title: `Đã gắn nhóm Zalo cho khóa ${linkModal.course.maKhoa}`,
        description: "Link & mã QR đã tự động hiển thị trên trang chia sẻ /s/...",
        type: "success",
      });
      await refreshDashboard();
    } else {
      toast({
        title: "Không lưu được link nhóm",
        description: res.error,
        type: "error",
      });
    }
  };

  const handleToggleArchive = async (
    course: CourseGroupRow,
    nextStatus: "ACTIVE" | "CLOSED"
  ) => {
    const res = await setManualCourseZaloGroupStatus({
      maKhoa: course.maKhoa,
      status: nextStatus,
    });
    if (res.success) {
      toast({
        title:
          nextStatus === "CLOSED"
            ? `Đã lưu trữ nhóm khóa ${course.maKhoa}`
            : `Đã mở lại theo dõi nhóm khóa ${course.maKhoa}`,
        type: "success",
      });
      await refreshDashboard();
    } else {
      toast({
        title: "Lỗi cập nhật trạng thái",
        description: res.error,
        type: "error",
      });
    }
  };

  const openNotifyModal = (course: CourseGroupRow) => {
    const defaultKey: MessageTemplateKey = "welcome";
    setMsgModal({
      course,
      templateKey: defaultKey,
      text: buildCourseNotificationText(defaultKey, course, data.shareBaseCode),
    });
  };

  const handleSelectMsgTemplate = (key: MessageTemplateKey) => {
    if (!msgModal) return;
    setMsgModal({
      ...msgModal,
      templateKey: key,
      text: buildCourseNotificationText(key, msgModal.course, data.shareBaseCode),
    });
  };

  const handleDownloadQrPng = (course: CourseGroupRow) => {
    const srcCanvas = document.getElementById(
      "course-zalo-qr-canvas"
    ) as HTMLCanvasElement | null;
    if (!srcCanvas) {
      toast({ title: "Chưa tải xong khung QR", type: "error" });
      return;
    }

    const out = document.createElement("canvas");
    const width = 420;
    const height = 500;
    out.width = width;
    out.height = height;
    const ctx = out.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`NHÓM ZALO LỚP ${course.maKhoa}`, width / 2, 46);

    ctx.fillStyle = "#475569";
    ctx.font = "bold 15px sans-serif";
    ctx.fillText(`${course.trungTam} • Hạng ${course.hangXe}`, width / 2, 74);

    const qrSize = 310;
    const qrX = (width - qrSize) / 2;
    const qrY = 98;
    ctx.drawImage(srcCanvas, qrX, qrY, qrSize, qrSize);

    ctx.fillStyle = "#0284c7";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText("Quét mã bằng Zalo để tham gia nhóm", width / 2, 444);

    if (course.groupLink) {
      ctx.fillStyle = "#64748b";
      ctx.font = "13px monospace";
      ctx.fillText(course.groupLink, width / 2, 472);
    }

    const link = document.createElement("a");
    link.download = `QR_NhomZalo_${course.maKhoa}.png`;
    link.href = out.toDataURL("image/png");
    link.click();
    toast({ title: `Đã tải QR_NhomZalo_${course.maKhoa}.png`, type: "success" });
  };

  const handleCheckGmfQuota = async () => {
    setCheckingQuota(true);
    setQuotaError(null);
    const res = await checkZaloGroupQuota();
    setCheckingQuota(false);
    if (res.success) {
      setQuotas(res.quotas);
      toast({
        title: `OA có ${res.summary.available}/${res.summary.total} suất GMF khả dụng`,
        type: "success",
      });
    } else {
      setQuotas([]);
      setQuotaError(res.error || "Không kiểm tra được suất GMF.");
    }
  };

  const kpis = useMemo(() => {
    let active = 0;
    let none = 0;
    let archived = 0;
    for (const c of data.courses) {
      if (c.groupStatus === "ACTIVE" || c.groupStatus === "LOCKED") active += 1;
      else if (c.groupStatus === "CLOSED") archived += 1;
      else none += 1;
    }
    return { total: data.courses.length, active, none, archived };
  }, [data.courses]);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.courses.filter((c) => {
      if (centerFilter !== "Tất cả") {
        const isTT = c.trungTam.toLowerCase().includes("tiến thành");
        if (centerFilter === "Tiến Thành" && !isTT) return false;
        if (centerFilter === "Đại Phát" && isTT) return false;
      }
      if (typeFilter !== "ALL" && c.courseType !== typeFilter) return false;
      if (statusFilter === "ACTIVE" && c.groupStatus !== "ACTIVE" && c.groupStatus !== "LOCKED") {
        return false;
      }
      if (statusFilter === "NONE" && c.groupStatus !== null) return false;
      if (
        statusFilter === "UPCOMING_OR_ACTIVE" &&
        !(c.daysAfterEnd === null || c.daysAfterEnd <= 0)
      ) {
        return false;
      }
      if (statusFilter === "CLOSED" && c.groupStatus !== "CLOSED") return false;
      if (q) {
        const hay = `${c.maKhoa} ${c.tenKhoa} ${c.hangXe} ${c.groupName || ""} ${c.groupLink || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.courses, search, centerFilter, typeFilter, statusFilter]);

  return (
    <div className="space-y-4">
      {/* Header gọn */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-extrabold text-slate-900">
              Nhóm Zalo Khóa Học
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
              <Sparkles className="w-3 h-3" />
              Miễn phí 0đ • Không giới hạn nhóm
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Tạo nhóm Zalo thường (0đ), dán link vào khóa → tự sinh mã QR tải về, tự hiển thị trên trang tiến độ{" "}
            <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-700 font-mono">
              /s/{data.shareBaseCode}/[MãKhóa]
            </code>{" "}
            & tạo sẵn mẫu thông báo 1 chạm theo lịch học/thi.
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
          <button
            type="button"
            onClick={refreshDashboard}
            disabled={refreshing}
            className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>

          <ActionMenu
            label="Tiện ích"
            size="sm"
            items={[
              {
                key: "logs-tab",
                label: "Xem nhật ký hoạt động",
                icon: <History className="w-3.5 h-3.5 text-slate-600" />,
                onClick: () => setActiveTab("logs"),
              },
              {
                key: "gmf-advanced",
                label: "Kiểm tra suất OA GMF (Tùy chọn)",
                description: "Kiểm tra 1 suất GMF miễn phí sẵn có trên OA",
                icon: <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />,
                dividerBefore: true,
                onClick: () => {
                  setActiveTab("logs");
                  setShowGmfAdvanced(true);
                  handleCheckGmfQuota();
                },
              },
            ]}
          />
        </div>
      </div>

      {/* 4 Thẻ KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setActiveTab("courses");
            setStatusFilter("ALL");
          }}
          className="text-left bg-white hover:border-slate-300 rounded-xl border border-slate-200 p-3.5 transition-colors cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Tổng khóa học
          </div>
          <div className="mt-1 text-xl font-black text-slate-900 tabular-nums">
            {kpis.total}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Nhấn để xem tất cả</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("courses");
            setStatusFilter("ACTIVE");
          }}
          className="text-left bg-white hover:border-emerald-300 rounded-xl border border-slate-200 p-3.5 transition-colors cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Đã gắn nhóm Zalo (0đ)
          </div>
          <div className="mt-1 text-xl font-black text-emerald-600 tabular-nums">
            {kpis.active}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Đang hiển thị link & QR trên /s/...
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("courses");
            setStatusFilter("NONE");
          }}
          className="text-left bg-white hover:border-indigo-300 rounded-xl border border-slate-200 p-3.5 transition-colors cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Chưa gắn nhóm
          </div>
          <div className="mt-1 text-xl font-black text-indigo-600 tabular-nums">
            {kpis.none}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Bấm 'Gắn link nhóm' trên dòng khóa
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("courses");
            setStatusFilter("CLOSED");
          }}
          className="text-left bg-white hover:border-amber-300 rounded-xl border border-slate-200 p-3.5 transition-colors cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Đã lưu trữ / Xong khóa
          </div>
          <div className="mt-1 text-xl font-black text-slate-600 tabular-nums">
            {kpis.archived}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Đã ẩn khỏi trang chia sẻ công khai
          </div>
        </button>
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="border-b border-slate-200 px-3 pt-2 flex flex-wrap gap-1 bg-slate-50/70">
          <button
            type="button"
            onClick={() => setActiveTab("courses")}
            className={`px-3.5 py-2 text-xs font-bold rounded-t-lg border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === "courses"
                ? "bg-white text-indigo-700 border-indigo-600"
                : "text-slate-600 hover:text-slate-900 border-transparent"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Danh sách Khóa & Nhóm Zalo ({data.courses.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("logs")}
            className={`px-3.5 py-2 text-xs font-bold rounded-t-lg border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === "logs"
                ? "bg-white text-indigo-700 border-indigo-600"
                : "text-slate-600 hover:text-slate-900 border-transparent"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Nhật ký & Nâng cao GMF ({data.logs.length})</span>
          </button>
        </div>

        {/* TAB 1: DANH SÁCH KHÓA */}
        {activeTab === "courses" && (
          <div>
            <div className="p-3 border-b border-slate-200 flex items-center gap-1.5 flex-nowrap overflow-x-auto [scrollbar-width:none] bg-white">
              <div className="relative flex-1 min-w-[180px] max-w-sm shrink-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm mã khóa, tên khóa, link nhóm..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                />
              </div>

              <select
                value={centerFilter}
                onChange={(e) => setCenterFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white shrink-0"
              >
                <option value="Tất cả">Cả 2 trung tâm</option>
                <option value="Đại Phát">Đại Phát</option>
                <option value="Tiến Thành">Tiến Thành</option>
              </select>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white shrink-0"
              >
                <option value="ALL">Ô tô & Mô tô</option>
                <option value="OTO">Khóa Ô tô</option>
                <option value="MOTO">Khóa Mô tô</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white shrink-0"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="ACTIVE">Đã gắn nhóm Zalo</option>
                <option value="NONE">Chưa gắn nhóm</option>
                <option value="UPCOMING_OR_ACTIVE">Đang học / Sắp thi</option>
                <option value="CLOSED">Đã lưu trữ</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                    <th className="py-2.5 px-3">Khóa học</th>
                    <th className="py-2.5 px-3">Khai giảng / Bế giảng / Sát hạch</th>
                    <th className="py-2.5 px-3">Nhóm Zalo lớp (0đ)</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCourses.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400">
                        Không có khóa học nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    filteredCourses.map((c) => {
                      const isTT = c.trungTam.toLowerCase().includes("tiến thành");
                      const count = Math.max(c.soHocVienDaNhap, c.luuLuong);
                      const shareUrl = buildShareUrl(data.shareBaseCode, c.maKhoa);

                      return (
                        <tr key={c.maKhoa} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 align-top">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-black text-white ${
                                  isTT ? "bg-orange-500" : "bg-blue-600"
                                }`}
                              >
                                {isTT ? "TT" : "ĐP"}
                              </span>
                              <span className="font-mono font-extrabold text-slate-900">
                                {c.maKhoa}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                                {c.hangXe}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                                ({count} HV)
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[270px]">
                              {c.tenKhoa}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top tabular-nums">
                            <div className="text-slate-700">
                              <span className="text-slate-400">KG:</span>{" "}
                              <span className="font-semibold">{c.ngayKhaiGiang || "-"}</span>
                              <span className="mx-1.5 text-slate-300">•</span>
                              <span className="text-slate-400">BG:</span>{" "}
                              <span className="font-semibold">{c.ngayBeGiang || "-"}</span>
                            </div>
                            <div className="text-slate-700 mt-0.5">
                              <span className="text-slate-400">SH:</span>{" "}
                              <span className="font-semibold">
                                {c.ngaySatHach || "-"}
                              </span>
                              {c.daysAfterEnd !== null && c.daysAfterEnd > 0 && (
                                <span className="ml-1.5 px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 text-[10px]">
                                  Đã xong +{c.daysAfterEnd}d
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top">
                            {c.groupStatus === "ACTIVE" || c.groupStatus === "LOCKED" ? (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-bold">
                                    <CheckCircle2 className="w-3 h-3" />
                                    {c.groupName || c.maKhoa}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
                                    {c.groupSource === "GMF" ? "OA GMF" : "Zalo thường 0đ"}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                                    Đã gắn lên /s/...
                                  </span>
                                </div>
                                {c.groupLink && (
                                  <div className="flex items-center gap-1.5">
                                    <a
                                      href={c.groupLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[11px] font-mono text-sky-700 hover:underline truncate max-w-[220px]"
                                    >
                                      {c.groupLink}
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCopy(
                                          c.groupLink!,
                                          c.maKhoa,
                                          "Đã sao chép link nhóm Zalo"
                                        )
                                      }
                                      className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
                                      title="Sao chép link nhóm"
                                    >
                                      {copiedId === c.maKhoa ? (
                                        <Check className="w-3 h-3 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                  </div>
                                )}
                              </div>
                            ) : c.groupStatus === "CLOSED" ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10.5px] font-bold">
                                  <Archive className="w-3 h-3" />
                                  Đã lưu trữ ({c.groupName || c.maKhoa})
                                </span>
                                {c.closeReason && (
                                  <div className="text-[10.5px] text-slate-400">
                                    {c.closeReason}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">
                                Chưa gắn link nhóm Zalo
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top text-right">
                            {c.groupStatus === "ACTIVE" || c.groupStatus === "LOCKED" ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openNotifyModal(c)}
                                  className="h-7 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  title="Mở mẫu thông báo theo ngày học/thi của khóa để chép dán vào nhóm"
                                >
                                  <MessageSquareText className="w-3 h-3" />
                                  <span>Chép TB</span>
                                </button>

                                <ActionMenu
                                  iconOnly
                                  label="Thao tác nhóm"
                                  items={[
                                    {
                                      key: "qr",
                                      label: "Xem & Tải mã QR (.PNG)",
                                      icon: <QrCode className="w-3.5 h-3.5 text-indigo-600" />,
                                      hidden: !c.groupLink,
                                      onClick: () => setQrModal(c),
                                    },
                                    {
                                      key: "copy-link",
                                      label: "Sao chép link nhóm Zalo",
                                      icon: <Copy className="w-3.5 h-3.5" />,
                                      hidden: !c.groupLink,
                                      onClick: () =>
                                        c.groupLink &&
                                        handleCopy(
                                          c.groupLink,
                                          `menu-${c.maKhoa}`,
                                          "Đã sao chép link nhóm Zalo"
                                        ),
                                    },
                                    {
                                      key: "open-share",
                                      label: "Mở trang tiến độ (/s/...)",
                                      description: "Kiểm tra hiển thị nút + QR trên link GV/HV",
                                      icon: <ExternalLink className="w-3.5 h-3.5 text-sky-600" />,
                                      href: shareUrl,
                                      target: "_blank",
                                    },
                                    {
                                      key: "edit-link",
                                      label: "Sửa tên / link nhóm",
                                      icon: <Pencil className="w-3.5 h-3.5 text-slate-600" />,
                                      dividerBefore: true,
                                      onClick: () => openLinkModal(c),
                                    },
                                    {
                                      key: "archive",
                                      label: "Lưu trữ (ẩn khỏi /s/...)",
                                      tone: "warning",
                                      icon: <Archive className="w-3.5 h-3.5" />,
                                      dividerBefore: true,
                                      onClick: () => handleToggleArchive(c, "CLOSED"),
                                    },
                                  ]}
                                />
                              </div>
                            ) : c.groupStatus === "CLOSED" ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleToggleArchive(c, "ACTIVE")}
                                  className="h-7 px-2.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Mở lại</span>
                                </button>
                                <ActionMenu
                                  iconOnly
                                  label="Thao tác"
                                  items={[
                                    {
                                      key: "edit-archived",
                                      label: "Đổi link nhóm mới",
                                      icon: <Pencil className="w-3.5 h-3.5" />,
                                      onClick: () => openLinkModal(c),
                                    },
                                  ]}
                                />
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openLinkModal(c)}
                                className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                              >
                                <Link2 className="w-3 h-3" />
                                <span>Gắn link nhóm</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: NHẬT KÝ & TÙY CHỌN GMF OA */}
        {activeTab === "logs" && (
          <div className="p-4 space-y-5">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 mb-2">
                Nhật ký gắn link & thao tác nhóm khóa
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                      <th className="py-2 px-3">Thời gian</th>
                      <th className="py-2 px-3">Hành động</th>
                      <th className="py-2 px-3">Khóa</th>
                      <th className="py-2 px-3">Trạng thái</th>
                      <th className="py-2 px-3">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.logs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400">
                          Chưa có nhật ký hoạt động nào.
                        </td>
                      </tr>
                    ) : (
                      data.logs.map((l) => (
                        <tr key={l.id}>
                          <td className="py-2 px-3 tabular-nums text-slate-500 whitespace-nowrap">
                            {formatDateTimeVn(l.createdAt)}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-700">
                            {l.actionType}
                          </td>
                          <td className="py-2 px-3 font-mono">{l.maKhoa || "-"}</td>
                          <td className="py-2 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                l.status === "SUCCESS"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : l.status === "FAILED"
                                    ? "bg-rose-50 text-rose-700"
                                    : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {l.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-slate-700">{l.detail}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Khối Nâng cao thu gọn cho OA GMF */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowGmfAdvanced((v) => !v)}
                className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  {showGmfAdvanced ? (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-500" />
                  )}
                  <div>
                    <div className="text-xs font-extrabold text-slate-800">
                      Tùy chọn nâng cao: Zalo OA GMF (Trả phí 55k–75k/nhóm/tháng)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      OA Đại Phát đang có sẵn 1 suất GMF miễn phí kèm gói nếu sau này cần tạo 1 kênh OA chính thức.
                    </div>
                  </div>
                </div>
              </button>

              {showGmfAdvanced && (
                <div className="p-4 border-t border-slate-200 space-y-3 bg-white text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600">
                      Kiểm tra suất GMF hiện có trên Zalo OA (cần bật quyền GMF trên Zalo Developers nếu dùng API tạo tự động).
                    </span>
                    <button
                      type="button"
                      onClick={handleCheckGmfQuota}
                      disabled={checkingQuota}
                      className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {checkingQuota ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      <span>Kiểm tra suất GMF</span>
                    </button>
                  </div>

                  {quotaError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                      {quotaError}
                    </div>
                  )}

                  {quotas && quotas.length > 0 && (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                            <th className="py-2 px-3">Loại gói</th>
                            <th className="py-2 px-3">Asset ID</th>
                            <th className="py-2 px-3">Nguồn</th>
                            <th className="py-2 px-3">Hết hạn</th>
                            <th className="py-2 px-3">Trạng thái</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {quotas.map((q) => (
                            <tr key={q.asset_id}>
                              <td className="py-2 px-3 font-bold uppercase text-indigo-700">
                                {q.product_type}
                              </td>
                              <td className="py-2 px-3 font-mono">{q.asset_id}</td>
                              <td className="py-2 px-3">{q.quota_type || "-"}</td>
                              <td className="py-2 px-3 tabular-nums">{q.valid_through || "-"}</td>
                              <td className="py-2 px-3 font-bold">{q.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MODAL GẮN / SỬA LINK NHÓM ZALO (0Đ) */}
      {linkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => !savingLink && setLinkModal(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">
                Gắn nhóm Zalo cho khóa {linkModal.course.maKhoa}
              </h3>
              <button
                type="button"
                onClick={() => !savingLink && setLinkModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-950 space-y-1">
                <div className="font-bold">Cách làm nhanh (Miễn phí 0đ):</div>
                <div>
                  1. Trên Zalo của Phòng Đào tạo, bấm <strong>+ Tạo nhóm</strong> đặt tên{" "}
                  <strong>{linkModal.groupName}</strong>.
                </div>
                <div>
                  2. Vào Cài đặt nhóm → mục <strong>Link tham gia nhóm</strong> → bấm Sao chép rồi dán vào ô dưới đây.
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Link tham gia nhóm Zalo *
                </label>
                <input
                  type="text"
                  value={linkModal.groupLink}
                  onChange={(e) =>
                    setLinkModal((p) => (p ? { ...p, groupLink: e.target.value } : null))
                  }
                  placeholder="https://zalo.me/g/xxxxxx"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tên nhóm hiển thị cho học viên/GV
                </label>
                <input
                  type="text"
                  value={linkModal.groupName}
                  onChange={(e) =>
                    setLinkModal((p) => (p ? { ...p, groupName: e.target.value } : null))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Ghi chú nội bộ (tùy chọn)
                </label>
                <input
                  type="text"
                  value={linkModal.note}
                  onChange={(e) =>
                    setLinkModal((p) => (p ? { ...p, note: e.target.value } : null))
                  }
                  placeholder="VD: Nick Đào tạo giữ trưởng nhóm..."
                  className="w-full h-8 px-3 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLinkModal(null)}
                disabled={savingLink}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveGroupLink}
                disabled={savingLink || !linkModal.groupLink.trim()}
                className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingLink ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>Lưu & Tự sinh QR</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SOẠN & CHÉP THÔNG BÁO 1 CHẠM THEO LỊCH KHÓA */}
      {msgModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setMsgModal(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Mẫu thông báo nhanh — Khóa {msgModal.course.maKhoa}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Đã tự điền sẵn ngày đào tạo của khóa → Bấm Chép nội dung rồi dán vào nhóm Zalo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMsgModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: "welcome", label: "Chào mừng & Link lớp" },
                    { key: "lt_cb", label: "Lịch LT & Cabin" },
                    { key: "sh_dat", label: "Lịch Sa hình & DAT" },
                    { key: "exam", label: "Nhắc thi TN & SH" },
                    { key: "full", label: "Lịch tổng hợp" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelectMsgTemplate(item.key)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                      msgModal.templateKey === item.key
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={8}
                value={msgModal.text}
                onChange={(e) =>
                  setMsgModal((p) => (p ? { ...p, text: e.target.value } : null))
                }
                className="w-full p-3 rounded-lg border border-slate-200 text-xs leading-relaxed font-sans focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
              {msgModal.course.groupLink ? (
                <a
                  href={msgModal.course.groupLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-sky-700 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Mở nhóm Zalo</span>
                </a>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMsgModal(null)}
                  className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      msgModal.text,
                      `tpl-${msgModal.course.maKhoa}`,
                      "Đã chép thông báo! Mở nhóm Zalo và Ctrl+V để gửi."
                    )
                  }
                  className="h-8 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Chép nội dung</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MÃ QR (.PNG) */}
      {qrModal && qrModal.groupLink && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setQrModal(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">
                Mã QR Nhóm Zalo — {qrModal.maKhoa}
              </h3>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col items-center text-center space-y-3">
              <div className="p-3 rounded-2xl border border-slate-200 bg-white shadow-xs">
                <QRCodeCanvas
                  id="course-zalo-qr-canvas"
                  value={qrModal.groupLink}
                  size={210}
                  level="M"
                />
              </div>
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  {qrModal.groupName || qrModal.maKhoa}
                </div>
                <div className="text-[11px] font-mono text-sky-700 break-all mt-0.5">
                  {qrModal.groupLink}
                </div>
              </div>
              <div className="w-full pt-1 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadQrPng(qrModal)}
                  className="w-full h-9 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Tải ảnh QR (.PNG) để gửi/in</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        qrModal.groupLink!,
                        `qr-link-${qrModal.maKhoa}`,
                        "Đã sao chép link nhóm Zalo"
                      )
                    }
                    className="h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Chép link nhóm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        buildShareUrl(data.shareBaseCode, qrModal.maKhoa),
                        `qr-share-${qrModal.maKhoa}`,
                        "Đã sao chép link tiến độ /s/..."
                      )
                    }
                    className="h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Chép link /s/...</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

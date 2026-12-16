"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getYardPracticeSchedules,
  addYardPracticeSchedule,
  updateYardPracticeStatus,
  manualAdjustYardSchedule,
  deleteYardPracticeSchedule,
  YardPracticeSchedule,
  YardRegistrantType,
  YardPracticeStatus,
} from "@/actions/yard-practice/yard-schedules.actions";
import { toggleYardCarByQrScan } from "@/actions/yard-practice/yard-checkin.actions";
import {
  getVirtualYardDays,
  updateSiteDisabledCarsOnDate,
  YardDayView,
} from "@/actions/yard-practice/yard-overrides.actions";
import {
  getYardCars,
  getYardSites,
  getAllTeachersForYardSelect,
  YardCar,
  YardSite,
} from "@/actions/yard-practice/yard-resources.actions";
import { getYardPracticeRates } from "@/actions/yard-practice/yard-rates.actions";
import { getDauMois } from "@/actions/daumoi";
import { getTelegramPracticeSettings } from "@/actions/testing/practice-telegram.actions";
import TelegramNotifyDialog from "@/components/exams/testing/TelegramNotifyDialog";
import { DateInput } from "@/components/ui/date-input";
import DauMoiManagerDialog from "@/components/admissions/DauMoiManagerDialog";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import YardSitesManagerDialog from "./YardSitesManagerDialog";
import YardCarsManagerDialog from "./YardCarsManagerDialog";
import YardCarQrPrintDialog from "./YardCarQrPrintDialog";
import YardQuickCarCutDialog from "./YardQuickCarCutDialog";
import YardBillingDialog from "./YardBillingDialog";
import YardShareDialog from "./YardShareDialog";
import YardQuickQrScannerDialog from "./YardQuickQrScannerDialog";
import YardCarQrActionPopup from "./YardCarQrActionPopup";
import {
  YARD_STATUS_STYLES,
  groupYardCarsByHang,
  cardColorForRegistrant,
  getRegistrantUniqueKey,
  abbreviateRegistrantName,
  formatDateISO,
  formatDateDisplayFull,
  formatDateShortVN,
  hangBadgeColor,
  buildDateRangeISO,
  formatMinutesHumanVN,
} from "./yard-grid-utils";
import { downloadYardPracticeExcel } from "@/lib/export-yard-practice";
import {
  Car,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  RotateCcw,
  MapPin,
  Clock,
  Wallet,
  Share2,
  Send,
  Ban,
  FileSpreadsheet,
  Loader2,
  Search,
  Eye,
  EyeOff,
  QrCode,
  Printer,
  Play,
  ExternalLink,
  Unlock,
  Save,
} from "lucide-react";

type PersonOption = { id: number; name: string; sub?: string };

function buildDaySessionSegments(hours: number[]) {
  const segments: Array<{ key: string; label: string; count: number; style: string }> = [];
  for (const h of hours) {
    const key = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
    const label =
      key === "morning"
        ? "Buổi sáng (Trước 12H)"
        : key === "afternoon"
        ? "Buổi chiều (12H - 17H)"
        : "Buổi tối (Sau 17H)";
    const style =
      key === "morning"
        ? "bg-amber-50/70 text-amber-800 border-amber-200/70"
        : key === "afternoon"
        ? "bg-sky-50/70 text-sky-800 border-sky-200/70"
        : "bg-indigo-50/70 text-indigo-800 border-indigo-200/70";

    const last = segments[segments.length - 1];
    if (last && last.key === key) {
      last.count += 1;
    } else {
      segments.push({ key, label, count: 1, style });
    }
  }
  return segments;
}

export function YardPracticeTab() {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [yardDays, setYardDays] = useState<YardDayView[]>([]);
  const [schedules, setSchedules] = useState<YardPracticeSchedule[]>([]);
  const [teachers, setTeachers] = useState<PersonOption[]>([]);
  const [agents, setAgents] = useState<PersonOption[]>([]);
  const [allCars, setAllCars] = useState<YardCar[]>([]);
  const [allSites, setAllSites] = useState<YardSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Bộ lọc trên bảng lưới
  const [siteFilter, setSiteFilter] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [hangFilter, setHangFilter] = useState("");
  const [showCutCars, setShowCutCars] = useState(true);
  const [showCancelledOnGrid, setShowCancelledOnGrid] = useState(false);

  const [nowHour, setNowHour] = useState<number>(() => new Date().getHours());

  // Các hộp thoại quản lý (gói gọn trong menu Công cụ để không rối mắt)
  const [sitesDialogOpen, setSitesDialogOpen] = useState(false);
  const [carsDialogOpen, setCarsDialogOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [printQrOpen, setPrintQrOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [telegramOpen, setTelegramOpen] = useState(false);
  const [telegramActive, setTelegramActive] = useState(false);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [activePopupQrCode, setActivePopupQrCode] = useState<string | null>(
    null
  );
  const [qrToastBanner, setQrToastBanner] = useState<{
    kind: "in" | "out" | "err";
    title: string;
    detail: string;
  } | null>(null);
  const scannerBufferRef = useRef<{ buf: string; lastKeyTs: number }>({
    buf: "",
    lastKeyTs: 0,
  });

  // Cắt nguyên xe theo ngày
  const [carCutModal, setCarCutModal] = useState<{
    open: boolean;
    car: YardCar | null;
    siteId: number;
    siteName: string;
  }>({ open: false, car: null, siteId: 0, siteName: "" });

  // Form đặt lịch mới trên lưới
  const [formOpen, setFormOpen] = useState(false);
  const [savingBooking, setSavingBooking] = useState(false);
  const [form, setForm] = useState({
    registrant_type: "teacher" as YardRegistrantType,
    registrant_key: "",
    yard_car_id: 0,
    start_hour: 6,
    end_hour: 7,
    max_end_hour: 18,
    note: "",
  });

  // Chi tiết / Điều chỉnh ca tập
  const [detailItem, setDetailItem] = useState<YardPracticeSchedule | null>(null);
  const [adjStartHour, setAdjStartHour] = useState(6);
  const [adjDuration, setAdjDuration] = useState(1);
  const [adjBilledHours, setAdjBilledHours] = useState("");
  const [adjNote, setAdjNote] = useState("");
  const [savingAdjust, setSavingAdjust] = useState(false);

  const dateISO = formatDateISO(selectedDate);
  const todayISO = formatDateISO(new Date());
  const isViewingToday = dateISO === todayISO;

  // Dải 8 ngày chọn nhanh tính từ Hôm nay (vì sân tập mở tự động mọi ngày)
  const quickUpcomingDates = useMemo(() => buildDateRangeISO(todayISO, 8), [todayISO]);

  const loadMasterData = async () => {
    const [resTeachers, resAgents, resCars, resSites, resTele] = await Promise.all([
      getAllTeachersForYardSelect(),
      getDauMois(),
      getYardCars(),
      getYardSites(),
      getTelegramPracticeSettings(),
    ]);
    if (resTeachers.success) {
      setTeachers(
        (resTeachers.data || []).map((t) => ({
          id: t.Id,
          name: t.HoTen,
          sub: [t.SDT, t.TrungTam].filter(Boolean).join(" · ") || undefined,
        }))
      );
    }
    setAgents((resAgents || []).map((a) => ({ id: a.id, name: a.hoTen, sub: a.soDienThoai || undefined })));
    if (resCars.success) setAllCars(resCars.data || []);
    if (resSites.success) setAllSites(resSites.data || []);
    if (resTele.success && resTele.data) {
      setTelegramActive(Boolean(resTele.data.enabled && resTele.data.bot_token && resTele.data.chat_id));
    }
  };

  const loadDayData = async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    const [resDays, resSchedules] = await Promise.all([
      getVirtualYardDays(dateISO),
      getYardPracticeSchedules(dateISO),
    ]);
    if (resDays.success) setYardDays(resDays.data || []);
    if (resSchedules.success) setSchedules(resSchedules.data || []);
    if (!opts?.silent) setLoading(false);
  };

  useEffect(() => {
    loadMasterData();
  }, []);

  useEffect(() => {
    loadDayData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateISO]);

  // Mở Popup Check-in (chọn Giáo viên bắt đầu giờ tập) ở lần quét 1 hoặc Check-out ở lần quét 2 ngay trên trang /yard-practice
  const handleExecuteCarQrScan = useCallback(async (rawQrInput: string) => {
    const cleaned = (rawQrInput || "").trim();
    if (!cleaned) return;
    const urlMatch = cleaned.match(/\/s\/car\/([^/?#\s]+)/i) || cleaned.match(/[?&]scan_qr=([^&#\s]+)/i);
    const code = urlMatch?.[1] ? decodeURIComponent(urlMatch[1]).trim() : cleaned;
    setQrScannerOpen(false);
    setActivePopupQrCode(code);
  }, []);

  // Nếu quét mã QR từ Camera / Zalo điều hướng về /yard-practice?scan_qr=... -> Tự mở ngay Popup chọn GV Check-in / Check-out!
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const qrParam = sp.get("scan_qr")?.trim();
    if (qrParam) {
      setActivePopupQrCode(qrParam);
      sp.delete("scan_qr");
      const nextSearch = sp.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`
      );
    }
  }, []);

  // Tự động bắt tín hiệu Súng bắn mã QR USB toàn cục ngay khi đang đứng ở màn hình /yard-practice
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || "";
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }

      const now = Date.now();
      if (now - scannerBufferRef.current.lastKeyTs > 120) {
        scannerBufferRef.current.buf = "";
      }
      scannerBufferRef.current.lastKeyTs = now;

      if (e.key === "Enter") {
        const captured = scannerBufferRef.current.buf.trim();
        scannerBufferRef.current.buf = "";
        if (captured.length >= 6) {
          e.preventDefault();
          void handleExecuteCarQrScan(captured);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        scannerBufferRef.current.buf += e.key;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleExecuteCarQrScan]);

  // Làm mới ngầm mỗi 8 giây để hiển thị ngay các xe Giáo viên vừa quét QR ngoài sân
  useEffect(() => {
    const interval = setInterval(() => {
      setNowHour(new Date().getHours());
      if (document.visibilityState === "visible") {
        loadDayData({ silent: true });
      }
    }, 8000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateISO]);

  const carsBySite = useMemo(() => {
    const map = new Map<number, YardCar[]>();
    for (const c of allCars) {
      if (!c.is_active) continue;
      if (!map.has(c.yard_site_id)) map.set(c.yard_site_id, []);
      map.get(c.yard_site_id)!.push(c);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          (a.so_xe || "").localeCompare(b.so_xe || "", "vi", { numeric: true }) ||
          a.bien_so.localeCompare(b.bien_so, "vi")
      );
    }
    return map;
  }, [allCars]);

  const stepDay = (delta: number) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + delta);
    setSelectedDate(d);
  };

  const openDetailModal = (item: YardPracticeSchedule) => {
    setDetailItem(item);
    setAdjStartHour(item.start_hour);
    setAdjDuration(item.duration_hours);
    setAdjBilledHours(item.billed_hours != null ? String(item.billed_hours) : String(item.duration_hours));
    setAdjNote(item.note || "");
  };

  const openBookingCell = (yd: YardDayView, car: YardCar, hour: number) => {
    const carBookings = schedules
      .filter((s) => s.yard_car_id === car.id && s.status !== "Đã hủy")
      .sort((a, b) => a.start_hour - b.start_hour);

    let maxEnd = yd.end_hour;
    for (const b of carBookings) {
      if (b.start_hour > hour) {
        maxEnd = Math.min(maxEnd, b.start_hour);
        break;
      }
    }
    setForm({
      registrant_type: "teacher",
      registrant_key: "",
      yard_car_id: car.id,
      start_hour: hour,
      end_hour: Math.min(hour + 1, maxEnd),
      max_end_hour: maxEnd,
      note: "",
    });
    setFormOpen(true);
  };

  const personOptions = useMemo(() => {
    const src = form.registrant_type === "teacher" ? teachers : agents;
    return src.map((p) => ({
      value: String(p.id),
      label: p.name,
      sublabel: p.sub,
    }));
  }, [form.registrant_type, teachers, agents]);

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = form.registrant_type === "teacher" ? teachers : agents;
    const chosen = list.find((p) => String(p.id) === form.registrant_key);
    if (!chosen) {
      alert("Vui lòng chọn Giáo viên hoặc Đầu mối!");
      return;
    }
    const duration = form.end_hour - form.start_hour;
    if (duration <= 0) {
      alert("Giờ kết thúc phải lớn hơn giờ bắt đầu!");
      return;
    }

    setSavingBooking(true);
    const res = await addYardPracticeSchedule({
      registrant_type: form.registrant_type,
      registrant_id: chosen.id,
      registrant_name: chosen.name,
      practice_date: dateISO,
      start_hour: form.start_hour,
      duration_hours: duration,
      yard_car_id: form.yard_car_id,
      booking_source: "admin",
      note: form.note,
    });
    setSavingBooking(false);

    if (res.success) {
      setFormOpen(false);
      loadDayData({ silent: true });
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleChangeStatus = async (id: number, status: YardPracticeStatus) => {
    const res = await updateYardPracticeStatus(id, status);
    if (res.success) {
      setDetailItem(null);
      loadDayData({ silent: true });
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleSaveManualAdjust = async () => {
    if (!detailItem) return;
    setSavingAdjust(true);
    const billedVal =
      adjBilledHours.trim() !== "" && !Number.isNaN(Number(adjBilledHours))
        ? Number(adjBilledHours)
        : null;
    const res = await manualAdjustYardSchedule(detailItem.id, {
      start_hour: adjStartHour,
      duration_hours: adjDuration,
      billed_hours: billedVal,
      actual_minutes: detailItem.actual_minutes,
      status: detailItem.status,
      note: adjNote,
    });
    setSavingAdjust(false);
    if (res.success) {
      setDetailItem(null);
      loadDayData({ silent: true });
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleDeleteSchedule = async (id: number) => {
    if (!confirm("Xóa hoàn toàn ca tập này khỏi lịch?")) return;
    const res = await deleteYardPracticeSchedule(id);
    if (res.success) {
      setDetailItem(null);
      loadDayData({ silent: true });
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleQuickReopenCarToday = async (yd: YardDayView, carId: number) => {
    const nextDisabled = yd.disabled_car_ids.filter((id) => id !== carId);
    const res = await updateSiteDisabledCarsOnDate({
      siteId: yd.yard_site_id,
      dateISO,
      disabledCarIds: nextDisabled,
      isClosed: yd.is_closed,
    });
    if (res.success) loadDayData({ silent: true });
    else alert("Lỗi: " + res.error);
  };

  const handleExportExcelQuick = async () => {
    try {
      setExportingExcel(true);
      const ratesRes = await getYardPracticeRates();
      const ratesObj: Record<string, number> = {};
      for (const r of ratesRes.data || []) ratesObj[r.hang_xe] = r.price_per_hour;
      await downloadYardPracticeExcel({
        dateISO,
        dateDisplay: formatDateDisplayFull(selectedDate),
        schedules,
        yardDays,
        allCars,
        rates: ratesObj,
      });
    } catch (err: any) {
      alert("Lỗi xuất Excel: " + err.message);
    } finally {
      setExportingExcel(false);
    }
  };

  // KPI nhanh trong ngày đang xem
  const dayStats = useMemo(() => {
    const valid = schedules.filter((s) => s.status !== "Đã hủy");
    const liveCount = valid.filter((s) => s.status === "Đang tập").length;
    const doneCount = valid.filter((s) => s.status === "Đã tập").length;
    const pendingCount = valid.filter((s) => s.status === "Đã đăng ký").length;
    return { total: valid.length, liveCount, doneCount, pendingCount };
  }, [schedules]);

  const allHangsAvailable = useMemo(() => {
    return Array.from(new Set(allCars.map((c) => c.hang_xe))).sort();
  }, [allCars]);

  const visibleYardDays = useMemo(() => {
    return yardDays.filter((yd) => siteFilter === 0 || yd.yard_site_id === siteFilter);
  }, [yardDays, siteFilter]);

  const selectedBookingCar = useMemo(
    () => allCars.find((c) => c.id === form.yard_car_id) || null,
    [allCars, form.yard_car_id]
  );

  return (
    <div className="space-y-4">
      {qrToastBanner && (
        <div
          className={`rounded-xl border-2 px-4 py-3 shadow-md flex items-center justify-between gap-3 text-xs sm:text-sm ${
            qrToastBanner.kind === "in"
              ? "bg-emerald-50 border-emerald-400 text-emerald-950"
              : qrToastBanner.kind === "out"
              ? "bg-indigo-50 border-indigo-400 text-indigo-950"
              : "bg-rose-50 border-rose-400 text-rose-900"
          }`}
        >
          <div>
            <div className="font-extrabold">{qrToastBanner.title}</div>
            <div className="text-xs opacity-90 mt-0.5">
              {qrToastBanner.detail}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setQrToastBanner(null)}
            className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white/80 hover:bg-white border border-slate-200 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}
      {/* THANH ĐIỀU KHIỂN TINH GỌN TRÊN 1 KHỐI GỌN SẠCH */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Cụm Trái: Chọn Ngày + Chọn Sân + Chọn Hạng + Tìm kiếm */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200/60">
              <button
                type="button"
                onClick={() => stepDay(-1)}
                className="p-1.5 rounded-md hover:bg-white text-slate-700 transition-colors cursor-pointer"
                title="Ngày trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="w-[138px]">
                <DateInput
                  value={dateISO}
                  onChange={(e) =>
                    e.target.value &&
                    setSelectedDate(new Date(e.target.value + "T00:00:00"))
                  }
                  className="h-8 px-2 rounded-md text-xs sm:text-sm font-extrabold text-slate-900"
                />
              </div>
              <button
                type="button"
                onClick={() => stepDay(1)}
                className="p-1.5 rounded-md hover:bg-white text-slate-700 transition-colors cursor-pointer"
                title="Ngày kế tiếp"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {!isViewingToday && (
              <button
                type="button"
                onClick={() => setSelectedDate(new Date())}
                className="h-9 px-2.5 rounded-lg text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 cursor-pointer"
              >
                Hôm nay
              </button>
            )}

            {yardDays.length > 1 && (
              <select
                value={siteFilter}
                onChange={(e) => setSiteFilter(Number(e.target.value))}
                className="h-9 border border-slate-200 rounded-lg px-2.5 text-xs font-bold bg-slate-50 text-slate-800"
              >
                <option value={0}>Tất cả sân ({yardDays.length})</option>
                {yardDays.map((yd) => (
                  <option key={yd.yard_site_id} value={yd.yard_site_id}>
                    {yd.ten_san}
                  </option>
                ))}
              </select>
            )}

            <select
              value={hangFilter}
              onChange={(e) => setHangFilter(e.target.value)}
              className="h-9 border border-slate-200 rounded-lg px-2.5 text-xs font-bold bg-slate-50 text-slate-700"
            >
              <option value="">Tất cả hạng</option>
              {allHangsAvailable.map((h) => (
                <option key={h} value={h}>
                  Hạng {h}
                </option>
              ))}
            </select>

            <div className="relative w-48 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm số xe, biển số, GV..."
                className="w-full h-9 border border-slate-200 rounded-lg pl-8 pr-2.5 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Cụm Phải: Chỉ giữ 3 nút gọn đẹp (Chia sẻ, Tính tiền, và Menu Công cụ ▾) */}
          <div className="flex items-center gap-2">
            {dayStats.liveCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-300 text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                {dayStats.liveCount} đang tập
              </span>
            )}

            <Button
              size="sm"
              onClick={() => setQrScannerOpen(true)}
              className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold"
              title="Quét mã QR xe (Lần 1: Hiện Popup chọn GV Check-in • Lần 2: Check-out)"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Quét QR Xe</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setShareOpen(true)}
              className="h-9 text-slate-700 border-slate-200 rounded-lg text-xs font-semibold"
            >
              <Share2 className="w-3.5 h-3.5 text-sky-600" />
              <span>Chia sẻ</span>
            </Button>

            <Button
              size="sm"
              onClick={() => setBillingOpen(true)}
              className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Tính tiền ({dayStats.total})</span>
            </Button>

            {/* Menu gộp toàn bộ Cấu hình Sân/Xe, In QR, Xuất Excel, Telegram */}
            <div className="relative">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setToolsMenuOpen((v) => !v)}
                className="h-9 text-slate-700 border-slate-200 rounded-lg text-xs font-bold"
              >
                <span>Công cụ &amp; Danh mục ▾</span>
              </Button>

              {toolsMenuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setToolsMenuOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-60 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-40 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setSitesDialogOpen(true);
                      }}
                      className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-emerald-600" />
                      <span>Quản lý Sân tập</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setCarsDialogOpen(true);
                      }}
                      className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Car className="w-4 h-4 text-indigo-600" />
                      <span>Danh sách Xe &amp; Mã QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setPrintQrOpen(true);
                      }}
                      className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Printer className="w-4 h-4 text-emerald-600" />
                      <span>In bộ tem QR dán xe (A4)</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        handleExportExcelQuick();
                      }}
                      disabled={exportingExcel}
                      className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      <span>Xuất báo cáo Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setTelegramOpen(true);
                      }}
                      className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Send className="w-4 h-4 text-sky-600" />
                        <span>Thông báo Telegram</span>
                      </span>
                      {telegramActive && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => setShowCutCars((v) => !v)}
                      className="w-full px-3.5 py-2 text-left font-medium text-slate-600 hover:bg-slate-50 flex items-center justify-between cursor-pointer"
                    >
                      <span>Hiện xe bị cắt trong ngày</span>
                      <span className="font-bold text-indigo-600">{showCutCars ? "Bật" : "Tắt"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCancelledOnGrid((v) => !v)}
                      className="w-full px-3.5 py-2 text-left font-medium text-slate-600 hover:bg-slate-50 flex items-center justify-between cursor-pointer"
                    >
                      <span>Hiện ca đã hủy</span>
                      <span className="font-bold text-indigo-600">{showCancelledOnGrid ? "Bật" : "Tắt"}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Hộp thoại quản lý Sân & Xe (mở từ menu Công cụ) */}
      <YardSitesManagerDialog
        open={sitesDialogOpen}
        onOpenChange={setSitesDialogOpen}
        hideTrigger
        onUpdate={() => {
          loadMasterData();
          loadDayData({ silent: true });
        }}
      />
      <YardCarsManagerDialog
        open={carsDialogOpen}
        onOpenChange={setCarsDialogOpen}
        hideTrigger
        onUpdate={() => {
          loadMasterData();
          loadDayData({ silent: true });
        }}
        onOpenPrintAll={() => setPrintQrOpen(true)}
      />

      {/* BẢNG LƯỚI LỊCH TẬP TRONG SÂN */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-16 text-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
          <p className="text-xs text-slate-500 mt-2">Đang tải lịch thuê xe tập sân...</p>
        </div>
      ) : yardDays.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center space-y-3">
          <MapPin className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">Chưa có Sân tập nào được khởi tạo</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Bấm nút <b>&ldquo;Quản lý Sân tập&rdquo;</b> và <b>&ldquo;Xe tập sân &amp; Mã QR&rdquo;</b> ở góc trên để tạo danh sách sân và xe. Sau khi tạo 1 lần duy nhất, tất cả các ngày sẽ tự động mở lịch sẵn!
          </p>
        </div>
      ) : (
        visibleYardDays.map((yd) => {
          const rawSiteCars = carsBySite.get(yd.yard_site_id) || [];
          const cutCarSet = new Set(yd.disabled_car_ids);
          const hours = Array.from(
            { length: Math.max(0, yd.end_hour - yd.start_hour) },
            (_, i) => yd.start_hour + i
          );
          const sessionSegments = buildDaySessionSegments(hours);

          // Lọc xe theo hạng / từ khóa / hiển thị xe bị cắt
          const qNorm = searchQuery.trim().toLowerCase();
          const displayedCars = rawSiteCars.filter((car) => {
            if (!showCutCars && cutCarSet.has(car.id)) return false;
            if (hangFilter && car.hang_xe !== hangFilter) return false;
            if (qNorm) {
              const matchCar =
                car.bien_so.toLowerCase().includes(qNorm) ||
                (car.so_xe || "").toLowerCase().includes(qNorm) ||
                (car.ten_xe || "").toLowerCase().includes(qNorm);
              const matchBooking = schedules.some(
                (s) => s.yard_car_id === car.id && s.registrant_name.toLowerCase().includes(qNorm)
              );
              if (!matchCar && !matchBooking) return false;
            }
            return true;
          });

          const openCount = rawSiteCars.filter((c) => !cutCarSet.has(c.id)).length;

          return (
            <div
              key={yd.yard_site_id}
              className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden"
            >
              {/* Tiêu đề Sân tập */}
              <div className="bg-slate-800 text-white px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-bold text-sm uppercase tracking-wide">{yd.ten_san}</span>
                  <span className="text-xs text-slate-300">
                    ({yd.start_hour}:00 – {yd.end_hour}:00 · {openCount}/{rawSiteCars.length} xe mở tập)
                  </span>
                </div>
                {cutCarSet.size > 0 && (
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/30 font-semibold">
                    Đang cắt nghỉ {cutCarSet.size} xe trong ngày này
                  </span>
                )}
              </div>

              {rawSiteCars.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Sân này chưa có xe tập nào. Hãy thêm xe trong mục <b>&ldquo;Xe tập sân &amp; Mã QR&rdquo;</b>.
                </div>
              ) : displayedCars.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Không có xe nào khớp với bộ lọc hiện tại.
                </div>
              ) : (
                <div className="isolate max-h-[75dvh] overflow-auto">
                  <table className="w-full border-collapse text-xs min-w-[920px]">
                    <thead className="sticky top-0 z-30 bg-white shadow-[0_1px_0_0_#cbd5e1]">
                      <tr className="border-b border-slate-200">
                        <th
                          rowSpan={2}
                          className="sticky left-0 z-20 bg-slate-50 px-3 py-2 text-left font-bold text-slate-700 border-r border-slate-300 w-56 min-w-[220px]"
                        >
                          XE TẬP / MÃ QR / CẮT XE
                        </th>
                        {sessionSegments.map((seg, idx) => (
                          <th
                            key={`${seg.key}-${idx}`}
                            colSpan={seg.count}
                            className={`px-2 py-1.5 text-center font-bold uppercase tracking-wider text-[11px] border-r border-slate-200 ${seg.style}`}
                          >
                            {seg.label}
                          </th>
                        ))}
                      </tr>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        {hours.map((h) => {
                          const isCurrentHour = isViewingToday && nowHour === h;
                          return (
                            <th
                              key={h}
                              className={`px-1.5 py-2 text-center font-bold border-r border-slate-200 min-w-[74px] ${
                                isCurrentHour
                                  ? "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-300"
                                  : "text-slate-600"
                              }`}
                            >
                              {h}H-{h + 1}H
                            </th>
                          );
                        })}
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-200">
                      {groupYardCarsByHang(displayedCars).map(([hangXe, carsInHang]) => (
                        <React.Fragment key={hangXe}>
                          <tr className="bg-slate-50/90">
                            <td
                              colSpan={1 + hours.length}
                              className="px-3 py-1.5 font-extrabold text-slate-700 text-xs border-y border-slate-200"
                            >
                              <span className={`inline-block px-2 py-0.5 rounded border mr-2 ${hangBadgeColor(hangXe)}`}>
                                HẠNG {hangXe}
                              </span>
                              <span className="text-slate-400 font-medium">({carsInHang.length} xe)</span>
                            </td>
                          </tr>

                          {carsInHang.map((car) => {
                            const isCarCut = cutCarSet.has(car.id);
                            const carBookings = schedules
                              .filter((s) => s.yard_car_id === car.id)
                              .sort((a, b) => a.start_hour - b.start_hour);

                            const cells: React.ReactNode[] = [];
                            if (isCarCut) {
                              cells.push(
                                <td
                                  key="cut-all"
                                  colSpan={hours.length}
                                  className="px-4 py-2.5 bg-rose-50/60 text-rose-700 text-center font-semibold border-r border-slate-200"
                                >
                                  <div className="inline-flex items-center gap-3 flex-wrap justify-center">
                                    <span>⛔ Xe này đang được CẮT NGHỈ nguyên ngày ({formatDateShortVN(dateISO)})</span>
                                    <button
                                      type="button"
                                      onClick={() => handleQuickReopenCarToday(yd, car.id)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 text-[11px] font-bold cursor-pointer"
                                    >
                                      <Unlock className="w-3 h-3" />
                                      Mở lại ngay
                                    </button>
                                  </div>
                                </td>
                              );
                            } else {
                              let h = yd.start_hour;
                              while (h < yd.end_hour) {
                                const activeBooking = carBookings.find(
                                  (b) =>
                                    b.status !== "Đã hủy" &&
                                    b.start_hour <= h &&
                                    h < b.start_hour + b.duration_hours
                                );
                                const cancelledBooking =
                                  !activeBooking && showCancelledOnGrid
                                    ? carBookings.find((b) => b.status === "Đã hủy" && b.start_hour === h)
                                    : undefined;
                                const booking = activeBooking || cancelledBooking;

                                if (booking) {
                                  const bookingEnd = booking.start_hour + booking.duration_hours;
                                  const span = Math.max(1, Math.min(bookingEnd - h, yd.end_hour - h));
                                  const isLive = booking.status === "Đang tập";
                                  const isDone = booking.status === "Đã tập";
                                  const isCancelled = booking.status === "Đã hủy";

                                  const cardStyle = isCancelled
                                    ? "bg-slate-100 text-slate-400 border-slate-200 line-through"
                                    : isLive
                                    ? "bg-amber-50 text-amber-950 border-amber-400 border-l-emerald-600 ring-1 ring-amber-300/70 hover:bg-amber-100/80"
                                    : cardColorForRegistrant(getRegistrantUniqueKey(booking));

                                  cells.push(
                                    <td
                                      key={`bk-${booking.id}-${h}`}
                                      colSpan={span}
                                      className="p-1 border-r border-slate-200 align-stretch"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => openDetailModal(booking)}
                                        className={`w-full h-full min-h-[46px] rounded-lg border border-l-4 px-2 py-1 text-left transition-all cursor-pointer flex flex-col justify-center ${cardStyle}`}
                                      >
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="font-bold truncate text-xs leading-tight">
                                            {isLive && (
                                              <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-ping mr-1.5" />
                                            )}
                                            {isDone && <span className="text-emerald-700 mr-1">✓</span>}
                                            {span === 1
                                              ? abbreviateRegistrantName(booking.registrant_name)
                                              : booking.registrant_name}
                                          </span>
                                          <span className="text-[10px] font-bold opacity-75 shrink-0">
                                            {booking.billed_hours != null ? `${booking.billed_hours}h` : `${span}h`}
                                          </span>
                                        </div>

                                        <div className="text-[10px] opacity-80 truncate mt-0.5">
                                          {isLive ? (
                                            <span className="font-bold text-emerald-800">
                                              Đang tập (Vào {booking.check_in_hm || `${booking.start_hour}:00`})
                                            </span>
                                          ) : booking.check_in_hm && booking.check_out_hm ? (
                                            <span>
                                              QR: {booking.check_in_hm}→{booking.check_out_hm} (
                                              {formatMinutesHumanVN(booking.actual_minutes)})
                                            </span>
                                          ) : (
                                            <span>
                                              {booking.start_hour}:00 - {booking.start_hour + booking.duration_hours}:00
                                            </span>
                                          )}
                                        </div>
                                      </button>
                                    </td>
                                  );
                                  h += span;
                                } else {
                                  const clickHour = h;
                                  const isCurrentHour = isViewingToday && nowHour === clickHour;
                                  cells.push(
                                    <td
                                      key={`empty-${clickHour}`}
                                      onClick={() => openBookingCell(yd, car, clickHour)}
                                      className={`border-r border-slate-100 h-12 text-center group cursor-pointer transition-colors ${
                                        isCurrentHour
                                          ? "bg-rose-50/25 hover:bg-indigo-50/70"
                                          : "hover:bg-indigo-50/60"
                                      }`}
                                      title={`Đặt xe ${car.bien_so} lúc ${clickHour}:00`}
                                    >
                                      <Plus className="w-3.5 h-3.5 text-indigo-400 opacity-0 group-hover:opacity-100 mx-auto transition-opacity" />
                                    </td>
                                  );
                                  h += 1;
                                }
                              }
                            }

                            return (
                              <tr key={car.id} className="hover:bg-slate-50/40">
                                <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-slate-300">
                                  <div className="flex items-center justify-between gap-1.5">
                                    <div className="min-w-0">
                                      <div className="font-extrabold text-slate-900 text-xs truncate">
                                        {car.so_xe ? `Số ${car.so_xe} · ${car.bien_so}` : car.bien_so}
                                      </div>
                                      {car.ten_xe && (
                                        <div className="text-[11px] font-semibold text-indigo-700 truncate">
                                          {car.ten_xe}
                                        </div>
                                      )}
                                      <div className="text-[10px] text-slate-400 font-mono">QR: {car.qr_code}</div>
                                    </div>

                                    <div className="flex items-center gap-0.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleExecuteCarQrScan(car.qr_code)
                                        }
                                        className="p-1.5 rounded-md text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                                        title="Quét QR xe này (Lần 1: Hiện Popup chọn GV Check-in • Lần 2: Check-out)"
                                      >
                                        <QrCode className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCarCutModal({
                                            open: true,
                                            car,
                                            siteId: yd.yard_site_id,
                                            siteName: yd.ten_san,
                                          })
                                        }
                                        className={`p-1.5 rounded-md cursor-pointer ${
                                          isCarCut
                                            ? "bg-rose-100 text-rose-700"
                                            : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                        }`}
                                        title="Cắt nguyên xe theo ngày / khoảng ngày"
                                      >
                                        <Ban className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </td>
                                {cells}
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })
      )}

      {/* HỘP THOẠI ĐẶT LỊCH MỚI TRÊN LƯỚI */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-md rounded-xl border border-slate-200 p-6 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-800">
              Đăng ký ca thuê xe tập sân
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {selectedBookingCar && (
                <span>
                  {selectedBookingCar.so_xe ? `Xe số ${selectedBookingCar.so_xe} · ` : ""}
                  <b>{selectedBookingCar.bien_so}</b> (Hạng {selectedBookingCar.hang_xe}) —{" "}
                  {formatDateDisplayFull(selectedDate)}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateBooking} className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, registrant_type: "teacher", registrant_key: "" }))}
                  className={`px-3 py-1 rounded-md text-xs font-bold ${
                    form.registrant_type === "teacher" ? "bg-white text-indigo-700 shadow-xs" : "text-slate-600"
                  }`}
                >
                  Giáo viên
                </button>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, registrant_type: "agent", registrant_key: "" }))}
                  className={`px-3 py-1 rounded-md text-xs font-bold ${
                    form.registrant_type === "agent" ? "bg-white text-indigo-700 shadow-xs" : "text-slate-600"
                  }`}
                >
                  Đầu mối
                </button>
              </div>
              {form.registrant_type === "agent" && <DauMoiManagerDialog onUpdate={loadMasterData} />}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase">
                Người đăng ký <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                options={personOptions}
                value={form.registrant_key}
                onChange={(v) => setForm((f) => ({ ...f, registrant_key: v }))}
                placeholder={form.registrant_type === "teacher" ? "-- Chọn giáo viên --" : "-- Chọn đầu mối --"}
                searchPlaceholder="Gõ tên hoặc SĐT..."
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 uppercase">Giờ bắt đầu</label>
                <div className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center text-sm font-bold text-slate-700">
                  {form.start_hour}:00
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 uppercase">Giờ kết thúc</label>
                <select
                  value={form.end_hour}
                  onChange={(e) => setForm((f) => ({ ...f, end_hour: Number(e.target.value) }))}
                  className="w-full h-10 border border-slate-300 rounded-lg px-3 text-sm font-bold bg-white"
                >
                  {Array.from(
                    { length: Math.max(1, form.max_end_hour - form.start_hour) },
                    (_, idx) => form.start_hour + idx + 1
                  ).map((eh) => (
                    <option key={eh} value={eh}>
                      {eh}:00 ({eh - form.start_hour} giờ)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={savingBooking} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                {savingBooking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>Lưu đăng ký</span>
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* HỘP THOẠI CHI TIẾT & CHỐT / ĐIỀU CHỈNH CA TẬP */}
      <Dialog open={Boolean(detailItem)} onOpenChange={(o) => !o && setDetailItem(null)}>
        <DialogContent className="max-w-lg rounded-xl border border-slate-200 p-6 space-y-4">
          {detailItem && (
            <>
              <DialogHeader>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <DialogTitle className="text-lg font-bold text-slate-900">
                    {detailItem.registrant_name}
                  </DialogTitle>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                      YARD_STATUS_STYLES[detailItem.status] || ""
                    }`}
                  >
                    {detailItem.status}
                  </span>
                </div>
                <DialogDescription className="text-xs text-slate-500">
                  {detailItem.so_xe ? `Xe số ${detailItem.so_xe} · ` : ""}
                  <b>{detailItem.bien_so}</b> (Hạng {detailItem.hang_xe}) · {detailItem.ten_san}
                </DialogDescription>
              </DialogHeader>

              {/* Thông tin quét QR thực tế */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Giờ quét Check-in / Check-out:</span>
                  <span className="font-mono font-bold text-indigo-700">
                    {detailItem.check_in_hm || "Chưa quét"} → {detailItem.check_out_hm || "Chưa quét"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Tổng thời gian tập thực tế:</span>
                  <span className="font-bold text-slate-800">
                    {formatMinutesHumanVN(detailItem.actual_minutes)}
                  </span>
                </div>
                {detailItem.qr_code && (
                  <div className="pt-1">
                    <a
                      href={`/s/car/${detailItem.qr_code}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Mở màn hình Quét QR của chiếc xe này
                    </a>
                  </div>
                )}
              </div>

              {/* Đổi trạng thái nhanh */}
              <div className="flex flex-wrap gap-2">
                {detailItem.status === "Đã đăng ký" && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleChangeStatus(detailItem.id, "Đang tập")}
                    className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Bắt đầu tập (Check-in hộ)
                  </Button>
                )}
                {detailItem.status !== "Đã tập" && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleChangeStatus(detailItem.id, "Đã tập")}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Chốt Đã tập (Check-out hộ)
                  </Button>
                )}
                {detailItem.status !== "Đã hủy" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleChangeStatus(detailItem.id, "Đã hủy")}
                    className="border-amber-300 text-amber-800 hover:bg-amber-50 text-xs"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Hủy ca
                  </Button>
                )}
                {detailItem.status === "Đã hủy" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleChangeStatus(detailItem.id, "Đã đăng ký")}
                    className="text-indigo-700 border-indigo-200 text-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Khôi phục ca
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleDeleteSchedule(detailItem.id)}
                  className="text-rose-600 border-rose-200 hover:bg-rose-50 text-xs ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa
                </Button>
              </div>

              {/* Điều chỉnh giờ trên lịch & giờ tính tiền thủ công */}
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-700 uppercase">
                  Điều chỉnh khung giờ / số giờ tính tiền (nếu GV quên quét QR)
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">Giờ bắt đầu</label>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={adjStartHour}
                      onChange={(e) => setAdjStartHour(Number(e.target.value))}
                      className="w-full h-9 border border-slate-300 rounded-lg px-2.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">Số cột giờ lịch</label>
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={adjDuration}
                      onChange={(e) => setAdjDuration(Number(e.target.value))}
                      className="w-full h-9 border border-slate-300 rounded-lg px-2.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">Giờ tính tiền</label>
                    <input
                      type="number"
                      min={0.25}
                      step={0.25}
                      value={adjBilledHours}
                      onChange={(e) => setAdjBilledHours(e.target.value)}
                      className="w-full h-9 border border-slate-300 rounded-lg px-2.5 text-xs font-bold text-indigo-700"
                    />
                  </div>
                </div>
                <div>
                  <input
                    type="text"
                    value={adjNote}
                    onChange={(e) => setAdjNote(e.target.value)}
                    placeholder="Ghi chú điều chỉnh (tuỳ chọn)..."
                    className="w-full h-9 border border-slate-300 rounded-lg px-3 text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveManualAdjust}
                    disabled={savingAdjust}
                    className="bg-slate-800 hover:bg-slate-900 text-white text-xs"
                  >
                    {savingAdjust ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    Lưu điều chỉnh
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* CÁC HỘP THOẠI PHỤ TRỢ */}
      <YardCarQrActionPopup
        qrCode={activePopupQrCode}
        onClose={() => setActivePopupQrCode(null)}
        agents={agents}
        allowAgents={true}
        onCompleted={(info) => {
          if (info) {
            setQrToastBanner({
              kind: info.kind,
              title: info.message,
              detail:
                info.kind === "in"
                  ? "Quét lại mã QR của xe này một lần nữa khi kết thúc tập để Check-out."
                  : "Đã cập nhật trạng thái và giờ tính tiền lên bảng lịch.",
            });
            setTimeout(() => setQrToastBanner(null), 6500);
          }
          if (dateISO !== todayISO) {
            setSelectedDate(new Date());
          } else {
            void loadDayData({ silent: true });
          }
        }}
      />

      <YardQuickQrScannerDialog
        open={qrScannerOpen}
        onOpenChange={setQrScannerOpen}
        onScanCode={handleExecuteCarQrScan}
        processing={false}
      />

      <YardCarQrPrintDialog
        open={printQrOpen}
        onOpenChange={setPrintQrOpen}
        cars={allCars}
        sites={allSites}
      />

      <YardQuickCarCutDialog
        open={carCutModal.open}
        onOpenChange={(open) => setCarCutModal((prev) => ({ ...prev, open }))}
        car={carCutModal.car}
        siteId={carCutModal.siteId}
        siteName={carCutModal.siteName}
        currentDateISO={dateISO}
        onSaved={() => loadDayData({ silent: true })}
      />

      <YardBillingDialog
        open={billingOpen}
        onOpenChange={setBillingOpen}
        dateISO={dateISO}
        dateDisplay={formatDateDisplayFull(selectedDate)}
        daySchedules={schedules}
        yardDays={yardDays}
        allCars={allCars}
      />

      <YardShareDialog open={shareOpen} onOpenChange={setShareOpen} />

      <TelegramNotifyDialog
        open={telegramOpen}
        onOpenChange={setTelegramOpen}
        onSaved={(enabled) => setTelegramActive(enabled)}
      />
    </div>
  );
}

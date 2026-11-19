"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  getCarPracticeSchedules,
  addCarPracticeSchedule,
  updateCarPracticeStatus,
  deleteCarPracticeSchedule,
  CarPracticeSchedule,
  RegistrantType,
} from "@/actions/testing/car-practice.actions";
import {
  getPracticeDays,
  getAllPracticeDays,
  deletePracticeDay,
  updateSingleCarCutConfig,
  PracticeDay,
} from "@/actions/testing/practice-days.actions";
import { getPracticeRates } from "@/actions/testing/practice-rates.actions";
import { getTeachersForSelect } from "@/actions/teachers";
import { getDauMois } from "@/actions/daumoi";
import { getExamCars, getExamSites, ExamCar, ExamSite } from "@/actions/testing/exam-resources.actions";
import { SearchableSelect } from "@/components/ui/searchable-select";
import ExamCarsManagerDialog from "./ExamCarsManagerDialog";
import ExamSitesManagerDialog from "./ExamSitesManagerDialog";
import PracticeDayManagerDialog from "./PracticeDayManagerDialog";
import PracticeDaySetupDialog from "./PracticeDaySetupDialog";
import QuickCarCutDialog from "./QuickCarCutDialog";
import SiteCarsQuickDialog from "./SiteCarsQuickDialog";
import ShareScheduleDialog from "./ShareScheduleDialog";
import TelegramNotifyDialog from "./TelegramNotifyDialog";
import { getTelegramPracticeSettings } from "@/actions/testing/practice-telegram.actions";
import DauMoiManagerDialog from "@/components/admissions/DauMoiManagerDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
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
  User,
  Clock,
  X,
  Wallet,
  Share2,
  Send,
  SlidersHorizontal,
  Ban,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
  Eye,
  EyeOff,
  Lock,
} from "lucide-react";
import {
  STATUS_STYLES,
  groupCarsByHang,
  cardColorForRegistrant,
  getRegistrantUniqueKey,
  abbreviateRegistrantName,
  formatDateISO,
  formatDateDisplayFull,
  formatDateShortVN,
  filterCarsForPracticeDay,
  hangBadgeColor,
} from "./practice-grid-utils";
import {
  buildPracticeDayReportData,
  exportPracticeDayExcel,
  exportPracticeDayPdf,
} from "@/lib/export-practice-day";

type PersonOption = { id: number; name: string; sub?: string };

// Chia các khung giờ thành dải Buổi Sáng (<12h) / Buổi Chiều (12h-17h) / Buổi Tối (>=17h) để bảng dễ dóng cột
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

export function CarPracticeTab() {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [practiceDays, setPracticeDays] = useState<PracticeDay[]>([]);
  const [allOpenedDates, setAllOpenedDates] = useState<string[]>([]);
  const [schedules, setSchedules] = useState<CarPracticeSchedule[]>([]);
  const [teachers, setTeachers] = useState<PersonOption[]>([]);
  const [agents, setAgents] = useState<PersonOption[]>([]);
  const [allCars, setAllCars] = useState<ExamCar[]>([]);
  const [allSites, setAllSites] = useState<ExamSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingType, setExportingType] = useState<"excel" | "pdf" | null>(null);

  // Bộ lọc trực quan trên bảng của Admin
  const [adminSiteFilter, setAdminSiteFilter] = useState<number>(0);
  const [adminSearch, setAdminSearch] = useState("");
  const [adminHangFilter, setAdminHangFilter] = useState("");
  const [showCancelledOnGrid, setShowCancelledOnGrid] = useState(false);

  // Giờ hiện tại (để đánh dấu cột giờ đang diễn ra trong ngày hôm nay)
  const [nowHour, setNowHour] = useState<number>(() => new Date().getHours());

  // Dialog "Tạo ngày tập xe" (Wizard 3 bước chọn sân + nhiều ngày + xe)
  const [setupOpen, setSetupOpen] = useState(false);

  // Dialog gọn đẹp: "Cắt giờ / Cắt xe" cho 1 xe cụ thể
  const [quickCarCutState, setQuickCarCutState] = useState<{
    open: boolean;
    car: ExamCar | null;
    siteId: number;
    siteName: string;
    startHour: number;
    endHour: number;
    initialTab: "hours" | "days";
  }>({
    open: false,
    car: null,
    siteId: 0,
    siteName: "",
    startHour: 5,
    endHour: 21,
    initialTab: "hours",
  });

  // Dialog gọn đẹp: "Điều chỉnh nhanh xe của Sân"
  const [siteCarsQuickState, setSiteCarsQuickState] = useState<{
    open: boolean;
    siteId: number;
    siteName: string;
    startHour: number;
    endHour: number;
  }>({
    open: false,
    siteId: 0,
    siteName: "",
    startHour: 5,
    endHour: 21,
  });

  // Dialog "Quản lý ngày tập & Thu tiền"
  const [dayManagerOpen, setDayManagerOpen] = useState(false);

  // Dialog "Chia sẻ lịch rút gọn" & "Cấu hình Telegram"
  const [shareOpen, setShareOpen] = useState(false);
  const [telegramOpen, setTelegramOpen] = useState(false);
  const [telegramActive, setTelegramActive] = useState(false);

  // Dialog "Đăng ký ca tập xe"
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    registrant_type: "teacher" as RegistrantType,
    registrant_key: "",
    exam_car_id: 0,
    start_hour: 0,
    end_hour: 0,
    max_end_hour: 24,
  });

  const [detailItem, setDetailItem] = useState<CarPracticeSchedule | null>(null);

  const dateISO = formatDateISO(selectedDate);
  const todayISO = formatDateISO(new Date());
  const isViewingToday = dateISO === todayISO;

  const loadOpenedDatesList = async () => {
    const res = await getAllPracticeDays();
    if (res.success) {
      const tISO = formatDateISO(new Date());
      const uniqueDates = Array.from(new Set((res.data || []).map((d) => d.practice_date))).sort();
      const upcoming = uniqueDates.filter((d) => d >= tISO);
      setAllOpenedDates(upcoming.length > 0 ? upcoming : uniqueDates.slice(-6));
    }
  };

  const loadMasterData = async () => {
    const [resTeachers, resAgents, resCars, resSites, resTele] = await Promise.all([
      getTeachersForSelect(),
      getDauMois(),
      getExamCars(),
      getExamSites(),
      getTelegramPracticeSettings(),
    ]);
    if (resTeachers.success) {
      setTeachers((resTeachers.data || []).map((t) => ({ id: t.Id, name: t.HoTen, sub: t.SDT || undefined })));
    }
    setAgents((resAgents || []).map((a) => ({ id: a.id, name: a.hoTen, sub: a.soDienThoai || undefined })));
    if (resCars.success) setAllCars(resCars.data || []);
    if (resSites.success) setAllSites(resSites.data || []);
    if (resTele.success && resTele.data) {
      setTelegramActive(Boolean(resTele.data.enabled && resTele.data.bot_token && resTele.data.chat_id));
    }
    loadOpenedDatesList();
  };

  const loadDayData = async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent;
    if (!silent) setLoading(true);
    const [resDays, resSchedules] = await Promise.all([getPracticeDays(dateISO), getCarPracticeSchedules(dateISO)]);
    if (resDays.success) setPracticeDays(resDays.data || []);
    else if (!silent) alert("Lỗi tải ngày tập xe: " + resDays.error);
    if (resSchedules.success) setSchedules(resSchedules.data || []);
    else if (!silent) alert("Lỗi tải lịch tập: " + resSchedules.error);
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    loadMasterData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setAdminSiteFilter(0);
    loadDayData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateISO]);

  // Tự động làm mới ngầm mỗi 8 giây + cập nhật vạch giờ hiện tại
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
    const map = new Map<number, ExamCar[]>();
    for (const c of allCars) {
      if (!c.exam_site_id) continue;
      if (!map.has(c.exam_site_id)) map.set(c.exam_site_id, []);
      map.get(c.exam_site_id)!.push(c);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          (a.so_xe || "").localeCompare(b.so_xe || "", undefined, { numeric: true }) || a.bien_so.localeCompare(b.bien_so)
      );
    }
    return map;
  }, [allCars]);

  const getCarSchedules = (carId: number) =>
    schedules.filter((s) => s.exam_car_id === carId).sort((a, b) => a.start_hour - b.start_hour);

  const openCreateDaysDialog = () => {
    setSetupOpen(true);
  };

  const openQuickCarCut = (pd: PracticeDay, car: ExamCar, tab: "hours" | "days" = "hours") => {
    setQuickCarCutState({
      open: true,
      car,
      siteId: pd.exam_site_id,
      siteName: pd.ten_san,
      startHour: pd.start_hour,
      endHour: pd.end_hour,
      initialTab: tab,
    });
  };

  const openSiteCarsQuick = (pd: PracticeDay) => {
    setSiteCarsQuickState({
      open: true,
      siteId: pd.exam_site_id,
      siteName: pd.ten_san,
      startHour: pd.start_hour,
      endHour: pd.end_hour,
    });
  };

  const handleRemoveDay = async (id: number) => {
    if (!confirm("Bỏ sân thi này khỏi ngày đang chọn? (Các lịch tập đã đăng ký của sân này trong ngày sẽ bị ẩn)")) return;
    const res = await deletePracticeDay(id);
    if (res.success) {
      loadDayData();
      loadOpenedDatesList();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleQuickExport = async (type: "excel" | "pdf") => {
    if (practiceDays.length === 0) {
      alert("Chưa có sân thi nào mở trong ngày này để xuất báo cáo!");
      return;
    }
    setExportingType(type);
    try {
      const rateRes = await getPracticeRates();
      const rateMap = new Map<string, number>();
      for (const r of rateRes.data || []) {
        rateMap.set(r.hang_xe, r.price_per_hour);
      }
      if (type === "excel") {
        await exportPracticeDayExcel({
          dateISO,
          dateDisplay: formatDateDisplayFull(selectedDate),
          schedules,
          practiceDays,
          allCars,
          rateMap,
        });
      } else {
        const report = buildPracticeDayReportData({
          dateISO,
          dateDisplay: formatDateDisplayFull(selectedDate),
          schedules,
          practiceDays,
          rateMap,
        });
        await exportPracticeDayPdf(report);
      }
    } catch (err: any) {
      alert("Lỗi khi xuất file: " + (err?.message || err));
    } finally {
      setExportingType(null);
    }
  };

  const openForm = (carId: number, hour: number, pd: PracticeDay) => {
    const nextBooking = schedules
      .filter((s) => s.exam_car_id === carId && s.status !== "Đã hủy" && s.start_hour > hour)
      .sort((a, b) => a.start_hour - b.start_hour)[0];
    const blockedHrs = pd.blocked_car_hours?.[String(carId)] || [];
    const nextBlocked = blockedHrs.filter((bh) => bh > hour).sort((a, b) => a - b)[0];

    let maxAllowedEnd = pd.end_hour;
    if (nextBooking) maxAllowedEnd = Math.min(maxAllowedEnd, nextBooking.start_hour);
    if (nextBlocked !== undefined) maxAllowedEnd = Math.min(maxAllowedEnd, nextBlocked);

    setForm({
      registrant_type: "teacher",
      registrant_key: "",
      exam_car_id: carId,
      start_hour: hour,
      end_hour: Math.min(hour + 1, maxAllowedEnd),
      max_end_hour: maxAllowedEnd,
    });
    setFormOpen(true);
  };

  // Khóa nhanh ngay khung giờ đang chọn trong popup Đăng ký ca tập
  const handleQuickBlockFromForm = async () => {
    if (!selectedFormCar || !selectedFormCar.exam_site_id) return;
    const pd = practiceDays.find((p) => p.exam_site_id === selectedFormCar.exam_site_id);
    if (!pd) return;

    const existingBlocked = pd.blocked_car_hours?.[String(selectedFormCar.id)] || [];
    const merged = new Set(existingBlocked);
    for (let hh = form.start_hour; hh < form.end_hour; hh++) {
      merged.add(hh);
    }

    setSaving(true);
    const res = await updateSingleCarCutConfig({
      examSiteId: pd.exam_site_id,
      carId: selectedFormCar.id,
      updates: [{ date: dateISO, blockedHours: Array.from(merged).sort((a, b) => a - b) }],
    });
    setSaving(false);
    if (res.success) {
      setFormOpen(false);
      loadDayData();
    } else {
      alert("Lỗi khi cắt giờ tập: " + res.error);
    }
  };

  const selectedFormCar = useMemo(
    () => allCars.find((c) => c.id === form.exam_car_id) || null,
    [allCars, form.exam_car_id]
  );

  const registrantList = form.registrant_type === "teacher" ? teachers : agents;
  const registrantOptions = registrantList.map((p) => ({ value: String(p.id), label: p.name, sublabel: p.sub }));

  const handleSave = async () => {
    if (!form.registrant_key) {
      alert("Vui lòng chọn giáo viên/đầu mối!");
      return;
    }
    if (form.end_hour <= form.start_hour) {
      alert("Giờ kết thúc phải sau giờ bắt đầu!");
      return;
    }
    const person = registrantList.find((p) => p.id === Number(form.registrant_key));
    if (!person) return;

    setSaving(true);
    const res = await addCarPracticeSchedule({
      registrant_type: form.registrant_type,
      registrant_id: person.id,
      registrant_name: person.name,
      practice_date: dateISO,
      start_hour: form.start_hour,
      duration_hours: form.end_hour - form.start_hour,
      exam_car_id: form.exam_car_id,
    });
    setSaving(false);
    if (res.success) {
      setFormOpen(false);
      loadDayData();
    } else {
      alert("Lỗi đăng ký: " + res.error);
    }
  };

  const handleStatus = async (id: number, status: "Đã tập" | "Đã hủy" | "Đã đăng ký") => {
    setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)));
    setDetailItem((prev) => (prev && prev.id === id ? { ...prev, status } : prev));
    const res = await updateCarPracticeStatus(id, status);
    if (!res.success) {
      alert("Lỗi cập nhật trạng thái: " + res.error);
      loadDayData();
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Xóa lượt đăng ký này?")) return;
    const res = await deleteCarPracticeSchedule(id);
    if (res.success) {
      setDetailItem(null);
      loadDayData();
    } else {
      alert("Lỗi xóa: " + res.error);
    }
  };

  // Thống kê nhanh cho ngày đang xem
  const dayStats = useMemo(() => {
    const openSiteIds = new Set(practiceDays.map((pd) => pd.exam_site_id));
    let activeBookings = 0;
    let doneBookings = 0;
    let cancelledBookings = 0;
    let totalBookedHours = 0;

    for (const s of schedules) {
      if (s.exam_site_id == null || !openSiteIds.has(s.exam_site_id)) continue;
      if (s.status === "Đã hủy") {
        cancelledBookings += 1;
      } else {
        activeBookings += 1;
        totalBookedHours += s.duration_hours;
        if (s.status === "Đã tập") doneBookings += 1;
      }
    }
    return { activeBookings, doneBookings, cancelledBookings, totalBookedHours };
  }, [schedules, practiceDays]);

  // Danh sách các hạng xe đang mở trong ngày để tạo nút lọc nhanh
  const openHangsToday = useMemo(() => {
    const list: ExamCar[] = [];
    for (const pd of practiceDays) {
      list.push(...filterCarsForPracticeDay(carsBySite.get(pd.exam_site_id) || [], pd.allowed_car_ids));
    }
    return groupCarsByHang(list);
  }, [practiceDays, carsBySite]);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      {/* PHẦN 1: HEADER & THANH CÔNG CỤ ĐƯỢC PHÂN NHÓM RÕ RÀNG */}
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 space-y-4">
        {/* Hàng trên: Tiêu đề + Cụm danh mục cấu hình (Đầu mối / Xe / Sân) + Thao tác chính */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <Car className="w-5 h-5" />
              </div>
              <span>Lịch đăng ký Xe &amp; Sân thi</span>
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 pl-0 sm:pl-2 sm:border-l border-slate-200">
              <DauMoiManagerDialog onUpdate={loadMasterData} />
              <ExamCarsManagerDialog onUpdate={loadMasterData} />
              <ExamSitesManagerDialog onUpdate={loadMasterData} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Cụm Xuất báo cáo */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => handleQuickExport("excel")}
                disabled={practiceDays.length === 0 || exportingType !== null}
                title="Xuất Excel bảng lưới tập xe và thu tiền"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 transition-colors cursor-pointer"
              >
                {exportingType === "excel" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                )}
                <span>Excel</span>
              </button>
              <div className="w-px h-4 bg-slate-200" />
              <button
                type="button"
                onClick={() => handleQuickExport("pdf")}
                disabled={practiceDays.length === 0 || exportingType !== null}
                title="Xuất PDF lịch tập và thu tiền"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-40 transition-colors cursor-pointer"
              >
                {exportingType === "pdf" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-rose-600" />
                )}
                <span>PDF</span>
              </button>
            </div>

            <Button
              variant="outline"
              onClick={() => setTelegramOpen(true)}
              title="Cấu hình gửi thông báo người đăng ký tập xe qua Telegram"
              className="text-sky-700 bg-white hover:bg-sky-50 border-sky-200 shadow-2xs whitespace-nowrap shrink-0 rounded-lg"
            >
              <Send className="w-4 h-4 shrink-0 text-sky-600" />
              <span>Telegram</span>
              {telegramActive && (
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Đang bật thông báo Telegram" />
              )}
            </Button>

            <Button
              variant="outline"
              onClick={() => setShareOpen(true)}
              className="text-slate-700 bg-white hover:bg-slate-50 border-slate-200 shadow-2xs whitespace-nowrap shrink-0 rounded-lg"
            >
              <Share2 className="w-4 h-4 shrink-0 text-sky-600" />
              <span>Chia sẻ lịch</span>
            </Button>

            <Button
              variant="outline"
              onClick={() => setDayManagerOpen(true)}
              className="text-indigo-700 bg-indigo-50/80 hover:bg-indigo-100 border-indigo-200 shadow-2xs whitespace-nowrap shrink-0 rounded-lg font-bold"
            >
              <Wallet className="w-4 h-4 shrink-0 text-indigo-600" />
              <span>Quản lý &amp; Thu tiền</span>
              {dayStats.activeBookings > 0 && (
                <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-md bg-indigo-600 text-white leading-none">
                  {dayStats.activeBookings}
                </span>
              )}
            </Button>

            <Button onClick={openCreateDaysDialog} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs">
              <Plus className="w-4 h-4 shrink-0" />
              <span>Tạo ngày tập xe</span>
            </Button>
          </div>
        </div>

        {/* Hàng 2: Thanh điều hướng Ngày + Dải ngày đã mở + Thống kê nhanh trên 1 dải hài hòa */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() =>
                  setSelectedDate((d) => {
                    const nd = new Date(d);
                    nd.setDate(nd.getDate() - 1);
                    return nd;
                  })
                }
                className="p-1.5 hover:bg-white rounded-md text-slate-600 shrink-0 cursor-pointer transition-colors"
                title="Ngày trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="date"
                value={dateISO}
                onChange={(e) => e.target.value && setSelectedDate(new Date(e.target.value + "T00:00:00"))}
                className="px-2 py-1 bg-white border border-slate-200 rounded-md font-extrabold text-slate-900 text-sm"
              />
              <button
                type="button"
                onClick={() =>
                  setSelectedDate((d) => {
                    const nd = new Date(d);
                    nd.setDate(nd.getDate() + 1);
                    return nd;
                  })
                }
                className="p-1.5 hover:bg-white rounded-md text-slate-600 shrink-0 cursor-pointer transition-colors"
                title="Ngày tiếp theo"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(new Date())}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  isViewingToday
                    ? "bg-indigo-600 text-white"
                    : "text-indigo-600 hover:bg-indigo-50 bg-white border border-indigo-100"
                }`}
              >
                Hôm nay
              </button>
            </div>

            <div className="text-sm font-extrabold text-slate-800">{formatDateDisplayFull(selectedDate)}</div>
          </div>

          {allOpenedDates.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-400 mr-0.5">Ngày mở tập:</span>
              {allOpenedDates.slice(0, 10).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDate(new Date(d + "T00:00:00"))}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                    d === dateISO
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-200"
                  }`}
                >
                  {formatDateShortVN(d)}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Hàng 3: Thanh Chọn Sân (nếu >= 2 sân), Tìm kiếm, Lọc Hạng xe & Chú thích trạng thái */}
        {practiceDays.length > 0 && (
          <div className="space-y-2.5 pt-0.5">
            {practiceDays.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-slate-500 mr-1">Chọn sân thi:</span>
                <button
                  type="button"
                  onClick={() => setAdminSiteFilter(0)}
                  className={`h-8 px-3 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                    adminSiteFilter === 0
                      ? "bg-slate-800 text-white border-slate-800 shadow-2xs"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Tất cả ({practiceDays.length} sân)
                </button>
                {practiceDays.map((pd) => (
                  <button
                    key={pd.id}
                    type="button"
                    onClick={() => setAdminSiteFilter(adminSiteFilter === pd.exam_site_id ? 0 : pd.exam_site_id)}
                    className={`h-8 px-3 rounded-lg text-xs font-bold border inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      adminSiteFilter === pd.exam_site_id
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-indigo-50"
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Sân {pd.ten_san}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              {/* Tìm nhanh xe / giáo viên */}
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  placeholder="Tìm số xe, biển số, tên GV..."
                  className="w-full h-9 pl-9 pr-7 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {adminSearch && (
                  <button
                    type="button"
                    onClick={() => setAdminSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Nút lọc theo hạng xe */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAdminHangFilter("")}
                  className={`h-8 px-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    !adminHangFilter
                      ? "bg-slate-800 text-white border-slate-800"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Tất cả hạng
                </button>
                {openHangsToday.map(([hang, list]) => (
                  <button
                    key={hang}
                    type="button"
                    onClick={() => setAdminHangFilter(adminHangFilter === hang ? "" : hang)}
                    className={`h-8 px-2.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      adminHangFilter === hang
                        ? hangBadgeColor(hang) + " ring-2 ring-offset-1 ring-slate-400"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    Hạng {hang} ({list.length})
                  </button>
                ))}
              </div>

              {dayStats.cancelledBookings > 0 && (
                <button
                  type="button"
                  onClick={() => setShowCancelledOnGrid((v) => !v)}
                  className={`h-8 px-2.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    showCancelledOnGrid
                      ? "bg-slate-700 text-white border-slate-700"
                      : "bg-white text-slate-500 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {showCancelledOnGrid ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>
                    {showCancelledOnGrid
                      ? `Ẩn ca đã hủy (${dayStats.cancelledBookings})`
                      : `Hiện ca đã hủy (${dayStats.cancelledBookings})`}
                  </span>
                </button>
              )}
            </div>

            {/* Chú thích & Tóm tắt nhanh */}
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-semibold bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500 inline-block" />
                Đặt lịch: <strong>{dayStats.activeBookings} ca</strong> ({dayStats.totalBookedHours}H)
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold bg-emerald-50 text-emerald-800 px-2.5 py-1 rounded-lg border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Đã tập: <strong>{dayStats.doneBookings} ca</strong>
              </span>
            </div>
            </div>
          </div>
        )}
      </div>

      {/* PHẦN 2: BẢNG LƯỚI LỊCH TẬP XE TRỰC QUAN, DỄ NHÌN */}
      <div className="p-4 sm:p-5 space-y-6 bg-slate-100/60">
        {loading ? (
          <div className="text-center py-14 text-slate-400 font-medium bg-white rounded-xl border border-slate-200">
            Đang tải lịch tập xe...
          </div>
        ) : practiceDays.length === 0 ? (
          <div className="text-center py-14 text-slate-400 font-medium space-y-3 border-2 border-dashed border-slate-200 rounded-xl bg-white">
            <p>Chưa có sân thi nào được mở cho ngày này.</p>
            <Button onClick={openCreateDaysDialog} variant="outline" size="sm" className="bg-white">
              <Plus className="w-4 h-4" />
              <span>Tạo ngày tập xe (Chọn sân, nhiều ngày &amp; xe)</span>
            </Button>
          </div>
        ) : (
          practiceDays
            .filter((pd) => adminSiteFilter === 0 || pd.exam_site_id === adminSiteFilter)
            .map((pd) => {
            const rawSiteCars = carsBySite.get(pd.exam_site_id) || [];
            const openSiteCars = filterCarsForPracticeDay(rawSiteCars, pd.allowed_car_ids);
            const cutCars = rawSiteCars.filter((c) => !openSiteCars.some((sc) => sc.id === c.id));

            // Áp dụng bộ lọc hạng & từ khóa tìm kiếm trên bảng Admin
            const q = adminSearch.trim().toLowerCase();
            const siteCars = openSiteCars.filter((car) => {
              if (adminHangFilter && (car.hang_xe || "Khác") !== adminHangFilter) return false;
              if (!q) return true;
              const soMatch = (car.so_xe || "").toLowerCase().includes(q) || `số ${car.so_xe || ""}`.toLowerCase().includes(q);
              const bienMatch = (car.bien_so || "").toLowerCase().includes(q);
              const bookingMatch = getCarSchedules(car.id).some(
                (b) => (showCancelledOnGrid || b.status !== "Đã hủy") && b.registrant_name.toLowerCase().includes(q)
              );
              return soMatch || bienMatch || bookingMatch;
            });

            const hours = Array.from({ length: pd.end_hour - pd.start_hour }, (_, i) => pd.start_hour + i);
            const sessionSegments = buildDaySessionSegments(hours);
            const leftColWidth = 172;
            const hourColMin = 78;
            const gridTemplate = `${leftColWidth}px repeat(${hours.length}, minmax(${hourColMin}px, 1fr))`;

            return (
              <div key={pd.id} className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                {/* Thanh tiêu đề Sân thi */}
                <div className="bg-slate-800 text-white px-4 py-3 font-bold text-sm flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <MapPin className="w-4 h-4 text-sky-400 shrink-0" />
                    <span className="tracking-wide">SÂN THI {pd.ten_san.toUpperCase()}</span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-700 text-slate-200 font-semibold text-xs">
                      {pd.start_hour}:00 - {pd.end_hour}:00 · {openSiteCars.length}/{rawSiteCars.length} xe mở
                    </span>
                    {cutCars.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-semibold">
                        <Ban className="w-3 h-3" />
                        Đã cắt {cutCars.length} xe:{" "}
                        {cutCars.map((c) => (c.so_xe ? `Số ${c.so_xe}` : c.bien_so)).join(", ")}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openSiteCarsQuick(pd)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-indigo-600 text-white text-xs font-semibold transition-colors cursor-pointer"
                      title="Bật/tắt nhanh danh sách xe của sân này theo ngày"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Điều chỉnh xe sân</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveDay(pd.id)}
                      title="Bỏ sân thi này khỏi ngày"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {rawSiteCars.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    Sân này chưa có xe thi nào — bấm &ldquo;Quản lý Xe thi&rdquo; ở trên để gán xe cho sân.
                  </div>
                ) : openSiteCars.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500 space-y-2">
                    <p>Toàn bộ xe của sân này đã tạm cắt trong ngày đang chọn.</p>
                    <Button size="sm" variant="outline" onClick={() => openSiteCarsQuick(pd)}>
                      <SlidersHorizontal className="w-4 h-4" />
                      <span>Mở lại xe tập</span>
                    </Button>
                  </div>
                ) : siteCars.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    Không có xe nào khớp với bộ lọc đang chọn.
                  </div>
                ) : (
                  <div className="overflow-x-auto overflow-y-hidden">
                    <div style={{ minWidth: `${leftColWidth + hours.length * hourColMin}px` }}>
                      {/* Tầng Header 1: Chia dải Buổi Sáng / Buổi Chiều / Buổi Tối để mắt dễ dóng cột */}
                      <div className="grid border-b border-slate-200 bg-slate-50" style={{ gridTemplateColumns: gridTemplate }}>
                        <div className="sticky left-0 z-20 px-3 py-1.5 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider flex items-center border-r border-slate-300 bg-slate-100 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)]">
                          Khung buổi
                        </div>
                        {sessionSegments.map((seg, idx) => (
                          <div
                            key={`${seg.key}-${idx}`}
                            style={{ gridColumn: `span ${seg.count} / span ${seg.count}` }}
                            className={`px-2 py-1 text-[11px] font-extrabold uppercase tracking-wider text-center border-l ${
                              idx > 0 ? "border-l-2 border-l-slate-300" : "border-l-slate-200"
                            } ${seg.style}`}
                          >
                            {seg.label}
                          </div>
                        ))}
                      </div>

                      {/* Tầng Header 2: Các cột giờ chi tiết + Đánh dấu giờ hiện tại */}
                      <div className="grid border-b-2 border-slate-200 bg-slate-100/90" style={{ gridTemplateColumns: gridTemplate }}>
                        <div className="sticky left-0 z-20 px-3 py-2 text-xs font-extrabold text-slate-700 uppercase flex items-center justify-between border-r border-slate-300 bg-slate-100 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]">
                          <span>Xe sát hạch</span>
                          <span className="text-[10px] font-semibold text-slate-400 normal-case">Trống</span>
                        </div>
                        {hours.map((h) => {
                          const isCurrentHour = isViewingToday && h === nowHour;
                          const isSessionBoundary = (h === 12 || h === 17) && h !== pd.start_hour;
                          const padH = String(h).padStart(2, "0");
                          const padNext = String(h + 1).padStart(2, "0");
                          return (
                            <div
                              key={h}
                              className={`px-1 py-2 text-center flex flex-col items-center justify-center ${
                                isSessionBoundary ? "border-l-2 border-l-slate-300" : "border-l border-slate-200"
                              } ${
                                isCurrentHour
                                  ? "bg-amber-100/90 text-amber-950 ring-1 ring-inset ring-amber-300"
                                  : "text-slate-700"
                              }`}
                            >
                              <span className="text-xs font-extrabold leading-none">{padH}:00</span>
                              <span className={`text-[10px] mt-0.5 leading-none ${isCurrentHour ? "text-amber-700 font-bold" : "text-slate-400"}`}>
                                {isCurrentHour ? "Hiện tại" : `→ ${padNext}:00`}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Các nhóm Hạng xe & Từng dòng xe */}
                      {groupCarsByHang(siteCars).map(([hangXe, carsInHang]) => (
                        <div key={hangXe}>
                          {/* Thanh phân nhóm Hạng xe nổi bật bằng nhãn màu */}
                          <div className="sticky left-0 px-3 py-1.5 bg-slate-50/95 border-b border-t border-slate-200 flex items-center gap-2">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-extrabold border ${hangBadgeColor(
                                hangXe
                              )}`}
                            >
                              Hạng {hangXe}
                            </span>
                            <span className="text-xs font-semibold text-slate-400">{carsInHang.length} xe</span>
                          </div>

                          {carsInHang.map((car, carIdx) => {
                            const carBookings = getCarSchedules(car.id);
                            const carBlockedHours = new Set<number>(
                              (pd.blocked_car_hours?.[String(car.id)] || []).filter(
                                (hh) => hh >= pd.start_hour && hh < pd.end_hour
                              )
                            );

                            // Tính số giờ còn trống của xe trong ngày (trừ cả giờ đã đặt lẫn giờ bị cắt)
                            const unavailableHourSet = new Set<number>(carBlockedHours);
                            for (const b of carBookings) {
                              if (b.status === "Đã hủy") continue;
                              for (let hh = b.start_hour; hh < b.start_hour + b.duration_hours; hh++) {
                                if (hh >= pd.start_hour && hh < pd.end_hour) unavailableHourSet.add(hh);
                              }
                            }
                            const freeHours = Math.max(0, hours.length - unavailableHourSet.size);

                            const cells: React.ReactNode[] = [];
                            let h = pd.start_hour;

                            while (h < pd.end_hour) {
                              const activeBooking = carBookings.find(
                                (b) => b.status !== "Đã hủy" && b.start_hour <= h && h < b.start_hour + b.duration_hours
                              );
                              const cancelledBooking =
                                !activeBooking && showCancelledOnGrid
                                  ? carBookings.find((b) => b.status === "Đã hủy" && b.start_hour === h)
                                  : undefined;
                              const booking = activeBooking || cancelledBooking;

                              const isSessionBoundary = (h === 12 || h === 17) && h !== pd.start_hour;
                              const isCurrentHour = isViewingToday && h === nowHour;

                              if (booking) {
                                const bookingEnd = booking.start_hour + booking.duration_hours;
                                const span = Math.max(1, Math.min(bookingEnd - h, pd.end_hour - h));
                                const isCancelled = booking.status === "Đã hủy";
                                const isDone = booking.status === "Đã tập";
                                const isMatchedSearch =
                                  Boolean(q) && booking.registrant_name.toLowerCase().includes(q);

                                const cardColor = isCancelled
                                  ? "bg-slate-100 text-slate-400 border-slate-200 border-l-slate-400 line-through"
                                  : isDone
                                  ? "bg-emerald-50/95 text-emerald-950 border-emerald-200 border-l-emerald-600 hover:bg-emerald-100/80"
                                  : cardColorForRegistrant(getRegistrantUniqueKey(booking));

                                const displayName =
                                  span >= 2 ? booking.registrant_name : abbreviateRegistrantName(booking.registrant_name);
                                const padS = String(booking.start_hour).padStart(2, "0");
                                const padE = String(bookingEnd).padStart(2, "0");
                                const sourceBadge =
                                  booking.registrant_type === "agent"
                                    ? "ĐM"
                                    : booking.registrant_id <= 0
                                    ? "Link"
                                    : null;

                                cells.push(
                                  <div
                                    key={h}
                                    style={{ gridColumn: `span ${span} / span ${span}` }}
                                    className={`p-[3px] min-h-[62px] flex ${
                                      isSessionBoundary ? "border-l-2 border-l-slate-300/90" : "border-l border-slate-200/80"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setDetailItem(booking)}
                                      title={`${booking.registrant_name} • ${padS}:00 - ${padE}:00 (${booking.duration_hours}H) • ${booking.status}`}
                                      className={`w-full rounded-lg border border-l-4 px-2 py-1.5 text-left flex flex-col justify-between shadow-2xs transition-all cursor-pointer overflow-hidden ${cardColor} ${
                                        isMatchedSearch ? "ring-2 ring-indigo-600" : ""
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-1 w-full">
                                        <span className="text-xs font-extrabold leading-tight break-words line-clamp-2">
                                          {displayName}
                                        </span>
                                        {isDone && (
                                          <span
                                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold shrink-0 leading-none"
                                            title="Đã hoàn thành tập"
                                          >
                                            ✓{span >= 2 ? " Đã tập" : ""}
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex items-center justify-between gap-1 mt-1 w-full">
                                        <span className="text-[10px] font-bold opacity-80 truncate">
                                          {span >= 2 ? `${padS}:00-${padE}:00 · ${span}H` : `${span}H`}
                                        </span>
                                        {sourceBadge && !isCancelled && (
                                          <span className="text-[9px] font-bold px-1 rounded bg-black/5 opacity-75 shrink-0">
                                            {sourceBadge}
                                          </span>
                                        )}
                                      </div>
                                    </button>
                                  </div>
                                );
                                h += span;
                              } else if (carBlockedHours.has(h)) {
                                // Gộp các giờ bị cắt liên tiếp thành 1 khối "Đã cắt giờ" rõ ràng, bấm vào để mở lại ngay
                                let blockSpan = 1;
                                while (
                                  h + blockSpan < pd.end_hour &&
                                  carBlockedHours.has(h + blockSpan) &&
                                  !carBookings.some(
                                    (b) =>
                                      b.status !== "Đã hủy" &&
                                      b.start_hour <= h + blockSpan &&
                                      h + blockSpan < b.start_hour + b.duration_hours
                                  )
                                ) {
                                  blockSpan += 1;
                                }
                                const bStart = h;
                                const bEnd = h + blockSpan;

                                cells.push(
                                  <div
                                    key={h}
                                    style={{ gridColumn: `span ${blockSpan} / span ${blockSpan}` }}
                                    className={`p-[3px] min-h-[62px] flex ${
                                      isSessionBoundary ? "border-l-2 border-l-slate-300/90" : "border-l border-slate-200/80"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => openQuickCarCut(pd, car, "hours")}
                                      title={`Khung giờ ${bStart}:00 - ${bEnd}:00 đang bị cắt/khóa — bấm để mở lại hoặc chỉnh sửa`}
                                      className="w-full rounded-lg border border-dashed border-rose-300 bg-rose-50/60 hover:bg-rose-100/70 text-rose-700 px-2 py-1.5 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer"
                                    >
                                      <span className="inline-flex items-center gap-1 text-[11px] font-bold">
                                        <Lock className="w-3 h-3 shrink-0" />
                                        <span>{blockSpan >= 2 ? "Đã cắt giờ" : "Khóa"}</span>
                                      </span>
                                      <span className="text-[10px] font-semibold opacity-80">
                                        {bStart}H-{bEnd}H
                                      </span>
                                    </button>
                                  </div>
                                );
                                h += blockSpan;
                              } else {
                                const hourForThisCell = h;
                                cells.push(
                                  <button
                                    key={h}
                                    type="button"
                                    onClick={() => openForm(car.id, hourForThisCell, pd)}
                                    className={`group/cell min-h-[62px] flex flex-col items-center justify-center transition-colors cursor-pointer ${
                                      isSessionBoundary ? "border-l-2 border-l-slate-300/90" : "border-l border-slate-200/75"
                                    } ${
                                      isCurrentHour ? "bg-amber-50/35 hover:bg-indigo-50/90" : "hover:bg-indigo-50/80"
                                    }`}
                                    title={`Đăng ký hoặc cắt giờ Xe ${car.so_xe || car.bien_so} (${hourForThisCell}:00 - ${hourForThisCell + 1}:00)`}
                                  >
                                    <span className="opacity-0 group-hover/cell:opacity-100 transition-opacity inline-flex flex-col items-center text-indigo-600">
                                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                      <span className="text-[10px] font-extrabold leading-none">
                                        {hourForThisCell}H-{hourForThisCell + 1}H
                                      </span>
                                    </span>
                                  </button>
                                );
                                h += 1;
                              }
                            }

                            const isEvenRow = carIdx % 2 === 1;

                            return (
                              <div
                                key={car.id}
                                className={`grid border-b border-slate-200/80 group transition-colors ${
                                  isEvenRow ? "bg-slate-50/45 hover:bg-indigo-50/25" : "bg-white hover:bg-indigo-50/25"
                                }`}
                                style={{ gridTemplateColumns: gridTemplate }}
                              >
                                {/* Cột thông tin Xe cố định bên trái — Số xe luôn nằm trên 1 dòng không bị gãy chữ */}
                                <div className="sticky left-0 z-10 px-2.5 py-2 border-r border-slate-300 bg-white group-hover:bg-indigo-50/40 transition-colors flex flex-col justify-center gap-1 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]">
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-800 text-white text-xs font-extrabold leading-tight whitespace-nowrap shrink-0">
                                      {car.so_xe ? `Số ${car.so_xe}` : "Xe"}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border whitespace-nowrap shrink-0 ${
                                        freeHours === 0
                                          ? "bg-rose-50 text-rose-600 border-rose-200"
                                          : freeHours <= 3
                                          ? "bg-amber-50 text-amber-700 border-amber-200"
                                          : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      }`}
                                      title={`Xe còn trống ${freeHours}/${hours.length} giờ trong ngày`}
                                    >
                                      {freeHours === 0 ? "Kín" : `${freeHours}h`}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[11px] font-semibold text-slate-600 truncate">
                                      {car.bien_so}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => openQuickCarCut(pd, car, "hours")}
                                      title="Cắt khung giờ lẻ hoặc cắt nguyên xe theo ngày"
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-[10px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                                    >
                                      <Lock className="w-2.5 h-2.5 shrink-0" />
                                      <span>Cắt</span>
                                    </button>
                                  </div>
                                </div>

                                {cells}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 1. Dialog: Tạo lịch ngày tập mới (Wizard 3 bước) */}
      <PracticeDaySetupDialog
        open={setupOpen}
        onOpenChange={setSetupOpen}
        mode="create"
        initialDateISO={dateISO}
        initialSiteId={practiceDays[0]?.exam_site_id ?? allSites[0]?.id ?? null}
        allSites={allSites}
        allCars={allCars}
        onSaved={() => {
          loadDayData();
          loadOpenedDatesList();
        }}
      />

      {/* 1b. Dialog gọn đẹp: Cắt khung giờ lẻ / Cắt nguyên xe cho 1 xe cụ thể */}
      <QuickCarCutDialog
        open={quickCarCutState.open}
        onOpenChange={(o) => setQuickCarCutState((s) => ({ ...s, open: o }))}
        car={quickCarCutState.car}
        siteId={quickCarCutState.siteId}
        siteName={quickCarCutState.siteName}
        startHour={quickCarCutState.startHour}
        endHour={quickCarCutState.endHour}
        currentDateISO={dateISO}
        initialTab={quickCarCutState.initialTab}
        onSaved={() => {
          loadDayData();
          loadOpenedDatesList();
        }}
      />

      {/* 1c. Dialog gọn đẹp: Điều chỉnh nhanh danh sách xe của 1 sân */}
      <SiteCarsQuickDialog
        open={siteCarsQuickState.open}
        onOpenChange={(o) => setSiteCarsQuickState((s) => ({ ...s, open: o }))}
        siteId={siteCarsQuickState.siteId}
        siteName={siteCarsQuickState.siteName}
        currentDateISO={dateISO}
        siteCars={carsBySite.get(siteCarsQuickState.siteId) || []}
        onOpenCarHourCut={(car) => {
          setQuickCarCutState({
            open: true,
            car,
            siteId: siteCarsQuickState.siteId,
            siteName: siteCarsQuickState.siteName,
            startHour: siteCarsQuickState.startHour,
            endHour: siteCarsQuickState.endHour,
            initialTab: "hours",
          });
        }}
        onSaved={() => {
          loadDayData();
          loadOpenedDatesList();
        }}
      />

      {/* 2. Dialog: Đăng ký ca tập xe — Giao diện chuẩn đồng nhất & nút chọn giờ nhanh */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-lg p-0 rounded-xl border border-slate-200 shadow-2xl">
          <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 rounded-t-xl">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <DialogTitle className="text-lg font-bold text-slate-800">Đăng ký ca tập xe</DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    {formatDateDisplayFull(selectedDate)}
                    {selectedFormCar
                      ? ` · ${selectedFormCar.so_xe ? `Xe số ${selectedFormCar.so_xe} (` : ""}${selectedFormCar.bien_so} - Hạng ${selectedFormCar.hang_xe}${selectedFormCar.so_xe ? ")" : ""}`
                      : ""}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
          </div>

          <div className="p-6 space-y-4 bg-white">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Đối tượng đăng ký</label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, registrant_type: "teacher", registrant_key: "" }))}
                  className={`h-10 rounded-lg border font-semibold text-sm transition-all cursor-pointer ${
                    form.registrant_type === "teacher"
                      ? "bg-indigo-50 border-indigo-600 text-indigo-700 shadow-xs"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  Giáo viên
                </button>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, registrant_type: "agent", registrant_key: "" }))}
                  className={`h-10 rounded-lg border font-semibold text-sm transition-all cursor-pointer ${
                    form.registrant_type === "agent"
                      ? "bg-indigo-50 border-indigo-600 text-indigo-700 shadow-xs"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  Đầu mối
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                {form.registrant_type === "teacher" ? "Chọn giáo viên" : "Chọn đầu mối"} <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                options={registrantOptions}
                value={form.registrant_key}
                onChange={(v) => setForm((f) => ({ ...f, registrant_key: v }))}
                placeholder={form.registrant_type === "teacher" ? "-- Chọn giáo viên --" : "-- Chọn đầu mối --"}
                searchPlaceholder="Tìm theo tên hoặc SĐT..."
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Thời lượng ca tập</label>
                <span className="text-xs font-extrabold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200">
                  {form.start_hour}:00 → {form.end_hour}:00 ({form.end_hour - form.start_hour} giờ)
                </span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                {Array.from(
                  { length: Math.max(1, Math.min(10, form.max_end_hour - form.start_hour)) },
                  (_, i) => form.start_hour + 1 + i
                ).map((h) => {
                  const dur = h - form.start_hour;
                  const active = form.end_hour === h;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, end_hour: h }))}
                      className={`py-2 px-2 rounded-lg border text-center transition-all cursor-pointer ${
                        active
                          ? "bg-indigo-600 text-white border-indigo-600 font-bold shadow-xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300 font-semibold"
                      }`}
                    >
                      <div className="text-xs">{dur} giờ</div>
                      <div className={`text-[10px] ${active ? "text-indigo-100" : "text-slate-400"}`}>đến {h}H</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 rounded-b-xl flex flex-wrap items-center justify-between gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={handleQuickBlockFromForm}
              disabled={saving}
              className="text-rose-700 border-rose-200 bg-white hover:bg-rose-50 text-xs font-semibold"
              title="Khóa / cắt khung giờ đang chọn để không nhận đăng ký"
            >
              <Lock className="w-3.5 h-3.5 text-rose-600" />
              <span>Cắt giờ này ({form.start_hour}H-{form.end_hour}H)</span>
            </Button>
            <div className="flex items-center gap-2 ml-auto">
              <Button variant="outline" onClick={() => setFormOpen(false)}>
                Hủy
              </Button>
              <Button onClick={handleSave} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                {saving ? "Đang lưu..." : "Xác nhận đăng ký"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 3. Dialog: Chi tiết lượt đăng ký — Giao diện chuẩn đồng nhất */}
      <Dialog open={!!detailItem} onOpenChange={(o) => !o && setDetailItem(null)}>
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
          {detailItem && (
            <>
              <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
                <DialogHeader>
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                      <User className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <DialogTitle className="text-lg font-bold text-slate-800 break-words">
                        {detailItem.registrant_name}
                      </DialogTitle>
                      <DialogDescription className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                        <span>
                          {detailItem.registrant_type === "agent"
                            ? "Đầu mối"
                            : detailItem.registrant_id > 0
                            ? "Giáo viên"
                            : "Giáo viên (Đăng ký qua link chia sẻ)"}
                        </span>
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>
              </div>

              <div className="p-6 bg-white space-y-4">
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                      <Clock className="w-4 h-4 text-slate-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Khung giờ tập</div>
                      <div className="text-sm font-bold text-slate-800">
                        {detailItem.start_hour}:00 - {detailItem.start_hour + detailItem.duration_hours}:00
                        <span className="text-slate-500 font-medium"> ({detailItem.duration_hours} giờ)</span>
                      </div>
                    </div>
                    <span className={`inline-flex px-2.5 py-1 rounded-lg text-xs font-bold border shrink-0 ${STATUS_STYLES[detailItem.status]}`}>
                      {detailItem.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                      <Car className="w-4 h-4 text-slate-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Xe thi</div>
                      <div className="text-sm font-semibold text-slate-800">
                        {detailItem.so_xe ? `Số xe ${detailItem.so_xe} · ` : ""}
                        {detailItem.bien_so || "—"} <span className="text-slate-500 font-normal">(Hạng {detailItem.hang_xe || "—"})</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4 text-slate-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Sân thi</div>
                      <div className="text-sm font-semibold text-slate-800">{detailItem.ten_san || "—"}</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex flex-wrap items-center gap-2">
                {detailItem.status !== "Đã tập" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleStatus(detailItem.id, "Đã tập")}
                    className="text-emerald-700 border-emerald-200 bg-white hover:bg-emerald-50"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Đã tập
                  </Button>
                )}
                {detailItem.status !== "Đã hủy" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleStatus(detailItem.id, "Đã hủy")}
                    className="text-amber-700 border-amber-200 bg-white hover:bg-amber-50"
                  >
                    <XCircle className="w-4 h-4" /> Hủy ca
                  </Button>
                )}
                {detailItem.status !== "Đã đăng ký" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleStatus(detailItem.id, "Đã đăng ký")}
                    className="text-indigo-700 border-indigo-200 bg-white hover:bg-indigo-50"
                  >
                    <RotateCcw className="w-4 h-4" /> Khôi phục
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleDelete(detailItem.id)}
                  className="text-rose-600 border-rose-200 bg-white hover:bg-rose-50 ml-auto"
                >
                  <Trash2 className="w-4 h-4" /> Xóa
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog: Quản lý ngày tập & Thu tiền */}
      <PracticeDayManagerDialog
        open={dayManagerOpen}
        onOpenChange={setDayManagerOpen}
        dateISO={dateISO}
        dateDisplay={formatDateDisplayFull(selectedDate)}
        schedules={schedules}
        practiceDays={practiceDays}
        allCars={allCars}
      />

      {/* Dialog: Chia sẻ lịch rút gọn */}
      <ShareScheduleDialog open={shareOpen} onOpenChange={setShareOpen} />

      {/* Dialog: Cấu hình thông báo Telegram */}
      <TelegramNotifyDialog
        open={telegramOpen}
        onOpenChange={setTelegramOpen}
        onSaved={(isActive) => setTelegramActive(isActive)}
      />
    </div>
  );
}

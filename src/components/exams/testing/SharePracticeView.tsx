"use client";

import React, { useEffect, useMemo, useState } from "react";
import { getCarPracticeSchedules, addCarPracticeSchedule, CarPracticeSchedule } from "@/actions/testing/car-practice.actions";
import { getPracticeDays, getAllPracticeDays, PracticeDay } from "@/actions/testing/practice-days.actions";
import { getExamCars, ExamCar } from "@/actions/testing/exam-resources.actions";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import {
  Car,
  ChevronLeft,
  ChevronRight,
  MapPin,
  User,
  Clock,
  CalendarCheck,
  Search,
  X,
  CheckCircle2,
  Pencil,
  Sparkles,
  LayoutGrid,
  Table2,
  Filter,
  Lock,
} from "lucide-react";
import {
  STATUS_STYLES,
  groupCarsByHang,
  colorForRegistrant,
  getRegistrantUniqueKey,
  abbreviateRegistrantName,
  formatDateISO,
  formatDateDisplayFull,
  formatDateShortVN,
  filterCarsForPracticeDay,
  hangBadgeColor,
} from "./practice-grid-utils";

const TEACHER_NAME_STORAGE_KEY = "dp_share_teacher_name_v1";
const TEACHER_SITE_STORAGE_KEY = "dp_share_preferred_site_v1";

function normalizeNameCompare(name?: string | null) {
  return (name || "").trim().replace(/\s+/g, " ").toLowerCase();
}

export default function SharePracticeView() {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [practiceDays, setPracticeDays] = useState<PracticeDay[]>([]);
  const [allOpenedDates, setAllOpenedDates] = useState<string[]>([]);
  const [schedules, setSchedules] = useState<CarPracticeSchedule[]>([]);
  const [allCars, setAllCars] = useState<ExamCar[]>([]);
  const [loading, setLoading] = useState(true);

  // Ghi nhớ tên giáo viên trên thiết bị (localStorage) để lần sau không cần nhập lại
  const [savedTeacherName, setSavedTeacherName] = useState("");
  const [editingSavedName, setEditingSavedName] = useState(false);
  const [tempSavedName, setTempSavedName] = useState("");

  // Bộ lọc Sân tập (khi mở >= 2 sân cùng ngày, cho phép GV chọn sân tập rõ ràng)
  const [selectedSiteId, setSelectedSiteId] = useState<number>(0);

  // Bộ lọc & tìm kiếm xe tối ưu cho điện thoại / máy tính bảng
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedHangGlobal, setSelectedHangGlobal] = useState("");
  const [selectedCarIdFilter, setSelectedCarIdFilter] = useState<number>(0);
  const [onlyAvailableCars, setOnlyAvailableCars] = useState(false);
  const [onlyMyBookings, setOnlyMyBookings] = useState(false);
  const [viewMode, setViewMode] = useState<"cards" | "timeline">("cards");

  // Dialog đăng ký khung giờ
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [registrantName, setRegistrantName] = useState("");
  const [editingNameInModal, setEditingNameInModal] = useState(false);
  const [bookingSuccessToast, setBookingSuccessToast] = useState<string | null>(null);
  const [form, setForm] = useState({
    exam_car_id: 0,
    start_hour: 0,
    end_hour: 0,
    max_end_hour: 24,
  });

  const [detailItem, setDetailItem] = useState<CarPracticeSchedule | null>(null);

  const dateISO = formatDateISO(selectedDate);

  // Đọc tên giáo viên đã lưu trên thiết bị ngay khi mở trang
  useEffect(() => {
    try {
      const stored = localStorage.getItem(TEACHER_NAME_STORAGE_KEY);
      if (stored && stored.trim()) {
        setSavedTeacherName(stored.trim());
      }
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
  }, []);

  const persistTeacherName = (name: string) => {
    const clean = name.trim().replace(/\s+/g, " ");
    setSavedTeacherName(clean);
    try {
      if (clean) {
        localStorage.setItem(TEACHER_NAME_STORAGE_KEY, clean);
      } else {
        localStorage.removeItem(TEACHER_NAME_STORAGE_KEY);
      }
    } catch {
      // Ignore storage error
    }
  };

  const loadMasterData = async () => {
    const [resCars, resAllDays] = await Promise.all([getExamCars(), getAllPracticeDays()]);
    if (resCars.success) setAllCars(resCars.data || []);
    if (resAllDays.success) {
      const todayISO = formatDateISO(new Date());
      const uniqueDates = Array.from(new Set((resAllDays.data || []).map((d) => d.practice_date))).sort();
      const upcomingOrRecent = uniqueDates.filter((d) => d >= todayISO);
      const list = upcomingOrRecent.length > 0 ? upcomingOrRecent : uniqueDates.slice(-6);
      setAllOpenedDates(list);
      // Nếu hôm nay không mở lịch nhưng có ngày sắp tới mở lịch, tự động nhảy tới ngày mở gần nhất
      if (list.length > 0 && !list.includes(todayISO) && uniqueDates.length > 0 && !uniqueDates.includes(todayISO)) {
        setSelectedDate(new Date(list[0] + "T00:00:00"));
      }
    }
  };

  const loadDayData = async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    const [resDays, resSchedules] = await Promise.all([getPracticeDays(dateISO), getCarPracticeSchedules(dateISO)]);
    if (resDays.success) setPracticeDays(resDays.data || []);
    if (resSchedules.success) setSchedules(resSchedules.data || []);
    if (!opts?.silent) setLoading(false);
  };

  useEffect(() => {
    loadMasterData();
  }, []);

  useEffect(() => {
    setSelectedCarIdFilter(0);
    loadDayData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateISO]);

  // Tự động làm mới ngầm mỗi 8 giây
  useEffect(() => {
    const interval = setInterval(() => {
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
          (a.so_xe || "").localeCompare(b.so_xe || "", "vi", { numeric: true }) || a.bien_so.localeCompare(b.bien_so, "vi")
      );
    }
    return map;
  }, [allCars]);

  // Khi danh sách sân mở của ngày thay đổi: nếu có >= 2 sân, tự động chọn sân giáo viên hay tập nhất (hoặc sân đầu tiên)
  useEffect(() => {
    if (practiceDays.length <= 1) {
      setSelectedSiteId(practiceDays[0]?.exam_site_id || 0);
      return;
    }
    let storedSite = 0;
    try {
      storedSite = Number(localStorage.getItem(TEACHER_SITE_STORAGE_KEY) || "0");
    } catch {
      storedSite = 0;
    }
    if (selectedSiteId === -1) return; // Giáo viên chủ động bấm "Xem tất cả sân"
    if (selectedSiteId > 0 && practiceDays.some((p) => p.exam_site_id === selectedSiteId)) {
      return;
    }
    if (storedSite > 0 && practiceDays.some((p) => p.exam_site_id === storedSite)) {
      setSelectedSiteId(storedSite);
    } else {
      setSelectedSiteId(practiceDays[0].exam_site_id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [practiceDays]);

  const handleSelectSite = (siteId: number) => {
    setSelectedSiteId(siteId);
    setSelectedCarIdFilter(0);
    if (siteId > 0) {
      try {
        localStorage.setItem(TEACHER_SITE_STORAGE_KEY, String(siteId));
      } catch {
        // Ignore
      }
    }
  };

  // Các sân đang hiển thị theo lựa chọn của giáo viên (-1 = Xem tất cả sân)
  const visiblePracticeDays = useMemo(() => {
    if (practiceDays.length <= 1 || selectedSiteId === -1 || selectedSiteId === 0) return practiceDays;
    return practiceDays.filter((p) => p.exam_site_id === selectedSiteId);
  }, [practiceDays, selectedSiteId]);

  // Toàn bộ các xe thực sự đang mở tập (của sân đang chọn)
  const allOpenDayCars = useMemo(() => {
    const list: ExamCar[] = [];
    for (const pd of visiblePracticeDays) {
      const siteCars = filterCarsForPracticeDay(carsBySite.get(pd.exam_site_id) || [], pd.allowed_car_ids);
      list.push(...siteCars);
    }
    return list;
  }, [visiblePracticeDays, carsBySite]);

  const availableHangsToday = useMemo(() => {
    return groupCarsByHang(allOpenDayCars);
  }, [allOpenDayCars]);

  const getCarSchedules = (carId: number) =>
    schedules.filter((s) => s.exam_car_id === carId).sort((a, b) => a.start_hour - b.start_hour);

  // Số ca của chính giáo viên đang dùng thiết bị này trong ngày
  const normalizedSavedName = normalizeNameCompare(savedTeacherName);
  const myBookingsToday = useMemo(() => {
    if (!normalizedSavedName) return [];
    const openSiteIds = new Set(practiceDays.map((p) => p.exam_site_id));
    return schedules.filter(
      (s) =>
        s.status !== "Đã hủy" &&
        s.exam_site_id != null &&
        openSiteIds.has(s.exam_site_id) &&
        normalizeNameCompare(s.registrant_name) === normalizedSavedName
    );
  }, [schedules, practiceDays, normalizedSavedName]);

  const selectedFormCar = useMemo(
    () => allCars.find((c) => c.id === form.exam_car_id) || null,
    [allCars, form.exam_car_id]
  );

  // Mở popup đặt giờ: tự động điền tên giáo viên đã nhớ trên thiết bị & giới hạn trước giờ bị cắt
  const openForm = (carId: number, hour: number, pd: PracticeDay) => {
    const nextBooking = schedules
      .filter((s) => s.exam_car_id === carId && s.status !== "Đã hủy" && s.start_hour > hour)
      .sort((a, b) => a.start_hour - b.start_hour)[0];
    const blockedHrs = pd.blocked_car_hours?.[String(carId)] || [];
    const nextBlocked = blockedHrs.filter((bh) => bh > hour).sort((a, b) => a - b)[0];

    let allowedMax = pd.end_hour;
    if (nextBooking) allowedMax = Math.min(allowedMax, nextBooking.start_hour);
    if (nextBlocked !== undefined) allowedMax = Math.min(allowedMax, nextBlocked);

    setRegistrantName(savedTeacherName);
    setEditingNameInModal(!savedTeacherName);
    setForm({
      exam_car_id: carId,
      start_hour: hour,
      end_hour: Math.min(hour + 1, allowedMax),
      max_end_hour: allowedMax,
    });
    setFormOpen(true);
  };

  const handleSave = async () => {
    const name = registrantName.trim().replace(/\s+/g, " ");
    if (!name) {
      alert("Vui lòng nhập họ tên giáo viên trước khi đăng ký!");
      setEditingNameInModal(true);
      return;
    }
    if (form.end_hour <= form.start_hour) {
      alert("Giờ kết thúc phải sau giờ bắt đầu!");
      return;
    }

    setSaving(true);
    const res = await addCarPracticeSchedule({
      registrant_type: "teacher",
      registrant_id: -1,
      registrant_name: name,
      practice_date: dateISO,
      start_hour: form.start_hour,
      duration_hours: form.end_hour - form.start_hour,
      exam_car_id: form.exam_car_id,
    });
    setSaving(false);

    if (res.success) {
      persistTeacherName(name);
      setFormOpen(false);
      const carLabel = selectedFormCar?.so_xe ? `Xe ${selectedFormCar.so_xe}` : selectedFormCar?.bien_so || "xe";
      setBookingSuccessToast(`Đã đăng ký ${carLabel} (${form.start_hour}H-${form.end_hour}H) cho ${name}!`);
      setTimeout(() => setBookingSuccessToast(null), 3500);
      loadDayData({ silent: true });
    } else {
      alert("Lỗi đăng ký: " + res.error);
      loadDayData({ silent: true });
    }
  };

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    Boolean(selectedHangGlobal) ||
    selectedCarIdFilter > 0 ||
    onlyAvailableCars ||
    onlyMyBookings;

  const clearAllFilters = () => {
    setSearchQuery("");
    setSelectedHangGlobal("");
    setSelectedCarIdFilter(0);
    setOnlyAvailableCars(false);
    setOnlyMyBookings(false);
  };

  // Kiểm tra 1 xe có khớp tìm kiếm & bộ lọc hay không
  const filterCarList = (cars: ExamCar[], pd: PracticeDay) => {
    const q = searchQuery.trim().toLowerCase();
    const hoursCount = Math.max(0, pd.end_hour - pd.start_hour);

    return cars.filter((car) => {
      if (selectedHangGlobal && (car.hang_xe || "Khác") !== selectedHangGlobal) return false;
      if (selectedCarIdFilter > 0 && car.id !== selectedCarIdFilter) return false;

      const carBookings = getCarSchedules(car.id).filter((b) => b.status !== "Đã hủy");

      if (onlyAvailableCars) {
        const bookedSet = new Set<number>(
          (pd.blocked_car_hours?.[String(car.id)] || []).filter((hh) => hh >= pd.start_hour && hh < pd.end_hour)
        );
        for (const b of carBookings) {
          for (let hh = b.start_hour; hh < b.start_hour + b.duration_hours; hh++) {
            if (hh >= pd.start_hour && hh < pd.end_hour) bookedSet.add(hh);
          }
        }
        if (hoursCount - bookedSet.size <= 0) return false;
      }

      if (onlyMyBookings && normalizedSavedName) {
        const hasMine = carBookings.some((b) => normalizeNameCompare(b.registrant_name) === normalizedSavedName);
        if (!hasMine) return false;
      }

      if (q) {
        const soXeMatch = (car.so_xe || "").toLowerCase().includes(q) || `xe ${car.so_xe || ""}`.toLowerCase().includes(q);
        const bienSoMatch = (car.bien_so || "").toLowerCase().includes(q);
        const hangMatch = (car.hang_xe || "").toLowerCase().includes(q);
        const teacherMatch = carBookings.some((b) => b.registrant_name.toLowerCase().includes(q));
        if (!soXeMatch && !bienSoMatch && !hangMatch && !teacherMatch) return false;
      }

      return true;
    });
  };

  const maxDurationOptions = Math.max(1, Math.min(8, form.max_end_hour - form.start_hour));

  return (
    <div className="min-h-screen bg-slate-100/80 pb-10">
      {/* Thông báo nổi khi đặt ca thành công */}
      {bookingSuccessToast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-2.5 text-sm font-bold animate-in fade-in slide-in-from-bottom-3">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{bookingSuccessToast}</span>
        </div>
      )}

      {/* Thanh Header gọn gàng + Ghi nhớ tên giáo viên trên thiết bị */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-6xl mx-auto px-3 sm:px-5 py-2.5 space-y-2.5">
          {/* Hàng 1: Tiêu đề + Thẻ tên giáo viên đã ghi nhớ */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-sky-50 text-sky-600 border border-sky-100 shrink-0">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                  Đăng ký lịch tập xe sát hạch
                </h1>
              </div>
            </div>

            {/* Thẻ nhận diện tên giáo viên trên thiết bị */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto justify-between sm:justify-end">
              {editingSavedName ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    persistTeacherName(tempSavedName);
                    setEditingSavedName(false);
                  }}
                  className="flex items-center gap-1.5 w-full sm:w-auto"
                >
                  <input
                    autoFocus
                    value={tempSavedName}
                    onChange={(e) => setTempSavedName(e.target.value)}
                    placeholder="Nhập tên của bạn..."
                    className="h-9 flex-1 sm:w-44 border border-indigo-300 rounded-lg px-2.5 text-xs font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <Button type="submit" size="sm" className="h-9 px-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs">
                    Lưu tên
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setEditingSavedName(false)}
                    className="h-9 px-2 text-xs"
                  >
                    Hủy
                  </Button>
                </form>
              ) : savedTeacherName ? (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-bold">
                    <User className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span className="max-w-[150px] truncate">{savedTeacherName}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setTempSavedName(savedTeacherName);
                        setEditingSavedName(true);
                      }}
                      className="ml-0.5 p-0.5 rounded hover:bg-indigo-100 text-indigo-600 cursor-pointer"
                      title="Đổi tên giáo viên trên máy này"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                  {myBookingsToday.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOnlyMyBookings((v) => !v)}
                      className={`px-2.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                        onlyMyBookings
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                      }`}
                    >
                      Ca của tôi ({myBookingsToday.length})
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTempSavedName("");
                    setEditingSavedName(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Lưu tên 1 lần để đặt nhanh</span>
                </button>
              )}
            </div>
          </div>

          {/* Hàng 2: Điều hướng ngày lớn dễ chạm + Dải ngày mở tập cuộn ngang */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() =>
                  setSelectedDate((d) => {
                    const nd = new Date(d);
                    nd.setDate(nd.getDate() - 1);
                    return nd;
                  })
                }
                className="h-10 w-10 flex items-center justify-center bg-slate-50 hover:bg-slate-100 active:bg-slate-200 rounded-xl border border-slate-200 text-slate-700 shrink-0 cursor-pointer"
                aria-label="Ngày trước"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="flex-1 sm:w-40 min-w-[138px]">
                <DateInput
                  value={dateISO}
                  onChange={(e) =>
                    e.target.value &&
                    setSelectedDate(new Date(e.target.value + "T00:00:00"))
                  }
                  className="h-10 rounded-xl font-bold text-slate-900 text-sm bg-slate-50"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setSelectedDate((d) => {
                    const nd = new Date(d);
                    nd.setDate(nd.getDate() + 1);
                    return nd;
                  })
                }
                className="h-10 w-10 flex items-center justify-center bg-slate-50 hover:bg-slate-100 active:bg-slate-200 rounded-xl border border-slate-200 text-slate-700 shrink-0 cursor-pointer"
                aria-label="Ngày tiếp theo"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(new Date())}
                className="h-10 px-3 rounded-xl text-xs sm:text-sm font-bold text-sky-700 hover:bg-sky-50 border border-sky-200 bg-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                Hôm nay
              </button>
            </div>

            {allOpenedDates.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap shrink-0">Ngày mở:</span>
                {allOpenedDates.slice(0, 10).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedDate(new Date(d + "T00:00:00"))}
                    className={`h-8 px-2.5 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      d === dateISO
                        ? "bg-sky-600 text-white border-sky-600 shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-sky-50 hover:border-sky-300"
                    }`}
                  >
                    {formatDateShortVN(d)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Nội dung chính tối ưu cho Điện thoại & Máy tính bảng */}
      <div className="max-w-6xl mx-auto px-3 sm:px-5 pt-3 space-y-3.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="text-xs sm:text-sm font-bold text-slate-700">{formatDateDisplayFull(selectedDate)}</div>
          <div className="hidden md:flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === "cards" ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Dạng thẻ chạm
            </button>
            <button
              type="button"
              onClick={() => setViewMode("timeline")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                viewMode === "timeline" ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" /> Bảng ngang
            </button>
          </div>
        </div>

        {/* Thanh CHỌN SÂN TẬP nổi bật khi ngày đó mở từ 2 sân thi trở lên */}
        {practiceDays.length > 1 && (
          <div className="bg-white rounded-2xl border border-sky-200 shadow-xs p-3 space-y-2">
            <div className="text-xs font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-sky-600 shrink-0" />
              <span>Chọn sân tập xe ({practiceDays.length} sân đang mở):</span>
            </div>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
              {practiceDays.map((pd) => {
                const countCars = filterCarsForPracticeDay(
                  carsBySite.get(pd.exam_site_id) || [],
                  pd.allowed_car_ids
                ).length;
                const isSelected = selectedSiteId === pd.exam_site_id;
                return (
                  <button
                    key={pd.id}
                    type="button"
                    onClick={() => handleSelectSite(pd.exam_site_id)}
                    className={`py-2.5 px-3.5 rounded-xl border text-left sm:text-center transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 ${
                      isSelected
                        ? "bg-sky-600 text-white border-sky-600 shadow-xs font-extrabold"
                        : "bg-slate-50 text-slate-800 border-slate-200 hover:bg-sky-50 hover:border-sky-300 font-bold"
                    }`}
                  >
                    <span className="text-sm truncate">Sân {pd.ten_san}</span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full w-fit ${
                        isSelected ? "bg-white/20 text-white" : "bg-white text-slate-500 border border-slate-200"
                      }`}
                    >
                      {countCars} xe · {pd.start_hour}H-{pd.end_hour}H
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handleSelectSite(-1)}
                className={`py-2.5 px-3.5 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center ${
                  selectedSiteId === -1
                    ? "bg-slate-800 text-white border-slate-800 shadow-xs"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                Xem cả {practiceDays.length} sân
              </button>
            </div>
          </div>
        )}

        {/* Thanh Tìm kiếm xe & Bộ lọc nhanh (Hạng xe, Số xe, Chỉ xe trống) */}
        {allOpenDayCars.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              {/* Ô tìm kiếm theo số xe / biển số / tên giáo viên */}
              <div className="sm:col-span-6 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm số xe (vd: 02), biển số hoặc tên GV..."
                  className="w-full h-10 pl-9 pr-8 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Chọn nhanh 1 xe cụ thể */}
              <div className="sm:col-span-4 relative">
                <select
                  value={selectedCarIdFilter}
                  onChange={(e) => setSelectedCarIdFilter(Number(e.target.value))}
                  className="w-full h-10 px-3 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value={0}>Tất cả xe ({allOpenDayCars.length} xe)</option>
                  {allOpenDayCars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.so_xe ? `Xe số ${c.so_xe}` : c.bien_so} — {c.bien_so} (Hạng {c.hang_xe})
                    </option>
                  ))}
                </select>
              </div>

              {/* Nút lọc chỉ xe còn trống */}
              <div className="sm:col-span-2 flex items-center">
                <button
                  type="button"
                  onClick={() => setOnlyAvailableCars((v) => !v)}
                  className={`w-full h-10 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    onlyAvailableCars
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Filter className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Còn giờ trống</span>
                </button>
              </div>
            </div>

            {/* Hàng chọn nhanh Hạng xe (cuộn ngang mượt trên điện thoại) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedHangGlobal("")}
                className={`h-9 px-3.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  !selectedHangGlobal
                    ? "bg-slate-800 text-white border-slate-800 shadow-xs"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                Tất cả hạng ({allOpenDayCars.length})
              </button>
              {availableHangsToday.map(([hangXe, carsInHang]) => (
                <button
                  key={hangXe}
                  type="button"
                  onClick={() => setSelectedHangGlobal(selectedHangGlobal === hangXe ? "" : hangXe)}
                  className={`h-9 px-3.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    selectedHangGlobal === hangXe
                      ? hangBadgeColor(hangXe) + " ring-2 ring-offset-1 ring-slate-400"
                      : hangBadgeColor(hangXe) + " opacity-75 hover:opacity-100"
                  }`}
                >
                  Hạng {hangXe} ({carsInHang.length})
                </button>
              ))}
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="h-9 px-3 rounded-xl text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 hover:bg-rose-100 whitespace-nowrap shrink-0 ml-auto cursor-pointer"
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>
          </div>
        )}

        {/* Danh sách sân & xe */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 font-medium">
            Đang tải lịch tập xe...
          </div>
        ) : practiceDays.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
            <div className="text-slate-500 font-semibold">Chưa có sân thi nào mở lịch tập cho ngày này.</div>
            {allOpenedDates.length > 0 && (
              <div className="text-xs text-slate-400">
                Hãy chạm vào các nút <strong>Ngày mở</strong> phía trên để chuyển tới ngày có lịch tập.
              </div>
            )}
          </div>
        ) : (
          visiblePracticeDays.map((pd) => {
            const allSiteOpenCars = filterCarsForPracticeDay(carsBySite.get(pd.exam_site_id) || [], pd.allowed_car_ids);
            const filteredSiteCars = filterCarList(allSiteOpenCars, pd);
            const hours = Array.from({ length: pd.end_hour - pd.start_hour }, (_, i) => pd.start_hour + i);
            const visibleGroups = groupCarsByHang(filteredSiteCars);
            const gridTemplate = `100px repeat(${hours.length}, minmax(66px, 1fr))`;

            return (
              <div key={pd.id} className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="bg-slate-800 text-white px-4 py-3 font-bold text-sm flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <MapPin className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>SÂN THI {pd.ten_san}</span>
                    <span className="text-slate-300 font-normal text-xs">
                      ({pd.start_hour}H-{pd.end_hour}H · {filteredSiteCars.length}/{allSiteOpenCars.length} xe)
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-sky-300">Chạm ô giờ trống để đặt lịch</span>
                </div>

                {allSiteOpenCars.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">Sân này hiện không có xe nào mở tập trong ngày.</div>
                ) : filteredSiteCars.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <p className="text-sm text-slate-500">Không có xe nào khớp với điều kiện lọc / tìm kiếm.</p>
                    <Button size="sm" variant="outline" onClick={clearAllFilters}>
                      Hiện lại tất cả xe
                    </Button>
                  </div>
                ) : viewMode === "timeline" ? (
                  /* Chế độ Bảng ngang (rất tiện trên Máy tính bảng xoay ngang / iPad) */
                  <div className="overflow-x-auto overflow-y-hidden">
                    <div style={{ minWidth: `${100 + hours.length * 66}px` }}>
                      <div className="grid border-b border-slate-200 bg-slate-100" style={{ gridTemplateColumns: gridTemplate }}>
                        <div className="sticky left-0 z-20 px-2 py-2 text-[11px] font-bold text-slate-600 uppercase text-center flex items-center justify-center border-r border-slate-300 bg-slate-100">
                          Số xe
                        </div>
                        {hours.map((h) => (
                          <div key={h} className="px-1 py-2 text-[11px] font-bold text-slate-600 text-center border-l border-slate-200">
                            {h}H-{h + 1}H
                          </div>
                        ))}
                      </div>

                      {visibleGroups.map(([hangXe, carsInHang]) => (
                        <div key={hangXe}>
                          <div className="px-3 py-1.5 text-[11px] font-bold text-slate-600 uppercase tracking-wider bg-slate-50 border-b border-t border-slate-200">
                            Hạng {hangXe}
                          </div>
                          {carsInHang.map((car) => {
                            const carBookings = getCarSchedules(car.id);
                            const carBlockedSet = new Set<number>(pd.blocked_car_hours?.[String(car.id)] || []);
                            const cells: React.ReactNode[] = [];
                            let h = pd.start_hour;
                            while (h < pd.end_hour) {
                              const activeBooking = carBookings.find(
                                (b) => b.status !== "Đã hủy" && b.start_hour <= h && h < b.start_hour + b.duration_hours
                              );
                              const cancelledBooking = !activeBooking
                                ? carBookings.find((b) => b.status === "Đã hủy" && b.start_hour === h)
                                : undefined;
                              const booking = activeBooking || cancelledBooking;

                              if (booking) {
                                const bookingEnd = booking.start_hour + booking.duration_hours;
                                const span = Math.max(1, Math.min(bookingEnd - h, pd.end_hour - h));
                                const isCancelled = booking.status === "Đã hủy";
                                const isMine =
                                  !isCancelled &&
                                  Boolean(normalizedSavedName) &&
                                  normalizeNameCompare(booking.registrant_name) === normalizedSavedName;
                                const colorClass = isCancelled
                                  ? STATUS_STYLES["Đã hủy"]
                                  : colorForRegistrant(getRegistrantUniqueKey(booking));
                                cells.push(
                                  <button
                                    key={h}
                                    type="button"
                                    onClick={() => setDetailItem(booking)}
                                    style={{ gridColumn: `span ${span} / span ${span}` }}
                                    className={`relative border-l border-white text-[11px] font-bold px-2 py-1.5 text-left leading-tight overflow-hidden cursor-pointer ${colorClass} ${
                                      isMine ? "ring-2 ring-inset ring-indigo-600" : ""
                                    }`}
                                  >
                                    <div className="truncate">{booking.registrant_name}</div>
                                    <div className="text-[10px] opacity-75">
                                      {span}H {isMine ? "• Của bạn" : ""}
                                    </div>
                                  </button>
                                );
                                h += span;
                              } else if (carBlockedSet.has(h)) {
                                cells.push(
                                  <div
                                    key={h}
                                    title="Khung giờ này đã tạm khóa"
                                    className="border-l border-slate-200 bg-slate-100/90 text-slate-400 min-h-[52px] flex items-center justify-center text-[10px] font-semibold cursor-not-allowed"
                                  >
                                    <Lock className="w-3 h-3" />
                                  </div>
                                );
                                h += 1;
                              } else {
                                const slotHour = h;
                                cells.push(
                                  <button
                                    key={h}
                                    type="button"
                                    onClick={() => openForm(car.id, slotHour, pd)}
                                    className="border-l border-slate-200 hover:bg-sky-50 active:bg-sky-100 transition-colors min-h-[52px] text-[10px] font-semibold text-slate-300 hover:text-sky-600 cursor-pointer"
                                  >
                                    +
                                  </button>
                                );
                                h += 1;
                              }
                            }
                            return (
                              <div key={car.id} className="grid border-b border-slate-100" style={{ gridTemplateColumns: gridTemplate }}>
                                <div className="sticky left-0 z-10 px-2 py-2 text-sm font-bold text-slate-800 text-center flex flex-col items-center justify-center border-r border-slate-300 bg-slate-50">
                                  <span className="whitespace-nowrap">{car.so_xe ? `Xe ${car.so_xe}` : "—"}</span>
                                  <span className="text-[10px] text-slate-500 font-normal whitespace-nowrap">{car.bien_so}</span>
                                </div>
                                {cells}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  /* Chế độ Thẻ (Cards) tối ưu chạm 1 ngón cho Điện thoại & Máy tính bảng (2 cột trên iPad/Tablet) */
                  <div className="p-3 sm:p-4 space-y-5">
                    {visibleGroups.map(([hangXe, carsInHang]) => (
                      <div key={hangXe} className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex px-3 py-1 rounded-full text-xs font-extrabold border ${hangBadgeColor(hangXe)}`}>
                            Hạng {hangXe} ({carsInHang.length} xe)
                          </span>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                          {carsInHang.map((car) => {
                            const carBookings = getCarSchedules(car.id);
                            const carBlockedSet = new Set<number>(
                              (pd.blocked_car_hours?.[String(car.id)] || []).filter(
                                (hh) => hh >= pd.start_hour && hh < pd.end_hour
                              )
                            );
                            const unavailableSet = new Set<number>(carBlockedSet);
                            for (const b of carBookings) {
                              if (b.status === "Đã hủy") continue;
                              for (let hh = b.start_hour; hh < b.start_hour + b.duration_hours; hh++) {
                                if (hh >= pd.start_hour && hh < pd.end_hour) unavailableSet.add(hh);
                              }
                            }
                            const freeHours = Math.max(0, hours.length - unavailableSet.size);

                            return (
                              <div
                                key={car.id}
                                className="bg-slate-50/90 rounded-2xl border border-slate-200 p-3 shadow-2xs flex flex-col gap-2.5"
                              >
                                <div className="flex items-center justify-between gap-2 px-0.5">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-slate-800 text-white font-extrabold text-xs sm:text-sm whitespace-nowrap shrink-0">
                                      Xe {car.so_xe || "—"}
                                    </span>
                                    <span className="text-xs sm:text-sm font-semibold text-slate-600 truncate">
                                      {car.bien_so}
                                    </span>
                                  </div>
                                  <span
                                    className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border shrink-0 whitespace-nowrap ${
                                      freeHours === 0
                                        ? "bg-rose-50 text-rose-600 border-rose-200"
                                        : freeHours <= 3
                                        ? "bg-amber-50 text-amber-700 border-amber-200"
                                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    }`}
                                  >
                                    {freeHours === 0 ? "Đã kín lịch" : `Trống ${freeHours} giờ`}
                                  </span>
                                </div>

                                <div
                                  className="grid gap-1.5"
                                  style={{ gridTemplateColumns: "repeat(auto-fill, minmax(74px, 1fr))" }}
                                >
                                  {hours.map((h) => {
                                    const booking =
                                      carBookings.find(
                                        (b) => b.status !== "Đã hủy" && b.start_hour <= h && h < b.start_hour + b.duration_hours
                                      ) ||
                                      carBookings.find((b) => b.start_hour <= h && h < b.start_hour + b.duration_hours);

                                    if (booking) {
                                      const isCancelled = booking.status === "Đã hủy";
                                      const isMine =
                                        !isCancelled &&
                                        Boolean(normalizedSavedName) &&
                                        normalizeNameCompare(booking.registrant_name) === normalizedSavedName;
                                      const colorClass = isCancelled
                                        ? STATUS_STYLES["Đã hủy"]
                                        : colorForRegistrant(getRegistrantUniqueKey(booking));

                                      return (
                                        <button
                                          key={h}
                                          type="button"
                                          onClick={() => setDetailItem(booking)}
                                          title={`${booking.registrant_name} • ${h}:00-${h + 1}:00 • ${booking.status}`}
                                          className={`min-h-[50px] w-full rounded-xl px-2 py-1.5 flex flex-col items-start justify-center text-left leading-tight active:scale-[0.98] transition-all border overflow-hidden cursor-pointer ${colorClass} ${
                                            isCancelled ? "line-through" : ""
                                          } ${isMine ? "ring-2 ring-indigo-600 shadow-xs" : ""}`}
                                        >
                                          <div className="flex items-center justify-between w-full gap-1">
                                            <span className="text-[10px] font-semibold opacity-75">
                                              {h}H-{h + 1}H
                                            </span>
                                            {isMine && (
                                              <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" title="Ca của bạn" />
                                            )}
                                          </div>
                                          <div className="text-xs font-extrabold truncate w-full mt-0.5">
                                            {abbreviateRegistrantName(booking.registrant_name)}
                                          </div>
                                        </button>
                                      );
                                    }

                                    if (carBlockedSet.has(h)) {
                                      return (
                                        <div
                                          key={h}
                                          title="Khung giờ này đang tạm khóa"
                                          className="min-h-[50px] w-full rounded-xl px-2 py-1.5 flex flex-col items-center justify-center border border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed"
                                        >
                                          <span className="text-xs font-bold">{h}H-{h + 1}H</span>
                                          <span className="text-[10px] inline-flex items-center gap-0.5 font-semibold">
                                            <Lock className="w-2.5 h-2.5" /> Khóa
                                          </span>
                                        </div>
                                      );
                                    }

                                    return (
                                      <button
                                        key={h}
                                        type="button"
                                        onClick={() => openForm(car.id, h, pd)}
                                        className="min-h-[50px] w-full rounded-xl px-2 py-1.5 flex flex-col items-center justify-center border border-dashed border-slate-300 text-slate-600 bg-white hover:border-sky-500 hover:text-sky-700 hover:bg-sky-50 active:scale-[0.97] active:bg-sky-100 transition-all cursor-pointer"
                                      >
                                        <span className="text-xs font-bold">{h}H-{h + 1}H</span>
                                        <span className="text-[10px] text-sky-600 font-semibold">+ Đặt</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Dialog: Đăng ký khung giờ — Tự nhận tên đã lưu trên thiết bị & Chọn nhanh số giờ chỉ bằng 1 chạm */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl border border-slate-200 shadow-2xl">
          <div className="bg-slate-50 border-b border-slate-200 px-5 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-sky-50 text-sky-600 border border-sky-100 shrink-0">
                  <Car className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <DialogTitle className="text-base sm:text-lg font-extrabold text-slate-900">
                    {selectedFormCar
                      ? `Đăng ký Xe ${selectedFormCar.so_xe || ""} (${selectedFormCar.bien_so})`
                      : "Đăng ký khung giờ tập"}
                  </DialogTitle>
                  <DialogDescription className="text-xs font-medium text-slate-500 mt-0.5">
                    {formatDateDisplayFull(selectedDate)}
                    {selectedFormCar ? ` · Hạng ${selectedFormCar.hang_xe}` : ""}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
          </div>

          <div className="p-5 bg-white space-y-4">
            {/* Tên giáo viên: nếu đã lưu trên máy thì hiển thị thẻ xác nhận gọn gàng (không tự bật bàn phím che màn hình) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Giáo viên đăng ký <span className="text-rose-500">*</span>
                </label>
                {savedTeacherName && !editingNameInModal && (
                  <button
                    type="button"
                    onClick={() => setEditingNameInModal(true)}
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" /> Đổi tên khác
                  </button>
                )}
              </div>

              {savedTeacherName && !editingNameInModal ? (
                <div className="flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl bg-indigo-50/80 border border-indigo-200">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-indigo-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                      {registrantName.trim()[0]?.toUpperCase() || "G"}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-slate-900 truncate">{registrantName}</div>
                      <div className="text-[11px] text-indigo-700 font-medium">Đã tự động nhận tên trên thiết bị này</div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <input
                    autoFocus
                    value={registrantName}
                    onChange={(e) => setRegistrantName(e.target.value)}
                    placeholder="Nhập họ tên của bạn (chỉ cần nhập 1 lần)..."
                    className="w-full h-11 border border-slate-300 rounded-xl px-3.5 text-base font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <p className="text-[11px] text-slate-400">
                    Hệ thống sẽ tự ghi nhớ tên của bạn trên điện thoại/máy tính bảng này cho những lần đặt sau.
                  </p>
                </div>
              )}
            </div>

            {/* Chọn nhanh số giờ tập bằng nút bấm lớn (cực nhạy trên cảm ứng) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Chọn thời lượng tập</label>
                <span className="text-xs font-extrabold text-sky-700 bg-sky-50 px-2.5 py-0.5 rounded-full border border-sky-200">
                  {form.start_hour}:00 → {form.end_hour}:00 ({form.end_hour - form.start_hour} giờ)
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {Array.from({ length: maxDurationOptions }, (_, i) => i + 1).map((dur) => {
                  const targetEnd = form.start_hour + dur;
                  const isSelected = form.end_hour === targetEnd;
                  return (
                    <button
                      key={dur}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, end_hour: targetEnd }))}
                      className={`py-2.5 px-2 rounded-xl border text-center transition-all cursor-pointer ${
                        isSelected
                          ? "bg-sky-600 text-white border-sky-600 font-extrabold shadow-xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-sky-50 hover:border-sky-300 font-bold"
                      }`}
                    >
                      <div className="text-sm">{dur} giờ</div>
                      <div className={`text-[10px] ${isSelected ? "text-sky-100" : "text-slate-400"}`}>
                        đến {targetEnd}H
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border-t border-slate-200 px-5 py-3.5 flex items-center gap-2.5">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)} className="h-11 px-4 rounded-xl">
              Đóng
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="h-11 flex-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-sm shadow-sm"
            >
              {saving ? "Đang đăng ký..." : `Xác nhận đặt (${form.start_hour}H - ${form.end_hour}H)`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Chi tiết lượt đăng ký */}
      <Dialog open={!!detailItem} onOpenChange={(o) => !o && setDetailItem(null)}>
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl border border-slate-200 shadow-2xl">
          {detailItem && (
            <>
              <div className="bg-slate-50 border-b border-slate-200 px-5 py-4">
                <DialogHeader>
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                      <User className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <DialogTitle className="text-lg font-bold text-slate-800 break-words">
                        {detailItem.registrant_name}
                      </DialogTitle>
                      <DialogDescription className="text-xs text-slate-500 mt-0.5">
                        Thông tin ca tập xe đã đăng ký
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>
              </div>
              <div className="p-5 bg-white">
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                      <Clock className="w-4 h-4 text-slate-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Khung giờ</div>
                      <div className="text-sm font-bold text-slate-800">
                        {detailItem.start_hour}:00 - {detailItem.start_hour + detailItem.duration_hours}:00 (
                        {detailItem.duration_hours} giờ)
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
                        {detailItem.so_xe ? `Xe số ${detailItem.so_xe} · ` : ""}
                        {detailItem.bien_so || "—"} (Hạng {detailItem.hang_xe || "—"})
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="bg-slate-50 border-t border-slate-200 px-5 py-3.5 flex justify-end">
                <Button variant="outline" onClick={() => setDetailItem(null)} className="h-10 rounded-xl">
                  Đóng
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

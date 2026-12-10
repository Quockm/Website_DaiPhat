"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import {
  CalendarPlus,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  SlidersHorizontal,
  X,
  AlertTriangle,
  Ban,
} from "lucide-react";
import { ExamCar, ExamSite } from "@/actions/testing/exam-resources.actions";
import {
  getSitePracticeDays,
  upsertPracticeDaysBatch,
  PracticeDay,
  SiteDayBookingCount,
} from "@/actions/testing/practice-days.actions";
import {
  formatDateISO,
  formatDateShortVN,
  hangBadgeColor,
} from "./practice-grid-utils";

const CAL_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function addDaysISO(baseISO: string, offset: number): string {
  const [y, m, d] = baseISO.split("-").map(Number);
  const dt = new Date(y, m - 1, d + offset);
  return formatDateISO(dt);
}

function buildMonthGrid(year: number, monthIndex: number) {
  const firstDay = new Date(year, monthIndex, 1);
  // Chuyển Chủ nhật (0) -> 6, Thứ 2 (1) -> 0 ...
  const startWeekday = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<{ dateISO: string | null; dayNum: number | null }> = [];
  for (let i = 0; i < startWeekday; i++) {
    cells.push({ dateISO: null, dayNum: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ dateISO: iso, dayNum: d });
  }
  return cells;
}

export default function PracticeDaySetupDialog({
  open,
  onOpenChange,
  mode,
  initialDateISO,
  initialSiteId,
  focusCarId,
  allSites,
  allCars,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "manage-cars";
  initialDateISO: string;
  initialSiteId?: number | null;
  focusCarId?: number | null;
  allSites: ExamSite[];
  allCars: ExamCar[];
  onSaved: () => void;
}) {
  const [siteId, setSiteId] = useState<string>("");
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  // Map: dateISO -> Set of allowed car IDs
  const [dayCarMap, setDayCarMap] = useState<Record<string, number[]>>({});

  // Mini calendar state
  const [calYear, setCalYear] = useState<number>(() => Number(initialDateISO.split("-")[0]) || new Date().getFullYear());
  const [calMonth, setCalMonth] = useState<number>(() => (Number(initialDateISO.split("-")[1]) || new Date().getMonth() + 1) - 1);

  // Dữ liệu ngày đã mở của sân từ DB
  const [existingDays, setExistingDays] = useState<PracticeDay[]>([]);
  const [bookingCounts, setBookingCounts] = useState<SiteDayBookingCount[]>([]);
  const [loadingSiteDays, setLoadingSiteDays] = useState(false);
  const [saving, setSaving] = useState(false);

  // Bộ chọn nhanh khoảng ngày
  const [rangeStart, setRangeStart] = useState<string>(initialDateISO);
  const [rangeEnd, setRangeEnd] = useState<string>(addDaysISO(initialDateISO, 2));

  // Các xe thuộc sân đang chọn (đã sắp xếp theo số xe)
  const siteCars = useMemo(() => {
    const numId = Number(siteId);
    if (!numId) return [];
    return allCars
      .filter((c) => c.exam_site_id === numId)
      .sort(
        (a, b) =>
          (a.so_xe || "").localeCompare(b.so_xe || "", "vi", { numeric: true }) ||
          a.bien_so.localeCompare(b.bien_so, "vi")
      );
  }, [allCars, siteId]);

  const allSiteCarIds = useMemo(() => siteCars.map((c) => c.id), [siteCars]);

  const existingDayMap = useMemo(() => {
    const map = new Map<string, PracticeDay>();
    for (const d of existingDays) map.set(d.practice_date, d);
    return map;
  }, [existingDays]);

  const pendingBookingMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of bookingCounts) {
      if (b.pending_count > 0) {
        map.set(`${b.practice_date}_${b.exam_car_id}`, b.pending_count);
      }
    }
    return map;
  }, [bookingCounts]);

  // Khởi tạo khi mở popup
  useEffect(() => {
    if (!open) return;
    const [y, m] = initialDateISO.split("-").map(Number);
    if (y && m) {
      setCalYear(y);
      setCalMonth(m - 1);
    }
    setRangeStart(initialDateISO);
    setRangeEnd(addDaysISO(initialDateISO, 2));

    const resolvedSiteId =
      initialSiteId != null
        ? String(initialSiteId)
        : allSites.length === 1
        ? String(allSites[0].id)
        : allSites[0]
        ? String(allSites[0].id)
        : "";
    setSiteId(resolvedSiteId);
    if (mode === "create") {
      setSelectedDates([initialDateISO]);
    } else {
      setSelectedDates([]);
    }
  }, [open, mode, initialDateISO, initialSiteId, allSites]);

  // Khi đổi sân thi -> tải danh sách ngày đã mở của sân đó & đồng bộ danh sách xe mặc định
  useEffect(() => {
    if (!open) return;
    const numSite = Number(siteId);
    if (!numSite) {
      setExistingDays([]);
      setBookingCounts([]);
      setDayCarMap({});
      return;
    }

    let cancelled = false;
    const fetchSiteInfo = async () => {
      setLoadingSiteDays(true);
      const res = await getSitePracticeDays(numSite);
      if (cancelled) return;
      const fetchedDays = res.success ? res.data || [] : [];
      setExistingDays(fetchedDays);
      setBookingCounts(res.success ? res.bookingCounts || [] : []);

      const carsOfSite = allCars
        .filter((c) => c.exam_site_id === numSite)
        .map((c) => c.id);

      const exMap = new Map<string, PracticeDay>();
      for (const d of fetchedDays) exMap.set(d.practice_date, d);

      if (mode === "manage-cars") {
        // Tự động nạp các ngày đã mở từ ngày đang xem trở đi (hoặc tối đa 7 ngày gần nhất nếu xem ngày cũ)
        const fromCurrent = fetchedDays.filter((d) => d.practice_date >= initialDateISO).map((d) => d.practice_date);
        const datesToManage =
          fromCurrent.length > 0
            ? fromCurrent
            : fetchedDays.map((d) => d.practice_date).slice(-5);
        const finalDates = datesToManage.includes(initialDateISO)
          ? datesToManage
          : exMap.has(initialDateISO)
          ? [initialDateISO, ...datesToManage]
          : datesToManage;
        const sortedDates = Array.from(new Set(finalDates)).sort();
        setSelectedDates(sortedDates);

        const nextMap: Record<string, number[]> = {};
        for (const dt of sortedDates) {
          const ex = exMap.get(dt);
          nextMap[dt] = ex && ex.allowed_car_ids ? [...ex.allowed_car_ids] : [...carsOfSite];
        }
        setDayCarMap(nextMap);
      } else {
        setDayCarMap((prev) => {
          const nextMap: Record<string, number[]> = {};
          for (const dt of selectedDates) {
            const ex = exMap.get(dt);
            if (ex) {
              nextMap[dt] = ex.allowed_car_ids ? [...ex.allowed_car_ids] : [...carsOfSite];
            } else {
              nextMap[dt] = prev[dt] ? prev[dt].filter((id) => carsOfSite.includes(id)) : [...carsOfSite];
              if (nextMap[dt].length === 0 && !prev[dt]) nextMap[dt] = [...carsOfSite];
            }
          }
          return nextMap;
        });
      }
      setLoadingSiteDays(false);
    };

    fetchSiteInfo();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, siteId, mode]);

  // Đảm bảo mỗi ngày được thêm mới vào selectedDates đều có danh sách xe khởi tạo
  const ensureDatesInitialized = (newDates: string[]) => {
    const uniqueSorted = Array.from(new Set(newDates)).sort();
    setSelectedDates(uniqueSorted);
    setDayCarMap((prev) => {
      const next = { ...prev };
      for (const dt of uniqueSorted) {
        if (!next[dt]) {
          const ex = existingDayMap.get(dt);
          next[dt] = ex && ex.allowed_car_ids ? [...ex.allowed_car_ids] : [...allSiteCarIds];
        }
      }
      return next;
    });
  };

  const toggleDate = (iso: string) => {
    if (selectedDates.includes(iso)) {
      setSelectedDates((prev) => prev.filter((d) => d !== iso));
    } else {
      ensureDatesInitialized([...selectedDates, iso]);
    }
  };

  const selectConsecutiveDays = (count: number) => {
    const list: string[] = [];
    for (let i = 0; i < count; i++) {
      list.push(addDaysISO(initialDateISO, i));
    }
    ensureDatesInitialized(list);
  };

  const applyDateRange = () => {
    if (!rangeStart || !rangeEnd || rangeEnd < rangeStart) {
      alert("Khoảng ngày không hợp lệ (Từ ngày phải trước hoặc bằng Đến ngày)!");
      return;
    }
    const list: string[] = [];
    let cur = rangeStart;
    let guard = 0;
    while (cur <= rangeEnd && guard < 31) {
      list.push(cur);
      cur = addDaysISO(cur, 1);
      guard++;
    }
    ensureDatesInitialized([...selectedDates, ...list]);
  };

  // Bật / tắt 1 xe trên 1 ngày cụ thể
  const toggleCarOnDate = (dateISO: string, carId: number) => {
    setDayCarMap((prev) => {
      const cur = prev[dateISO] || [...allSiteCarIds];
      const nextList = cur.includes(carId) ? cur.filter((id) => id !== carId) : [...cur, carId];
      return { ...prev, [dateISO]: nextList };
    });
  };

  // Bật / tắt 1 xe trên TẤT CẢ các ngày đang chọn
  const toggleCarAcrossAllDates = (carId: number) => {
    const enabledEverywhere =
      selectedDates.length > 0 &&
      selectedDates.every((dt) => (dayCarMap[dt] || allSiteCarIds).includes(carId));
    setDayCarMap((prev) => {
      const next = { ...prev };
      for (const dt of selectedDates) {
        const cur = next[dt] || [...allSiteCarIds];
        next[dt] = enabledEverywhere
          ? cur.filter((id) => id !== carId)
          : cur.includes(carId)
          ? cur
          : [...cur, carId];
      }
      return next;
    });
  };

  const setAllCarsAllDates = (enable: boolean) => {
    setDayCarMap((prev) => {
      const next = { ...prev };
      for (const dt of selectedDates) {
        next[dt] = enable ? [...allSiteCarIds] : [];
      }
      return next;
    });
  };

  // Đếm số ca "Đã đăng ký" sẽ bị hủy tự động do cắt xe
  const affectedPendingBookingsCount = useMemo(() => {
    let total = 0;
    for (const dt of selectedDates) {
      const allowed = new Set(dayCarMap[dt] || allSiteCarIds);
      for (const car of siteCars) {
        if (!allowed.has(car.id)) {
          total += pendingBookingMap.get(`${dt}_${car.id}`) || 0;
        }
      }
    }
    return total;
  }, [selectedDates, dayCarMap, allSiteCarIds, siteCars, pendingBookingMap]);

  const focusCar = useMemo(
    () => (focusCarId ? siteCars.find((c) => c.id === focusCarId) || null : null),
    [focusCarId, siteCars]
  );

  const handleSave = async () => {
    if (!siteId) {
      alert("Vui lòng chọn sân thi!");
      return;
    }
    if (selectedDates.length === 0) {
      alert("Vui lòng chọn ít nhất 1 ngày tập xe!");
      return;
    }
    if (affectedPendingBookingsCount > 0) {
      const ok = confirm(
        `Có ${affectedPendingBookingsCount} ca đang ở trạng thái "Đã đăng ký" trên các xe bị cắt ra. Hệ thống sẽ tự động chuyển các ca này sang "Đã hủy". Bạn có chắc chắn lưu thay đổi?`
      );
      if (!ok) return;
    }

    setSaving(true);
    const res = await upsertPracticeDaysBatch({
      examSiteId: Number(siteId),
      dayCars: selectedDates.map((dt) => ({
        date: dt,
        allowedCarIds: dayCarMap[dt] ?? allSiteCarIds,
      })),
      cancelPendingForRemovedCars: true,
    });
    setSaving(false);

    if (res.success) {
      onOpenChange(false);
      onSaved();
    } else {
      alert("Lỗi khi lưu ngày tập xe: " + res.error);
    }
  };

  const monthCells = useMemo(() => buildMonthGrid(calYear, calMonth), [calYear, calMonth]);
  const selectedSiteObj = useMemo(
    () => allSites.find((s) => String(s.id) === siteId) || null,
    [allSites, siteId]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        {/* Header chuẩn đồng nhất */}
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                {mode === "create" ? <CalendarPlus className="w-5 h-5" /> : <SlidersHorizontal className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold text-slate-800">
                  {mode === "create"
                    ? "Tạo lịch ngày tập xe (Chọn sân, nhiều ngày & xe tập)"
                    : `Điều chỉnh / Cắt xe theo ngày${selectedSiteObj ? ` — Sân ${selectedSiteObj.ten_san}` : ""}`}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  {mode === "create"
                    ? "Chọn sân thi, tích chọn 1 hoặc nhiều ngày tập (ví dụ 3 ngày) và chọn danh sách xe được phép tập cho từng ngày."
                    : "Bỏ tích xe ở ngày nào để cắt/tạm ngưng xe đó khỏi ngày tương ứng (ví dụ cắt Xe 2 từ ngày thứ 2 và thứ 3)."}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        {/* Nội dung cuộn */}
        <div className="overflow-y-auto min-h-0 p-5 sm:p-6 bg-slate-50/40 space-y-5">
          {/* Bước 1: Chọn sân thi */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                1. Chọn sân thi sát hạch <span className="text-rose-500">*</span>
              </label>
              {selectedSiteObj && (
                <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 rounded-full">
                  Giờ mở sân: {selectedSiteObj.start_hour}:00 - {selectedSiteObj.end_hour}:00 · {siteCars.length} xe
                </span>
              )}
            </div>
            <select
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              className="w-full h-10 border border-slate-300 rounded-lg px-3 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">-- Chọn sân thi --</option>
              {allSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.ten_san} ({s.start_hour}:00 - {s.end_hour}:00)
                </option>
              ))}
            </select>
          </div>

          {/* Bước 2: Chọn các ngày tập xe */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  2. Chọn ngày tập xe ({selectedDates.length} ngày đang chọn)
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bấm trực tiếp vào các ngày trên lịch hoặc dùng nút chọn nhanh nhiều ngày liên tiếp.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => selectConsecutiveDays(1)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 cursor-pointer"
                >
                  1 ngày
                </button>
                <button
                  type="button"
                  onClick={() => selectConsecutiveDays(2)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 cursor-pointer"
                >
                  2 ngày
                </button>
                <button
                  type="button"
                  onClick={() => selectConsecutiveDays(3)}
                  className="px-2.5 py-1 rounded-lg text-xs font-bold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                >
                  3 ngày liên tiếp
                </button>
                <button
                  type="button"
                  onClick={() => selectConsecutiveDays(5)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 cursor-pointer"
                >
                  5 ngày
                </button>
                {existingDays.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      ensureDatesInitialized(
                        existingDays
                          .filter((d) => d.practice_date >= initialDateISO)
                          .map((d) => d.practice_date)
                      )
                    }
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                  >
                    Các ngày sân đã mở
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              {/* Lịch tháng mini để bấm chọn nhiều ngày */}
              <div className="md:col-span-6 border border-slate-200 rounded-xl p-3 bg-slate-50/50">
                <div className="flex items-center justify-between mb-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (calMonth === 0) {
                        setCalMonth(11);
                        setCalYear((y) => y - 1);
                      } else {
                        setCalMonth((m) => m - 1);
                      }
                    }}
                    className="p-1 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 text-slate-600 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    Tháng {calMonth + 1} / {calYear}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (calMonth === 11) {
                        setCalMonth(0);
                        setCalYear((y) => y + 1);
                      } else {
                        setCalMonth((m) => m + 1);
                      }
                    }}
                    className="p-1 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 text-slate-600 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center mb-1">
                  {CAL_HEADERS.map((h) => (
                    <div key={h} className="text-[10px] font-bold text-slate-400 py-0.5">
                      {h}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {monthCells.map((cell, idx) => {
                    if (!cell.dateISO || !cell.dayNum) {
                      return <div key={`empty-${idx}`} className="h-8" />;
                    }
                    const isSelected = selectedDates.includes(cell.dateISO);
                    const isOpenedInDb = existingDayMap.has(cell.dateISO);
                    return (
                      <button
                        key={cell.dateISO}
                        type="button"
                        onClick={() => toggleDate(cell.dateISO!)}
                        className={`relative h-8 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center ${
                          isSelected
                            ? "bg-indigo-600 text-white font-bold shadow-xs"
                            : isOpenedInDb
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                            : "bg-white text-slate-700 border border-slate-200/80 hover:border-indigo-300 hover:bg-indigo-50/50"
                        }`}
                        title={isOpenedInDb ? `${cell.dateISO} (Đã mở lịch sân này)` : cell.dateISO}
                      >
                        {cell.dayNum}
                        {isOpenedInDb && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full absolute bottom-1 ${
                              isSelected ? "bg-emerald-300" : "bg-emerald-500"
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-3 mt-2.5 pt-2 border-t border-slate-200/70 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600 inline-block" /> Đang chọn
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Đã mở trên hệ thống
                  </span>
                </div>
              </div>

              {/* Khoảng ngày + Danh sách thẻ ngày đã chọn */}
              <div className="md:col-span-6 space-y-3">
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                  <div className="text-[11px] font-bold text-slate-600 uppercase">Hoặc thêm nhanh theo khoảng ngày</div>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <div className="flex-1 min-w-[130px]">
                      <DateInput
                        value={rangeStart}
                        onChange={(e) => setRangeStart(e.target.value)}
                        className="h-9 text-xs font-semibold"
                      />
                    </div>
                    <span className="text-xs text-slate-400 font-bold">→</span>
                    <div className="flex-1 min-w-[130px]">
                      <DateInput
                        value={rangeEnd}
                        onChange={(e) => setRangeEnd(e.target.value)}
                        className="h-9 text-xs font-semibold"
                      />
                    </div>
                    <Button type="button" size="sm" variant="outline" onClick={applyDateRange} className="h-9 text-xs shrink-0">
                      Thêm khoảng
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">Các ngày đã chọn ({selectedDates.length}):</span>
                    {selectedDates.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedDates([])}
                        className="text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                      >
                        Xóa hết ngày chọn
                      </button>
                    )}
                  </div>
                  {selectedDates.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-slate-200 text-xs text-slate-400 text-center">
                      Chưa chọn ngày nào — hãy bấm chọn ngày ở lịch bên trái.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1">
                      {selectedDates.map((dt, index) => (
                        <span
                          key={dt}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold"
                        >
                          <span className="text-[10px] px-1 rounded bg-indigo-600 text-white">N{index + 1}</span>
                          <span>{formatDateShortVN(dt)}</span>
                          <button
                            type="button"
                            onClick={() => toggleDate(dt)}
                            className="text-indigo-400 hover:text-rose-600 cursor-pointer"
                            title="Bỏ ngày này"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Bước 3: Chọn xe theo sân & điều chỉnh / cắt xe theo từng ngày */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Car className="w-4 h-4 text-indigo-600" />
                  <span>3. Chọn xe được tập &amp; cắt xe theo từng ngày</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tích/bỏ tích từng ô trong bảng dưới để cho phép hoặc cắt riêng từng xe ở những ngày cụ thể (ví dụ cắt Xe 2 ở Ngày 2 &amp; Ngày 3).
                </p>
              </div>
              {siteCars.length > 0 && selectedDates.length > 0 && (
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setAllCarsAllDates(true)} className="h-8 text-xs">
                    Chọn tất cả xe
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setAllCarsAllDates(false)} className="h-8 text-xs text-rose-600 border-rose-200 hover:bg-rose-50">
                    Bỏ chọn hết
                  </Button>
                </div>
              )}
            </div>

            {focusCar && selectedDates.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <div className="flex items-center gap-2 font-semibold">
                  <Ban className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Đang thao tác nhanh cho <strong>{focusCar.so_xe ? `Xe số ${focusCar.so_xe}` : focusCar.bien_so}</strong> ({focusCar.bien_so} - Hạng {focusCar.hang_xe})
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => toggleCarAcrossAllDates(focusCar.id)}
                  className="h-7 text-xs border-amber-300 bg-white text-amber-800 hover:bg-amber-100"
                >
                  Cắt / Mở lại xe này trên cả {selectedDates.length} ngày đang chọn
                </Button>
              </div>
            )}

            {loadingSiteDays ? (
              <div className="py-8 flex items-center justify-center text-slate-400 gap-2 text-sm">
                <Loader2 className="w-4 h-4 animate-spin" /> Đang tải cấu hình xe của sân...
              </div>
            ) : !siteId ? (
              <div className="py-6 text-center text-xs text-slate-400">Vui lòng chọn sân thi ở Bước 1 trước.</div>
            ) : siteCars.length === 0 ? (
              <div className="py-6 text-center text-xs text-amber-600 bg-amber-50 rounded-lg border border-amber-200">
                Sân thi này chưa được gán xe sát hạch nào. Hãy thêm xe trong mục &ldquo;Quản lý Xe thi&rdquo;.
              </div>
            ) : selectedDates.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">Hãy chọn ít nhất 1 ngày tập ở Bước 2 để cấu hình xe.</div>
            ) : (
              <div className="overflow-x-auto overflow-y-hidden rounded-xl border border-slate-200">
                <table className="w-full text-sm border-collapse">
                  <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2.5 text-left text-xs font-bold uppercase tracking-wider border-r border-slate-200 min-w-[190px]">
                        Danh sách xe ({siteCars.length})
                      </th>
                      <th className="px-2.5 py-2.5 text-center text-[11px] font-bold uppercase text-slate-500 border-r border-slate-200 w-24">
                        Cả {selectedDates.length} ngày
                      </th>
                      {selectedDates.map((dt, idx) => (
                        <th key={dt} className="px-3 py-2 text-center min-w-[96px] border-l border-slate-200">
                          <div className="text-[10px] font-bold text-indigo-600 uppercase">Ngày {idx + 1}</div>
                          <div className="text-xs font-extrabold text-slate-800 whitespace-nowrap">{formatDateShortVN(dt)}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {siteCars.map((car) => {
                      const enabledCount = selectedDates.filter((dt) =>
                        (dayCarMap[dt] || allSiteCarIds).includes(car.id)
                      ).length;
                      const allChecked = enabledCount === selectedDates.length;
                      const isFocused = focusCarId === car.id;

                      return (
                        <tr
                          key={car.id}
                          className={`transition-colors ${
                            isFocused ? "bg-amber-50/70 hover:bg-amber-50" : "hover:bg-slate-50/80"
                          }`}
                        >
                          <td className="sticky left-0 z-10 bg-inherit px-3 py-2.5 border-r border-slate-200">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className="font-bold text-slate-800 text-sm whitespace-nowrap">
                                  {car.so_xe ? `Xe số ${car.so_xe}` : car.bien_so}
                                </div>
                                <div className="text-[11px] text-slate-500">{car.bien_so}</div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${hangBadgeColor(
                                  car.hang_xe
                                )}`}
                              >
                                {car.hang_xe}
                              </span>
                            </div>
                          </td>

                          <td className="px-2 py-2.5 text-center border-r border-slate-200 bg-slate-50/40">
                            <button
                              type="button"
                              onClick={() => toggleCarAcrossAllDates(car.id)}
                              className={`inline-flex items-center justify-center px-2 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                                allChecked
                                  ? "bg-indigo-600 text-white border-indigo-600"
                                  : enabledCount > 0
                                  ? "bg-amber-50 text-amber-700 border-amber-300"
                                  : "bg-white text-slate-400 border-slate-200 hover:border-slate-300"
                              }`}
                              title="Bật/tắt xe này cho toàn bộ các ngày đang chọn"
                            >
                              {enabledCount}/{selectedDates.length}
                            </button>
                          </td>

                          {selectedDates.map((dt) => {
                            const isAllowed = (dayCarMap[dt] || allSiteCarIds).includes(car.id);
                            const pendingCnt = pendingBookingMap.get(`${dt}_${car.id}`) || 0;
                            return (
                              <td key={dt} className="px-2 py-2 text-center border-l border-slate-100">
                                <button
                                  type="button"
                                  onClick={() => toggleCarOnDate(dt, car.id)}
                                  className={`w-full py-1.5 px-2 rounded-lg border text-xs font-bold flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                                    isAllowed
                                      ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                                      : "bg-rose-50/70 border-rose-200 text-rose-600 hover:bg-rose-100"
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-1">
                                    {isAllowed ? (
                                      <>
                                        <Check className="w-3.5 h-3.5 stroke-[2.5]" /> Được tập
                                      </>
                                    ) : (
                                      <>
                                        <Ban className="w-3.5 h-3.5" /> Đã cắt xe
                                      </>
                                    )}
                                  </span>
                                  {!isAllowed && pendingCnt > 0 && (
                                    <span className="text-[10px] font-semibold text-amber-700">
                                      Hủy {pendingCnt} ca chờ
                                    </span>
                                  )}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {affectedPendingBookingsCount > 0 && (
              <div className="flex items-start gap-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Lưu ý: Có <strong>{affectedPendingBookingsCount} ca đang chờ tập (&ldquo;Đã đăng ký&rdquo;)</strong> nằm trên các xe vừa bị cắt ra. Khi bấm Lưu, hệ thống sẽ tự động chuyển các ca này sang trạng thái <strong>&ldquo;Đã hủy&rdquo;</strong>.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer chuẩn đồng nhất */}
        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 font-medium">
            Đang cấu hình <strong>{selectedDates.length} ngày</strong>
            {selectedSiteObj ? ` tại Sân ${selectedSiteObj.ten_san}` : ""}
          </div>
          <div className="flex items-center gap-2.5">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving || !siteId || selectedDates.length === 0}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Đang lưu...
                </>
              ) : mode === "create" ? (
                `Lưu mở lịch (${selectedDates.length} ngày)`
              ) : (
                "Lưu cập nhật xe theo ngày"
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

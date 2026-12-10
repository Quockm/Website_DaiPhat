"use client";

import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Wallet, Loader2, Save, User, Car, Filter, Check, Clock, Users, CheckCircle2, FileSpreadsheet, FileText } from "lucide-react";
import { getPracticeRates, updatePracticeRate, PracticeRate } from "@/actions/testing/practice-rates.actions";
import { CarPracticeSchedule } from "@/actions/testing/car-practice.actions";
import { PracticeDay } from "@/actions/testing/practice-days.actions";
import { ExamCar } from "@/actions/testing/exam-resources.actions";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { getRegistrantUniqueKey, filterCarsForPracticeDay } from "./practice-grid-utils";
import {
  buildPracticeDayReportData,
  exportPracticeDayExcel,
  exportPracticeDayPdf,
} from "@/lib/export-practice-day";

const HANG_XE_ORDER = ["B", "B.01", "C1", "C", "D2"];

function normalizeHangForRate(hang?: string | null): string {
  const h = (hang || "").trim();
  if (!h) return "B";
  if (h === "B-TD" || h === "B01") return "B.01";
  if (h === "B-SS" || h === "B1" || h === "B2") return "B";
  return h;
}

function formatMoney(n: number) {
  return Math.round(n).toLocaleString("vi-VN") + "đ";
}

export default function PracticeDayManagerDialog({
  open,
  onOpenChange,
  dateISO,
  dateDisplay,
  schedules,
  practiceDays,
  allCars = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dateISO: string;
  dateDisplay: string;
  schedules: CarPracticeSchedule[];
  practiceDays: PracticeDay[];
  allCars?: ExamCar[];
}) {
  const [rates, setRates] = useState<PracticeRate[]>([]);
  const [rateInputs, setRateInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [savingHang, setSavingHang] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [registrantFilter, setRegistrantFilter] = useState("");
  const [showAllHours, setShowAllHours] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const fetchRates = async () => {
    setLoading(true);
    const res = await getPracticeRates();
    if (res.success) {
      const data = res.data || [];
      setRates(data);
      const inputs: Record<string, string> = {};
      for (const r of data) inputs[r.hang_xe] = String(r.price_per_hour);
      setRateInputs(inputs);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (open) {
      setRegistrantFilter("");
      setSavedNotice(null);
      fetchRates();
    }
  }, [open]);

  // Bản đồ đơn giá hiệu lực (ưu tiên giá người dùng đang nhập hợp lệ, sau đó đến giá đã lưu DB)
  const savedRateMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rates) map.set(r.hang_xe, r.price_per_hour);
    return map;
  }, [rates]);

  const effectiveRateMap = useMemo(() => {
    const map = new Map<string, number>(savedRateMap);
    for (const [hang, rawVal] of Object.entries(rateInputs)) {
      if (rawVal !== "" && !Number.isNaN(Number(rawVal)) && Number(rawVal) >= 0) {
        map.set(hang, Number(rawVal));
      }
    }
    return map;
  }, [savedRateMap, rateInputs]);

  const dirtyHangs = useMemo(() => {
    return HANG_XE_ORDER.filter((h) => {
      const saved = savedRateMap.get(h);
      const current = Number(rateInputs[h]);
      return rateInputs[h] !== undefined && !Number.isNaN(current) && current >= 0 && saved !== undefined && current !== saved;
    });
  }, [savedRateMap, rateInputs]);

  const handleSaveRate = async (hangXe: string) => {
    const value = Number(rateInputs[hangXe]);
    if (Number.isNaN(value) || value < 0) {
      alert("Đơn giá không hợp lệ!");
      return;
    }
    setSavingHang(hangXe);
    const res = await updatePracticeRate(hangXe, value);
    setSavingHang(null);
    if (res.success) {
      await fetchRates();
      setSavedNotice(`Đã lưu đơn giá hạng ${hangXe}`);
      setTimeout(() => setSavedNotice(null), 2200);
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleSaveAllRates = async () => {
    if (dirtyHangs.length === 0) return;
    setSavingHang("ALL");
    for (const hang of dirtyHangs) {
      const val = Number(rateInputs[hang]);
      if (!Number.isNaN(val) && val >= 0) {
        await updatePracticeRate(hang, val);
      }
    }
    setSavingHang(null);
    await fetchRates();
    setSavedNotice("Đã lưu toàn bộ đơn giá");
    setTimeout(() => setSavedNotice(null), 2200);
  };

  // Bản đồ các sân thi đang thực sự được mở trong ngày
  const openSiteMap = useMemo(() => {
    const map = new Map<number, PracticeDay>();
    for (const pd of practiceDays) {
      map.set(pd.exam_site_id, pd);
    }
    return map;
  }, [practiceDays]);

  const totalOpenSiteCars = useMemo(() => {
    if (practiceDays.length === 0) return 0;
    let count = 0;
    for (const pd of practiceDays) {
      const siteCars = allCars.filter((c) => c.exam_site_id === pd.exam_site_id);
      count += filterCarsForPracticeDay(siteCars, pd.allowed_car_ids).length;
    }
    return count;
  }, [allCars, practiceDays]);

  // Chỉ tính các lượt đăng ký chưa hủy thuộc các sân đang mở trong ngày & giới hạn đúng trong khung giờ sân
  const validSchedules = useMemo(() => {
    if (openSiteMap.size === 0) return [];
    const list: Array<
      CarPracticeSchedule & {
        effStart: number;
        effEnd: number;
        effHours: number;
      }
    > = [];
    for (const s of schedules) {
      if (s.status === "Đã hủy") continue;
      if (s.exam_site_id == null || !openSiteMap.has(s.exam_site_id)) continue;
      const pd = openSiteMap.get(s.exam_site_id)!;
      const effStart = Math.max(s.start_hour, pd.start_hour);
      const effEnd = Math.min(s.start_hour + s.duration_hours, pd.end_hour);
      const effHours = Math.max(0, effEnd - effStart);
      if (effHours <= 0) continue;
      list.push({ ...s, effStart, effEnd, effHours });
    }
    return list;
  }, [schedules, openSiteMap]);

  // Tổng hợp chính xác theo từng giáo viên / đầu mối (kể cả giáo viên tự đăng ký qua link chia sẻ có registrant_id = -1)
  const registrantSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        typeLabel: string;
        bookingCount: number;
        totalHours: number;
        doneHours: number;
        pendingHours: number;
        byHang: Map<string, number>;
        slots: Array<{ label: string; status: string }>;
        fee: number;
        collectedFee: number;
      }
    >();

    for (const s of validSchedules) {
      const key = getRegistrantUniqueKey(s);
      const typeLabel =
        s.registrant_type === "agent"
          ? "Đầu mối"
          : s.registrant_id > 0
          ? "Giáo viên"
          : "GV (Link chia sẻ)";

      if (!map.has(key)) {
        map.set(key, {
          key,
          name: s.registrant_name.trim(),
          typeLabel,
          bookingCount: 0,
          totalHours: 0,
          doneHours: 0,
          pendingHours: 0,
          byHang: new Map(),
          slots: [],
          fee: 0,
          collectedFee: 0,
        });
      }

      const entry = map.get(key)!;
      const rawHang = s.hang_xe || "Khác";
      const rateKey = normalizeHangForRate(s.hang_xe);
      const unitPrice = effectiveRateMap.get(rawHang) ?? effectiveRateMap.get(rateKey) ?? 0;
      const itemFee = s.effHours * unitPrice;

      entry.bookingCount += 1;
      entry.totalHours += s.effHours;
      if (s.status === "Đã tập") {
        entry.doneHours += s.effHours;
        entry.collectedFee += itemFee;
      } else {
        entry.pendingHours += s.effHours;
      }
      entry.byHang.set(rawHang, (entry.byHang.get(rawHang) || 0) + s.effHours);
      entry.slots.push({
        label: `${s.effStart}H-${s.effEnd}H (${s.so_xe ? `Xe ${s.so_xe}` : s.bien_so || rawHang})`,
        status: s.status,
      });
      entry.fee += itemFee;
    }

    return Array.from(map.values()).sort((a, b) => b.fee - a.fee || b.totalHours - a.totalHours || a.name.localeCompare(b.name, "vi"));
  }, [validSchedules, effectiveRateMap]);

  const registrantOptions = useMemo(
    () =>
      registrantSummary.map((r) => ({
        value: r.key,
        label: `${r.name} (${r.totalHours}H · ${formatMoney(r.fee)})`,
        sublabel: r.typeLabel,
      })),
    [registrantSummary]
  );

  const filteredSummary = useMemo(
    () => (registrantFilter ? registrantSummary.filter((r) => r.key === registrantFilter) : registrantSummary),
    [registrantSummary, registrantFilter]
  );

  const kpis = useMemo(() => {
    return filteredSummary.reduce(
      (acc, r) => {
        acc.bookings += r.bookingCount;
        acc.totalHours += r.totalHours;
        acc.doneHours += r.doneHours;
        acc.pendingHours += r.pendingHours;
        acc.totalFee += r.fee;
        acc.collectedFee += r.collectedFee;
        return acc;
      },
      { bookings: 0, totalHours: 0, doneHours: 0, pendingHours: 0, totalFee: 0, collectedFee: 0 }
    );
  }, [filteredSummary]);

  // Thống kê số xe hoạt động theo từng khung giờ trong ngày
  const hourStats = useMemo(() => {
    if (practiceDays.length === 0) return [];
    const minHour = Math.min(...practiceDays.map((p) => p.start_hour));
    const maxHour = Math.max(...practiceDays.map((p) => p.end_hour));
    const hours = Array.from({ length: Math.max(0, maxHour - minHour) }, (_, i) => minHour + i);

    const sourceSchedules = registrantFilter
      ? validSchedules.filter((s) => getRegistrantUniqueKey(s) === registrantFilter)
      : validSchedules;

    return hours.map((h) => {
      const inHour = sourceSchedules.filter((s) => s.effStart <= h && h < s.effEnd);
      const uniqueCars = new Map<number, string>();
      let doneCount = 0;
      for (const b of inHour) {
        if (!uniqueCars.has(b.exam_car_id)) {
          uniqueCars.set(
            b.exam_car_id,
            `${b.so_xe ? `Xe ${b.so_xe}` : b.bien_so || "Xe"}: ${b.registrant_name}`
          );
        }
        if (b.status === "Đã tập") doneCount += 1;
      }
      return {
        hour: h,
        count: uniqueCars.size,
        doneCount,
        details: Array.from(uniqueCars.values()),
      };
    });
  }, [validSchedules, practiceDays, registrantFilter]);

  const bookedHourStats = useMemo(() => hourStats.filter((h) => h.count > 0), [hourStats]);
  const displayedHourStats = showAllHours || bookedHourStats.length === 0 ? hourStats : bookedHourStats;
  const barDenominator = Math.max(totalOpenSiteCars, ...hourStats.map((h) => h.count), 1);

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      await exportPracticeDayExcel({
        dateISO,
        dateDisplay,
        schedules,
        practiceDays,
        allCars,
        rateMap: effectiveRateMap,
        registrantFilter: registrantFilter || undefined,
      });
    } catch (err: any) {
      alert("Lỗi khi xuất Excel: " + (err?.message || err));
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const report = buildPracticeDayReportData({
        dateISO,
        dateDisplay,
        schedules,
        practiceDays,
        rateMap: effectiveRateMap,
        registrantFilter: registrantFilter || undefined,
      });
      await exportPracticeDayPdf(report);
    } catch (err: any) {
      alert("Lỗi khi xuất PDF: " + (err?.message || err));
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        {/* Header chuẩn đồng nhất */}
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold text-slate-800">
                  Quản lý ngày tập — {dateDisplay}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  Tổng hợp chi tiết giờ đăng ký, trạng thái tập xe và số tiền thu theo từng giáo viên / đầu mối.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        {/* Nội dung cuộn */}
        <div className="flex flex-col overflow-y-auto min-h-0 p-5 sm:p-6 bg-slate-50/40 gap-5">
          {/* 4 thẻ KPI tổng quan (Tối giản, ít màu) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/85 shadow-2xs flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-lg bg-slate-100 text-slate-600 shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-slate-500 font-medium">Người đăng ký</div>
                <div className="text-base sm:text-lg font-bold text-slate-900 tabular-nums">
                  {filteredSummary.length} người <span className="text-xs font-medium text-slate-400">({kpis.bookings} ca)</span>
                </div>
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-slate-200/85 shadow-2xs flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-lg bg-slate-100 text-slate-600 shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-slate-500 font-medium">Tổng giờ đăng ký</div>
                <div className="text-base sm:text-lg font-bold text-slate-900 tabular-nums">{kpis.totalHours} giờ</div>
                <div className="text-[11px] text-slate-400 truncate tabular-nums">
                  Đã tập: <strong>{kpis.doneHours}H</strong> · Chờ: <strong>{kpis.pendingHours}H</strong>
                </div>
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-slate-200/85 shadow-2xs flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-lg bg-slate-100 text-slate-600 shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-slate-500 font-medium">Tổng tiền dự thu</div>
                <div className="text-base sm:text-lg font-bold text-slate-900 truncate tabular-nums">{formatMoney(kpis.totalFee)}</div>
                <div className="text-[11px] text-slate-400">Tính toàn bộ ca hợp lệ</div>
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-slate-200/85 shadow-2xs flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-lg bg-slate-100 text-slate-600 shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-slate-500 font-medium">Thực thu (Đã tập)</div>
                <div className="text-base sm:text-lg font-bold text-slate-900 truncate tabular-nums">{formatMoney(kpis.collectedFee)}</div>
                <div className="text-[11px] text-slate-400">Các ca đánh dấu &ldquo;Đã tập&rdquo;</div>
              </div>
            </div>
          </div>

          {/* Đơn giá theo hạng xe */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-xs shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Đơn giá thuê xe theo hạng (VNĐ / giờ)</h3>
                <p className="text-xs text-slate-500">Thay đổi đơn giá sẽ cập nhật ngay số tiền tạm tính bên dưới; bấm Lưu để ghi cố định.</p>
              </div>
              <div className="flex items-center gap-2">
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    <Check className="w-3.5 h-3.5" /> {savedNotice}
                  </span>
                )}
                {dirtyHangs.length > 0 && (
                  <Button
                    size="sm"
                    onClick={handleSaveAllRates}
                    disabled={savingHang !== null}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white"
                  >
                    {savingHang === "ALL" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Lưu tất cả ({dirtyHangs.length})
                  </Button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="text-center py-5">
                <Loader2 className="w-5 h-5 animate-spin mx-auto text-slate-400" />
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {HANG_XE_ORDER.map((hang) => {
                  const isDirty = dirtyHangs.includes(hang);
                  return (
                    <div key={hang} className="space-y-1">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-wider block">Hạng {hang}</label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step={50000}
                          value={rateInputs[hang] ?? ""}
                          onChange={(e) => setRateInputs((prev) => ({ ...prev, [hang]: e.target.value }))}
                          className={`w-full h-9 border rounded-lg px-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                            isDirty ? "border-amber-400 bg-amber-50/40" : "border-slate-200 bg-slate-50 focus:bg-white"
                          }`}
                        />
                        <Button
                          size="icon"
                          variant="outline"
                          disabled={savingHang !== null}
                          onClick={() => handleSaveRate(hang)}
                          className={`h-9 w-9 shrink-0 ${
                            isDirty
                              ? "text-indigo-700 border-indigo-300 bg-indigo-50 hover:bg-indigo-100"
                              : "text-slate-500 border-slate-200 hover:bg-slate-100"
                          }`}
                          title={`Lưu đơn giá hạng ${hang}`}
                        >
                          {savingHang === hang ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bảng chi tiết theo giáo viên / đầu mối (KHÔNG dùng overflow-hidden ở khung ngoài để tránh cắt dropdown lọc) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs shrink-0">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <User className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Chi tiết theo Giáo viên / Đầu mối</span>
              </h3>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="flex items-center gap-2 flex-1 sm:flex-initial min-w-[230px]">
                  <Filter className="w-4 h-4 text-slate-400 shrink-0" />
                  <SearchableSelect
                    options={registrantOptions}
                    value={registrantFilter}
                    onChange={setRegistrantFilter}
                    placeholder="Tất cả giáo viên / đầu mối"
                    searchPlaceholder="Tìm theo tên..."
                    className="w-full sm:w-64"
                  />
                </div>
                {registrantFilter && (
                  <Button variant="outline" size="sm" onClick={() => setRegistrantFilter("")} className="text-xs">
                    Bỏ lọc
                  </Button>
                )}
              </div>
            </div>

            {practiceDays.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-400">
                Chưa có sân thi nào được mở trong ngày này.
              </div>
            ) : filteredSummary.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-400">
                {registrantSummary.length === 0
                  ? "Chưa có lượt đăng ký tập xe nào trong ngày này."
                  : "Không tìm thấy dữ liệu khớp bộ lọc."}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-b-xl">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs font-bold text-slate-600 bg-slate-50 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 w-10 text-center">#</th>
                      <th className="px-4 py-2.5">Người đăng ký</th>
                      <th className="px-4 py-2.5">Khung giờ &amp; Xe</th>
                      <th className="px-4 py-2.5">Giờ theo hạng</th>
                      <th className="px-4 py-2.5 text-center">Tổng giờ</th>
                      <th className="px-4 py-2.5 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSummary.map((r, i) => (
                      <tr key={r.key} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3 text-center text-slate-400 font-medium">{i + 1}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-800">{r.name}</div>
                          <div className="text-xs text-slate-500">{r.typeLabel}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            {r.slots.map((sl, idx) => (
                              <span
                                key={idx}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border ${
                                  sl.status === "Đã tập"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-blue-50 text-blue-700 border-blue-200"
                                }`}
                              >
                                {sl.label}
                                {sl.status === "Đã tập" && <Check className="w-3 h-3 shrink-0" />}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {Array.from(r.byHang.entries()).map(([hang, hrs]) => (
                              <span
                                key={hang}
                                className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md text-xs font-bold whitespace-nowrap"
                              >
                                Hạng {hang}: {hrs}H
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center font-extrabold text-slate-800 whitespace-nowrap">
                          {r.totalHours}H
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="font-extrabold text-indigo-700">{formatMoney(r.fee)}</div>
                          {r.doneHours > 0 && r.doneHours < r.totalHours && (
                            <div className="text-[11px] text-emerald-600 font-medium">
                              Đã tập: {formatMoney(r.collectedFee)}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50/90 border-t border-slate-200 font-bold text-slate-800">
                    <tr>
                      <td colSpan={4} className="px-4 py-2.5 text-right text-xs uppercase text-slate-500">
                        Tổng cộng ({filteredSummary.length} người):
                      </td>
                      <td className="px-4 py-2.5 text-center text-slate-900">{kpis.totalHours}H</td>
                      <td className="px-4 py-2.5 text-right text-indigo-700">{formatMoney(kpis.totalFee)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          {/* Mật độ xe hoạt động theo khung giờ */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden shrink-0">
            <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Car className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Mật độ xe đăng ký theo khung giờ</span>
                {totalOpenSiteCars > 0 && (
                  <span className="text-xs font-normal text-slate-500">(Tổng {totalOpenSiteCars} xe trong sân)</span>
                )}
              </h3>
              {hourStats.length > 0 && bookedHourStats.length > 0 && bookedHourStats.length < hourStats.length && (
                <button
                  type="button"
                  onClick={() => setShowAllHours((v) => !v)}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                >
                  {showAllHours
                    ? `Chỉ hiện giờ có xe (${bookedHourStats.length})`
                    : `Hiện tất cả khung giờ (${hourStats.length})`}
                </button>
              )}
            </div>

            {hourStats.length === 0 ? (
              <div className="px-5 py-6 text-center text-sm text-slate-400">
                Chưa có sân thi nào được mở cho ngày này.
              </div>
            ) : (
              <div className="p-4 sm:p-5 space-y-2.5">
                {displayedHourStats.map(({ hour, count, details }) => {
                  const pct = Math.min(100, (count / barDenominator) * 100);
                  return (
                    <div key={hour} className="space-y-1">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold text-slate-600 w-16 shrink-0">
                          {hour}H-{hour + 1}H
                        </span>
                        <div className="flex-1 h-4 bg-slate-100 rounded-md overflow-hidden">
                          <div
                            className={`h-full rounded-md transition-all ${
                              count === 0
                                ? "bg-transparent"
                                : pct >= 75
                                ? "bg-amber-500"
                                : "bg-indigo-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-bold text-slate-700 w-16 text-right shrink-0 whitespace-nowrap">
                          {totalOpenSiteCars > 0 ? `${count}/${totalOpenSiteCars} xe` : `${count} xe`}
                        </span>
                      </div>
                      {details.length > 0 && (
                        <div className="pl-[76px] flex flex-wrap gap-1.5">
                          {details.map((d, idx) => (
                            <span
                              key={idx}
                              className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded"
                            >
                              {d}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer chuẩn đồng nhất kèm chức năng Xuất Excel / Xuất PDF */}
        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              disabled={practiceDays.length === 0 || exportingExcel}
              className="text-emerald-700 border-emerald-200 bg-white hover:bg-emerald-50 font-semibold"
            >
              {exportingExcel ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              )}
              <span>{exportingExcel ? "Đang tạo Excel..." : "Xuất Excel (Bảng tập xe & Thu tiền)"}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportPdf}
              disabled={practiceDays.length === 0 || exportingPdf}
              className="text-rose-700 border-rose-200 bg-white hover:bg-rose-50 font-semibold"
            >
              {exportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4 text-rose-600" />}
              <span>{exportingPdf ? "Đang tạo PDF..." : "Xuất PDF thu tiền"}</span>
            </Button>
          </div>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Wallet, Loader2, Save, FileSpreadsheet, CalendarRange } from "lucide-react";
import {
  getYardPracticeRates,
  updateYardPracticeRate,
  YardPracticeRate,
} from "@/actions/yard-practice/yard-rates.actions";
import {
  getYardPracticeSchedulesRange,
  YardPracticeSchedule,
} from "@/actions/yard-practice/yard-schedules.actions";
import { YardDayView } from "@/actions/yard-practice/yard-overrides.actions";
import { YardCar } from "@/actions/yard-practice/yard-resources.actions";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  HANG_XE_ORDER,
  getRegistrantUniqueKey,
  formatMinutesHumanVN,
} from "./yard-grid-utils";
import {
  buildYardPracticeReportData,
  downloadYardPracticeExcel,
} from "@/lib/export-yard-practice";

function formatMoney(n: number) {
  return Math.round(n).toLocaleString("vi-VN") + "đ";
}

export default function YardBillingDialog({
  open,
  onOpenChange,
  dateISO,
  dateDisplay,
  daySchedules,
  yardDays,
  allCars,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dateISO: string;
  dateDisplay: string;
  daySchedules: YardPracticeSchedule[];
  yardDays: YardDayView[];
  allCars: YardCar[];
}) {
  const [rates, setRates] = useState<YardPracticeRate[]>([]);
  const [rateInputs, setRateInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [mode, setMode] = useState<"day" | "range">("day");
  const [fromISO, setFromISO] = useState(dateISO);
  const [toISO, setToISO] = useState(dateISO);
  const [rangeSchedules, setRangeSchedules] = useState<YardPracticeSchedule[]>([]);
  const [loadingRange, setLoadingRange] = useState(false);

  const [registrantFilter, setRegistrantFilter] = useState("");
  const [exporting, setExporting] = useState(false);

  const fetchRates = async () => {
    setLoading(true);
    const res = await getYardPracticeRates();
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
      setMode("day");
      setFromISO(dateISO);
      setToISO(dateISO);
      setRegistrantFilter("");
      setSavedNotice(null);
      fetchRates();
    }
  }, [open, dateISO]);

  const loadRangeData = async () => {
    if (!fromISO || !toISO || toISO < fromISO) {
      alert("Khoảng ngày không hợp lệ!");
      return;
    }
    setLoadingRange(true);
    const res = await getYardPracticeSchedulesRange(fromISO, toISO);
    if (res.success) setRangeSchedules(res.data || []);
    setLoadingRange(false);
  };

  useEffect(() => {
    if (open && mode === "range") {
      loadRangeData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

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
      return (
        rateInputs[h] !== undefined &&
        !Number.isNaN(current) &&
        current >= 0 &&
        saved !== undefined &&
        current !== saved
      );
    });
  }, [savedRateMap, rateInputs]);

  const handleSaveAllRates = async () => {
    if (dirtyHangs.length === 0) return;
    setSavingAll(true);
    for (const h of dirtyHangs) {
      const v = Number(rateInputs[h]);
      if (!Number.isNaN(v) && v >= 0) {
        await updateYardPracticeRate(h, v);
      }
    }
    setSavingAll(false);
    await fetchRates();
    setSavedNotice("Đã lưu đơn giá thuê xe tập sân");
    setTimeout(() => setSavedNotice(null), 2200);
  };

  const activeSchedules = mode === "day" ? daySchedules : rangeSchedules;
  const activeDateLabel =
    mode === "day" ? dateDisplay : `Từ ${fromISO} đến ${toISO}`;

  const registrantOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string }>();
    for (const s of activeSchedules) {
      if (s.status === "Đã hủy") continue;
      const k = getRegistrantUniqueKey(s);
      if (!map.has(k)) {
        map.set(k, { value: k, label: s.registrant_name });
      }
    }
    return [{ value: "", label: "Tất cả Giáo viên / Đầu mối" }, ...Array.from(map.values())];
  }, [activeSchedules]);

  const report = useMemo(() => {
    return buildYardPracticeReportData({
      dateLabel: activeDateLabel,
      schedules: activeSchedules,
      yardDays: mode === "day" ? yardDays : [],
      rateMap: effectiveRateMap,
      registrantFilter: registrantFilter || undefined,
    });
  }, [activeDateLabel, activeSchedules, yardDays, mode, effectiveRateMap, registrantFilter]);

  const handleExportExcel = async () => {
    try {
      setExporting(true);
      const ratesObj: Record<string, number> = {};
      for (const [k, v] of effectiveRateMap.entries()) ratesObj[k] = v;
      await downloadYardPracticeExcel({
        dateISO: mode === "day" ? dateISO : `${fromISO}_${toISO}`,
        dateDisplay: activeDateLabel,
        schedules: activeSchedules,
        yardDays: mode === "day" ? yardDays : [],
        allCars,
        rates: ratesObj,
        registrantFilter: registrantFilter || undefined,
      });
    } catch (err: any) {
      alert("Lỗi xuất Excel: " + err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[92vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3 flex-wrap">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100 shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold text-slate-800">
                  Bảng kê Giờ tập thực tế &amp; Thu tiền Xe tập sân
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  Tổng hợp tự động từ lịch đặt và dữ liệu quét QR Check-in / Check-out trên từng xe.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <Button
            onClick={handleExportExcel}
            disabled={exporting}
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
            <span>Xuất Excel Bảng kê</span>
          </Button>
        </div>

        <div className="overflow-y-auto p-5 sm:p-6 bg-slate-50/50 space-y-5">
          {/* 1. Cấu hình đơn giá giờ theo từng hạng xe */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Đơn giá thuê xe tập sân (VNĐ / Giờ)
              </h3>
              <div className="flex items-center gap-2">
                {savedNotice && <span className="text-xs font-semibold text-emerald-600">{savedNotice}</span>}
                {dirtyHangs.length > 0 && (
                  <Button
                    size="sm"
                    onClick={handleSaveAllRates}
                    disabled={savingAll}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white h-8 text-xs"
                  >
                    {savingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>Lưu đơn giá ({dirtyHangs.length})</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {HANG_XE_ORDER.map((hang) => (
                <div key={hang} className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">Hạng {hang}</label>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={rateInputs[hang] ?? ""}
                    onChange={(e) => setRateInputs((prev) => ({ ...prev, [hang]: e.target.value }))}
                    className="w-full h-9 border border-slate-300 rounded-lg px-2.5 text-sm font-bold text-slate-800 bg-white"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 2. Chọn chế độ xem Ngày / Khoảng ngày + Bộ lọc Giáo viên */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMode("day")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  mode === "day" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Theo ngày đang xem ({dateISO})
              </button>
              <button
                type="button"
                onClick={() => setMode("range")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  mode === "range" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <CalendarRange className="w-3.5 h-3.5" />
                Theo khoảng ngày
              </button>

              {mode === "range" && (
                <div className="flex items-center gap-1.5">
                  <div className="w-[134px]">
                    <DateInput
                      value={fromISO}
                      onChange={(e) => setFromISO(e.target.value)}
                      className="h-8 text-xs font-medium"
                    />
                  </div>
                  <span className="text-xs text-slate-400">→</span>
                  <div className="w-[134px]">
                    <DateInput
                      value={toISO}
                      onChange={(e) => setToISO(e.target.value)}
                      className="h-8 text-xs font-medium"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={loadRangeData}
                    disabled={loadingRange}
                    className="h-8 bg-slate-800 hover:bg-slate-900 text-white text-xs"
                  >
                    {loadingRange ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Tải dữ liệu"}
                  </Button>
                </div>
              )}
            </div>

            <div className="w-full sm:w-64">
              <SearchableSelect
                options={registrantOptions}
                value={registrantFilter}
                onChange={setRegistrantFilter}
                placeholder="Tất cả Giáo viên / Đầu mối"
                searchPlaceholder="Tìm tên giáo viên..."
              />
            </div>
          </div>

          {/* 3. Thẻ KPI tổng hợp (Ít màu, tối giản) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/85 shadow-2xs">
              <div className="text-xs text-slate-500 font-medium">Tổng số người / Tổng ca</div>
              <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                {report.totals.registrants} người · {report.totals.bookings} ca
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/85 shadow-2xs">
              <div className="text-xs text-slate-500 font-medium">Tổng giờ tính tiền (Thực tập QR)</div>
              <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                {report.totals.totalHours}h{" "}
                {report.totals.totalActualMinutes > 0 && (
                  <span className="text-xs font-medium text-slate-400">
                    ({formatMinutesHumanVN(report.totals.totalActualMinutes)})
                  </span>
                )}
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/85 shadow-2xs">
              <div className="text-xs text-slate-500 font-medium">Tổng dự thu</div>
              <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                {formatMoney(report.totals.totalFee)}
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/85 shadow-2xs">
              <div className="text-xs text-slate-500 font-medium">Thực thu (Đã Check-out / Đã tập)</div>
              <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                {formatMoney(report.totals.collectedFee)}
              </div>
            </div>
          </div>

          {/* 4. Bảng tổng hợp theo từng Giáo viên / Đầu mối */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-x-auto">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700 uppercase">
              Tổng hợp theo Giáo viên / Đầu mối
            </div>
            <table className="w-full text-sm text-left">
              <thead className="text-xs font-bold text-slate-600 bg-slate-50/60 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 w-10 text-center">#</th>
                  <th className="px-3 py-2.5">Giáo viên / Đầu mối</th>
                  <th className="px-3 py-2.5">Chi tiết ca &amp; Giờ quét QR</th>
                  <th className="px-3 py-2.5 text-center">Tổng giờ</th>
                  <th className="px-3 py-2.5 text-center">Đã tập</th>
                  <th className="px-3 py-2.5 text-right">Dự thu</th>
                  <th className="px-3 py-2.5 text-right">Thực thu (Đã tập)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading || loadingRange ? (
                  <tr>
                    <td colSpan={7} className="h-24 text-center">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto text-slate-400" />
                    </td>
                  </tr>
                ) : report.registrantRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="h-20 text-center text-slate-400 text-xs">
                      Chưa có ca tập hợp lệ trong khoảng thời gian này.
                    </td>
                  </tr>
                ) : (
                  report.registrantRows.map((r, idx) => (
                    <tr key={r.key} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2.5 text-center text-slate-400 text-xs">{idx + 1}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-800">{r.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {r.typeLabel} · {r.hangSummary}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 max-w-md">{r.slotSummary}</td>
                      <td className="px-3 py-2.5 text-center font-bold text-slate-800">{r.totalHours}h</td>
                      <td className="px-3 py-2.5 text-center font-semibold text-emerald-700">{r.doneHours}h</td>
                      <td className="px-3 py-2.5 text-right font-bold text-indigo-700">{formatMoney(r.fee)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-700">
                        {formatMoney(r.collectedFee)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* 5. Nhật ký chi tiết Check-in / Check-out từng ca */}
          {report.scheduleRows.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-x-auto">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700 uppercase">
                Nhật ký chi tiết từng ca tập &amp; Giờ quét QR ({report.scheduleRows.length} ca)
              </div>
              <table className="w-full text-xs text-left">
                <thead className="font-bold text-slate-600 bg-slate-50/60 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">Ngày</th>
                    <th className="px-3 py-2">Xe tập</th>
                    <th className="px-3 py-2">Người tập</th>
                    <th className="px-3 py-2 text-center">Khung lịch</th>
                    <th className="px-3 py-2 text-center">Giờ quét QR</th>
                    <th className="px-3 py-2 text-center">Thực tập</th>
                    <th className="px-3 py-2 text-center">Giờ tính tiền</th>
                    <th className="px-3 py-2 text-center">Trạng thái</th>
                    <th className="px-3 py-2 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.scheduleRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 whitespace-nowrap text-slate-600">{row.practiceDate}</td>
                      <td className="px-3 py-2 whitespace-nowrap font-semibold text-slate-800">
                        {row.soXe !== "—" ? `${row.soXe} (${row.bienSo})` : row.bienSo} · Hạng {row.hangXe}
                      </td>
                      <td className="px-3 py-2 font-semibold text-slate-800">{row.registrantName}</td>
                      <td className="px-3 py-2 text-center">{row.gridTimeRange}</td>
                      <td className="px-3 py-2 text-center font-mono text-indigo-700 font-semibold">
                        {row.qrTimeRange}
                      </td>
                      <td className="px-3 py-2 text-center text-slate-600">{row.actualMinutesText}</td>
                      <td className="px-3 py-2 text-center font-bold text-slate-800">{row.billedHours}h</td>
                      <td className="px-3 py-2 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold ${
                            row.status === "Đã tập"
                              ? "bg-emerald-50 text-emerald-700"
                              : row.status === "Đang tập"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-blue-50 text-blue-700"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-slate-900">{formatMoney(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

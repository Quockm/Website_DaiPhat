"use client";

import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Wallet, Loader2, Save, User, Car, Filter } from "lucide-react";
import { getPracticeRates, updatePracticeRate, PracticeRate } from "@/actions/testing/practice-rates.actions";
import { CarPracticeSchedule } from "@/actions/testing/car-practice.actions";
import { PracticeDay } from "@/actions/testing/practice-days.actions";
import { SearchableSelect } from "@/components/ui/searchable-select";

const HANG_XE_ORDER = ["B", "B.01", "C1", "C", "D2"];

function formatMoney(n: number) {
  return n.toLocaleString("vi-VN") + "đ";
}

export default function PracticeDayManagerDialog({
  open,
  onOpenChange,
  dateDisplay,
  schedules,
  practiceDays,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dateDisplay: string;
  schedules: CarPracticeSchedule[];
  practiceDays: PracticeDay[];
}) {
  const [rates, setRates] = useState<PracticeRate[]>([]);
  const [rateInputs, setRateInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [savingHang, setSavingHang] = useState<string | null>(null);
  const [registrantFilter, setRegistrantFilter] = useState("");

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
    if (open) fetchRates();
  }, [open]);

  const rateMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rates) map.set(r.hang_xe, r.price_per_hour);
    return map;
  }, [rates]);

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
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const activeSchedules = useMemo(() => schedules.filter((s) => s.status !== "Đã hủy"), [schedules]);

  // Tổng hợp số giờ + số tiền theo từng giáo viên/đầu mối
  const registrantSummary = useMemo(() => {
    const map = new Map<
      string,
      { key: string; name: string; type: string; totalHours: number; byHang: Map<string, number>; fee: number }
    >();
    for (const s of activeSchedules) {
      const key = `${s.registrant_type}-${s.registrant_id}`;
      if (!map.has(key)) {
        map.set(key, { key, name: s.registrant_name, type: s.registrant_type, totalHours: 0, byHang: new Map(), fee: 0 });
      }
      const entry = map.get(key)!;
      const hang = s.hang_xe || "Khác";
      entry.totalHours += s.duration_hours;
      entry.byHang.set(hang, (entry.byHang.get(hang) || 0) + s.duration_hours);
      entry.fee += s.duration_hours * (rateMap.get(hang) || 0);
    }
    return Array.from(map.values()).sort((a, b) => b.fee - a.fee);
  }, [activeSchedules, rateMap]);

  const registrantOptions = useMemo(
    () => registrantSummary.map((r) => ({ value: r.key, label: r.name, sublabel: r.type === "teacher" ? "Giáo viên" : "Đầu mối" })),
    [registrantSummary]
  );

  const filteredSummary = useMemo(
    () => (registrantFilter ? registrantSummary.filter((r) => r.key === registrantFilter) : registrantSummary),
    [registrantSummary, registrantFilter]
  );

  const totalFee = filteredSummary.reduce((sum, r) => sum + r.fee, 0);

  // Số xe đã tập (khác nhau) theo từng khung giờ trong ngày
  const hourStats = useMemo(() => {
    if (practiceDays.length === 0) return [];
    const minHour = Math.min(...practiceDays.map((p) => p.start_hour));
    const maxHour = Math.max(...practiceDays.map((p) => p.end_hour));
    const hours = Array.from({ length: Math.max(0, maxHour - minHour) }, (_, i) => minHour + i);
    return hours.map((h) => {
      const carIds = new Set(
        activeSchedules.filter((s) => s.start_hour <= h && h < s.start_hour + s.duration_hours).map((s) => s.exam_car_id)
      );
      return { hour: h, count: carIds.size };
    });
  }, [activeSchedules, practiceDays]);

  const maxHourCount = Math.max(1, ...hourStats.map((h) => h.count));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)] p-0 overflow-hidden border-0 shadow-2xl rounded-2xl">
        <div className="bg-gradient-to-r from-violet-600 to-purple-600 p-6 text-white">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              <Wallet className="w-6 h-6 text-violet-100" />
              Quản lý ngày tập
            </DialogTitle>
            <DialogDescription className="text-violet-100/80 text-sm mt-1">
              {dateDisplay} — Giờ đăng ký, xe đã tập và số tiền cần thu.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex flex-col overflow-y-auto min-h-0 p-6 bg-slate-50/50 gap-6">
          {/* Đơn giá theo hạng xe */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm shrink-0">
            <h3 className="text-sm font-semibold text-slate-800 mb-1">Đơn giá theo hạng xe</h3>
            <p className="text-xs text-slate-400 mb-4">Áp dụng tính tiền thu giáo viên/đầu mối theo giờ tập (đồng/giờ).</p>
            {loading ? (
              <div className="text-center py-6">
                <Loader2 className="w-5 h-5 animate-spin mx-auto text-slate-400" />
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {HANG_XE_ORDER.map((hang) => (
                  <div key={hang} className="space-y-1">
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Hạng {hang}</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        value={rateInputs[hang] ?? ""}
                        onChange={(e) => setRateInputs((prev) => ({ ...prev, [hang]: e.target.value }))}
                        className="w-full h-9 border border-slate-200 rounded-md px-2 text-sm text-slate-900 bg-slate-50 focus:bg-white"
                      />
                      <Button
                        size="icon"
                        variant="outline"
                        disabled={savingHang === hang}
                        onClick={() => handleSaveRate(hang)}
                        className="h-9 w-9 shrink-0 text-violet-600 border-violet-200 hover:bg-violet-50"
                        title="Lưu đơn giá"
                      >
                        {savingHang === hang ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Theo giáo viên / đầu mối */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden shrink-0">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                <User className="w-4 h-4 text-violet-500" /> Theo giáo viên / đầu mối
              </h3>
              <span className="text-sm font-bold text-violet-700">
                {registrantFilter ? "Tổng thu (đã lọc)" : "Tổng thu"}: {formatMoney(totalFee)}
              </span>
            </div>
            <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-400 shrink-0" />
              <SearchableSelect
                options={registrantOptions}
                value={registrantFilter}
                onChange={setRegistrantFilter}
                placeholder="Tất cả giáo viên / đầu mối"
                searchPlaceholder="Tìm theo tên..."
                className="max-w-xs"
              />
            </div>
            {filteredSummary.length === 0 ? (
              <div className="px-5 py-6 text-center text-sm text-slate-400">
                {registrantSummary.length === 0 ? "Chưa có lượt đăng ký nào trong ngày này." : "Không có dữ liệu cho người được chọn."}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs font-semibold text-slate-500 bg-slate-50 uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-2">Tên</th>
                      <th className="px-4 py-2">Loại</th>
                      <th className="px-4 py-2">Chi tiết giờ theo hạng</th>
                      <th className="px-4 py-2 text-center">Tổng giờ</th>
                      <th className="px-4 py-2 text-right">Số tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSummary.map((r, i) => (
                      <tr key={i} className="hover:bg-violet-50/40">
                        <td className="px-4 py-2 font-semibold text-slate-700">{r.name}</td>
                        <td className="px-4 py-2 text-slate-500">{r.type === "teacher" ? "Giáo viên" : "Đầu mối"}</td>
                        <td className="px-4 py-2">
                          <div className="flex flex-wrap gap-1">
                            {Array.from(r.byHang.entries()).map(([hang, hrs]) => (
                              <span key={hang} className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-xs font-semibold whitespace-nowrap">
                                {hang}: {hrs}H
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-2 text-center font-bold text-slate-700 whitespace-nowrap">{r.totalHours}H</td>
                        <td className="px-4 py-2 text-right font-bold text-violet-700 whitespace-nowrap">{formatMoney(r.fee)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Số xe tập theo khung giờ */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden shrink-0">
            <div className="px-5 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                <Car className="w-4 h-4 text-violet-500" /> Số xe tập theo khung giờ
              </h3>
            </div>
            {hourStats.length === 0 ? (
              <div className="px-5 py-6 text-center text-sm text-slate-400">Chưa có sân thi nào được mở cho ngày này.</div>
            ) : (
              <div className="p-5 space-y-2">
                {hourStats.map(({ hour, count }) => (
                  <div key={hour} className="flex items-center gap-3">
                    <span className="text-xs font-semibold text-slate-500 w-16 shrink-0">
                      {hour}H-{hour + 1}H
                    </span>
                    <div className="flex-1 h-5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-violet-500 rounded-full transition-all"
                        style={{ width: `${(count / maxHourCount) * 100}%` }}
                      />
                    </div>
                    <span className="text-xs font-bold text-slate-700 w-10 text-right shrink-0">{count} xe</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

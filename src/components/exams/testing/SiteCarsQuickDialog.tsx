"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SlidersHorizontal, Check, Ban, Loader2, Clock, AlertTriangle } from "lucide-react";
import { ExamCar } from "@/actions/testing/exam-resources.actions";
import {
  getSitePracticeDays,
  upsertPracticeDaysBatch,
  PracticeDay,
  SiteDayBookingCount,
} from "@/actions/testing/practice-days.actions";
import { formatDateShortVN, hangBadgeColor } from "./practice-grid-utils";

export default function SiteCarsQuickDialog({
  open,
  onOpenChange,
  siteId,
  siteName,
  currentDateISO,
  siteCars,
  onOpenCarHourCut,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  siteId: number;
  siteName: string;
  currentDateISO: string;
  siteCars: ExamCar[];
  onOpenCarHourCut?: (car: ExamCar) => void;
  onSaved: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [openedDays, setOpenedDays] = useState<PracticeDay[]>([]);
  const [bookingCounts, setBookingCounts] = useState<SiteDayBookingCount[]>([]);
  const [dayCarMap, setDayCarMap] = useState<Record<string, number[]>>({});

  const allCarIds = useMemo(() => siteCars.map((c) => c.id), [siteCars]);

  useEffect(() => {
    if (!open || !siteId) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      const res = await getSitePracticeDays(siteId);
      if (cancelled) return;

      const allDays = res.success ? res.data || [] : [];
      const upcoming = allDays.filter((d) => d.practice_date >= currentDateISO);
      const list =
        upcoming.length > 0
          ? upcoming.some((d) => d.practice_date === currentDateISO)
            ? upcoming
            : [...allDays.filter((d) => d.practice_date === currentDateISO), ...upcoming]
          : allDays.slice(-6);

      setOpenedDays(list);
      setBookingCounts(res.bookingCounts || []);

      const map: Record<string, number[]> = {};
      for (const d of list) {
        map[d.practice_date] = d.allowed_car_ids ? [...d.allowed_car_ids] : [...allCarIds];
      }
      setDayCarMap(map);
      setLoading(false);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [open, siteId, currentDateISO, allCarIds]);

  const pendingMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of bookingCounts) {
      if (b.pending_count > 0) m.set(`${b.practice_date}_${b.exam_car_id}`, b.pending_count);
    }
    return m;
  }, [bookingCounts]);

  const toggleCarOnDate = (dt: string, carId: number) => {
    setDayCarMap((prev) => {
      const cur = prev[dt] || [...allCarIds];
      return {
        ...prev,
        [dt]: cur.includes(carId) ? cur.filter((id) => id !== carId) : [...cur, carId],
      };
    });
  };

  const affectedPending = useMemo(() => {
    let total = 0;
    for (const d of openedDays) {
      const allowed = new Set(dayCarMap[d.practice_date] || allCarIds);
      for (const c of siteCars) {
        if (!allowed.has(c.id)) {
          total += pendingMap.get(`${d.practice_date}_${c.id}`) || 0;
        }
      }
    }
    return total;
  }, [openedDays, dayCarMap, allCarIds, siteCars, pendingMap]);

  const handleSave = async () => {
    if (openedDays.length === 0) return;
    if (affectedPending > 0) {
      if (
        !confirm(
          `Có ${affectedPending} ca đang chờ tập trên các xe vừa cắt. Hệ thống sẽ chuyển các ca này sang "Đã hủy". Tiếp tục lưu?`
        )
      ) {
        return;
      }
    }
    setSaving(true);
    const res = await upsertPracticeDaysBatch({
      examSiteId: siteId,
      dayCars: openedDays.map((d) => ({
        date: d.practice_date,
        allowedCarIds: dayCarMap[d.practice_date] ?? allCarIds,
      })),
      cancelPendingForRemovedCars: true,
    });
    setSaving(false);
    if (res.success) {
      onOpenChange(false);
      onSaved();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[88vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold text-slate-800">
                  Điều chỉnh nhanh xe tập — Sân {siteName}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  Bật/tắt xe trên các ngày đã mở hoặc bấm &ldquo;Cắt giờ&rdquo; để khóa lẻ khung giờ của từng xe.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="overflow-y-auto min-h-0 p-5 bg-white space-y-4">
          {loading ? (
            <div className="py-10 flex items-center justify-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : openedDays.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">Chưa có ngày tập nào mở cho sân này.</div>
          ) : (
            <div className="overflow-x-auto overflow-y-hidden rounded-xl border border-slate-200">
              <table className="w-full text-sm border-collapse">
                <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2.5 text-left text-xs font-bold uppercase border-r border-slate-200 min-w-[180px]">
                      Xe sát hạch
                    </th>
                    {openedDays.map((d, idx) => (
                      <th key={d.practice_date} className="px-3 py-2 text-center min-w-[92px] border-l border-slate-200">
                        <div className="text-[10px] font-bold text-indigo-600 uppercase">Ngày {idx + 1}</div>
                        <div className="text-xs font-extrabold text-slate-800 whitespace-nowrap">
                          {formatDateShortVN(d.practice_date)}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {siteCars.map((car) => (
                    <tr key={car.id} className="hover:bg-slate-50/80">
                      <td className="sticky left-0 z-10 bg-white px-3 py-2.5 border-r border-slate-200">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-slate-800 text-sm whitespace-nowrap">
                              {car.so_xe ? `Số ${car.so_xe}` : car.bien_so}
                            </div>
                            <div className="text-[11px] text-slate-500">{car.bien_so}</div>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${hangBadgeColor(car.hang_xe)}`}>
                              {car.hang_xe}
                            </span>
                            {onOpenCarHourCut && (
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenChange(false);
                                  onOpenCarHourCut(car);
                                }}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                              >
                                <Clock className="w-2.5 h-2.5" /> Cắt giờ lẻ
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                      {openedDays.map((d) => {
                        const isAllowed = (dayCarMap[d.practice_date] || allCarIds).includes(car.id);
                        const blockedCnt = d.blocked_car_hours?.[String(car.id)]?.length || 0;
                        return (
                          <td key={d.practice_date} className="px-2 py-2 text-center border-l border-slate-100">
                            <button
                              type="button"
                              onClick={() => toggleCarOnDate(d.practice_date, car.id)}
                              className={`w-full py-1.5 px-2 rounded-lg border text-xs font-bold flex flex-col items-center justify-center transition-all cursor-pointer ${
                                isAllowed
                                  ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                                  : "bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100"
                              }`}
                            >
                              <span className="inline-flex items-center gap-1">
                                {isAllowed ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 stroke-[2.5]" /> Mở tập
                                  </>
                                ) : (
                                  <>
                                    <Ban className="w-3.5 h-3.5" /> Đã cắt
                                  </>
                                )}
                              </span>
                              {isAllowed && blockedCnt > 0 && (
                                <span className="text-[9px] font-semibold text-amber-700">Khóa {blockedCnt}H</span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {affectedPending > 0 && (
            <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                Sẽ tự động chuyển <strong>{affectedPending} ca đang chờ tập</strong> trên xe bị cắt sang <strong>Đã hủy</strong>.
              </span>
            </div>
          )}
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex justify-end gap-2.5">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving || loading || openedDays.length === 0}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
          >
            {saving ? "Đang lưu..." : "Lưu thay đổi"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Ban, Check, Loader2, AlertTriangle, Unlock } from "lucide-react";
import { YardCar } from "@/actions/yard-practice/yard-resources.actions";
import {
  getCarCutStatusInRange,
  updateCarCutByDates,
} from "@/actions/yard-practice/yard-overrides.actions";
import {
  addDaysISO,
  buildDateRangeISO,
  expandBetweenDatesISO,
  formatDateShortVN,
  formatDateISO,
  hangBadgeColor,
} from "./yard-grid-utils";

export default function YardQuickCarCutDialog({
  open,
  onOpenChange,
  car,
  siteId,
  siteName,
  currentDateISO,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  car: YardCar | null;
  siteId: number;
  siteName: string;
  currentDateISO: string;
  onSaved: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Danh sách 14 ngày tính từ ngày đang xem (hoặc hôm nay) để chọn nhanh
  const baseStartISO = useMemo(() => {
    const today = formatDateISO(new Date());
    return currentDateISO < today ? currentDateISO : today;
  }, [currentDateISO]);

  const quickDates = useMemo(() => {
    const list = buildDateRangeISO(baseStartISO, 14);
    if (!list.includes(currentDateISO)) {
      return [currentDateISO, ...list].sort();
    }
    return list;
  }, [baseStartISO, currentDateISO]);

  // dateISO -> true (cắt xe) / false (mở xe bình thường)
  const [dateCutMap, setDateCutMap] = useState<Record<string, boolean>>({});
  const [bookingCountMap, setBookingCountMap] = useState<Record<string, number>>({});

  // Chọn nhanh theo khoảng ngày tùy ý
  const [rangeFrom, setRangeFrom] = useState(currentDateISO);
  const [rangeTo, setRangeTo] = useState(addDaysISO(currentDateISO, 2));

  useEffect(() => {
    if (!open || !car || !siteId) return;
    setRangeFrom(currentDateISO);
    setRangeTo(addDaysISO(currentDateISO, 2));

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const fromISO = quickDates[0];
      const toISO = quickDates[quickDates.length - 1];
      const res = await getCarCutStatusInRange({
        carId: car.id,
        siteId,
        fromDateISO: fromISO,
        toDateISO: toISO,
      });
      if (cancelled) return;

      const cutSet = new Set(res.cutDates || []);
      const nextMap: Record<string, boolean> = {};
      for (const d of quickDates) {
        nextMap[d] = cutSet.has(d);
      }
      setDateCutMap(nextMap);
      setBookingCountMap(res.bookingCountMap || {});
      setLoading(false);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [open, car, siteId, currentDateISO, quickDates]);

  const toggleDateCut = (dateISO: string) => {
    setDateCutMap((prev) => ({ ...prev, [dateISO]: !prev[dateISO] }));
  };

  const applyRangeAction = (shouldCut: boolean) => {
    const dates = expandBetweenDatesISO(rangeFrom, rangeTo, 60);
    if (dates.length === 0) {
      alert("Khoảng ngày không hợp lệ!");
      return;
    }
    setDateCutMap((prev) => {
      const next = { ...prev };
      for (const d of dates) {
        next[d] = shouldCut;
      }
      return next;
    });
  };

  // Đếm tổng số ca Đã đăng ký trên những ngày đang được chọn CẮT
  const affectedBookingsCount = useMemo(() => {
    let total = 0;
    for (const [d, isCut] of Object.entries(dateCutMap)) {
      if (isCut && bookingCountMap[d]) {
        total += bookingCountMap[d];
      }
    }
    return total;
  }, [dateCutMap, bookingCountMap]);

  const allShownDates = useMemo(() => Object.keys(dateCutMap).sort(), [dateCutMap]);
  const totalCutDays = useMemo(
    () => Object.values(dateCutMap).filter(Boolean).length,
    [dateCutMap]
  );

  const handleSave = async () => {
    if (!car) return;
    let cancelPending = false;
    if (affectedBookingsCount > 0) {
      const ok = confirm(
        `Có ${affectedBookingsCount} ca đặt trước trên xe ${car.bien_so} rơi vào ngày bạn chọn CẮT XE.\nNhấn OK để tự động chuyển các ca này sang "Đã hủy" và lưu cấu hình cắt xe.`
      );
      if (!ok) return;
      cancelPending = true;
    }

    setSaving(true);
    const res = await updateCarCutByDates({
      carId: car.id,
      siteId,
      dateCutMap,
      cancelPendingOnCutDates: cancelPending,
    });
    setSaving(false);

    if (res.success) {
      onSaved();
      onOpenChange(false);
    } else {
      alert("Lỗi khi lưu cấu hình cắt xe: " + res.error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-rose-50 text-rose-600 border border-rose-100 shrink-0">
                <Ban className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2 flex-wrap">
                  <span>Cắt nguyên xe theo ngày</span>
                  {car && (
                    <span className={`text-xs px-2 py-0.5 rounded-md border font-bold ${hangBadgeColor(car.hang_xe)}`}>
                      {car.so_xe ? `Số ${car.so_xe} · ` : ""}
                      {car.bien_so} (Hạng {car.hang_xe})
                    </span>
                  )}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  {siteName} — Chọn ngày cần tạm ngưng nguyên chiếc xe này (bảo dưỡng / đi công tác). Không cắt khung giờ lẻ.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="p-5 sm:p-6 bg-white space-y-5 max-h-[70vh] overflow-y-auto">
          {loading ? (
            <div className="py-12 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
            </div>
          ) : (
            <>
              {/* Thao tác nhanh ngày đang xem */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-700">
                  Ngày đang xem (<b>{formatDateShortVN(currentDateISO)}</b>):{" "}
                  {dateCutMap[currentDateISO] ? (
                    <span className="font-bold text-rose-600">Đang cắt nghỉ nguyên ngày</span>
                  ) : (
                    <span className="font-bold text-emerald-600">Đang mở tập bình thường</span>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={dateCutMap[currentDateISO] ? "outline" : "default"}
                  onClick={() => toggleDateCut(currentDateISO)}
                  className={
                    dateCutMap[currentDateISO]
                      ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs h-8"
                      : "bg-rose-600 hover:bg-rose-700 text-white text-xs h-8"
                  }
                >
                  {dateCutMap[currentDateISO] ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Mở lại ngày này</span>
                    </>
                  ) : (
                    <>
                      <Ban className="w-3.5 h-3.5" />
                      <span>Cắt xe ngày này</span>
                    </>
                  )}
                </Button>
              </div>

              {/* Chọn trên lưới 14 ngày tới */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Bấm chọn các ngày muốn CẮT XE ({totalCutDays} ngày đang cắt)
                  </label>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {allShownDates.map((d) => {
                    const isCut = Boolean(dateCutMap[d]);
                    const isCurrent = d === currentDateISO;
                    const bkCount = bookingCountMap[d] || 0;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => toggleDateCut(d)}
                        className={`flex flex-col items-center justify-center px-2.5 py-2 rounded-xl border text-xs transition-all cursor-pointer ${
                          isCut
                            ? "bg-rose-50 border-rose-300 text-rose-800 shadow-xs"
                            : "bg-emerald-50/40 border-slate-200 text-slate-700 hover:border-indigo-300"
                        } ${isCurrent ? "ring-2 ring-indigo-500/40" : ""}`}
                      >
                        <span className="font-bold">{formatDateShortVN(d)}</span>
                        <span
                          className={`text-[10px] mt-0.5 font-semibold ${
                            isCut ? "text-rose-600" : "text-emerald-600"
                          }`}
                        >
                          {isCut ? "⛔ Đã cắt xe" : "✓ Mở tập"}
                        </span>
                        {bkCount > 0 && (
                          <span className="text-[10px] text-amber-700 font-semibold mt-0.5">
                            ({bkCount} ca đặt)
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cắt nhanh theo khoảng ngày dài (ví dụ đi đại tu 5 ngày) */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="text-xs font-bold text-slate-700">Cắt / Mở nhanh theo khoảng ngày</div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-[138px]">
                    <DateInput
                      value={rangeFrom}
                      onChange={(e) => setRangeFrom(e.target.value)}
                      className="h-9 text-xs font-medium"
                    />
                  </div>
                  <span className="text-xs text-slate-400">đến</span>
                  <div className="w-[138px]">
                    <DateInput
                      value={rangeTo}
                      onChange={(e) => setRangeTo(e.target.value)}
                      className="h-9 text-xs font-medium"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => applyRangeAction(true)}
                    className="h-9 text-xs border-rose-200 text-rose-700 hover:bg-rose-50"
                  >
                    Cắt khoảng này
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => applyRangeAction(false)}
                    className="h-9 text-xs border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                  >
                    Mở khoảng này
                  </Button>
                </div>
              </div>

              {affectedBookingsCount > 0 && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Đang có <b>{affectedBookingsCount} ca đặt trước</b> trên các ngày bị cắt. Khi lưu, hệ thống sẽ hỏi xác nhận tự động hủy các ca chờ này.
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving || loading}
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>Lưu cấu hình cắt xe</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

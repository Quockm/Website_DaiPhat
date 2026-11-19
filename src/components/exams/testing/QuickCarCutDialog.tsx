"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Clock,
  Ban,
  Check,
  Loader2,
  AlertTriangle,
  Lock,
  Unlock,
} from "lucide-react";
import { ExamCar } from "@/actions/testing/exam-resources.actions";
import {
  getSitePracticeDays,
  updateSingleCarCutConfig,
  PracticeDay,
  SiteDayPendingSlot,
} from "@/actions/testing/practice-days.actions";
import { formatDateShortVN, formatDateFullVN, hangBadgeColor } from "./practice-grid-utils";

export default function QuickCarCutDialog({
  open,
  onOpenChange,
  car,
  siteId,
  siteName,
  startHour,
  endHour,
  currentDateISO,
  initialTab = "hours",
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  car: ExamCar | null;
  siteId: number;
  siteName: string;
  startHour: number;
  endHour: number;
  currentDateISO: string;
  initialTab?: "hours" | "days";
  onSaved: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"hours" | "days">(initialTab);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [siteDays, setSiteDays] = useState<PracticeDay[]>([]);
  const [pendingSlots, setPendingSlots] = useState<SiteDayPendingSlot[]>([]);

  // Cho Tab 1 ("Cắt khung giờ tập"): chọn 1 hoặc nhiều ngày áp dụng + tập các giờ bị cắt
  const [targetDatesForHours, setTargetDatesForHours] = useState<string[]>([currentDateISO]);
  const [blockedHoursSet, setBlockedHoursSet] = useState<number[]>([]);

  // Cho Tab 2 ("Cắt nguyên xe theo ngày"): map date -> allowCar (true = mở, false = cắt)
  const [dayAllowMap, setDayAllowMap] = useState<Record<string, boolean>>({});

  const hours = useMemo(
    () => Array.from({ length: Math.max(0, endHour - startHour) }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  useEffect(() => {
    if (!open || !car || !siteId) return;
    setActiveTab(initialTab);
    setTargetDatesForHours([currentDateISO]);
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      const res = await getSitePracticeDays(siteId);
      if (cancelled) return;

      const allDays = res.success ? res.data || [] : [];
      // Hiển thị các ngày từ ngày đang xem trở đi (hoặc các ngày gần nhất)
      const upcoming = allDays.filter((d) => d.practice_date >= currentDateISO);
      const relevant =
        upcoming.length > 0
          ? upcoming.some((d) => d.practice_date === currentDateISO)
            ? upcoming
            : [
                ...allDays.filter((d) => d.practice_date === currentDateISO),
                ...upcoming,
              ]
          : allDays.slice(-6);

      setSiteDays(relevant);
      setPendingSlots((res.pendingSlots || []).filter((s) => s.exam_car_id === car.id));

      // Khởi tạo giờ bị khóa của ngày đang xem
      const currentPd = allDays.find((d) => d.practice_date === currentDateISO);
      const initialBlocked = currentPd?.blocked_car_hours?.[String(car.id)] || [];
      setBlockedHoursSet([...initialBlocked]);

      // Khởi tạo trạng thái mở/cắt nguyên xe theo từng ngày
      const allowObj: Record<string, boolean> = {};
      for (const d of relevant) {
        allowObj[d.practice_date] = d.allowed_car_ids ? d.allowed_car_ids.includes(car.id) : true;
      }
      setDayAllowMap(allowObj);
      setLoading(false);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [open, car, siteId, currentDateISO, initialTab]);

  const toggleHourBlocked = (h: number) => {
    setBlockedHoursSet((prev) => (prev.includes(h) ? prev.filter((x) => x !== h) : [...prev, h].sort((a, b) => a - b)));
  };

  const applyHourPreset = (predicate: (h: number) => boolean, shouldBlock: boolean) => {
    setBlockedHoursSet((prev) => {
      const set = new Set(prev);
      for (const h of hours) {
        if (predicate(h)) {
          if (shouldBlock) set.add(h);
          else set.delete(h);
        }
      }
      return Array.from(set).sort((a, b) => a - b);
    });
  };

  const toggleTargetDate = (dt: string) => {
    setTargetDatesForHours((prev) => {
      if (prev.includes(dt)) {
        return prev.length > 1 ? prev.filter((x) => x !== dt) : prev;
      }
      return [...prev, dt].sort();
    });
  };

  // Kiểm tra các ca "Đã đăng ký" sẽ bị hủy do cắt giờ / cắt nguyên xe
  const affectedSlotsInHoursTab = useMemo(() => {
    const dateSet = new Set(targetDatesForHours);
    return pendingSlots.filter((s) => {
      if (!dateSet.has(s.practice_date)) return false;
      for (let hh = s.start_hour; hh < s.start_hour + s.duration_hours; hh++) {
        if (blockedHoursSet.includes(hh)) return true;
      }
      return false;
    });
  }, [pendingSlots, targetDatesForHours, blockedHoursSet]);

  const affectedSlotsInDaysTab = useMemo(() => {
    return pendingSlots.filter((s) => dayAllowMap[s.practice_date] === false);
  }, [pendingSlots, dayAllowMap]);

  const handleSave = async () => {
    if (!car) return;

    const affected = activeTab === "hours" ? affectedSlotsInHoursTab : affectedSlotsInDaysTab;
    if (affected.length > 0) {
      const ok = confirm(
        `Có ${affected.length} ca đang ở trạng thái "Đã đăng ký" trùng vào khung giờ/ngày vừa cắt. Hệ thống sẽ tự chuyển các ca này sang "Đã hủy". Bạn có chắc chắn tiếp tục?`
      );
      if (!ok) return;
    }

    setSaving(true);
    const res =
      activeTab === "hours"
        ? await updateSingleCarCutConfig({
            examSiteId: siteId,
            carId: car.id,
            updates: targetDatesForHours.map((dt) => ({
              date: dt,
              blockedHours: blockedHoursSet,
            })),
          })
        : await updateSingleCarCutConfig({
            examSiteId: siteId,
            carId: car.id,
            updates: siteDays.map((d) => ({
              date: d.practice_date,
              allowCar: dayAllowMap[d.practice_date] !== false,
            })),
          });
    setSaving(false);

    if (res.success) {
      onOpenChange(false);
      onSaved();
    } else {
      alert("Lỗi cập nhật: " + res.error);
    }
  };

  if (!car) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        {/* Header gọn gàng chuẩn đồng nhất */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-4">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white font-extrabold text-xs whitespace-nowrap shrink-0">
                {car.so_xe ? `Số ${car.so_xe}` : "Xe"}
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2 flex-wrap">
                  <span>Cắt giờ / Cắt lịch xe {car.bien_so}</span>
                  <span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${hangBadgeColor(car.hang_xe)}`}>
                    Hạng {car.hang_xe}
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  Sân thi {siteName} ({startHour}:00 - {endHour}:00)
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        {/* Nội dung chính */}
        <div className="overflow-y-auto min-h-0 p-5 bg-white space-y-4">
          {/* Thanh chuyển chế độ: Cắt giờ lẻ vs Cắt nguyên ngày */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => setActiveTab("hours")}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === "hours"
                  ? "bg-white text-indigo-700 shadow-xs border border-slate-200/80"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Cắt khung giờ tập</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("days")}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === "days"
                  ? "bg-white text-rose-700 shadow-xs border border-slate-200/80"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Ban className="w-3.5 h-3.5" />
              <span>Cắt nguyên xe theo ngày</span>
            </button>
          </div>

          {loading ? (
            <div className="py-10 flex items-center justify-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : activeTab === "hours" ? (
            /* TAB 1: CẮT KHUNG GIỜ TẬP CỦA XE */
            <div className="space-y-4">
              {/* Chọn ngày áp dụng */}
              {siteDays.length > 1 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 block">
                    Áp dụng cho ngày tập ({targetDatesForHours.length} ngày):
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {siteDays.map((d) => {
                      const checked = targetDatesForHours.includes(d.practice_date);
                      return (
                        <button
                          key={d.practice_date}
                          type="button"
                          onClick={() => toggleTargetDate(d.practice_date)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                            checked
                              ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                              : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {formatDateShortVN(d.practice_date)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Chọn nhanh theo buổi */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700">
                    Chạm vào khung giờ để Cắt / Mở lại ({blockedHoursSet.length} giờ đang cắt):
                  </label>
                  {blockedHoursSet.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBlockedHoursSet([])}
                      className="text-xs font-bold text-emerald-600 hover:text-emerald-700 cursor-pointer"
                    >
                      Mở lại tất cả giờ
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 pb-1">
                  <button
                    type="button"
                    onClick={() => applyHourPreset((h) => h < 12, true)}
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 border border-slate-200 cursor-pointer"
                  >
                    Cắt buổi sáng
                  </button>
                  <button
                    type="button"
                    onClick={() => applyHourPreset((h) => h >= 11 && h < 13, true)}
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 border border-slate-200 cursor-pointer"
                  >
                    Cắt nghỉ trưa (11H-13H)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyHourPreset((h) => h >= 12 && h < 17, true)}
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 border border-slate-200 cursor-pointer"
                  >
                    Cắt buổi chiều
                  </button>
                  <button
                    type="button"
                    onClick={() => applyHourPreset((h) => h >= 17, true)}
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 border border-slate-200 cursor-pointer"
                  >
                    Cắt buổi tối
                  </button>
                </div>

                {/* Lưới chọn từng giờ trực quan */}
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {hours.map((h) => {
                    const isBlocked = blockedHoursSet.includes(h);
                    const hasPending = pendingSlots.some(
                      (s) =>
                        targetDatesForHours.includes(s.practice_date) &&
                        s.start_hour <= h &&
                        h < s.start_hour + s.duration_hours
                    );

                    return (
                      <button
                        key={h}
                        type="button"
                        onClick={() => toggleHourBlocked(h)}
                        className={`py-2.5 px-2 rounded-xl border text-center flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                          isBlocked
                            ? "bg-rose-50 border-rose-300 text-rose-700 shadow-2xs"
                            : "bg-emerald-50/50 border-emerald-200 text-slate-800 hover:bg-emerald-50"
                        }`}
                      >
                        <div className="text-xs font-extrabold flex items-center gap-1">
                          {isBlocked ? <Lock className="w-3 h-3 text-rose-600" /> : <Unlock className="w-3 h-3 text-emerald-600" />}
                          <span>
                            {h}H-{h + 1}H
                          </span>
                        </div>
                        <span className={`text-[10px] font-semibold ${isBlocked ? "text-rose-600" : "text-emerald-700"}`}>
                          {isBlocked ? "Đã cắt giờ" : "Đang mở"}
                        </span>
                        {hasPending && (
                          <span className="text-[9px] font-bold px-1 rounded bg-amber-100 text-amber-800">
                            Đang có khách
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {affectedSlotsInHoursTab.length > 0 && (
                <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>
                    Khung giờ vừa cắt đang có <strong>{affectedSlotsInHoursTab.length} ca chờ tập</strong> (
                    {affectedSlotsInHoursTab.map((s) => s.registrant_name).join(", ")}). Khi lưu, các ca này sẽ chuyển sang{" "}
                    <strong>Đã hủy</strong>.
                  </span>
                </div>
              )}
            </div>
          ) : (
            /* TAB 2: CẮT NGUYÊN XE THEO TỪNG NGÀY (GỌN GÀNG, CHỈ TẬP TRUNG VÀO XE NÀY) */
            <div className="space-y-3">
              <div className="text-xs text-slate-600">
                Chọn ngày muốn tạm ngưng <strong>{car.so_xe ? `Xe số ${car.so_xe}` : car.bien_so}</strong> nguyên ngày (ví dụ cắt xe từ ngày thứ 2 và thứ 3):
              </div>

              {siteDays.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">Chưa có ngày tập nào được mở cho sân này.</div>
              ) : (
                <div className="space-y-2">
                  {siteDays.map((d, idx) => {
                    const isAllowed = dayAllowMap[d.practice_date] !== false;
                    const dayPendingCount = pendingSlots.filter((s) => s.practice_date === d.practice_date).length;

                    return (
                      <div
                        key={d.practice_date}
                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                          isAllowed ? "bg-white border-slate-200" : "bg-rose-50/60 border-rose-200"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                              Ngày {idx + 1}
                            </span>
                            <span className="text-sm font-bold text-slate-800 truncate">
                              {formatDateFullVN(d.practice_date)}
                            </span>
                          </div>
                          {dayPendingCount > 0 && (
                            <div className="text-[11px] text-amber-700 font-medium mt-0.5">
                              Đang có {dayPendingCount} ca đã đăng ký trên xe này
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setDayAllowMap((prev) => ({
                              ...prev,
                              [d.practice_date]: !isAllowed,
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                            isAllowed
                              ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                              : "bg-rose-600 border-rose-600 text-white hover:bg-rose-700"
                          }`}
                        >
                          {isAllowed ? (
                            <>
                              <Check className="w-3.5 h-3.5 stroke-[2.5]" /> Đang mở tập
                            </>
                          ) : (
                            <>
                              <Ban className="w-3.5 h-3.5" /> Đã cắt xe
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {affectedSlotsInDaysTab.length > 0 && (
                <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>
                    Sẽ tự động hủy <strong>{affectedSlotsInDaysTab.length} ca chờ tập</strong> của xe này trong các ngày vừa cắt.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end gap-2.5">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Đang lưu...
              </>
            ) : activeTab === "hours" ? (
              "Lưu cấu hình giờ"
            ) : (
              "Lưu trạng thái xe"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

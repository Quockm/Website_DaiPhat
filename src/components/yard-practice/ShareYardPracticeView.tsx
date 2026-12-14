"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  getYardPracticeSchedules,
  addYardPracticeSchedule,
  YardPracticeSchedule,
} from "@/actions/yard-practice/yard-schedules.actions";
import { getVirtualYardDays, YardDayView } from "@/actions/yard-practice/yard-overrides.actions";
import {
  getYardCars,
  getAllTeachersForYardSelect,
  YardCar,
} from "@/actions/yard-practice/yard-resources.actions";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Car,
  ChevronLeft,
  ChevronRight,
  MapPin,
  User,
  Search,
  CheckCircle2,
  QrCode,
  Loader2,
  Pencil,
} from "lucide-react";
import {
  formatDateISO,
  formatDateDisplayFull,
  formatDateShortVN,
  buildDateRangeISO,
  hangBadgeColor,
} from "./yard-grid-utils";
import YardCarQrActionPopup from "./YardCarQrActionPopup";

const SHARE_YARD_TEACHER_KEY = "dp_yard_share_teacher_v1";

export default function ShareYardPracticeView() {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [yardDays, setYardDays] = useState<YardDayView[]>([]);
  const [schedules, setSchedules] = useState<YardPracticeSchedule[]>([]);
  const [allCars, setAllCars] = useState<YardCar[]>([]);
  const [teachers, setTeachers] = useState<Array<{ value: string; label: string; sublabel?: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [savedName, setSavedName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [tempName, setTempName] = useState("");

  const [selectedSiteId, setSelectedSiteId] = useState<number>(0);
  const [hangFilter, setHangFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const [bookingModal, setBookingModal] = useState<{
    open: boolean;
    car: YardCar | null;
    startHour: number;
    endHour: number;
    maxEndHour: number;
  }>({ open: false, car: null, startHour: 6, endHour: 7, maxEndHour: 18 });
  const [modalName, setModalName] = useState("");
  const [saving, setSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [activePopupQrCode, setActivePopupQrCode] = useState<string | null>(
    null
  );

  const dateISO = formatDateISO(selectedDate);
  const todayISO = formatDateISO(new Date());
  const upcomingDates = useMemo(() => buildDateRangeISO(todayISO, 10), [todayISO]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(SHARE_YARD_TEACHER_KEY);
      if (stored?.trim()) setSavedName(stored.trim());
    } catch {
      // ignore
    }
    if (typeof window !== "undefined") {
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
    }
  }, []);

  const persistName = (name: string) => {
    const clean = name.trim().replace(/\s+/g, " ");
    setSavedName(clean);
    setEditingName(false);
    try {
      if (clean) localStorage.setItem(SHARE_YARD_TEACHER_KEY, clean);
    } catch {
      // ignore
    }
  };

  const loadMaster = async () => {
    const [resCars, resTeachers] = await Promise.all([
      getYardCars(),
      getAllTeachersForYardSelect(),
    ]);
    if (resCars.success) setAllCars(resCars.data || []);
    if (resTeachers.success) {
      setTeachers(
        (resTeachers.data || []).map((t) => ({
          value: t.HoTen,
          label: t.HoTen,
          sublabel: t.SDT || undefined,
        }))
      );
    }
  };

  const loadDay = async (silent = false) => {
    if (!silent) setLoading(true);
    const [resDays, resSched] = await Promise.all([
      getVirtualYardDays(dateISO),
      getYardPracticeSchedules(dateISO),
    ]);
    if (resDays.success) setYardDays(resDays.data || []);
    if (resSched.success) setSchedules(resSched.data || []);
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    loadMaster();
  }, []);

  useEffect(() => {
    loadDay(false);
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") loadDay(true);
    }, 8000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateISO]);

  const openSlotBooking = (yd: YardDayView, car: YardCar, hour: number) => {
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
    setModalName(savedName);
    setBookingModal({
      open: true,
      car,
      startHour: hour,
      endHour: Math.min(hour + 1, maxEnd),
      maxEndHour: maxEnd,
    });
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingModal.car) return;
    const cleanName = modalName.trim().replace(/\s+/g, " ");
    if (!cleanName) {
      alert("Vui lòng chọn hoặc nhập họ tên Giáo viên!");
      return;
    }
    const dur = bookingModal.endHour - bookingModal.startHour;
    if (dur <= 0) return;

    setSaving(true);
    const res = await addYardPracticeSchedule({
      registrant_type: "teacher",
      registrant_id: -1,
      registrant_name: cleanName,
      practice_date: dateISO,
      start_hour: bookingModal.startHour,
      duration_hours: dur,
      yard_car_id: bookingModal.car.id,
      booking_source: "share_link",
    });
    setSaving(false);

    if (res.success) {
      persistName(cleanName);
      setBookingModal((prev) => ({ ...prev, open: false }));
      setToastMsg(
        `Đã đặt giữ chỗ ${bookingModal.car.bien_so} (${bookingModal.startHour}:00 - ${bookingModal.endHour}:00). Khi lên xe, vui lòng quét mã QR trên xe để bắt đầu tập!`
      );
      setTimeout(() => setToastMsg(null), 6000);
      loadDay(true);
    } else {
      alert(res.error || "Không thể đặt lịch!");
    }
  };

  const allHangs = useMemo(() => Array.from(new Set(allCars.map((c) => c.hang_xe))).sort(), [allCars]);

  const displayedDays = useMemo(
    () => yardDays.filter((d) => !d.is_closed && (selectedSiteId === 0 || d.yard_site_id === selectedSiteId)),
    [yardDays, selectedSiteId]
  );

  return (
    <div className="min-h-screen bg-slate-100 pb-12">
      {/* HEADER */}
      <div className="bg-slate-900 text-white px-4 py-4 shadow-md sticky top-0 z-30">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2">
              <Car className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>Lịch Thuê Xe Tập Trong Sân</span>
            </h1>
            <p className="text-[11px] text-slate-300">
              Chọn ô giờ trống để đặt trước • Khi nhận/trả xe tại sân, quét mã QR dán trên xe.
            </p>
          </div>

          {savedName && !editingName ? (
            <button
              type="button"
              onClick={() => {
                setTempName(savedName);
                setEditingName(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 text-xs font-bold text-emerald-300 self-start sm:self-auto"
            >
              <User className="w-3.5 h-3.5" />
              <span>GV: {savedName}</span>
              <Pencil className="w-3 h-3 text-slate-400 ml-1" />
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={tempName}
                onChange={(e) => setTempName(e.target.value)}
                placeholder="Nhập tên Giáo viên..."
                className="h-8 rounded-lg px-2.5 text-xs text-slate-900 bg-white font-semibold"
              />
              <Button
                type="button"
                size="sm"
                onClick={() => persistName(tempName)}
                className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
              >
                Lưu
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-3.5 pt-4 space-y-4">
        {toastMsg && (
          <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl p-3.5 text-xs font-semibold flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* CHỌN NGÀY & BỘ LỌC */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex items-center bg-slate-100 rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => {
                  const d = new Date(selectedDate);
                  d.setDate(d.getDate() - 1);
                  setSelectedDate(d);
                }}
                className="p-1.5 rounded-lg hover:bg-white"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 text-xs sm:text-sm font-extrabold text-slate-900">
                {formatDateDisplayFull(selectedDate)}
              </span>
              <button
                type="button"
                onClick={() => {
                  const d = new Date(selectedDate);
                  d.setDate(d.getDate() + 1);
                  setSelectedDate(d);
                }}
                className="p-1.5 rounded-lg hover:bg-white"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="w-[140px]">
              <DateInput
                value={dateISO}
                onChange={(e) =>
                  e.target.value &&
                  setSelectedDate(new Date(e.target.value + "T00:00:00"))
                }
                className="h-9 rounded-xl text-xs font-bold bg-white"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {upcomingDates.map((d, idx) => (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDate(new Date(d + "T00:00:00"))}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${
                  d === dateISO ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {idx === 0 ? `Hôm nay (${formatDateShortVN(d)})` : formatDateShortVN(d)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
            {yardDays.length > 1 && (
              <select
                value={selectedSiteId}
                onChange={(e) => setSelectedSiteId(Number(e.target.value))}
                className="h-9 border border-slate-300 rounded-xl px-2.5 text-xs font-bold bg-white"
              >
                <option value={0}>Tất cả sân tập</option>
                {yardDays.map((yd) => (
                  <option key={yd.yard_site_id} value={yd.yard_site_id}>
                    {yd.ten_san}
                  </option>
                ))}
              </select>
            )}

            {allHangs.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHangFilter(hangFilter === h ? "" : h)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold ${
                  hangFilter === h ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700"
                }`}
              >
                Hạng {h}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setOnlyAvailable((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold ${
                onlyAvailable ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"
              }`}
            >
              Còn giờ trống
            </button>

            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm biển số, số xe, GV..."
                className="w-full h-9 border border-slate-300 rounded-xl pl-8 pr-3 text-xs"
              />
            </div>
          </div>
        </div>

        {/* DANH SÁCH THẺ XE THEO TỪNG SÂN */}
        {loading ? (
          <div className="py-16 text-center">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
          </div>
        ) : (
          displayedDays.map((yd) => {
            const cutSet = new Set(yd.disabled_car_ids);
            const hours = Array.from(
              { length: Math.max(0, yd.end_hour - yd.start_hour) },
              (_, i) => yd.start_hour + i
            );
            const q = searchQuery.trim().toLowerCase();

            const siteCars = allCars.filter((c) => {
              if (!c.is_active || c.yard_site_id !== yd.yard_site_id) return false;
              if (cutSet.has(c.id)) return false; // Ẩn xe bị cắt nghỉ trong ngày
              if (hangFilter && c.hang_xe !== hangFilter) return false;

              const carBookings = schedules.filter(
                (s) => s.yard_car_id === c.id && s.status !== "Đã hủy"
              );
              if (onlyAvailable) {
                const hasFree = hours.some(
                  (h) => !carBookings.some((b) => b.start_hour <= h && h < b.start_hour + b.duration_hours)
                );
                if (!hasFree) return false;
              }
              if (q) {
                const mCar =
                  c.bien_so.toLowerCase().includes(q) ||
                  (c.so_xe || "").toLowerCase().includes(q) ||
                  (c.ten_xe || "").toLowerCase().includes(q);
                const mBk = carBookings.some((b) => b.registrant_name.toLowerCase().includes(q));
                if (!mCar && !mBk) return false;
              }
              return true;
            });

            return (
              <div key={yd.yard_site_id} className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 font-extrabold text-sm text-slate-800">
                    <MapPin className="w-4 h-4 text-emerald-600" />
                    <span>{yd.ten_san}</span>
                    <span className="text-xs font-medium text-slate-500">
                      ({yd.start_hour}:00 – {yd.end_hour}:00)
                    </span>
                  </div>
                  <span className="text-xs font-bold text-slate-500">{siteCars.length} xe mở</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {siteCars.map((car) => {
                    const carBookings = schedules.filter(
                      (s) => s.yard_car_id === car.id && s.status !== "Đã hủy"
                    );
                    const liveBk = carBookings.find((b) => b.status === "Đang tập");

                    return (
                      <div
                        key={car.id}
                        className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                              <span>{car.so_xe ? `Xe số ${car.so_xe}` : car.bien_so}</span>
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${hangBadgeColor(
                                  car.hang_xe
                                )}`}
                              >
                                Hạng {car.hang_xe}
                              </span>
                            </div>
                            {car.so_xe && <div className="text-xs text-slate-500">{car.bien_so}</div>}
                            {car.ten_xe && (
                              <div className="text-xs font-semibold text-indigo-700 mt-0.5">{car.ten_xe}</div>
                            )}
                          </div>

                          {dateISO === todayISO && (
                            <button
                              type="button"
                              onClick={() => setActivePopupQrCode(car.qr_code)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold cursor-pointer"
                            >
                              <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Check-in / Out</span>
                            </button>
                          )}
                        </div>

                        {liveBk && (
                          <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-bold flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                            <span>
                              Đang tập: {liveBk.registrant_name} (Vào {liveBk.check_in_hm})
                            </span>
                          </div>
                        )}

                        {/* Lưới chọn nhanh từng khung giờ */}
                        <div className="grid grid-cols-4 gap-1.5">
                          {hours.map((h) => {
                            const bk = carBookings.find(
                              (b) => b.start_hour <= h && h < b.start_hour + b.duration_hours
                            );
                            if (bk) {
                              const isLive = bk.status === "Đang tập";
                              return (
                                <div
                                  key={h}
                                  className={`px-1.5 py-2 rounded-xl border text-center text-[11px] leading-tight ${
                                    isLive
                                      ? "bg-amber-100 border-amber-300 text-amber-950 font-bold"
                                      : "bg-slate-100 border-slate-200 text-slate-500"
                                  }`}
                                  title={`${bk.registrant_name} (${bk.status})`}
                                >
                                  <div className="font-bold">{h}h-{h + 1}h</div>
                                  <div className="truncate text-[10px]">{bk.registrant_name}</div>
                                </div>
                              );
                            }

                            return (
                              <button
                                key={h}
                                type="button"
                                onClick={() => openSlotBooking(yd, car, h)}
                                className="px-1.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100 text-emerald-800 text-center text-[11px] font-bold transition-colors cursor-pointer"
                              >
                                <div>{h}h-{h + 1}h</div>
                                <div className="text-[10px] text-emerald-600">+ Đặt</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* DIALOG ĐẶT GIỮ CHỖ TRƯỚC */}
      <Dialog
        open={bookingModal.open}
        onOpenChange={(open) => setBookingModal((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-sm rounded-2xl p-5 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-slate-900">
              Đặt giữ chỗ xe tập trong sân
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {bookingModal.car && (
                <span>
                  {bookingModal.car.so_xe ? `Xe số ${bookingModal.car.so_xe} · ` : ""}
                  <b>{bookingModal.car.bien_so}</b> — {formatDateDisplayFull(selectedDate)}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmBooking} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase block">
                Chọn hoặc nhập tên Giáo viên <span className="text-rose-500">*</span>
              </label>
              {teachers.length > 0 && (
                <SearchableSelect
                  options={teachers}
                  value={modalName}
                  onChange={setModalName}
                  placeholder="-- Chọn nhanh từ danh sách GV --"
                  searchPlaceholder="Gõ tên hoặc SĐT..."
                />
              )}
              <input
                type="text"
                value={modalName}
                onChange={(e) => setModalName(e.target.value)}
                placeholder="Hoặc gõ trực tiếp họ tên Giáo viên..."
                className="w-full h-10 border border-slate-300 rounded-xl px-3 text-sm font-semibold mt-1.5"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">Bắt đầu</label>
                <div className="h-10 rounded-xl bg-slate-100 px-3 flex items-center text-sm font-bold">
                  {bookingModal.startHour}:00
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">Kết thúc</label>
                <select
                  value={bookingModal.endHour}
                  onChange={(e) =>
                    setBookingModal((prev) => ({ ...prev, endHour: Number(e.target.value) }))
                  }
                  className="w-full h-10 border border-slate-300 rounded-xl px-2.5 text-sm font-bold bg-white"
                >
                  {Array.from(
                    { length: Math.max(1, bookingModal.maxEndHour - bookingModal.startHour) },
                    (_, i) => bookingModal.startHour + i + 1
                  ).map((eh) => (
                    <option key={eh} value={eh}>
                      {eh}:00 ({eh - bookingModal.startHour} giờ)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBookingModal((prev) => ({ ...prev, open: false }))}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Xác nhận đặt xe</span>
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <YardCarQrActionPopup
        qrCode={activePopupQrCode}
        onClose={() => setActivePopupQrCode(null)}
        onCompleted={(info) => {
          if (info) {
            setToastMsg(info.message);
            setTimeout(() => setToastMsg(null), 5000);
          }
          void loadDay(true);
        }}
      />
    </div>
  );
}

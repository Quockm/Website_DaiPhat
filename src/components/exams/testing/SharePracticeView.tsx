"use client";

import React, { useEffect, useMemo, useState } from "react";
import { getCarPracticeSchedules, addCarPracticeSchedule, CarPracticeSchedule } from "@/actions/testing/car-practice.actions";
import { getPracticeDays, PracticeDay } from "@/actions/testing/practice-days.actions";
import { getExamCars, getExamSites, ExamCar, ExamSite } from "@/actions/testing/exam-resources.actions";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Car, ChevronLeft, ChevronRight, MapPin, User, Clock, CalendarCheck } from "lucide-react";
import {
  STATUS_STYLES,
  groupCarsByHang,
  colorForRegistrant,
  abbreviateRegistrantName,
  formatDateISO,
  formatDateDisplayFull,
  hangBadgeColor,
} from "./practice-grid-utils";

export default function SharePracticeView() {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [practiceDays, setPracticeDays] = useState<PracticeDay[]>([]);
  const [schedules, setSchedules] = useState<CarPracticeSchedule[]>([]);
  const [allCars, setAllCars] = useState<ExamCar[]>([]);
  const [allSites, setAllSites] = useState<ExamSite[]>([]);
  const [loading, setLoading] = useState(true);

  // Bộ lọc hạng xe đang chọn theo từng sân thi (key = practice_day id, "" = tất cả hạng)
  const [hangFilter, setHangFilter] = useState<Record<number, string>>({});

  // Dialog đăng ký khung giờ (yêu cầu nhập tên trước)
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [registrantName, setRegistrantName] = useState("");
  const [form, setForm] = useState({ exam_car_id: 0, start_hour: 0, end_hour: 0 });

  const [detailItem, setDetailItem] = useState<CarPracticeSchedule | null>(null);

  const dateISO = formatDateISO(selectedDate);

  const loadMasterData = async () => {
    const [resCars, resSites] = await Promise.all([getExamCars(), getExamSites()]);
    if (resCars.success) setAllCars(resCars.data || []);
    if (resSites.success) setAllSites(resSites.data || []);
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
    loadDayData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateISO]);

  // Tự động làm mới ngầm để các giáo viên khác thấy khung giờ vừa được đăng ký mà không cần tải lại trang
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
          (a.so_xe || "").localeCompare(b.so_xe || "", undefined, { numeric: true }) || a.bien_so.localeCompare(b.bien_so)
      );
    }
    return map;
  }, [allCars]);

  const getCarSchedules = (carId: number) => schedules.filter((s) => s.exam_car_id === carId).sort((a, b) => a.start_hour - b.start_hour);

  const openForm = (carId: number, hour: number, maxEndHour: number) => {
    setRegistrantName("");
    setForm({ exam_car_id: carId, start_hour: hour, end_hour: Math.min(hour + 1, maxEndHour) });
    setFormOpen(true);
  };

  const handleSave = async () => {
    const name = registrantName.trim();
    if (!name) {
      alert("Vui lòng nhập tên giáo viên trước khi đăng ký!");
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
      setFormOpen(false);
      loadDayData();
    } else {
      alert("Lỗi đăng ký: " + res.error);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-3 sm:p-6">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex items-center gap-2 text-slate-800">
          <CalendarCheck className="w-6 h-6 text-sky-600 shrink-0" />
          <h1 className="text-lg sm:text-xl font-bold">Lịch tập xe — Đăng ký khung giờ</h1>
        </div>
        <p className="text-sm text-slate-500">
          Chạm vào một khung giờ còn trống để đăng ký. Bạn sẽ được yêu cầu nhập tên trước khi đăng ký thành công.
        </p>

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-3 sm:p-4 border-b border-slate-200 bg-slate-50 flex flex-col items-center gap-2">
            <div className="flex items-center gap-2 w-full sm:w-fit">
              <button
                onClick={() =>
                  setSelectedDate((d) => {
                    const nd = new Date(d);
                    nd.setDate(nd.getDate() - 1);
                    return nd;
                  })
                }
                className="h-11 w-11 flex items-center justify-center bg-white hover:bg-slate-100 rounded-lg border border-slate-200 text-slate-600 shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <input
                type="date"
                value={dateISO}
                onChange={(e) => e.target.value && setSelectedDate(new Date(e.target.value + "T00:00:00"))}
                className="h-11 flex-1 min-w-0 px-2 border border-slate-200 rounded-lg font-bold text-slate-900 text-sm bg-white"
              />
              <button
                onClick={() =>
                  setSelectedDate((d) => {
                    const nd = new Date(d);
                    nd.setDate(nd.getDate() + 1);
                    return nd;
                  })
                }
                className="h-11 w-11 flex items-center justify-center bg-white hover:bg-slate-100 rounded-lg border border-slate-200 text-slate-600 shrink-0"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <button
                onClick={() => setSelectedDate(new Date())}
                className="h-11 px-3 rounded-lg text-sm font-semibold text-sky-700 hover:bg-sky-50 border border-sky-200 bg-white whitespace-nowrap shrink-0"
              >
                Hôm nay
              </button>
            </div>
            <div className="text-sm font-semibold text-slate-500">{formatDateDisplayFull(selectedDate)}</div>
          </div>

          <div className="p-3 sm:p-4 space-y-4 bg-slate-50/50">
            {loading ? (
              <div className="text-center py-10 text-slate-400 font-medium">Đang tải...</div>
            ) : practiceDays.length === 0 ? (
              <div className="text-center py-10 text-slate-400 font-medium">Chưa có sân thi nào được mở cho ngày này.</div>
            ) : (
              practiceDays.map((pd) => {
                const siteCars = carsBySite.get(pd.exam_site_id) || [];
                const hours = Array.from({ length: pd.end_hour - pd.start_hour }, (_, i) => pd.start_hour + i);
                const hangGroups = groupCarsByHang(siteCars);
                const selectedHang = hangFilter[pd.id] || "";
                const visibleGroups = selectedHang ? hangGroups.filter(([h]) => h === selectedHang) : hangGroups;
                return (
                  <div key={pd.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-slate-800 text-white px-4 py-3 font-bold text-sm flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>SÂN THI {pd.ten_san}</span>
                      <span className="text-slate-400 font-normal text-xs">
                        ({pd.start_hour}H-{pd.end_hour}H · {siteCars.length} xe)
                      </span>
                    </div>
                    {siteCars.length === 0 ? (
                      <div className="p-6 text-center text-sm text-slate-400">Sân này chưa có xe thi nào.</div>
                    ) : (
                      <>
                        <div className="flex flex-wrap gap-1.5 px-3 sm:px-4 pt-3">
                          <button
                            onClick={() => setHangFilter((prev) => ({ ...prev, [pd.id]: "" }))}
                            className={`h-9 px-3 rounded-lg text-xs font-bold border transition-colors ${
                              !selectedHang ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            Tất cả ({siteCars.length})
                          </button>
                          {hangGroups.map(([hangXe, carsInHang]) => (
                            <button
                              key={hangXe}
                              onClick={() => setHangFilter((prev) => ({ ...prev, [pd.id]: hangXe }))}
                              className={`h-9 px-3 rounded-lg text-xs font-bold border transition-colors ${
                                selectedHang === hangXe ? hangBadgeColor(hangXe) + " ring-2 ring-offset-1 ring-slate-400" : hangBadgeColor(hangXe) + " opacity-60 hover:opacity-100"
                              }`}
                            >
                              Hạng {hangXe} ({carsInHang.length})
                            </button>
                          ))}
                        </div>
                        <div className="p-3 sm:p-4 space-y-4">
                          {visibleGroups.map(([hangXe, carsInHang]) => (
                            <div key={hangXe} className="space-y-2.5">
                              <span className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold border ${hangBadgeColor(hangXe)}`}>
                                Hạng {hangXe}
                              </span>
                              {carsInHang.map((car) => {
                                const carBookings = getCarSchedules(car.id);
                                const bookedHourSet = new Set<number>();
                                for (const b of carBookings) {
                                  if (b.status === "Đã hủy") continue;
                                  for (let hh = b.start_hour; hh < b.start_hour + b.duration_hours; hh++) {
                                    if (hh >= pd.start_hour && hh < pd.end_hour) bookedHourSet.add(hh);
                                  }
                                }
                                const freeHours = hours.length - bookedHourSet.size;
                                return (
                                  <div key={car.id} className="bg-slate-50 rounded-xl border border-slate-200 p-2.5">
                                    <div className="flex items-center justify-between gap-2 mb-2 px-0.5">
                                      <div className="flex items-baseline gap-2 min-w-0">
                                        <span className="font-bold text-slate-800 text-sm shrink-0">Xe {car.so_xe || "—"}</span>
                                        <span className="text-xs text-slate-400 truncate">{car.bien_so}</span>
                                      </div>
                                      <span
                                        className={`text-[11px] font-bold shrink-0 whitespace-nowrap ${
                                          freeHours === 0 ? "text-rose-500" : freeHours <= 2 ? "text-amber-600" : "text-emerald-600"
                                        }`}
                                      >
                                        còn {freeHours}h trống
                                      </span>
                                    </div>
                                    <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(70px, 1fr))" }}>
                                      {hours.map((h) => {
                                      const booking = carBookings.find((b) => b.start_hour <= h && h < b.start_hour + b.duration_hours);
                                      if (booking) {
                                        const isCancelled = booking.status === "Đã hủy";
                                        const colorClass = isCancelled
                                          ? STATUS_STYLES["Đã hủy"]
                                          : colorForRegistrant(`${booking.registrant_type}-${booking.registrant_id}`);
                                        return (
                                          <button
                                            key={h}
                                            onClick={() => setDetailItem(booking)}
                                            title={`${booking.registrant_name} • ${h}:00-${h + 1}:00 • ${booking.status}`}
                                            className={`h-12 w-full rounded-lg px-2 flex flex-col items-start justify-center text-left leading-tight active:opacity-70 transition-opacity border overflow-hidden ${colorClass} ${
                                              isCancelled ? "line-through" : ""
                                            }`}
                                          >
                                            <div className="text-[9px] opacity-70">
                                              {h}H-{h + 1}H
                                            </div>
                                            <div className="text-[11px] font-bold truncate w-full">{abbreviateRegistrantName(booking.registrant_name)}</div>
                                          </button>
                                        );
                                      }
                                      return (
                                        <button
                                          key={h}
                                          onClick={() => openForm(car.id, h, pd.end_hour)}
                                          className="h-12 w-full rounded-lg px-2 flex items-center justify-center border border-dashed border-slate-300 text-slate-400 text-[11px] font-semibold bg-white hover:border-sky-400 hover:text-sky-600 hover:bg-sky-50 active:bg-sky-100 transition-colors"
                                        >
                                          {h}H-{h + 1}H
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Dialog: Đăng ký khung giờ (yêu cầu nhập tên) */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-md p-0 overflow-hidden border-0 shadow-2xl rounded-2xl">
          <div className="bg-gradient-to-r from-sky-600 to-cyan-600 p-6 text-white shrink-0">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                <User className="w-6 h-6 text-sky-100" />
                Đăng ký khung giờ tập
              </DialogTitle>
              <DialogDescription className="text-sky-100/80 text-sm mt-1">
                {formatDateDisplayFull(selectedDate)} · {form.start_hour}:00 - {form.end_hour}:00
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="flex flex-col gap-4 p-6 bg-slate-50/50">
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Tên giáo viên <span className="text-rose-500">*</span>
                </label>
                <input
                  autoFocus
                  value={registrantName}
                  onChange={(e) => setRegistrantName(e.target.value)}
                  placeholder="Nhập tên của bạn..."
                  className="w-full h-10 border border-slate-200 rounded-md px-3 text-sm text-slate-900 bg-slate-50 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Giờ bắt đầu</label>
                  <div className="h-10 border border-slate-200 rounded-md px-3 bg-slate-100 flex items-center font-semibold text-slate-700">
                    {form.start_hour}:00
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Giờ kết thúc</label>
                  <select
                    value={form.end_hour}
                    onChange={(e) => setForm((f) => ({ ...f, end_hour: Number(e.target.value) }))}
                    className="w-full h-10 border border-slate-200 rounded-md px-3 bg-white text-slate-900"
                  >
                    {Array.from({ length: 10 }, (_, i) => form.start_hour + 1 + i)
                      .filter((h) => h <= form.start_hour + 10)
                      .map((h) => (
                        <option key={h} value={h}>
                          {h}:00
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} className="h-10 px-4 rounded-lg">
                Hủy
              </Button>
              <Button onClick={handleSave} disabled={saving} className="h-10 px-6 rounded-lg bg-sky-600 hover:bg-sky-700 text-white min-w-[110px]">
                {saving ? "Đang lưu..." : "Đăng ký"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Chi tiết lượt đăng ký (chỉ xem) */}
      <Dialog open={!!detailItem} onOpenChange={(o) => !o && setDetailItem(null)}>
        <DialogContent className="max-w-md p-0 overflow-hidden border-0 shadow-2xl rounded-2xl">
          {detailItem && (
            <>
              <div
                className={`p-6 text-white shrink-0 ${
                  detailItem.status === "Đã hủy"
                    ? "bg-gradient-to-r from-slate-500 to-slate-400"
                    : detailItem.status === "Đã tập"
                    ? "bg-gradient-to-r from-emerald-600 to-teal-600"
                    : "bg-gradient-to-r from-blue-600 to-indigo-600"
                }`}
              >
                <DialogHeader>
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                      <User className="w-5 h-5 text-white" />
                    </div>
                    <div className="min-w-0 text-left">
                      <DialogTitle className="text-xl font-bold tracking-tight text-white truncate">
                        {detailItem.registrant_name}
                      </DialogTitle>
                      <DialogDescription className="text-white/80 text-sm mt-0.5">Đã đăng ký khung giờ này</DialogDescription>
                    </div>
                  </div>
                </DialogHeader>
              </div>
              <div className="flex flex-col gap-4 p-6 bg-slate-50/50">
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                      <Clock className="w-4 h-4 text-slate-500" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Khung giờ</div>
                      <div className="text-sm font-semibold text-slate-800">
                        {detailItem.start_hour}:00 - {detailItem.start_hour + detailItem.duration_hours}:00
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                      <Car className="w-4 h-4 text-slate-500" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Xe thi</div>
                      <div className="text-sm font-semibold text-slate-800 truncate">
                        {detailItem.bien_so} ({detailItem.hang_xe}) {detailItem.so_xe ? `· Số xe ${detailItem.so_xe}` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold border ${STATUS_STYLES[detailItem.status]}`}>
                      {detailItem.status}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

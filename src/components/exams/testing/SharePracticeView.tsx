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
} from "./practice-grid-utils";

export default function SharePracticeView() {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [practiceDays, setPracticeDays] = useState<PracticeDay[]>([]);
  const [schedules, setSchedules] = useState<CarPracticeSchedule[]>([]);
  const [allCars, setAllCars] = useState<ExamCar[]>([]);
  const [allSites, setAllSites] = useState<ExamSite[]>([]);
  const [loading, setLoading] = useState(true);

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

  const loadDayData = async () => {
    setLoading(true);
    const [resDays, resSchedules] = await Promise.all([getPracticeDays(dateISO), getCarPracticeSchedules(dateISO)]);
    if (resDays.success) setPracticeDays(resDays.data || []);
    if (resSchedules.success) setSchedules(resSchedules.data || []);
    setLoading(false);
  };

  useEffect(() => {
    loadMasterData();
  }, []);

  useEffect(() => {
    loadDayData();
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
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="flex items-center gap-2 text-slate-800">
          <CalendarCheck className="w-6 h-6 text-sky-600" />
          <h1 className="text-xl font-bold">Lịch tập xe — Đăng ký khung giờ</h1>
        </div>
        <p className="text-sm text-slate-500">
          Bấm vào một ô giờ còn trống để đăng ký. Bạn sẽ được yêu cầu nhập tên trước khi đăng ký thành công.
        </p>

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col items-center gap-2">
            <div className="flex flex-wrap items-center justify-center gap-2 bg-white p-2 rounded-lg border border-slate-200 shadow-sm w-full sm:w-fit">
              <button
                onClick={() =>
                  setSelectedDate((d) => {
                    const nd = new Date(d);
                    nd.setDate(nd.getDate() - 1);
                    return nd;
                  })
                }
                className="p-1.5 hover:bg-slate-100 rounded text-slate-600 shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <input
                type="date"
                value={dateISO}
                onChange={(e) => e.target.value && setSelectedDate(new Date(e.target.value + "T00:00:00"))}
                className="px-2 py-1.5 border border-slate-200 rounded-md font-bold text-slate-900 text-sm"
              />
              <button
                onClick={() =>
                  setSelectedDate((d) => {
                    const nd = new Date(d);
                    nd.setDate(nd.getDate() + 1);
                    return nd;
                  })
                }
                className="p-1.5 hover:bg-slate-100 rounded text-slate-600 shrink-0"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <button
                onClick={() => setSelectedDate(new Date())}
                className="px-3 py-1.5 rounded text-sm font-semibold text-blue-600 hover:bg-blue-50 border border-blue-100 whitespace-nowrap shrink-0"
              >
                Hôm nay
              </button>
            </div>
            <div className="text-sm font-semibold text-slate-500">{formatDateDisplayFull(selectedDate)}</div>
          </div>

          <div className="p-4 space-y-6 bg-slate-50/50">
            {loading ? (
              <div className="text-center py-10 text-slate-400 font-medium">Đang tải...</div>
            ) : practiceDays.length === 0 ? (
              <div className="text-center py-10 text-slate-400 font-medium">Chưa có sân thi nào được mở cho ngày này.</div>
            ) : (
              practiceDays.map((pd) => {
                const siteCars = carsBySite.get(pd.exam_site_id) || [];
                const hours = Array.from({ length: pd.end_hour - pd.start_hour }, (_, i) => pd.start_hour + i);
                const gridTemplate = `90px repeat(${hours.length}, minmax(70px, 1fr))`;
                return (
                  <div key={pd.id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-slate-800 text-white px-4 py-2 font-bold text-sm flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-slate-400" />
                      SÂN THI {pd.ten_san}
                      <span className="text-slate-400 font-normal">
                        ({pd.start_hour}H-{pd.end_hour}H · {siteCars.length} xe)
                      </span>
                    </div>
                    {siteCars.length === 0 ? (
                      <div className="p-6 text-center text-sm text-slate-400">Sân này chưa có xe thi nào.</div>
                    ) : (
                      <div className="overflow-x-auto">
                        <div style={{ minWidth: `${90 + hours.length * 70}px` }}>
                          <div className="grid border-b border-slate-200 bg-slate-100" style={{ gridTemplateColumns: gridTemplate }}>
                            <div className="sticky left-0 z-20 px-2 py-2 text-[11px] font-bold text-slate-500 uppercase text-center flex items-center justify-center border-r border-slate-300 bg-slate-100">
                              Số xe
                            </div>
                            {hours.map((h) => (
                              <div key={h} className="px-1 py-2 text-[11px] font-bold text-slate-600 text-center border-l-2 border-slate-300">
                                {h}H-{h + 1}H
                              </div>
                            ))}
                          </div>

                          {groupCarsByHang(siteCars).map(([hangXe, carsInHang]) => (
                            <div key={hangXe}>
                              <div className="px-3 py-1 text-[11px] font-bold text-slate-500 uppercase tracking-wider bg-slate-100 border-b border-t border-slate-200">
                                Hạng {hangXe}
                              </div>
                              {carsInHang.map((car) => {
                                const carBookings = getCarSchedules(car.id);
                                const cells: React.ReactNode[] = [];
                                let h = pd.start_hour;
                                while (h < pd.end_hour) {
                                  const booking = carBookings.find((b) => b.start_hour === h);
                                  if (booking) {
                                    const span = Math.min(booking.duration_hours, pd.end_hour - h);
                                    const isCancelled = booking.status === "Đã hủy";
                                    const colorClass = isCancelled ? STATUS_STYLES["Đã hủy"] : colorForRegistrant(`${booking.registrant_type}-${booking.registrant_id}`);
                                    const displayName = span >= 2 ? booking.registrant_name : abbreviateRegistrantName(booking.registrant_name);
                                    cells.push(
                                      <button
                                        key={h}
                                        onClick={() => setDetailItem(booking)}
                                        title={`${booking.registrant_name} • ${h}:00-${h + span}:00 • ${booking.status}`}
                                        style={{ gridColumn: `span ${span} / span ${span}` }}
                                        className={`relative border-l-2 border-white text-[10px] font-semibold px-1.5 py-1.5 text-left leading-tight hover:opacity-80 transition-opacity overflow-hidden ${colorClass} ${
                                          isCancelled ? "line-through" : ""
                                        }`}
                                      >
                                        <div className="break-words pr-1">{displayName}</div>
                                        <div className="truncate opacity-70">{booking.duration_hours}H</div>
                                      </button>
                                    );
                                    h += span;
                                  } else {
                                    const hourForThisCell = h;
                                    cells.push(
                                      <button
                                        key={h}
                                        onClick={() => openForm(car.id, hourForThisCell, pd.end_hour)}
                                        className="border-l-2 border-slate-200 hover:bg-sky-50 transition-colors min-h-[48px]"
                                        title="Bấm để đăng ký"
                                      />
                                    );
                                    h += 1;
                                  }
                                }
                                return (
                                  <div key={car.id} className="grid border-b border-slate-100" style={{ gridTemplateColumns: gridTemplate }}>
                                    <div className="sticky left-0 z-10 px-2 py-2 text-sm font-bold text-slate-700 text-center flex flex-col items-center justify-center border-r border-slate-300 bg-slate-50">
                                      <span>{car.so_xe || "-"}</span>
                                      <span className="text-[10px] text-slate-400 font-normal">{car.bien_so}</span>
                                    </div>
                                    {cells}
                                  </div>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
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

"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  getCarPracticeSchedules,
  addCarPracticeSchedule,
  updateCarPracticeStatus,
  deleteCarPracticeSchedule,
  CarPracticeSchedule,
  RegistrantType,
} from "@/actions/testing/car-practice.actions";
import { getPracticeDays, addPracticeDay, deletePracticeDay, PracticeDay } from "@/actions/testing/practice-days.actions";
import { getTeachersForSelect } from "@/actions/teachers";
import { getDauMois } from "@/actions/daumoi";
import { getExamCars, getExamSites, ExamCar, ExamSite } from "@/actions/testing/exam-resources.actions";
import { SearchableSelect } from "@/components/ui/searchable-select";
import ExamCarsManagerDialog from "./ExamCarsManagerDialog";
import ExamSitesManagerDialog from "./ExamSitesManagerDialog";
import PracticeDayManagerDialog from "./PracticeDayManagerDialog";
import DauMoiManagerDialog from "@/components/admissions/DauMoiManagerDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Car,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  RotateCcw,
  MapPin,
  User,
  Clock,
  X,
  CalendarPlus,
  Wallet,
} from "lucide-react";

const STATUS_STYLES: Record<string, string> = {
  "Đã đăng ký": "bg-blue-100 text-blue-700 border-blue-300",
  "Đã tập": "bg-emerald-100 text-emerald-700 border-emerald-300",
  "Đã hủy": "bg-slate-100 text-slate-400 border-slate-200 line-through",
};

const WEEKDAY_NAMES = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

const HANG_XE_ORDER = ["B", "B.01", "C1", "C", "D2"];

function groupCarsByHang(cars: ExamCar[]): [string, ExamCar[]][] {
  const map = new Map<string, ExamCar[]>();
  for (const c of cars) {
    const key = c.hang_xe || "Khác";
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(c);
  }
  return Array.from(map.entries()).sort((a, b) => {
    const ia = HANG_XE_ORDER.indexOf(a[0]);
    const ib = HANG_XE_ORDER.indexOf(b[0]);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a[0].localeCompare(b[0]);
  });
}

// Bảng màu để phân biệt trực quan các giáo viên/đầu mối khác nhau trong lịch
const REGISTRANT_COLORS = [
  "bg-blue-100 text-blue-800 border-blue-300",
  "bg-violet-100 text-violet-800 border-violet-300",
  "bg-pink-100 text-pink-800 border-pink-300",
  "bg-amber-100 text-amber-800 border-amber-300",
  "bg-teal-100 text-teal-800 border-teal-300",
  "bg-cyan-100 text-cyan-800 border-cyan-300",
  "bg-lime-100 text-lime-800 border-lime-300",
  "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300",
  "bg-orange-100 text-orange-800 border-orange-300",
  "bg-indigo-100 text-indigo-800 border-indigo-300",
  "bg-rose-100 text-rose-800 border-rose-300",
  "bg-sky-100 text-sky-800 border-sky-300",
];

function colorForRegistrant(key: string) {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return REGISTRANT_COLORS[hash % REGISTRANT_COLORS.length];
}

// Viết tắt họ + tên đệm, giữ nguyên tên gọi (từ cuối) để vẫn nhận ra được giáo viên khi ô quá hẹp
function abbreviateRegistrantName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName;
  const given = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => p[0]?.toUpperCase() + ".")
    .join("");
  return `${initials} ${given}`;
}

function formatDateISO(d: Date) {
  const y = d.getFullYear();
  const m = (d.getMonth() + 1).toString().padStart(2, "0");
  const dd = d.getDate().toString().padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

function formatDateDisplayFull(d: Date) {
  return `${WEEKDAY_NAMES[d.getDay()]}, ${d.getDate().toString().padStart(2, "0")}/${(d.getMonth() + 1)
    .toString()
    .padStart(2, "0")}/${d.getFullYear()}`;
}

type PersonOption = { id: number; name: string; sub?: string };

export function CarPracticeTab() {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [practiceDays, setPracticeDays] = useState<PracticeDay[]>([]);
  const [schedules, setSchedules] = useState<CarPracticeSchedule[]>([]);
  const [teachers, setTeachers] = useState<PersonOption[]>([]);
  const [agents, setAgents] = useState<PersonOption[]>([]);
  const [allCars, setAllCars] = useState<ExamCar[]>([]);
  const [allSites, setAllSites] = useState<ExamSite[]>([]);
  const [loading, setLoading] = useState(true);

  // Dialog "Tạo ngày tập xe" (mở 1 sân thi cho ngày đang chọn)
  const [dayFormOpen, setDayFormOpen] = useState(false);
  const [dayFormSiteId, setDayFormSiteId] = useState("");
  const [savingDay, setSavingDay] = useState(false);

  // Dialog "Quản lý ngày tập" (thống kê giờ/tiền + đơn giá theo hạng xe)
  const [dayManagerOpen, setDayManagerOpen] = useState(false);

  // Dialog "Tạo lịch tập" (đăng ký giáo viên/đầu mối vào 1 ô giờ cụ thể)
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    registrant_type: "teacher" as RegistrantType,
    registrant_key: "",
    exam_car_id: 0,
    start_hour: 0,
    end_hour: 0,
  });

  const [detailItem, setDetailItem] = useState<CarPracticeSchedule | null>(null);

  const dateISO = formatDateISO(selectedDate);

  const loadMasterData = async () => {
    const [resTeachers, resAgents, resCars, resSites] = await Promise.all([
      getTeachersForSelect(),
      getDauMois(),
      getExamCars(),
      getExamSites(),
    ]);
    if (resTeachers.success) {
      setTeachers((resTeachers.data || []).map((t) => ({ id: t.Id, name: t.HoTen, sub: t.SDT || undefined })));
    }
    setAgents((resAgents || []).map((a) => ({ id: a.id, name: a.hoTen, sub: a.soDienThoai || undefined })));
    if (resCars.success) setAllCars(resCars.data || []);
    if (resSites.success) setAllSites(resSites.data || []);
  };

  const loadDayData = async () => {
    setLoading(true);
    const [resDays, resSchedules] = await Promise.all([getPracticeDays(dateISO), getCarPracticeSchedules(dateISO)]);
    if (resDays.success) setPracticeDays(resDays.data || []);
    else alert("Lỗi tải ngày tập xe: " + resDays.error);
    if (resSchedules.success) setSchedules(resSchedules.data || []);
    else alert("Lỗi tải lịch tập: " + resSchedules.error);
    setLoading(false);
  };

  useEffect(() => {
    loadMasterData();
  }, []);

  useEffect(() => {
    loadDayData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateISO]);

  // Các sân thi chưa được mở cho ngày đang chọn (để chọn khi "Tạo ngày tập xe")
  const availableSitesForDay = useMemo(
    () => allSites.filter((s) => !practiceDays.some((pd) => pd.exam_site_id === s.id)),
    [allSites, practiceDays]
  );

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

  const openDayForm = () => {
    setDayFormSiteId("");
    setDayFormOpen(true);
  };

  const handleSaveDay = async () => {
    if (!dayFormSiteId) {
      alert("Vui lòng chọn sân thi!");
      return;
    }
    setSavingDay(true);
    const res = await addPracticeDay(dateISO, Number(dayFormSiteId));
    setSavingDay(false);
    if (res.success) {
      setDayFormOpen(false);
      loadDayData();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleRemoveDay = async (id: number) => {
    if (!confirm("Bỏ sân thi này khỏi ngày đang chọn? (Các lịch tập đã đăng ký của sân này trong ngày sẽ bị ẩn)")) return;
    const res = await deletePracticeDay(id);
    if (res.success) loadDayData();
    else alert("Lỗi: " + res.error);
  };

  const openForm = (carId: number, hour: number, maxEndHour: number) => {
    setForm({
      registrant_type: "teacher",
      registrant_key: "",
      exam_car_id: carId,
      start_hour: hour,
      end_hour: Math.min(hour + 1, maxEndHour),
    });
    setFormOpen(true);
  };

  const registrantList = form.registrant_type === "teacher" ? teachers : agents;
  const registrantOptions = registrantList.map((p) => ({ value: String(p.id), label: p.name, sublabel: p.sub }));

  const handleSave = async () => {
    if (!form.registrant_key) {
      alert("Vui lòng chọn giáo viên/đầu mối!");
      return;
    }
    if (form.end_hour <= form.start_hour) {
      alert("Giờ kết thúc phải sau giờ bắt đầu!");
      return;
    }
    const person = registrantList.find((p) => p.id === Number(form.registrant_key));
    if (!person) return;

    setSaving(true);
    const res = await addCarPracticeSchedule({
      registrant_type: form.registrant_type,
      registrant_id: person.id,
      registrant_name: person.name,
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

  const handleStatus = async (id: number, status: "Đã tập" | "Đã hủy" | "Đã đăng ký") => {
    setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)));
    setDetailItem((prev) => (prev && prev.id === id ? { ...prev, status } : prev));
    const res = await updateCarPracticeStatus(id, status);
    if (!res.success) {
      alert("Lỗi cập nhật trạng thái: " + res.error);
      loadDayData();
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Xóa lượt đăng ký này?")) return;
    const res = await deleteCarPracticeSchedule(id);
    if (res.success) {
      setDetailItem(null);
      loadDayData();
    } else {
      alert("Lỗi xóa: " + res.error);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Car className="w-5 h-5 text-blue-600" />
            Lịch đăng ký Xe &amp; Sân thi (Sát hạch)
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <DauMoiManagerDialog onUpdate={loadMasterData} />
            <ExamCarsManagerDialog onUpdate={loadMasterData} />
            <ExamSitesManagerDialog onUpdate={loadMasterData} />
            <Button
              variant="outline"
              onClick={() => setDayManagerOpen(true)}
              className="h-10 text-violet-700 bg-white hover:bg-violet-50 border-violet-200 shadow-sm whitespace-nowrap shrink-0 rounded-lg"
            >
              <Wallet className="w-4 h-4 mr-2 shrink-0 text-violet-500" />
              Quản lý ngày tập
            </Button>
            <Button onClick={openDayForm} className="h-10 bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm">
              <Plus className="w-4 h-4 mr-1.5" />
              Tạo ngày tập xe
            </Button>
          </div>
        </div>

        <div className="flex flex-col items-center gap-2">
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
      </div>

      <div className="p-4 space-y-6 bg-slate-50/50">
        {loading ? (
          <div className="text-center py-10 text-slate-400 font-medium">Đang tải...</div>
        ) : practiceDays.length === 0 ? (
          <div className="text-center py-10 text-slate-400 font-medium space-y-2">
            <p>Chưa có sân thi nào được mở cho ngày này.</p>
            <Button onClick={openDayForm} variant="outline" size="sm" className="bg-white">
              <Plus className="w-4 h-4 mr-1.5" />
              Tạo ngày tập xe
            </Button>
          </div>
        ) : (
          practiceDays.map((pd) => {
            const siteCars = carsBySite.get(pd.exam_site_id) || [];
            const hours = Array.from({ length: pd.end_hour - pd.start_hour }, (_, i) => pd.start_hour + i);
            const gridTemplate = `90px repeat(${hours.length}, minmax(70px, 1fr))`;
            return (
              <div key={pd.id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="bg-slate-800 text-white px-4 py-2 font-bold text-sm flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-slate-400" />
                    SÂN THI {pd.ten_san}
                    <span className="text-slate-400 font-normal">
                      ({pd.start_hour}H-{pd.end_hour}H · {siteCars.length} xe)
                    </span>
                  </span>
                  <button
                    onClick={() => handleRemoveDay(pd.id)}
                    title="Bỏ sân thi này khỏi ngày"
                    className="text-slate-400 hover:text-rose-400 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {siteCars.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-400">
                    Sân này chưa có xe thi nào — bấm &quot;Quản lý Xe thi&quot; để gán xe cho sân.
                  </div>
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
                                const isDone = booking.status === "Đã tập";
                                const colorClass = isCancelled
                                  ? STATUS_STYLES["Đã hủy"]
                                  : colorForRegistrant(`${booking.registrant_type}-${booking.registrant_id}`);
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
                                    {isDone && (
                                      <CheckCircle2 className="w-3 h-3 absolute top-0.5 right-0.5 text-emerald-600 shrink-0" />
                                    )}
                                    <div className="break-words pr-3">{displayName}</div>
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
                                    className="border-l-2 border-slate-200 hover:bg-blue-50 transition-colors min-h-[48px]"
                                    title="Bấm để tạo lịch tập"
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

      {/* Dialog: Tạo ngày tập xe (mở 1 sân thi cho ngày đang chọn) */}
      <Dialog open={dayFormOpen} onOpenChange={setDayFormOpen}>
        <DialogContent className="max-w-md max-h-[90vh] flex flex-col p-0 overflow-hidden border-0 shadow-2xl rounded-2xl">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-6 text-white shrink-0">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                <CalendarPlus className="w-6 h-6 text-blue-100" />
                Tạo ngày tập xe
              </DialogTitle>
              <DialogDescription className="text-blue-100/80 text-sm mt-1">
                {formatDateDisplayFull(selectedDate)} — Chọn sân thi sẽ mở cho ngày này.
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="flex flex-col overflow-y-auto p-6 bg-slate-50/50">
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Sân thi <span className="text-rose-500">*</span>
                </label>
                <select
                  value={dayFormSiteId}
                  onChange={(e) => setDayFormSiteId(e.target.value)}
                  className="w-full h-10 border border-slate-200 rounded-md px-3 bg-slate-50 focus:bg-white text-slate-900"
                >
                  <option value="">-- Chọn sân thi --</option>
                  {availableSitesForDay.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.ten_san} ({s.start_hour}H-{s.end_hour}H)
                    </option>
                  ))}
                </select>
                {allSites.length === 0 && (
                  <p className="text-xs text-amber-600">Chưa có sân thi nào — bấm &quot;Quản lý Sân thi&quot; ở trên để thêm.</p>
                )}
                {allSites.length > 0 && availableSitesForDay.length === 0 && (
                  <p className="text-xs text-slate-400">Tất cả sân thi đã được mở cho ngày này.</p>
                )}
                <p className="text-xs text-slate-400 pt-1">
                  Sau khi tạo, bạn có thể bấm vào từng ô giờ để tạo lịch tập cho xe thuộc sân đó.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-5">
              <Button type="button" variant="outline" onClick={() => setDayFormOpen(false)} className="h-10 px-4 rounded-lg">
                Hủy
              </Button>
              <Button
                onClick={handleSaveDay}
                disabled={savingDay || availableSitesForDay.length === 0}
                className="h-10 px-6 rounded-lg bg-blue-600 hover:bg-blue-700 text-white min-w-[140px]"
              >
                {savingDay ? "Đang lưu..." : "Tạo ngày tập xe"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: Tạo lịch tập (đăng ký giáo viên/đầu mối vào 1 ô giờ) */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Tạo lịch tập xe — {formatDateDisplayFull(selectedDate)}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-700">Đăng ký cho</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, registrant_type: "teacher", registrant_key: "" }))}
                  className={`flex-1 h-10 rounded-md border-2 font-semibold text-sm transition-colors ${
                    form.registrant_type === "teacher" ? "bg-blue-50 border-blue-600 text-blue-700" : "border-slate-200 text-slate-500"
                  }`}
                >
                  Giáo viên
                </button>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, registrant_type: "agent", registrant_key: "" }))}
                  className={`flex-1 h-10 rounded-md border-2 font-semibold text-sm transition-colors ${
                    form.registrant_type === "agent" ? "bg-violet-50 border-violet-600 text-violet-700" : "border-slate-200 text-slate-500"
                  }`}
                >
                  Đầu mối
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-700">
                {form.registrant_type === "teacher" ? "Chọn giáo viên" : "Chọn đầu mối"}
              </label>
              <SearchableSelect
                options={registrantOptions}
                value={form.registrant_key}
                onChange={(v) => setForm((f) => ({ ...f, registrant_key: v }))}
                placeholder={form.registrant_type === "teacher" ? "-- Chọn giáo viên --" : "-- Chọn đầu mối --"}
                searchPlaceholder="Tìm theo tên hoặc SĐT..."
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">Giờ bắt đầu</label>
                <div className="h-10 border border-slate-200 rounded-md px-3 bg-slate-50 flex items-center font-semibold text-slate-700">
                  {form.start_hour}:00
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">Giờ kết thúc</label>
                <select
                  value={form.end_hour}
                  onChange={(e) => setForm((f) => ({ ...f, end_hour: Number(e.target.value) }))}
                  className="w-full h-10 border border-slate-300 rounded-md px-3 bg-white text-slate-900"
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
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Hủy
            </Button>
            <Button onClick={handleSave} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white">
              {saving ? "Đang lưu..." : "Tạo lịch tập"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Chi tiết lượt đăng ký */}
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
                      <DialogDescription className="text-white/80 text-sm mt-0.5">
                        {detailItem.registrant_type === "teacher" ? "Giáo viên" : "Đầu mối"}
                      </DialogDescription>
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
                        <span className="text-slate-400 font-normal"> ({detailItem.duration_hours}H)</span>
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
                        {detailItem.bien_so} <span className="text-slate-400 font-normal">({detailItem.hang_xe})</span>
                        {detailItem.so_xe ? ` · Số xe ${detailItem.so_xe}` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4 text-slate-500" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Sân thi</div>
                      <div className="text-sm font-semibold text-slate-800 truncate">{detailItem.ten_san || "—"}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold border ${STATUS_STYLES[detailItem.status]}`}>
                      {detailItem.status}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {detailItem.status !== "Đã tập" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleStatus(detailItem.id, "Đã tập")}
                      className="rounded-lg text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                    >
                      <CheckCircle2 className="w-4 h-4 mr-1" /> Đã tập
                    </Button>
                  )}
                  {detailItem.status !== "Đã hủy" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleStatus(detailItem.id, "Đã hủy")}
                      className="rounded-lg text-amber-700 border-amber-200 hover:bg-amber-50"
                    >
                      <XCircle className="w-4 h-4 mr-1" /> Hủy
                    </Button>
                  )}
                  {detailItem.status !== "Đã đăng ký" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleStatus(detailItem.id, "Đã đăng ký")}
                      className="rounded-lg text-blue-700 border-blue-200 hover:bg-blue-50"
                    >
                      <RotateCcw className="w-4 h-4 mr-1" /> Khôi phục
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleDelete(detailItem.id)}
                    className="rounded-lg text-red-700 border-red-200 hover:bg-red-50 ml-auto"
                  >
                    <Trash2 className="w-4 h-4 mr-1" /> Xóa
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog: Quản lý ngày tập (giờ/tiền + đơn giá theo hạng xe) */}
      <PracticeDayManagerDialog
        open={dayManagerOpen}
        onOpenChange={setDayManagerOpen}
        dateDisplay={formatDateDisplayFull(selectedDate)}
        schedules={schedules}
        practiceDays={practiceDays}
      />
    </div>
  );
}

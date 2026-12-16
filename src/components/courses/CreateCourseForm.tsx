"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardHeader, CardContent, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getConfigRates, getAvailableResources, createCourse, getCurrentCapacity } from '@/actions/courses';
import { Check, FileText, Info, Loader2, Truck, UserCircle2, Activity, Search } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from '@/components/ui/dialog';
import CourseDecisionExportModal from '@/components/courses/CourseDecisionExportModal';

// ===== Kiểm tra hạn & hạng phù hợp cho Xe / Giáo viên khi tạo khóa =====
function parseDmyLoose(s?: string | null): Date | null {
  const t = String(s || '').trim();
  if (!t || /không/i.test(t)) return null;
  const parts = t.split(/[-/.]/);
  if (parts.length !== 3) return null;
  let d: number, m: number, y: number;
  if (parts[0].length === 4) {
    y = +parts[0]; m = +parts[1]; d = +parts[2];
  } else {
    d = +parts[0]; m = +parts[1]; y = +parts[2];
  }
  const dt = new Date(y, m - 1, d);
  return isNaN(dt.getTime()) ? null : dt;
}

function isDateExpired(s?: string | null): boolean {
  const d = parseDmyLoose(s);
  if (!d) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d < today;
}

// Cấp độ bằng lái để so sánh GV có đủ hạng dạy khóa hay không (D cũ ≈ D2 mới, E cũ ≈ D mới)
function licenseLevel(raw?: string | null): number | null {
  const h = String(raw || '').toUpperCase().replace(/[\s\-.()]/g, '');
  if (!h) return null;
  const map: Record<string, number> = {
    A1: 1, A: 2, A2: 2,
    B1: 3, B11: 3, B01: 3, BTD: 3, BSTD: 3, B: 3, B2: 3, BSS: 3,
    C1: 4, C: 5, D1: 6, D2: 7, D: 7, E: 8, FB2: 8, FC: 8, FD: 8, FE: 8,
  };
  return map[h] ?? null;
}

function courseLicenseLevel(hang: string): number | null {
  const h = String(hang || '').toUpperCase().trim();
  if (h === 'D') return 8; // Hạng D mới yêu cầu GV hạng E cũ / D mới
  return licenseLevel(h);
}

export default function CreateCourseForm({
  isTienThanhOtoOnly = false,
}: {
  isTienThanhOtoOnly?: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  
  const [rates, setRates] = useState<Record<string, number>>({});
  const [resources, setResources] = useState<{ cars: any[], teachers: any[] }>({ cars: [], teachers: [] });
  
  const [courseType, setCourseType] = useState<'OTO' | 'MOTO'>('OTO');
  
  // Step 1 data
  const [formData, setFormData] = useState({
    TenKhoa: '',
    MaKhoa: '',
    Hang: 'B-SS',
    LuuLuong: 0,
    TrungTam: isTienThanhOtoOnly ? 'Tiến Thành' : 'Đại Phát',
    NgayKhaiGiang: '',
    NgayBeGiang: '',
    NgayTotNghiep: '',
    NgaySatHach: '',
    TongNgay: '',
    LtBD: '', LtKT: '',
    ShBD: '', ShKT: '',
    CbBD: '', CbKT: '',
    DatBD: '', DatKT: '',
    GhiChu: ''
  });
  
  // Step 2 & 3 data
  const [selectedCars, setSelectedCars] = useState<string[]>([]);
  const [selectedTeachers, setSelectedTeachers] = useState<number[]>([]);
  const [showAllCars, setShowAllCars] = useState(false);
  const [showAllTeachers, setShowAllTeachers] = useState(false);
  const [carPickerOpen, setCarPickerOpen] = useState(false);
  const [teacherPickerOpen, setTeacherPickerOpen] = useState(false);
  const [autoExportDecision, setAutoExportDecision] = useState(true);
  const [decisionExportMaKhoa, setDecisionExportMaKhoa] = useState<string | null>(null);
  
  const [searchCar, setSearchCar] = useState('');
  const [searchStdCar, setSearchStdCar] = useState('');
  const [searchTeacher, setSearchTeacher] = useState('');
  
  const [currentCapacity, setCurrentCapacity] = useState(0);

  const maxCapacity = useMemo(() => {
    if (formData.Hang === 'A1') return 200;
    if (formData.Hang === 'A') return 300;
    return 1000;
  }, [formData.Hang]);

  useEffect(() => {
    getConfigRates().then(setRates);
  }, []);

  useEffect(() => {
    getCurrentCapacity(formData.TrungTam, courseType === 'MOTO' ? formData.Hang : '').then(setCurrentCapacity);
    // Reset selections when switching center or license class so cross-center resources never mix
    setSelectedCars([]);
    setSelectedTeachers([]);
    setShowAllCars(false);
  }, [formData.TrungTam, formData.Hang, courseType]);

  const isMoto = formData.Hang === 'A1' || formData.Hang === 'A';

  const requiredCount = useMemo(() => {
    if (formData.LuuLuong <= 0) return 0;
    const rate = rates[formData.Hang] || (['C1', 'C', 'D2', 'D'].includes(formData.Hang) ? 8 : 5);
    return Math.ceil(formData.LuuLuong / rate);
  }, [formData.LuuLuong, formData.Hang, rates]);

  // Khóa Mô tô không bắt buộc gán đủ LuuLuong/5 giáo viên như Ô tô
  const requiredCarCount = isMoto ? 0 : requiredCount;
  const requiredTeacherCount = isMoto ? 0 : requiredCount;
  const isEnoughCarsAndTeachers = isMoto
    ? selectedTeachers.length > 0
    : requiredCount > 0 &&
      selectedCars.length >= requiredCarCount &&
      selectedTeachers.length >= requiredTeacherCount;

  const loadResources = async () => {
    setLoading(true);
    const res = await getAvailableResources(formData.Hang, formData.NgayKhaiGiang, formData.NgayBeGiang, formData.TrungTam);
    setResources(res);
    setLoading(false);
  };

  const handleNextStep1 = async () => {
    if (!formData.TenKhoa.trim() || !formData.MaKhoa.trim() || formData.LuuLuong <= 0) {
      alert("Vui lòng điền đủ Tên Khóa, Mã Khóa và Lưu lượng > 0.");
      return;
    }
    await loadResources();
    setStep(isMoto ? 3 : 2);
  };

  const compatibleCarCount = useMemo(
    () => resources.cars.filter(c => c.isCompatible && !isDateExpired(c.HanGPTL) && !isDateExpired(c.HanPhiDAT)).length,
    [resources.cars]
  );

  // Xe phù hợp = đúng hạng & còn hạn GPXTL + phí DAT
  const isCarEligible = (c: any) =>
    !!c.isCompatible && !isDateExpired(c.HanGPTL) && !isDateExpired(c.HanPhiDAT);
  const carExpiredLabel = (c: any) => {
    const out: string[] = [];
    if (isDateExpired(c.HanGPTL)) out.push('GPXTL');
    if (isDateExpired(c.HanPhiDAT)) out.push('phí DAT');
    return out.join(' & ');
  };

  // GV phù hợp = còn hạn GPLX & hạng GPLX ≥ hạng khóa (Mô tô chỉ xét hạn)
  const courseLv = courseLicenseLevel(formData.Hang);
  const isTeacherRankOk = (gv: any) => {
    if (isMoto || courseLv === null) return true;
    const lv = licenseLevel(gv.HangGPLX) ?? licenseLevel(gv.HangGVTH);
    return lv === null ? true : lv >= courseLv;
  };
  const isTeacherEligible = (gv: any) => !isDateExpired(gv.HanGPLX) && isTeacherRankOk(gv);
  const eligibleTeacherCount = resources.teachers.filter(isTeacherEligible).length;
  const hiddenCarCount = resources.cars.filter(c => !isCarEligible(c)).length;
  const hiddenTeacherCount = resources.teachers.length - eligibleTeacherCount;

  const carsFull = requiredCarCount > 0 && selectedCars.length >= requiredCarCount;
  const teachersFull = !isMoto && requiredTeacherCount > 0 && selectedTeachers.length >= requiredTeacherCount;

  // Khi vừa chọn đủ -> tự thu gọn danh sách để nút Tiếp tục / Mở khóa hiện ngay
  useEffect(() => {
    if (carsFull) setCarPickerOpen(false);
  }, [carsFull]);
  useEffect(() => {
    if (teachersFull) setTeacherPickerOpen(false);
  }, [teachersFull]);

  const handleNextStep2 = () => {
    if (selectedCars.length < requiredCarCount) {
      if (compatibleCarCount < requiredCarCount && resources.cars.length > 0) {
        const ok = window.confirm(
          `Trung tâm ${formData.TrungTam} hiện có ${compatibleCarCount} xe hạng ${formData.Hang} (đã chọn ${selectedCars.length}/${requiredCarCount} xe). Bạn vẫn muốn tiếp tục sang bước chọn Giáo viên?`
        );
        if (!ok) return;
      } else {
        alert(`Bạn cần chọn ít nhất ${requiredCarCount} xe (đã chọn ${selectedCars.length}).`);
        return;
      }
    }
    setStep(3);
  };

  const handleSubmit = async () => {
    if (!isMoto && selectedTeachers.length < requiredTeacherCount) {
      if (resources.teachers.length < requiredTeacherCount && resources.teachers.length > 0) {
        const ok = window.confirm(
          `Trung tâm ${formData.TrungTam} hiện có ${resources.teachers.length} giáo viên (đã chọn ${selectedTeachers.length}/${requiredTeacherCount}). Bạn vẫn muốn mở khóa?`
        );
        if (!ok) return;
      } else {
        alert(`Bạn cần chọn ít nhất ${requiredTeacherCount} giáo viên (đã chọn ${selectedTeachers.length}).`);
        return;
      }
    }
    if (!isMoto && selectedCars.length < requiredCarCount && compatibleCarCount >= requiredCarCount) {
      alert(`Bạn cần chọn ít nhất ${requiredCarCount} xe (đã chọn ${selectedCars.length}).`);
      return;
    }
    setLoading(true);
    const cleanMaKhoa = formData.MaKhoa.trim();
    const res = await createCourse({
      ...formData,
      MaKhoa: cleanMaKhoa,
      TenKhoa: formData.TenKhoa.trim(),
      cars: isMoto ? [] : selectedCars,
      teachers: selectedTeachers
    });
    setLoading(false);
    if (res.success) {
      if (isEnoughCarsAndTeachers) {
        setDecisionExportMaKhoa(cleanMaKhoa);
      } else if (isTienThanhOtoOnly) {
        alert("Khởi tạo khóa học Ô tô Tiến Thành thành công! Chuyển sang màn hình Nhập hồ sơ tuyển sinh Ô tô.");
        router.push(
          `/admissions/oto?center=${encodeURIComponent("Tiến Thành")}&courseId=${encodeURIComponent(cleanMaKhoa)}`
        );
      } else {
        alert("Khởi tạo khóa học thành công! Khóa học đang ở trạng thái chờ duyệt. (Bạn có thể gán đủ Xe & Giáo viên ở mục Phân công để xuất Quyết định mở khóa).");
        router.push('/courses/approval');
      }
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const toggleCar = (bienSo: string) => {
    setSelectedCars(prev => {
      if (prev.includes(bienSo)) return prev.filter(c => c !== bienSo);
      if (requiredCarCount > 0 && prev.length >= requiredCarCount) {
        if (!window.confirm(`Bạn đã chọn đủ ${requiredCarCount} xe. Bạn có chắc chắn muốn chọn thêm không?`)) {
          return prev;
        }
      }
      return [...prev, bienSo];
    });
  };

  const toggleTeacher = (id: number) => {
    setSelectedTeachers(prev => {
      if (prev.includes(id)) return prev.filter(t => t !== id);
      if (!isMoto && requiredTeacherCount > 0 && prev.length >= requiredTeacherCount) {
        if (!window.confirm(`Bạn đã chọn đủ ${requiredTeacherCount} giáo viên. Bạn có chắc chắn muốn chọn thêm không?`)) {
          return prev;
        }
      }
      return [...prev, id];
    });
  };

  const chuXeQuota = useMemo(() => {
    const quota: Record<string, number> = {};
    const rate = rates[formData.Hang] || (['C1', 'C', 'D2', 'D'].includes(formData.Hang) ? 8 : 5);
    selectedCars.forEach(bienSo => {
      const car = resources.cars.find(c => c.BienSo === bienSo);
      if (car && car.ChuXe) {
        quota[car.ChuXe] = (quota[car.ChuXe] || 0) + rate;
      }
    });
    return quota;
  }, [selectedCars, resources.cars, formData.Hang, rates]);

  return (
    <Card className="w-full bg-white rounded-xl shadow-sm border border-slate-200 overflow-clip">
      <CardHeader className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 space-y-4">
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              {step === 1 ? <Activity className="h-4 w-4" /> : step === 2 ? <Truck className="h-4 w-4" /> : <UserCircle2 className="h-4 w-4" />}
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">
              {step === 1 && "Bước 1: Thông tin Khóa Đào tạo"}
              {step === 2 && `Bước 2: Phân bổ Phương tiện — ${formData.TrungTam}`}
              {step === 3 && `Bước 3: Phân bổ Giáo viên — ${formData.TrungTam}`}
            </h2>
          </div>
          
          {step === 1 && (
            <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-2xs self-start sm:self-auto">
              <span className="text-xs sm:text-sm font-semibold text-slate-600">Trung tâm:</span>
              {isTienThanhOtoOnly ? (
                <span className="px-2.5 py-1 rounded-md bg-cyan-50 text-cyan-800 border border-cyan-200 text-xs sm:text-sm font-extrabold">
                  Tiến Thành (Ô tô)
                </span>
              ) : (
                <select
                  value={formData.TrungTam}
                  onChange={e => setFormData({...formData, TrungTam: e.target.value})}
                  className="w-[150px] h-8 px-2 bg-slate-50 text-slate-900 text-sm font-bold border border-slate-200 rounded-md outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="Đại Phát" className="text-slate-900">Đại Phát</option>
                  <option value="Tiến Thành" className="text-slate-900">Tiến Thành</option>
                </select>
              )}
            </div>
          )}
        </div>

        {/* Thanh tiến trình 3 bước */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {[
            { num: 1, label: "1. Thông tin khóa" },
            { num: 2, label: isMoto ? "2. Xe (Bỏ qua cho Mô tô)" : `2. Chọn Xe (${selectedCars.length}/${requiredCarCount})` },
            { num: 3, label: isMoto ? `3. Giáo viên (Tùy chọn: ${selectedTeachers.length})` : `3. Chọn Giáo viên (${selectedTeachers.length}/${requiredTeacherCount})` },
          ].map((s) => {
            const isCurrent = step === s.num;
            const isDone = step > s.num || (s.num === 2 && isMoto && step === 3);
            return (
              <div
                key={s.num}
                className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-2 border transition-all min-w-0 ${
                  isCurrent
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : isDone
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-white text-slate-600 border-slate-200"
                }`}
              >
                <span className={`w-5 h-5 rounded-md flex items-center justify-center text-[11px] shrink-0 ${
                  isCurrent ? "bg-white text-indigo-700" : isDone ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"
                }`}>
                  {isDone ? "✓" : s.num}
                </span>
                <span className="min-w-0 break-words leading-snug">{s.label}</span>
              </div>
            );
          })}
        </div>
      </CardHeader>
      
      <CardContent className="p-4 sm:p-6">
        {step === 1 && (
          <div className="space-y-6">
            {/* Toggle Chế độ */}
            {!isTienThanhOtoOnly && (
              <div className="flex flex-wrap bg-slate-100 p-1 rounded-xl w-full max-w-md mx-auto mb-2 border border-slate-200 gap-1">
                <button
                  type="button"
                  className={`flex-1 min-w-[130px] py-2 px-3 rounded-lg text-sm font-semibold leading-snug transition-all cursor-pointer ${courseType === 'OTO' ? 'bg-white shadow-sm text-indigo-700' : 'text-slate-500 hover:text-slate-700'}`}
                  onClick={() => {
                    setCourseType('OTO');
                    if (formData.Hang === 'A' || formData.Hang === 'A1') {
                      setFormData(prev => ({...prev, Hang: 'B-SS'}));
                    }
                  }}
                >
                  Khóa Ô tô
                </button>
                <button
                  type="button"
                  className={`flex-1 min-w-[130px] py-2 px-3 rounded-lg text-sm font-semibold leading-snug transition-all cursor-pointer ${courseType === 'MOTO' ? 'bg-white shadow-sm text-indigo-700' : 'text-slate-500 hover:text-slate-700'}`}
                  onClick={() => {
                    setCourseType('MOTO');
                    if (formData.Hang !== 'A' && formData.Hang !== 'A1') {
                      setFormData(prev => ({...prev, Hang: 'A1'}));
                    }
                  }}
                >
                  Khóa Mô tô (A1, A)
                </button>
              </div>
            )}

            <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="bg-indigo-100 p-2 rounded-lg shrink-0">
                  <Activity className="h-5 w-5 text-indigo-600" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-600">
                    Lưu lượng đang đào tạo — {formData.TrungTam} ({courseType === 'OTO' ? 'Ô tô' : `Mô tô Hạng ${formData.Hang}`})
                  </div>
                  <div className="text-xl font-bold text-indigo-900">
                    {currentCapacity} <span className="text-sm font-normal text-slate-500">/ {maxCapacity} học viên</span>
                  </div>
                  {courseType === 'MOTO' && (
                    <div className="text-xs text-indigo-600 font-medium mt-1 leading-relaxed">
                      {formData.Hang === 'A1' 
                        ? "Sân Chi: 1 sân, 20 xe (Tối đa 400hv, khai giảng thực tế 200hv)" 
                        : "Sân Đành (2 sân) + Sân Chi (1 sân), 49 xe (Tối đa 326hv, khai giảng thực tế 300hv)"}
                    </div>
                  )}
                </div>
              </div>
              <div className="w-full sm:w-1/3 shrink-0">
                <div className="flex justify-between text-xs mb-1 font-medium text-indigo-700">
                  <span>Tiến độ</span>
                  <span>{Math.round((currentCapacity / maxCapacity) * 100)}%</span>
                </div>
                <div className="h-2 w-full bg-indigo-100 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-indigo-600 rounded-full transition-all duration-500" 
                    style={{ width: `${Math.min(100, Math.max(0, (currentCapacity / maxCapacity) * 100))}%` }}
                  ></div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <Label>Mã Khóa <span className="text-red-500">*</span></Label>
                <Input value={formData.MaKhoa} onChange={e => setFormData({...formData, MaKhoa: e.target.value})} placeholder="VD: 79106K26B0106" />
              </div>
              <div className="space-y-2">
                <Label>Tên Khóa <span className="text-red-500">*</span></Label>
                <Input value={formData.TenKhoa} onChange={e => setFormData({...formData, TenKhoa: e.target.value})} placeholder="VD: B01_K06" />
              </div>
              <div className="space-y-2">
                <Label>Hạng</Label>
                <Select value={formData.Hang} onValueChange={v => setFormData({...formData, Hang: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {courseType === 'OTO' ? (
                      <>
                        <SelectItem value="B-SS">B-SS</SelectItem>
                        <SelectItem value="B-TD">B-TD</SelectItem>
                        <SelectItem value="C1">C1</SelectItem>
                        <SelectItem value="C">C</SelectItem>
                        <SelectItem value="D2">D2</SelectItem>
                        <SelectItem value="D">D</SelectItem>
                      </>
                    ) : (
                      <>
                        <SelectItem value="A1">A1</SelectItem>
                        <SelectItem value="A">A</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <Label>Lưu lượng (Số HV) <span className="text-red-500">*</span></Label>
                <Input type="number" value={formData.LuuLuong || ''} onChange={e => setFormData({...formData, LuuLuong: parseInt(e.target.value) || 0})} />
                <p className="text-sm text-slate-500 font-medium mt-1">
                  {isMoto ? (
                    <>Phân công GV: <strong className="text-emerald-600">Tùy chọn (Không bắt buộc)</strong></>
                  ) : (
                    <>Yêu cầu chọn: <strong className="text-indigo-600">{requiredCarCount} Xe &amp; {requiredTeacherCount} GV</strong></>
                  )}
                </p>
              </div>
              <div className="space-y-2">
                <Label>Ngày Khai giảng</Label>
                <Input type="date" value={formData.NgayKhaiGiang} onChange={e => setFormData({...formData, NgayKhaiGiang: e.target.value})} />
              </div>
              <div className="space-y-2">
                <Label>Ngày Bế giảng</Label>
                <Input type="date" value={formData.NgayBeGiang} onChange={e => setFormData({...formData, NgayBeGiang: e.target.value})} />
              </div>
            </div>

            <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
              <h4 className="font-semibold text-slate-700 mb-4">Lịch trình chi tiết (Tuỳ chọn)</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-2"><Label>Lý thuyết Bắt đầu</Label><Input type="date" value={formData.LtBD} onChange={e=>setFormData({...formData, LtBD:e.target.value})} /></div>
                <div className="space-y-2"><Label>Lý thuyết Kết thúc</Label><Input type="date" value={formData.LtKT} onChange={e=>setFormData({...formData, LtKT:e.target.value})} /></div>
                <div className="space-y-2"><Label>Sa hình Bắt đầu</Label><Input type="date" value={formData.ShBD} onChange={e=>setFormData({...formData, ShBD:e.target.value})} /></div>
                <div className="space-y-2"><Label>Sa hình Kết thúc</Label><Input type="date" value={formData.ShKT} onChange={e=>setFormData({...formData, ShKT:e.target.value})} /></div>
                {!isMoto && (
                  <>
                    <div className="space-y-2"><Label>Cabin Bắt đầu</Label><Input type="date" value={formData.CbBD} onChange={e=>setFormData({...formData, CbBD:e.target.value})} /></div>
                    <div className="space-y-2"><Label>Cabin Kết thúc</Label><Input type="date" value={formData.CbKT} onChange={e=>setFormData({...formData, CbKT:e.target.value})} /></div>
                    <div className="space-y-2"><Label>DAT Bắt đầu</Label><Input type="date" value={formData.DatBD} onChange={e=>setFormData({...formData, DatBD:e.target.value})} /></div>
                    <div className="space-y-2"><Label>DAT Kết thúc</Label><Input type="date" value={formData.DatKT} onChange={e=>setFormData({...formData, DatKT:e.target.value})} /></div>
                  </>
                )}
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label>Ngày Tốt nghiệp dự kiến</Label>
                <Input type="date" value={formData.NgayTotNghiep} onChange={e => setFormData({...formData, NgayTotNghiep: e.target.value})} />
              </div>
              <div className="space-y-2">
                <Label>Ngày Sát hạch dự kiến</Label>
                <Input type="date" value={formData.NgaySatHach} onChange={e => setFormData({...formData, NgaySatHach: e.target.value})} />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <Alert className="bg-indigo-50 border-indigo-200">
              <Info className="h-4 w-4 text-indigo-600" />
              <AlertDescription className="text-indigo-800">
                Trung tâm <strong>{formData.TrungTam}</strong> • Lưu lượng khóa: <strong>{formData.LuuLuong}</strong> • Cần chọn ít nhất <strong>{requiredCarCount}</strong> xe (đã chọn: <strong>{selectedCars.length}</strong>/{requiredCarCount} • có <strong>{compatibleCarCount}</strong> xe hạng {formData.Hang}).
              </AlertDescription>
            </Alert>
            
            <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    placeholder="Tìm biển số, chủ xe..."
                    className="pl-9 h-9 bg-white border-slate-200"
                    value={searchCar}
                    onChange={e => setSearchCar(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const baseList = showAllCars ? resources.cars : resources.cars.filter(isCarEligible);
                    const availablePool = baseList.filter(c => !c.ActiveCourseName).map(c => c.BienSo);
                    const fallbackPool = baseList.map(c => c.BienSo);
                    const pool = availablePool.length >= requiredCarCount ? availablePool : fallbackPool;
                    setSelectedCars(pool.slice(0, requiredCarCount));
                  }}
                  className="border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold h-9"
                >
                  Chọn nhanh đủ {requiredCarCount} xe
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAllCars(prev => !prev)}
                  className={`h-9 font-semibold ${showAllCars ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-white border-slate-200 text-slate-600'}`}
                >
                  {showAllCars ? 'Ẩn xe không phù hợp / hết hạn' : `Hiện cả xe không phù hợp (${hiddenCarCount})`}
                </Button>
                {selectedCars.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedCars([])}
                    className="text-slate-500 hover:text-rose-600 h-9"
                  >
                    Bỏ chọn hết
                  </Button>
                )}
              </div>
              
              {courseType === 'OTO' && formData.Hang !== 'B-TD' && (
                <Dialog>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="border-indigo-200 text-indigo-700 bg-indigo-50 font-semibold hover:bg-indigo-100 h-9">
                      Chọn thêm xe B-STD
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-3xl max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
                    <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
                      <DialogHeader>
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                            <Truck className="w-5 h-5" />
                          </div>
                          <DialogTitle className="text-lg font-bold text-slate-800">
                            Chọn thêm xe B-STD ({formData.TrungTam}) cho khóa {formData.Hang}
                          </DialogTitle>
                        </div>
                      </DialogHeader>
                    </div>
                    
                    <div className="p-6 bg-white overflow-y-auto min-h-0 space-y-4">
                      <div className="relative w-full">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          placeholder="Tìm kiếm biển số xe B-STD..."
                          className="w-full h-10 pl-9 pr-4 bg-white border border-slate-200 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          value={searchStdCar}
                          onChange={e => setSearchStdCar(e.target.value)}
                        />
                      </div>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {resources.cars
                          .filter(car => car.isStd || car.HangDaoTao === 'B-TD' || car.HangXe === 'B (STD)')
                          .filter(car => searchStdCar.trim() === '' || car.BienSo.toLowerCase().includes(searchStdCar.toLowerCase().trim()))
                          .sort((a, b) => {
                            if (!a.ActiveCourseName && b.ActiveCourseName) return -1;
                            if (a.ActiveCourseName && !b.ActiveCourseName) return 1;
                            return 0;
                          })
                          .map(car => {
                            const isSelected = selectedCars.includes(car.BienSo);
                            const isBusy = !!car.ActiveCourseName;
                            return (
                              <div 
                                key={`std-${car.BienSo}`}
                                onClick={() => toggleCar(car.BienSo)}
                                className={`p-3 border rounded-xl flex items-start gap-3 transition-all ${
                                  isSelected
                                    ? 'border-indigo-600 bg-indigo-50/70 shadow-2xs cursor-pointer'
                                    : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/60 cursor-pointer'
                                }`}
                              >
                                <div className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${isSelected ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'}`}>
                                  {isSelected && <Check className="w-3 h-3" />}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="font-bold flex items-center gap-2 text-sm text-slate-900">
                                    <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
                                    <span className="whitespace-nowrap">{car.BienSo}</span>
                                  </div>
                                  <div className="text-xs text-slate-600 mt-1 truncate">Chủ xe: {car.ChuXe || 'Không rõ'}</div>
                                  <div className="text-xs text-slate-500 mt-1">
                                    <span className="whitespace-nowrap">Hạn DAT: <strong className="text-slate-700 whitespace-nowrap">{car.HanPhiDAT || '-'}</strong></span>
                                    {" | "}
                                    <span className="whitespace-nowrap">GPXTL: <strong className="text-slate-700 whitespace-nowrap">{car.HanGPTL || '-'}</strong></span>
                                  </div>
                                  {isBusy && <div className="text-xs font-semibold text-rose-600 mt-1">Đang bận: {car.ActiveCourseName}</div>}
                                </div>
                              </div>
                            );
                          })
                        }
                      </div>
                    </div>
                    
                    <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
                      <DialogClose asChild>
                        <Button className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg px-6">
                          Xong
                        </Button>
                      </DialogClose>
                    </div>
                  </DialogContent>
                </Dialog>
              )}
            </div>
            
            <div className="flex flex-col lg:flex-row gap-6">
              <div className="flex-1 min-w-0">
                {carsFull && (
                  <div className="mb-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                      <Check className="w-4 h-4 text-emerald-600" />
                      Đã chọn đủ {selectedCars.length}/{requiredCarCount} xe{!carPickerOpen ? ' — danh sách đã thu gọn, bấm "Tiếp tục" bên dưới' : ''}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setCarPickerOpen(v => !v)}
                      className="h-8 bg-white border-emerald-300 text-emerald-800 font-semibold"
                    >
                      {carPickerOpen ? 'Thu gọn' : 'Đổi / chọn thêm xe'}
                    </Button>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {resources.cars
                    .filter(car => showAllCars || isCarEligible(car) || selectedCars.includes(car.BienSo))
                    .filter(car => !carsFull || carPickerOpen || selectedCars.includes(car.BienSo))
                    .filter(car => {
                      if (searchCar.trim() === '') return true;
                      const q = searchCar.toLowerCase().trim();
                      return car.BienSo.toLowerCase().includes(q) || (car.ChuXe || '').toLowerCase().includes(q);
                    })
                    .sort((a, b) => {
                      if (!a.ActiveCourseName && b.ActiveCourseName) return -1;
                      if (a.ActiveCourseName && !b.ActiveCourseName) return 1;
                      return 0;
                    })
                    .map(car => {
                    const isSelected = selectedCars.includes(car.BienSo);
                    const isBusy = !!car.ActiveCourseName;
                    const canSelect = showAllCars || isCarEligible(car) || isSelected;
                    const expiredLabel = carExpiredLabel(car);
                    
                    return (
                      <div 
                        key={car.BienSo}
                        onClick={() => canSelect && toggleCar(car.BienSo)}
                        className={`p-4 border rounded-xl flex items-start gap-3 transition-all ${
                          !canSelect ? 'bg-slate-50 border-slate-200 opacity-50 cursor-not-allowed' :
                          isSelected ? 'border-indigo-600 bg-indigo-50/70 shadow-2xs cursor-pointer' : 
                          'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/60 cursor-pointer'
                        }`}
                      >
                        <div className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${isSelected ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'}`}>
                          {isSelected && <Check className="w-3 h-3" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-bold flex flex-wrap items-center gap-2 text-slate-900">
                            <Truck className="w-4 h-4 text-slate-500 shrink-0" />
                            <span className="whitespace-nowrap">{car.BienSo}</span>
                            <span className="text-xs bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md font-semibold text-indigo-700 whitespace-nowrap">
                              {car.HangDaoTao || car.HangXe || '-'}
                            </span>
                            {car.NhanHieu && (
                              <span className="text-xs bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md font-medium text-slate-600 whitespace-nowrap">
                                {car.NhanHieu}
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-slate-600 mt-1 truncate">Chủ xe: {car.ChuXe || 'Không rõ'}</div>
                          <div className="text-xs text-slate-500 mt-1">
                            <span className="whitespace-nowrap">Hạn phí DAT: <strong className="text-slate-700 whitespace-nowrap">{car.HanPhiDAT || '-'}</strong></span>
                            {" | "}
                            <span className="whitespace-nowrap">Hạn GPXTL: <strong className="text-slate-700 whitespace-nowrap">{car.HanGPTL || '-'}</strong></span>
                          </div>
                          {isBusy && <div className="text-xs font-semibold text-rose-500 mt-1">Đang bận: {car.ActiveCourseName}</div>}
                          {!car.isCompatible && <div className="text-xs text-amber-600 italic mt-1">Khác hạng ({car.HangDaoTao || car.HangXe})</div>}
                          {expiredLabel && <div className="text-xs font-semibold text-rose-600 mt-1">Hết hạn {expiredLabel}</div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {compatibleCarCount === 0 && !showAllCars && (
                  <div className="p-6 text-center bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-sm font-medium">
                  Trung tâm <strong>{formData.TrungTam}</strong> hiện chưa có xe hạng <strong>{formData.Hang}</strong> còn hạn. Bạn có thể bấm <strong>&ldquo;Hiện cả xe không phù hợp&rdquo;</strong> ở trên hoặc bấm Tiếp tục để qua bước chọn Giáo viên.
                  </div>
                )}
              </div>
              
              {/* Sidebar Quota */}
              <div className="w-full lg:w-64 bg-slate-50 p-4 rounded-xl border border-slate-200 self-start shrink-0">
                <h4 className="font-bold text-slate-700 border-b border-slate-200 pb-2 mb-3">Chỉ tiêu Tuyển sinh</h4>
                {Object.keys(chuXeQuota).length === 0 ? (
                  <p className="text-sm text-slate-500 italic">Chưa chọn xe nào.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {Object.entries(chuXeQuota).map(([chu, maxHv]) => (
                      <li key={chu} className="flex justify-between items-center gap-2 text-sm">
                        <span className="font-medium text-slate-700 truncate">{chu}</span>
                        <span className="bg-indigo-100 text-indigo-700 font-bold px-2 py-0.5 rounded-md whitespace-nowrap text-xs">
                          {maxHv} HS
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <Alert className="bg-indigo-50 border-indigo-200">
              <Info className="h-4 w-4 text-indigo-600" />
              <AlertDescription className="text-indigo-800">
                {isMoto ? (
                  <>
                    Khóa Mô tô Hạng <strong>{formData.Hang}</strong> ({formData.TrungTam}) • Lưu lượng: <strong>{formData.LuuLuong}</strong> HV.
                    Phân công giáo viên là <strong>tùy chọn</strong> (đã chọn: <strong>{selectedTeachers.length}</strong> GV) — bạn có thể bấm <strong>Mở Khóa</strong> ngay hoặc chọn GV phụ trách bên dưới.
                  </>
                ) : (
                  <>
                    Trung tâm <strong>{formData.TrungTam}</strong> • Lưu lượng khóa: <strong>{formData.LuuLuong}</strong>. Cần chọn ít nhất <strong>{requiredTeacherCount}</strong> giáo viên.
                    Bạn đã chọn: <strong>{selectedTeachers.length}</strong>/{requiredTeacherCount}.
                  </>
                )}
              </AlertDescription>
            </Alert>
            
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  placeholder="Tìm tên giáo viên..."
                  className="pl-9 h-9 bg-white border-slate-200"
                  value={searchTeacher}
                  onChange={e => setSearchTeacher(e.target.value)}
                />
              </div>
              {!isMoto && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const base = showAllTeachers ? resources.teachers : resources.teachers.filter(isTeacherEligible);
                    const freeEligible = base.filter(gv => !gv.ActiveCourseName).map(gv => gv.Id);
                    const allEligible = base.map(gv => gv.Id);
                    const pool = freeEligible.length >= requiredTeacherCount ? freeEligible : allEligible;
                    setSelectedTeachers(pool.slice(0, requiredTeacherCount));
                  }}
                  className="border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold h-9"
                >
                  Chọn nhanh đủ {requiredTeacherCount} GV
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowAllTeachers(prev => !prev)}
                className={`h-9 font-semibold ${showAllTeachers ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-white border-slate-200 text-slate-600'}`}
              >
                {showAllTeachers ? 'Ẩn GV không phù hợp / hết hạn' : `Hiện cả GV không phù hợp (${hiddenTeacherCount})`}
              </Button>
              {selectedTeachers.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedTeachers([])}
                  className="text-slate-500 hover:text-rose-600 h-9"
                >
                  Bỏ chọn hết
                </Button>
              )}
            </div>
            
            {teachersFull && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                  <Check className="w-4 h-4 text-emerald-600" />
                  Đã chọn đủ {selectedTeachers.length}/{requiredTeacherCount} giáo viên{!teacherPickerOpen ? ' — danh sách đã thu gọn, bấm "Mở Khóa" bên dưới' : ''}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setTeacherPickerOpen(v => !v)}
                  className="h-8 bg-white border-emerald-300 text-emerald-800 font-semibold"
                >
                  {teacherPickerOpen ? 'Thu gọn' : 'Đổi / chọn thêm GV'}
                </Button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {resources.teachers
                .filter(gv => showAllTeachers || isTeacherEligible(gv) || selectedTeachers.includes(gv.Id))
                .filter(gv => !teachersFull || teacherPickerOpen || selectedTeachers.includes(gv.Id))
                .filter(gv => searchTeacher.trim() === '' || gv.HoTen.toLowerCase().includes(searchTeacher.toLowerCase().trim()))
                .sort((a, b) => {
                  if (!a.ActiveCourseName && b.ActiveCourseName) return -1;
                  if (a.ActiveCourseName && !b.ActiveCourseName) return 1;
                  return 0;
                })
                .map(gv => {
                const isSelected = selectedTeachers.includes(gv.Id);
                const isBusy = !!gv.ActiveCourseName;
                const gvExpired = isDateExpired(gv.HanGPLX);
                const gvRankOk = isTeacherRankOk(gv);
                return (
                  <div 
                    key={gv.Id}
                    onClick={() => toggleTeacher(gv.Id)}
                    className={`p-4 border rounded-xl flex items-start gap-3 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/70 shadow-2xs'
                        : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${isSelected ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'}`}>
                      {isSelected && <Check className="w-3 h-3" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-bold flex items-center gap-2 text-slate-900">
                        <UserCircle2 className="w-4 h-4 text-slate-500 shrink-0" />
                        <span className="truncate">{gv.HoTen}</span>
                      </div>
                      <div className="text-xs mt-1 text-slate-600">
                        <span className="whitespace-nowrap">GPLX: <span className="font-semibold text-slate-800 whitespace-nowrap">{gv.HangGPLX || gv.HangGVTH || '-'}</span></span>
                        {" | "}
                        <span className="whitespace-nowrap">Hạn GPLX: <span className="font-semibold text-slate-800 whitespace-nowrap">{gv.HanGPLX || '-'}</span></span>
                      </div>
                      {isBusy && <div className="text-xs font-semibold text-rose-500 mt-1">Đang bận: {gv.ActiveCourseName}</div>}
                      {gvExpired && <div className="text-xs font-semibold text-rose-600 mt-1">Hết hạn GPLX</div>}
                      {!gvRankOk && <div className="text-xs text-amber-600 italic mt-1">Hạng GPLX chưa đủ dạy {formData.Hang}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
            {!isMoto && eligibleTeacherCount === 0 && !showAllTeachers && resources.teachers.length > 0 && (
              <div className="p-6 text-center bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-sm font-medium">
                Không có giáo viên nào còn hạn GPLX và đủ hạng dạy <strong>{formData.Hang}</strong>. Bấm <strong>&ldquo;Hiện cả GV không phù hợp&rdquo;</strong> để xem toàn bộ.
              </div>
            )}

            {isEnoughCarsAndTeachers && (
              <div className="mt-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs sm:text-sm text-emerald-900">
                  <FileText className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <div className="font-extrabold">
                      Đã chọn đủ {isMoto ? `${selectedTeachers.length} Giáo viên` : `${selectedCars.length}/${requiredCarCount} Xe và ${selectedTeachers.length}/${requiredTeacherCount} Giáo viên`} cho khóa {formData.MaKhoa || formData.TenKhoa}
                    </div>
                    <div className="text-xs text-emerald-700">
                      Hệ thống sẽ tự động ghép cặp Biển số xe &ndash; Giáo viên &ndash; Chỉ tiêu và xuất Quyết định mở khóa (.docx) ngay sau khi bấm Mở Khóa.
                    </div>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-900 bg-white px-3 py-1.5 rounded-lg border border-emerald-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoExportDecision}
                    onChange={(e) => setAutoExportDecision(e.target.checked)}
                    className="rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  Tự động tải file Word (.docx)
                </label>
              </div>
            )}
          </div>
        )}
      </CardContent>

      <CardFooter className="sticky bottom-0 z-20 bg-slate-50/95 backdrop-blur border-t border-slate-200 px-6 py-3.5 flex items-center justify-between gap-2.5 shadow-[0_-4px_12px_-6px_rgba(15,23,42,0.15)]">
        <Button variant="outline" onClick={() => {
          if (step === 3 && isMoto) setStep(1);
          else if (step > 1) setStep(step - 1);
          else router.back();
        }}>
          {step === 1 ? "Hủy" : "Quay lại"}
        </Button>
        
        {step === 1 && (
          <Button onClick={handleNextStep1} disabled={loading} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg">
            {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            {isMoto ? "Tiếp tục (Bước GV / Mở khóa)" : "Tiếp tục (Chọn Xe)"}
          </Button>
        )}
        
        {step === 2 && (
          <Button onClick={handleNextStep2} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg">
            Tiếp tục (Chọn GV)
          </Button>
        )}

        {step === 3 && (
          <Button
            onClick={handleSubmit}
            disabled={loading || (!isMoto && resources.teachers.length >= requiredTeacherCount && selectedTeachers.length < requiredTeacherCount)}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg"
          >
            {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Check className="w-4 h-4 mr-2" />}
            {isEnoughCarsAndTeachers ? "Mở Khóa & Xuất Quyết Định (.docx)" : "Mở Khóa"}
          </Button>
        )}
      </CardFooter>

      <CourseDecisionExportModal
        open={Boolean(decisionExportMaKhoa)}
        maKhoa={decisionExportMaKhoa}
        autoDownloadOnLoad={autoExportDecision}
        doneButtonLabel={
          isTienThanhOtoOnly
            ? "Sang Nhập Hồ Sơ Tuyển Sinh Ô Tô"
            : "Sang Danh Sách Khóa Chờ Duyệt"
        }
        onDone={() => {
          const targetId = decisionExportMaKhoa;
          setDecisionExportMaKhoa(null);
          if (isTienThanhOtoOnly) {
            router.push(
              `/admissions/oto?center=${encodeURIComponent("Tiến Thành")}${
                targetId ? `&courseId=${encodeURIComponent(targetId)}` : ""
              }`
            );
          } else {
            router.push('/courses/approval');
          }
        }}
        onClose={() => {
          const targetId = decisionExportMaKhoa;
          setDecisionExportMaKhoa(null);
          if (isTienThanhOtoOnly) {
            router.push(
              `/admissions/oto?center=${encodeURIComponent("Tiến Thành")}${
                targetId ? `&courseId=${encodeURIComponent(targetId)}` : ""
              }`
            );
          } else {
            router.push('/courses/approval');
          }
        }}
      />
    </Card>
  );
}

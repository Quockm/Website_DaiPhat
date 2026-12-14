"use client";

import { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Car, Users, Save, AlertCircle, Plus, Trash2, X, Search, CheckCircle2, FileText } from "lucide-react";
import { updateCourseAllocations, getAllocationsData } from "@/actions/allocations";
import { getConfigRates } from "@/actions/courses";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import CourseDecisionExportModal from "@/components/courses/CourseDecisionExportModal";

export default function AllocationsClient({ courses }: { courses: any[] }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialCourseId = searchParams.get("courseId") || "";
  
  const [selectedCourseId, setSelectedCourseId] = useState(initialCourseId);
  const [trungTamFilter, setTrungTamFilter] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "" });
  
  const [availableTeachers, setAvailableTeachers] = useState<any[]>([]);
  const [availableCars, setAvailableCars] = useState<any[]>([]);
  
  const [assignedTeachers, setAssignedTeachers] = useState<any[]>([]);
  const [assignedCars, setAssignedCars] = useState<any[]>([]);

  const [searchCar, setSearchCar] = useState("");
  const [searchTeacher, setSearchTeacher] = useState("");

  const [showCarModal, setShowCarModal] = useState(false);
  const [showTeacherModal, setShowTeacherModal] = useState(false);
  const [showDecisionModal, setShowDecisionModal] = useState(false);

  const [centerRates, setCenterRates] = useState<Record<string, number>>({});

  const selectedCourse = courses.find(c => c.id === selectedCourseId);
  const isMotoCourse = ["A1", "A", "A2"].includes(
    String(selectedCourse?.hangXe || "").toUpperCase()
  );
  const selectedHangKey = String(selectedCourse?.hangXe || "").trim();
  const quotaPerCar =
    centerRates[selectedHangKey] ||
    (["C1", "C", "D2", "D"].includes(selectedHangKey.toUpperCase()) ? 8 : 5);
  const selectedCenterName = selectedCourse?.trungTam || selectedCourse?.TrungTam || "Đại Phát";

  useEffect(() => {
    getConfigRates(selectedCenterName).then(setCenterRates).catch(() => setCenterRates({}));
  }, [selectedCenterName]);
  const requiredResourceCount =
    !selectedCourse || isMotoCourse || (selectedCourse.hv || 0) <= 0
      ? 0
      : Math.ceil((selectedCourse.hv || 0) / quotaPerCar);
  const isReadyForDecision = Boolean(
    selectedCourse &&
      (isMotoCourse
        ? assignedTeachers.length > 0
        : requiredResourceCount > 0 &&
          assignedCars.length >= requiredResourceCount &&
          assignedTeachers.length >= requiredResourceCount)
  );

  useEffect(() => {
    if (!selectedCourse) return;
    
    const loadData = async () => {
      setLoading(true);
      setMessage({ text: "", type: "" });
      const res = await getAllocationsData(
        selectedCourse.id,
        selectedCourse.hangXe,
        selectedCourse.trungTam || selectedCourse.TrungTam
      );
      if (res.success) {
        setAssignedTeachers(res.assignedTeachers || []);
        setAssignedCars(res.assignedCars || []);
        setAvailableTeachers(res.availableTeachers || []);
        setAvailableCars(res.availableCars || []);
      } else {
        setMessage({ text: "Lỗi tải dữ liệu: " + res.error, type: "error" });
      }
      setLoading(false);
    };
    
    loadData();
  }, [selectedCourse]);

  const handleAddCar = (car: any) => {
    if (!assignedCars.some(c => c.id === car.BienSo)) {
      setAssignedCars([...assignedCars, { id: car.BienSo, type: car.HangXe, hanPhiDAT: car.HanPhiDAT, hanGpxtl: car.HanGPTL, ...car }]);
    }
    setSearchCar("");
  };

  const handleRemoveCar = (id: string) => {
    setAssignedCars(assignedCars.filter(c => c.id !== id));
  };

  const handleAddTeacher = (teacher: any) => {
    if (!assignedTeachers.some(t => t.id === teacher.Id)) {
      setAssignedTeachers([...assignedTeachers, { id: teacher.Id, name: teacher.HoTen, type: teacher.HangGPLX, hanGplx: teacher.HanGPLX, ...teacher }]);
    }
    setSearchTeacher("");
  };

  const handleRemoveTeacher = (id: string | number) => {
    setAssignedTeachers(assignedTeachers.filter(t => t.id !== id));
  };

  const handleSave = async (openDecisionAfter = false) => {
    if (!selectedCourse) return;
    
    setSaving(true);
    setMessage({ text: "", type: "" });
    const carIds = assignedCars.map(c => c.id);
    const teacherIds = assignedTeachers.map(t => t.id.toString());
    
    const res = await updateCourseAllocations(selectedCourse.id, carIds, teacherIds);
    if (res.success) {
      setMessage({ text: "Cập nhật phân công thành công!", type: "success" });
      setTimeout(() => setMessage({ text: "", type: "" }), 3000);
      if (openDecisionAfter) {
        setShowDecisionModal(true);
      }
    } else {
      setMessage({ text: "Lỗi khi lưu: " + res.error, type: "error" });
    }
    setSaving(false);
  };

  const emptyCars = availableCars.filter(c => !c.ActiveCourseName || c.ActiveCourseName === selectedCourse?.name);
  const emptyTeachers = availableTeachers.filter(t => !t.ActiveCourseName || t.ActiveCourseName === selectedCourse?.name);

  const filteredCars = emptyCars.filter(c => 
    !assignedCars.some(ac => ac.id === c.BienSo) &&
    (c.BienSo.toLowerCase().includes(searchCar.toLowerCase()) || 
    (c.HangXe && c.HangXe.toLowerCase().includes(searchCar.toLowerCase())))
  );

  const filteredTeachers = emptyTeachers.filter(t => 
    !assignedTeachers.some(at => at.id === t.Id) &&
    (t.HoTen.toLowerCase().includes(searchTeacher.toLowerCase()) || 
    (t.HangGPLX && t.HangGPLX.toLowerCase().includes(searchTeacher.toLowerCase())))
  );

  const filteredCourseOptions = courses.filter(
    c => trungTamFilter === "ALL" || (c.trungTam || c.TrungTam || "Đại Phát") === trungTamFilter || c.id === selectedCourseId
  );

  return (
    <div className="space-y-5 w-full min-w-0">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <Car className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Phân công Giáo viên &amp; Xe theo Khóa học
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="inline-flex gap-1 bg-slate-200/70 p-1 rounded-xl">
              {["ALL", "Đại Phát", "Tiến Thành"].map(center => (
                <button
                  key={center}
                  type="button"
                  onClick={() => setTrungTamFilter(center)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    trungTamFilter === center ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {center === "ALL" ? "Tất cả" : center}
                </button>
              ))}
            </div>
            <select
              value={selectedCourseId}
              onChange={(e) => {
                setSelectedCourseId(e.target.value);
                const newUrl = `/allocations${e.target.value ? `?courseId=${e.target.value}` : ''}`;
                window.history.replaceState(null, '', newUrl);
              }}
              className="h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs sm:text-sm text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-80"
            >
              <option value="">-- Chọn một khóa học --</option>
              {filteredCourseOptions.map(c => (
                <option key={c.id} value={c.id}>
                  [{c.trungTam || "Đại Phát"}] {c.name} - Hạng {c.hangXe} ({c.status})
                </option>
              ))}
            </select>

            {selectedCourse && (
              <>
                <button 
                  onClick={() => handleSave(false)}
                  disabled={saving}
                  className="h-9 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs shrink-0 whitespace-nowrap"
                >
                  {saving ? <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
                  Lưu Phân Công
                </button>

                <button
                  type="button"
                  disabled={saving || !isReadyForDecision}
                  onClick={() => handleSave(true)}
                  title={
                    isReadyForDecision
                      ? "Lưu phân công và xuất Quyết định ban hành kế hoạch đào tạo (.docx)"
                      : `Cần gán đủ ít nhất ${requiredResourceCount} Xe (hiện có ${assignedCars.length}) và ${requiredResourceCount} GV (hiện có ${assignedTeachers.length}) để xuất Quyết định mở khóa`
                  }
                  className="h-9 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white px-3.5 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs shrink-0 whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  Xuất QĐ Mở Khóa (.docx)
                </button>
              </>
            )}
          </div>
        </div>

        {message.text && (
          <div className={`px-5 py-3 border-b flex items-center gap-2.5 text-sm font-semibold ${message.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
            {message.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            {message.text}
          </div>
        )}

        {!selectedCourse ? (
          <div className="p-8 text-center text-sm font-medium text-slate-500 bg-white">
            Vui lòng chọn khóa học trên thanh công cụ để xem và chỉnh sửa phân công.
          </div>
        ) : loading ? (
          <div className="py-12 flex justify-center bg-white">
            <div className="w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
          </div>
        ) : (
          <div className="p-4 sm:p-5 bg-white grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Phân công Xe */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden h-fit">
              <div className="px-4 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-3">
                <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                    <Car className="h-4 w-4" />
                  </div>
                  Xe Được Phân Công ({assignedCars.length})
                </h3>
                <button 
                  onClick={() => setShowCarModal(true)}
                  className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-colors shadow-xs whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm Xe
                </button>
              </div>
              <div className="divide-y divide-slate-100 max-h-[450px] overflow-y-auto bg-white">
                {assignedCars.map(car => (
                  <div key={car.id} className="flex items-center justify-between p-4 hover:bg-indigo-50/25 transition-colors group">
                    <div>
                      <span className="font-extrabold text-slate-900 text-base whitespace-nowrap">{car.id}</span>
                      <div className="text-xs font-semibold text-indigo-600 mt-0.5 whitespace-nowrap">Hạng: {car.type}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right text-xs text-slate-500 flex flex-col items-end">
                        <span className="whitespace-nowrap">Hạn phí DAT: <strong className="text-slate-700">{car.hanPhiDAT || '-'}</strong></span>
                        <span className="whitespace-nowrap">Hạn GPXTL: <strong className="text-slate-700">{car.hanGpxtl || '-'}</strong></span>
                      </div>
                      <button 
                        onClick={() => handleRemoveCar(car.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        title="Xóa khỏi khóa"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
                {assignedCars.length === 0 && (
                  <p className="text-slate-500 text-center py-8 text-sm font-medium">Chưa có xe nào được phân công.</p>
                )}
              </div>
            </div>

            {/* Phân công Giáo viên */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden h-fit">
              <div className="px-4 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-3">
                <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                    <Users className="h-4 w-4" />
                  </div>
                  Giáo viên Phân Công ({assignedTeachers.length})
                </h3>
                <button 
                  onClick={() => setShowTeacherModal(true)}
                  className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-colors shadow-xs whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm GV
                </button>
              </div>
              <div className="divide-y divide-slate-100 max-h-[450px] overflow-y-auto bg-white">
                {assignedTeachers.map(teacher => (
                  <div key={teacher.id} className="flex items-center justify-between p-4 hover:bg-indigo-50/25 transition-colors group">
                    <div>
                      <span className="font-bold text-slate-900 text-sm sm:text-base">{teacher.name}</span>
                      <div className="text-xs font-semibold text-indigo-600 mt-0.5 whitespace-nowrap">Hạng: {teacher.type}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right text-xs text-slate-500 whitespace-nowrap">
                        Hạn GPLX: <strong className="text-slate-700">{teacher.hanGplx || '-'}</strong>
                      </div>
                      <button 
                        onClick={() => handleRemoveTeacher(teacher.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        title="Xóa khỏi khóa"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
                {assignedTeachers.length === 0 && (
                  <p className="text-slate-500 text-center py-8 text-sm font-medium">Chưa có giáo viên nào được phân công.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal Thêm Xe */}
      {showCarModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Car className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800">
                  Chọn Xe Trống Cần Thêm
                </h3>
              </div>
              <button onClick={() => setShowCarModal(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 pt-4 pb-3 bg-white border-b border-slate-100 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input 
                  type="text" 
                  placeholder="Tìm theo biển số..." 
                  value={searchCar}
                  onChange={e => setSearchCar(e.target.value)}
                  className="w-full h-9 pl-9 pr-4 rounded-lg border border-slate-200 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="overflow-y-auto flex-1 p-4 bg-white space-y-1.5">
              {filteredCars.map(car => (
                <div key={car.BienSo} className="flex justify-between items-center p-3 hover:bg-indigo-50/25 rounded-lg border border-slate-100 hover:border-slate-200 transition-colors">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 whitespace-nowrap">{car.BienSo}</span>
                    <span className="text-xs text-indigo-600 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded font-bold whitespace-nowrap">Hạng {car.HangXe}</span>
                  </div>
                  <button onClick={() => handleAddCar(car)} className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white rounded-lg text-xs font-bold transition-colors">
                    Thêm
                  </button>
                </div>
              ))}
              {filteredCars.length === 0 && (
                <div className="py-8 text-center text-sm text-slate-500">Không có xe trống nào phù hợp</div>
              )}
            </div>
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5 shrink-0">
              <button
                onClick={() => setShowCarModal(false)}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Thêm GV */}
      {showTeacherModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800">
                  Chọn Giáo Viên Trống
                </h3>
              </div>
              <button onClick={() => setShowTeacherModal(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 pt-4 pb-3 bg-white border-b border-slate-100 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input 
                  type="text" 
                  placeholder="Tìm theo tên..." 
                  value={searchTeacher}
                  onChange={e => setSearchTeacher(e.target.value)}
                  className="w-full h-9 pl-9 pr-4 rounded-lg border border-slate-200 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="overflow-y-auto flex-1 p-4 bg-white space-y-1.5">
              {filteredTeachers.map(teacher => (
                <div key={teacher.Id} className="flex justify-between items-center p-3 hover:bg-indigo-50/25 rounded-lg border border-slate-100 hover:border-slate-200 transition-colors">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-slate-900 truncate">{teacher.HoTen}</span>
                    <span className="text-xs text-indigo-600 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded font-bold whitespace-nowrap shrink-0">Hạng {teacher.HangGPLX}</span>
                  </div>
                  <button onClick={() => handleAddTeacher(teacher)} className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white rounded-lg text-xs font-bold transition-colors shrink-0">
                    Thêm
                  </button>
                </div>
              ))}
              {filteredTeachers.length === 0 && (
                <div className="py-8 text-center text-sm text-slate-500">Không có giáo viên trống nào phù hợp</div>
              )}
            </div>
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5 shrink-0">
              <button
                onClick={() => setShowTeacherModal(false)}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      <CourseDecisionExportModal
        open={showDecisionModal}
        maKhoa={selectedCourse?.id || null}
        onClose={() => setShowDecisionModal(false)}
      />
    </div>
  );
}

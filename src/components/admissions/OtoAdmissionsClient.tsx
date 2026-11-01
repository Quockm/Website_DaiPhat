"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addStudent, getCourseDetailsForAdmissions } from "@/actions/admissions";
import { Loader2, User, ChevronDown, ChevronUp, AlertCircle, ChevronsUpDown, ListChecks } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import DauMoiManagerDialog from "./DauMoiManagerDialog";
import { getDauMois, DauMoi } from "@/actions/daumoi";
import { getNguoiNopSuggestions } from "@/actions/admissions";

function formatDobInput(raw: string): string {
  const cleaned = raw.replace(/\//g, "-");
  const digitsOnly = cleaned.replace(/\D/g, "");
  if (/^\d{8}$/.test(digitsOnly) && !raw.includes("-")) {
    return `${digitsOnly.slice(0, 2)}-${digitsOnly.slice(2, 4)}-${digitsOnly.slice(4, 8)}`;
  }
  return cleaned;
}

type Course = {
  id: string;
  name: string;
  hangXe: string;
  soHocVienDaNhap: number;
  luuLuong: number;
  khaiGiang: string;
  status: string;
  trungTam: string;
};

export default function OtoAdmissionsClient({ initialCourses }: { initialCourses: any[] }) {
  const [selectedCourse, setSelectedCourse] = useState("");
  const [courseDetails, setCourseDetails] = useState<any>(null);
  const [loadingCourse, setLoadingCourse] = useState(false);
  const [trungTamFilter, setTrungTamFilter] = useState("Đại Phát");
  const [expandedCar, setExpandedCar] = useState<string | null>(null);
  const [expandAll, setExpandAll] = useState<boolean>(false);
  const [daumois, setDaumois] = useState<DauMoi[]>([]);
  const [nguoiNopSuggestions, setNguoiNopSuggestions] = useState<string[]>([]);
  
  const router = useRouter();

  const fetchDauMoiList = async () => {
    const list = await getDauMois();
    setDaumois(list);
    const suggestions = await getNguoiNopSuggestions();
    setNguoiNopSuggestions(suggestions);
  };

  useEffect(() => {
    fetchDauMoiList();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const centerParam = params.get("center");
      const courseParam = params.get("courseId");
      if (centerParam) setTrungTamFilter(centerParam);
      if (courseParam) setSelectedCourse(courseParam);
    }
  }, []);

  useEffect(() => {
    if (selectedCourse) {
      setLoadingCourse(true);
      getCourseDetailsForAdmissions(selectedCourse).then(res => {
        setCourseDetails(res);
        setLoadingCourse(false);
        if (res?.cars?.length > 0) {
          const courseObj = initialCourses.find(c => c.id === selectedCourse);
          const r = courseObj ? (res?.rates?.[courseObj.hangXe] || 5) : 5;
          const firstAvailableCar = res.cars.find((car: any, idx: number) => {
            const teacher = res.teachers?.[idx] || { name: 'Chưa có GV' };
            const enrolled = (res.students || []).filter((s: any) =>
              s.dauMoi ? s.dauMoi === car.bienSo : s.giaoVien === teacher.name
            ).length;
            return enrolled < r;
          });
          setExpandedCar((firstAvailableCar || res.cars[0]).bienSo);
        }
      });
    } else {
      setCourseDetails(null);
      setExpandedCar(null);
    }
  }, [selectedCourse]);

  const filteredCourses = initialCourses.filter(c => c.trungTam === trungTamFilter);
  const selectedCourseData = initialCourses.find(c => c.id === selectedCourse);
  const rate = selectedCourseData ? (courseDetails?.rates?.[selectedCourseData.hangXe] || 5) : 5;

  return (
    <div className="p-6 w-full">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase text-slate-500 mr-1">Trung tâm:</span>
          {["Đại Phát", "Tiến Thành"].map((centerName) => {
            const count = initialCourses.filter(c => c.trungTam === centerName).length;
            const active = trungTamFilter === centerName;
            return (
              <button
                key={centerName}
                type="button"
                onClick={() => {
                  setTrungTamFilter(centerName);
                  setSelectedCourse("");
                }}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-all flex items-center gap-1.5 border ${
                  active
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                <span>{centerName}</span>
                <span className={`text-xs px-1.5 py-0.2 rounded-full ${active ? "bg-indigo-500 text-white" : "bg-slate-200 text-slate-600"}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <DauMoiManagerDialog onUpdate={fetchDauMoiList} />
          <Link
            href="/admissions/list"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
          >
            <ListChecks className="w-4 h-4" />
            Danh sách đã tạo / Gửi duyệt
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-6">
        {/* Top Section: Course Info & Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="bg-slate-50">
              <CardTitle className="text-lg">1. Thông tin Khóa Đào Tạo</CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              <Select value={selectedCourse} onValueChange={setSelectedCourse}>
                <SelectTrigger>
                  <SelectValue placeholder="-- Chọn khóa học --" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">-- Chọn khóa học --</SelectItem>
                  {filteredCourses.map(c => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} - Hạng {c.hangXe} ({c.soHocVienDaNhap}/{c.luuLuong} HV)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              
              {selectedCourseData && (
                <div className="mt-4 p-4 bg-indigo-50/50 rounded-lg text-sm space-y-2 border border-indigo-100">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-slate-500 mb-1">Mã khóa:</div>
                      <div className="font-medium text-slate-900">{selectedCourseData.id}</div>
                    </div>
                    <div>
                      <div className="text-slate-500 mb-1">Ngày khai giảng:</div>
                      <div className="font-medium text-slate-900">{selectedCourseData.khaiGiang}</div>
                    </div>
                  </div>
                  <div className="pt-2 mt-2 border-t border-indigo-200/50">
                    <div className="flex justify-between items-center py-1">
                      <span className="text-slate-500">Số lượng đầu mối:</span>
                      <span className="font-medium text-slate-900">{courseDetails?.cars?.length || 0}</span>
                    </div>
                    <div className="flex justify-between items-center py-1">
                      <span className="text-slate-500">Số lượng HS/đầu mối được tuyển:</span>
                      <span className="font-medium text-slate-900">{rate} học viên</span>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {selectedCourseData && (
            <Card>
              <CardHeader className="bg-slate-50">
                <CardTitle className="text-lg flex justify-between items-center">
                  <span>Tổng quan khóa</span>
                  <span className="text-sm font-normal text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full">
                    Đã nhập {courseDetails?.students?.length || 0} / {selectedCourseData.luuLuong} hồ sơ
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="space-y-4">
                  <div>
                    <div className="text-slate-500 mb-1 text-sm">Xe được phân công:</div>
                    {courseDetails?.cars?.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {courseDetails.cars.map((car: any, index: number) => {
                          const teacher = courseDetails.teachers?.[index] || { name: 'Chưa có GV' };
                          const enrolled = courseDetails.students.filter((s:any) => s.dauMoi ? s.dauMoi === car.bienSo : s.giaoVien === teacher.name).length;
                          return (
                            <span 
                              key={car.bienSo} 
                              onClick={() => {
                                setExpandedCar(car.bienSo);
                                setTimeout(() => {
                                  document.getElementById(`car-block-${car.bienSo}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                }, 100);
                              }}
                              className="px-2 py-1 bg-white border border-indigo-200 rounded text-xs font-medium text-indigo-700 cursor-pointer hover:bg-indigo-50 hover:border-indigo-300 transition-colors shadow-sm"
                              title="Bấm để cuộn đến phần nhập hồ sơ cho xe này"
                            >
                              {car.bienSo} {car.chuXe ? `(${car.chuXe})` : ''} - <span className="text-red-500 font-bold">{enrolled}/{rate}</span>
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 italic">Chưa phân công xe</div>
                    )}
                  </div>
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-slate-500 mb-1 text-sm">Giáo viên được phân công:</div>
                    {courseDetails?.teachers?.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {courseDetails.teachers.map((teacher: any) => (
                          <span key={teacher.id} className="px-2 py-1 bg-white border border-indigo-100 rounded text-xs font-medium text-indigo-700">
                            {teacher.name}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 italic">Chưa phân công giáo viên</div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Bottom Section: Teacher/Car Slots */}
        <div className="mt-4">
          {!selectedCourse ? (
            <div className="flex items-center justify-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 p-12 text-center text-slate-500 h-64">
              Vui lòng chọn khóa đào tạo ở trên để hiển thị danh sách và nhập hồ sơ.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
                <div>
                  <h2 className="text-xl font-bold text-slate-800">2. Dữ liệu nhập hồ sơ</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Mẹo: Nhập ngày sinh liền 8 số (VD: 15081995) sẽ tự động định dạng thành 15-08-1995. Nhấn Enter để lưu nhanh.</p>
                </div>
                {courseDetails?.cars?.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setExpandAll(prev => !prev)}
                    className="gap-1.5 self-start sm:self-auto"
                  >
                    <ChevronsUpDown className="w-4 h-4" />
                    {expandAll ? "Thu gọn các xe" : `Mở rộng tất cả (${courseDetails.cars.length} xe)`}
                  </Button>
                )}
              </div>
              
              {(() => {
                let allocatedIds = new Set();
                const carBlocks = courseDetails?.cars?.map((car: any, index: number) => {
                  const teacher = courseDetails.teachers?.[index] || { name: 'Chưa có GV' };
                  // Filter by dauMoi (bienSo) if available, fallback to giaoVien for older records
                  const studentsInBlock = courseDetails.students.filter((s:any) => {
                    const match = s.dauMoi ? s.dauMoi === car.bienSo : s.giaoVien === teacher.name;
                    if (match) allocatedIds.add(s.id);
                    return match;
                  });
                  
                  return (
                    <CarTeacherBlock 
                      key={car.bienSo + index} 
                      car={car}
                      teacher={teacher} 
                      rate={rate} 
                      students={studentsInBlock} 
                      maKhoa={selectedCourse}
                      isExpanded={expandAll || expandedCar === car.bienSo}
                      onToggle={() => {
                        if (expandAll) {
                          setExpandAll(false);
                          setExpandedCar(car.bienSo);
                        } else {
                          setExpandedCar(expandedCar === car.bienSo ? null : car.bienSo);
                        }
                      }}
                      onSuccess={(nextIndexToFocus: number) => {
                        getCourseDetailsForAdmissions(selectedCourse).then((data) => {
                          setCourseDetails(data);
                          setTimeout(() => {
                            const nextInput = document.getElementById(`input-hoten-${car.bienSo}-${nextIndexToFocus}`);
                            if (nextInput) nextInput.focus();
                          }, 200);
                        });
                        router.refresh();
                      }}
                      nguoiNopSuggestions={nguoiNopSuggestions}
                    />
                  );
                });

                const unallocatedStudents = courseDetails?.students?.filter((s:any) => !allocatedIds.has(s.id)) || [];

                return (
                  <>
                    {(!courseDetails?.cars || courseDetails.cars.length === 0) && (
                      <div className="flex items-center justify-center border-2 border-dashed border-rose-200 rounded-xl bg-rose-50 p-8 text-center text-rose-500">
                        <div className="flex flex-col items-center gap-2">
                          <AlertCircle className="w-8 h-8" />
                          <p className="font-semibold">Khóa này chưa được phân công xe nào!</p>
                          <p className="text-sm">Bạn cần phân bổ xe cho khóa học trước khi có thể nhập hồ sơ theo xe.</p>
                        </div>
                      </div>
                    )}
                    {unallocatedStudents.length > 0 && (
                      <Card className="shadow-sm border-orange-200 overflow-hidden mb-4 border-2">
                        <div className="bg-orange-50 p-4 flex justify-between items-center">
                          <div className="font-bold text-lg flex items-center gap-2 text-orange-700">
                            <AlertCircle className="w-5 h-5" />
                            <span>
                              Hồ sơ cũ chưa có xe hoặc sai tên GV ({unallocatedStudents.length} HV)
                            </span>
                          </div>
                        </div>
                        <div className="overflow-x-auto">
                          <div className="min-w-[1300px]">
                            {/* Header */}
                            <div className="flex items-center gap-3 bg-orange-100/50 p-3 text-xs font-semibold text-orange-800 border-b border-orange-200">
                              <div className="w-10 flex-shrink-0 text-center">STT</div>
                              <div className="flex-1 flex items-center gap-3">
                                <div className="w-[180px] shrink-0">Họ tên</div>
                                <div className="w-[120px] shrink-0">Ngày sinh</div>
                                <div className="w-[120px] shrink-0">SĐT</div>
                                <div className="w-[140px] shrink-0">CCCD</div>
                                <div className="w-[110px] shrink-0">Tiền thu</div>
                                <div className="w-[110px] shrink-0">Đầu mối (DB)</div>
                                <div className="w-[120px] shrink-0">GV (DB)</div>
                              </div>
                            </div>
                            <div className="divide-y divide-orange-100 bg-white">
                              {unallocatedStudents.map((student: any, index: number) => (
                                <div key={index} className="p-3 flex items-start gap-3 hover:bg-orange-50/30 transition-colors">
                                  <div className="w-10 flex-shrink-0 flex items-center justify-center pt-1.5">
                                    <span className="w-6 h-6 rounded-full bg-orange-100 text-orange-700 font-bold text-xs flex items-center justify-center">
                                      {index + 1}
                                    </span>
                                  </div>
                                  <div className="flex-1 flex items-center gap-3 py-1 text-sm text-slate-900">
                                    <div className="w-[180px] shrink-0 font-bold">{student.hoTen}</div>
                                    <div className="w-[120px] shrink-0">{student.ngaySinh}</div>
                                    <div className="w-[120px] shrink-0">{student.soDienThoai}</div>
                                    <div className="w-[140px] shrink-0">{student.cccd}</div>
                                    <div className="w-[110px] shrink-0 font-medium text-emerald-600">{student.tienThu ? student.tienThu.toLocaleString('en-US') : '-'}</div>
                                    <div className="w-[110px] shrink-0 text-xs text-slate-500 font-mono bg-slate-100 px-1 py-0.5 rounded">{student.dauMoi || 'null'}</div>
                                    <div className="w-[120px] shrink-0 text-xs text-slate-500 font-mono bg-slate-100 px-1 py-0.5 rounded">{student.giaoVien || 'null'}</div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </Card>
                    )}
                    {carBlocks}
                  </>
                );
              })()}

              {courseDetails?.cars?.length === 0 && !loadingCourse && (
                <div className="p-8 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                  Khóa học này chưa được phân công xe. Vui lòng phân công xe trước khi tuyển sinh.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CarTeacherBlock({ car, teacher, rate, students, maKhoa, isExpanded, onToggle, onSuccess, nguoiNopSuggestions }: any) {
  return (
    <Card id={`car-block-${car.bienSo}`} className="shadow-sm border-slate-200 overflow-hidden scroll-mt-24">
      <div 
        className="bg-slate-800 p-4 text-white flex justify-between items-center cursor-pointer hover:bg-slate-700 transition-colors"
        onClick={onToggle}
      >
        <div className="font-medium text-lg flex items-center gap-2">
          <User className="w-5 h-5 text-slate-300" />
          <span>
            Xe: {car.bienSo} 
            {car.chuXe && <span className="text-yellow-400 font-bold ml-1">(Chủ xe: {car.chuXe})</span>} 
            <span className="ml-2">— GV: {teacher.name}</span>
          </span>
        </div>
        <div className="flex items-center gap-4">
          <div className="bg-slate-700 px-3 py-1 rounded-full text-sm font-medium">
            Đã nhập: {students.length} / {rate}
          </div>
          {isExpanded ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
        </div>
      </div>
      
      {isExpanded && (
        <div className="overflow-x-auto animate-in slide-in-from-top-2 duration-200">
        <div className="min-w-[1450px]">
          {/* Header */}
          <div className="flex items-center gap-3 bg-slate-100 p-3 text-xs font-semibold text-slate-600 border-b border-slate-200">
            <div className="w-10 flex-shrink-0 text-center">STT</div>
            <div className="flex-1 flex items-center gap-3">
              <div className="flex-[2] min-w-[180px]">Họ tên *</div>
              <div className="flex-[1] min-w-[120px]">Ngày sinh *</div>
              <div className="flex-[1] min-w-[120px]">SĐT *</div>
              <div className="flex-[1.5] min-w-[140px]">CCCD *</div>
              <div className="flex-[1.5] min-w-[150px]">Người nộp</div>
              <div className="w-[90px] shrink-0 text-center">Thanh Toán</div>
              <div className="w-[90px] shrink-0 text-center">HD</div>
              <div className="w-[80px] shrink-0">Thao tác</div>
            </div>
          </div>
          
          {/* Rows */}
          <div className="divide-y divide-slate-100 bg-white">
            {Array.from({ length: Math.max(rate, students.length) }).map((_, index) => {
              const student = students[index];
              return (
                <div key={index} className={`p-3 flex items-start gap-3 transition-colors ${student ? 'bg-slate-50' : 'hover:bg-slate-50/50'}`}>
                  <div className="w-10 flex-shrink-0 flex items-center justify-center pt-1.5">
                    <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-600 font-medium text-xs flex items-center justify-center">
                      {index + 1}
                    </span>
                  </div>
                  <div className="flex-1">
                    {student ? (
                      <div className="flex items-center gap-3 py-1 text-sm text-slate-900">
                        <div className="flex-[2] min-w-[180px] font-medium truncate" title={student.hoTen}>{student.hoTen}</div>
                        <div className="flex-[1] min-w-[120px]">{student.ngaySinh}</div>
                        <div className="flex-[1] min-w-[120px]">{student.soDienThoai}</div>
                        <div className="flex-[1.5] min-w-[140px]">{student.cccd}</div>
                        <div className="flex-[1.5] min-w-[150px] text-xs truncate" title={student.nguoiNop || '-'}>{student.nguoiNop || '-'}</div>
                        <div className="w-[90px] shrink-0 flex justify-center">
                          {student.tienThu === 'Đã thanh toán' || student.tienThu === '1' || student.daNop > 0 ? (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700">✓ Đã TT</span>
                          ) : (
                            <span className="text-xs text-slate-400">Chưa TT</span>
                          )}
                        </div>
                        <div className="w-[90px] shrink-0 flex justify-center">
                          {student.hinhThucThu === 'Đã nộp HD' || student.hinhThucThu === '1' ? (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-100 text-indigo-700">✓ Có HĐ</span>
                          ) : (
                            <span className="text-xs text-slate-400">Chưa HĐ</span>
                          )}
                        </div>
                        <div className="w-[80px] shrink-0">
                          <span className="text-xs text-indigo-600 font-medium px-2 py-1 bg-indigo-50 rounded">Đã lưu</span>
                        </div>
                      </div>
                    ) : (
                      <EmptySlotForm 
                        maKhoa={maKhoa} 
                        giaoVien={teacher.name} 
                        chuXe={car.chuXe}
                        dauMoi={car.bienSo}
                        index={index}
                        onSuccess={() => onSuccess(index + 1)} 
                        nguoiNopSuggestions={nguoiNopSuggestions}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      )}
    </Card>
  );
}
  
function EmptySlotForm({ maKhoa, giaoVien, chuXe, dauMoi, index, onSuccess, nguoiNopSuggestions }: any) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    hoTen: '', ngaySinh: '', cccd: '', soDienThoai: '', nguoiNop: chuXe || ''
  });
  const [thanhToan, setThanhToan] = useState(false);
  const [hopDong, setHopDong] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.hoTen || !formData.ngaySinh || !formData.cccd || !formData.soDienThoai) {
      alert("Vui lòng nhập đầy đủ thông tin bắt buộc!");
      return;
    }
    setLoading(true);
    const res = await addStudent({
      maKhoa,
      giaoVien,
      dauMoi,
      ...formData,
      tienThu: thanhToan ? 'Đã thanh toán' : '',
      hinhThucThu: hopDong ? 'Đã nộp HD' : '',
      daNop: thanhToan ? 1 : 0, // Using 1 as a placeholder for fully paid for OTO since feeNorm varies
      conNo: thanhToan ? 0 : 1
    });
    setLoading(false);
    if (res.success) {
      setFormData({ hoTen: '', ngaySinh: '', cccd: '', soDienThoai: '', nguoiNop: chuXe || '' });
      setThanhToan(false);
      setHopDong(false);
      onSuccess();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-3 items-center">
      <div className="flex-[2] min-w-[180px]"><Input id={`input-hoten-${dauMoi}-${index}`} placeholder="Họ tên" value={formData.hoTen} onChange={e => setFormData({...formData, hoTen: e.target.value})} className="h-9 text-sm w-full" /></div>
      <div className="flex-[1] min-w-[120px]">
        <Input
          type="text"
          placeholder="dd-mm-yyyy"
          value={formData.ngaySinh}
          onChange={e => setFormData({...formData, ngaySinh: formatDobInput(e.target.value)})}
          className="h-9 text-sm w-full"
        />
      </div>
      <div className="flex-[1] min-w-[120px]"><Input placeholder="SĐT" value={formData.soDienThoai} onChange={e => setFormData({...formData, soDienThoai: e.target.value})} className="h-9 text-sm w-full" /></div>
      <div className="flex-[1.5] min-w-[140px]"><Input placeholder="CCCD" value={formData.cccd} onChange={e => setFormData({...formData, cccd: e.target.value})} className="h-9 text-sm w-full" /></div>
      <div className="flex-[1.5] min-w-[150px]">
        <Input 
          placeholder="Người nộp" 
          value={formData.nguoiNop} 
          onChange={e => setFormData(p => ({...p, nguoiNop: e.target.value}))}
          className="h-9 text-xs"
          list={`daumoi-list-${maKhoa}-${dauMoi}`}
        />
        <datalist id={`daumoi-list-${maKhoa}-${dauMoi}`}>
          {nguoiNopSuggestions?.map((name: string, i: number) => (
            <option key={i} value={name} />
          ))}
        </datalist>
      </div>
      <label className="w-[90px] shrink-0 flex items-center justify-center gap-1.5 cursor-pointer select-none py-1.5 rounded hover:bg-emerald-50/70 transition-colors">
        <input 
          type="checkbox" 
          checked={thanhToan} 
          onChange={e => setThanhToan(e.target.checked)}
          className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
        />
        <span className="text-xs font-medium text-slate-600">Đã TT</span>
      </label>
      <label className="w-[90px] shrink-0 flex items-center justify-center gap-1.5 cursor-pointer select-none py-1.5 rounded hover:bg-indigo-50/70 transition-colors">
        <input 
          type="checkbox" 
          checked={hopDong} 
          onChange={e => setHopDong(e.target.checked)}
          className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
        />
        <span className="text-xs font-medium text-slate-600">Có HĐ</span>
      </label>
      <Button type="submit" size="sm" className="w-[80px] shrink-0 h-9" disabled={loading}>
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Lưu"}
      </Button>
    </form>
  );
}

"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addStudent, getCourseDetailsForAdmissions } from "@/actions/admissions";
import { Loader2, User, ListChecks } from "lucide-react";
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

export default function MotoAdmissionsClient({ initialCourses }: { initialCourses: any[] }) {
  const [selectedCourse, setSelectedCourse] = useState("");
  const [courseDetails, setCourseDetails] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [trungTamFilter, setTrungTamFilter] = useState("Đại Phát");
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
      const loadDetails = async () => {
        setLoading(true);
        const res = await getCourseDetailsForAdmissions(selectedCourse);
        setCourseDetails(res);
        setLoading(false);
      };
      loadDetails();
    } else {
      setCourseDetails(null);
    }
  }, [selectedCourse]);

  const selectedCourseData = initialCourses.find(c => c.id === selectedCourse);
  const filteredCourses = initialCourses.filter(c => c.trungTam === trungTamFilter);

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
                    <div className="text-slate-500 mb-1">Giáo viên được phân công:</div>
                    {courseDetails?.teachers?.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {courseDetails.teachers.map((teacher: any) => {
                          const enrolled = courseDetails.students?.filter((s:any) => s.giaoVien === teacher.name).length || 0;
                          return (
                            <span key={teacher.id} className="px-2 py-1 bg-white border border-indigo-100 rounded text-xs font-medium text-indigo-700 shadow-sm">
                              {teacher.name} - <span className="text-red-500 font-bold">{enrolled} HV</span>
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 italic">Chưa phân công giáo viên</div>
                    )}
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
                <div className="text-sm text-slate-500">
                  <p>Vui lòng tiến hành nhập hồ sơ học viên ở bảng bên dưới.</p>
                  <p className="mt-2">Hồ sơ sẽ được ghi nhận trực tiếp vào khóa học này.</p>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Bottom Section: Data Entry Block */}
        <div className="mt-4">
          {!selectedCourse ? (
            <div className="flex items-center justify-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 p-12 text-center text-slate-500 h-64">
              Vui lòng chọn khóa đào tạo ở trên để hiển thị danh sách và nhập hồ sơ.
            </div>
          ) : (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-slate-800">2. Dữ liệu nhập hồ sơ</h2>
              
              <Card className="shadow-sm border-slate-200 overflow-hidden">
                <div className="bg-slate-800 p-4 text-white flex justify-between items-center">
                  <div className="font-medium text-lg flex items-center gap-2">
                    <User className="w-5 h-5 text-slate-300" />
                    Danh Sách Học Viên Khóa {selectedCourseData.id}
                  </div>
                  <div className="bg-slate-700 px-3 py-1 rounded-full text-sm font-medium">
                    Tổng: {courseDetails?.students?.length || 0}
                  </div>
                </div>
                
                <div className="overflow-x-auto">
                  <div className="min-w-[1300px]">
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
                      {loading ? (
                        <div className="p-12 text-center text-slate-400 flex flex-col items-center">
                          <Loader2 className="h-6 w-6 animate-spin mb-2" />
                          Đang tải dữ liệu...
                        </div>
                      ) : (
                        <>
                          {Array.from({ length: Math.max(selectedCourseData.luuLuong, courseDetails?.students?.length || 0) }).map((_, index) => {
                            const student = courseDetails?.students?.[index];
                            return (
                              <div key={index} className={`p-3 flex items-start gap-3 transition-colors ${student ? 'bg-slate-50' : 'hover:bg-slate-50/50'}`}>
                                <div className="w-10 flex-shrink-0 flex items-center justify-center pt-1.5">
                                  <span className={`w-6 h-6 rounded-full font-medium text-xs flex items-center justify-center ${student ? 'bg-slate-200 text-slate-600' : 'bg-indigo-50 text-indigo-600'}`}>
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
                                      maKhoa={selectedCourse} 
                                      feeNorm={courseDetails?.feeNorms?.[selectedCourseData.hangXe] || 0}
                                      index={index}
                                      onSuccess={(nextIndexToFocus: number) => {
                                        getCourseDetailsForAdmissions(selectedCourse).then((data) => {
                                          setCourseDetails(data);
                                          setTimeout(() => {
                                            const nextInput = document.getElementById(`input-hoten-moto-${nextIndexToFocus}`);
                                            if (nextInput) nextInput.focus();
                                          }, 200);
                                        });
                                        router.refresh();
                                      }} 
                                      nguoiNopSuggestions={nguoiNopSuggestions}
                                    />
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptySlotForm({ maKhoa, feeNorm, onSuccess, nguoiNopSuggestions, index }: any) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    hoTen: '', ngaySinh: '', cccd: '', soDienThoai: '', nguoiNop: ''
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
      ...formData,
      tienThu: thanhToan ? 'Đã thanh toán' : '',
      hinhThucThu: hopDong ? 'Đã nộp HD' : '',
      daNop: thanhToan ? feeNorm : 0,
      conNo: thanhToan ? 0 : feeNorm
    });
    setLoading(false);
    if (res.success) {
      setFormData({ hoTen: '', ngaySinh: '', cccd: '', soDienThoai: '', nguoiNop: '' });
      setThanhToan(false);
      setHopDong(false);
      onSuccess(index + 1);
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-3 items-center">
      <div className="flex-[2] min-w-[180px]"><Input id={`input-hoten-moto-${index}`} placeholder="Họ tên" value={formData.hoTen} onChange={e => setFormData({...formData, hoTen: e.target.value})} className="h-9 text-sm w-full" /></div>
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
          className="h-9 text-xs w-full" 
          list={`daumoi-list-${maKhoa}`}
        />
        <datalist id={`daumoi-list-${maKhoa}`}>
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

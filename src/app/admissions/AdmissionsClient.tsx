"use client";

import { useState, useMemo } from "react";
import { AdmissionCourse, AdmissionStudent } from "@/actions/admissions";
import { Search, UserPlus, Users, GraduationCap, Car, Plus, X, Wallet, AlertCircle, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function AdmissionsClient({ initialData }: { initialData: AdmissionCourse[] }) {
  const [courses, setCourses] = useState<AdmissionCourse[]>(initialData);
  const [selectedCategory, setSelectedCategory] = useState<string>("B2");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [courseSearch, setCourseSearch] = useState<string>("");
  const [feeFilter, setFeeFilter] = useState<"ALL" | "PAID" | "OWING">("ALL");
  
  // Lọc khoá học theo Hạng + tìm kiếm tên khóa
  const categoryCourses = useMemo(
    () => courses.filter(c => c.category === selectedCategory),
    [courses, selectedCategory]
  );
  const filteredCourses = useMemo(
    () =>
      categoryCourses.filter(
        c => !courseSearch.trim() || c.name.toLowerCase().includes(courseSearch.trim().toLowerCase())
      ),
    [categoryCourses, courseSearch]
  );
  
  const [selectedCourseName, setSelectedCourseName] = useState<string | null>(null);
  
  // Tự động chọn khoá đầu tiên khi đổi hạng
  if (selectedCourseName !== null && !categoryCourses.find(c => c.name === selectedCourseName)) {
    if (categoryCourses.length > 0) {
      setSelectedCourseName(categoryCourses[0].name);
    } else {
      setSelectedCourseName(null);
    }
  } else if (selectedCourseName === null && categoryCourses.length > 0) {
    setSelectedCourseName(categoryCourses[0].name);
  }
  
  const [newStudent, setNewStudent] = useState({
    name: "",
    dob: "",
    phone: "",
    cccd: "",
    teacher: "",
    hocPhi: 0,
    hinhThuc: "",
    ghiChu: ""
  });

  const selectedCourse = courses.find(c => c.name === selectedCourseName);
  const defaultMucPhi = selectedCourse?.category === "C1" ? 8000000 : 6000000;

  const courseStats = useMemo(() => {
    if (!selectedCourse) return { total: 0, paidCount: 0, owingCount: 0, totalPaid: 0, totalOwing: 0 };
    const total = selectedCourse.students.length;
    let paidCount = 0;
    let owingCount = 0;
    let totalPaid = 0;
    let totalOwing = 0;
    for (const s of selectedCourse.students) {
      totalPaid += Number(s.hocPhi || 0);
      if (s.thieu <= 0 && s.hocPhi > 0) {
        paidCount += 1;
      } else {
        owingCount += 1;
        if (s.thieu > 0) totalOwing += Number(s.thieu);
      }
    }
    return { total, paidCount, owingCount, totalPaid, totalOwing };
  }, [selectedCourse]);

  const visibleStudents = useMemo(() => {
    if (!selectedCourse) return [];
    return selectedCourse.students.filter(s => {
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        [s.name, s.phone, s.cccd, s.teacher, s.ghiChu].some(v =>
          String(v || "").toLowerCase().includes(q)
        );
      const isPaid = s.thieu <= 0 && s.hocPhi > 0;
      const matchFee =
        feeFilter === "ALL" ||
        (feeFilter === "PAID" && isPaid) ||
        (feeFilter === "OWING" && !isPaid);
      return matchSearch && matchFee;
    });
  }, [selectedCourse, searchQuery, feeFilter]);

  const handleEnroll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    if (!newStudent.name.trim()) {
      alert("Vui lòng nhập tên học viên!");
      return;
    }

    const newStt = selectedCourse.students.length > 0 
      ? Math.max(...selectedCourse.students.map(s => s.stt)) + 1 
      : 1;

    const mucPhi = defaultMucPhi;
    const thieu = Math.max(0, mucPhi - (newStudent.hocPhi || 0));

    const student: AdmissionStudent = {
      stt: newStt,
      name: newStudent.name.trim(),
      dob: newStudent.dob,
      phone: newStudent.phone,
      cccd: newStudent.cccd,
      teacher: newStudent.teacher.trim() || "Chưa phân bổ",
      ngayNop: new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
      hocPhi: newStudent.hocPhi || 0,
      mucPhi: mucPhi,
      thieu: thieu,
      hinhThuc: newStudent.hinhThuc,
      ghiChu: newStudent.ghiChu
    };

    // Update local state for now
    const updatedCourses = courses.map(c => {
      if (c.name === selectedCourse.name) {
        return {
          ...c,
          students: [...c.students, student]
        };
      }
      return c;
    });

    setCourses(updatedCourses);
    setNewStudent({ name: "", dob: "", phone: "", cccd: "", teacher: "", hocPhi: 0, hinhThuc: "", ghiChu: "" });
    setIsAddModalOpen(false);
    alert("Thêm học viên thành công! (Dữ liệu đang được lưu tạm trên giao diện)");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Quản lý Danh sách Tuyển sinh theo Khóa</h1>
          <p className="text-xs text-slate-500 mt-0.5">Chọn hạng xe và khóa học bên trái để tra cứu học phí hoặc thêm học viên mới</p>
        </div>
        {/* Tabs Hạng Xe */}
        <div className="inline-flex flex-wrap gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 self-start sm:self-auto max-w-full">
          {['B2', 'B1', 'C1'].map(cat => {
            const count = courses.filter(c => c.category === cat).length;
            return (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 sm:px-4 py-1.5 text-sm font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                  selectedCategory === cat 
                    ? 'bg-white text-indigo-700 shadow-sm' 
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>Hạng {cat}</span>
                <span className={`text-xs px-1.5 py-0.5 rounded-md font-bold leading-none ${selectedCategory === cat ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-200/80 text-slate-600'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Cột 1: Danh sách Khóa Học */}
        <div className="lg:col-span-1 flex flex-col gap-4">
          <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <CardHeader className="p-4 bg-slate-50/70 border-b border-slate-200 space-y-3">
              <CardTitle className="text-sm font-bold text-slate-800 flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                    <GraduationCap className="w-4 h-4" />
                  </div>
                  <span>Danh sách Khóa ({filteredCourses.length})</span>
                </span>
              </CardTitle>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={courseSearch}
                  onChange={e => setCourseSearch(e.target.value)}
                  placeholder="Lọc nhanh tên khóa..."
                  className="w-full h-9 pl-9 pr-7 text-xs sm:text-sm font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {courseSearch && (
                  <button
                    type="button"
                    onClick={() => setCourseSearch("")}
                    aria-label="Xóa lọc khóa"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-0 divide-y divide-slate-100">
              {filteredCourses.length === 0 && <div className="p-6 text-center text-slate-500 text-sm">Không tìm thấy khóa học nào.</div>}
              {filteredCourses.map((course, idx) => (
                <div 
                  key={`${course.name}-${idx}`}
                  onClick={() => setSelectedCourseName(course.name)}
                  className={`p-3.5 cursor-pointer transition-colors hover:bg-indigo-50/50 flex items-center justify-between gap-2 ${selectedCourseName === course.name ? 'bg-indigo-50/80 border-l-4 border-l-indigo-600' : 'border-l-4 border-l-transparent'}`}
                >
                  <h3 className="font-bold text-slate-800 text-sm truncate">{course.name}</h3>
                  <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap ${
                    selectedCourseName === course.name ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}>
                    <Users className="w-3 h-3" /> {course.students.length} HV
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Cột 2 & 3: Chi tiết Khóa & Tuyển Sinh */}
        <div className="lg:col-span-3 flex flex-col gap-4 min-w-0">
          {!selectedCourse ? (
            <div className="h-[400px] bg-slate-50 border border-slate-200 border-dashed rounded-xl flex flex-col items-center justify-center text-slate-400">
              <UserPlus className="w-12 h-12 mb-4 text-slate-300" />
              <p className="font-semibold text-lg">Chọn một khóa học ở cột trái để xem danh sách</p>
            </div>
          ) : (
            <>
              {/* Thẻ Thống Kê Nhanh Khóa Đang Chọn */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 font-medium">Tổng học viên</div>
                    <div className="text-lg font-extrabold text-slate-800 whitespace-nowrap">{courseStats.total} HV</div>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100 shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 font-medium">Đã đóng đủ</div>
                    <div className="text-lg font-extrabold text-emerald-700 whitespace-nowrap">{courseStats.paidCount} HV</div>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600 border border-blue-100 shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 font-medium">Tổng thực thu</div>
                    <div className="text-base font-extrabold text-blue-700 whitespace-nowrap">{courseStats.totalPaid.toLocaleString('en-US')} đ</div>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-rose-50 text-rose-600 border border-rose-100 shrink-0">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 font-medium">Tổng còn thiếu</div>
                    <div className="text-base font-extrabold text-rose-600 whitespace-nowrap">{courseStats.totalOwing.toLocaleString('en-US')} đ</div>
                  </div>
                </div>
              </div>

              {/* Nút Thêm và Danh sách học viên */}
              <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <CardHeader className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-col xl:flex-row justify-between xl:items-center gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                        <Users className="w-4 h-4" />
                      </div>
                      <h2 className="text-lg font-extrabold text-slate-900">
                        Khóa {selectedCourse.name} ({visibleStudents.length}/{selectedCourse.students.length} HV)
                      </h2>
                    </div>
                    <div className="inline-flex flex-wrap items-center gap-0.5 bg-slate-200/70 p-0.5 rounded-lg text-xs font-semibold max-w-full">
                      <button
                        type="button"
                        onClick={() => setFeeFilter("ALL")}
                        className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${feeFilter === "ALL" ? "bg-white text-slate-800 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
                      >
                        Tất cả ({courseStats.total})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFeeFilter("PAID")}
                        className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${feeFilter === "PAID" ? "bg-white text-emerald-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
                      >
                        Đã đóng đủ ({courseStats.paidCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFeeFilter("OWING")}
                        className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${feeFilter === "OWING" ? "bg-white text-rose-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"}`}
                      >
                        Còn thiếu ({courseStats.owingCount})
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative flex-1 sm:flex-none">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input 
                        type="text" 
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Tìm theo tên, SĐT, CCCD, GV..." 
                        className="h-9 pl-9 pr-8 border border-slate-200 bg-white rounded-lg text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-60"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          aria-label="Xóa tìm kiếm"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button 
                      onClick={() => setIsAddModalOpen(true)}
                      className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white px-4 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors shadow-xs shrink-0 cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" /> Thêm Học Viên
                    </button>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto overflow-y-hidden bg-white">
                    <table className="w-full text-left text-sm text-slate-600 whitespace-nowrap">
                      <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3">STT</th>
                          <th className="px-4 py-3">Ngày nộp</th>
                          <th className="px-4 py-3">Họ và Tên</th>
                          <th className="px-4 py-3">Năm sinh</th>
                          <th className="px-4 py-3">SĐT / CCCD</th>
                          <th className="px-4 py-3">Học phí (VNĐ)</th>
                          <th className="px-4 py-3">Thiếu (VNĐ)</th>
                          <th className="px-4 py-3">Hình thức</th>
                          <th className="px-4 py-3">Giáo viên</th>
                          <th className="px-4 py-3">Ghi chú</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleStudents.length === 0 && (
                          <tr>
                            <td colSpan={10} className="px-4 py-8 text-center text-slate-500 font-medium">
                              {selectedCourse.students.length === 0
                                ? "Chưa có học viên nào trong khóa này."
                                : "Không tìm thấy học viên nào khớp với bộ lọc hiện tại."}
                            </td>
                          </tr>
                        )}
                        {visibleStudents.map((student, idx) => {
                          let feeColor = "bg-red-100 text-red-700 border-red-200"; // Chưa đóng
                          if (student.hocPhi > 0 && student.thieu > 0) feeColor = "bg-yellow-100 text-yellow-700 border-yellow-200"; // Đóng 1 phần
                          if (student.thieu <= 0 && student.hocPhi > 0) feeColor = "bg-green-100 text-green-700 border-green-200"; // Đóng đủ

                          return (
                            <tr key={idx} className="hover:bg-indigo-50/25 transition-colors bg-white">
                              <td className="px-4 py-3 font-semibold whitespace-nowrap">{student.stt}</td>
                              <td className="px-4 py-3 whitespace-nowrap">{student.ngayNop || '-'}</td>
                              <td className="px-4 py-3 font-bold text-slate-800 whitespace-nowrap">{student.name}</td>
                              <td className="px-4 py-3 whitespace-nowrap">{student.dob || '-'}</td>
                              <td className="px-4 py-3 text-xs whitespace-nowrap">
                                <div className="font-medium text-slate-700 whitespace-nowrap">{student.phone || '-'}</div>
                                {student.cccd && <div className="text-slate-400 font-mono whitespace-nowrap">{student.cccd}</div>}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span className={`px-2 py-1 rounded font-bold border whitespace-nowrap ${feeColor}`}>
                                  {student.hocPhi.toLocaleString('en-US')}
                                </span>
                              </td>
                              <td className="px-4 py-3 font-bold text-slate-700 whitespace-nowrap">
                                {student.thieu > 0 ? (
                                  <span className="text-rose-600 whitespace-nowrap">{student.thieu.toLocaleString('en-US')}</span>
                                ) : (
                                  <span className="text-emerald-600 text-xs font-semibold whitespace-nowrap">Đủ</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs whitespace-nowrap">{student.hinhThuc || '-'}</td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span className="bg-blue-50 text-blue-700 px-2 py-1 rounded font-medium border border-blue-100 flex items-center w-max gap-1 whitespace-nowrap">
                                  <Car className="w-3 h-3" /> {student.teacher || 'Chưa phân bổ'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-xs max-w-[150px] truncate" title={student.ghiChu}>{student.ghiChu || '-'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>

      {/* Modal Thêm Học Viên */}
      {isAddModalOpen && selectedCourse && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
          onClick={() => setIsAddModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <UserPlus className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800 truncate">
                  Thêm Học Viên Mới - {selectedCourse.name}
                </h3>
              </div>
              <button 
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleEnroll}>
              <div className="p-6 bg-white grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-xs font-bold text-slate-700">HỌ VÀ TÊN *</label>
                  <input 
                    type="text" 
                    value={newStudent.name}
                    onChange={e => setNewStudent({...newStudent, name: e.target.value})}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="VD: Nguyễn Văn A"
                    required
                  />
                </div>
                
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">NĂM SINH / NGÀY SINH</label>
                  <input 
                    type="text" 
                    value={newStudent.dob}
                    onChange={e => setNewStudent({...newStudent, dob: e.target.value})}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="VD: 1995 hoặc 15-08-1995"
                  />
                </div>
                
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">SỐ ĐIỆN THOẠI</label>
                  <input 
                    type="text" 
                    value={newStudent.phone}
                    onChange={e => setNewStudent({...newStudent, phone: e.target.value})}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="090..."
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">SỐ CCCD</label>
                  <input 
                    type="text" 
                    value={newStudent.cccd}
                    onChange={e => setNewStudent({...newStudent, cccd: e.target.value})}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="079..."
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">GIÁO VIÊN PHỤ TRÁCH</label>
                  <input 
                    type="text" 
                    value={newStudent.teacher}
                    onChange={e => setNewStudent({...newStudent, teacher: e.target.value})}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Bỏ trống nếu chưa phân bổ"
                  />
                </div>
                
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">HỌC PHÍ ĐÓNG (VNĐ)</label>
                  <input 
                    type="number" 
                    value={newStudent.hocPhi || ''}
                    onChange={e => setNewStudent({...newStudent, hocPhi: Number(e.target.value)})}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder={`Mức chuẩn: ${defaultMucPhi.toLocaleString('en-US')}`}
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setNewStudent({ ...newStudent, hocPhi: defaultMucPhi })}
                      className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                    >
                      Đóng đủ ({defaultMucPhi.toLocaleString('en-US')})
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewStudent({ ...newStudent, hocPhi: defaultMucPhi / 2 })}
                      className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                    >
                      Đóng 50% ({(defaultMucPhi / 2).toLocaleString('en-US')})
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewStudent({ ...newStudent, hocPhi: 0 })}
                      className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                    >
                      Chưa đóng (0)
                    </button>
                  </div>
                </div>
                
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">HÌNH THỨC THANH TOÁN</label>
                  <select 
                    value={newStudent.hinhThuc || ''}
                    onChange={e => setNewStudent({...newStudent, hinhThuc: e.target.value})}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  >
                    <option value="">Chọn...</option>
                    <option value="Tiền mặt">Tiền mặt</option>
                    <option value="Chuyển khoản">Chuyển khoản</option>
                  </select>
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-xs font-bold text-slate-700">GHI CHÚ</label>
                  <input 
                    type="text" 
                    value={newStudent.ghiChu}
                    onChange={e => setNewStudent({...newStudent, ghiChu: e.target.value})}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Ghi chú thêm (nếu có)..."
                  />
                </div>
              </div>
              
              <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
                <button 
                  type="button" 
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-sm font-bold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  Hủy Bỏ
                </button>
                <button 
                  type="submit" 
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-5 rounded-lg shadow-xs transition-colors flex items-center justify-center gap-2 text-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Đăng Ký Học Viên
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

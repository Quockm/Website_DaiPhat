"use client";

import { useState, useEffect } from "react";
import { getStudentsByCourse } from "@/actions/contracts";
import { Button } from "@/components/ui/button";
import { FileDown, Users, Loader2, Bike, Car, Search, FileText } from "lucide-react";

interface Course {
  MaKhoa: string;
  HangXe: string;
  KhaiGiang: string | null;
}

interface Student {
  MaDK: string;
  HoTen: string;
  NgaySinh: string;
  CCCD: string;
  SDT: string;
  DiaChi: string;
  HocPhi: number;
  HoSoDaThu: string;
  MaKhoa: string;
}

const TEMPLATES_HOPTDONG_MOTO = [
  "1.1 HĐĐT_Phụ lục 01 (A1).docx",
  "1.2 HĐĐT_Phụ lục 01 (A).docx"
];

const TEMPLATES_HOPTDONG_OTO = [
  "1.1 HĐĐT_Phụ Lục (BSS).docx",
  "1.2 HĐĐT_Phụ Lục (B01).docx",
  "1.3 HĐĐT_Phụ Lục ((C1).docx"
];

const TEMPLATES_PHIEUTHU = [
  "2.1 Phiếu thu (BSS).docx",
  "2.2 Phiếu thu (B01).docx",
  "2.2 Phiếu thu (C1).docx"
];

export default function ContractsClient({ courses }: { courses: Course[] }) {
  const [activeTab, setActiveTab] = useState<'MOTO' | 'OTO'>('MOTO');
  
  const [selectedCourse, setSelectedCourse] = useState<string>("");
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<string>("");
  
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [exportingFile, setExportingFile] = useState<string | null>(null);

  // Search and Filter
  const [courseSearch, setCourseSearch] = useState("");
  const [hangXeFilter, setHangXeFilter] = useState("");
  const [studentSearch, setStudentSearch] = useState("");

  // Template selections
  const [motoHdTemplate, setMotoHdTemplate] = useState(TEMPLATES_HOPTDONG_MOTO[0]);
  const [otoHdTemplate, setOtoHdTemplate] = useState(TEMPLATES_HOPTDONG_OTO[0]);
  const [otoPtTemplate, setOtoPtTemplate] = useState(TEMPLATES_PHIEUTHU[0]);

  const filteredCourses = courses.filter(c => {
    const isMoto = c.HangXe === 'A' || c.HangXe === 'A1';
    const matchesTab = activeTab === 'MOTO' ? isMoto : !isMoto;
    const matchesSearch = c.MaKhoa.toLowerCase().includes(courseSearch.toLowerCase());
    const matchesHang = hangXeFilter ? c.HangXe === hangXeFilter : true;
    return matchesTab && matchesSearch && matchesHang;
  });

  const filteredStudents = students.filter(s => 
    s.HoTen.toLowerCase().includes(studentSearch.toLowerCase()) || 
    s.CCCD.includes(studentSearch)
  );

  // Available HangXe for current tab
  const availableHangXe = Array.from(new Set(courses.filter(c => {
    const isMoto = c.HangXe === 'A' || c.HangXe === 'A1';
    return activeTab === 'MOTO' ? isMoto : !isMoto;
  }).map(c => c.HangXe)));

  // Reset selections when tab changes
  useEffect(() => {
    setSelectedCourse("");
    setStudents([]);
    setSelectedStudent("");
    setCourseSearch("");
    setHangXeFilter("");
    setStudentSearch("");
  }, [activeTab]);

  useEffect(() => {
    if (selectedCourse) {
      setLoadingStudents(true);
      getStudentsByCourse(selectedCourse).then(data => {
        setStudents(data);
        setLoadingStudents(false);
      });
    } else {
      setStudents([]);
      setSelectedStudent("");
    }
  }, [selectedCourse]);

  const handleExportSingle = async (templateName: string) => {
    if (!selectedCourse || !selectedStudent || !templateName) return;
    
    setExportingFile(`single-${templateName}`);
    try {
      const student = students.find(s => s.MaDK === selectedStudent);
      const res = await fetch("/api/export/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template: templateName,
          student,
          bulk: false,
          courseName: selectedCourse,
          hangXe: courses.find(c => c.MaKhoa === selectedCourse)?.HangXe || ""
        })
      });

      if (!res.ok) throw new Error("Failed to generate file");

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${student?.HoTen}_${templateName}`;
      a.click();
    } catch (error) {
      console.error(error);
      alert("Đã xảy ra lỗi khi in hợp đồng cá nhân!");
    } finally {
      setExportingFile(null);
    }
  };

  const handleExportBulk = async (templateName: string) => {
    if (!selectedCourse || students.length === 0 || !templateName) return;
    
    setExportingFile(`bulk-${templateName}`);
    try {
      const res = await fetch("/api/export/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template: templateName,
          students: students,
          bulk: true,
          courseName: selectedCourse,
          hangXe: courses.find(c => c.MaKhoa === selectedCourse)?.HangXe || ""
        })
      });

      if (!res.ok) throw new Error("Failed to generate zip");

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `HopDong_${selectedCourse}_${templateName.replace('.docx', '')}.zip`;
      a.click();
    } catch (error) {
      console.error(error);
      alert("Đã xảy ra lỗi khi in hợp đồng hàng loạt!");
    } finally {
      setExportingFile(null);
    }
  };

  const FileRow = ({ 
    label, 
    templates, 
    selected, 
    onChange 
  }: { 
    label: string, 
    templates?: string[], 
    selected: string, 
    onChange?: (v: string) => void 
  }) => (
    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-4 border border-slate-200 rounded-xl bg-slate-50/50 hover:bg-indigo-50/20 hover:border-indigo-200 transition-colors">
      <div className="flex-1 space-y-1.5 w-full">
        <h4 className="font-bold text-slate-800 text-sm md:text-base">{label}</h4>
        {templates && onChange ? (
          <select
            className="w-full md:w-72 h-9 border border-slate-200 rounded-lg px-3 text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-slate-700"
            value={selected}
            onChange={(e) => onChange(e.target.value)}
          >
            {templates.map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        ) : (
          <div className="text-sm text-slate-600 border border-slate-200 bg-white rounded-lg px-3 py-1.5 w-full md:w-72 truncate font-medium">
            {selected}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2.5 w-full md:w-auto shrink-0">
        <Button 
          onClick={() => handleExportSingle(selected)}
          disabled={!selectedStudent || exportingFile !== null}
          variant="default"
          className="flex-1 md:flex-none bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg"
        >
          {exportingFile === `single-${selected}` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileDown className="w-4 h-4 mr-2" />}
          Tải Cá nhân
        </Button>
        <Button 
          onClick={() => handleExportBulk(selected)}
          disabled={students.length === 0 || exportingFile !== null}
          variant="outline"
          className="flex-1 md:flex-none bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 font-bold shadow-xs rounded-lg"
        >
          {exportingFile === `bulk-${selected}` ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileDown className="w-4 h-4 mr-2" />}
          Tải Hàng loạt
        </Button>
      </div>
    </div>
  );

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">Hợp đồng & Biên bản Thanh lý</h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('MOTO')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs sm:text-sm border transition-colors whitespace-nowrap ${
                activeTab === 'MOTO' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Bike className="w-4 h-4" />
              MÔ TÔ (A1, A)
            </button>
            <button
              onClick={() => setActiveTab('OTO')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs sm:text-sm border transition-colors whitespace-nowrap ${
                activeTab === 'OTO' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Car className="w-4 h-4" />
              Ô TÔ (B, C)
            </button>
          </div>
        </div>

        <div className="p-6 bg-white space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <label className="text-sm font-bold text-slate-700 block">1. Chọn Khóa học</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input 
                    type="text" 
                    placeholder="Tìm mã khóa..." 
                    className="w-full h-9 pl-9 pr-3 border border-slate-200 rounded-lg text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                  />
                </div>
                <select
                  className="w-1/3 h-9 border border-slate-200 rounded-lg px-3 text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-slate-700"
                  value={hangXeFilter}
                  onChange={(e) => setHangXeFilter(e.target.value)}
                >
                  <option value="">Hạng</option>
                  {availableHangXe.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
              <select
                className="w-full h-10 border border-slate-200 rounded-lg px-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all bg-white font-semibold text-slate-800"
                value={selectedCourse}
                onChange={(e) => setSelectedCourse(e.target.value)}
              >
                <option value="">-- Chọn khóa học --</option>
                {filteredCourses.length === 0 ? (
                  <option value="" disabled>Không tìm thấy khóa nào...</option>
                ) : (
                  filteredCourses.map(c => (
                    <option key={c.MaKhoa} value={c.MaKhoa}>
                      {c.MaKhoa} (Hạng {c.HangXe})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-3">
              <label className="text-sm font-bold text-slate-700 flex items-center justify-between">
                <span>2. Chọn Học viên</span>
                {selectedCourse && (
                  <span className="text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                    Áp dụng cho tải cá nhân
                  </span>
                )}
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input 
                  type="text" 
                  placeholder="Tìm tên hoặc CCCD..." 
                  className="w-full h-9 pl-9 pr-3 border border-slate-200 rounded-lg text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500 bg-white disabled:opacity-50"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  disabled={students.length === 0}
                />
              </div>
              <select
                className="w-full h-10 border border-slate-200 rounded-lg px-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all bg-white font-semibold text-slate-800 disabled:opacity-50"
                value={selectedStudent}
                onChange={(e) => setSelectedStudent(e.target.value)}
                disabled={students.length === 0}
              >
                <option value="">-- Chọn học viên --</option>
                {filteredStudents.length === 0 ? (
                  <option value="" disabled>{students.length > 0 ? "Không tìm thấy học viên..." : "Chưa chọn khóa học"}</option>
                ) : (
                  filteredStudents.map(s => {
                    const isComplete = s.HoTen && s.CCCD && s.NgaySinh && s.DiaChi && s.SDT;
                    return (
                      <option key={s.MaDK} value={s.MaDK}>
                        {isComplete ? "✅ " : "⚠️ "}{s.HoTen} - {s.CCCD || "Trống CCCD"}
                      </option>
                    );
                  })
                )}
              </select>
              {loadingStudents && <p className="text-xs sm:text-sm text-indigo-600 font-medium flex items-center mt-1.5"><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Đang tải dữ liệu...</p>}
              {!loadingStudents && selectedCourse && students.length > 0 && (
                <p className="text-xs sm:text-sm text-emerald-600 font-semibold flex items-center mt-1.5">
                  <Users className="w-3.5 h-3.5 mr-1.5" />
                  Đã tải {students.length} học viên
                </p>
              )}
            </div>
          </div>

          {selectedCourse && (
            <div className="space-y-4 pt-6 border-t border-slate-200">
              <div className="flex items-center gap-2 mb-1">
                <div className="h-5 w-1.5 bg-indigo-600 rounded-full"></div>
                <h3 className="font-extrabold text-base sm:text-lg text-slate-900">3. In Biểu mẫu ({activeTab})</h3>
              </div>
              
              {activeTab === 'MOTO' && (
                <div className="space-y-3">
                  <FileRow 
                    label="File 1: Hợp đồng Đào tạo" 
                    templates={TEMPLATES_HOPTDONG_MOTO} 
                    selected={motoHdTemplate} 
                    onChange={setMotoHdTemplate} 
                  />
                  <FileRow 
                    label="File 2: Biên bản Thanh lý" 
                    selected="2. BBTL MÔ TÔ.docx" 
                  />
                </div>
              )}

              {activeTab === 'OTO' && (
                <div className="space-y-3">
                  <FileRow 
                    label="File 1: Hợp đồng Đào tạo" 
                    templates={TEMPLATES_HOPTDONG_OTO} 
                    selected={otoHdTemplate} 
                    onChange={setOtoHdTemplate} 
                  />
                  <FileRow 
                    label="File 2: Phiếu thu" 
                    templates={TEMPLATES_PHIEUTHU} 
                    selected={otoPtTemplate} 
                    onChange={setOtoPtTemplate} 
                  />
                  <FileRow 
                    label="File 3: Biên bản Thanh lý" 
                    selected="3. Biên bản thanh lý.docx" 
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

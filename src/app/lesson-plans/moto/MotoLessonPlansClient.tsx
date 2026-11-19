"use client";

import { useState, useEffect } from "react";
import { getStudents, getCourseInfo } from "@/actions/students";
import { getTeachers } from "@/actions/teachers";
import { Download, Search, AlertCircle, FileText, Calendar, Users, Map, Settings, Archive } from "lucide-react";

export default function MotoLessonPlansClient({ courses }: { courses: { MaKhoa: string, Hang: string }[] }) {
  const [category, setCategory] = useState("A1");
  const [search, setSearch] = useState("");
  const [selectedCourse, setSelectedCourse] = useState("");
  const [filteredCourses, setFilteredCourses] = useState<{ MaKhoa: string, Hang: string }[]>([]);
  
  const [students, setStudents] = useState<any[]>([]);
  const [courseInfo, setCourseInfo] = useState<any>(null);
  
  const [wordTemplate, setWordTemplate] = useState("");
  const [biaTemplate, setBiaTemplate] = useState("");
  const [excelTemplate, setExcelTemplate] = useState("");

  const [gvLT, setGvLT] = useState("");
  const [gvTH, setGvTH] = useState("");
  const [className, setClassName] = useState("");
  const [ngayThi, setNgayThi] = useState("");
  const [khaiGiang, setKhaiGiang] = useState("");
  const [beGiang, setBeGiang] = useState("");

  const [exportingWord, setExportingWord] = useState(false);
  const [exportingBia, setExportingBia] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);

  const [allTeachers, setAllTeachers] = useState<any[]>([]);
  const [showOnlyMotoTeachers, setShowOnlyMotoTeachers] = useState(false);

  // Fetch teachers
  useEffect(() => {
    const fetchT = async () => {
      try {
        const res = await getTeachers(1, 1000, "", "all");
        if (res && res.data) {
          setAllTeachers(res.data);
        }
      } catch (e) {
        console.error("Error fetching teachers", e);
      }
    };
    fetchT();
  }, []);

  const displayedTeachers = showOnlyMotoTeachers 
    ? allTeachers.filter(t => {
        const gvth = (t.HangGVTH || "").toUpperCase();
        const gplx = (t.HangGPLX || "").toUpperCase();
        return gvth.includes("A") || gplx.includes("A");
      })
    : allTeachers;

  const uniqueTeacherNames = Array.from(new Set(displayedTeachers.map(t => t.HoTen))).sort();

  // Lọc khóa học theo Hạng Mô tô (A1 hoặc A) sử dụng trường Hang
  useEffect(() => {
    let list = courses;
    if (category === "A1") {
      list = courses.filter(c => c.Hang === "A1" || c.Hang === "A1M" || c.Hang === "A.03");
    } else if (category === "A") {
      list = courses.filter(c => c.Hang === "A");
    } else if (category === "A2") {
      list = courses.filter(c => c.Hang === "A2" || c.Hang === "AM");
    }
    
    if (search) {
      list = list.filter(c => c.MaKhoa.toLowerCase().includes(search.toLowerCase()));
    }
    
    // Sort courses by code for better UX
    list = [...list].sort((a, b) => a.MaKhoa.localeCompare(b.MaKhoa));
    
    setFilteredCourses(list);
  }, [category, search, courses]);

  // Cập nhật biểu mẫu và thông tin khi đổi khóa
  useEffect(() => {
    if (category === "A1") {
      setWordTemplate("GA A1m.docx");
      setBiaTemplate("BIA A1m.docx");
      setExcelTemplate("SLL A1m.xlsx");
    } else {
      setWordTemplate("GA Am.docx");
      setBiaTemplate("BIA Am.docx");
      setExcelTemplate("SLL Am.xlsx");
    }

    if (selectedCourse) {
      fetchCourseData(selectedCourse);
    } else {
      setStudents([]);
      setCourseInfo(null);
    }
  }, [selectedCourse, category]);

  const fetchCourseData = async (courseCode: string) => {
    try {
      const result = await getStudents(1, 1000, courseCode);
      setStudents(result.data || []);
      const info = await getCourseInfo(courseCode);
      setCourseInfo(info);
      if (info) {
        setNgayThi(info.dk_sat_hach || "");
        setKhaiGiang(info.khai_giang || "");
        setBeGiang(info.be_giang || "");
      }
    } catch (e) {
      console.error(e);
      setStudents([]);
    }
  };

  const getNextWorkingDay = (date: Date) => {
    let nextDay = new Date(date);
    nextDay.setDate(nextDay.getDate() + 1);
    if (nextDay.getDay() === 0) nextDay.setDate(nextDay.getDate() + 1);
    return nextDay;
  };

  const parseDateStr = (str: string) => {
    if(!str) return null;
    let parts = str.split('/');
    if(parts.length === 3) return new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
    return null;
  };

  const formatDateObj = (date: Date) => {
    return ("0" + date.getDate()).slice(-2) + "/" + ("0" + (date.getMonth() + 1)).slice(-2) + "/" + date.getFullYear();
  };

  const renderTKB = () => {
    if (!khaiGiang) return <div className="text-red-500 italic p-4 text-center text-sm">Chưa có ngày khai giảng hợp lệ.</div>;
    
    let kg_date = parseDateStr(khaiGiang);
    if (!kg_date) return <div className="text-red-500 italic p-4 text-center text-sm">Định dạng ngày KG không đúng (dd/MM/yyyy).</div>;

    let isA1 = category === "A1";
    let lt_days = isA1 ? 1 : 2; 
    let max_th_days = isA1 ? 1 : 8; 

    let current_date = new Date(kg_date);
    if (current_date.getDay() === 0) current_date = getNextWorkingDay(current_date);

    let html: any[] = [];
    for(let i=0; i<lt_days; i++) {
        html.push(
          <div key={`lt-${i}`} className="bg-white border border-slate-200 border-l-4 border-l-blue-500 p-3 rounded-md flex justify-between text-xs mb-2 shadow-sm">
            <span className="font-bold text-slate-800">Ngày {formatDateObj(current_date)}</span>
            <span className="text-slate-500 font-medium">Học Lý Thuyết</span>
          </div>
        );
        if(i < lt_days - 1 || max_th_days > 0) current_date = getNextWorkingDay(current_date);
    }

    if(max_th_days > 0) {
        let th_count = 0;
        while(th_count < max_th_days) {
            html.push(
              <div key={`th-${th_count}`} className="bg-white border border-slate-200 border-l-4 border-l-emerald-500 p-3 rounded-md flex justify-between text-xs mb-2 shadow-sm">
                <span className="font-bold text-slate-800">Ngày {formatDateObj(current_date)}</span>
                <span className="text-slate-500 font-medium">Thực Hành Lái Xe</span>
              </div>
            );
            th_count++;
            if(th_count < max_th_days) current_date = getNextWorkingDay(current_date);
        }
    }
    return <div className="mt-3">{html}</div>;
  };

  const calculatePayload = () => {
    let tu_ngay = "";
    let den_ngay = "";
    let ngay_ky_full = "";
    let dates: string[] = [];

    if (khaiGiang) {
      let kg_date = parseDateStr(khaiGiang);
      if (kg_date) {
        ngay_ky_full = `Ngày ${("0" + kg_date.getDate()).slice(-2)} tháng ${("0" + (kg_date.getMonth() + 1)).slice(-2)} năm ${kg_date.getFullYear()}`;
        
        let isA1 = category === "A1";
        let lt_days = isA1 ? 1 : 2; 
        let max_th_days = isA1 ? 1 : 8; 

        let current_date = new Date(kg_date);
        if (current_date.getDay() === 0) current_date = getNextWorkingDay(current_date);
        
        for(let i=0; i<lt_days; i++) {
          dates.push(formatDateObj(current_date));
          if(i < lt_days - 1 || max_th_days > 0) current_date = getNextWorkingDay(current_date);
        }

        if(max_th_days > 0) {
            tu_ngay = formatDateObj(current_date); 
            let th_count = 0;
            while(th_count < max_th_days) {
                dates.push(formatDateObj(current_date));
                den_ngay = formatDateObj(current_date); 
                th_count++;
                if(th_count < max_th_days) current_date = getNextWorkingDay(current_date);
            }
        }
      }
    }

    return {
      khoa: {
        ma_khoa: selectedCourse,
        sl_hv: students.length,
        quyet_dinh: courseInfo?.quyet_dinh || selectedCourse
      },
      hang: category,
      template: wordTemplate,
      biaTemplate: biaTemplate,
      excelTemplate: excelTemplate,
      ngay_thi: ngayThi,
      tu_ngay: tu_ngay,
      den_ngay: den_ngay,
      khai_giang: khaiGiang,
      be_giang: beGiang,
      ngay_ky_full: ngay_ky_full,
      lop: className,
      giao_vien: gvLT || gvTH, // Gộp lại cho đơn giản hoặc gửi cả 2
      gv_lt: gvLT,
      gv_th: gvTH,
      dates: dates,
      students: students
    };
  };

  const handleExportWord = async () => {
    if (!selectedCourse) return alert("Vui lòng chọn khóa học");
    setExportingWord(true);
    try {
      const payload = calculatePayload();
      const res = await fetch("/api/export/moto/docx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error("Lỗi máy chủ");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `GA_Moto_${selectedCourse}.docx`;
      a.click();
    } catch (e) {
      alert("Lỗi xuất Word");
    }
    setExportingWord(false);
  };

  const handleExportBia = async () => {
    if (!selectedCourse) return alert("Vui lòng chọn khóa học");
    setExportingBia(true);
    try {
      const payload = calculatePayload();
      payload.template = biaTemplate; // Use Bia template
      const res = await fetch("/api/export/moto/docx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error("Lỗi máy chủ");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BIA_Moto_${selectedCourse}.docx`;
      a.click();
    } catch (e) {
      alert("Lỗi xuất Bìa");
    }
    setExportingBia(false);
  };

  const handleExportExcel = async () => {
    if (!selectedCourse) return alert("Vui lòng chọn khóa học");
    setExportingExcel(true);
    try {
      const payload = calculatePayload();
      const res = await fetch("/api/export/moto/xlsx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error("Lỗi máy chủ");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SoLenLop_Moto_${selectedCourse}.xlsx`;
      a.click();
    } catch (e) {
      alert("Lỗi xuất Excel");
    }
    setExportingExcel(false);
  };

  const handleExportZip = async () => {
    if (!selectedCourse) return alert("Vui lòng chọn khóa học");
    setExportingZip(true);
    try {
      const payload = calculatePayload();
      payload.template = wordTemplate; 
      payload.biaTemplate = biaTemplate;
      payload.excelTemplate = excelTemplate;
      
      const res = await fetch("/api/export/moto/zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error("Lỗi máy chủ");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${selectedCourse}.zip`;
      a.click();
      alert("Đã xuất và tải lên Drive thành công!");
    } catch (e) {
      alert("Lỗi xuất File ZIP");
    }
    setExportingZip(false);
  };

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">Giáo án & Sổ Lên Lớp Mô Tô</h2>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button 
              disabled={!selectedCourse || exportingWord}
              onClick={handleExportWord}
              className="h-9 flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white px-3.5 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              {exportingWord ? 'Đang xử lý...' : 'Xuất Giáo Án Word'}
            </button>
            
            <button 
              disabled={!selectedCourse || exportingBia}
              onClick={handleExportBia}
              className="h-9 flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white px-3.5 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              {exportingBia ? 'Đang xử lý...' : 'Xuất Bìa Word'}
            </button>

            <button 
              disabled={!selectedCourse || exportingExcel}
              onClick={handleExportExcel}
              className="h-9 flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white px-3.5 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              {exportingExcel ? 'Đang xử lý...' : 'Xuất Sổ Lên Lớp'}
            </button>

            <button 
              disabled={!selectedCourse || exportingZip}
              onClick={handleExportZip}
              className="h-9 flex items-center gap-2 bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 disabled:cursor-not-allowed text-white px-3.5 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs whitespace-nowrap"
            >
              <Archive className="w-4 h-4" />
              {exportingZip ? 'Đang xử lý...' : 'In Toàn Bộ'}
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 bg-white">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Cột trái: Cấu hình Khóa học & Form MOTO */}
            <div className="xl:col-span-4 bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
                <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <Settings className="w-4 h-4 text-indigo-600" />
                  Cấu hình Khóa học Mô tô
                </h3>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase">Hạng đào tạo</label>
                    <select 
                      value={category} 
                      onChange={e => { setCategory(e.target.value); setSelectedCourse(""); }}
                      className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                    >
                      <option value="A1">Hạng A1</option>
                      <option value="A">Hạng A</option>
                      <option value="A2">Hạng A2 (Cũ)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-600 uppercase">Tìm kiếm</label>
                    <div className="relative">
                      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input 
                        type="text" 
                        placeholder="Mã khóa..." 
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full h-9 pl-9 pr-3 bg-white border border-slate-200 rounded-lg text-xs sm:text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase flex justify-between">
                    <span>Chọn khóa học</span>
                    <span className="text-indigo-600">{filteredCourses.length} khóa</span>
                  </label>
                  <div className="h-[180px] overflow-y-auto border border-slate-200 rounded-lg bg-slate-50/50 p-1">
                    {filteredCourses.length > 0 ? filteredCourses.map(c => (
                      <button
                        key={c.MaKhoa}
                        onClick={() => setSelectedCourse(c.MaKhoa)}
                        className={`w-full text-left px-3 py-2 rounded-lg text-sm font-semibold transition-all mb-1 ${
                          selectedCourse === c.MaKhoa 
                            ? 'bg-indigo-600 text-white shadow-xs' 
                            : 'text-slate-600 hover:bg-slate-200/60'
                        }`}
                      >
                        {c.MaKhoa}
                      </button>
                    )) : (
                      <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-2">
                        <AlertCircle className="w-5 h-5" />
                        <span className="text-sm">Không tìm thấy khóa học</span>
                      </div>
                    )}
                  </div>
                </div>

                {selectedCourse && (
                  <div className="space-y-3.5 pt-4 border-t border-slate-200">
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="text-xs font-bold text-slate-600 uppercase">Giáo viên Lý Thuyết</label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={showOnlyMotoTeachers} onChange={e => setShowOnlyMotoTeachers(e.target.checked)} className="rounded text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5" />
                          <span className="text-xs text-slate-500 font-medium">Chỉ hiện GV Mô Tô</span>
                        </label>
                      </div>
                      <select 
                        value={gvLT} 
                        onChange={e => setGvLT(e.target.value)}
                        className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                      >
                        <option value="">-- Chọn Giáo viên --</option>
                        {uniqueTeacherNames.map(t => <option key={t} value={t as string}>{t as string}</option>)}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 uppercase block">Giáo viên Thực Hành</label>
                      <select 
                        value={gvTH} 
                        onChange={e => setGvTH(e.target.value)}
                        className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                      >
                        <option value="">-- Chọn Giáo viên --</option>
                        {uniqueTeacherNames.map(t => <option key={t} value={t as string}>{t as string}</option>)}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 uppercase block">Tên Lớp (Mẫu: K1-A1)</label>
                      <input type="text" value={className} onChange={e => setClassName(e.target.value)} placeholder="Tên lớp..." className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 uppercase block">Ngày Thi (dd/MM/yyyy)</label>
                      <input type="text" value={ngayThi} onChange={e => setNgayThi(e.target.value)} placeholder="Có thể sửa tay..." className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 uppercase block">Khai Giảng (dd/MM/yyyy)</label>
                      <input type="text" value={khaiGiang} onChange={e => setKhaiGiang(e.target.value)} placeholder="Có thể sửa tay..." className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 uppercase block">Bế Giảng (dd/MM/yyyy)</label>
                      <input type="text" value={beGiang} onChange={e => setBeGiang(e.target.value)} placeholder="Có thể sửa tay..." className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white" />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Cột phải: Thông tin tổng quan và Danh sách */}
            <div className="xl:col-span-8 flex flex-col gap-5 min-w-0">
              {/* Thống kê Tổng quan */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3 overflow-hidden">
                  <div className="w-10 h-10 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                    <Map className="w-5 h-5 text-indigo-600" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-500 uppercase truncate">Lộ trình</p>
                    <p className="text-base font-extrabold text-slate-900 whitespace-nowrap">{category === 'A1' ? '2 Ngày' : '10 Ngày'}</p>
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3 overflow-hidden">
                  <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5 text-emerald-600" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-500 uppercase truncate">Sĩ số lớp</p>
                    <p className="text-base font-extrabold text-slate-900 whitespace-nowrap">{students.length} <span className="text-xs font-semibold text-slate-500">HV</span></p>
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3 overflow-hidden">
                  <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-100 flex items-center justify-center shrink-0">
                    <Calendar className="w-5 h-5 text-amber-600" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-500 uppercase truncate">Khai Giảng</p>
                    <p className="text-base font-extrabold text-slate-900 whitespace-nowrap">{khaiGiang || '---'}</p>
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-3 overflow-hidden">
                  <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-100 flex items-center justify-center shrink-0">
                    <Calendar className="w-5 h-5 text-rose-600" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-500 uppercase truncate">Bế Giảng</p>
                    <p className="text-base font-extrabold text-slate-900 whitespace-nowrap">{beGiang || '---'}</p>
                  </div>
                </div>
              </div>

              {/* Thời khóa biểu & Danh sách */}
              <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <div className="lg:col-span-1 flex flex-col bg-slate-50/30">
                  <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-600" />
                    <h3 className="font-extrabold text-sm text-slate-900">Thời khóa biểu</h3>
                  </div>
                  <div className="p-4">
                    {selectedCourse ? renderTKB() : (
                      <div className="py-12 flex flex-col items-center justify-center text-slate-400">
                        <Calendar className="w-8 h-8 mb-2 opacity-30" />
                        <p className="text-sm font-medium">Chưa chọn khóa học</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-2 flex flex-col min-w-0 bg-white">
                  <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex justify-between items-center">
                    <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-600" />
                      Danh sách Học viên
                    </h3>
                    <div className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                      Tổng: {students.length}
                    </div>
                  </div>
                  <div className="overflow-x-auto overflow-y-hidden bg-white">
                    {students.length > 0 ? (
                      <table className="w-full text-sm text-left text-slate-600">
                        <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                          <tr>
                            <th className="px-4 py-3 w-14 text-center whitespace-nowrap">STT</th>
                            <th className="px-4 py-3">Họ tên</th>
                            <th className="px-4 py-3 whitespace-nowrap">Ngày sinh</th>
                            <th className="px-4 py-3 whitespace-nowrap">CCCD</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {students.map((hv, idx) => (
                            <tr key={idx} className="hover:bg-indigo-50/25 transition-colors bg-white">
                              <td className="px-4 py-3 text-center text-slate-500 font-semibold whitespace-nowrap">{idx + 1}</td>
                              <td className="px-4 py-3 font-bold text-slate-900">{hv.HoTen}</td>
                              <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{hv.NgaySinh}</td>
                              <td className="px-4 py-3 text-slate-600 font-mono text-xs whitespace-nowrap">{hv.CCCD}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="py-16 flex flex-col items-center justify-center text-slate-400 bg-white">
                        <Users className="w-10 h-10 mb-2.5 opacity-25 text-slate-500" />
                        <p className="font-bold text-sm text-slate-600">Chưa có dữ liệu</p>
                        <p className="text-xs mt-1 text-slate-400">Chọn khóa học để hiển thị danh sách</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

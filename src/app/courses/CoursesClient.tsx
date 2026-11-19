"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Search, Filter, CalendarDays, Edit } from "lucide-react";
import Link from "next/link";
import { useState, useRef, useEffect } from "react";

// The course type expected from the Server Action
type Course = {
  id: string;
  name: string;
  gv: number;
  xe: number;
  hv: number;
  soHocVienDaNhap?: number;
  khaiGiang: string;
  beGiang: string;
  satHach: string;
  status: string;
  type: string;
  lt: { bd: string; kt: string };
  sh: { bd: string; kt: string };
  cb?: { bd: string; kt: string };
  dat?: { bd: string; kt: string };
  trungTam: string;
};

export default function CoursesClient({ 
  initialCourses,
  title = "Tiến độ Đào tạo",
  description = "Bảng theo dõi tổng hợp chi tiết lịch trình và phân bổ thời gian.",
  hideHeader = false
}: { 
  initialCourses: Course[],
  title?: string,
  description?: string,
  hideHeader?: boolean
}) {
  const [activeTab, setActiveTab] = useState("OTO");
  const [showCompleted, setShowCompleted] = useState(false);
  const [trungTamFilter, setTrungTamFilter] = useState("Đại Phát");
  const [searchQuery, setSearchQuery] = useState("");
  const [phaseFilter, setPhaseFilter] = useState("ALL");
  
  const todayRef = useRef<HTMLTableCellElement>(null);

  const [viewDate, setViewDate] = useState(new Date());
  const currentMonth = viewDate.getMonth();
  const currentYear = viewDate.getFullYear();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const today = new Date();
  const isCurrentMonth = today.getMonth() === currentMonth && today.getFullYear() === currentYear;
  const todayDate = today.getDate();

  useEffect(() => {
    // Only scroll automatically on initial mount
    if (isCurrentMonth && todayRef.current) {
      setTimeout(() => {
        todayRef.current?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }, 300);
    }
  }, []); // Run once on mount

  const handlePrevMonth = () => {
    setViewDate(new Date(currentYear, currentMonth - 1, 1));
  };

  const handleNextMonth = () => {
    setViewDate(new Date(currentYear, currentMonth + 1, 1));
  };

  const handleToday = () => {
    setViewDate(new Date());
    setTimeout(() => {
      todayRef.current?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }, 100);
  };

  const parseDate = (dateStr: string) => {
    if (!dateStr || dateStr === '-') return null;
    if (dateStr.includes('-')) {
      const parts = dateStr.split('-');
      if (parts.length !== 3) return null;
      // Handle both YYYY-MM-DD and DD-MM-YYYY
      if (parseInt(parts[0]) > 1000) {
        return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
      } else {
        return new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
      }
    }
    const parts = dateStr.split('/');
    if (parts.length !== 3) return null;
    return new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
  };

  const isOto = activeTab === "OTO";
  // Filter the real data from SQL server based on the type AND match trungTam
  let courses = initialCourses.filter(c => c.type?.toUpperCase() === activeTab.toUpperCase() && c.trungTam === trungTamFilter);
  
  // Dynamically calculate status based on beGiang
  courses = courses.map(c => {
    const bgDate = parseDate(c.beGiang)?.getTime();
    const isCompleted = bgDate && bgDate < today.getTime();
    if (isCompleted) {
      return { ...c, status: 'Đã bế giảng' };
    }
    return c;
  });

  if (!showCompleted) {
    courses = courses.filter(c => c.status !== 'Đã bế giảng');
  }

  if (searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    courses = courses.filter(
      c => c.id?.toLowerCase().includes(q) || c.name?.toLowerCase().includes(q)
    );
  }

  if (phaseFilter !== "ALL") {
    courses = courses.filter(c => c.status?.toLowerCase().includes(phaseFilter.toLowerCase()));
  }

  return (
    <div className={hideHeader ? "" : "space-y-4"}>
      {/* Top Toolbar: Center + Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-slate-200/70 p-1 rounded-xl gap-1 max-w-full">
          <button 
            onClick={() => setActiveTab("OTO")}
            className={`px-4 py-2 font-bold rounded-lg text-xs sm:text-sm leading-snug transition-all cursor-pointer ${
              activeTab === 'OTO'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đào tạo Ô tô ({initialCourses.filter(c => {
              if (c.type?.toUpperCase() !== 'OTO' || c.trungTam !== trungTamFilter) return false;
              if (showCompleted) return true;
              const bgDate = parseDate(c.beGiang)?.getTime();
              return !(bgDate && bgDate < today.getTime() || c.status === 'Đã bế giảng');
            }).length})
          </button>
          <button 
            onClick={() => setActiveTab("MOTO")}
            className={`px-4 py-2 font-bold rounded-lg text-xs sm:text-sm leading-snug transition-all cursor-pointer ${
              activeTab === 'MOTO'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đào tạo Mô tô ({initialCourses.filter(c => {
              if (c.type?.toUpperCase() !== 'MOTO' || c.trungTam !== trungTamFilter) return false;
              if (showCompleted) return true;
              const bgDate = parseDate(c.beGiang)?.getTime();
              return !(bgDate && bgDate < today.getTime() || c.status === 'Đã bế giảng');
            }).length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!hideHeader && (
            <div className="inline-flex bg-slate-200/70 p-1 rounded-xl gap-1">
              {["Đại Phát", "Tiến Thành"].map((cName) => (
                <button
                  key={cName}
                  type="button"
                  onClick={() => setTrungTamFilter(cName)}
                  className={`px-3.5 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-all cursor-pointer ${
                    trungTamFilter === cName
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {cName}
                </button>
              ))}
            </div>
          )}
          <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-600 font-medium cursor-pointer hover:text-slate-900 bg-white border border-slate-200 px-3 py-2 rounded-lg">
            <input 
              type="checkbox" 
              checked={showCompleted}
              onChange={(e) => setShowCompleted(e.target.checked)}
              className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300"
            />
            Hiện khóa đã bế giảng
          </label>
        </div>
      </div>

      <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <CalendarDays className="h-4 w-4" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900 truncate">
              Bảng Điều Độ Tổng Hợp {isOto ? "(Ô Tô)" : "(Mô Tô)"}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input 
                type="text" 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã/tên khóa..." 
                className="h-9 pl-9 pr-4 border border-slate-200 bg-white rounded-lg text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-60"
              />
            </div>
            <div className="relative flex items-center gap-2 w-full sm:w-auto">
              <Filter className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
              <select
                value={phaseFilter}
                onChange={(e) => setPhaseFilter(e.target.value)}
                aria-label="Lọc theo giai đoạn"
                className="h-9 w-full sm:w-auto border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">Tất cả giai đoạn</option>
                <option value="chưa khai giảng">Chưa khai giảng</option>
                <option value="lý thuyết">Đang học Lý thuyết</option>
                <option value="sa hình">Đang học Sa hình</option>
                {isOto && <option value="cabin">Đang học Cabin</option>}
                {isOto && <option value="dat">Đang chạy DAT</option>}
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="md:hidden divide-y divide-slate-100">
            {courses.length === 0 ? (
              <div className="px-4 py-8 text-center text-slate-500 font-medium">Chưa có dữ liệu khóa học nào từ Hệ thống.</div>
            ) : courses.map((course) => (
              <div key={course.id} className="p-3 bg-white">
                <Link href={`/courses/${course.id}`} className="font-bold text-indigo-700 hover:underline break-all">
                  {course.name || course.id}
                </Link>
                <div className="text-xs text-slate-500 mt-0.5 whitespace-nowrap">{course.id}</div>
                <div className="mt-2 text-xs font-bold text-slate-700">{course.status}</div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
                  {isOto && <div>Xe: <b className="text-red-600">{course.xe}</b></div>}
                  <div>Học viên: <b>{course.hv}</b></div>
                  <div>Giáo viên: <b className="text-indigo-700">{course.gv}</b></div>
                  <div>Khai giảng: <b className="whitespace-nowrap">{course.khaiGiang}</b></div>
                  <div>Lý thuyết: <b className="whitespace-nowrap">{course.lt.bd || "-"} → {course.lt.kt || "-"}</b></div>
                  <div>Sa hình: <b className="whitespace-nowrap">{course.sh.bd || "-"} → {course.sh.kt || "-"}</b></div>
                  {isOto && <div>Cabin: <b className="whitespace-nowrap">{course.cb?.bd || "-"} → {course.cb?.kt || "-"}</b></div>}
                  {isOto && <div>DAT: <b className="whitespace-nowrap">{course.dat?.bd || "-"} → {course.dat?.kt || "-"}</b></div>}
                  <div>Bế giảng: <b className="whitespace-nowrap">{course.beGiang}</b></div>
                  <div>Sát hạch: <b className="text-red-600 whitespace-nowrap">{course.satHach}</b></div>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto overflow-y-hidden bg-white custom-scrollbar">
            <table className="w-full text-left text-sm text-slate-600 min-w-max border-collapse">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 sticky left-0 bg-slate-50 z-10 shadow-[1px_0_0_0_#e2e8f0] whitespace-nowrap">Mã Khóa</th>
                  {isOto && <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center whitespace-nowrap">SL Xe</th>}
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center whitespace-nowrap">SL HV</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 text-center text-indigo-700 whitespace-nowrap">SL GV</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 whitespace-nowrap">Khai Giảng</th>
                  <th colSpan={2} className="px-4 py-2 border-r border-b border-slate-200 text-center bg-green-50/70 text-green-800 whitespace-nowrap">Lý Thuyết</th>
                  <th colSpan={2} className="px-4 py-2 border-r border-b border-slate-200 text-center bg-amber-50/70 text-amber-800 whitespace-nowrap">Thực Hành (Sa Hình)</th>
                  {isOto && (
                    <>
                      <th colSpan={2} className="px-4 py-2 border-r border-b border-slate-200 text-center bg-orange-50/70 text-orange-800 whitespace-nowrap">Cabin</th>
                      <th colSpan={2} className="px-4 py-2 border-r border-b border-slate-200 text-center bg-blue-50/70 text-blue-800 whitespace-nowrap">DAT</th>
                    </>
                  )}
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 whitespace-nowrap">Bế Giảng</th>
                  <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 whitespace-nowrap">Sát Hạch</th>
                  <th colSpan={daysInMonth} className="px-4 py-1 text-center bg-slate-100 border-b border-slate-200 whitespace-nowrap">
                    <div className="flex items-center justify-center gap-4">
                      <button onClick={handlePrevMonth} className="px-2 py-1 rounded bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 font-bold shadow-2xs cursor-pointer">&larr;</button>
                      <span className="cursor-pointer hover:underline text-sm font-bold text-slate-800 whitespace-nowrap" onClick={handleToday}>Tháng {currentMonth + 1}/{currentYear}</span>
                      <button onClick={handleNextMonth} className="px-2 py-1 rounded bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 font-bold shadow-2xs cursor-pointer">&rarr;</button>
                    </div>
                  </th>
                </tr>
                <tr>
                  <th className="px-3 py-2 border-r border-slate-200 bg-green-50/50 text-center whitespace-nowrap">BĐ</th><th className="px-3 py-2 border-r border-slate-200 bg-green-50/50 text-center whitespace-nowrap">KT</th>
                  <th className="px-3 py-2 border-r border-slate-200 bg-amber-50/50 text-center whitespace-nowrap">BĐ</th><th className="px-3 py-2 border-r border-slate-200 bg-amber-50/50 text-center whitespace-nowrap">KT</th>
                  {isOto && (
                    <>
                      <th className="px-3 py-2 border-r border-slate-200 bg-orange-50/50 text-center whitespace-nowrap">BĐ</th><th className="px-3 py-2 border-r border-slate-200 bg-orange-50/50 text-center whitespace-nowrap">KT</th>
                      <th className="px-3 py-2 border-r border-slate-200 bg-blue-50/50 text-center whitespace-nowrap">BĐ</th><th className="px-3 py-2 border-r border-slate-200 bg-blue-50/50 text-center whitespace-nowrap">KT</th>
                    </>
                  )}
                  {days.map(d => (
                    <th 
                      key={d} 
                      ref={isCurrentMonth && d === todayDate ? todayRef : null}
                      className={`px-2 py-2 text-center w-8 whitespace-nowrap ${isCurrentMonth && d === todayDate ? 'bg-red-600 text-white font-black shadow-[inset_0_0_8px_rgba(0,0,0,0.3)] border-r border-red-700' : 'bg-slate-100/90 border-r border-slate-200'}`}
                    >
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {courses.length === 0 ? (
                  <tr>
                    <td colSpan={(isOto ? 15 : 10) + daysInMonth} className="px-4 py-8 text-center text-slate-500 font-medium">
                      Chưa có dữ liệu khóa học nào từ Hệ thống.
                    </td>
                  </tr>
                ) : courses.map((course) => {
                  const isCompleted = course.status === 'Đã bế giảng';
                  let statusClass = 'bg-indigo-100 text-indigo-700 border-indigo-200';
                  const stat = course.status.toLowerCase();
                  if (isCompleted) {
                    statusClass = 'bg-slate-100 text-slate-500 border-slate-200';
                  } else if (stat.includes('lý thuyết')) {
                    statusClass = 'bg-green-100 text-green-700 border-green-200';
                  } else if (stat.includes('sa hình')) {
                    statusClass = 'bg-amber-100 text-amber-700 border-amber-200';
                  } else if (stat.includes('cabin')) {
                    statusClass = 'bg-orange-100 text-orange-700 border-orange-200';
                  } else if (stat.includes('dat')) {
                    statusClass = 'bg-blue-100 text-blue-700 border-blue-200';
                  } else if (stat.includes('chưa khai giảng') || stat === 'lên kế hoạch') {
                    statusClass = 'bg-slate-100 text-slate-700 border-slate-300';
                  }
                  
                  return (
                  <tr key={course.id} className={`hover:bg-indigo-50/25 transition-colors group ${isCompleted ? 'bg-slate-50 opacity-60 grayscale' : 'bg-white'}`}>
                    <td className={`px-4 py-2 border-r border-slate-200 sticky left-0 z-10 shadow-[1px_0_0_0_#e2e8f0] group-hover:bg-indigo-50/30 whitespace-nowrap ${isCompleted ? 'bg-slate-50' : 'bg-white'}`}>
                      <div className="flex flex-col gap-1 items-start">
                        <Link href={`/courses/${course.id}`} className="hover:underline inline-flex items-center gap-1 font-bold text-indigo-700 whitespace-nowrap">
                          {course.id} <Edit className="w-3 h-3 text-slate-400 shrink-0" />
                        </Link>
                        <span className={`px-1.5 py-0.5 rounded text-xs font-bold border whitespace-nowrap ${statusClass}`}>
                          {course.status}
                        </span>
                      </div>
                    </td>
                    {isOto && <td className="px-4 py-3 text-center font-bold text-red-600 border-r border-slate-100 whitespace-nowrap">{course.xe}</td>}
                    <td className="px-4 py-3 text-center font-bold text-slate-800 border-r border-slate-100 whitespace-nowrap">{course.hv}</td>
                    <td className="px-4 py-3 text-center font-bold text-indigo-600 border-r border-slate-100 bg-indigo-50/30 whitespace-nowrap">{course.gv}</td>
                    <td className="px-4 py-3 font-semibold border-r border-slate-100 whitespace-nowrap">{course.khaiGiang}</td>
                    
                    <td className="px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap">{course.lt.bd}</td>
                    <td className="px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap">{course.lt.kt}</td>
                    
                    <td className="px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap">{course.sh.bd}</td>
                    <td className="px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap">{course.sh.kt}</td>
                    
                    {isOto && (
                      <>
                        <td className="px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap">{course.cb?.bd || '-'}</td>
                        <td className="px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap">{course.cb?.kt || '-'}</td>
                        
                        <td className="px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap">{course.dat?.bd || '-'}</td>
                        <td className="px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap">{course.dat?.kt || '-'}</td>
                      </>
                    )}
                    
                    <td className="px-4 py-3 font-semibold border-r border-slate-100 whitespace-nowrap"><span className="bg-slate-100 px-2 py-1 rounded whitespace-nowrap">🎓 {course.beGiang}</span></td>
                    <td className="px-4 py-3 font-semibold border-r border-slate-100 text-red-600 whitespace-nowrap">{course.satHach}</td>
                    
                    {/* Gantt Cells Logic */}
                    {days.map(d => {
                      const currentLoopDate = new Date(currentYear, currentMonth, d).getTime();
                      
                      const kgDate = parseDate(course.khaiGiang)?.getTime();
                      const bgDate = parseDate(course.beGiang)?.getTime();
                      
                      const ltBd = parseDate(course.lt.bd)?.getTime();
                      const ltKt = parseDate(course.lt.kt)?.getTime();
                      
                      const shBd = parseDate(course.sh.bd)?.getTime();
                      const shKt = parseDate(course.sh.kt)?.getTime();
                      
                      const cbBd = course.cb?.bd ? parseDate(course.cb.bd)?.getTime() : undefined;
                      const cbKt = course.cb?.kt ? parseDate(course.cb.kt)?.getTime() : undefined;
                      
                      const datBd = course.dat?.bd ? parseDate(course.dat.bd)?.getTime() : undefined;
                      const datKt = course.dat?.kt ? parseDate(course.dat.kt)?.getTime() : undefined;

                      let activeColor = '';
                      let isActive = false;
                      
                      if (isCompleted) {
                         if (kgDate && bgDate && currentLoopDate >= kgDate && currentLoopDate <= bgDate) {
                            isActive = true;
                            activeColor = 'bg-slate-300';
                         }
                      } else {
                         if (ltBd && ltKt && currentLoopDate >= ltBd && currentLoopDate <= ltKt) {
                            isActive = true;
                            activeColor = 'bg-green-400';
                         } else if (shBd && shKt && currentLoopDate >= shBd && currentLoopDate <= shKt) {
                            isActive = true;
                            activeColor = 'bg-amber-400';
                         } else if (cbBd && cbKt && currentLoopDate >= cbBd && currentLoopDate <= cbKt) {
                            isActive = true;
                            activeColor = 'bg-orange-400';
                         } else if (datBd && datKt && currentLoopDate >= datBd && currentLoopDate <= datKt) {
                            isActive = true;
                            activeColor = 'bg-blue-400';
                         } else if (kgDate && bgDate && currentLoopDate >= kgDate && currentLoopDate <= bgDate) {
                            isActive = true;
                            activeColor = 'bg-indigo-300/60';
                         }
                      }
                      
                      return (
                        <td key={d} className={`border-r border-slate-200 p-0 min-w-[24px] relative ${isActive ? activeColor : ''} ${isCurrentMonth && d === todayDate ? 'border-x-[2px] border-x-red-500 z-10' : ''}`}>
                          {isCurrentMonth && d === todayDate && (
                            <div className="absolute inset-0 bg-red-500/10 pointer-events-none mix-blend-multiply"></div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

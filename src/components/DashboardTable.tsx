"use client";

import { Edit } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

type Course = {
  id: string;
  name: string;
  xe: number;
  hv: number;
  khaiGiang: string;
  beGiang: string;
  satHach: string;
  status: string;
  type: string;
  lt: { bd: string; kt: string };
  sh: { bd: string; kt: string };
  cb?: { bd: string; kt: string };
  dat?: { bd: string; kt: string };
};

export default function DashboardTable({ initialCourses }: { initialCourses: Course[] }) {
  const [activeTab, setActiveTab] = useState("OTO");

  const isOto = activeTab === "OTO";

  const parseDate = (dateStr: string) => {
    if (!dateStr || dateStr === '-') return null;
    if (dateStr.includes('-')) {
      const parts = dateStr.split('-');
      if (parts.length !== 3) return null;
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

  const { courses, otoCount, motoCount } = useMemo(() => {
    const today = new Date();
    const isActive = (c: Course) => {
      const bgDate = parseDate(c.beGiang)?.getTime();
      const isCompleted = bgDate && bgDate < today.getTime();
      return !isCompleted && c.status !== 'Đã bế giảng';
    };
    const oto = initialCourses.filter(c => c.type?.toUpperCase() === 'OTO' && isActive(c));
    const moto = initialCourses.filter(c => c.type?.toUpperCase() === 'MOTO' && isActive(c));
    return {
      courses: activeTab === 'OTO' ? oto : moto,
      otoCount: oto.length,
      motoCount: moto.length,
    };
  }, [initialCourses, activeTab]);

  return (
    <div className="w-full min-w-0 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Tabs */}
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-slate-200/70 p-1 rounded-xl gap-1 max-w-full">
          <button 
            onClick={() => setActiveTab("OTO")}
            className={`px-3.5 sm:px-5 py-2 font-bold rounded-lg transition-all text-xs sm:text-sm leading-snug cursor-pointer ${
              activeTab === 'OTO'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đào tạo Ô tô ({otoCount})
          </button>
          <button 
            onClick={() => setActiveTab("MOTO")}
            className={`px-3.5 sm:px-5 py-2 font-bold rounded-lg transition-all text-xs sm:text-sm leading-snug cursor-pointer ${
              activeTab === 'MOTO'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đào tạo Mô tô ({motoCount})
          </button>
        </div>
      </div>

      <div className="md:hidden divide-y divide-slate-100">
        {courses.length === 0 ? (
          <div className="px-4 py-8 text-center text-slate-500 font-medium">Không có khóa học nào đang diễn ra.</div>
        ) : courses.map((course) => {
          const stat = course.status.toLowerCase();
          const inLt = stat.includes("lý thuyết");
          const inSh = stat.includes("sa hình");
          const inCb = stat.includes("cabin");
          const inDat = stat.includes("dat");
          let statusClass = "bg-slate-100 text-slate-700 border-slate-300";
          if (inLt) statusClass = "bg-green-100 text-green-700 border-green-200";
          if (inSh) statusClass = "bg-amber-100 text-amber-700 border-amber-200";
          if (inCb) statusClass = "bg-orange-100 text-orange-700 border-orange-200";
          if (inDat) statusClass = "bg-blue-100 text-blue-700 border-blue-200";

          return (
            <div key={course.id} className="p-3 bg-white">
              <div className="flex items-start justify-between gap-2">
                <Link href={`/courses/${course.id}`} className="font-bold text-indigo-700 hover:underline min-w-0 whitespace-nowrap">
                  {course.id}
                </Link>
                <span className={`px-2 py-1 rounded text-[11px] font-bold border shrink-0 whitespace-nowrap ${statusClass}`}>{course.status}</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
                {isOto && <div>Xe: <b className="text-red-600">{course.xe}</b></div>}
                <div>Học viên: <b>{course.hv}</b></div>
                <div>Giáo viên: <b className="text-indigo-700">{(course as { gv?: number }).gv || 0}</b></div>
                <div>Khai giảng: <b className="whitespace-nowrap">{course.khaiGiang}</b></div>
                <div>Lý thuyết: <b className="whitespace-nowrap">{course.lt.bd || "-"} → {course.lt.kt || "-"}</b></div>
                <div>Sa hình: <b className="whitespace-nowrap">{course.sh.bd || "-"} → {course.sh.kt || "-"}</b></div>
                {isOto && <div>Cabin: <b className="whitespace-nowrap">{course.cb?.bd || "-"} → {course.cb?.kt || "-"}</b></div>}
                {isOto && <div>DAT: <b className="whitespace-nowrap">{course.dat?.bd || "-"} → {course.dat?.kt || "-"}</b></div>}
                <div>Bế giảng: <b className="whitespace-nowrap">{course.beGiang}</b></div>
                <div>Sát hạch: <b className="text-red-600 whitespace-nowrap">{course.satHach}</b></div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="hidden md:block w-full min-w-0 max-w-full overflow-x-auto overflow-y-hidden bg-white overscroll-x-contain">
        <table className="w-max min-w-full text-left text-sm text-slate-600 border-collapse">
          <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
            <tr>
              <th rowSpan={2} className="px-4 py-3 border-r border-slate-200 bg-slate-50 whitespace-nowrap">Mã Khóa</th>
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
              <th rowSpan={2} className="px-4 py-3 text-center whitespace-nowrap">Trạng thái</th>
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
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {courses.length === 0 ? (
              <tr>
                <td colSpan={isOto ? 15 : 10} className="px-4 py-8 text-center text-slate-500 font-medium">
                  Không có khóa học nào đang diễn ra.
                </td>
              </tr>
            ) : courses.map((course) => {
              const stat = course.status.toLowerCase();
              const inLt = stat.includes('lý thuyết');
              const inSh = stat.includes('sa hình');
              const inCb = stat.includes('cabin');
              const inDat = stat.includes('dat');
              
              let statusClass = 'bg-slate-100 text-slate-700 border-slate-300';
              if (inLt) statusClass = 'bg-green-100 text-green-700 border-green-200';
              if (inSh) statusClass = 'bg-amber-100 text-amber-700 border-amber-200';
              if (inCb) statusClass = 'bg-orange-100 text-orange-700 border-orange-200';
              if (inDat) statusClass = 'bg-blue-100 text-blue-700 border-blue-200';
              
              return (
                <tr key={course.id} className="hover:bg-indigo-50/25 transition-colors bg-white">
                  <td className="px-4 py-3 font-bold text-indigo-700 border-r border-slate-100 whitespace-nowrap">
                    <Link href={`/courses/${course.id}`} className="hover:underline inline-flex items-center gap-1 whitespace-nowrap">
                      {course.id} <Edit className="w-3 h-3 text-slate-400 shrink-0" />
                    </Link>
                  </td>
                  {isOto && <td className="px-4 py-3 text-center font-bold text-red-600 border-r border-slate-100 whitespace-nowrap">{course.xe}</td>}
                  <td className="px-4 py-3 text-center font-bold text-slate-800 border-r border-slate-100 whitespace-nowrap">{course.hv}</td>
                  <td className="px-4 py-3 text-center font-bold text-indigo-600 border-r border-slate-100 bg-indigo-50/30 whitespace-nowrap">{(course as any).gv || 0}</td>
                  <td className="px-4 py-3 font-semibold border-r border-slate-100 whitespace-nowrap">{course.khaiGiang}</td>
                  
                  {/* Highlight current phase cells */}
                  <td className={`px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap ${inLt ? 'bg-green-100/80 text-green-900 font-bold' : ''}`}>{course.lt.bd}</td>
                  <td className={`px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap ${inLt ? 'bg-green-100/80 text-green-900 font-bold' : ''}`}>{course.lt.kt}</td>
                  
                  <td className={`px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap ${inSh ? 'bg-amber-100/80 text-amber-900 font-bold' : ''}`}>{course.sh.bd}</td>
                  <td className={`px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap ${inSh ? 'bg-amber-100/80 text-amber-900 font-bold' : ''}`}>{course.sh.kt}</td>
                  
                  {isOto && (
                    <>
                      <td className={`px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap ${inCb ? 'bg-orange-100/80 text-orange-900 font-bold' : ''}`}>{course.cb?.bd || '-'}</td>
                      <td className={`px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap ${inCb ? 'bg-orange-100/80 text-orange-900 font-bold' : ''}`}>{course.cb?.kt || '-'}</td>
                      
                      <td className={`px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap ${inDat ? 'bg-blue-100/80 text-blue-900 font-bold' : ''}`}>{course.dat?.bd || '-'}</td>
                      <td className={`px-3 py-3 border-r border-slate-100 text-center text-xs whitespace-nowrap ${inDat ? 'bg-blue-100/80 text-blue-900 font-bold' : ''}`}>{course.dat?.kt || '-'}</td>
                    </>
                  )}
                  
                  <td className="px-4 py-3 font-semibold border-r border-slate-100 whitespace-nowrap"><span className="bg-slate-100 px-2 py-1 rounded whitespace-nowrap">🎓 {course.beGiang}</span></td>
                  <td className="px-4 py-3 font-semibold border-r border-slate-100 text-red-600 whitespace-nowrap">{course.satHach}</td>
                  
                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    <span className={`px-2 py-1 rounded text-xs font-bold border whitespace-nowrap ${statusClass}`}>
                      {course.status}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

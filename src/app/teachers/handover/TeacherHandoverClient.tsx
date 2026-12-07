"use client";

import { useState, useRef, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Search, ChevronLeft, ChevronRight, FileCheck, CheckCircle2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { getTeachers, updateTeacher, TeacherData } from "@/actions/teachers";

type Stats = {
  empty: number;
  partial: number;
  full: number;
  handover: number;
  confirmed: number;
};

type Props = {
  initialTeachers: TeacherData[];
  initialTotal: number;
  initialPages: number;
  initialCenter: string;
  initialStats: Stats;
};

export default function TeacherHandoverClient({ initialTeachers, initialTotal, initialPages, initialCenter, initialStats }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [teachers, setTeachers] = useState<TeacherData[]>(initialTeachers);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(initialPages);
  const [stats, setStats] = useState<Stats>(initialStats);
  const [center, setCenter] = useState(initialCenter);
  
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    
    const timer = setTimeout(async () => {
      setLoading(true);
      const res = await getTeachers(page, 50, search, "all", "all", center, "Giáo viên");
      setTeachers(res.data);
      setTotal(res.totalRecords);
      setTotalPages(res.totalPages);
      setPage(res.currentPage);
      setStats({
        empty: res.emptyCount || 0,
        partial: res.partialCount || 0,
        full: res.fullCount || 0,
        handover: res.handoverCount || 0,
        confirmed: res.confirmedCount || 0
      });
      setLoading(false);
    }, 500);
    
    return () => clearTimeout(timer);
  }, [page, search, center]);

  const handleCenterChange = (newCenter: string) => {
    setCenter(newCenter);
    setPage(1);
    const params = new URLSearchParams(searchParams.toString());
    params.set('center', newCenter);
    router.push(`?${params.toString()}`);
  };

  const handleUpdate = async (id: number, updates: Partial<TeacherData>) => {
    setTeachers(prev => prev.map(t => t.Id === id ? { ...t, ...updates } : t));
    
    const res = await updateTeacher(id, updates);
    if (!res.success) {
      alert("Lỗi khi cập nhật: " + res.error);
      const freshRes = await getTeachers(page, 50, search, "all", "all", center, "Giáo viên");
      setTeachers(freshRes.data);
      setStats({
        empty: freshRes.emptyCount || 0,
        partial: freshRes.partialCount || 0,
        full: freshRes.fullCount || 0,
        handover: freshRes.handoverCount || 0,
        confirmed: freshRes.confirmedCount || 0
      });
    } else {
      const freshRes = await getTeachers(page, 50, search, "all", "all", center, "Giáo viên");
      setStats({
        empty: freshRes.emptyCount || 0,
        partial: freshRes.partialCount || 0,
        full: freshRes.fullCount || 0,
        handover: freshRes.handoverCount || 0,
        confirmed: freshRes.confirmedCount || 0
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Center Selection Ribbon */}
        <div className="flex gap-2">
          <button
            onClick={() => handleCenterChange("Đại Phát")}
            className={`px-4 py-2 rounded-lg text-sm font-bold border transition-colors ${
              center === "Đại Phát" 
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs" 
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Đại Phát
          </button>
          <button
            onClick={() => handleCenterChange("Tiến Thành")}
            className={`px-4 py-2 rounded-lg text-sm font-bold border transition-colors ${
              center === "Tiến Thành" 
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs" 
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Tiến Thành
          </button>
        </div>

        {/* Stats Section */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-rose-50 border border-rose-200/80 text-rose-700 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
            Thiếu: {stats.empty + stats.partial}
          </div>
          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200/80 text-emerald-700 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
            Đủ: {stats.full}
          </div>
          <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200/80 text-indigo-700 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0"></span>
            Đã bàn giao: {stats.handover}
          </div>
          <div className="flex items-center gap-2 bg-blue-50 border border-blue-200/80 text-blue-700 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0"></span>
            Đã XN: {stats.confirmed}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden relative">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <FileCheck className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Danh sách Giáo viên ({total})
              </h2>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input 
                type="text" 
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Tìm tên, CCCD, SĐT..." 
                className="h-9 pl-9 pr-4 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full"
              />
            </div>
          </div>
        </div>
        
        <div className="p-0 relative">
          {loading && (
            <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-10 flex items-center justify-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
            </div>
          )}
          
          <div className="max-h-[72dvh] overflow-auto bg-white">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3.5 w-12 text-center whitespace-nowrap">STT</th>
                  <th className="px-4 py-3.5">Giáo viên</th>
                  <th className="px-2 py-3.5 text-center whitespace-nowrap">CCCD</th>
                  <th className="px-2 py-3.5 text-center whitespace-nowrap">GPLX(ĐT)</th>
                  <th className="px-2 py-3.5 text-center whitespace-nowrap">Bằng TN</th>
                  <th className="px-2 py-3.5 text-center whitespace-nowrap">NVSP</th>
                  <th className="px-2 py-3.5 text-center border-r border-slate-100 whitespace-nowrap">GVTH</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap">Trạng thái Bàn giao</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap">NS Xác nhận</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teachers.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                      Không tìm thấy giáo viên nào.
                    </td>
                  </tr>
                ) : (
                  teachers.map((teacher, idx) => {
                    const isCompleted = teacher.NhanSuXacNhanGV;
                    return (
                      <tr 
                        key={teacher.Id} 
                        className={`transition-colors ${isCompleted ? 'bg-emerald-50/60 hover:bg-emerald-50' : 'bg-white hover:bg-indigo-50/25'}`}
                      >
                        <td className="px-4 py-3 text-center font-semibold text-slate-500 whitespace-nowrap">
                          {(page - 1) * 50 + idx + 1}
                        </td>
                        <td className="px-4 py-3 font-bold text-indigo-700">
                          {teacher.HoTen}
                        </td>
                        
                        <td className="px-2 py-3 text-center">
                          <input 
                            type="checkbox" 
                            checked={!!teacher.BanGiaoCCCD} 
                            onChange={(e) => handleUpdate(teacher.Id, { BanGiaoCCCD: e.target.checked })}
                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-2 py-3 text-center">
                          <input 
                            type="checkbox" 
                            checked={!!teacher.BanGiaoGPLX} 
                            onChange={(e) => handleUpdate(teacher.Id, { BanGiaoGPLX: e.target.checked })}
                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-2 py-3 text-center">
                          <input 
                            type="checkbox" 
                            checked={!!teacher.BanGiaoBangTN} 
                            onChange={(e) => handleUpdate(teacher.Id, { BanGiaoBangTN: e.target.checked })}
                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-2 py-3 text-center">
                          <input 
                            type="checkbox" 
                            checked={!!teacher.BanGiaoNVSP} 
                            onChange={(e) => handleUpdate(teacher.Id, { BanGiaoNVSP: e.target.checked })}
                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-2 py-3 text-center border-r border-slate-100">
                          <input 
                            type="checkbox" 
                            checked={!!teacher.BanGiaoGVTH} 
                            onChange={(e) => handleUpdate(teacher.Id, { BanGiaoGVTH: e.target.checked })}
                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <select
                            value={teacher.TrangThaiBanGiaoGV || "Chưa nhận"}
                            onChange={(e) => {
                              const value = e.target.value;
                              const updates: Partial<TeacherData> = { TrangThaiBanGiaoGV: value };
                              if (value === "Đã bàn giao") {
                                const now = new Date();
                                updates.NgayBanGiaoGV = now.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
                              } else {
                                updates.NgayBanGiaoGV = null;
                              }
                              handleUpdate(teacher.Id, updates);
                            }}
                            className={`px-2.5 py-1.5 text-xs font-bold rounded-lg border-0 cursor-pointer outline-none whitespace-nowrap ${
                              teacher.TrangThaiBanGiaoGV === 'Đã bàn giao' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            <option value="Chưa nhận">Chưa nhận</option>
                            <option value="Đã bàn giao">Đã bàn giao</option>
                          </select>
                          {teacher.TrangThaiBanGiaoGV === 'Đã bàn giao' && teacher.NgayBanGiaoGV && (
                            <div className="text-[10px] text-emerald-600 mt-1 font-medium whitespace-nowrap">{teacher.NgayBanGiaoGV}</div>
                          )}
                        </td>
                        
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {isCompleted ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-xs bg-emerald-100 px-2.5 py-1 rounded-md border border-emerald-200 whitespace-nowrap">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Đã XN
                            </span>
                          ) : (
                            <span className="text-slate-400 text-xs font-medium whitespace-nowrap">Chưa XN</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 bg-slate-50/70">
              <span className="text-sm text-slate-500 font-medium">
                Trang {page} / {totalPages}
              </span>
              <div className="flex gap-2">
                <button 
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="p-1.5 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-50 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4 text-slate-600" />
                </button>
                <button 
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="p-1.5 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-50 transition-colors"
                >
                  <ChevronRight className="w-4 h-4 text-slate-600" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

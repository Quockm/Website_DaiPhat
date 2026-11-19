"use client";

import { useState, useRef, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Search, Car, ChevronLeft, ChevronRight, AlertTriangle, Edit, X, Save, Trash2, Truck } from "lucide-react";
import { getCars, updateCar, deleteCar, CarData, addCar } from "@/actions/cars";
import { getTeachers } from "@/actions/teachers";
import * as Tabs from "@radix-ui/react-tabs";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import ActiveCourseBadges from "@/components/ActiveCourseBadges";

type Props = {
  initialCars: CarData[];
  initialTotal: number;
  initialPages: number;
  initialStats: {
    total: number;
    details: Record<string, number>;
    expired: number;
    warning: number;
    validCount?: number;
  };
  initialCenter: string;
};

function getStatus(dateStr: string | null) {
  if (!dateStr || dateStr.toLowerCase().includes('không')) return "normal";
  try {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const d = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
      const now = new Date();
      const diffTime = d.getTime() - now.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays < 0) return "expired";
      if (diffDays <= 30) return "warning";
    }
  } catch(e) {}
  return "normal";
}

export default function CarsClient({ initialCars, initialTotal, initialPages, initialStats, initialCenter }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [cars, setCars] = useState<CarData[]>(initialCars);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(initialPages);
  const [stats, setStats] = useState(initialStats);
  
  const selectedCenter = searchParams.get('center') || initialCenter;
  
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [teachersList, setTeachersList] = useState<{Id: number, HoTen: string}[]>([]);
  useEffect(() => { getTeachers(1, 1000).then(res => setTeachersList(res.data.map(t => ({Id: t.Id, HoTen: t.HoTen})))); }, []);
  const [category, setCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  
  // Edit State
  const [editingCar, setEditingCar] = useState<CarData | null>(null);
  const [isAddMode, setIsAddMode] = useState(false);
  const [editForm, setEditForm] = useState<Partial<CarData>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    
    const timer = setTimeout(async () => {
      setLoading(true);
      const res = await getCars(page, 50, search, category, statusFilter, "", selectedCenter);
      setCars(res.data);
      setTotal(res.totalRecords);
      setTotalPages(res.totalPages);
      setPage(res.currentPage);
      setLoading(false);
    }, 500);
    
    return () => clearTimeout(timer);
  }, [page, search, category, statusFilter, selectedCenter]);

  const handleEditClick = (car: CarData) => {
    setIsAddMode(false);
    setEditingCar(car);
    setEditForm({
      BienSo: car.BienSo,
      ChuXe: car.ChuXe,
      HangXe: car.HangXe,
      HanGPTL: car.HanGPTL,
      HanPhiDAT: car.HanPhiDAT,
      IMEI: car.IMEI,
      TrungTam: car.TrungTam || "Đại Phát",
      NhanHieu: car.NhanHieu,
      LoaiXe: car.LoaiXe,
      SoKhung: car.SoKhung,
      SoMay: car.SoMay,
      NamSanXuat: car.NamSanXuat,
      HangDaoTao: car.HangDaoTao,
      GiaoVienId: car.GiaoVienId,
      ChuNhom: car.ChuNhom,
      SoGPTL: car.SoGPTL,
      NgayBatDauGPTL: car.NgayBatDauGPTL,
      NgayKetThucGPTL: car.NgayKetThucGPTL,
      NgayBatDauDAT: car.NgayBatDauDAT,
      NgayKetThucDAT: car.NgayKetThucDAT
    });
  };

  const handleAddClick = () => {
    setIsAddMode(true);
    setEditingCar({ Id: 0 } as CarData);
    setEditForm({ TrungTam: selectedCenter || "Đại Phát" });
  };

  const handleSave = async () => {
    if (!editingCar) return;
    setSaving(true);
    
    if (isAddMode) {
      const res = await addCar(editForm);
      if (res.success) {
        setPage(1);
        const refresh = await getCars(1, 50, search, category, statusFilter, "", selectedCenter);
        setCars(refresh.data);
        setTotal(refresh.totalRecords);
        setEditingCar(null);
      } else {
        alert("Lỗi khi thêm: " + res.error);
      }
    } else {
      const res = await updateCar(editingCar.Id, editForm);
      if (res.success) {
        setCars(cars.map(c => c.Id === editingCar.Id ? { ...c, ...editForm } : c));
        setEditingCar(null);
      } else {
        alert("Lỗi khi lưu: " + res.error);
      }
    }
    setSaving(false);
  };

  const handleDelete = async () => {
    if (!editingCar) return;
    if (confirm(`Bạn có chắc chắn muốn xóa xe biển số ${editingCar.BienSo}?`)) {
      setDeleting(true);
      const res = await deleteCar(editingCar.Id);
      if (res.success) {
        setCars(cars.filter(c => c.Id !== editingCar.Id));
        setTotal(t => Math.max(0, t - 1));
        setEditingCar(null);
      } else {
        alert("Lỗi khi xóa: " + res.error);
      }
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Row moved from page.tsx */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex gap-2">
          <Link href="/cars?center=Đại Phát" className={`px-4 py-2 text-sm font-bold rounded-lg transition-colors border ${selectedCenter === 'Đại Phát' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
            Đại Phát
          </Link>
          <Link href="/cars?center=Tiến Thành" className={`px-4 py-2 text-sm font-bold rounded-lg transition-colors border ${selectedCenter === 'Tiến Thành' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
            Tiến Thành
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button 
            onClick={() => { setStatusFilter("all"); setPage(1); }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${statusFilter === 'all' ? 'bg-slate-800 text-white border-slate-800 shadow-xs' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            <span className={`text-xs font-bold uppercase tracking-tight ${statusFilter === 'all' ? 'text-slate-200' : 'text-slate-600'}`}>Tổng:</span>
            <span className="text-sm font-black">{stats.total}</span>
          </button>
          <button 
            onClick={() => { setStatusFilter("valid"); setPage(1); }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${statusFilter === 'valid' ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs' : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'}`}
          >
            <span className={`text-xs font-bold uppercase tracking-tight ${statusFilter === 'valid' ? 'text-emerald-100' : 'text-emerald-700'}`}>Còn hạn:</span>
            <span className="text-sm font-black">{stats.validCount || 0}</span>
          </button>
          <button 
            onClick={() => { setStatusFilter("warning"); setPage(1); }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${statusFilter === 'warning' ? 'bg-amber-600 text-white border-amber-600 shadow-xs' : 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'}`}
          >
            <span className={`text-xs font-bold uppercase tracking-tight ${statusFilter === 'warning' ? 'text-amber-100' : 'text-amber-700'}`}>Sắp hết hạn:</span>
            <span className="text-sm font-black">{stats.warning || 0}</span>
          </button>
          <button 
            onClick={() => { setStatusFilter("expired"); setPage(1); }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${statusFilter === 'expired' ? 'bg-rose-600 text-white border-rose-600 shadow-xs' : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'}`}
          >
            <span className={`text-xs font-bold uppercase tracking-tight ${statusFilter === 'expired' ? 'text-rose-100' : 'text-rose-700'}`}>Hết hạn:</span>
            <span className="text-sm font-black">{stats.expired || 0}</span>
          </button>
        </div>
      </div>
      
      <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex flex-wrap gap-2 sm:gap-2.5">
          <button 
            onClick={() => { setCategory("all"); setPage(1); }}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${category === 'all' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
          >
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-tight">Tất cả hạng</span>
          </button>
          {Object.entries(stats.details).map(([cat, count]) => (
            <button 
              key={cat} 
              onClick={() => { setCategory(cat); setPage(1); }}
              className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${category === cat ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
            >
              <span className="text-[11px] sm:text-xs font-bold uppercase tracking-tight">
                {cat === 'Khác' ? cat : `Hạng ${cat}`}
              </span>
              <span className={`text-sm font-black ${category === cat ? 'text-white' : 'text-indigo-600'}`}>{count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden relative">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <Car className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Danh sách Xe ({total})
              </h2>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input 
                  type="text" 
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Biển số, Chủ xe, IMEI..." 
                  className="h-9 pl-9 pr-4 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full"
                />
              </div>

              <button 
                onClick={handleAddClick}
                className="w-full sm:w-auto h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold rounded-lg transition-colors flex items-center justify-center gap-2 shadow-xs shrink-0"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                Thêm mới
              </button>
            </div>
          </div>
        </div>
        
        <div className="p-0 relative">
          {loading && (
            <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-10 flex items-center justify-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
            </div>
          )}
          
          <div className="md:hidden divide-y divide-slate-100 min-h-[240px]">
            {cars.length === 0 ? (
              <div className="px-4 py-8 text-center text-slate-500">Không tìm thấy dữ liệu phù hợp.</div>
            ) : cars.map((car, idx) => (
              <div key={car.Id || idx} className="p-3 flex items-start gap-3 bg-white">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 whitespace-nowrap">{car.BienSo}</div>
                    <span className="text-xs font-bold text-indigo-700 shrink-0 whitespace-nowrap">{car.HangXe || "-"}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 truncate">{car.ChuXe || "Chưa có chủ xe"}</div>
                  <div className="mt-2">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">Khóa đang đào tạo</div>
                    <ActiveCourseBadges value={car.KhoaDangDaoTao} compact />
                  </div>
                </div>
                <button
                  onClick={() => handleEditClick(car)}
                  className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-md shrink-0"
                  aria-label="Sửa phương tiện"
                >
                  <Edit className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto overflow-y-hidden bg-white">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3.5 w-12 text-center whitespace-nowrap">STT</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Biển số</th>
                  <th className="px-4 py-3.5 min-w-[160px]">Khóa đang đào tạo</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Trung tâm</th>
                  <th className="px-4 py-3.5">Chủ xe</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap">Hãng xe</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap">Giấy PTL</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap">Phí ĐAT</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Thiết bị</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cars.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                      Không tìm thấy dữ liệu phù hợp.
                    </td>
                  </tr>
                ) : (
                  cars.map((car, idx) => {
                    const statusGPTL = getStatus(car.HanGPTL);
                    const statusDAT = getStatus(car.HanPhiDAT);

                    return (
                      <tr key={car.Id || idx} className="hover:bg-indigo-50/25 transition-colors bg-white group">
                        <td className="px-4 py-3 text-center font-semibold text-slate-500 whitespace-nowrap">
                          {idx + 1 + (page - 1) * 50}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-bold text-slate-900">{car.BienSo}</div>
                        </td>
                        <td className="px-4 py-3">
                          <ActiveCourseBadges value={car.KhoaDangDaoTao} />
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                          <span className="font-bold text-slate-700">
                            {car.TrungTam || 'Đại Phát'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {car.ChuXe ? (
                            car.GiaoVienId ? (
                              <span className="font-medium text-slate-700">{car.ChuXe}</span>
                            ) : (
                              <span className="font-bold text-slate-900" title="Chủ xe không khớp với tên Giáo viên nào trong hệ thống">
                                {car.ChuXe}
                              </span>
                            )
                          ) : (
                            <span className="font-medium text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center font-bold text-indigo-700 whitespace-nowrap">
                          {car.HangXe || '-'}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${
                            statusGPTL === 'expired' ? 'bg-red-100 text-red-700' :
                            statusGPTL === 'warning' ? 'bg-amber-100 text-amber-700' :
                            car.HanGPTL ? 'bg-emerald-100 text-emerald-700' : 'text-slate-400'
                          }`}>
                            {(statusGPTL === 'expired' || statusGPTL === 'warning') && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                            {car.HanGPTL || '-'}
                          </span>
                        </td>

                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${
                            statusDAT === 'expired' ? 'bg-red-100 text-red-700' :
                            statusDAT === 'warning' ? 'bg-amber-100 text-amber-700' :
                            car.HanPhiDAT ? 'bg-emerald-100 text-emerald-700' : 'text-slate-400'
                          }`}>
                            {(statusDAT === 'expired' || statusDAT === 'warning') && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                            {car.HanPhiDAT || '-'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-600 whitespace-nowrap">
                          {car.IMEI || '-'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button 
                            onClick={() => handleEditClick(car)}
                            aria-label="Sửa phương tiện"
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors opacity-70 group-hover:opacity-100 focus:opacity-100"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
          
          {/* Pagination */}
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

      {/* Edit Modal */}
      {editingCar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="w-full max-w-4xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Car className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800">
                  {isAddMode ? 'Thêm mới Phương tiện' : 'Chỉnh sửa Phương tiện'}
                </h3>
              </div>
              <button onClick={() => setEditingCar(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-0 overflow-hidden flex flex-col flex-1 min-h-0">
              <Tabs.Root defaultValue="basic" className="flex flex-col h-full flex-1 min-h-0">
                <Tabs.List className="flex border-b border-slate-200 px-6 shrink-0 bg-white z-10 overflow-x-auto">
                  <Tabs.Trigger 
                    value="basic" 
                    className="px-4 py-3 text-sm font-bold text-slate-500 border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:text-indigo-700 hover:text-slate-700 transition-colors focus:outline-none uppercase whitespace-nowrap"
                  >
                    1. THÔNG TIN CƠ BẢN
                  </Tabs.Trigger>
                  <Tabs.Trigger 
                    value="details" 
                    className="px-4 py-3 text-sm font-bold text-slate-500 border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:text-indigo-700 hover:text-slate-700 transition-colors focus:outline-none uppercase whitespace-nowrap"
                  >
                    2. THÔNG SỐ, ĐÀO TẠO & GIẤY PHÉP
                  </Tabs.Trigger>
                </Tabs.List>

                <div className="overflow-y-auto p-6 flex-1 bg-white">
                  {/* TAB 1: THÔNG TIN CƠ BẢN */}
                  <Tabs.Content value="basic" className="space-y-6 focus:outline-none">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div className="space-y-4">
                        <h3 className="text-sm font-bold text-indigo-800 uppercase border-b border-indigo-100 pb-2">Định danh Xe</h3>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Biển số xe</label>
                          <input type="text" value={editForm.BienSo || ''} onChange={(e) => setEditForm({...editForm, BienSo: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Hãng xe</label>
                          <input type="text" value={editForm.HangXe || ''} onChange={(e) => setEditForm({...editForm, HangXe: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Trung tâm</label>
                          <select value={editForm.TrungTam || 'Đại Phát'} onChange={(e) => setEditForm({...editForm, TrungTam: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                            <option value="Đại Phát">Đại Phát</option>
                            <option value="Tiến Thành">Tiến Thành</option>
                          </select>
                        </div>
                      </div>
                      
                      <div className="space-y-4">
                        <h3 className="text-sm font-bold text-indigo-800 uppercase border-b border-indigo-100 pb-2">Chủ xe & Thiết bị</h3>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Chủ xe</label>
                          <input type="text" value={editForm.ChuXe || ''} onChange={(e) => setEditForm({...editForm, ChuXe: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">IMEI Thiết bị</label>
                          <input type="text" value={editForm.IMEI || ''} onChange={(e) => setEditForm({...editForm, IMEI: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="VD: 1234567890" />
                        </div>
                      </div>
                    </div>
                  </Tabs.Content>

                  {/* TAB 2: THÔNG SỐ & GIẤY PHÉP */}
                  <Tabs.Content value="details" className="space-y-6 focus:outline-none">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      {/* Cột trái */}
                      <div className="space-y-6">
                        <div className="space-y-4">
                          <h3 className="text-sm font-bold text-indigo-800 uppercase border-b border-indigo-100 pb-2">Thông số & Đào tạo</h3>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-sm font-semibold text-slate-700 mb-1">Nhãn hiệu</label>
                              <input type="text" value={editForm.NhanHieu || ''} onChange={(e) => setEditForm({...editForm, NhanHieu: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                            </div>
                            <div>
                              <label className="block text-sm font-semibold text-slate-700 mb-1">Loại xe</label>
                              <input type="text" value={editForm.LoaiXe || ''} onChange={(e) => setEditForm({...editForm, LoaiXe: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="VD: Ô tô con" />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-sm font-semibold text-slate-700 mb-1">Số khung</label>
                              <input type="text" value={editForm.SoKhung || ''} onChange={(e) => setEditForm({...editForm, SoKhung: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                            </div>
                            <div>
                              <label className="block text-sm font-semibold text-slate-700 mb-1">Số máy</label>
                              <input type="text" value={editForm.SoMay || ''} onChange={(e) => setEditForm({...editForm, SoMay: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-sm font-semibold text-slate-700 mb-1">Năm sản xuất</label>
                              <input type="text" value={editForm.NamSanXuat || ''} onChange={(e) => setEditForm({...editForm, NamSanXuat: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="VD: 2020" />
                            </div>
                            <div>
                              <label className="block text-sm font-semibold text-slate-700 mb-1">Hạng đào tạo</label>
                              <select value={editForm.HangDaoTao || ''} onChange={(e) => setEditForm({...editForm, HangDaoTao: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                                <option value="">- Chọn -</option>
                                <option value="A1">A1</option>
                                <option value="A">A</option>
                                <option value="B-TD">B-TD</option>
                                <option value="B-SS">B-SS</option>
                                <option value="C1">C1</option>
                                <option value="C">C</option>
                                <option value="D2">D2</option>
                                <option value="D">D</option>
                              </select>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-sm font-semibold text-slate-700 mb-1">GV phụ trách (Gợi ý)</label>
                              <input 
                                list="teachers-list"
                                type="text" 
                                value={
                                  // Hiển thị tên nếu tìm thấy, ngược lại hiển thị ID
                                  (editForm.GiaoVienId && teachersList.find(t => t.Id === editForm.GiaoVienId)?.HoTen) 
                                    ? `${editForm.GiaoVienId} - ${teachersList.find(t => t.Id === editForm.GiaoVienId)?.HoTen}`
                                    : (editForm.GiaoVienId || '')
                                }
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const parsed = parseInt(val.split(' - ')[0]);
                                  setEditForm({...editForm, GiaoVienId: isNaN(parsed) ? undefined : parsed});
                                }} 
                                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" 
                                placeholder="Nhập tên/ID GV" 
                              />
                              <datalist id="teachers-list">
                                {teachersList.map(t => (
                                  <option key={t.Id} value={`${t.Id} - ${t.HoTen}`}></option>
                                ))}
                              </datalist>
                            </div>
                            <div>
                              <label className="block text-sm font-semibold text-slate-700 mb-1">Chủ/Nhóm xe</label>
                              <input type="text" value={editForm.ChuNhom || ''} onChange={(e) => setEditForm({...editForm, ChuNhom: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                            </div>
                          </div>
                        </div>
                      </div>
                      
                      {/* Cột phải */}
                      <div className="space-y-6">
                        <div className="space-y-4">
                          <h3 className="text-sm font-bold text-indigo-800 uppercase border-b border-indigo-100 pb-2">Thời hạn & Giấy phép</h3>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-sm font-semibold text-slate-700 mb-1">Hạn GPTL</label>
                              <input type="text" value={editForm.HanGPTL || ''} onChange={(e) => setEditForm({...editForm, HanGPTL: e.target.value})} placeholder="dd/mm/yyyy" className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                            </div>
                            <div>
                              <label className="block text-sm font-semibold text-slate-700 mb-1">Hạn phí DAT</label>
                              <input type="text" value={editForm.HanPhiDAT || ''} onChange={(e) => setEditForm({...editForm, HanPhiDAT: e.target.value})} placeholder="dd/mm/yyyy" className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                            </div>
                          </div>
                          <div>
                            <label className="block text-sm font-semibold text-slate-700 mb-1">Số GPTL</label>
                            <input type="text" value={editForm.SoGPTL || ''} onChange={(e) => setEditForm({...editForm, SoGPTL: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày BĐ GPTL</label>
                              <input type="text" value={editForm.NgayBatDauGPTL || ''} onChange={(e) => setEditForm({...editForm, NgayBatDauGPTL: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="dd/mm/yyyy" />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày KT GPTL</label>
                              <input type="text" value={editForm.NgayKetThucGPTL || ''} onChange={(e) => setEditForm({...editForm, NgayKetThucGPTL: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="dd/mm/yyyy" />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày BĐ DAT</label>
                              <input type="text" value={editForm.NgayBatDauDAT || ''} onChange={(e) => setEditForm({...editForm, NgayBatDauDAT: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="dd/mm/yyyy" />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày KT DAT</label>
                              <input type="text" value={editForm.NgayKetThucDAT || ''} onChange={(e) => setEditForm({...editForm, NgayKetThucDAT: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="dd/mm/yyyy" />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </Tabs.Content>
                </div>
              </Tabs.Root>
            </div>
            
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-between shrink-0">
              <div>
                {!isAddMode && (
                  <button 
                    onClick={handleDelete}
                    disabled={deleting}
                    className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-50"
                  >
                    {deleting ? <div className="w-4 h-4 border-2 border-rose-200 border-t-rose-600 rounded-full animate-spin"/> : <Trash2 className="w-4 h-4" />}
                    Xóa
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <button 
                  onClick={() => setEditingCar(null)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors"
                >
                  Hủy
                </button>
                <button 
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors shadow-xs disabled:opacity-50"
                >
                  {saving ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  Lưu thay đổi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
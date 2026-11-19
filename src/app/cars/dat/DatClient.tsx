"use client";

import { useState, useRef, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Search, ChevronLeft, ChevronRight, Edit, X, Save, Trash2, Plus, MonitorSmartphone } from "lucide-react";
import { getDats, addDat, updateDat, deleteDat, DatData } from "@/actions/cars";

type Props = {
  initialDats: DatData[];
  initialTotal: number;
  initialPages: number;
};

export default function DatClient({ initialDats, initialTotal, initialPages }: Props) {
  const [dats, setDats] = useState<DatData[]>(initialDats);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(initialPages);
  
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<Partial<DatData>>({});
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
      const res = await getDats(page, 50, search);
      setDats(res.data);
      setTotal(res.totalRecords);
      setTotalPages(res.totalPages);
      setPage(res.currentPage);
      setLoading(false);
    }, 500);
    
    return () => clearTimeout(timer);
  }, [page, search]);

  const handleAddNew = () => {
    setEditingId(null);
    setForm({ SoLuong: 1, NgayNhan: new Date().toLocaleDateString('vi-VN') });
    setIsModalOpen(true);
  };

  const handleEditClick = (dat: DatData) => {
    setEditingId(dat.Id);
    setForm({ ...dat });
    setIsModalOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    let res;
    if (editingId) {
      res = await updateDat(editingId, form);
    } else {
      res = await addDat(form);
    }
    
    if (res.success) {
      setLoading(true);
      const freshRes = await getDats(page, 50, search);
      setDats(freshRes.data);
      setTotal(freshRes.totalRecords);
      setTotalPages(freshRes.totalPages);
      setLoading(false);
      setIsModalOpen(false);
    } else {
      alert("Lỗi khi lưu: " + res.error);
    }
    setSaving(false);
  };

  const handleDelete = async () => {
    if (!editingId) return;
    if (confirm(`Bạn có chắc chắn muốn xóa bản ghi này?`)) {
      setDeleting(true);
      const res = await deleteDat(editingId);
      if (res.success) {
        setLoading(true);
        const freshRes = await getDats(page, 50, search);
        setDats(freshRes.data);
        setTotal(freshRes.totalRecords);
        setTotalPages(freshRes.totalPages);
        setLoading(false);
        setIsModalOpen(false);
      } else {
        alert("Lỗi khi xóa: " + res.error);
      }
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden relative">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <MonitorSmartphone className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Danh sách ({total})
              </h2>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input 
                  type="text" 
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Tìm người nhận..." 
                  className="h-9 pl-9 pr-4 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full"
                />
              </div>

              <button
                onClick={handleAddNew}
                className="w-full sm:w-auto h-9 flex items-center justify-center gap-2 px-4 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold rounded-lg transition-colors shadow-xs shrink-0"
              >
                <Plus className="w-4 h-4" />
                Thêm lịch nhận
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
          
          <div className="overflow-x-auto overflow-y-hidden bg-white">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3.5 w-12 text-center whitespace-nowrap">STT</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Ngày nhận</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap">Số lượng</th>
                  <th className="px-4 py-3.5">Người nhận (Giáo viên / Chủ xe)</th>
                  <th className="px-4 py-3.5">Ghi chú</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dats.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      Không có lịch nhận DAT nào.
                    </td>
                  </tr>
                ) : (
                  dats.map((dat, idx) => (
                    <tr key={dat.Id} className="hover:bg-indigo-50/25 transition-colors bg-white group">
                      <td className="px-4 py-3 text-center font-semibold text-slate-500 whitespace-nowrap">
                        {(page - 1) * 50 + idx + 1}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                        {dat.NgayNhan || '-'}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span className="inline-flex px-2.5 py-0.5 bg-indigo-50 text-indigo-700 text-xs font-black rounded-md border border-indigo-100 whitespace-nowrap">{dat.SoLuong}</span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700">
                        {dat.NguoiNhan || '-'}
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs max-w-[240px] truncate">
                        {dat.GhiChu || '-'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button 
                          onClick={() => handleEditClick(dat)}
                          aria-label="Sửa lịch nhận DAT"
                          className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors opacity-70 group-hover:opacity-100 focus:opacity-100"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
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

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <MonitorSmartphone className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800">
                  {editingId ? "Chỉnh sửa Lịch nhận DAT" : "Thêm Lịch nhận DAT mới"}
                </h3>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 bg-white space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Ngày nhận</label>
                  <input 
                    type="text" 
                    value={form.NgayNhan || ""} 
                    onChange={(e) => setForm({...form, NgayNhan: e.target.value})}
                    placeholder="VD: 01-10-2026"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Số lượng</label>
                  <input 
                    type="number" 
                    value={form.SoLuong || 0} 
                    onChange={(e) => setForm({...form, SoLuong: parseInt(e.target.value) || 0})}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Người nhận</label>
                <input 
                  type="text" 
                  value={form.NguoiNhan || ""} 
                  onChange={(e) => setForm({...form, NguoiNhan: e.target.value})}
                  placeholder="Tên giáo viên hoặc Chủ xe"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Ghi chú / Nhãn hiệu thiết bị</label>
                <textarea 
                  value={form.GhiChu || ""} 
                  onChange={(e) => setForm({...form, GhiChu: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[80px] bg-white"
                />
              </div>
            </div>
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-between">
              {editingId ? (
                <button 
                  onClick={handleDelete}
                  disabled={deleting}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-50"
                >
                  {deleting ? <div className="w-4 h-4 border-2 border-rose-200 border-t-rose-600 rounded-full animate-spin"/> : <Trash2 className="w-4 h-4" />}
                  Xóa
                </button>
              ) : <div></div>}
              
              <div className="flex items-center gap-2.5">
                <button 
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors"
                >
                  Hủy
                </button>
                <button 
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors disabled:opacity-50 shadow-xs"
                >
                  {saving ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <Save className="w-4 h-4" />}
                  Lưu thông tin
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

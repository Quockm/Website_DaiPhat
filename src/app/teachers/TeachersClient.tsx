"use client";

import { useState, useRef, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Search, Contact, ChevronLeft, ChevronRight, Edit, X, Save, Trash2, Users } from "lucide-react";
import { getTeachers, updateTeacher, addTeacher, deleteTeacher, TeacherData } from "@/actions/teachers";
import * as Tabs from "@radix-ui/react-tabs";
import Link from "next/link";
import ActiveCourseBadges from "@/components/ActiveCourseBadges";

type Props = {
  initialTeachers: TeacherData[];
  initialTotal: number;
  initialPages: number;
  initialStats: {
    total: number;
    details: Record<string, number>;
    validCount?: number;
    expiringSoonCount?: number;
    expiredCount?: number;
  };
  selectedCenter?: string;
};

export default function TeachersClient({ initialTeachers, initialTotal, initialPages, initialStats, selectedCenter }: Props) {
  const [teachers, setTeachers] = useState<TeacherData[]>(initialTeachers);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(initialPages);
  const [stats, setStats] = useState(initialStats);
  
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [expiryStatus, setExpiryStatus] = useState("all");
  const [loading, setLoading] = useState(false);
  
  // Edit State
  const [editingTeacher, setEditingTeacher] = useState<TeacherData | null>(null);
  const [editForm, setEditForm] = useState<Partial<TeacherData>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [activeTab, setActiveTab] = useState("dao-tao");

  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    
    const timer = setTimeout(async () => {
      setLoading(true);
      const res = await getTeachers(page, 50, search, category, "", selectedCenter || "Đại Phát", "Giáo viên", false, expiryStatus);
      setTeachers(res.data);
      setTotal(res.totalRecords);
      setTotalPages(res.totalPages);
      setPage(res.currentPage);
      setLoading(false);
    }, 500);
    
    return () => clearTimeout(timer);
  }, [page, search, category, selectedCenter, expiryStatus]);

  const handleEditClick = (teacher: TeacherData) => {
    setEditingTeacher(teacher);
    setActiveTab("dao-tao");
    setEditForm({
      HoTen: teacher.HoTen,
      NgaySinh: teacher.NgaySinh,
      CCCD: teacher.CCCD,
      TrinhDo: teacher.TrinhDo,
      HangGPLX: teacher.HangGPLX,
      HanGPLX: teacher.HanGPLX,
      HangGVTH: teacher.HangGVTH,
      SDT: teacher.SDT,
      NguoiPhuTrach: teacher.NguoiPhuTrach,
      TrungTam: teacher.TrungTam || "Đại Phát",
      
      // New fields
      NhomGiaoVien: teacher.NhomGiaoVien,
      HanCCCD: teacher.HanCCCD,
      TinhTrangHanCCCD: teacher.TinhTrangHanCCCD,
      HinhThucTuyenDung: teacher.HinhThucTuyenDung,
      LoaiHopDong: teacher.LoaiHopDong,
      SoHopDong: teacher.SoHopDong,
      NgayBaoTangBHXH: teacher.NgayBaoTangBHXH,
      SoBHXH: teacher.SoBHXH,
      TrinhDoVanHoa: teacher.TrinhDoVanHoa,
      TrinhDoChuyenMon: teacher.TrinhDoChuyenMon,
      TrinhDoSuPham: teacher.TrinhDoSuPham,
      BacNVSP: teacher.BacNVSP,
      NgayTrungTuyenGPLX: teacher.NgayTrungTuyenGPLX,
      TinhTrangHanGPLX: teacher.TinhTrangHanGPLX,
      HangGiaoVien: teacher.HangGiaoVien,
      HanSucKhoe: teacher.HanSucKhoe,
      TrangThaiBHXH: teacher.TrangThaiBHXH,
      NoiSinh: teacher.NoiSinh,
      DiaChiThuongTru: teacher.DiaChiThuongTru,
      NoiDangKyKhamChuaBenh: teacher.NoiDangKyKhamChuaBenh,
      MaSoThue: teacher.MaSoThue,
    });
  };

  const commonHangs = ["B", "B1", "B2", "C", "D", "E", "F", "GVLT"];
  const allHangs = Array.from(new Set([...commonHangs, ...Object.keys(stats.details)])).filter(h => h && h !== "Khác");
  const trinhDoOptions = ["Trung cấp", "Cao đẳng", "Đại học", "Cao học"];

  const handleSave = async () => {
    if (!editingTeacher) return;
    setSaving(true);
    if (editingTeacher.Id === 0) {
      const res = await addTeacher(editForm);
      if (res.success) {
        window.location.reload();
      } else {
        alert("Lỗi khi thêm: " + res.error);
      }
    } else {
      const res = await updateTeacher(editingTeacher.Id, editForm);
      if (res.success) {
        setTeachers(teachers.map(t => t.Id === editingTeacher.Id ? { ...t, ...editForm } : t));
        setEditingTeacher(null);
      } else {
        alert("Lỗi khi lưu: " + res.error);
      }
    }
    setSaving(false);
  };

  const handleDelete = async () => {
    if (!editingTeacher) return;
    if (confirm(`Bạn có chắc chắn muốn xóa giáo viên ${editingTeacher.HoTen}?`)) {
      setDeleting(true);
      const res = await deleteTeacher(editingTeacher.Id);
      if (res.success) {
        setTeachers(teachers.filter(t => t.Id !== editingTeacher.Id));
        setTotal(t => Math.max(0, t - 1));
        setEditingTeacher(null);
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
          <Link href="/teachers?center=Đại Phát" className={`px-4 py-2 text-sm font-bold rounded-lg transition-colors border ${selectedCenter === 'Đại Phát' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
            Đại Phát
          </Link>
          <Link href="/teachers?center=Tiến Thành" className={`px-4 py-2 text-sm font-bold rounded-lg transition-colors border ${selectedCenter === 'Tiến Thành' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
            Tiến Thành
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button 
            onClick={() => { setExpiryStatus("all"); setPage(1); }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${expiryStatus === 'all' ? 'bg-slate-800 text-white border-slate-800 shadow-xs' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            <span className={`text-xs font-bold uppercase tracking-tight ${expiryStatus === 'all' ? 'text-slate-200' : 'text-slate-600'}`}>Tổng:</span>
            <span className="text-sm font-black">{stats.total}</span>
          </button>
          <button 
            onClick={() => { setExpiryStatus("valid"); setPage(1); }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${expiryStatus === 'valid' ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs' : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'}`}
          >
            <span className={`text-xs font-bold uppercase tracking-tight ${expiryStatus === 'valid' ? 'text-emerald-100' : 'text-emerald-700'}`}>Còn hạn:</span>
            <span className="text-sm font-black">{stats.validCount || 0}</span>
          </button>
          <button 
            onClick={() => { setExpiryStatus("expiringSoon"); setPage(1); }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${expiryStatus === 'expiringSoon' ? 'bg-amber-600 text-white border-amber-600 shadow-xs' : 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'}`}
          >
            <span className={`text-xs font-bold uppercase tracking-tight ${expiryStatus === 'expiringSoon' ? 'text-amber-100' : 'text-amber-700'}`}>Sắp hết hạn:</span>
            <span className="text-sm font-black">{stats.expiringSoonCount || 0}</span>
          </button>
          <button 
            onClick={() => { setExpiryStatus("expired"); setPage(1); }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${expiryStatus === 'expired' ? 'bg-rose-600 text-white border-rose-600 shadow-xs' : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'}`}
          >
            <span className={`text-xs font-bold uppercase tracking-tight ${expiryStatus === 'expired' ? 'text-rose-100' : 'text-rose-700'}`}>Hết hạn:</span>
            <span className="text-sm font-black">{stats.expiredCount || 0}</span>
          </button>
        </div>
      </div>
      <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-2 sm:gap-2.5">
          {Object.entries(stats.details).map(([cat, count]) => (
            <button
              key={cat}
              type="button"
              onClick={() => { setCategory(category === cat ? "all" : cat); setPage(1); }}
              className={`flex items-center justify-between gap-1 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                category === cat
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-tight ${category === cat ? 'text-indigo-100' : 'text-slate-500'}`}>
                {cat === 'Chưa nhập' ? cat : `Hạng ${cat}`}
              </span>
              <span className={`text-sm sm:text-base font-black ${category === cat ? 'text-white' : 'text-indigo-600'}`}>{count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden relative">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <Contact className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Danh sách Giáo viên ({total})
              </h2>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-3 w-full lg:w-auto">
              <select 
                value={category}
                onChange={(e) => { setCategory(e.target.value); setPage(1); }}
                className="w-full sm:w-auto h-9 px-3 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium bg-white text-slate-700"
              >
                <option value="all">Tất cả hạng</option>
                {Object.keys(stats.details).map(cat => (
                  <option key={cat} value={cat}>Hạng {cat}</option>
                ))}
              </select>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input 
                  type="text" 
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Tìm Tên, CCCD, SĐT..." 
                  className="h-9 pl-9 pr-4 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full"
                />
              </div>

              <button
                onClick={() => {
                  setEditingTeacher({ Id: 0, HoTen: '', STT: 0, NgaySinh: '', CCCD: '', TrinhDo: '', HangGPLX: '', HangGVTH: '', SDT: '', NguoiPhuTrach: '', HanGPLX: '', Avatar: '', TrungTam: selectedCenter || 'Đại Phát' });
                  setEditForm({});
                }}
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
            {teachers.length === 0 ? (
              <div className="px-4 py-8 text-center text-slate-500">Không tìm thấy dữ liệu phù hợp.</div>
            ) : teachers.map((teacher, idx) => (
              <div key={teacher.Id || idx} className="p-3 flex items-start gap-3 bg-white">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-slate-900">{teacher.HoTen}</div>
                  <div className="text-xs text-slate-500 mt-0.5 whitespace-nowrap">{teacher.HangGPLX || "Chưa có hạng"} · {teacher.SDT || "Không có SĐT"}</div>
                  <div className="mt-2">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">Khóa đang đào tạo</div>
                    <ActiveCourseBadges value={teacher.KhoaDangDaoTao} compact />
                  </div>
                </div>
                <button
                  onClick={() => handleEditClick(teacher)}
                  className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-md shrink-0"
                  aria-label="Sửa giáo viên"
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
                  <th className="px-4 py-3.5 min-w-[200px]">Giáo viên</th>
                  <th className="px-4 py-3.5 min-w-[160px]">Khóa đang đào tạo</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Trung tâm</th>
                  <th className="px-4 py-3.5">Trình độ</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap">Hạng GPLX</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap">Hạn GPLX</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap">GVTH</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">SĐT</th>
                  <th className="px-4 py-3.5">Người phụ trách</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teachers.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                      Không tìm thấy dữ liệu phù hợp.
                    </td>
                  </tr>
                ) : (
                  teachers.map((teacher, idx) => (
                    <tr key={teacher.Id || idx} className="hover:bg-indigo-50/25 transition-colors bg-white group">
                      <td className="px-4 py-3 text-center font-semibold text-slate-500 whitespace-nowrap">
                        {(page - 1) * 50 + idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{teacher.HoTen}</div>
                        <div className="text-slate-500 text-xs mt-0.5 whitespace-nowrap">{teacher.NgaySinh} | {teacher.CCCD}</div>
                      </td>
                      <td className="px-4 py-3">
                        <ActiveCourseBadges value={teacher.KhoaDangDaoTao} />
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                        <span className="inline-flex px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs font-bold border border-slate-200 whitespace-nowrap">
                          {teacher.TrungTam || 'Đại Phát'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700">
                        {teacher.TrinhDo || '-'}
                      </td>
                      <td className="px-4 py-3 text-center font-bold text-indigo-700 whitespace-nowrap">
                        {teacher.HangGPLX || '-'}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-rose-600 whitespace-nowrap">
                        {teacher.HanGPLX || '-'}
                      </td>
                      <td className="px-4 py-3 text-center font-bold text-emerald-700 whitespace-nowrap">
                        {teacher.HangGVTH || '-'}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                        {teacher.SDT || '-'}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-indigo-600">
                        {teacher.NguoiPhuTrach || '-'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button 
                          onClick={() => handleEditClick(teacher)}
                          aria-label="Sửa giáo viên"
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
      {editingTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="w-full max-w-4xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Contact className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800">{editingTeacher.Id === 0 ? "Thêm mới Giáo viên" : `Chỉnh sửa Giáo viên: ${editForm.HoTen || ""}`}</h3>
              </div>
              <button onClick={() => setEditingTeacher(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-0 overflow-hidden flex flex-col flex-1 min-h-0">
              <Tabs.Root defaultValue="personal" className="flex flex-col h-full flex-1 min-h-0">
                <Tabs.List className="flex border-b border-slate-200 px-6 shrink-0 bg-white z-10 overflow-x-auto">
                  <Tabs.Trigger 
                    value="personal" 
                    className="px-4 py-3 text-sm font-bold text-slate-500 border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:text-indigo-700 hover:text-slate-700 transition-colors focus:outline-none uppercase whitespace-nowrap"
                  >
                    1. THÔNG TIN CƠ BẢN
                  </Tabs.Trigger>
                  <Tabs.Trigger 
                    value="qualifications" 
                    className="px-4 py-3 text-sm font-bold text-slate-500 border-b-2 border-transparent data-[state=active]:border-indigo-600 data-[state=active]:text-indigo-700 hover:text-slate-700 transition-colors focus:outline-none uppercase whitespace-nowrap"
                  >
                    2. CHUYÊN MÔN & BẰNG CẤP
                  </Tabs.Trigger>
                </Tabs.List>

                <div className="overflow-y-auto p-6 flex-1 bg-white">
                  {/* TAB 1: THÔNG TIN CƠ BẢN */}
                  <Tabs.Content value="personal" className="space-y-6 focus:outline-none">
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      {/* Left Column: Định danh */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-bold text-indigo-800 uppercase border-b border-indigo-100 pb-2">Thông tin Cá nhân</h3>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Họ Tên</label>
                          <input type="text" value={editForm.HoTen || ""} onChange={e => setEditForm({...editForm, HoTen: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="Nguyễn Văn A" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Số điện thoại</label>
                          <input type="text" value={editForm.SDT || ""} onChange={e => setEditForm({...editForm, SDT: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Năm sinh</label>
                          <input type="text" value={editForm.NgaySinh || ""} onChange={e => setEditForm({...editForm, NgaySinh: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="VD: 1990" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Số CCCD</label>
                          <input type="text" value={editForm.CCCD || ""} onChange={e => setEditForm({...editForm, CCCD: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Hạn CCCD</label>
                          <input type="text" value={editForm.HanCCCD || ""} onChange={e => setEditForm({...editForm, HanCCCD: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="dd/mm/yyyy" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Tình trạng hạn CCCD</label>
                          <select value={editForm.TinhTrangHanCCCD || ""} onChange={e => setEditForm({...editForm, TinhTrangHanCCCD: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                            <option value="">- Chọn -</option>
                            <option value="Còn hạn">Còn hạn</option>
                            <option value="Hết hạn">Hết hạn</option>
                          </select>
                        </div>
                      </div>

                      {/* Right Column: Công tác */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-bold text-indigo-800 uppercase border-b border-indigo-100 pb-2">Thông tin Công tác</h3>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Hình thức tuyển dụng</label>
                          <select value={editForm.HinhThucTuyenDung || ""} onChange={e => setEditForm({...editForm, HinhThucTuyenDung: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                            <option value="">- Chọn -</option>
                            <option value="Biên chế">Biên chế</option>
                            <option value="Hợp đồng">Hợp đồng</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Trung tâm</label>
                          <select value={editForm.TrungTam || "Đại Phát"} onChange={e => setEditForm({...editForm, TrungTam: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                            <option value="Đại Phát">Đại Phát</option>
                            <option value="Tiến Thành">Tiến Thành</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Nhóm giáo viên (Phụ trách)</label>
                          <input type="text" value={editForm.NhomGiaoVien || editForm.NguoiPhuTrach || ""} onChange={e => setEditForm({...editForm, NhomGiaoVien: e.target.value, NguoiPhuTrach: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" />
                        </div>
                      </div>
                    </div>

                  </Tabs.Content>

                  {/* TAB 2: CHUYÊN MÔN & BẰNG CẤP */}
                  <Tabs.Content value="qualifications" className="space-y-6 focus:outline-none">
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      {/* Left Column: Trình độ Học vấn */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-bold text-indigo-800 uppercase border-b border-indigo-100 pb-2">Trình độ Học vấn</h3>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Trình độ Văn hóa</label>
                          <select value={editForm.TrinhDoVanHoa || ""} onChange={e => setEditForm({...editForm, TrinhDoVanHoa: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                            <option value="">- Chọn -</option>
                            <option value="12/12">12/12</option>
                            <option value="9/12">9/12</option>
                            <option value="Khác">Khác</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Trình độ Chuyên môn</label>
                          <select value={editForm.TrinhDoChuyenMon || editForm.TrinhDo || ""} onChange={e => setEditForm({...editForm, TrinhDoChuyenMon: e.target.value, TrinhDo: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                            <option value="">- Chọn -</option>
                            {['Trung cấp', 'Cao đẳng', 'Đại học', 'Cao học', 'Khác'].map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Sư phạm</label>
                          <input type="text" value={editForm.TrinhDoSuPham || ""} onChange={e => setEditForm({...editForm, TrinhDoSuPham: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="VD: Chứng chỉ SP Dạy nghề..." />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Bậc NVSP</label>
                          <select value={editForm.BacNVSP || ""} onChange={e => setEditForm({...editForm, BacNVSP: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                            <option value="">- Chọn -</option>
                            <option value="Bậc 1">Bậc 1</option>
                            <option value="Bậc 2">Bậc 2</option>
                            <option value="Bậc 3">Bậc 3</option>
                            <option value="Bậc 4">Bậc 4</option>
                          </select>
                        </div>
                      </div>

                      {/* Right Column: Giấy phép lái xe */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-bold text-indigo-800 uppercase border-b border-indigo-100 pb-2">Giấy phép Lái xe & Hạng GV</h3>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Hạng GPLX</label>
                          <select value={editForm.HangGPLX || ""} onChange={e => setEditForm({...editForm, HangGPLX: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                            <option value="">- Chọn -</option>
                            {['A1', 'A', 'B-TD', 'B-SS', 'C1', 'C', 'D2', 'D'].map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Ngày trúng tuyển (Cấp phép)</label>
                          <input type="text" value={editForm.NgayTrungTuyenGPLX || ""} onChange={e => setEditForm({...editForm, NgayTrungTuyenGPLX: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="dd/mm/yyyy" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Ngày hết hạn GPLX</label>
                          <input type="text" value={editForm.HanGPLX || ""} onChange={e => setEditForm({...editForm, HanGPLX: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm" placeholder="dd/mm/yyyy" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Tình trạng hạn GPLX</label>
                          <select value={editForm.TinhTrangHanGPLX || ""} onChange={e => setEditForm({...editForm, TinhTrangHanGPLX: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                            <option value="">- Chọn -</option>
                            <option value="Còn hạn">Còn hạn</option>
                            <option value="Hết hạn">Hết hạn</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-700 mb-1">Hạng giáo viên (Hạng GVTH)</label>
                          <select value={editForm.HangGiaoVien || editForm.HangGVTH || ""} onChange={e => setEditForm({...editForm, HangGiaoVien: e.target.value, HangGVTH: e.target.value})} className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-sm">
                            <option value="">- Chọn -</option>
                            {['A1', 'A', 'B-TD', 'B-SS', 'C1', 'C', 'D2', 'D'].map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </div>
                      </div>
                    </div>
                    
                  </Tabs.Content>
                </div>
              </Tabs.Root>
            </div>
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-between shrink-0">
              {editingTeacher.Id !== 0 ? (
                <button 
                  onClick={handleDelete}
                  disabled={deleting}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-50"
                >
                  {deleting ? <div className="w-4 h-4 border-2 border-rose-200 border-t-rose-600 rounded-full animate-spin"/> : <Trash2 className="w-4 h-4" />}
                  Xóa
                </button>
              ) : <div />}
              
              <div className="flex items-center gap-2.5">
                <button 
                  onClick={() => setEditingTeacher(null)}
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

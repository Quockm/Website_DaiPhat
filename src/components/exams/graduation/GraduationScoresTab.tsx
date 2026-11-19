"use client";

import React, { useState, useEffect } from "react";
import { Edit3, Save, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getGraduationStudents, updateScores } from "@/actions/graduation/graduation.actions";

export function GraduationScoresTab() {
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingCccd, setEditingCccd] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<any>({});

  const loadData = async () => {
    setLoading(true);
    const res = await getGraduationStudents();
    if (res.success) {
      setStudents(res.data || []);
    } else {
      alert("Lỗi: " + res.error);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleEditClick = (st: any) => {
    setEditingCccd(st.cccd);
    setEditForm({
      diem_luat: st.diem_luat || "",
      diem_mo_phong: st.diem_mo_phong || "",
      diem_hinh: st.diem_hinh || "",
      diem_duong: st.diem_duong || "",
      kq_final: st.kq_final || ""
    });
  };

  const handleSaveClick = async (cccd: string) => {
    const res = await updateScores(cccd, editForm);
    if (res.success) {
      // toast({ title: "Thành công", description: "Đã cập nhật điểm thi." }); // Shadcn toast could be missing, using alert optionally or just UI update
      setEditingCccd(null);
      loadData();
    } else {
      alert("Lỗi lưu điểm: " + res.error);
    }
  };

  const handleScoreChange = (field: string, value: string) => {
    setEditForm((prev: any) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
            <Edit3 className="w-5 h-5" />
          </div>
          <span className="break-words">Cập nhật Điểm thi &amp; Kết quả</span>
        </h2>
        <Button onClick={loadData} variant="outline" size="sm" className="bg-white rounded-lg">Tải lại dữ liệu</Button>
      </div>

      <div className="overflow-x-auto overflow-y-hidden bg-white">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
            <tr>
              <th className="px-4 py-3.5 w-12 text-center whitespace-nowrap">STT</th>
              <th className="px-4 py-3.5">Học viên / Khóa</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Điểm Luật</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Điểm Mô phỏng</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Điểm Hình</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Điểm Đường</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Kết quả chung cuộc</th>
              <th className="px-4 py-3.5 text-center w-24 whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="text-center py-8 text-slate-500">Đang tải dữ liệu...</td></tr>
            ) : students.length === 0 ? (
              <tr><td colSpan={8} className="text-center py-8 text-slate-500">Chưa có dữ liệu học viên</td></tr>
            ) : (
              students.map((st, i) => {
                const isEditing = editingCccd === st.cccd;
                const isDateValid = !st.exam_date || !st.file_completion_date || st.file_completion_date <= st.exam_date;
                const isEligible = st.has_5_pdf_lt && st.has_file_dat && st.has_file_mp && isDateValid;
                
                return (
                  <tr key={st.cccd} className={`hover:bg-indigo-50/25 transition-colors ${!isEligible ? 'opacity-60 bg-slate-50' : ''}`}>
                    <td className="px-4 py-3 font-medium text-slate-600 text-center whitespace-nowrap">{st.stt || (i + 1)}</td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-800 flex items-center gap-2">
                        <span>{st.name}</span>
                        {!isEligible ? (
                          <span className="text-xs bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded font-bold uppercase whitespace-nowrap">Chưa đủ ĐK</span>
                        ) : (
                          <span title="Đủ điều kiện" className="shrink-0"><CheckCircle2 className="w-4 h-4 text-emerald-500" /></span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-1.5">
                        <span className="whitespace-nowrap">Khóa: {st.khoa || 'N/A'}</span>
                        <span>|</span>
                        <span className="font-semibold text-indigo-700 whitespace-nowrap">{st.hang}</span>
                      </div>
                    </td>
                    
                    {/* Cột Điểm Luật */}
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {isEditing ? (
                        <Input className="w-16 h-8 text-center mx-auto" value={editForm.diem_luat} onChange={e => handleScoreChange('diem_luat', e.target.value)} />
                      ) : (
                        <span className="font-semibold text-slate-700">{st.diem_luat || '-'}</span>
                      )}
                    </td>
                    
                    {/* Cột Điểm Mô Phỏng */}
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {isEditing ? (
                        <Input className="w-16 h-8 text-center mx-auto" value={editForm.diem_mo_phong} onChange={e => handleScoreChange('diem_mo_phong', e.target.value)} />
                      ) : (
                        <span className="font-semibold text-slate-700">{st.diem_mo_phong || '-'}</span>
                      )}
                    </td>
                    
                    {/* Cột Điểm Hình */}
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {isEditing ? (
                        <Input className="w-16 h-8 text-center mx-auto" value={editForm.diem_hinh} onChange={e => handleScoreChange('diem_hinh', e.target.value)} />
                      ) : (
                        <span className="font-semibold text-slate-700">{st.diem_hinh || '-'}</span>
                      )}
                    </td>
                    
                    {/* Cột Điểm Đường */}
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {isEditing ? (
                        <Input className="w-16 h-8 text-center mx-auto" value={editForm.diem_duong} onChange={e => handleScoreChange('diem_duong', e.target.value)} />
                      ) : (
                        <span className="font-semibold text-slate-700">{st.diem_duong || '-'}</span>
                      )}
                    </td>
                    
                    {/* Kết quả chung cuộc */}
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {isEditing ? (
                        <select 
                          className="w-24 h-8 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          value={editForm.kq_final}
                          onChange={e => handleScoreChange('kq_final', e.target.value)}
                        >
                          <option value="">- Chọn -</option>
                          <option value="ĐẠT">ĐẠT</option>
                          <option value="RỚT">RỚT</option>
                          <option value="VẮNG">VẮNG</option>
                        </select>
                      ) : (
                        <span className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap ${
                          st.kq_final === 'ĐẠT' ? 'bg-emerald-100 text-emerald-700' :
                          st.kq_final === 'RỚT' ? 'bg-rose-100 text-rose-700' :
                          st.kq_final === 'VẮNG' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
                        }`}>
                          {st.kq_final || 'Chưa thi'}
                        </span>
                      )}
                    </td>
                    
                    {/* Thao tác */}
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {isEditing ? (
                        <Button size="sm" onClick={() => handleSaveClick(st.cccd)} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold w-full h-8 px-2 flex gap-1 rounded-lg">
                          <Save className="w-3 h-3" /> Lưu
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => handleEditClick(st)} className="w-full h-8 px-2 flex gap-1 text-slate-600 border-slate-200 bg-white rounded-lg">
                          <Edit3 className="w-3 h-3" /> Sửa
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

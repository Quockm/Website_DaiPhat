"use client";

import React, { useState, useEffect } from "react";
import { Plus, Trash2, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getExamSchedules, addExamSchedule, deleteExamSchedule } from "@/actions/exam-schedules.actions";

export default function CarInspectionPage() {
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [formData, setFormData] = useState({
    type: "KT_XE",
    exam_date: "",
    title: ""
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    // Fetch only KT_XE type
    const res = await getExamSchedules("KT_XE");
    if (res.success && res.data) {
      setSchedules(res.data);
    } else {
      alert("Lỗi tải dữ liệu: " + res.error);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.exam_date || !formData.title) {
      alert("Vui lòng nhập đủ Ngày kiểm tra và Tên/Ghi chú");
      return;
    }
    
    setIsSubmitting(true);
    const res = await addExamSchedule(formData.type, formData.exam_date, formData.title);
    if (res.success) {
      setFormData({ ...formData, title: "", exam_date: "" });
      loadData();
    } else {
      alert("Lỗi: " + res.error);
    }
    setIsSubmitting(false);
  };

  const handleDelete = async (id: number) => {
    if (confirm("Bạn có chắc chắn muốn xóa lịch này?")) {
      const res = await deleteExamSchedule(id);
      if (res.success) {
        loadData();
      } else {
        alert("Lỗi xóa: " + res.error);
      }
    }
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return '';
    const parts = dateString.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dateString;
  };

  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Form thêm mới */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden h-fit">
          <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <Plus className="w-5 h-5" />
              </div>
              <span>Tạo Lịch Kiểm Tra Mới</span>
            </h2>
          </div>
          
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Loại lịch</label>
              <Input 
                type="text" 
                value="Kiểm tra xe"
                disabled
                className="bg-slate-100 text-slate-500 cursor-not-allowed font-medium"
              />
            </div>
            
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Ngày kiểm tra</label>
              <Input 
                type="date" 
                value={formData.exam_date}
                onChange={(e) => setFormData({...formData, exam_date: e.target.value})}
              />
            </div>
            
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Tên đợt / Nội dung kiểm tra</label>
              <Input 
                type="text" 
                placeholder="VD: Kiểm tra định kỳ tháng 10"
                value={formData.title}
                onChange={(e) => setFormData({...formData, title: e.target.value})}
              />
            </div>
            
            <Button type="submit" disabled={isSubmitting} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg mt-2">
              {isSubmitting ? "Đang lưu..." : "Tạo Lịch Kiểm Tra"}
            </Button>
          </form>
        </div>

        {/* Danh sách */}
        <div className="md:col-span-2 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex justify-between items-center gap-2">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <CalendarDays className="w-5 h-5" />
              </div>
              <span>Danh Sách Lịch Kiểm Tra Xe</span>
            </h2>
            <Button onClick={loadData} variant="outline" size="sm">Làm mới</Button>
          </div>
          
          <div className="overflow-x-auto overflow-y-hidden bg-white">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Loại</th>
                  <th className="px-4 py-3 whitespace-nowrap">Ngày kiểm tra</th>
                  <th className="px-4 py-3">Nội dung</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={4} className="text-center py-8 text-slate-500">Đang tải...</td></tr>
                ) : schedules.length === 0 ? (
                  <tr><td colSpan={4} className="text-center py-8 text-slate-500">Chưa có lịch kiểm tra nào</td></tr>
                ) : (
                  schedules.map((sc) => (
                    <tr key={sc.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3 font-medium whitespace-nowrap">
                        <span className="px-2 py-1 rounded-md text-xs font-bold bg-amber-100 text-amber-700 border border-amber-200 whitespace-nowrap">
                          Kiểm tra xe
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">{formatDate(sc.exam_date)}</td>
                      <td className="px-4 py-3 text-slate-700">{sc.title}</td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(sc.id)} className="text-rose-600 hover:text-rose-700 hover:bg-rose-50">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

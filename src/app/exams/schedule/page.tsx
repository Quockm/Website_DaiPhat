"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { CalendarDays, Plus, Trash2, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getExamSchedules, addExamSchedule, deleteExamSchedule } from "@/actions/exam-schedules.actions";

export default function ExamSchedulePage() {
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [formData, setFormData] = useState({
    type: "TN",
    exam_date: "",
    title: "",
    location: "",
    student_count: ""
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    const res = await getExamSchedules(["TN", "SH"]);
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
      alert("Vui lòng nhập đủ Ngày thi và Tên kỳ thi");
      return;
    }

    setIsSubmitting(true);
    const res = await addExamSchedule(
      formData.type,
      formData.exam_date,
      formData.title,
      formData.location,
      formData.student_count ? parseInt(formData.student_count) : undefined
    );
    if (res.success) {
      setFormData({ ...formData, title: "", exam_date: "", location: "", student_count: "" });
      loadData();
    } else {
      alert("Lỗi: " + res.error);
    }
    setIsSubmitting(false);
  };

  const handleDelete = async (id: number) => {
    if (confirm("Bạn có chắc chắn muốn xóa kỳ thi này?")) {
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
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form thêm mới */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden h-fit">
          <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <Plus className="w-5 h-5" />
              </div>
              <span>Tạo Lịch Thi Mới</span>
            </h2>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Loại kỳ thi</label>
              <select
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              >
                <option value="TN">Thi Tốt Nghiệp</option>
                <option value="SH">Thi Sát Hạch</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Ngày thi <span className="text-rose-500">*</span></label>
              <Input
                type="date"
                value={formData.exam_date}
                onChange={(e) => setFormData({ ...formData, exam_date: e.target.value })}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Tên / Ghi chú kỳ thi <span className="text-rose-500">*</span></label>
              <Input
                type="text"
                placeholder="VD: Kỳ thi Sát hạch Oto Khóa 120"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Sân Thi</label>
              <Input
                type="text"
                placeholder="VD: Sân Đại Phát"
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Số lượng học viên dự kiến</label>
              <Input
                type="number"
                placeholder="VD: 150"
                value={formData.student_count}
                onChange={(e) => setFormData({ ...formData, student_count: e.target.value })}
              />
            </div>

            <Button type="submit" disabled={isSubmitting} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg mt-2">
              {isSubmitting ? "Đang lưu..." : "Tạo Lịch Thi"}
            </Button>
          </form>
        </div>

        {/* Danh sách */}
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex justify-between items-center gap-2">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <CalendarDays className="w-5 h-5" />
              </div>
              <span>Danh Sách Lịch Thi</span>
            </h2>
            <div className="flex items-center gap-2">
              <Link
                href="/zalo-oa/exam-reminder"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Gửi nhắc lịch thi ZNS
              </Link>
              <Button onClick={loadData} variant="outline" size="sm">Làm mới</Button>
            </div>
          </div>

          <div className="max-h-[70dvh] overflow-auto bg-white">
            <table className="w-full text-sm text-left">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Loại</th>
                  <th className="px-4 py-3 whitespace-nowrap">Ngày thi</th>
                  <th className="px-4 py-3">Tên kỳ thi</th>
                  <th className="px-4 py-3 whitespace-nowrap">Sân thi / SL</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={5} className="text-center py-8 text-slate-500">Đang tải...</td></tr>
                ) : schedules.length === 0 ? (
                  <tr><td colSpan={5} className="text-center py-8 text-slate-500">Chưa có lịch thi nào</td></tr>
                ) : (
                  schedules.map((sc) => (
                    <tr key={sc.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3 font-medium whitespace-nowrap">
                        {sc.type === 'TN' ? (
                          <span className="px-2 py-1 rounded-md text-xs font-bold bg-indigo-100 text-indigo-700 border border-indigo-200 whitespace-nowrap">Tốt Nghiệp</span>
                        ) : (
                          <span className="px-2 py-1 rounded-md text-xs font-bold bg-rose-100 text-rose-700 border border-rose-200 whitespace-nowrap">Sát Hạch</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">{formatDate(sc.exam_date)}</td>
                      <td className="px-4 py-3 text-slate-700 font-medium">{sc.title}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {sc.location && <div className="text-xs font-semibold text-indigo-700">{sc.location}</div>}
                        {sc.student_count > 0 && <div className="text-xs">{sc.student_count} HV</div>}
                        {!sc.location && !sc.student_count && <span className="text-slate-400">-</span>}
                      </td>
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

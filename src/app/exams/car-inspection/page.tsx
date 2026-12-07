"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Plus, Trash2, CalendarDays, RefreshCw, Car } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getExamSchedules,
  addExamSchedule,
  deleteExamSchedule,
} from "@/actions/exam-schedules.actions";
import { toDmyDash } from "@/lib/date-utils";

type VehicleScheduleType = "KT_XE" | "TAP_XE";

export default function CarInspectionPage() {
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<"ALL" | VehicleScheduleType>("ALL");

  const [formData, setFormData] = useState<{
    type: VehicleScheduleType;
    exam_date: string;
    title: string;
    location: string;
  }>({
    type: "KT_XE",
    exam_date: "",
    title: "",
    location: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    const res = await getExamSchedules(["KT_XE", "TAP_XE"]);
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
    if (!formData.exam_date || !formData.title.trim()) {
      alert("Vui lòng nhập đủ Ngày thực hiện và Nội dung lịch!");
      return;
    }

    setIsSubmitting(true);
    const res = await addExamSchedule(
      formData.type,
      formData.exam_date,
      formData.title.trim(),
      formData.location.trim() || undefined
    );
    if (res.success) {
      setFormData((prev) => ({ ...prev, title: "", exam_date: "", location: "" }));
      await loadData();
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

  const filteredSchedules = useMemo(() => {
    if (filterType === "ALL") return schedules;
    return schedules.filter((sc) => sc.type === filterType);
  }, [schedules, filterType]);

  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Form thêm mới */}
        <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden h-fit">
          <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
                <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <span>Tạo Lịch Tập / Kiểm Tra Xe</span>
            </h2>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Loại lịch <span className="text-rose-500">*</span>
              </label>
              <select
                value={formData.type}
                onChange={(e) =>
                  setFormData({ ...formData, type: e.target.value as VehicleScheduleType })
                }
                className="w-full h-10 px-3 rounded-lg border border-slate-200/90 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
              >
                <option value="KT_XE">Kiểm tra xe</option>
                <option value="TAP_XE">Lịch tập xe</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                {formData.type === "TAP_XE" ? "Ngày tập xe" : "Ngày kiểm tra"}{" "}
                <span className="text-rose-500">*</span>
              </label>
              <Input
                type="date"
                required
                className="h-10 font-semibold"
                value={formData.exam_date}
                onChange={(e) => setFormData({ ...formData, exam_date: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Tên đợt / Nội dung <span className="text-rose-500">*</span>
              </label>
              <Input
                type="text"
                required
                className="h-10"
                placeholder={
                  formData.type === "TAP_XE"
                    ? "VD: Tập xe cảm ứng trước kỳ sát hạch"
                    : "VD: Kiểm tra định kỳ xe hạng B & C1"
                }
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                Sân / Địa điểm
              </label>
              <Input
                type="text"
                className="h-10"
                placeholder="VD: Sân Tập Đại Phát"
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
              />
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold mt-2"
            >
              <Car className="w-4 h-4 shrink-0" />
              <span>
                {isSubmitting
                  ? "Đang lưu..."
                  : formData.type === "TAP_XE"
                  ? "Tạo Lịch Tập Xe"
                  : "Tạo Lịch Kiểm Tra Xe"}
              </span>
            </Button>
          </form>
        </div>

        {/* Danh sách */}
        <div className="lg:col-span-2 bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden min-w-0">
          <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 space-y-3">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
                  <CalendarDays className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <span className="truncate">Danh Sách Lịch Tập &amp; Kiểm Tra Xe</span>
              </h2>
              <Button
                onClick={loadData}
                variant="outline"
                size="sm"
                disabled={loading}
                className="bg-white"
              >
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} />
                <span>Làm mới</span>
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/75">
              <div className="inline-flex items-center bg-white p-1 rounded-lg border border-slate-200/90 gap-1 shadow-2xs">
                {(
                  [
                    { id: "ALL", label: "Tất cả" },
                    { id: "KT_XE", label: "Kiểm tra xe" },
                    { id: "TAP_XE", label: "Lịch tập xe" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterType(tab.id)}
                    className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      filterType === tab.id
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <span className="text-xs font-semibold text-slate-600 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/90 whitespace-nowrap tabular-nums">
                Hiển thị: <strong className="text-slate-900">{filteredSchedules.length}</strong> lịch
              </span>
            </div>
          </div>

          <div className="max-h-[70dvh] overflow-auto bg-white">
            <table className="w-full text-sm text-left">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3.5 whitespace-nowrap">Loại lịch</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Ngày thực hiện</th>
                  <th className="px-4 py-3.5">Nội dung</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Sân / Địa điểm</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap w-24">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="text-center py-10 text-slate-400 text-xs font-medium">
                      Đang tải dữ liệu...
                    </td>
                  </tr>
                ) : filteredSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-10 text-slate-400 text-sm">
                      Chưa có lịch tập hoặc lịch kiểm tra xe nào
                    </td>
                  </tr>
                ) : (
                  filteredSchedules.map((sc) => (
                    <tr key={sc.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3 font-medium whitespace-nowrap">
                        {sc.type === "TAP_XE" ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap">
                            Lịch tập xe
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/80 whitespace-nowrap">
                            Kiểm tra xe
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                        {toDmyDash(sc.exam_date) || sc.exam_date}
                      </td>
                      <td className="px-4 py-3 text-slate-800 font-medium">{sc.title}</td>
                      <td className="px-4 py-3 text-slate-600 text-xs whitespace-nowrap">
                        {sc.location || "—"}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleDelete(sc.id)}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
                          title="Xóa lịch"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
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

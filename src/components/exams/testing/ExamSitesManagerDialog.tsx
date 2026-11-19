"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MapPin, Plus, Pencil, Trash2, Loader2, Car } from "lucide-react";
import { getExamSites, addExamSite, updateExamSite, deleteExamSite, ExamSite } from "@/actions/testing/exam-resources.actions";

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => i);

export default function ExamSitesManagerDialog({ onUpdate }: { onUpdate?: () => void }) {
  const [open, setOpen] = useState(false);
  const [sites, setSites] = useState<ExamSite[]>([]);
  const [loading, setLoading] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [tenSan, setTenSan] = useState("");
  const [diaDiem, setDiaDiem] = useState("");
  const [startHour, setStartHour] = useState("6");
  const [endHour, setEndHour] = useState("16");
  const [saving, setSaving] = useState(false);

  const fetchSites = async () => {
    setLoading(true);
    const res = await getExamSites();
    if (res.success) setSites(res.data || []);
    setLoading(false);
    if (onUpdate) onUpdate();
  };

  useEffect(() => {
    if (open) {
      fetchSites();
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const resetForm = () => {
    setEditingId(null);
    setTenSan("");
    setDiaDiem("");
    setStartHour("6");
    setEndHour("16");
  };

  const handleEdit = (s: ExamSite) => {
    setEditingId(s.id);
    setTenSan(s.ten_san);
    setDiaDiem(s.dia_diem || "");
    setStartHour(String(s.start_hour));
    setEndHour(String(s.end_hour));
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Xóa sân thi này? (Các xe thi đang gán sân này sẽ cần được gán lại)")) return;
    setLoading(true);
    const res = await deleteExamSite(id);
    if (res.success) await fetchSites();
    else {
      alert("Lỗi: " + res.error);
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenSan.trim()) {
      alert("Vui lòng nhập tên sân thi!");
      return;
    }
    if (Number(endHour) <= Number(startHour)) {
      alert("Giờ kết thúc phải sau giờ bắt đầu!");
      return;
    }
    setSaving(true);
    const data = { ten_san: tenSan.trim(), dia_diem: diaDiem.trim(), start_hour: Number(startHour), end_hour: Number(endHour) };
    const res = editingId ? await updateExamSite(editingId, data) : await addExamSite(data);
    setSaving(false);
    if (res.success) {
      resetForm();
      await fetchSites();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="text-slate-700 bg-white hover:bg-slate-50 hover:text-indigo-700 border-slate-200 shadow-xs whitespace-nowrap shrink-0 rounded-lg"
        >
          <MapPin className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>Quản lý Sân thi</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100 shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold text-slate-800">Danh sách Sân thi ({sites.length})</DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  Quản lý các sân/điểm thi Sát hạch, khung giờ hoạt động và số lượng xe gắn với từng sân.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="flex flex-col overflow-y-auto min-h-0 p-5 sm:p-6 bg-slate-50/40 gap-5">
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-xs shrink-0">
            <h3 className="text-sm font-bold text-slate-800 mb-3.5 flex items-center gap-2">
              {editingId ? <Pencil className="w-4 h-4 text-indigo-600" /> : <Plus className="w-4 h-4 text-indigo-600" />}
              <span>{editingId ? "Cập nhật sân thi" : "Thêm mới sân thi"}</span>
            </h3>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Tên sân <span className="text-rose-500">*</span>
                </label>
                <Input
                  value={tenSan}
                  onChange={(e) => setTenSan(e.target.value)}
                  placeholder="VD: Sân thi Củ Chi"
                  className="bg-white h-10"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Địa điểm</label>
                <Input
                  value={diaDiem}
                  onChange={(e) => setDiaDiem(e.target.value)}
                  placeholder="Địa chỉ sân thi..."
                  className="bg-white h-10"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Giờ bắt đầu <span className="text-rose-500">*</span>
                </label>
                <select
                  value={startHour}
                  onChange={(e) => setStartHour(e.target.value)}
                  className="w-full h-10 border border-slate-300 rounded-lg px-3 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}:00
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Giờ kết thúc <span className="text-rose-500">*</span>
                </label>
                <select
                  value={endHour}
                  onChange={(e) => setEndHour(e.target.value)}
                  className="w-full h-10 border border-slate-300 rounded-lg px-3 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {HOUR_OPTIONS.filter((h) => h > 0)
                    .concat([24])
                    .map((h) => (
                      <option key={h} value={h}>
                        {h}:00
                      </option>
                    ))}
                </select>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
                {editingId && (
                  <Button type="button" variant="outline" onClick={resetForm}>
                    Hủy sửa
                  </Button>
                )}
                <Button type="submit" disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : editingId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  <span>{editingId ? "Cập nhật" : "Thêm mới"}</span>
                </Button>
              </div>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-x-auto overflow-y-hidden shrink-0">
            <table className="w-full text-sm text-left">
              <thead className="text-xs font-bold text-slate-600 bg-slate-50 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 w-12 text-center">#</th>
                  <th className="px-4 py-3">Tên sân</th>
                  <th className="px-4 py-3">Địa điểm</th>
                  <th className="px-4 py-3 text-center">Khung giờ</th>
                  <th className="px-4 py-3 text-center">Số xe</th>
                  <th className="px-4 py-3 text-right w-28">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="h-28 text-center text-slate-400">
                      <Loader2 className="w-6 h-6 animate-spin mx-auto" />
                    </td>
                  </tr>
                ) : sites.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="h-28 text-center text-slate-400 font-medium">
                      Chưa có sân thi nào.
                    </td>
                  </tr>
                ) : (
                  sites.map((s, i) => (
                    <tr key={s.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3 text-center text-slate-400">{i + 1}</td>
                      <td className="px-4 py-3 font-bold text-slate-800">{s.ten_san}</td>
                      <td className="px-4 py-3 text-slate-600">{s.dia_diem || "—"}</td>
                      <td className="px-4 py-3 text-center font-medium text-slate-700 whitespace-nowrap">
                        {s.start_hour}:00 - {s.end_hour}:00
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md text-xs font-bold">
                          <Car className="w-3 h-3" />
                          {s.so_xe_count ?? 0}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleEdit(s)}
                            className="h-8 w-8 text-indigo-600 hover:bg-indigo-50 rounded-lg"
                            title="Sửa sân thi"
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(s.id)}
                            className="h-8 w-8 text-rose-600 hover:bg-rose-50 rounded-lg"
                            title="Xóa sân thi"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex justify-end">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Đóng
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

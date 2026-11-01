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
    const data = { ten_san: tenSan, dia_diem: diaDiem, start_hour: Number(startHour), end_hour: Number(endHour) };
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
        <Button variant="outline" className="text-slate-700 bg-white hover:bg-slate-50 hover:text-emerald-600 border-slate-200 shadow-sm whitespace-nowrap shrink-0 rounded-lg">
          <MapPin className="w-4 h-4 mr-2 shrink-0 text-emerald-500" />
          Quản lý Sân thi
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden border-0 shadow-2xl rounded-2xl">
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 p-6 text-white shrink-0">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              <MapPin className="w-6 h-6 text-emerald-100" />
              Danh sách Sân thi
            </DialogTitle>
            <DialogDescription className="text-emerald-100/80 text-sm mt-1">
              Các sân/điểm thi Sát hạch, mỗi sân có khung giờ hoạt động và số xe riêng.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex flex-col overflow-y-auto p-6 bg-slate-50/50 max-h-[calc(90vh-80px)]">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm shrink-0 mb-6">
            <h3 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
              {editingId ? <Pencil className="w-4 h-4 text-emerald-500" /> : <Plus className="w-4 h-4 text-emerald-500" />}
              {editingId ? "Cập nhật sân thi" : "Thêm mới sân thi"}
            </h3>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Tên sân <span className="text-rose-500">*</span>
                </label>
                <Input value={tenSan} onChange={(e) => setTenSan(e.target.value)} placeholder="VD: Sân thi Đồng Nai 1" className="bg-slate-50 focus:bg-white h-10" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Địa điểm</label>
                <Input value={diaDiem} onChange={(e) => setDiaDiem(e.target.value)} placeholder="Địa chỉ sân thi..." className="bg-slate-50 focus:bg-white h-10" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Giờ bắt đầu <span className="text-rose-500">*</span>
                </label>
                <select value={startHour} onChange={(e) => setStartHour(e.target.value)} className="w-full h-10 border border-slate-200 rounded-md px-3 bg-slate-50 focus:bg-white text-slate-900">
                  {HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}:00
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Giờ kết thúc <span className="text-rose-500">*</span>
                </label>
                <select value={endHour} onChange={(e) => setEndHour(e.target.value)} className="w-full h-10 border border-slate-200 rounded-md px-3 bg-slate-50 focus:bg-white text-slate-900">
                  {HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}:00
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2">
                {editingId && (
                  <Button type="button" variant="outline" onClick={resetForm} className="h-10 px-4 rounded-lg">
                    Hủy
                  </Button>
                )}
                <Button type="submit" disabled={saving} className="h-10 px-6 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white min-w-[110px]">
                  {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : editingId ? <Pencil className="w-4 h-4 mr-2" /> : <Plus className="w-4 h-4 mr-2" />}
                  {editingId ? "Cập nhật" : "Thêm mới"}
                </Button>
              </div>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto shrink-0">
            <table className="w-full text-sm text-left">
              <thead className="text-xs font-semibold text-slate-500 bg-slate-50 uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3 w-[60px] text-center">#</th>
                  <th className="px-5 py-3">Tên sân</th>
                  <th className="px-5 py-3">Địa điểm</th>
                  <th className="px-5 py-3 text-center">Khung giờ</th>
                  <th className="px-5 py-3 text-center">Số xe</th>
                  <th className="px-5 py-3 text-right w-[100px]">Thao tác</th>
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
                    <tr key={s.id} className="hover:bg-emerald-50/40 transition-colors group">
                      <td className="px-5 py-3 text-center text-slate-400">{i + 1}</td>
                      <td className="px-5 py-3 font-semibold text-slate-700">{s.ten_san}</td>
                      <td className="px-5 py-3 text-slate-600">{s.dia_diem || "—"}</td>
                      <td className="px-5 py-3 text-center text-slate-600 whitespace-nowrap">
                        {s.start_hour}:00 - {s.end_hour}:00
                      </td>
                      <td className="px-5 py-3 text-center">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-xs font-bold">
                          <Car className="w-3 h-3" />
                          {s.so_xe_count ?? 0}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="flex justify-end gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
                          <Button variant="ghost" size="icon" onClick={() => handleEdit(s)} className="h-8 w-8 text-emerald-600 hover:bg-emerald-100 rounded-full">
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => handleDelete(s.id)} className="h-8 w-8 text-rose-600 hover:bg-rose-100 rounded-full">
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
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Car, Plus, Pencil, Trash2, Loader2, Hash } from "lucide-react";
import { getExamCars, addExamCar, updateExamCar, deleteExamCar, getExamSites, ExamCar, ExamSite } from "@/actions/testing/exam-resources.actions";

const HANG_XE_OPTIONS = ["B", "B.01", "C1", "C", "D2"];

export default function ExamCarsManagerDialog({ onUpdate }: { onUpdate?: () => void }) {
  const [open, setOpen] = useState(false);
  const [cars, setCars] = useState<ExamCar[]>([]);
  const [sites, setSites] = useState<ExamSite[]>([]);
  const [loading, setLoading] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [bienSo, setBienSo] = useState("");
  const [hangXe, setHangXe] = useState("B");
  const [soXe, setSoXe] = useState("");
  const [examSiteId, setExamSiteId] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchCars = async () => {
    setLoading(true);
    const [resCars, resSites] = await Promise.all([getExamCars(), getExamSites()]);
    if (resCars.success) setCars(resCars.data || []);
    if (resSites.success) setSites(resSites.data || []);
    setLoading(false);
    if (onUpdate) onUpdate();
  };

  useEffect(() => {
    if (open) {
      fetchCars();
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const resetForm = () => {
    setEditingId(null);
    setBienSo("");
    setHangXe(HANG_XE_OPTIONS[0]);
    setSoXe("");
    setExamSiteId("");
  };

  const handleEdit = (c: ExamCar) => {
    setEditingId(c.id);
    setBienSo(c.bien_so);
    setHangXe(c.hang_xe);
    setSoXe(c.so_xe || "");
    setExamSiteId(c.exam_site_id ? String(c.exam_site_id) : "");
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Xóa xe thi này?")) return;
    setLoading(true);
    const res = await deleteExamCar(id);
    if (res.success) await fetchCars();
    else {
      alert("Lỗi: " + res.error);
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bienSo.trim() || !hangXe.trim()) {
      alert("Vui lòng nhập biển số và hạng xe!");
      return;
    }
    if (!examSiteId) {
      alert("Vui lòng chọn sân thi cho xe này!");
      return;
    }
    setSaving(true);
    const data = { bien_so: bienSo.trim(), hang_xe: hangXe, so_xe: soXe.trim(), exam_site_id: Number(examSiteId) };
    const res = editingId ? await updateExamCar(editingId, data) : await addExamCar(data);
    setSaving(false);
    if (res.success) {
      resetForm();
      await fetchCars();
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
          <Car className="w-4 h-4 shrink-0 text-indigo-600" />
          <span>Quản lý Xe thi</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                <Car className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold text-slate-800">Danh sách Xe thi ({cars.length})</DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  Xe dùng riêng cho kỳ Sát hạch và đăng ký tập sân, tách biệt với xe đào tạo trung tâm.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="flex flex-col overflow-y-auto min-h-0 p-5 sm:p-6 bg-slate-50/40 gap-5">
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-xs shrink-0">
            <h3 className="text-sm font-bold text-slate-800 mb-3.5 flex items-center gap-2">
              {editingId ? <Pencil className="w-4 h-4 text-indigo-600" /> : <Plus className="w-4 h-4 text-indigo-600" />}
              <span>{editingId ? "Cập nhật xe thi" : "Thêm mới xe thi"}</span>
            </h3>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Biển số <span className="text-rose-500">*</span>
                </label>
                <Input
                  value={bienSo}
                  onChange={(e) => setBienSo(e.target.value)}
                  placeholder="VD: 51A-123.45"
                  className="bg-white h-10"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Hạng xe <span className="text-rose-500">*</span>
                </label>
                <select
                  value={hangXe}
                  onChange={(e) => setHangXe(e.target.value)}
                  className="w-full h-10 border border-slate-300 rounded-lg px-3 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {HANG_XE_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      Hạng {h}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Số xe</label>
                <div className="relative">
                  <Hash className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={soXe}
                    onChange={(e) => setSoXe(e.target.value)}
                    placeholder="VD: 1, 2, 3..."
                    className="pl-9 bg-white h-10"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Sân thi <span className="text-rose-500">*</span>
                </label>
                <select
                  value={examSiteId}
                  onChange={(e) => setExamSiteId(e.target.value)}
                  className="w-full h-10 border border-slate-300 rounded-lg px-3 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Chọn sân thi --</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.ten_san}
                    </option>
                  ))}
                </select>
                {sites.length === 0 && <p className="text-xs text-amber-600">Chưa có sân thi — hãy tạo sân thi trước.</p>}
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
                  <th className="px-4 py-3">Biển số</th>
                  <th className="px-4 py-3">Hạng xe</th>
                  <th className="px-4 py-3">Số xe</th>
                  <th className="px-4 py-3">Sân thi</th>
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
                ) : cars.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="h-28 text-center text-slate-400 font-medium">
                      Chưa có xe thi nào.
                    </td>
                  </tr>
                ) : (
                  cars.map((c, i) => (
                    <tr key={c.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3 text-center text-slate-400 whitespace-nowrap">{i + 1}</td>
                      <td className="px-4 py-3 font-bold text-slate-800 whitespace-nowrap">{c.bien_so}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-md text-xs font-bold whitespace-nowrap">
                          Hạng {c.hang_xe}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">{c.so_xe ? `Số ${c.so_xe}` : "—"}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {c.ten_san || <span className="text-amber-600 font-medium">Chưa gán sân</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleEdit(c)}
                            className="h-8 w-8 text-indigo-600 hover:bg-indigo-50 rounded-lg"
                            title="Sửa xe thi"
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(c.id)}
                            className="h-8 w-8 text-rose-600 hover:bg-rose-50 rounded-lg"
                            title="Xóa xe thi"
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

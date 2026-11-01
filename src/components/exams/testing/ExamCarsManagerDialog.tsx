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
    const data = { bien_so: bienSo, hang_xe: hangXe, so_xe: soXe, exam_site_id: Number(examSiteId) };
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
        <Button variant="outline" className="text-slate-700 bg-white hover:bg-slate-50 hover:text-blue-600 border-slate-200 shadow-sm whitespace-nowrap shrink-0 rounded-lg">
          <Car className="w-4 h-4 mr-2 shrink-0 text-blue-500" />
          Quản lý Xe thi
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden border-0 shadow-2xl rounded-2xl">
        <div className="bg-gradient-to-r from-blue-600 to-sky-600 p-6 text-white shrink-0">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              <Car className="w-6 h-6 text-blue-100" />
              Danh sách Xe thi
            </DialogTitle>
            <DialogDescription className="text-blue-100/80 text-sm mt-1">
              Xe dùng riêng cho kỳ Sát hạch, khác với xe đào tạo của trung tâm.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex flex-col overflow-y-auto p-6 bg-slate-50/50 max-h-[calc(90vh-80px)]">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm shrink-0 mb-6">
            <h3 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
              {editingId ? <Pencil className="w-4 h-4 text-blue-500" /> : <Plus className="w-4 h-4 text-blue-500" />}
              {editingId ? "Cập nhật xe thi" : "Thêm mới xe thi"}
            </h3>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Biển số <span className="text-rose-500">*</span>
                </label>
                <Input value={bienSo} onChange={(e) => setBienSo(e.target.value)} placeholder="VD: 51A-123.45" className="bg-slate-50 focus:bg-white h-10" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Hạng xe <span className="text-rose-500">*</span>
                </label>
                <select
                  value={hangXe}
                  onChange={(e) => setHangXe(e.target.value)}
                  className="w-full h-10 border border-slate-200 rounded-md px-3 bg-slate-50 focus:bg-white text-slate-900"
                >
                  {HANG_XE_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Số xe</label>
                <div className="relative">
                  <Hash className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input value={soXe} onChange={(e) => setSoXe(e.target.value)} placeholder="Số xe thi..." className="pl-9 bg-slate-50 focus:bg-white h-10" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Sân thi <span className="text-rose-500">*</span>
                </label>
                <select
                  value={examSiteId}
                  onChange={(e) => setExamSiteId(e.target.value)}
                  className="w-full h-10 border border-slate-200 rounded-md px-3 bg-slate-50 focus:bg-white text-slate-900"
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
              <div className="sm:col-span-2 flex justify-end gap-2">
                {editingId && (
                  <Button type="button" variant="outline" onClick={resetForm} className="h-10 px-4 rounded-lg">
                    Hủy
                  </Button>
                )}
                <Button type="submit" disabled={saving} className="h-10 px-6 rounded-lg bg-blue-600 hover:bg-blue-700 text-white min-w-[110px]">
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
                  <th className="px-5 py-3">Biển số</th>
                  <th className="px-5 py-3">Hạng xe</th>
                  <th className="px-5 py-3">Số xe</th>
                  <th className="px-5 py-3">Sân thi</th>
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
                ) : cars.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="h-28 text-center text-slate-400 font-medium">
                      Chưa có xe thi nào.
                    </td>
                  </tr>
                ) : (
                  cars.map((c, i) => (
                    <tr key={c.id} className="hover:bg-blue-50/40 transition-colors group">
                      <td className="px-5 py-3 text-center text-slate-400">{i + 1}</td>
                      <td className="px-5 py-3 font-semibold text-slate-700">{c.bien_so}</td>
                      <td className="px-5 py-3">
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-xs font-bold">{c.hang_xe}</span>
                      </td>
                      <td className="px-5 py-3 text-slate-600">{c.so_xe || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">{c.ten_san || <span className="text-amber-600">Chưa gán sân</span>}</td>
                      <td className="px-5 py-3 text-right">
                        <div className="flex justify-end gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
                          <Button variant="ghost" size="icon" onClick={() => handleEdit(c)} className="h-8 w-8 text-blue-600 hover:bg-blue-100 rounded-full">
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => handleDelete(c.id)} className="h-8 w-8 text-rose-600 hover:bg-rose-100 rounded-full">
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

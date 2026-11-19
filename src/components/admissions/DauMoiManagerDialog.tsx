"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Users, Plus, Pencil, Trash2, Loader2, Phone, StickyNote, UserRound } from "lucide-react";
import { getDauMois, addDauMoi, updateDauMoi, deleteDauMoi, DauMoi } from "@/actions/daumoi";

export default function DauMoiManagerDialog({ onUpdate }: { onUpdate?: () => void }) {
  const [open, setOpen] = useState(false);
  const [daumois, setDaumois] = useState<DauMoi[]>([]);
  const [loading, setLoading] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [hoTen, setHoTen] = useState("");
  const [soDienThoai, setSoDienThoai] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchDauMois = async () => {
    setLoading(true);
    const data = await getDauMois();
    setDaumois(data);
    setLoading(false);
    if (onUpdate) onUpdate();
  };

  useEffect(() => {
    if (open) {
      fetchDauMois();
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const resetForm = () => {
    setEditingId(null);
    setHoTen("");
    setSoDienThoai("");
    setGhiChu("");
  };

  const handleEdit = (dm: DauMoi) => {
    setEditingId(dm.id);
    setHoTen(dm.hoTen);
    setSoDienThoai(dm.soDienThoai || "");
    setGhiChu(dm.ghiChu || "");
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Bạn có chắc chắn muốn xóa đầu mối này? (Hồ sơ cũ sẽ không bị ảnh hưởng)")) return;

    setLoading(true);
    const res = await deleteDauMoi(id);
    if (res.success) {
      await fetchDauMois();
    } else {
      alert("Lỗi: " + res.error);
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hoTen.trim()) {
      alert("Vui lòng nhập họ tên!");
      return;
    }

    setSaving(true);
    const res = editingId
      ? await updateDauMoi(editingId, hoTen.trim(), soDienThoai.trim(), ghiChu.trim())
      : await addDauMoi(hoTen.trim(), soDienThoai.trim(), ghiChu.trim());
    setSaving(false);

    if (res.success) {
      resetForm();
      await fetchDauMois();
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
          <Users className="w-4 h-4 shrink-0 text-indigo-600" />
          <span>Quản lý Đầu mối</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold text-slate-800">Danh bạ Đầu mối ({daumois.length})</DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  Quản lý danh sách người giới thiệu, người nộp hồ sơ — đồng bộ chung toàn hệ thống.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="flex flex-col overflow-y-auto min-h-0 p-5 sm:p-6 bg-slate-50/40 gap-5">
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-xs shrink-0">
            <h3 className="text-sm font-bold text-slate-800 mb-3.5 flex items-center gap-2">
              {editingId ? <Pencil className="w-4 h-4 text-indigo-600" /> : <Plus className="w-4 h-4 text-indigo-600" />}
              <span>{editingId ? "Cập nhật thông tin đầu mối" : "Thêm mới đầu mối"}</span>
            </h3>
            <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-[2fr_1.5fr_2fr_auto] gap-3.5 items-end">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Họ tên <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <UserRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={hoTen}
                    onChange={(e) => setHoTen(e.target.value)}
                    placeholder="VD: Nguyễn Văn A"
                    className="pl-9 bg-white h-10"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Số điện thoại</label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={soDienThoai}
                    onChange={(e) => setSoDienThoai(e.target.value)}
                    placeholder="SĐT..."
                    className="pl-9 bg-white h-10"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Ghi chú</label>
                <div className="relative">
                  <StickyNote className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={ghiChu}
                    onChange={(e) => setGhiChu(e.target.value)}
                    placeholder="Ghi chú thêm..."
                    className="pl-9 bg-white h-10"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                {editingId && (
                  <Button type="button" variant="outline" onClick={resetForm}>
                    Hủy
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
                  <th className="px-4 py-3">Họ và tên</th>
                  <th className="px-4 py-3">Số điện thoại</th>
                  <th className="px-4 py-3">Ghi chú</th>
                  <th className="px-4 py-3 text-right w-28">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="h-32 text-center text-slate-400">
                      <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
                      <span className="text-xs font-medium">Đang tải danh sách...</span>
                    </td>
                  </tr>
                ) : daumois.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="h-32 text-center text-slate-400 font-medium">
                      Chưa có đầu mối nào.
                    </td>
                  </tr>
                ) : (
                  daumois.map((dm, index) => (
                    <tr key={dm.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3 text-center text-slate-400 whitespace-nowrap">{index + 1}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xs shrink-0">
                            {dm.hoTen.charAt(0).toUpperCase()}
                          </div>
                          <span className="font-bold text-slate-800">{dm.hoTen}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-slate-600 bg-slate-50 px-2.5 py-1 rounded-md border border-slate-200/70 text-xs font-medium whitespace-nowrap">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          {dm.soDienThoai || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 text-sm">{dm.ghiChu || "—"}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleEdit(dm)}
                            className="h-8 w-8 text-indigo-600 hover:bg-indigo-50 rounded-lg"
                            title="Sửa đầu mối"
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(dm.id)}
                            className="h-8 w-8 text-rose-600 hover:bg-rose-50 rounded-lg"
                            title="Xóa đầu mối"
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

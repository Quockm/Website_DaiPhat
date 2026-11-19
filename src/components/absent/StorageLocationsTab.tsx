"use client";

import React, { useState, useEffect } from "react";
import { Plus, Trash2, Pencil, Archive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  getStorageLocations,
  addStorageLocation,
  deleteStorageLocation,
  updateStorageLocation,
} from "@/actions/absent/storage.actions";

export function StorageLocationsTab() {
  const [locations, setLocations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);

  const [formData, setFormData] = useState({ name: "", code: "", description: "" });
  const [editData, setEditData] = useState({ name: "", code: "", description: "" });

  const loadData = async () => {
    setLoading(true);
    const res = await getStorageLocations();
    if (res.success) {
      setLocations(res.data || []);
    } else {
      alert("Lỗi: " + res.error);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAdd = async () => {
    if (!formData.name) return alert("Vui lòng nhập tên vị trí / ngăn xếp!");

    const res = await addStorageLocation(formData.name, formData.code, formData.description);
    if (res.success) {
      setIsAddOpen(false);
      setFormData({ name: "", code: "", description: "" });
      loadData();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const openEdit = (loc: any) => {
    setEditId(loc.id);
    setEditData({ name: loc.name || "", code: loc.code || "", description: loc.description || "" });
    setIsEditOpen(true);
  };

  const handleEditSubmit = async () => {
    if (!editId) return;
    if (!editData.name) return alert("Vui lòng nhập tên vị trí / ngăn xếp!");

    const res = await updateStorageLocation(editId, editData.name, editData.code, editData.description);
    if (res.success) {
      setIsEditOpen(false);
      setEditId(null);
      setEditData({ name: "", code: "", description: "" });
      loadData();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleDelete = async (id: number) => {
    if (confirm("Bạn có chắc chắn muốn xoá ngăn xếp này? Hãy đảm bảo không còn hồ sơ nào đang nằm ở đây.")) {
      const res = await deleteStorageLocation(id);
      if (res.success) loadData();
      else alert("Lỗi: " + res.error);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
            <Archive className="w-5 h-5" />
          </div>
          <span>Danh mục Ngăn xếp Lưu trữ</span>
        </h2>

        <Button
          onClick={() => setIsAddOpen(true)}
          className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Thêm ngăn xếp</span>
        </Button>
      </div>

      <div className="overflow-x-auto overflow-y-hidden bg-white">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
            <tr>
              <th className="px-4 py-3 w-16 whitespace-nowrap">ID</th>
              <th className="px-4 py-3 whitespace-nowrap">Mã Ngăn xếp</th>
              <th className="px-4 py-3">Tên vị trí / Ngăn xếp</th>
              <th className="px-4 py-3">Ghi chú</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="text-center py-10 text-slate-400">
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : locations.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center py-10 text-slate-400">
                  Chưa có ngăn xếp nào được tạo.
                </td>
              </tr>
            ) : (
              locations.map((loc) => (
                <tr key={loc.id} className="hover:bg-indigo-50/25 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">#{loc.id}</td>
                  <td className="px-4 py-3 font-mono font-bold text-indigo-600 whitespace-nowrap">{loc.code || "---"}</td>
                  <td className="px-4 py-3 font-bold text-slate-800">{loc.name}</td>
                  <td className="px-4 py-3 text-slate-600">{loc.description || "---"}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:bg-indigo-50 text-indigo-600 rounded-lg"
                        onClick={() => openEdit(loc)}
                        title="Sửa ngăn xếp"
                      >
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:bg-rose-50 text-rose-600 rounded-lg"
                        onClick={() => handleDelete(loc.id)}
                        title="Xóa ngăn xếp"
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

      {/* Dialog: Thêm ngăn xếp — Giao diện chuẩn đồng nhất */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
          <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-lg font-bold text-slate-800">Thêm vị trí cất hồ sơ mới</DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Tạo mã ngăn xếp / tủ lưu trữ hồ sơ học viên vắng rớt.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
          </div>
          <div className="p-6 bg-white space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Tên ngăn xếp (VD: Tủ 1 - Tầng 2) <span className="text-rose-500">*</span>
              </label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Nhập tên vị trí..."
                className="h-10 text-slate-900 font-semibold"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Mã tự đặt (VD: TT1)
              </label>
              <Input
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                placeholder="Mã tìm nhanh..."
                className="h-10 text-slate-900 font-semibold uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Ghi chú thêm</label>
              <Input
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Mô tả..."
                className="h-10 text-slate-900"
              />
            </div>
          </div>
          <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIsAddOpen(false)}>
              Huỷ
            </Button>
            <Button onClick={handleAdd} className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold">
              Lưu thông tin
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: Sửa ngăn xếp — Giao diện chuẩn đồng nhất */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
          <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Pencil className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-lg font-bold text-slate-800">Sửa thông tin ngăn xếp</DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Cập nhật tên, mã hoặc mô tả vị trí lưu trữ.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
          </div>
          <div className="p-6 bg-white space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Tên ngăn xếp <span className="text-rose-500">*</span>
              </label>
              <Input
                value={editData.name}
                onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                placeholder="Nhập tên vị trí..."
                className="h-10 text-slate-900 font-semibold"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Mã tự đặt</label>
              <Input
                value={editData.code}
                onChange={(e) => setEditData({ ...editData, code: e.target.value })}
                placeholder="Mã tìm nhanh..."
                className="h-10 text-slate-900 font-semibold uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Ghi chú thêm</label>
              <Input
                value={editData.description}
                onChange={(e) => setEditData({ ...editData, description: e.target.value })}
                placeholder="Mô tả..."
                className="h-10 text-slate-900"
              />
            </div>
          </div>
          <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIsEditOpen(false)}>
              Huỷ
            </Button>
            <Button onClick={handleEditSubmit} className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold">
              Lưu thay đổi
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

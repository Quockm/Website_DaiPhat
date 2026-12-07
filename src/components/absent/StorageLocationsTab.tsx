"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Plus,
  Trash2,
  Pencil,
  Archive,
  Search,
  LayoutGrid,
  List,
  Layers,
  FolderOpen,
  FolderInput,
  LogOut,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { toDmyDash } from "@/lib/date-utils";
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
  bulkAddStorageLocations,
  deleteStorageLocation,
  updateStorageLocation,
  getRecordsInLocation,
} from "@/actions/absent/storage.actions";
import {
  bulkAssignStorageLocation,
  bulkCheckoutAbsentRecords,
} from "@/actions/absent/absent.actions";

export function StorageLocationsTab() {
  const [locations, setLocations] = useState<any[]>([]);
  const [unassignedSummary, setUnassignedSummary] = useState({
    total_unassigned: 0,
    tn_unassigned: 0,
    sh_unassigned: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [occupancyFilter, setOccupancyFilter] = useState<"all" | "non_empty" | "empty">("all");

  // Add / Bulk Add / Edit Modals
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isBulkCreateOpen, setIsBulkCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);

  const [formData, setFormData] = useState({ name: "", code: "", description: "" });
  const [editData, setEditData] = useState({ name: "", code: "", description: "" });
  const [bulkCreateForm, setBulkCreateForm] = useState({
    prefix: "CỤC SỐ",
    codePrefix: "CS",
    startNum: 1,
    endNum: 10,
    padLength: 2,
    description: "",
  });

  // Inspector Modal (Xem hồ sơ bên trong 1 ngăn xếp / hoặc hồ sơ chưa xếp ngăn)
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectedLocationName, setInspectedLocationName] = useState<string>("");
  const [inspectedRecords, setInspectedRecords] = useState<any[]>([]);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspectorSearch, setInspectorSearch] = useState("");
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<number>>(new Set());
  const [moveTargetLocation, setMoveTargetLocation] = useState("");
  const [quickCheckoutDate, setQuickCheckoutDate] = useState("");
  const [acting, setActing] = useState(false);

  const loadData = async () => {
    setLoading(true);
    const res = await getStorageLocations();
    if (res.success) {
      setLocations(res.data || []);
      if (res.unassigned) setUnassignedSummary(res.unassigned);
    } else {
      alert("Lỗi: " + res.error);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const openInspector = async (locName: string) => {
    setInspectedLocationName(locName);
    setInspectorSearch("");
    setSelectedRecordIds(new Set());
    setMoveTargetLocation("");
    setQuickCheckoutDate("");
    setInspectorOpen(true);
    setInspectorLoading(true);
    const res = await getRecordsInLocation(locName);
    if (res.success) {
      setInspectedRecords(res.data || []);
    }
    setInspectorLoading(false);
  };

  const handleMoveSelectedRecords = async () => {
    if (selectedRecordIds.size === 0) return alert("Vui lòng chọn ít nhất 1 hồ sơ!");
    if (!moveTargetLocation.trim()) return alert("Vui lòng chọn ngăn xếp đích!");
    setActing(true);
    const res = await bulkAssignStorageLocation(
      Array.from(selectedRecordIds),
      moveTargetLocation.trim()
    );
    setActing(false);
    if (res.success) {
      await openInspector(inspectedLocationName);
      await loadData();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleQuickCheckoutSelected = async () => {
    if (selectedRecordIds.size === 0) return alert("Vui lòng chọn ít nhất 1 hồ sơ!");
    if (!quickCheckoutDate) return alert("Vui lòng nhập ngày thi lại!");
    setActing(true);
    const res = await bulkCheckoutAbsentRecords(
      Array.from(selectedRecordIds),
      quickCheckoutDate,
      true
    );
    setActing(false);
    if (res.success) {
      setQuickCheckoutDate("");
      await openInspector(inspectedLocationName);
      await loadData();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleAdd = async () => {
    if (!formData.name.trim()) return alert("Vui lòng nhập tên vị trí / ngăn xếp!");
    const res = await addStorageLocation(formData.name, formData.code, formData.description);
    if (res.success) {
      setIsAddOpen(false);
      setFormData({ name: "", code: "", description: "" });
      loadData();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleBulkCreate = async () => {
    if (!bulkCreateForm.prefix.trim()) return alert("Vui lòng nhập tiền tố tên ngăn xếp!");
    setActing(true);
    const res = await bulkAddStorageLocations(bulkCreateForm);
    setActing(false);
    if (res.success) {
      setIsBulkCreateOpen(false);
      alert(`Đã khởi tạo thêm ${res.count} ngăn xếp mới!`);
      loadData();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const openEdit = (loc: any) => {
    setEditId(loc.id);
    setEditData({
      name: loc.name || "",
      code: loc.code || "",
      description: loc.description || "",
    });
    setIsEditOpen(true);
  };

  const handleEditSubmit = async () => {
    if (!editId) return;
    if (!editData.name.trim()) return alert("Vui lòng nhập tên vị trí / ngăn xếp!");

    const res = await updateStorageLocation(
      editId,
      editData.name,
      editData.code,
      editData.description
    );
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
    if (confirm("Bạn có chắc chắn muốn xoá ngăn xếp này?")) {
      const res = await deleteStorageLocation(id);
      if (res.success) loadData();
      else alert(res.error);
    }
  };

  const totals = useMemo(() => {
    let assignedStock = 0;
    let nonEmptyShelves = 0;
    for (const l of locations) {
      const c = Number(l.total_in_stock) || 0;
      assignedStock += c;
      if (c > 0) nonEmptyShelves++;
    }
    return {
      totalShelves: locations.length,
      assignedStock,
      nonEmptyShelves,
      emptyShelves: Math.max(0, locations.length - nonEmptyShelves),
    };
  }, [locations]);

  const filteredLocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return locations.filter((loc) => {
      const cnt = Number(loc.total_in_stock) || 0;
      if (occupancyFilter === "non_empty" && cnt === 0) return false;
      if (occupancyFilter === "empty" && cnt > 0) return false;
      if (!q) return true;
      return (
        loc.name?.toLowerCase().includes(q) ||
        loc.code?.toLowerCase().includes(q) ||
        loc.description?.toLowerCase().includes(q)
      );
    });
  }, [locations, search, occupancyFilter]);

  const filteredInspectedRecords = useMemo(() => {
    const q = inspectorSearch.trim().toLowerCase();
    if (!q) return inspectedRecords;
    return inspectedRecords.filter(
      (r) =>
        r.name?.toLowerCase().includes(q) ||
        r.cccd?.toLowerCase().includes(q) ||
        r.hang?.toLowerCase().includes(q)
    );
  }, [inspectedRecords, inspectorSearch]);

  return (
    <div className="space-y-4 min-w-0">
      {/* Minimal Low-Color KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200/85 shadow-2xs">
          <div className="text-xs font-medium text-slate-500">Tổng số Ngăn xếp / Cục</div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5 tabular-nums tracking-tight">
            {totals.totalShelves}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Danh mục lưu trữ hiện tại</div>
        </div>

        <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200/85 shadow-2xs">
          <div className="text-xs font-medium text-slate-500">Hồ sơ đã xếp ngăn</div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5 tabular-nums tracking-tight">
            {totals.assignedStock.toLocaleString("vi-VN")}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Đang nằm trong tủ / cục</div>
        </div>

        <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200/85 shadow-2xs">
          <div className="text-xs font-medium text-slate-500">Ngăn đang dùng / Ngăn trống</div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5 tabular-nums tracking-tight">
            {totals.nonEmptyShelves}{" "}
            <span className="text-sm font-medium text-slate-400">
              / {totals.emptyShelves} trống
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Tình trạng lấp đầy ngăn</div>
        </div>

        <button
          type="button"
          onClick={() => openInspector("")}
          className="text-left bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200/85 shadow-2xs hover:border-slate-300 hover:bg-slate-50/60 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Hồ sơ chưa xếp ngăn</span>
            <span className="text-[11px] font-semibold text-slate-600 underline shrink-0">
              Xếp ngay &rarr;
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5 tabular-nums tracking-tight">
            {(unassignedSummary.total_unassigned || 0).toLocaleString("vi-VN")}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Bấm để phân vào ngăn xếp</div>
        </button>
      </div>

      {/* Main Container */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden min-w-0">
        <div className="p-4 border-b border-slate-200/85 bg-slate-50/60 space-y-3">
          <div className="flex items-center justify-between gap-3 min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200/80 shrink-0">
                <Archive className="w-4 h-4" />
              </div>
              <span className="truncate">Sơ đồ &amp; Danh mục Ngăn xếp</span>
            </h2>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsBulkCreateOpen(true)}
                className="bg-white text-slate-700 font-semibold h-8 px-2.5"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Tạo loạt</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setIsAddOpen(true)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold h-8 px-3"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Thêm ngăn</span>
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 pt-3 border-t border-slate-200/75 min-w-0">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Tìm mã, tên ngăn xếp, ghi chú..."
                  className="w-full pl-9 pr-3 h-9 border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 bg-white text-xs sm:text-sm font-medium text-slate-800 rounded-lg"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <select
                value={occupancyFilter}
                onChange={(e) => setOccupancyFilter(e.target.value as any)}
                className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white text-xs sm:text-sm font-medium text-slate-700 shrink-0"
              >
                <option value="all">Tất cả ({locations.length})</option>
                <option value="non_empty">Đang có hồ sơ ({totals.nonEmptyShelves})</option>
                <option value="empty">Ngăn trống ({totals.emptyShelves})</option>
              </select>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="inline-flex items-center bg-white p-1 rounded-lg border border-slate-200/90 gap-1 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    viewMode === "grid"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Sơ đồ Tủ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    viewMode === "table"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Bảng</span>
                </button>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={loadData}
                disabled={loading}
                className="h-9 w-9 bg-white"
                title="Làm mới"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </div>

        {/* Visual Shelf Grid View or Table View */}
        {loading ? (
          <div className="py-16 text-center text-slate-400 text-xs font-medium">
            Đang tải sơ đồ ngăn xếp...
          </div>
        ) : filteredLocations.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-sm">
            Chưa có ngăn xếp nào phù hợp.
          </div>
        ) : viewMode === "grid" ? (
          <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 bg-slate-50/30">
            {filteredLocations.map((loc) => {
              const total = Number(loc.total_in_stock) || 0;
              const tn = Number(loc.tn_count) || 0;
              const sh = Number(loc.sh_count) || 0;
              const fillPercent = Math.min(100, Math.round((total / 120) * 100));

              return (
                <div
                  key={loc.id}
                  onClick={() => openInspector(loc.name)}
                  className="group bg-white rounded-xl border border-slate-200/90 hover:border-indigo-300 shadow-2xs hover:shadow-sm p-4 flex flex-col justify-between gap-3 transition-all cursor-pointer"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <FolderOpen
                            className={`w-4 h-4 shrink-0 ${
                              total > 0 ? "text-indigo-600" : "text-slate-400"
                            }`}
                          />
                          <h3 className="font-extrabold text-slate-900 text-sm truncate">
                            {loc.name}
                          </h3>
                        </div>
                        {loc.description && (
                          <p className="text-xs text-slate-500 mt-1 line-clamp-1">
                            {loc.description}
                          </p>
                        )}
                      </div>

                      {loc.code && (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] font-bold shrink-0">
                          {loc.code}
                        </span>
                      )}
                    </div>

                    <div className="mt-3.5 space-y-1.5">
                      <div className="flex items-baseline justify-between tabular-nums">
                        <span className="text-2xl font-extrabold text-slate-900">
                          {total}{" "}
                          <span className="text-xs font-semibold text-slate-500">hồ sơ</span>
                        </span>
                        <div className="flex items-center gap-1.5 text-[11px] font-bold">
                          {tn > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                              TN: {tn}
                            </span>
                          )}
                          {sh > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">
                              SH: {sh}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            total === 0
                              ? "bg-slate-200"
                              : total > 100
                              ? "bg-amber-500"
                              : "bg-indigo-600"
                          }`}
                          style={{ width: `${total === 0 ? 0 : Math.max(8, fillPercent)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => openInspector(loc.name)}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      Xem hồ sơ &rarr;
                    </button>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(loc)}
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                        title="Sửa ngăn xếp"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(loc.id)}
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Xóa ngăn xếp"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="max-h-[70dvh] overflow-auto bg-white">
            <table className="w-full text-sm text-left">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3.5 w-16 whitespace-nowrap">ID</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Mã Ngăn</th>
                  <th className="px-4 py-3.5">Tên vị trí / Ngăn xếp</th>
                  <th className="px-4 py-3.5 text-center whitespace-nowrap">Đang lưu trữ</th>
                  <th className="px-4 py-3.5">Ghi chú</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap w-36">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLocations.map((loc) => {
                  const total = Number(loc.total_in_stock) || 0;
                  return (
                    <tr key={loc.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        #{loc.id}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {loc.code ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 font-mono text-xs font-bold">
                            {loc.code}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-xs">---</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800">{loc.name}</td>
                      <td className="px-4 py-3 text-center whitespace-nowrap tabular-nums">
                        <button
                          type="button"
                          onClick={() => openInspector(loc.name)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-bold cursor-pointer ${
                            total > 0
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-100"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          <span>{total} hồ sơ</span>
                        </button>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{loc.description || "---"}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openInspector(loc.name)}
                            className="h-8 px-2 text-xs text-indigo-600 hover:bg-indigo-50"
                          >
                            Mở ngăn
                          </Button>
                          <button
                            type="button"
                            className="h-8 w-8 inline-flex items-center justify-center hover:bg-indigo-50 text-slate-500 hover:text-indigo-600 rounded-lg transition-colors shrink-0 cursor-pointer"
                            onClick={() => openEdit(loc)}
                            title="Sửa ngăn xếp"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            className="h-8 w-8 inline-flex items-center justify-center hover:bg-rose-50 text-slate-500 hover:text-rose-600 rounded-lg transition-colors shrink-0 cursor-pointer"
                            onClick={() => handleDelete(loc.id)}
                            title="Xóa ngăn xếp"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Shelf Inspector Modal: Xem & Điều phối hồ sơ trực tiếp trong ngăn */}
      <Dialog open={inspectorOpen} onOpenChange={setInspectorOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  {inspectedLocationName ? (
                    <FolderOpen className="w-5 h-5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                  )}
                </div>
                <div>
                  <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                    {inspectedLocationName
                      ? `Hồ sơ trong ngăn: ${inspectedLocationName}`
                      : "Danh sách Hồ sơ Đang lưu kho Chưa xếp ngăn"}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Chọn các hồ sơ bên dưới để chuyển sang ngăn xếp khác hoặc xuất kho thi lại.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
          </div>

          <div className="flex flex-col min-h-0 overflow-hidden bg-white">
            {/* Filter & Bulk Action Toolbar inside Inspector */}
            <div className="px-5 py-3 border-b border-slate-200/80 bg-slate-50/40 space-y-2.5">
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={inspectorSearch}
                    onChange={(e) => setInspectorSearch(e.target.value)}
                    placeholder="Tìm tên, CCCD, hạng..."
                    className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                  />
                </div>
                <span className="text-xs font-semibold text-slate-600 tabular-nums">
                  Tổng trong ngăn:{" "}
                  <strong className="text-slate-900">{filteredInspectedRecords.length}</strong> hồ sơ
                </span>
              </div>

              {selectedRecordIds.size > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
                  <span className="text-xs font-bold text-indigo-700 whitespace-nowrap tabular-nums">
                    Đã chọn {selectedRecordIds.size}:
                  </span>
                  <select
                    value={moveTargetLocation}
                    onChange={(e) => setMoveTargetLocation(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 max-w-[200px] truncate"
                  >
                    <option value="">-- Chọn ngăn xếp đích --</option>
                    {locations
                      .filter((l) => l.name !== inspectedLocationName)
                      .map((l) => (
                        <option key={l.id} value={l.name}>
                          {l.name}
                        </option>
                      ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    disabled={acting || !moveTargetLocation}
                    onClick={handleMoveSelectedRecords}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs"
                  >
                    <FolderInput className="w-3.5 h-3.5 shrink-0" />
                    <span>Chuyển ngăn</span>
                  </Button>

                  <div className="flex items-center gap-1.5 ml-auto">
                    <div className="w-36">
                      <DateInput
                        outputFormat="dmy-dash"
                        value={quickCheckoutDate}
                        onValueChange={setQuickCheckoutDate}
                        placeholder="Ngày thi lại..."
                        className="h-8 text-xs font-semibold"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={acting || !quickCheckoutDate}
                      onClick={handleQuickCheckoutSelected}
                      className="bg-amber-600 hover:bg-amber-700 text-white border-amber-600/10 text-xs"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      <span>Xuất kho</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto">
              {inspectorLoading ? (
                <div className="py-16 text-center text-slate-400 text-xs">
                  Đang tải danh sách hồ sơ...
                </div>
              ) : filteredInspectedRecords.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-sm">
                  Không có hồ sơ nào trong ngăn này.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 font-bold text-slate-600 uppercase border-b border-slate-200 sticky top-0 z-10">
                    <tr>
                      <th className="px-4 py-2.5 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={
                            filteredInspectedRecords.length > 0 &&
                            filteredInspectedRecords.every((r) => selectedRecordIds.has(r.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedRecordIds(
                                new Set(filteredInspectedRecords.map((r) => r.id))
                              );
                            } else {
                              setSelectedRecordIds(new Set());
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                        />
                      </th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Phân hệ</th>
                      <th className="px-3 py-2.5">Học viên</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Hạng</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Kỳ thi cũ</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Tình trạng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInspectedRecords.map((r) => {
                      const checked = selectedRecordIds.has(r.id);
                      return (
                        <tr
                          key={r.id}
                          onClick={() => {
                            const next = new Set(selectedRecordIds);
                            if (next.has(r.id)) next.delete(r.id);
                            else next.add(r.id);
                            setSelectedRecordIds(next);
                          }}
                          className={`cursor-pointer ${
                            checked ? "bg-indigo-50/40" : "hover:bg-slate-50"
                          }`}
                        >
                          <td
                            className="px-4 py-2.5 text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const next = new Set(selectedRecordIds);
                                if (next.has(r.id)) next.delete(r.id);
                                else next.add(r.id);
                                setSelectedRecordIds(next);
                              }}
                              className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                            />
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded font-bold ${
                                r.type === "TN"
                                  ? "bg-indigo-50 text-indigo-700"
                                  : "bg-rose-50 text-rose-700"
                              }`}
                            >
                              VR {r.type}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-800">{r.name}</div>
                            <div className="font-mono text-[11px] text-slate-500">{r.cccd}</div>
                          </td>
                          <td className="px-3 py-2.5 font-bold text-indigo-700 whitespace-nowrap">
                            {r.hang || "-"}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                            {toDmyDash(r.original_exam_date) || r.original_exam_date || "---"}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-rose-700 font-semibold">
                            {r.result}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end">
            <Button variant="outline" onClick={() => setInspectorOpen(false)}>
              Đóng
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: Tạo hàng loạt ngăn xếp */}
      <Dialog open={isBulkCreateOpen} onOpenChange={setIsBulkCreateOpen}>
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                    Tạo nhanh hàng loạt Ngăn xếp
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Tự động đánh số thứ tự liên tiếp (bỏ qua các tên đã tồn tại).
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
          </div>

          <div className="p-5 bg-white space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Tiền tố tên <span className="text-rose-500">*</span>
                </label>
                <Input
                  value={bulkCreateForm.prefix}
                  onChange={(e) => setBulkCreateForm({ ...bulkCreateForm, prefix: e.target.value })}
                  placeholder="VD: CỤC SỐ"
                  className="h-10 font-semibold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Tiền tố mã
                </label>
                <Input
                  value={bulkCreateForm.codePrefix}
                  onChange={(e) =>
                    setBulkCreateForm({ ...bulkCreateForm, codePrefix: e.target.value })
                  }
                  placeholder="VD: CS"
                  className="h-10 font-semibold uppercase"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Từ số
                </label>
                <Input
                  type="number"
                  min={1}
                  value={bulkCreateForm.startNum}
                  onChange={(e) =>
                    setBulkCreateForm({ ...bulkCreateForm, startNum: Number(e.target.value) })
                  }
                  className="h-10 font-semibold text-center"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Đến số
                </label>
                <Input
                  type="number"
                  min={1}
                  value={bulkCreateForm.endNum}
                  onChange={(e) =>
                    setBulkCreateForm({ ...bulkCreateForm, endNum: Number(e.target.value) })
                  }
                  className="h-10 font-semibold text-center"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Đệm số 0
                </label>
                <select
                  value={bulkCreateForm.padLength}
                  onChange={(e) =>
                    setBulkCreateForm({ ...bulkCreateForm, padLength: Number(e.target.value) })
                  }
                  className="w-full h-10 px-2 rounded-lg border border-slate-200 bg-white text-sm font-semibold"
                >
                  <option value={2}>01, 02</option>
                  <option value={3}>001, 002</option>
                  <option value={0}>1, 2</option>
                </select>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              Xem trước:{" "}
              <strong className="text-indigo-700">
                {bulkCreateForm.prefix}{" "}
                {bulkCreateForm.padLength > 0
                  ? String(bulkCreateForm.startNum).padStart(bulkCreateForm.padLength, "0")
                  : bulkCreateForm.startNum}
              </strong>{" "}
              &rarr;{" "}
              <strong className="text-indigo-700">
                {bulkCreateForm.prefix}{" "}
                {bulkCreateForm.padLength > 0
                  ? String(bulkCreateForm.endNum).padStart(bulkCreateForm.padLength, "0")
                  : bulkCreateForm.endNum}
              </strong>
            </div>
          </div>

          <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIsBulkCreateOpen(false)}>
              Huỷ
            </Button>
            <Button
              onClick={handleBulkCreate}
              disabled={acting}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {acting ? "Đang tạo..." : "Khởi tạo hàng loạt"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: Thêm 1 ngăn xếp */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                    Thêm vị trí cất hồ sơ mới
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Tạo mã ngăn xếp / tủ lưu trữ hồ sơ học viên vắng rớt.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
          </div>
          <div className="p-5 bg-white space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Tên ngăn xếp (VD: CỤC SỐ 05, Tủ 1 - Tầng 2) <span className="text-rose-500">*</span>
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
                Mã tự đặt (VD: CS05)
              </label>
              <Input
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                placeholder="Mã tìm nhanh..."
                className="h-10 text-slate-900 font-semibold uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Ghi chú thêm
              </label>
              <Input
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Mô tả..."
                className="h-10 text-slate-900"
              />
            </div>
          </div>
          <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIsAddOpen(false)}>
              Huỷ
            </Button>
            <Button
              onClick={handleAdd}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              Lưu thông tin
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: Sửa ngăn xếp */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Pencil className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                    Sửa thông tin ngăn xếp
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Đổi tên ngăn xếp sẽ tự động cập nhật theo cho các hồ sơ đang lưu bên trong.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
          </div>
          <div className="p-5 bg-white space-y-4">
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
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Mã tự đặt
              </label>
              <Input
                value={editData.code}
                onChange={(e) => setEditData({ ...editData, code: e.target.value })}
                placeholder="Mã tìm nhanh..."
                className="h-10 text-slate-900 font-semibold uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Ghi chú thêm
              </label>
              <Input
                value={editData.description}
                onChange={(e) => setEditData({ ...editData, description: e.target.value })}
                placeholder="Mô tả..."
                className="h-10 text-slate-900"
              />
            </div>
          </div>
          <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIsEditOpen(false)}>
              Huỷ
            </Button>
            <Button
              onClick={handleEditSubmit}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              Lưu thay đổi
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

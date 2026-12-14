"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Car,
  Plus,
  Pencil,
  Trash2,
  Loader2,
  Hash,
  QrCode,
  RotateCcw,
  ExternalLink,
  Printer,
  Copy,
  Check,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  getYardCars,
  addYardCar,
  updateYardCar,
  deleteYardCar,
  regenerateYardCarQr,
  getYardSites,
  getCenterCarsSuggestions,
  YardCar,
  YardSite,
  CenterCarSuggestion,
} from "@/actions/yard-practice/yard-resources.actions";

const HANG_XE_OPTIONS = ["B STD", "B SS", "C1", "C", "D2", "A1", "A"];

function mapCenterHangToYardHang(raw?: string | null): string {
  const h = (raw || "").trim().toUpperCase();
  if (h === "A1" || h === "A1M") return "A1";
  if (h === "A" || h === "A2" || h === "AM") return "A";
  if (h.includes("STD") || h.includes("STĐ") || h === "B-TD" || h === "B.01" || h === "B01") {
    return "B STD";
  }
  if (h.includes("SS") || h === "B-SS" || h === "B" || h === "B1" || h === "B2") {
    return "B SS";
  }
  if (HANG_XE_OPTIONS.includes(h)) return h;
  return "B SS";
}

export default function YardCarsManagerDialog({
  onUpdate,
  onOpenPrintAll,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  hideTrigger = false,
}: {
  onUpdate?: () => void;
  onOpenPrintAll?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = controlledOnOpenChange || setInternalOpen;
  const [cars, setCars] = useState<YardCar[]>([]);
  const [sites, setSites] = useState<YardSite[]>([]);
  const [suggestions, setSuggestions] = useState<CenterCarSuggestion[]>([]);
  const [loading, setLoading] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [bienSo, setBienSo] = useState("");
  const [hangXe, setHangXe] = useState("B STD");
  const [soXe, setSoXe] = useState("");
  const [tenXe, setTenXe] = useState("");
  const [yardSiteId, setYardSiteId] = useState("");
  const [saving, setSaving] = useState(false);

  // Xem nhanh QR 1 xe
  const [qrPreviewCar, setQrPreviewCar] = useState<YardCar | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const fetchAll = async () => {
    setLoading(true);
    const [resCars, resSites, resSug] = await Promise.all([
      getYardCars({ includeInactive: true }),
      getYardSites(),
      getCenterCarsSuggestions(),
    ]);
    if (resCars.success) setCars(resCars.data || []);
    if (resSites.success) {
      const sList = resSites.data || [];
      setSites(sList);
      if (!yardSiteId && sList.length === 1) {
        setYardSiteId(String(sList[0].id));
      }
    }
    if (resSug.success) setSuggestions(resSug.data || []);
    setLoading(false);
    if (onUpdate) onUpdate();
  };

  useEffect(() => {
    if (open) {
      fetchAll();
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const resetForm = () => {
    setEditingId(null);
    setBienSo("");
    setHangXe("B STD");
    setSoXe("");
    setTenXe("");
    setYardSiteId((prev) => (sites.length === 1 ? String(sites[0].id) : prev));
  };

  const handlePickSuggestion = (plate: string) => {
    setBienSo(plate);
    const match = suggestions.find((s) => s.BienSo.toLowerCase() === plate.trim().toLowerCase());
    if (match?.HangXe) {
      setHangXe(mapCenterHangToYardHang(match.HangXe));
    }
    if (match && !tenXe.trim() && (match.NhanHieu || match.LoaiXe)) {
      setTenXe([match.NhanHieu, match.LoaiXe].filter(Boolean).join(" - "));
    }
  };

  const filteredSuggestions = useMemo(() => {
    const q = bienSo.trim().toLowerCase();
    if (!q) return suggestions.slice(0, 40);
    return suggestions
      .filter(
        (s) =>
          s.BienSo.toLowerCase().includes(q) ||
          (s.NhanHieu || "").toLowerCase().includes(q) ||
          (s.TrungTam || "").toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [suggestions, bienSo]);

  const handleEdit = (c: YardCar) => {
    setEditingId(c.id);
    setBienSo(c.bien_so);
    setHangXe(c.hang_xe);
    setSoXe(c.so_xe || "");
    setTenXe(c.ten_xe || "");
    setYardSiteId(String(c.yard_site_id));
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Xóa xe tập sân này khỏi danh mục?")) return;
    setLoading(true);
    const res = await deleteYardCar(id);
    if (res.success) await fetchAll();
    else {
      alert("Lỗi: " + res.error);
      setLoading(false);
    }
  };

  const handleRegenerateQr = async (c: YardCar) => {
    if (!confirm(`Tạo mã QR mới cho xe ${c.bien_so}? (Tem QR cũ đã dán trên xe sẽ không còn hiệu lực)`)) return;
    const res = await regenerateYardCarQr(c.id);
    if (res.success) {
      await fetchAll();
      if (qrPreviewCar?.id === c.id && res.qrCode) {
        setQrPreviewCar({ ...c, qr_code: res.qrCode });
      }
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleCopyCarLink = async (c: YardCar) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/s/car/${c.qr_code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(c.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      alert(url);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bienSo.trim() || !hangXe.trim()) {
      alert("Vui lòng nhập biển số và hạng xe!");
      return;
    }
    if (!yardSiteId) {
      alert("Vui lòng chọn sân tập cho xe này!");
      return;
    }
    setSaving(true);
    const payload = {
      bien_so: bienSo.trim(),
      hang_xe: hangXe,
      so_xe: soXe.trim(),
      ten_xe: tenXe.trim(),
      yard_site_id: Number(yardSiteId),
    };
    const res = editingId ? await updateYardCar(editingId, payload) : await addYardCar(payload);
    setSaving(false);
    if (res.success) {
      resetForm();
      await fetchAll();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const previewUrl =
    qrPreviewCar && typeof window !== "undefined"
      ? `${window.location.origin}/s/car/${qrPreviewCar.qr_code}`
      : "";

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        {!hideTrigger && (
          <DialogTrigger asChild>
            <Button
              variant="outline"
              className="text-slate-700 bg-white hover:bg-slate-50 hover:text-indigo-700 border-slate-200 shadow-xs whitespace-nowrap shrink-0 rounded-lg"
            >
              <Car className="w-4 h-4 shrink-0 text-indigo-600" />
              <span>Xe tập sân & Mã QR</span>
            </Button>
          </DialogTrigger>
        )}
        <DialogContent className="max-w-4xl max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
          <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3 flex-wrap">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Car className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <DialogTitle className="text-lg font-bold text-slate-800">
                    Danh sách Xe tập trong sân ({cars.length})
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Mỗi xe được cấp 1 mã QR riêng để Giáo viên quét Check-in / Check-out trực tiếp trên xe.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            {cars.length > 0 && onOpenPrintAll && (
              <Button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenPrintAll();
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9"
              >
                <Printer className="w-4 h-4" />
                <span>In bộ tem QR dán xe</span>
              </Button>
            )}
          </div>

          <div className="flex flex-col overflow-y-auto min-h-0 p-5 sm:p-6 bg-slate-50/40 gap-5">
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-xs shrink-0">
              <h3 className="text-sm font-bold text-slate-800 mb-3.5 flex items-center gap-2">
                {editingId ? <Pencil className="w-4 h-4 text-indigo-600" /> : <Plus className="w-4 h-4 text-indigo-600" />}
                <span>{editingId ? "Cập nhật xe tập sân" : "Thêm mới xe tập sân (tự động cấp mã QR)"}</span>
              </h3>
              <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Biển số xe <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    list="center-cars-datalist"
                    value={bienSo}
                    onChange={(e) => handlePickSuggestion(e.target.value)}
                    placeholder="Nhập hoặc chọn nhanh biển số..."
                    className="bg-white h-10"
                  />
                  <datalist id="center-cars-datalist">
                    {filteredSuggestions.map((s) => (
                      <option
                        key={s.Id}
                        value={s.BienSo}
                        label={`${s.HangXe || ""} · ${s.NhanHieu || ""} (${s.TrungTam || ""})`}
                      />
                    ))}
                  </datalist>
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
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Số thứ tự xe (dễ gọi tại sân)
                  </label>
                  <div className="relative">
                    <Hash className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={soXe}
                      onChange={(e) => setSoXe(e.target.value)}
                      placeholder="VD: 01, 02, 03..."
                      className="pl-9 bg-white h-10"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Tên / Loại xe (Tùy chọn)
                  </label>
                  <Input
                    value={tenXe}
                    onChange={(e) => setTenXe(e.target.value)}
                    placeholder="VD: Wave - Xe Số, SHMode - Tay Ga, SH..."
                    className="bg-white h-10"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Sân tập <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={yardSiteId}
                    onChange={(e) => setYardSiteId(e.target.value)}
                    className="w-full h-10 border border-slate-300 rounded-lg px-3 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Chọn sân tập --</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.ten_san} ({s.start_hour}h-{s.end_hour}h)
                      </option>
                    ))}
                  </select>
                  {sites.length === 0 && (
                    <p className="text-xs text-amber-600">Chưa có sân tập — vui lòng tạo Sân tập trước.</p>
                  )}
                </div>
                <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
                  {editingId && (
                    <Button type="button" variant="outline" onClick={resetForm}>
                      Hủy sửa
                    </Button>
                  )}
                  <Button type="submit" disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : editingId ? (
                      <Pencil className="w-4 h-4" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>{editingId ? "Cập nhật xe" : "Thêm xe & Tạo QR"}</span>
                  </Button>
                </div>
              </form>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-x-auto overflow-y-hidden shrink-0">
              <table className="w-full text-sm text-left">
                <thead className="text-xs font-bold text-slate-600 bg-slate-50 uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 w-10 text-center">#</th>
                    <th className="px-4 py-3">Số xe / Biển số</th>
                    <th className="px-4 py-3">Hạng</th>
                    <th className="px-4 py-3">Sân tập</th>
                    <th className="px-4 py-3">Mã QR định danh xe</th>
                    <th className="px-4 py-3 text-right w-36">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="h-24 text-center text-slate-400">
                        <Loader2 className="w-6 h-6 animate-spin mx-auto" />
                      </td>
                    </tr>
                  ) : cars.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="h-24 text-center text-slate-400 font-medium">
                        Chưa có xe tập sân nào.
                      </td>
                    </tr>
                  ) : (
                    cars.map((c, i) => (
                      <tr key={c.id} className="hover:bg-indigo-50/25 transition-colors">
                        <td className="px-4 py-3 text-center text-slate-400">{i + 1}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-bold text-slate-800">{c.so_xe ? `Xe số ${c.so_xe}` : c.bien_so}</div>
                          {c.so_xe && <div className="text-xs text-slate-500">{c.bien_so}</div>}
                          {c.ten_xe && <div className="text-xs font-semibold text-indigo-600">{c.ten_xe}</div>}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-md text-xs font-bold">
                            Hạng {c.hang_xe}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{c.ten_san || "—"}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setQrPreviewCar(c)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-mono font-bold transition-colors cursor-pointer"
                              title="Bấm để xem mã QR của xe này"
                            >
                              <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                              <span>{c.qr_code}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyCarLink(c)}
                              className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-md hover:bg-slate-100"
                              title="Sao chép đường dẫn Check-in/Check-out của xe"
                            >
                              {copiedId === c.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setQrPreviewCar(c)}
                              className="h-8 w-8 text-emerald-600 hover:bg-emerald-50 rounded-lg"
                              title="Xem QR & Mở thử trang quét xe"
                            >
                              <QrCode className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleEdit(c)}
                              className="h-8 w-8 text-indigo-600 hover:bg-indigo-50 rounded-lg"
                              title="Sửa thông tin xe"
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDelete(c.id)}
                              className="h-8 w-8 text-rose-600 hover:bg-rose-50 rounded-lg"
                              title="Xóa xe"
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

      {/* Hộp thoại xem nhanh QR của 1 xe */}
      <Dialog open={Boolean(qrPreviewCar)} onOpenChange={(o) => !o && setQrPreviewCar(null)}>
        <DialogContent className="max-w-sm rounded-xl border border-slate-200 p-6 text-center space-y-4">
          {qrPreviewCar && (
            <>
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-slate-900 text-center">
                  {qrPreviewCar.so_xe ? `XE SỐ ${qrPreviewCar.so_xe}` : qrPreviewCar.bien_so}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 text-center">
                  Biển số: <b className="text-slate-800">{qrPreviewCar.bien_so}</b>
                  {qrPreviewCar.ten_xe ? (
                    <>
                      {" "}· <b className="text-slate-700">{qrPreviewCar.ten_xe}</b>
                    </>
                  ) : null}{" "}
                  · Hạng <b className="text-indigo-600">{qrPreviewCar.hang_xe}</b> · {qrPreviewCar.ten_san}
                </DialogDescription>
              </DialogHeader>

              <div className="flex flex-col items-center justify-center p-4 bg-slate-50 border border-slate-200 rounded-xl gap-2">
                <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
                  {previewUrl && <QRCodeSVG value={previewUrl} size={184} level="M" />}
                </div>
                <span className="text-xs font-mono font-bold text-slate-600">Mã xe: {qrPreviewCar.qr_code}</span>
              </div>

              <div className="flex flex-wrap justify-center gap-2">
                {previewUrl && (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Mở thử màn hình Quét QR
                  </a>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleRegenerateQr(qrPreviewCar)}
                  className="text-amber-700 border-amber-200 hover:bg-amber-50 text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Đổi mã QR mới
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

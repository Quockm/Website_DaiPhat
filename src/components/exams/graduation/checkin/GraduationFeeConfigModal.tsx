"use client";

import React, { useEffect, useState } from "react";
import { Printer, Save, Settings2, Terminal, X } from "lucide-react";
import type { GraduationFeeConfig } from "@/lib/graduation-checkin-types";
import { formatVnd } from "./GraduationThermalReceipt";

interface GraduationFeeConfigModalProps {
  open: boolean;
  initialConfig: GraduationFeeConfig;
  onClose: () => void;
  onSaved: (saved: GraduationFeeConfig) => void;
}

const BANK_BIN_OPTIONS: { bin: string; label: string }[] = [
  { bin: "970418", label: "BIDV (970418)" },
  { bin: "970436", label: "Vietcombank (970436)" },
  { bin: "970415", label: "VietinBank (970415)" },
  { bin: "970405", label: "Agribank (970405)" },
  { bin: "970407", label: "Techcombank (970407)" },
  { bin: "970422", label: "MB Bank (970422)" },
  { bin: "970416", label: "ACB (970416)" },
  { bin: "970432", label: "VPBank (970432)" },
  { bin: "970423", label: "TPBank (970423)" },
  { bin: "970403", label: "Sacombank (970403)" },
];

export function GraduationFeeConfigModal({
  open,
  initialConfig,
  onClose,
  onSaved,
}: GraduationFeeConfigModalProps) {
  const [draft, setDraft] = useState<GraduationFeeConfig>(initialConfig);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (open) {
      setDraft(initialConfig);
      setErrorMsg("");
    }
  }, [open, initialConfig]);

  if (!open) return null;

  const updateUniformFee = (
    field: "newAndAbsentFee" | "failedRetakeFee",
    raw: string
  ) => {
    const num = Math.max(0, Math.round(Number(raw.replace(/[^\d]/g, "")) || 0));
    const mapPayload = { B01: num, B: num, C1: num, C: num, D_E: num };
    setDraft((prev) => ({
      ...prev,
      [field]: num,
      ...(field === "newAndAbsentFee"
        ? { newExamFees: mapPayload }
        : { retakeExamFees: mapPayload }),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/graduation/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_fee_config",
          feeConfig: draft,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.status === "error") {
        throw new Error(json.message || "Không thể lưu cấu hình đơn giá Bill TN.");
      }
      onSaved(json.feeConfig || draft);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi lưu cấu hình đơn giá.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Settings2 className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold">
                Cấu hình Đơn giá Thu tiền & Máy in Biên lai Nhiệt (Tốt Nghiệp Ô tô)
              </h3>
              <p className="text-[11px] text-slate-300">
                Tự động áp mức thu khi học viên Đại Phát quét CCCD tại bàn tiếp đón ngày thi TN
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          {/* Bảng đơn giá đồng nhất theo nhóm hồ sơ */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                1. Định mức thu ngày thi Tốt nghiệp (Áp dụng chung tất cả các hạng Ô tô)
              </h4>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-left">Nhóm học viên dự thi</th>
                    <th className="px-3 py-2 text-right w-48">Mức thu mặc định (VNĐ)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-slate-900">
                        Hồ sơ mới &amp; Vắng (Thi lại do vắng kỳ trước)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Áp dụng đồng nhất tất cả các hạng B.01, B, C1, C, D/E
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={draft.newAndAbsentFee.toLocaleString("vi-VN")}
                        onChange={(e) =>
                          updateUniformFee("newAndAbsentFee", e.target.value)
                        }
                        className="w-36 px-2.5 py-1.5 text-right font-mono font-bold text-slate-900 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {formatVnd(draft.newAndAbsentFee)}
                      </div>
                    </td>
                  </tr>
                  <tr className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-slate-900">
                        Thi lại do Rớt (Rớt kỳ trước thi lại)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Áp dụng tất cả các hạng — mặc định 0 đ (Không thu tiền)
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={draft.failedRetakeFee.toLocaleString("vi-VN")}
                        onChange={(e) =>
                          updateUniformFee("failedRetakeFee", e.target.value)
                        }
                        className="w-36 px-2.5 py-1.5 text-right font-mono font-bold text-emerald-800 bg-emerald-50/40 border border-emerald-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {draft.failedRetakeFee === 0
                          ? "0 đ (Miễn thu)"
                          : formatVnd(draft.failedRetakeFee)}
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Khổ giấy máy in nhiệt & mặc định */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                2. Khổ giấy Máy in Bill nhiệt (Thermal Printer)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["K80", "K58"] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, paperWidth: w }))}
                    className={`px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      draft.paperWidth === w
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {w === "K80" ? "Khổ K80 (80mm chuẩn)" : "Khổ K58 (58mm nhỏ)"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                3. Hình thức thanh toán mặc định khi quét
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "CASH", label: "Tiền mặt" },
                    { id: "TRANSFER", label: "Chuyển khoản" },
                  ] as const
                ).map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, defaultPaymentMethod: pm.id }))
                    }
                    className={`px-3 py-2 rounded-lg border text-xs font-bold transition ${
                      draft.defaultPaymentMethod === pm.id
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {pm.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tiêu đề in trên đầu tờ Bill
              </label>
              <input
                type="text"
                value={draft.receiptTitle}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, receiptTitle: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Ghi chú dặn học viên cuối tờ Bill
              </label>
              <input
                type="text"
                value={draft.receiptFooterNote}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, receiptFooterNote: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Tài khoản VietQR nhận chuyển khoản ngày thi TN */}
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-950">
                4. Tài khoản nhận Chuyển khoản (Tự in QR VietQR khi chọn Chuyển khoản)
              </h4>
              <span className="text-[11px] font-semibold text-indigo-700">
                Tự điền sẵn số tiền &amp; nội dung &ldquo;TN STT ...&rdquo;
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ngân hàng (Mã BIN VietQR)
                </label>
                <div className="flex gap-2">
                  <select
                    value={
                      BANK_BIN_OPTIONS.some((b) => b.bin === draft.bankBin)
                        ? draft.bankBin
                        : ""
                    }
                    onChange={(e) => {
                      const chosen = BANK_BIN_OPTIONS.find(
                        (b) => b.bin === e.target.value
                      );
                      if (chosen) {
                        setDraft((p) => ({
                          ...p,
                          bankBin: chosen.bin,
                        }));
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Chọn nhanh hoặc nhập BIN --</option>
                    {BANK_BIN_OPTIONS.map((b) => (
                      <option key={b.bin} value={b.bin}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={draft.bankBin}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        bankBin: e.target.value.replace(/\D/g, "").slice(0, 12),
                      }))
                    }
                    placeholder="970418"
                    className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên ngân hàng / Chi nhánh hiển thị trên Bill
                </label>
                <input
                  type="text"
                  value={draft.bankName}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, bankName: e.target.value }))
                  }
                  placeholder="BIDV - CN Hóc Môn"
                  className="w-full px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Số tài khoản nhận tiền
                </label>
                <input
                  type="text"
                  value={draft.bankAccountNo}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      bankAccountNo: e.target.value.replace(/[^A-Za-z0-9]/g, ""),
                    }))
                  }
                  placeholder="8838367880"
                  className="w-full px-3 py-1.5 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên chủ tài khoản (Không dấu IN HOA)
                </label>
                <input
                  type="text"
                  value={draft.bankAccountName}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      bankAccountName: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="NGUYEN THI THANH DANG"
                  className="w-full px-3 py-1.5 text-xs font-bold uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Hướng dẫn bật Silent Kiosk Printing trên máy tính Windows */}
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-indigo-600" />
              Mẹo in Bill tự động 100% không cần bấm hộp thoại Print trên Máy tính quét:
            </div>
            <p className="text-[11px] leading-relaxed">
              1. Đặt máy in nhiệt (Xprinter / Epson K80 hoặc K58) làm{" "}
              <strong>Default Printer</strong> trong Windows.
              <br />
              2. Chuột phải vào biểu tượng Chrome hoặc Microsoft Edge ngoài
              Desktop &rarr; <strong>Properties</strong> &rarr; thêm{" "}
              <code className="px-1.5 py-0.5 bg-slate-200 rounded font-mono text-[11px] text-slate-900">
                --kiosk-printing
              </code>{" "}
              vào cuối ô <strong>Target</strong>. Khi đó mỗi lần quét CCCD máy
              in nhiệt sẽ nhả Bill ngay lập tức trong 0.5 giây!
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? "Đang lưu..." : "Lưu Đơn Giá & Cấu Hình Bill"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

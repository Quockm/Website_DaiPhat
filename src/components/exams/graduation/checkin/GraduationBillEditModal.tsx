"use client";

import React, { useEffect, useState } from "react";
import { Ban, Printer, RotateCcw, Save, Wallet, X } from "lucide-react";
import type {
  GraduationCheckinStudentDto,
  GraduationPaymentMethod,
} from "@/lib/graduation-checkin-types";
import { formatVnd } from "./GraduationThermalReceipt";

interface GraduationBillEditModalProps {
  open: boolean;
  student: GraduationCheckinStudentDto | null;
  onClose: () => void;
  onUpdated: (params: { reprintAfterSave: boolean; updatedFee: number; updatedMethod: GraduationPaymentMethod; updatedNote: string; updatedCancelled: boolean }) => void;
}

export function GraduationBillEditModal({
  open,
  student,
  onClose,
  onUpdated,
}: GraduationBillEditModalProps) {
  const [feeAmount, setFeeAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] =
    useState<GraduationPaymentMethod>("CASH");
  const [billNote, setBillNote] = useState<string>("");
  const [billCancelled, setBillCancelled] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>("");

  useEffect(() => {
    if (open && student) {
      setFeeAmount(student.feeAmount ?? student.suggestedFeeAmount ?? 0);
      setPaymentMethod(student.paymentMethod || "CASH");
      setBillNote(student.billNote || "");
      setBillCancelled(Boolean(student.billCancelled));
      setErrorMsg("");
    }
  }, [open, student]);

  if (!open || !student) return null;

  const submitUpdate = async (reprintAfterSave: boolean, nextCancelled = billCancelled) => {
    setSaving(true);
    setErrorMsg("");
    try {
      const effectiveAmount = paymentMethod === "EXEMPT" ? 0 : feeAmount;
      const res = await fetch("/api/graduation/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_bill",
          examDate: student.examDateIso,
          cccd: student.cccd,
          feeAmount: effectiveAmount,
          paymentMethod,
          billNote,
          billCancelled: nextCancelled,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.status === "error") {
        throw new Error(json.message || "Không thể cập nhật Biên lai.");
      }
      onUpdated({
        reprintAfterSave,
        updatedFee: nextCancelled ? 0 : effectiveAmount,
        updatedMethod: paymentMethod,
        updatedNote: billNote,
        updatedCancelled: nextCancelled,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi cập nhật Biên lai.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold">
                Điều chỉnh Biên lai Thu phí • STT {student.stt}
              </h3>
              <p className="text-[11px] text-slate-300">
                {student.name} • Hạng {student.displayHang} • Số phiếu:{" "}
                {student.billNo || "---"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {errorMsg && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Hình thức thanh toán
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "CASH", label: "Tiền mặt" },
                  { id: "TRANSFER", label: "Chuyển khoản" },
                  { id: "EXEMPT", label: "Miễn thu (0 đ)" },
                ] as const
              ).map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => {
                    setPaymentMethod(pm.id);
                    if (pm.id === "EXEMPT") setFeeAmount(0);
                    else if (feeAmount === 0)
                      setFeeAmount(student.suggestedFeeAmount || 300000);
                  }}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-bold transition ${
                    paymentMethod === pm.id
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {pm.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-700">
                Số tiền thu thực tế (VNĐ)
              </label>
              <button
                type="button"
                onClick={() => setFeeAmount(student.suggestedFeeAmount)}
                className="text-[11px] font-semibold text-indigo-600 hover:underline"
              >
                Đặt theo định mức hạng {student.displayHang} (
                {formatVnd(student.suggestedFeeAmount)})
              </button>
            </div>
            <input
              type="text"
              inputMode="numeric"
              disabled={paymentMethod === "EXEMPT"}
              value={(paymentMethod === "EXEMPT" ? 0 : feeAmount).toLocaleString(
                "vi-VN"
              )}
              onChange={(e) => {
                const n = Math.max(
                  0,
                  Math.round(Number(e.target.value.replace(/[^\d]/g, "")) || 0)
                );
                setFeeAmount(n);
              }}
              className="w-full px-3 py-2 text-base font-mono font-black text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Ghi chú Biên lai / Lý do điều chỉnh
            </label>
            <input
              type="text"
              placeholder="VD: Đã đóng qua GV, Học viên chuyển khoản VietQR..."
              value={billNote}
              onChange={(e) => setBillNote(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 gap-2 flex-wrap">
            {student.billCancelled ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => submitUpdate(false, false)}
                className="px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Khôi phục Bill
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => submitUpdate(false, true)}
                className="px-3 py-2 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-xs font-bold flex items-center gap-1.5"
              >
                <Ban className="w-3.5 h-3.5" />
                Hủy Biên lai này
              </button>
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={saving}
                onClick={() => submitUpdate(false, false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                Lưu
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitUpdate(true, false)}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                Lưu & In lại Bill
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

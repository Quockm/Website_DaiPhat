"use client";

import React, { useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, QrCode, CheckSquare, Square } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useReactToPrint } from "react-to-print";
import { YardCar, YardSite } from "@/actions/yard-practice/yard-resources.actions";

export default function YardCarQrPrintDialog({
  open,
  onOpenChange,
  cars,
  sites,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cars: YardCar[];
  sites: YardSite[];
}) {
  const [siteFilter, setSiteFilter] = useState<number>(0);
  const [excludedIds, setExcludedIds] = useState<number[]>([]);
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: "Tem_QR_Xe_Tap_San",
  });

  const filteredCars = useMemo(() => {
    return cars.filter((c) => c.is_active && (siteFilter === 0 || c.yard_site_id === siteFilter));
  }, [cars, siteFilter]);

  const selectedCars = useMemo(() => {
    const ex = new Set(excludedIds);
    return filteredCars.filter((c) => !ex.has(c.id));
  }, [filteredCars, excludedIds]);

  const toggleCar = (id: number) => {
    setExcludedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[92vh] grid grid-rows-[auto_auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3 flex-wrap">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100 shrink-0">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold text-slate-800">
                  In Tem Mã QR Dán Xe Tập Sân ({selectedCars.length} xe)
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  In trên giấy A4 và ép plastic dán lên taplo/kính từng xe. Giáo viên quét Camera hoặc Zalo để Check-in / Check-out.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <Button
            onClick={() => handlePrint()}
            disabled={selectedCars.length === 0}
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Printer className="w-4 h-4" />
            <span>In {selectedCars.length} tem QR (A4)</span>
          </Button>
        </div>

        {/* Bộ lọc chọn sân & chọn xe cần in */}
        <div className="px-6 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center gap-3">
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(Number(e.target.value))}
            className="h-9 border border-slate-300 rounded-lg px-3 text-xs font-semibold text-slate-800 bg-white"
          >
            <option value={0}>Tất cả sân tập ({cars.length} xe)</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.ten_san}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setExcludedIds([])}
              className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700"
            >
              Chọn tất cả
            </button>
            <button
              type="button"
              onClick={() => setExcludedIds(filteredCars.map((c) => c.id))}
              className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700"
            >
              Bỏ chọn tất cả
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-16 overflow-y-auto">
            {filteredCars.map((c) => {
              const checked = !excludedIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCar(c.id)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-xs font-medium transition-colors ${
                    checked
                      ? "bg-indigo-50 border-indigo-200 text-indigo-800"
                      : "bg-slate-50 border-slate-200 text-slate-400"
                  }`}
                >
                  {checked ? <CheckSquare className="w-3.5 h-3.5 text-indigo-600" /> : <Square className="w-3.5 h-3.5" />}
                  <span>{c.so_xe ? `Số ${c.so_xe}` : c.bien_so}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Vùng Preview & In A4 */}
        <div className="overflow-y-auto p-6 bg-slate-100">
          <div
            ref={printRef}
            className="bg-white p-6 mx-auto max-w-[210mm] grid grid-cols-1 sm:grid-cols-2 gap-5 print:p-4 print:gap-4"
          >
            {selectedCars.map((car) => {
              const scanUrl = `${origin}/s/car/${car.qr_code}`;
              return (
                <div
                  key={car.id}
                  className="border-2 border-slate-800 rounded-2xl p-5 flex flex-col items-center text-center gap-2.5 break-inside-avoid bg-white"
                >
                  <div className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                    {car.ten_san || "SÂN TẬP LÁI XE"}
                  </div>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    {car.so_xe && (
                      <span className="px-3 py-1 rounded-lg bg-slate-900 text-white text-lg font-extrabold tracking-tight">
                        XE SỐ {car.so_xe}
                      </span>
                    )}
                    <span className="px-3 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-base font-extrabold">
                      HẠNG {car.hang_xe}
                    </span>
                  </div>
                  <div className="text-xl font-black text-slate-900 tracking-wide">{car.bien_so}</div>
                  {car.ten_xe && (
                    <div className="text-xs font-bold text-indigo-700 -mt-1.5">{car.ten_xe}</div>
                  )}

                  <div className="p-3 bg-white border-2 border-slate-200 rounded-xl my-1">
                    {origin && <QRCodeSVG value={scanUrl} size={172} level="H" />}
                  </div>

                  <div className="text-xs font-mono font-bold text-slate-500">Mã xe: {car.qr_code.toUpperCase()}</div>
                  <div className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[11px] leading-relaxed text-slate-700 font-medium">
                    📱 <b>Quét mã QR bằng Zalo / Camera</b>:<br />
                    • Lần 1 khi nhận xe: <b>BẮT ĐẦU TẬP (CHECK-IN)</b>
                    <br />• Lần 2 khi trả xe: <b>KẾT THÚC TẬP (CHECK-OUT)</b>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

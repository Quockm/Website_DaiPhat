"use client";

import React from "react";
import QRCode from "qrcode";
import { QRCodeSVG } from "qrcode.react";
import type {
  GraduationCheckinStudentDto,
  GraduationFeeConfig,
  GraduationPaperWidth,
  GraduationPaymentMethod,
} from "@/lib/graduation-checkin-types";

export function formatVnd(amount: number | null | undefined): string {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return "0 đ";
  return `${Math.round(num).toLocaleString("vi-VN")} đ`;
}

export function formatPaymentMethodLabel(
  method: GraduationPaymentMethod | string | undefined
): string {
  const m = String(method || "CASH").toUpperCase();
  if (m === "TRANSFER") return "Chuyển khoản";
  if (m === "EXEMPT") return "Miễn thu";
  return "Tiền mặt";
}

export function buildGraduationBillQrValue(
  student: Pick<GraduationCheckinStudentDto, "examDateIso" | "cccd" | "stt">
): string {
  return `BILL-TN|${student.examDateIso}|${student.cccd}|${student.stt}`;
}

function crc16CcittUtf8(data: string): string {
  const bytes = new TextEncoder().encode(data);
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function emvTlv(tag: string, value: string): string {
  return `${tag}${String(value.length).padStart(2, "0")}${value}`;
}

function normalizeTransferAscii(raw: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "D")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

export function buildGraduationTransferNote(
  student: Pick<GraduationCheckinStudentDto, "stt" | "name">
): string {
  const cleanName = normalizeTransferAscii(student.name);
  return `TN STT ${student.stt} ${cleanName}`.trim().slice(0, 50);
}

export function buildVietQrPayload(params: {
  bankBin: string;
  accountNo: string;
  amount?: number;
  description?: string;
}): string {
  const cleanBin = String(params.bankBin || "").replace(/\D/g, "");
  const cleanAcc = String(params.accountNo || "").replace(/[^A-Za-z0-9]/g, "");
  if (!cleanBin || !cleanAcc) return "";

  const cleanAmount = Math.max(0, Math.round(Number(params.amount || 0)));
  const cleanDesc = normalizeTransferAscii(params.description || "").slice(0, 50);

  const receiverInfo = emvTlv("00", cleanBin) + emvTlv("01", cleanAcc);
  const merchantAccount =
    emvTlv("00", "A000000727") + emvTlv("01", receiverInfo) + emvTlv("02", "QRIBFTTA");

  let body =
    emvTlv("00", "01") +
    emvTlv("01", cleanAmount > 0 ? "12" : "11") +
    emvTlv("38", merchantAccount) +
    emvTlv("53", "704");

  if (cleanAmount > 0) {
    body += emvTlv("54", String(cleanAmount));
  }

  body += emvTlv("58", "VN");

  if (cleanDesc) {
    body += emvTlv("62", emvTlv("08", cleanDesc));
  }

  const withCrcTag = `${body}6304`;
  return `${withCrcTag}${crc16CcittUtf8(withCrcTag)}`;
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatMaskedCccdHtml(cccd: string): string {
  const clean = (cccd || "").trim();
  if (clean.length <= 4) return `<strong>${escapeHtml(clean)}</strong>`;
  const head = clean.slice(0, -4);
  const tail = clean.slice(-4);
  return `${escapeHtml(head)}<strong style="font-size:1.08em;text-decoration:underline;">${escapeHtml(tail)}</strong>`;
}

export function formatReceiptNowDmyHm24(d = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(d);
  const dd = parts.find((p) => p.type === "day")?.value || "01";
  const mm = parts.find((p) => p.type === "month")?.value || "01";
  const yyyy = parts.find((p) => p.type === "year")?.value || "2026";
  let hh = parts.find((p) => p.type === "hour")?.value || "00";
  if (hh === "24") hh = "00";
  const min = parts.find((p) => p.type === "minute")?.value || "00";
  return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
}

export async function printGraduationThermalReceipt(params: {
  student: GraduationCheckinStudentDto;
  feeConfig: GraduationFeeConfig;
  paperWidth?: GraduationPaperWidth;
  isReprint?: boolean;
  onAfterTrigger?: () => void;
}): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  const { student, feeConfig, isReprint = false, onAfterTrigger } = params;
  const widthMode: GraduationPaperWidth =
    params.paperWidth || feeConfig.paperWidth || "K80";
  const isK58 = widthMode === "K58";
  const pageMm = isK58 ? "58mm" : "80mm";
  const bodyMm = isK58 ? "52mm" : "72mm";

  const isTransferBill =
    student.paymentMethod === "TRANSFER" &&
    !student.billCancelled &&
    student.feeAmount > 0 &&
    Boolean(feeConfig.bankBin) &&
    Boolean(feeConfig.bankAccountNo);
  const transferNote = isTransferBill ? buildGraduationTransferNote(student) : "";
  const vietQrPayload = isTransferBill
    ? buildVietQrPayload({
        bankBin: feeConfig.bankBin,
        accountNo: feeConfig.bankAccountNo,
        amount: student.feeAmount,
        description: transferNote,
      })
    : "";
  let vietQrDataUrl = "";
  if (vietQrPayload) {
    try {
      vietQrDataUrl = await QRCode.toDataURL(vietQrPayload, {
        width: isK58 ? 118 : 142,
        margin: 1,
        errorCorrectionLevel: "M",
        color: { dark: "#000000", light: "#FFFFFF" },
      });
    } catch {
      vietQrDataUrl = "";
    }
  }

  const nowStr = formatReceiptNowDmyHm24(new Date());

  const amountStr = student.billCancelled
    ? "ĐÃ HỦY BIÊN LAI"
    : student.paymentMethod === "EXEMPT" || student.feeAmount === 0
      ? "0 VNĐ (MIỄN THU)"
      : `${Math.round(student.feeAmount).toLocaleString("vi-VN")} VNĐ`;

  const reprintBadgeHtml =
    isReprint || student.billPrintedCount > 1
      ? `<div class="reprint-tag">BẢN SAO IN LẠI (LẦN ${Math.max(2, student.billPrintedCount || 2)})</div>`
      : "";

  const retakeBadgeHtml =
    student.candidateType === "FAILED"
      ? `<span class="retake-pill">RỚT (MIỄN THU)</span>`
      : student.candidateType === "ABSENT"
        ? `<span class="retake-pill">VẮNG (THI LẠI)</span>`
        : `<span class="first-pill">HỒ SƠ MỚI</span>`;

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Bill TN - STT ${escapeHtml(student.stt)} - ${escapeHtml(student.name)}</title>
<style>
  @page {
    size: ${pageMm} auto;
    margin: 0mm;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  html, body {
    margin: 0;
    padding: 0;
    width: ${bodyMm};
    background: #ffffff;
    color: #000000;
    font-family: Arial, Helvetica, "Segoe UI", sans-serif;
    font-size: ${isK58 ? "10.5px" : "12px"};
    line-height: 1.32;
  }
  .receipt {
    width: ${bodyMm};
    padding: ${isK58 ? "2mm 1.5mm 4mm 1.5mm" : "2.5mm 2mm 5mm 2mm"};
    margin: 0 auto;
  }
  .center { text-align: center; }
  .org-name {
    font-size: ${isK58 ? "11px" : "12.5px"};
    font-weight: 800;
    letter-spacing: 0.3px;
    text-transform: uppercase;
  }
  .bill-title {
    font-size: ${isK58 ? "12.5px" : "14.5px"};
    font-weight: 900;
    margin-top: 2px;
    text-transform: uppercase;
  }
  .meta-line {
    font-size: ${isK58 ? "9.5px" : "10.5px"};
    margin-top: 2px;
  }
  .reprint-tag {
    display: inline-block;
    margin-top: 3px;
    padding: 1px 6px;
    border: 1px solid #000;
    font-size: 9.5px;
    font-weight: 800;
  }
  .dash {
    border-top: 1px dashed #000;
    margin: 5px 0;
  }
  .solid {
    border-top: 2px solid #000;
    margin: 5px 0;
  }
  .stt-hero {
    border: 2.2px solid #000;
    border-radius: 4px;
    padding: ${isK58 ? "4px 5px" : "5px 8px"};
    margin: 5px 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .stt-left {
    display: flex;
    align-items: baseline;
    gap: 5px;
  }
  .stt-label {
    font-size: ${isK58 ? "12px" : "14px"};
    font-weight: 900;
  }
  .stt-num {
    font-size: ${isK58 ? "27px" : "33px"};
    font-weight: 900;
    line-height: 1;
    letter-spacing: -0.5px;
  }
  .hang-right {
    text-align: right;
  }
  .hang-box {
    font-size: ${isK58 ? "14px" : "16.5px"};
    font-weight: 900;
    border: 1.5px solid #000;
    padding: 1px 6px;
    display: inline-block;
  }
  .retake-pill, .first-pill {
    display: block;
    font-size: 9px;
    font-weight: 800;
    margin-top: 2px;
    letter-spacing: 0.3px;
  }
  .info-row {
    display: flex;
    justify-content: space-between;
    gap: 4px;
    margin: 2.5px 0;
  }
  .info-label {
    font-weight: 700;
    white-space: nowrap;
  }
  .info-val {
    text-align: right;
    font-weight: 700;
    word-break: break-word;
  }
  .student-name {
    font-size: ${isK58 ? "12.5px" : "14px"};
    font-weight: 900;
    text-transform: uppercase;
    margin: 3px 0 2px 0;
  }
  .parallel-title {
    font-size: ${isK58 ? "9.5px" : "10.5px"};
    font-weight: 800;
    text-align: center;
    text-transform: uppercase;
    margin-bottom: 3px;
  }
  .parallel-grid {
    display: flex;
    gap: 4px;
    margin-bottom: 4px;
  }
  .parallel-box {
    flex: 1;
    border: 1.4px solid #000;
    padding: ${isK58 ? "3px 3px 12px 3px" : "4px 5px 15px 5px"};
    text-align: center;
  }
  .parallel-box-hdr {
    font-size: ${isK58 ? "9.5px" : "10.5px"};
    font-weight: 900;
  }
  .parallel-box-sub {
    font-size: 8.5px;
    margin-top: 1px;
  }
  .fee-box {
    border-top: 1.8px solid #000;
    border-bottom: 1.8px solid #000;
    padding: 4px 0;
    margin: 5px 0;
  }
  .fee-total-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: ${isK58 ? "12px" : "14px"};
    font-weight: 900;
  }
  .vietqr-box {
    border: 1.6px solid #000;
    border-radius: 4px;
    padding: ${isK58 ? "4px" : "5px 6px"};
    margin: 5px 0 2px 0;
    text-align: center;
  }
  .vietqr-title {
    font-size: ${isK58 ? "9.5px" : "10.5px"};
    font-weight: 900;
    text-transform: uppercase;
    margin-bottom: 3px;
  }
  .vietqr-box img {
    display: inline-block;
    width: ${isK58 ? "108px" : "132px"};
    height: ${isK58 ? "108px" : "132px"};
  }
  .vietqr-meta {
    font-size: ${isK58 ? "8.5px" : "9.5px"};
    line-height: 1.3;
    margin-top: 2px;
  }
</style>
</head>
<body>
  <div class="receipt">
    <div class="center">
      <div class="org-name">TRUNG TÂM GDNN ĐẠI PHÁT</div>
      <div class="bill-title">${escapeHtml(feeConfig.receiptTitle || "BIÊN LAI DỰ THI TỐT NGHIỆP")}</div>
      <div class="meta-line">Kỳ thi Ô tô: <strong>${escapeHtml(student.examDateDisplay)}</strong></div>
      <div class="meta-line">Số phiếu: <strong>${escapeHtml(student.billNo || "---")}</strong></div>
      ${reprintBadgeHtml}
    </div>

    <div class="stt-hero">
      <div class="stt-left">
        <span class="stt-label">STT</span>
        <span class="stt-num">${escapeHtml(student.stt)}</span>
      </div>
      <div class="hang-right">
        <span class="hang-box">HẠNG ${escapeHtml(student.displayHang)}</span>
        ${retakeBadgeHtml}
      </div>
    </div>

    <div class="student-name">${escapeHtml(student.name)}</div>
    <div class="info-row">
      <span class="info-label">Ngày sinh:</span>
      <span class="info-val">${escapeHtml(student.dob || "---")}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Số CCCD:</span>
      <span class="info-val">${formatMaskedCccdHtml(student.cccd)}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Khóa học:</span>
      <span class="info-val">${escapeHtml(student.maKhoa || student.tenKhoa || "---")}</span>
    </div>
    ${
      student.gv
        ? `<div class="info-row"><span class="info-label">Giáo viên:</span><span class="info-val">${escapeHtml(student.gv)}</span></div>`
        : ""
    }

    <div class="dash"></div>
    <div class="parallel-title">XÁC NHẬN THI SONG SONG (LUẬT / HÌNH)</div>
    <div class="parallel-grid">
      <div class="parallel-box">
        <div class="parallel-box-hdr">${student.luatChecked ? "[✓]" : "[  ]"} PHẦN LUẬT</div>
        <div class="parallel-box-sub">(Lý thuyết &amp; Mô phỏng)</div>
      </div>
      <div class="parallel-box">
        <div class="parallel-box-hdr">${student.hinhChecked ? "[✓]" : "[  ]"} PHẦN HÌNH</div>
        <div class="parallel-box-sub">(Sa hình &amp; Đường trường)</div>
      </div>
    </div>

    <div class="fee-box">
      <div class="fee-total-row">
        <span>THU NGÀY THI:</span>
        <span>${escapeHtml(amountStr)}</span>
      </div>
      <div class="info-row" style="margin-top:2px;font-size:10px;">
        <span>Hình thức: ${escapeHtml(formatPaymentMethodLabel(student.paymentMethod))}</span>
        <span>Thu ngân: ${escapeHtml(student.cashierBy || "Admin")}</span>
      </div>
      ${
        student.billNote
          ? `<div style="font-size:10px;margin-top:2px;">Ghi chú: <strong>${escapeHtml(student.billNote)}</strong></div>`
          : ""
      }
    </div>

    ${
      vietQrDataUrl
        ? `<div class="vietqr-box">
            <div class="vietqr-title">QUÉT QR CHUYỂN KHOẢN (VIETQR)</div>
            <img src="${vietQrDataUrl}" alt="VietQR ${escapeHtml(feeConfig.bankAccountNo)}" />
            <div class="vietqr-meta">
              <div style="font-weight:900;">${escapeHtml(feeConfig.bankAccountName)}</div>
              <div><strong>${escapeHtml(feeConfig.bankAccountNo)}</strong> • ${escapeHtml(feeConfig.bankName)}</div>
              <div>ND: <strong>${escapeHtml(transferNote)}</strong></div>
            </div>
          </div>`
        : ""
    }

    <div class="center" style="font-size:9.5px;font-weight:700;margin-top:2px;">STT ${escapeHtml(student.stt)} • ${escapeHtml(nowStr)}</div>
  </div>
</body>
</html>`;

  const prevFocused = document.activeElement as HTMLElement | null;

  let iframe = document.getElementById(
    "grad-thermal-receipt-iframe"
  ) as HTMLIFrameElement | null;
  if (!iframe) {
    iframe = document.createElement("iframe");
    iframe.id = "grad-thermal-receipt-iframe";
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.opacity = "0";
    iframe.style.pointerEvents = "none";
    document.body.appendChild(iframe);
  }

  const restoreFocus = () => {
    if (prevFocused && typeof prevFocused.focus === "function") {
      try {
        prevFocused.focus({ preventScroll: true });
      } catch {
        // ignore
      }
    }
  };

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc || !iframe.contentWindow) return;

  doc.open();
  doc.write(html);
  doc.close();

  const win = iframe.contentWindow;
  setTimeout(() => {
    try {
      win.print();
      onAfterTrigger?.();
    } finally {
      setTimeout(restoreFocus, 60);
    }
  }, 80);
}

interface GraduationThermalReceiptPreviewProps {
  student: GraduationCheckinStudentDto;
  feeConfig: GraduationFeeConfig;
  paperWidth?: GraduationPaperWidth;
  isReprint?: boolean;
}

export function GraduationThermalReceiptPreview({
  student,
  feeConfig,
  paperWidth,
  isReprint = false,
}: GraduationThermalReceiptPreviewProps) {
  const mode = paperWidth || feeConfig.paperWidth || "K80";
  const isK58 = mode === "K58";
  const cccdHead = student.cccd.length > 4 ? student.cccd.slice(0, -4) : "";
  const cccdTail =
    student.cccd.length > 4 ? student.cccd.slice(-4) : student.cccd;
  const showVietQr =
    student.paymentMethod === "TRANSFER" &&
    !student.billCancelled &&
    student.feeAmount > 0 &&
    Boolean(feeConfig.bankBin) &&
    Boolean(feeConfig.bankAccountNo);
  const transferNote = showVietQr ? buildGraduationTransferNote(student) : "";
  const vietQrPayload = showVietQr
    ? buildVietQrPayload({
        bankBin: feeConfig.bankBin,
        accountNo: feeConfig.bankAccountNo,
        amount: student.feeAmount,
        description: transferNote,
      })
    : "";

  return (
    <div
      className={`mx-auto w-full min-w-0 box-border bg-white text-black shadow-md border border-slate-300 rounded-sm select-none ${
        isK58 ? "max-w-[228px] p-3 text-[11px]" : "max-w-[296px] p-3.5 text-[12px]"
      }`}
    >
      {/* Răng cưa đầu tờ bill */}
      <div className="text-center border-b border-dashed border-slate-400 pb-2">
        <div className="font-extrabold tracking-wide text-[11px] uppercase text-slate-900">
          TRUNG TÂM GDNN ĐẠI PHÁT
        </div>
        <div className="font-black text-[13px] uppercase text-black mt-0.5">
          {feeConfig.receiptTitle || "BIÊN LAI DỰ THI TỐT NGHIỆP"}
        </div>
        <div className="text-[10.5px] text-slate-700 mt-0.5">
          Kỳ thi Ô tô:{" "}
          <span className="font-bold text-black">
            {student.examDateDisplay}
          </span>
        </div>
        <div className="text-[10px] font-mono text-slate-700">
          Số phiếu:{" "}
          <span className="font-bold text-black">
            {student.billNo || "(Chưa cấp)"}
          </span>
        </div>
        {(isReprint || student.billPrintedCount > 1) && (
          <div className="inline-block mt-1 px-1.5 py-0.5 border border-black text-[9.5px] font-extrabold uppercase">
            Bản sao (In lần {student.billPrintedCount})
          </div>
        )}
      </div>

      {/* Khung STT cực lớn & Hạng */}
      <div className="my-2 border-2 border-black rounded px-2.5 py-1.5 flex items-center justify-between bg-slate-50/60">
        <div className="flex items-baseline gap-1.5">
          <span className="text-xs font-black uppercase">STT</span>
          <span
            className={`font-black leading-none tracking-tight ${
              isK58 ? "text-2xl" : "text-3xl"
            }`}
          >
            {student.stt}
          </span>
        </div>
        <div className="text-right">
          <span className="inline-block border-[1.5px] border-black px-1.5 py-0.5 text-xs font-black uppercase">
            HẠNG {student.displayHang}
          </span>
          <div className="text-[9px] font-extrabold uppercase mt-0.5">
            {student.candidateType === "FAILED"
              ? "RỚT (MIỄN THU)"
              : student.candidateType === "ABSENT"
                ? "VẮNG (THI LẠI)"
                : "HỒ SƠ MỚI"}
          </div>
        </div>
      </div>

      {/* Thông tin học viên */}
      <div className="font-black text-[13px] uppercase text-black leading-snug">
        {student.name}
      </div>
      <div className="mt-1 space-y-0.5 text-[11px]">
        <div className="flex justify-between">
          <span className="font-semibold text-slate-700">Ngày sinh:</span>
          <span className="font-bold text-black">{student.dob || "---"}</span>
        </div>
        <div className="flex justify-between">
          <span className="font-semibold text-slate-700">Số CCCD:</span>
          <span className="font-mono font-semibold text-black">
            {cccdHead}
            <span className="font-black underline text-[12px]">{cccdTail}</span>
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="font-semibold text-slate-700 shrink-0">
            Khóa học:
          </span>
          <span className="font-bold text-black text-right truncate">
            {student.maKhoa || student.tenKhoa || "---"}
          </span>
        </div>
        {student.gv && (
          <div className="flex justify-between gap-2">
            <span className="font-semibold text-slate-700 shrink-0">
              Giáo viên:
            </span>
            <span className="font-bold text-black text-right truncate">
              {student.gv}
            </span>
          </div>
        )}
      </div>

      {/* 2 Ô ký xác nhận thi song song Luật & Hình */}
      <div className="my-2 pt-2 border-t border-dashed border-slate-500">
        <div className="text-[9.5px] font-extrabold text-center uppercase mb-1">
          Xác nhận thi song song (Luật / Hình)
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <div className="border border-black p-1.5 pb-3 text-center">
            <div className="text-[10px] font-black">
              {student.luatChecked ? "[✓]" : "[  ]"} PHẦN LUẬT
            </div>
            <div className="text-[8.5px] text-slate-600">Lý thuyết & MP</div>
          </div>
          <div className="border border-black p-1.5 pb-3 text-center">
            <div className="text-[10px] font-black">
              {student.hinhChecked ? "[✓]" : "[  ]"} PHẦN HÌNH
            </div>
            <div className="text-[8.5px] text-slate-600">Hình & Đường</div>
          </div>
        </div>
      </div>

      {/* Khối tính tiền ngày thi TN */}
      <div className="border-y-2 border-black py-1.5 my-2">
        <div className="flex items-baseline justify-between font-black text-[12.5px]">
          <span>THU NGÀY THI:</span>
          <span className={student.billCancelled ? "line-through text-red-700" : ""}>
            {student.billCancelled
              ? "ĐÃ HỦY BILL"
              : student.paymentMethod === "EXEMPT" || student.feeAmount === 0
                ? "0 đ (Miễn thu)"
                : formatVnd(student.feeAmount)}
          </span>
        </div>
        <div className="flex justify-between gap-2 text-[10px] text-slate-800 mt-0.5">
          <span className="shrink-0">HT: {formatPaymentMethodLabel(student.paymentMethod)}</span>
          <span className="truncate text-right">TN: {student.cashierBy || "---"}</span>
        </div>
        {student.billNote && (
          <div className="text-[10px] mt-0.5 font-semibold">
            Ghi chú: {student.billNote}
          </div>
        )}
      </div>

      {/* Mã VietQR chuyển khoản khi chọn Chuyển khoản */}
      {vietQrPayload && (
        <div className="mt-2 mb-1 border-2 border-black rounded p-2 flex flex-col items-center text-center bg-white">
          <div className="text-[9.5px] font-black uppercase tracking-wide mb-1">
            Quét QR Chuyển Khoản (VietQR)
          </div>
          <QRCodeSVG value={vietQrPayload} size={isK58 ? 96 : 116} level="M" />
          <div className="text-[9.5px] font-black uppercase mt-1 leading-tight">
            {feeConfig.bankAccountName}
          </div>
          <div className="text-[9.5px] font-mono font-bold text-black">
            {feeConfig.bankAccountNo} • {feeConfig.bankName}
          </div>
          <div className="text-[9px] text-slate-800 mt-0.5 break-all">
            ND: <span className="font-bold">{transferNote}</span>
          </div>
        </div>
      )}

      {/* Chân trang biên lai */}
      <div className="mt-0.5 text-[9.5px] font-semibold font-mono text-slate-700 text-center leading-tight">
        STT {student.stt} • {student.checkinTime || "Chưa quét"}
      </div>
    </div>
  );
}

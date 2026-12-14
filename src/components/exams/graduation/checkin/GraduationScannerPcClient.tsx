"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Expand,
  Eye,
  Keyboard,
  Minimize2,
  Printer,
  QrCode,
  ReceiptText,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  UserCheck,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import type {
  GraduationCheckinSnapshotDto,
  GraduationCheckinStudentDto,
  GraduationPaperWidth,
  GraduationParallelPart,
  GraduationPaymentMethod,
  GraduationScanCandidateDto,
  GraduationScanResponseDto,
} from "@/lib/graduation-checkin-types";
import {
  GraduationThermalReceiptPreview,
  buildGraduationTransferNote,
  buildVietQrPayload,
  formatPaymentMethodLabel,
  formatVnd,
  printGraduationThermalReceipt,
} from "./GraduationThermalReceipt";
import { GraduationFeeConfigModal } from "./GraduationFeeConfigModal";
import { GraduationBillEditModal } from "./GraduationBillEditModal";
import { GraduationRevenueLedgerModal } from "./GraduationRevenueLedgerModal";

function decodeHardwareKeyCode(e: KeyboardEvent): string | null {
  if (e.altKey || e.ctrlKey || e.metaKey) return null;
  const code = e.code || "";
  if (code.startsWith("Digit") && code.length === 6) {
    return code.slice(5);
  }
  if (code.startsWith("Numpad") && code.length === 7) {
    const d = code.slice(6);
    if (/^\d$/.test(d)) return d;
  }
  if (code === "Backslash" || code === "IntlBackslash") {
    return "|";
  }
  if (code === "Minus" || code === "NumpadSubtract") {
    return e.shiftKey ? "_" : "-";
  }
  if (code === "Slash" || code === "NumpadDivide") {
    return "/";
  }
  if (code === "Space") {
    return " ";
  }
  if (code.startsWith("Key") && code.length === 4) {
    const ch = code.slice(3);
    return e.shiftKey ? ch.toUpperCase() : ch.toLowerCase();
  }
  if (e.key === "|" || e.key === "\\") return "|";
  return null;
}

function pickBestScanPayload(inputRaw: string, hwRaw: string): string {
  const inp = (inputRaw || "").trim();
  const hw = (hwRaw || "").trim();
  if (!inp) return hw;
  if (!hw) return inp;

  if (inp.toUpperCase().startsWith("BILL-TN|")) return inp;

  const inpFirstSegDigits = (inp.split(/[|\\¦]/)[0] || "").replace(/\D/g, "");
  if (inpFirstSegDigits.length === 12 || /^0\d{11}/.test(inp)) {
    return inp;
  }
  if (/^\d{1,12}$/.test(inp)) {
    return inp;
  }

  const hwFirstSegDigits = (hw.split(/[|\\¦]/)[0] || "").replace(/\D/g, "");
  if (
    (hwFirstSegDigits.length === 12 || /^0\d{11}/.test(hw)) &&
    inpFirstSegDigits.length < 12
  ) {
    return hw;
  }

  return inp;
}

function getInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "HV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function normalizeSearch(str: string): string {
  return (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

interface GraduationScannerPcClientProps {
  initialSnapshot: GraduationCheckinSnapshotDto;
}

export function GraduationScannerPcClient({
  initialSnapshot,
}: GraduationScannerPcClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isFullscreen = searchParams?.get("fullscreen") === "1";

  const [snapshot, setSnapshot] =
    useState<GraduationCheckinSnapshotDto>(initialSnapshot);
  const [selectedExamDate, setSelectedExamDate] = useState<string>(
    initialSnapshot.activeExamDateIso || ""
  );

  // Cấu hình vận hành nhanh trên Máy Quét & In Bill
  const [autoPrintOnScan, setAutoPrintOnScan] = useState<boolean>(true);
  const [paperWidth, setPaperWidth] = useState<GraduationPaperWidth>(
    initialSnapshot.feeConfig?.paperWidth || "K80"
  );
  const [activePaymentMethod, setActivePaymentMethod] =
    useState<GraduationPaymentMethod>(
      initialSnapshot.feeConfig?.defaultPaymentMethod || "CASH"
    );
  const [customOverrideFee, setCustomOverrideFee] = useState<string>("");
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Ô quét Súng QR CCCD
  const [scanInput, setScanInput] = useState<string>("");
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [lastScanResult, setLastScanResult] =
    useState<GraduationScanResponseDto | null>(null);
  const [ambiguousCandidates, setAmbiguousCandidates] = useState<
    GraduationScanCandidateDto[]
  >([]);
  const [activeStudentCccd, setActiveStudentCccd] = useState<string>("");
  const [portraitFailedMap, setPortraitFailedMap] = useState<
    Record<string, boolean>
  >({});

  // Bảng bên phải (PC Split Table)
  const [rightTab, setRightTab] = useState<"RECENT_BILLS" | "ALL_ROSTER">(
    "RECENT_BILLS"
  );
  const [rosterSearch, setRosterSearch] = useState<string>("");

  // Modals
  const [openFeeModal, setOpenFeeModal] = useState<boolean>(false);
  const [openLedgerModal, setOpenLedgerModal] = useState<boolean>(false);
  const [openReceiptPreviewModal, setOpenReceiptPreviewModal] =
    useState<boolean>(false);
  const [editingBillStudent, setEditingBillStudent] =
    useState<GraduationCheckinStudentDto | null>(null);

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const hwBufferRef = useRef<string>("");
  const hwLastKeyTimeRef = useRef<number>(0);
  const autoSubmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const playFeedbackTone = useCallback(
    (type: "SUCCESS" | "DUPLICATE" | "ERROR") => {
      if (!soundEnabled || typeof window === "undefined") return;
      try {
        const AudioCtx =
          window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") ctx.resume();

        const beep = (freq: number, startOffset: number, duration: number) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type === "ERROR" ? "sawtooth" : "sine";
          osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
          gain.gain.setValueAtTime(0.14, ctx.currentTime + startOffset);
          gain.gain.exponentialRampToValueAtTime(
            0.001,
            ctx.currentTime + startOffset + duration
          );
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + startOffset);
          osc.stop(ctx.currentTime + startOffset + duration);
        };

        if (type === "SUCCESS") {
          beep(880, 0, 0.09);
          beep(1174, 0.1, 0.14);
        } else if (type === "DUPLICATE") {
          beep(587, 0, 0.12);
          beep(587, 0.15, 0.12);
        } else {
          beep(220, 0, 0.24);
        }
      } catch {
        // ignore audio errors
      }
    },
    [soundEnabled]
  );

  const fetchSnapshot = useCallback(
    async (targetDate?: string, showSpinner = false) => {
      const dateQuery = targetDate ?? selectedExamDate;
      if (showSpinner) setIsRefreshing(true);
      try {
        const qs = dateQuery
          ? `?examDate=${encodeURIComponent(dateQuery)}`
          : "";
        const res = await fetch(`/api/graduation/checkin${qs}`, {
          cache: "no-store",
        });
        const json: GraduationCheckinSnapshotDto = await res.json();
        if (res.ok && json.status === "success") {
          setSnapshot(json);
          if (json.activeExamDateIso && json.activeExamDateIso !== dateQuery) {
            setSelectedExamDate(json.activeExamDateIso);
          }
        }
      } catch {
        // ignore transient refresh failure
      } finally {
        if (showSpinner) setIsRefreshing(false);
      }
    },
    [selectedExamDate]
  );

  // Realtime SSE subscription
  useEffect(() => {
    const qs = selectedExamDate
      ? `?examDate=${encodeURIComponent(selectedExamDate)}`
      : "";
    const es = new EventSource(`/api/graduation/checkin/stream${qs}`);
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);
    es.addEventListener("checkin-update", () => {
      fetchSnapshot(selectedExamDate, false);
    });
    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [selectedExamDate, fetchSnapshot]);

  // Chọn học viên đang hiển thị trên thẻ lớn bên trái
  const activeStudent = useMemo<GraduationCheckinStudentDto | null>(() => {
    if (activeStudentCccd) {
      const found = snapshot.students.find(
        (s) => s.cccd === activeStudentCccd
      );
      if (found) return found;
    }
    if (lastScanResult?.student) {
      const found = snapshot.students.find(
        (s) => s.cccd === lastScanResult.student?.cccd
      );
      return found || lastScanResult.student;
    }
    // Mặc định hiện học viên vừa check-in gần nhất (nếu có)
    const checked = snapshot.students.filter((s) => s.checkedIn);
    if (checked.length > 0) {
      return [...checked].sort((a, b) =>
        (b.checkinTime || "").localeCompare(a.checkinTime || "")
      )[0];
    }
    return snapshot.students[0] || null;
  }, [activeStudentCccd, lastScanResult, snapshot.students]);

  const previewStudent = useMemo<GraduationCheckinStudentDto | null>(() => {
    if (!activeStudent) return null;
    if (activeStudent.checkedIn) return activeStudent;
    const overrideNum = customOverrideFee.trim()
      ? Math.max(
          0,
          Math.round(Number(customOverrideFee.replace(/[^\d]/g, "")) || 0)
        )
      : null;
    const feeAmount =
      activePaymentMethod === "EXEMPT"
        ? 0
        : overrideNum !== null
          ? overrideNum
          : activeStudent.suggestedFeeAmount;
    const effectiveMethod: GraduationPaymentMethod =
      feeAmount === 0 ? "EXEMPT" : activePaymentMethod;
    return {
      ...activeStudent,
      paymentMethod: effectiveMethod,
      feeAmount,
    };
  }, [activeStudent, activePaymentMethod, customOverrideFee]);

  const liveTransferQr = useMemo(() => {
    const target = previewStudent;
    if (
      !target ||
      target.paymentMethod !== "TRANSFER" ||
      target.billCancelled ||
      target.feeAmount <= 0 ||
      !snapshot.feeConfig.bankBin ||
      !snapshot.feeConfig.bankAccountNo
    ) {
      return null;
    }
    const note = buildGraduationTransferNote(target);
    const payload = buildVietQrPayload({
      bankBin: snapshot.feeConfig.bankBin,
      accountNo: snapshot.feeConfig.bankAccountNo,
      amount: target.feeAmount,
      description: note,
    });
    if (!payload) return null;
    return {
      payload,
      note,
      amount: target.feeAmount,
    };
  }, [previewStudent, snapshot.feeConfig]);

  const executeScanAndBill = useCallback(
    async (rawPayload: string) => {
      const cleaned = rawPayload.trim();
      if (!cleaned || isScanning) return;

      if (autoSubmitTimerRef.current) {
        clearTimeout(autoSubmitTimerRef.current);
        autoSubmitTimerRef.current = null;
      }

      setIsScanning(true);
      setAmbiguousCandidates([]);
      try {
        const overrideNum = customOverrideFee.trim()
          ? Math.max(
              0,
              Math.round(Number(customOverrideFee.replace(/[^\d]/g, "")) || 0)
            )
          : null;

        const res = await fetch("/api/graduation/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "scan_and_bill",
            examDate: snapshot.activeExamDateIso || selectedExamDate,
            rawInput: cleaned,
            paymentMethod: activePaymentMethod,
            overrideFeeAmount:
              activePaymentMethod === "EXEMPT" ? 0 : overrideNum,
          }),
        });
        const data: GraduationScanResponseDto = await res.json();
        setLastScanResult(data);

        if (data.outcome === "NEW_CHECKIN" && data.student) {
          playFeedbackTone("SUCCESS");
          setActiveStudentCccd(data.student.cccd);
          setCustomOverrideFee("");
          await fetchSnapshot(
            snapshot.activeExamDateIso || selectedExamDate,
            false
          );
          if (autoPrintOnScan && data.shouldAutoPrintBill) {
            await printGraduationThermalReceipt({
              student: data.student,
              feeConfig: snapshot.feeConfig,
              paperWidth,
              isReprint: false,
            });
          }
        } else if (data.outcome === "ALREADY_CHECKED_IN" && data.student) {
          playFeedbackTone("DUPLICATE");
          setActiveStudentCccd(data.student.cccd);
          await fetchSnapshot(
            snapshot.activeExamDateIso || selectedExamDate,
            false
          );
        } else if (data.outcome === "AMBIGUOUS" && data.candidates) {
          playFeedbackTone("DUPLICATE");
          setAmbiguousCandidates(data.candidates);
        } else {
          playFeedbackTone("ERROR");
        }
      } catch (err: any) {
        playFeedbackTone("ERROR");
        setLastScanResult({
          status: "error",
          outcome: "NOT_FOUND",
          message: err?.message || "Lỗi kết nối máy chủ khi quét CCCD.",
          shouldAutoPrintBill: false,
        });
      } finally {
        setScanInput("");
        hwBufferRef.current = "";
        setIsScanning(false);
        setTimeout(() => {
          scanInputRef.current?.focus({ preventScroll: true });
        }, 40);
      }
    },
    [
      isScanning,
      customOverrideFee,
      snapshot.activeExamDateIso,
      snapshot.feeConfig,
      selectedExamDate,
      activePaymentMethod,
      playFeedbackTone,
      fetchSnapshot,
      autoPrintOnScan,
      paperWidth,
    ]
  );

  const handleReprintStudent = useCallback(
    async (student: GraduationCheckinStudentDto) => {
      try {
        await fetch("/api/graduation/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "reprint_bill",
            examDate: student.examDateIso,
            cccd: student.cccd,
          }),
        });
      } catch {
        // ignore reprint log failure
      }
      await printGraduationThermalReceipt({
        student: {
          ...student,
          billPrintedCount: Math.max(2, (student.billPrintedCount || 1) + 1),
        },
        feeConfig: snapshot.feeConfig,
        paperWidth,
        isReprint: true,
      });
      fetchSnapshot(selectedExamDate, false);
    },
    [snapshot.feeConfig, paperWidth, fetchSnapshot, selectedExamDate]
  );

  const handleToggleParallel = useCallback(
    async (
      student: GraduationCheckinStudentDto,
      part: GraduationParallelPart
    ) => {
      const nextChecked =
        part === "LUAT" ? !student.luatChecked : !student.hinhChecked;
      try {
        await fetch("/api/graduation/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "toggle_parallel",
            examDate: student.examDateIso,
            cccd: student.cccd,
            part,
            checked: nextChecked,
          }),
        });
        fetchSnapshot(selectedExamDate, false);
      } catch {
        // ignore
      }
    },
    [fetchSnapshot, selectedExamDate]
  );

  // Lắng nghe phím tắt Desktop PC ([F4] In lại Bill, [F2] Sửa Bill, [Esc] Focus ô quét) & thu phím cứng Súng QR
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (openReceiptPreviewModal) {
        if (e.key === "Escape") {
          e.preventDefault();
          setOpenReceiptPreviewModal(false);
          scanInputRef.current?.focus({ preventScroll: true });
        }
        return;
      }
      if (openFeeModal || openLedgerModal || editingBillStudent) return;

      if (e.key === "F4") {
        e.preventDefault();
        if (activeStudent && activeStudent.checkedIn) {
          handleReprintStudent(activeStudent);
        }
        return;
      }
      if (e.key === "F2") {
        e.preventDefault();
        if (activeStudent && activeStudent.checkedIn) {
          setEditingBillStudent(activeStudent);
        }
        return;
      }
      if (e.key === "Escape") {
        setAmbiguousCandidates([]);
        setScanInput("");
        hwBufferRef.current = "";
        scanInputRef.current?.focus({ preventScroll: true });
        return;
      }

      const target = e.target as HTMLElement | null;
      const isOtherInput =
        target &&
        target !== scanInputRef.current &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (isOtherInput) return;

      // Tự động kéo focus về ô quét QR nếu nhân viên lỡ click ra ngoài vùng trống trên PC
      if (
        document.activeElement !== scanInputRef.current &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.length === 1
      ) {
        scanInputRef.current?.focus({ preventScroll: true });
      }

      const now = Date.now();
      if (now - hwLastKeyTimeRef.current > 1800) {
        hwBufferRef.current = "";
      }
      hwLastKeyTimeRef.current = now;

      const decoded = decodeHardwareKeyCode(e);
      if (decoded) {
        hwBufferRef.current += decoded;
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    openFeeModal,
    openLedgerModal,
    openReceiptPreviewModal,
    editingBillStudent,
    activeStudent,
    handleReprintStudent,
  ]);

  // Tự động submit khi súng QR bắn xong chuỗi QR CCCD có dấu '|' hoặc 12 số mà không gửi phím Enter
  const handleScanInputChange = (val: string) => {
    setScanInput(val);
    if (autoSubmitTimerRef.current) {
      clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = null;
    }

    const combined = pickBestScanPayload(val, hwBufferRef.current);
    const looksLikeFullQr =
      combined.includes("|") ||
      combined.includes("\\") ||
      /^0\d{11}$/.test(combined.trim()) ||
      combined.toUpperCase().startsWith("BILL-TN|");

    if (looksLikeFullQr && combined.length >= 12) {
      autoSubmitTimerRef.current = setTimeout(() => {
        const finalPayload = pickBestScanPayload(val, hwBufferRef.current);
        if (finalPayload.trim()) {
          executeScanAndBill(finalPayload);
        }
      }, 480);
    }
  };

  const recentBilledList = useMemo(() => {
    return snapshot.students
      .filter((s) => s.checkedIn)
      .sort((a, b) =>
        (b.checkinTime || "").localeCompare(a.checkinTime || "")
      );
  }, [snapshot.students]);

  const filteredRoster = useMemo(() => {
    const base =
      rightTab === "RECENT_BILLS" ? recentBilledList : snapshot.students;
    const q = normalizeSearch(rosterSearch);
    if (!q) return base;
    return base.filter((s) => {
      if (String(s.stt) === q || s.sttPadded === q) return true;
      return (
        normalizeSearch(s.name).includes(q) ||
        s.cccd.includes(q) ||
        normalizeSearch(s.maKhoa).includes(q) ||
        normalizeSearch(s.gv).includes(q) ||
        normalizeSearch(s.billNo).includes(q)
      );
    });
  }, [rightTab, recentBilledList, snapshot.students, rosterSearch]);

  const handleExamDateChange = (nextIso: string) => {
    setSelectedExamDate(nextIso);
    setActiveStudentCccd("");
    setLastScanResult(null);
    setAmbiguousCandidates([]);
    const params = new URLSearchParams(searchParams?.toString() || "");
    if (nextIso) params.set("examDate", nextIso);
    else params.delete("examDate");
    router.replace(`${pathname}?${params.toString()}`);
    fetchSnapshot(nextIso, true);
  };

  const toggleFullscreen = () => {
    const params = new URLSearchParams(searchParams?.toString() || "");
    if (isFullscreen) params.delete("fullscreen");
    else params.set("fullscreen", "1");
    router.replace(`${pathname}?${params.toString()}`);
  };

  return (
    <div
      className={`flex flex-col bg-slate-100 text-slate-900 ${
        isFullscreen ? "min-h-screen p-3" : "min-h-[calc(100vh-64px)] p-3.5"
      } gap-3`}
    >
      {/* 1. THANH ĐIỀU KHIỂN DESKTOP PC (MÁY QUÉT CCCD & IN BIÊN LAI NHIỆT) */}
      <div className="bg-slate-900 text-white rounded-xl px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
              <Printer className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-black tracking-tight">
                  MÁY QUÉT CCCD & IN BILL TỐT NGHIỆP
                </h1>
                <span className="px-2 py-0.5 rounded bg-indigo-500/30 border border-indigo-400/40 text-[10px] font-extrabold uppercase text-indigo-200">
                  Ô tô Đại Phát
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${
                    sseConnected
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  }`}
                >
                  <Wifi className="w-3 h-3" />
                  {sseConnected ? "SQL REALTIME" : "Đang kết nối..."}
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                Quét QR CCCD &rarr; Cấp STT &amp; Xuất Bill thu phí tức thời
                &rarr; Thi song song Luật &amp; Hình
              </p>
            </div>
          </div>

          {/* Chọn Kỳ thi TN Ô tô Đại Phát */}
          <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5">
            <span className="text-[11px] font-bold text-slate-300">
              Kỳ thi TN:
            </span>
            <select
              value={selectedExamDate}
              onChange={(e) => handleExamDateChange(e.target.value)}
              className="bg-transparent text-xs font-extrabold text-white focus:outline-none cursor-pointer"
            >
              {snapshot.examDateOptions.length === 0 ? (
                <option value="" className="text-slate-900">
                  Chưa có kỳ thi TN Ô tô Đại Phát
                </option>
              ) : (
                snapshot.examDateOptions.map((opt) => (
                  <option
                    key={opt.isoDate}
                    value={opt.isoDate}
                    className="text-slate-900"
                  >
                    {opt.displayDate} ({opt.checkedInCount}/{opt.studentCount}{" "}
                    HV)
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={() => fetchSnapshot(selectedExamDate, true)}
              className="p-1 rounded hover:bg-slate-700 text-slate-300 hover:text-white"
              title="Làm mới dữ liệu"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>

        {/* KPI Thu ngân & Điều hướng nhanh */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-3 bg-slate-800/90 border border-slate-700 rounded-lg px-3 py-1.5 text-xs">
            <div>
              <span className="text-slate-400">Đã đến: </span>
              <span className="font-black text-white">
                {snapshot.stats.checkedInCount}/{snapshot.stats.totalStudents}
              </span>
            </div>
            <div className="h-3.5 w-px bg-slate-700" />
            <div>
              <span className="text-slate-400">Tổng thu Bill: </span>
              <span className="font-black text-emerald-400 font-mono">
                {formatVnd(snapshot.stats.totalRevenue)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpenLedgerModal(true)}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
          >
            <ReceiptText className="w-3.5 h-3.5" />
            Sổ Thu Tiền ({snapshot.stats.activeBillsCount})
          </button>

          <button
            type="button"
            onClick={() => setOpenFeeModal(true)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Settings2 className="w-3.5 h-3.5 text-indigo-300" />
            Đơn giá & Khổ Bill
          </button>

          <Link
            href={`/exams/graduation/checkin/roster${
              selectedExamDate
                ? `?examDate=${encodeURIComponent(selectedExamDate)}`
                : ""
            }`}
            className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Danh sách thi TN
          </Link>

          <Link
            href={`/exams/graduation/checkin${
              selectedExamDate
                ? `?examDate=${encodeURIComponent(selectedExamDate)}`
                : ""
            }`}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            Máy Duyệt Hồ Sơ
          </Link>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
            title={soundEnabled ? "Đang bật âm báo quét" : "Đang tắt âm báo"}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
            title={
              isFullscreen
                ? "Thoát toàn màn hình PC"
                : "Mở rộng toàn màn hình PC"
            }
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Expand className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* 2. BỐ CỤC CHIA ĐÔI MÀN HÌNH MÁY TÍNH (7/12 TRÁI: SÚNG QR + HỒ SƠ + BILL • 5/12 PHẢI: DANH SÁCH BILL & KỲ THI) */}
      <div className="grid grid-cols-12 gap-3 flex-1 min-h-0">
        {/* CỘT TRÁI (7/12): Ô QUÉT SÚNG QR + THẺ HỌC VIÊN + LIVE THERMAL BILL PREVIEW */}
        <div className="col-span-12 xl:col-span-7 flex flex-col gap-3 min-w-0">
          {/* Thanh cấu hình Bill nhanh & Ô hút mã Súng QR */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 space-y-3">
            {/* Dòng tùy chọn thu phí trước khi quét */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-bold text-slate-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                  <input
                    type="checkbox"
                    checked={autoPrintOnScan}
                    onChange={(e) => setAutoPrintOnScan(e.target.checked)}
                    className="rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  Tự động in Bill ngay khi quét CCCD
                </label>

                <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
                  {(["K80", "K58"] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setPaperWidth(w)}
                      className={`px-2.5 py-1 font-bold transition ${
                        paperWidth === w
                          ? "bg-slate-900 text-white"
                          : "bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-semibold text-slate-500">
                  Thu mặc định:
                </span>
                {(
                  [
                    { id: "CASH", label: "Tiền mặt" },
                    { id: "TRANSFER", label: "Chuyển khoản" },
                    { id: "EXEMPT", label: "Miễn thu" },
                  ] as const
                ).map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setActivePaymentMethod(pm.id)}
                    className={`px-2.5 py-1 rounded-md border font-bold transition ${
                      activePaymentMethod === pm.id
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {pm.label}
                  </button>
                ))}

                <input
                  type="text"
                  inputMode="numeric"
                  disabled={activePaymentMethod === "EXEMPT"}
                  value={customOverrideFee}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^\d]/g, "");
                    setCustomOverrideFee(
                      raw ? Number(raw).toLocaleString("vi-VN") : ""
                    );
                  }}
                  placeholder="Giá theo hạng"
                  title="Nhập số tiền khác nếu muốn ghi đè đơn giá chuẩn của lần quét kế tiếp"
                  className="w-28 px-2 py-1 text-right font-mono font-bold border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                />
              </div>
            </div>

            {/* Ô nhập Súng quét QR CCCD */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const best = pickBestScanPayload(
                  scanInput,
                  hwBufferRef.current
                );
                executeScanAndBill(best);
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <QrCode className="w-5 h-5 text-indigo-600 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={scanInputRef}
                  type="text"
                  autoFocus
                  value={scanInput}
                  onChange={(e) => handleScanInputChange(e.target.value)}
                  placeholder="Bắn Súng QR CCCD học viên vào đây (hoặc gõ STT / 12 số CCCD / 4 số cuối + Enter)..."
                  className="w-full pl-10 pr-9 py-2.5 text-sm font-bold bg-indigo-50/40 border-2 border-indigo-500 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
                />
                {scanInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setScanInput("");
                      hwBufferRef.current = "";
                      scanInputRef.current?.focus();
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={isScanning || !scanInput.trim()}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-extrabold whitespace-nowrap shadow-xs"
              >
                {isScanning ? "Đang xử lý..." : "Check-in & Xuất Bill"}
              </button>
            </form>

            {/* Thông báo kết quả quét gần nhất */}
            {lastScanResult && (
              <div
                className={`px-3.5 py-2 rounded-lg border text-xs font-bold flex items-center justify-between gap-2 ${
                  lastScanResult.outcome === "NEW_CHECKIN"
                    ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                    : lastScanResult.outcome === "ALREADY_CHECKED_IN"
                      ? "bg-amber-50 border-amber-300 text-amber-900"
                      : lastScanResult.outcome === "AMBIGUOUS"
                        ? "bg-sky-50 border-sky-300 text-sky-900"
                        : "bg-red-50 border-red-300 text-red-800"
                }`}
              >
                <div className="flex items-center gap-2">
                  {lastScanResult.outcome === "NEW_CHECKIN" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{lastScanResult.message}</span>
                </div>
                {lastScanResult.outcome === "ALREADY_CHECKED_IN" &&
                  lastScanResult.student && (
                    <button
                      type="button"
                      onClick={() =>
                        handleReprintStudent(lastScanResult.student!)
                      }
                      className="px-2.5 py-1 rounded bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-extrabold shrink-0 inline-flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" />
                      In lại Bill (Bản sao)
                    </button>
                  )}
              </div>
            )}

            {/* Chọn ứng viên khi gõ 4 số cuối CCCD bị trùng */}
            {ambiguousCandidates.length > 0 && (
              <div className="rounded-lg border border-sky-300 bg-sky-50/70 p-2.5 space-y-1.5">
                <div className="text-xs font-extrabold text-sky-900">
                  Có {ambiguousCandidates.length} học viên trùng mã dò – Click
                  chọn đúng học viên để xuất Bill:
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                  {ambiguousCandidates.map((cand) => (
                    <button
                      key={cand.cccd}
                      type="button"
                      onClick={() => executeScanAndBill(cand.cccd)}
                      className="text-left px-3 py-2 rounded-lg bg-white hover:bg-indigo-50 border border-sky-200 flex items-center justify-between gap-2 text-xs transition"
                    >
                      <div>
                        <div className="font-extrabold text-slate-900">
                          STT {cand.stt} • {cand.name}
                        </div>
                        <div className="text-[11px] text-slate-600 font-mono">
                          CCCD: {cand.cccd} • {cand.dob} • Khóa {cand.maKhoa}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded font-bold bg-indigo-100 text-indigo-800">
                        {cand.hang}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* KHỐI CHI TIẾT HỌC VIÊN VỪA QUÉT */}
          {activeStudent ? (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 flex-1 min-w-0 flex flex-col justify-between gap-3">
              <div className="space-y-3">
                {/* Dải STT nổi bật khớp đầu Biên bản TN + nút Preview Bill */}
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0">
                      <div className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-center min-w-[84px] shadow-xs">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                          STT HỒ SƠ
                        </div>
                        <div className="text-3xl font-black font-mono leading-none mt-0.5 text-amber-300">
                          {activeStudent.stt}
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-md bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-black">
                            HẠNG {activeStudent.displayHang}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                              activeStudent.candidateType === "FAILED"
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : activeStudent.candidateType === "ABSENT"
                                  ? "bg-amber-100 text-amber-900 border-amber-300"
                                  : "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            {activeStudent.candidateType === "FAILED"
                              ? "Rớt • Không thu tiền"
                              : activeStudent.candidateType === "ABSENT"
                                ? "Vắng • Thu như mới"
                                : "Hồ sơ mới"}
                          </span>
                          {activeStudent.checkedIn ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-extrabold">
                              ✓ Đã xuất Bill ({activeStudent.checkinTime})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-bold">
                              Chưa quét Check-in
                            </span>
                          )}
                        </div>
                        <h2 className="text-lg font-black text-slate-900 uppercase mt-1 leading-snug">
                          {activeStudent.name}
                        </h2>
                      </div>
                    </div>

                  <button
                    type="button"
                    onClick={() => setOpenReceiptPreviewModal(true)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 shadow-2xs transition cursor-pointer"
                    title="Xem trước mẫu biên lai nhiệt"
                  >
                    <Eye className="w-3.5 h-3.5 text-indigo-600" />
                    Xem mẫu Bill ({paperWidth})
                  </button>
                  </div>

                  {/* Khối Ảnh 3x4 & Thông tin chi tiết */}
                  <div className="flex gap-3.5 items-start bg-slate-50 rounded-xl p-3 border border-slate-200/80">
                    <div className="w-24 h-32 rounded-lg overflow-hidden border-2 border-white shadow-sm bg-slate-200 shrink-0 flex items-center justify-center">
                      {activeStudent.photoUrl &&
                      !portraitFailedMap[activeStudent.cccd] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={activeStudent.photoUrl}
                          alt={activeStudent.name}
                          onError={() =>
                            setPortraitFailedMap((p) => ({
                              ...p,
                              [activeStudent.cccd]: true,
                            }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-center p-2">
                          <div className="text-xl font-black text-slate-500">
                            {getInitials(activeStudent.name)}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Chưa có ảnh 3x4
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                      <div>
                        <span className="text-slate-500">Ngày sinh:</span>
                        <div className="font-bold text-slate-900">
                          {activeStudent.dob || "---"}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Số CCCD:</span>
                        <div className="font-mono font-bold text-slate-900">
                          {activeStudent.cccd}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Khóa đào tạo:</span>
                        <div className="font-bold text-indigo-800">
                          {activeStudent.maKhoa ||
                            activeStudent.tenKhoa ||
                            "---"}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Giáo viên:</span>
                        <div className="font-bold text-slate-900 truncate">
                          {activeStudent.gv || "---"}
                        </div>
                      </div>
                      <div className="col-span-2 pt-1 border-t border-slate-200 flex items-center justify-between">
                        <span className="text-slate-500">Thu ngày thi TN:</span>
                        <span className="text-sm font-black font-mono text-emerald-700">
                          {activeStudent.checkedIn
                            ? activeStudent.billCancelled
                              ? "ĐÃ HỦY BILL"
                              : `${formatVnd(activeStudent.feeAmount)} (${formatPaymentMethodLabel(
                                  activeStudent.paymentMethod
                                )})`
                            : `Định mức: ${formatVnd(
                                activeStudent.suggestedFeeAmount
                              )}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 4 Điều kiện hồ sơ Tốt nghiệp */}
                  <div>
                    <div className="text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                      Hồ sơ điều kiện dự thi Tốt nghiệp Ô tô
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                      {[
                        { label: "5 PDF LT", ok: activeStudent.has5PdfLt },
                        { label: "File DAT", ok: activeStudent.hasFileDat },
                        { label: "Mô phỏng", ok: activeStudent.hasFileMp },
                        { label: "Xăng dầu", ok: activeStudent.hasXangDau },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className={`px-2 py-1.5 rounded-lg border font-bold text-center ${
                            item.ok
                              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                              : "bg-amber-50 border-amber-200 text-amber-800"
                          }`}
                        >
                          {item.ok ? "✓ " : "! "}
                          {item.label}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Đánh dấu nhanh Thi song song Luật & Hình (Không khóa thứ tự) */}
                  <div>
                    <div className="text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                      Tiến độ Thi song song (Có thể thi Hình trước hoặc Luật
                      trước)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleParallel(activeStudent, "LUAT")
                        }
                        className={`px-3 py-2 rounded-lg border text-xs font-extrabold flex items-center justify-between transition ${
                          activeStudent.luatChecked
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <span>
                          {activeStudent.luatChecked ? "✓ " : "○ "}PHẦN LUẬT &
                          MP
                        </span>
                        <span className="text-[10px] font-mono opacity-85">
                          {activeStudent.luatTime || "Bấm ghi nhận"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleToggleParallel(activeStudent, "HINH")
                        }
                        className={`px-3 py-2 rounded-lg border text-xs font-extrabold flex items-center justify-between transition ${
                          activeStudent.hinhChecked
                            ? "bg-teal-600 text-white border-teal-600"
                            : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <span>
                          {activeStudent.hinhChecked ? "✓ " : "○ "}PHẦN HÌNH &
                          ĐƯỜNG
                        </span>
                        <span className="text-[10px] font-mono opacity-85">
                          {activeStudent.hinhTime || "Bấm ghi nhận"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Hiển thị nhanh QR Chuyển khoản (VietQR) ngay trên màn hình khi chọn Chuyển khoản */}
                  {liveTransferQr && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 flex items-center gap-3.5">
                      <div className="p-2 bg-white rounded-lg border border-indigo-200 shadow-2xs shrink-0">
                        <QRCodeSVG
                          value={liveTransferQr.payload}
                          size={104}
                          level="M"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1 text-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-indigo-950 uppercase">
                            QR Chuyển Khoản (VietQR)
                          </span>
                          <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold">
                            Tự điền tiền &amp; nội dung
                          </span>
                        </div>
                        <div className="font-bold text-slate-900">
                          {snapshot.feeConfig.bankAccountName} •{" "}
                          <span className="font-mono">
                            {snapshot.feeConfig.bankAccountNo}
                          </span>{" "}
                          ({snapshot.feeConfig.bankName})
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
                          <span>
                            Số tiền:{" "}
                            <strong className="text-emerald-700 font-mono">
                              {formatVnd(liveTransferQr.amount)}
                            </strong>
                          </span>
                          <span className="truncate">
                            Nội dung CK:{" "}
                            <strong className="font-mono text-indigo-900">
                              {liveTransferQr.note}
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Thanh phím tắt thao tác nhanh trên Máy tính */}
                <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  {activeStudent.checkedIn ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleReprintStudent(activeStudent)}
                        className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs"
                      >
                        <Printer className="w-3.5 h-3.5 text-emerald-400" />
                        [F4] In lại Bill nhiệt
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingBillStudent(activeStudent)}
                        className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                        [F2] Sửa tiền / Đổi TT / Hủy Bill
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => executeScanAndBill(activeStudent.cccd)}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs"
                    >
                      <UserCheck className="w-4 h-4" />
                      Check-in & Xuất Bill cho STT {activeStudent.stt}
                    </button>
                  )}

                  <div className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                    <Keyboard className="w-3.5 h-3.5" />
                    Phím tắt PC: <strong>F4</strong> In lại •{" "}
                    <strong>F2</strong> Sửa Bill • <strong>Esc</strong> Ô quét
                  </div>
                </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 flex-1 flex flex-col items-center justify-center">
              <QrCode className="w-10 h-10 text-slate-300 mb-2" />
              <div className="text-sm font-bold text-slate-700">
                Chưa có danh sách học viên Ô tô Đại Phát trong kỳ thi này
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Hãy gán Ngày thi TN cho học viên Ô tô Đại Phát ở bước Danh sách
                dự thi trước khi bắt đầu quét Check-in.
              </p>
            </div>
          )}
        </div>

        {/* CỘT PHẢI (5/12): BẢNG MÁY TÍNH MẬT ĐỘ CAO (VỪA XUẤT BILL / TOÀN BỘ DANH SÁCH STT 1..N) */}
        <div className="col-span-12 xl:col-span-5 min-w-0 bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col overflow-hidden max-h-[calc(100vh-145px)]">
          <div className="px-3.5 pt-2.5 pb-2 border-b border-slate-200 space-y-2 bg-slate-50/70">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRightTab("RECENT_BILLS")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                    rightTab === "RECENT_BILLS"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  Vừa Xuất Bill ({recentBilledList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab("ALL_ROSTER")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                    rightTab === "ALL_ROSTER"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  Danh sách STT 1..{snapshot.students.length}
                </button>
              </div>

              <span className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Chỉ HV Ô tô Đại Phát
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Tìm nhanh theo STT, Họ tên, CCCD, Khóa (cho HV quên mang CCCD)..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {rosterSearch && (
                <button
                  type="button"
                  onClick={() => setRosterSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="overflow-y-auto flex-1">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 border-b border-slate-200">
                <tr>
                  <th className="px-2.5 py-2 text-center w-13">STT</th>
                  <th className="px-2.5 py-2 text-left">Học viên & Khóa</th>
                  <th className="px-2.5 py-2 text-right">Bill / Phí</th>
                  <th className="px-2.5 py-2 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRoster.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      {rightTab === "RECENT_BILLS"
                        ? "Chưa có học viên nào quét CCCD trong kỳ thi này."
                        : "Không tìm thấy học viên khớp từ khóa."}
                    </td>
                  </tr>
                ) : (
                  filteredRoster.map((st) => {
                    const isSelected = activeStudent?.cccd === st.cccd;
                    return (
                      <tr
                        key={st.cccd}
                        onClick={() => setActiveStudentCccd(st.cccd)}
                        className={`cursor-pointer transition ${
                          isSelected
                            ? "bg-indigo-50/90"
                            : "hover:bg-slate-50/90"
                        }`}
                      >
                        <td className="px-2.5 py-2 text-center">
                          <span
                            className={`inline-flex items-center justify-center min-w-[34px] px-1.5 py-0.5 rounded font-mono font-black text-sm ${
                              st.checkedIn
                                ? "bg-slate-900 text-amber-300"
                                : "bg-slate-100 text-slate-700 border border-slate-300"
                            }`}
                          >
                            {st.stt}
                          </span>
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-extrabold text-slate-900 leading-tight">
                            {st.name}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            <span className="font-bold text-indigo-700">
                              {st.displayHang}
                            </span>{" "}
                            • {st.maKhoa || "---"} •{" "}
                            <span className="font-mono">
                              ...{st.cccd.slice(-4)}
                            </span>
                          </div>
                        </td>
                        <td className="px-2.5 py-2 text-right">
                          {st.checkedIn ? (
                            <>
                              <div
                                className={`font-mono font-extrabold ${
                                  st.billCancelled
                                    ? "text-red-600 line-through"
                                    : "text-emerald-700"
                                }`}
                              >
                                {st.billCancelled
                                  ? "Đã hủy"
                                  : formatVnd(st.feeAmount)}
                              </div>
                              <div className="text-[10.5px] text-slate-500">
                                {st.checkinTime} •{" "}
                                {formatPaymentMethodLabel(st.paymentMethod)}
                              </div>
                            </>
                          ) : (
                            <span className="text-[11px] text-slate-400 font-mono">
                              {st.suggestedFeeAmount === 0
                                ? "0 đ (Rớt)"
                                : formatVnd(st.suggestedFeeAmount)}
                            </span>
                          )}
                        </td>
                        <td
                          className="px-2.5 py-2 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {st.checkedIn ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleReprintStudent(st)}
                                className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold inline-flex items-center gap-1"
                                title="In lại tờ Bill"
                              >
                                <Printer className="w-3 h-3" />
                                In
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingBillStudent(st)}
                                className="p-1 rounded border border-slate-200 hover:bg-indigo-50 text-indigo-700"
                                title="Sửa Bill"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => executeScanAndBill(st.cccd)}
                              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                            >
                              Xuất Bill
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* MODALS */}
      {openReceiptPreviewModal && activeStudent && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => {
            setOpenReceiptPreviewModal(false);
            scanInputRef.current?.focus({ preventScroll: true });
          }}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
              <div className="min-w-0">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <Printer className="w-4 h-4 text-indigo-600 shrink-0" />
                  Xem trước Mẫu Biên Lai Nhiệt
                </h3>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  STT {activeStudent.stt} • {activeStudent.name}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden bg-white">
                  {(["K80", "K58"] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setPaperWidth(w)}
                      className={`px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                        paperWidth === w
                          ? "bg-slate-900 text-white"
                          : "bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpenReceiptPreviewModal(false);
                    scanInputRef.current?.focus({ preventScroll: true });
                  }}
                  className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="bg-slate-100 p-5 overflow-y-auto flex justify-center">
              <GraduationThermalReceiptPreview
                student={previewStudent || activeStudent}
                feeConfig={snapshot.feeConfig}
                paperWidth={paperWidth}
              />
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-white flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setOpenReceiptPreviewModal(false);
                  scanInputRef.current?.focus({ preventScroll: true });
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Đóng (Esc)
              </button>
              {activeStudent.checkedIn ? (
                <button
                  type="button"
                  onClick={() => handleReprintStudent(activeStudent)}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-emerald-400" />
                  In lại Bill nhiệt
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setOpenReceiptPreviewModal(false);
                    executeScanAndBill(activeStudent.cccd);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Check-in &amp; In Bill
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <GraduationFeeConfigModal
        open={openFeeModal}
        initialConfig={snapshot.feeConfig}
        onClose={() => setOpenFeeModal(false)}
        onSaved={(saved) => {
          setSnapshot((prev) => ({ ...prev, feeConfig: saved }));
          setPaperWidth(saved.paperWidth);
          setActivePaymentMethod(saved.defaultPaymentMethod);
          fetchSnapshot(selectedExamDate, false);
        }}
      />

      <GraduationBillEditModal
        open={Boolean(editingBillStudent)}
        student={editingBillStudent}
        onClose={() => setEditingBillStudent(null)}
        onUpdated={async ({
          reprintAfterSave,
          updatedFee,
          updatedMethod,
          updatedNote,
          updatedCancelled,
        }) => {
          const target = editingBillStudent;
          await fetchSnapshot(selectedExamDate, false);
          if (reprintAfterSave && target) {
            await printGraduationThermalReceipt({
              student: {
                ...target,
                feeAmount: updatedFee,
                paymentMethod: updatedMethod,
                billNote: updatedNote,
                billCancelled: updatedCancelled,
                billPrintedCount: Math.max(
                  2,
                  (target.billPrintedCount || 1) + 1
                ),
              },
              feeConfig: snapshot.feeConfig,
              paperWidth,
              isReprint: true,
            });
          }
        }}
      />

      <GraduationRevenueLedgerModal
        open={openLedgerModal}
        snapshot={snapshot}
        onClose={() => setOpenLedgerModal(false)}
        onReprintStudent={handleReprintStudent}
        onEditStudentBill={(st) => setEditingBillStudent(st)}
      />
    </div>
  );
}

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
import jsQR from "jsqr";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowLeft,
  ArrowUpCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  CreditCard,
  Database,
  Expand,
  Keyboard,
  Lock,
  Minimize2,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
  ZoomIn,
} from "lucide-react";
import {
  isApprovedStatus,
  parseNdshSubjects,
  type CheckinItem,
} from "@/lib/testing-utils";
import type {
  GateScanOutcome,
  GateScanResponseDto,
  GateStationDirection,
  GateStationMode,
  LiveCheckinSnapshotDto,
  LiveCheckinStudentDto,
} from "@/lib/testing-checkin-types";

const STATION_LOCK_PIN = "88889999";

const RANK_SORT_ORDER = [
  "A1",
  "A1M",
  "A.03",
  "A",
  "AM",
  "A2",
  "B",
  "B.01",
  "B01",
  "B1",
  "B11",
  "B2",
  "C1",
  "C",
  "D1",
  "D2",
  "D",
  "BE",
  "C1E",
  "CE",
  "DE",
];

function compareRanks(a: string, b: string): number {
  const ua = a.trim().toUpperCase();
  const ub = b.trim().toUpperCase();
  const ia = RANK_SORT_ORDER.indexOf(ua);
  const ib = RANK_SORT_ORDER.indexOf(ub);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return ua.localeCompare(ub, "vi");
}

function getRankBadgeStyle(hang?: string): string {
  const h = (hang || "").trim().toUpperCase();
  if (h === "A1" || h === "A1M" || h.startsWith("A1")) {
    return "bg-sky-100 text-sky-900 border-sky-300";
  }
  if (h === "A" || h === "AM" || h.startsWith("A")) {
    return "bg-violet-100 text-violet-900 border-violet-300";
  }
  if (h === "B.01" || h === "B01" || h === "B11" || h === "B1") {
    return "bg-cyan-100 text-cyan-900 border-cyan-300";
  }
  if (h === "B" || h === "B2") {
    return "bg-indigo-100 text-indigo-900 border-indigo-300";
  }
  if (h.startsWith("C")) {
    return "bg-amber-100 text-amber-900 border-amber-300";
  }
  return "bg-slate-100 text-slate-800 border-slate-300";
}

/**
 * Giải mã phím cứng e.code -> ký tự ASCII gốc để dự phòng khi bật bàn phím tiếng Việt Windows (VIE: 1=ă, 2=â... 0=đ).
 * TUYỆT ĐỐI BỎ QUA khi đang giữ phím Alt (e.altKey) để không gom nhầm mã ASCII Alt+Numpad (VD: Alt+048, Alt+7877) thành số CCCD!
 */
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

/**
 * Chọn chuỗi mã quét chuẩn xác nhất:
 * - Ưu tiên TUYỆT ĐỐI chuỗi thực tế trong ô <input> (do trình duyệt & driver Súng QR tổng hợp hoàn chỉnh cả Unicode / Alt+Numpad).
 * - Chỉ dùng bộ đệm phím cứng e.code khi ô <input> bị bàn phím tiếng Việt Windows (VIE: đăâêô...) hoặc Unikey VNI biến chữ số đầu thành chữ/dấu làm mất 12 số CCCD!
 */
function pickBestScanPayload(inputRaw: string, hwRaw: string): string {
  const inp = (inputRaw || "").trim();
  const hw = (hwRaw || "").trim();
  if (!inp) return hw;
  if (!hw) return inp;

  // Nếu chuỗi trong <input> đã có sẵn 12 số CCCD hợp lệ ở đầu hoặc trước dấu '|' / '\' -> DÙNG NGAY inp (không bao giờ ghi đè bằng hw!)
  const inpFirstSegDigits = (inp.split(/[|\\¦]/)[0] || "").replace(/\D/g, "");
  if (inpFirstSegDigits.length === 12 || /^0\d{11}/.test(inp)) {
    return inp;
  }
  if (inp.startsWith("00020101") || /^\d{1,12}$/.test(inp)) {
    return inp;
  }

  // Chỉ khi <input> mất chữ số (VD: bật bàn phím VIE của Windows gõ 0792... thành đ̣̃â...) mà hwRaw lại bắt được đúng 12 số CCCD từ phím cứng Digit0..9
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

function normalizeSearchText(str: string): string {
  return (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

interface TestingGateScannerClientProps {
  initialSnapshot: LiveCheckinSnapshotDto;
  initialStation?: GateStationMode;
}

export function TestingGateScannerClient({
  initialSnapshot,
  initialStation = "LT",
}: TestingGateScannerClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isFullscreen = searchParams?.get("fullscreen") === "1";

  const [snapshot, setSnapshot] =
    useState<LiveCheckinSnapshotDto>(initialSnapshot);
  const [selectedExamDate, setSelectedExamDate] = useState<string>(
    initialSnapshot.activeExamDate || initialSnapshot.activeExamDateIso || ""
  );
  const [stationMode, setStationMode] =
    useState<GateStationMode>(initialStation);
  const [direction, setDirection] = useState<GateStationDirection>(
    initialStation === "TH" ? "DOWN" : "UP"
  );

  // Tuỳ chọn vận hành trạm
  const [blockCrossStation, setBlockCrossStation] = useState<boolean>(true);
  const [autoApprove, setAutoApprove] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Ô nhập / Súng QR
  const [manualCode, setManualCode] = useState<string>("");
  const [isInputFocused, setIsInputFocused] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [lastScanResult, setLastScanResult] =
    useState<GateScanResponseDto | null>(null);
  const [previewStudentCccd, setPreviewStudentCccd] = useState<string>("");
  const [portraitFailedMap, setPortraitFailedMap] = useState<
    Record<string, boolean>
  >({});
  const [zoomedPortrait, setZoomedPortrait] = useState<{
    cccd: string;
    name: string;
    stt: string;
    sbd: string;
  } | null>(null);

  // Bộ lọc bảng trái & phải
  const [historyRankFilter, setHistoryRankFilter] = useState<string>("ALL");
  const [studentSearch, setStudentSearch] = useState<string>("");
  const [studentListFilter, setStudentListFilter] = useState<
    "ALL" | "UNSCANNED" | "PENDING" | "DONE"
  >("ALL");

  // Camera QR
  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string>("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const lastCameraQrRef = useRef<{ code: string; ts: number }>({
    code: "",
    ts: 0,
  });

  // Khóa trạm (PIN 88889999 / F12)
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [unlockPin, setUnlockPin] = useState<string>("");
  const [unlockError, setUnlockError] = useState<string>("");

  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const autoScanTimerRef = useRef<number | null>(null);

  // Buffer Súng QR phần cứng chống Unikey/EVKey
  const gunBufferRef = useRef<{
    chars: string[];
    firstTs: number;
    lastTs: number;
    rapidCount: number;
  }>({
    chars: [],
    firstTs: 0,
    lastTs: 0,
    rapidCount: 0,
  });
  const lastSubmittedGunRef = useRef<{
    code: string;
    ts: number;
    wasFullQr: boolean;
  }>({
    code: "",
    ts: 0,
    wasFullQr: false,
  });

  // Luôn kéo tâm điểm (focus) về Ô Quét Mã để Súng QR bắn lúc nào cũng rơi thẳng vào ô quét, không bao giờ kích hoạt Link khác
  const focusScannerInput = useCallback(() => {
    if (isLocked) return;
    const active = document.activeElement as HTMLElement | null;
    if (active?.getAttribute("data-allow-focus") === "true") return;
    if (manualInputRef.current && active !== manualInputRef.current) {
      manualInputRef.current.focus({ preventScroll: true });
    }
  }, [isLocked]);

  useEffect(() => {
    try {
      const savedBlock = localStorage.getItem("dp_gate_block_cross");
      if (savedBlock !== null) setBlockCrossStation(savedBlock === "1");
      const savedAuto = localStorage.getItem("dp_gate_auto_approve");
      if (savedAuto !== null) setAutoApprove(savedAuto === "1");
      const savedSound = localStorage.getItem("dp_gate_sound");
      if (savedSound !== null) setSoundEnabled(savedSound !== "0");
    } catch {}
  }, []);

  const toggleBlockCross = useCallback(() => {
    setBlockCrossStation((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("dp_gate_block_cross", next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  const toggleAutoApprove = useCallback(() => {
    setAutoApprove((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("dp_gate_auto_approve", next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("dp_gate_sound", next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  const playFeedbackTone = useCallback(
    (outcome: GateScanOutcome) => {
      if (!soundEnabled || typeof window === "undefined") return;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }

        const beep = (
          freq: number,
          startOffset: number,
          duration: number,
          type: OscillatorType = "sine",
          gainVal = 0.16
        ) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
          gain.gain.setValueAtTime(gainVal, ctx.currentTime + startOffset);
          gain.gain.exponentialRampToValueAtTime(
            0.001,
            ctx.currentTime + startOffset + duration
          );
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + startOffset);
          osc.stop(ctx.currentTime + startOffset + duration);
        };

        if (outcome === "SUCCESS") {
          beep(880, 0, 0.09, "sine", 0.18);
          beep(1318.5, 0.08, 0.14, "sine", 0.2);
        } else if (outcome === "ALREADY_SCANNED" || outcome === "AMBIGUOUS") {
          beep(587.3, 0, 0.1, "triangle", 0.18);
          beep(587.3, 0.13, 0.12, "triangle", 0.18);
        } else {
          beep(220, 0, 0.22, "sawtooth", 0.2);
          beep(185, 0.2, 0.25, "sawtooth", 0.2);
        }
      } catch {}
    },
    [soundEnabled]
  );

  const fetchSnapshot = useCallback(
    async (opts?: { examDate?: string; forceReload?: boolean }) => {
      const targetDate =
        opts?.examDate !== undefined ? opts.examDate : selectedExamDate;
      try {
        if (opts?.forceReload) setIsRefreshing(true);
        const qs = new URLSearchParams();
        if (targetDate) qs.set("examDate", targetDate);
        if (opts?.forceReload) qs.set("reload", "1");
        const res = await fetch(`/api/testing/checkin?${qs.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as LiveCheckinSnapshotDto;
        if (data?.status === "success") {
          setSnapshot(data);
          if (data.activeExamDate) {
            setSelectedExamDate(data.activeExamDate);
          }
        }
      } catch {
      } finally {
        setIsRefreshing(false);
      }
    },
    [selectedExamDate]
  );

  useEffect(() => {
    const qs = new URLSearchParams();
    if (selectedExamDate) qs.set("examDate", selectedExamDate);
    const es = new EventSource(`/api/testing/checkin/stream?${qs.toString()}`);

    const handleConnected = () => setSseConnected(true);
    const handleChange = () => {
      fetchSnapshot({ examDate: selectedExamDate });
    };

    es.addEventListener("connected", handleConnected);
    es.addEventListener("checkin-change", handleChange);
    es.onerror = () => setSseConnected(false);

    const pollTimer = window.setInterval(() => {
      fetchSnapshot({ examDate: selectedExamDate });
    }, 8000);

    return () => {
      es.close();
      window.clearInterval(pollTimer);
    };
  }, [selectedExamDate, fetchSnapshot]);

  const handleSwitchStation = useCallback(
    (nextMode: GateStationMode) => {
      setStationMode(nextMode);
      setDirection(nextMode === "TH" ? "DOWN" : "UP");
      setLastScanResult(null);
      setPreviewStudentCccd("");
      const params = new URLSearchParams(searchParams?.toString() || "");
      params.set("station", nextMode);
      if (selectedExamDate) params.set("examDate", selectedExamDate);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams, selectedExamDate]
  );

  const handleChangeExamDate = useCallback(
    async (nextDate: string) => {
      setSelectedExamDate(nextDate);
      setLastScanResult(null);
      setPreviewStudentCccd("");
      setHistoryRankFilter("ALL");
      const params = new URLSearchParams(searchParams?.toString() || "");
      if (nextDate) params.set("examDate", nextDate);
      params.set("station", stationMode);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
      await fetchSnapshot({ examDate: nextDate, forceReload: true });
    },
    [fetchSnapshot, pathname, router, searchParams, stationMode]
  );

  const handleToggleFullscreen = useCallback(() => {
    const params = new URLSearchParams(searchParams?.toString() || "");
    if (isFullscreen) {
      params.delete("fullscreen");
    } else {
      params.set("fullscreen", "1");
    }
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [isFullscreen, pathname, router, searchParams]);

  const submitGateScan = useCallback(
    async (rawCode: string) => {
      const cleaned = String(rawCode || "").trim();
      if (!cleaned) {
        focusScannerInput();
        return;
      }

      if (autoScanTimerRef.current !== null) {
        window.clearTimeout(autoScanTimerRef.current);
        autoScanTimerRef.current = null;
      }

      // Chống bắn đúp hoặc mảnh đuôi rơi rớt của cùng 1 lần bóp cò súng QR dài
      const nowMs = Date.now();
      const isFullQrPayload =
        /[|\\¦]/.test(cleaned) || cleaned.length >= 25;
      if (
        (lastSubmittedGunRef.current.code === cleaned &&
          nowMs - lastSubmittedGunRef.current.ts < 900) ||
        (lastSubmittedGunRef.current.wasFullQr &&
          !isFullQrPayload &&
          nowMs - lastSubmittedGunRef.current.ts < 550)
      ) {
        setManualCode("");
        focusScannerInput();
        return;
      }
      lastSubmittedGunRef.current = {
        code: cleaned,
        ts: nowMs,
        wasFullQr: isFullQrPayload,
      };

      setIsScanning(true);
      try {
        const res = await fetch("/api/testing/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "gate_scan",
            examDate: selectedExamDate || snapshot.activeExamDateIso,
            rawInput: cleaned,
            stationMode,
            direction,
            blockCrossStation,
            autoApprove,
          }),
        });
        const data = (await res.json()) as GateScanResponseDto;
        setLastScanResult(data);
        if (data?.student?.cccd) {
          setPreviewStudentCccd(data.student.cccd);
        }
        playFeedbackTone(data?.outcome || "NOT_FOUND");
        setManualCode("");
        fetchSnapshot({ examDate: selectedExamDate });
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "Lỗi kết nối máy chủ khi quét cổng.";
        setLastScanResult({
          status: "error",
          outcome: "NOT_FOUND",
          message: msg,
        });
        playFeedbackTone("NOT_FOUND");
      } finally {
        setIsScanning(false);
        window.requestAnimationFrame(() => {
          manualInputRef.current?.focus({ preventScroll: true });
        });
      }
    },
    [
      autoApprove,
      blockCrossStation,
      direction,
      fetchSnapshot,
      focusScannerInput,
      playFeedbackTone,
      selectedExamDate,
      snapshot.activeExamDateIso,
      stationMode,
    ]
  );

  // Giữ focus tự động trong Ô Quét như máy Kiosk POS (trừ khi người dùng chủ động bấm vào ô Tìm kiếm cột phải hoặc Select)
  useEffect(() => {
    if (isLocked) return;
    const t = window.setTimeout(() => {
      focusScannerInput();
    }, 60);

    const onGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-allow-focus="true"]')) return;
      // Nếu vừa bấm nút hoặc khoảng trống (không phải link chuyển trang), trả con trỏ ngay về Ô Quét
      if (!target.closest("a[href]")) {
        window.requestAnimationFrame(() => {
          focusScannerInput();
        });
      }
    };

    window.addEventListener("click", onGlobalClick);
    window.addEventListener("focus", focusScannerInput);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("click", onGlobalClick);
      window.removeEventListener("focus", focusScannerInput);
    };
  }, [focusScannerInput, isLocked, stationMode, selectedExamDate]);

  // Dự phòng cho Súng QR không cài hậu tố Enter/Tab: chờ 550ms sau ký tự CUỐI CÙNG của toàn bộ chuỗi QR mới chốt (tuyệt đối không cắt ngang giữa chừng!)
  const handleGateInputChange = useCallback(
    (val: string) => {
      setManualCode(val);
      if (!val) {
        gunBufferRef.current.chars = [];
        gunBufferRef.current.rapidCount = 0;
      }
      if (autoScanTimerRef.current !== null) {
        window.clearTimeout(autoScanTimerRef.current);
        autoScanTimerRef.current = null;
      }

      const trimmed = val.trim();
      const hasCompleteCccdQrStructure =
        (trimmed.split(/[|\\¦]/).length >= 5 && /\d{9,12}/.test(trimmed)) ||
        (trimmed.startsWith("00020101") && trimmed.length >= 60);

      if (hasCompleteCccdQrStructure) {
        autoScanTimerRef.current = window.setTimeout(() => {
          const latestVal = manualInputRef.current?.value?.trim() || trimmed;
          const hwStr = gunBufferRef.current.chars.join("").trim();
          gunBufferRef.current.chars = [];
          gunBufferRef.current.rapidCount = 0;
          const best = pickBestScanPayload(latestVal, hwStr);
          setManualCode("");
          void submitGateScan(best);
        }, 550);
      }
    },
    [submitGateScan]
  );

  // Phím tắt F12 khóa trạm + Chặn tổ hợp phím nhảy trang của trình duyệt (KHÔNG chặn Alt+Numpad tổng hợp tiếng Việt!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F12") {
        e.preventDefault();
        setIsLocked((prev) => {
          if (!prev) {
            setUnlockPin("");
            setUnlockError("");
          }
          return !prev;
        });
        return;
      }

      if (isLocked) return;

      // Chỉ chặn đúng các phím điều hướng nhảy trang của trình duyệt (Alt+Left/Right/Home khi tắt NumLock, Alt+D, F6, Ctrl+J/H/L...)
      // TUYỆT ĐỐI KHÔNG e.preventDefault() trên Alt+Numpad0..9 (khi e.key là '0'..'9') để Windows tổng hợp đúng chuỗi QR chế độ Alt+Numpad!
      if (
        e.key === "F6" ||
        (e.altKey &&
          (e.key === "ArrowLeft" ||
            e.key === "ArrowRight" ||
            e.key === "Home" ||
            e.key === "End" ||
            e.key === "PageUp" ||
            e.key === "PageDown" ||
            e.key.toLowerCase() === "d")) ||
        ((e.ctrlKey || e.metaKey) &&
          ["j", "h", "d", "s", "o", "u", "p", "g", "l"].includes(
            (e.key || "").toLowerCase()
          ))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isAllowedSecondary =
        target?.getAttribute("data-allow-focus") === "true";
      if (isAllowedSecondary) {
        if (e.key === "Escape") {
          e.preventDefault();
          target?.blur();
          focusScannerInput();
        }
        return;
      }

      const isGateInput = target === manualInputRef.current;
      const now = performance.now();
      const buf = gunBufferRef.current;

      // Chặn Backspace ngoài ô input để trình duyệt không lùi trang
      if (e.key === "Backspace" && !isGateInput) {
        e.preventDefault();
        focusScannerInput();
        return;
      }

      // Khi Súng QR kết thúc bằng Enter hoặc Tab
      if (
        e.code === "Enter" ||
        e.code === "NumpadEnter" ||
        e.key === "Enter" ||
        e.key === "Tab"
      ) {
        const currentInputVal = manualInputRef.current?.value?.trim() || "";
        const gunString = buf.chars.join("").trim();
        buf.chars = [];
        buf.firstTs = 0;
        buf.lastTs = 0;
        buf.rapidCount = 0;

        const bestCode = pickBestScanPayload(currentInputVal, gunString);

        // Luôn chặn hành vi mặc định của Enter / Tab trên trang Trạm Quét để KHÔNG BAO GIỜ kích hoạt <Link> hoặc nhảy focus ra ngoài
        e.preventDefault();
        e.stopPropagation();

        if (bestCode) {
          setManualCode("");
          void submitGateScan(bestCode);
        } else {
          focusScannerInput();
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const decoded = decodeHardwareKeyCode(e);
      if (decoded !== null) {
        const delta = buf.lastTs > 0 ? now - buf.lastTs : 999;
        // Cho phép khoảng nghỉ lên tới 1200ms trong cùng 1 lần quét QR dài (>120 ký tự Unicode) để không bao giờ bị đứt mất 12 số CCCD đầu chuỗi!
        const currentInputHasText = Boolean(
          manualInputRef.current?.value?.length
        );
        if (!currentInputHasText || delta > 1200) {
          buf.chars = [decoded];
          buf.firstTs = now;
          buf.rapidCount = 0;
        } else {
          buf.chars.push(decoded);
          if (delta < 70) buf.rapidCount += 1;
        }
        buf.lastTs = now;

        // Nếu vì lý do nào đó lúc bắt đầu quét con trỏ chưa nằm trong Ô Quét -> lập tức chặn phím lạc, đưa con trỏ vào Ô Quét và chèn ký tự đầu tiên vào ngay!
        if (!isGateInput) {
          e.preventDefault();
          e.stopPropagation();
          manualInputRef.current?.focus({ preventScroll: true });
          handleGateInputChange(
            (manualInputRef.current?.value || "") + decoded
          );
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    focusScannerInput,
    handleGateInputChange,
    isLocked,
    submitGateScan,
  ]);

  // Camera QR Scanner (jsQR)
  useEffect(() => {
    if (!cameraOpen) {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
      return;
    }

    let active = true;
    let rafTimer: number | null = null;

    const startCamera = async () => {
      setCameraError("");
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError(
            "Trình duyệt không hỗ trợ mở Camera (cần chạy trên localhost hoặc HTTPS)."
          );
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        cameraStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const scanFrame = () => {
          if (!active) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (
            video &&
            canvas &&
            video.readyState === video.HAVE_ENOUGH_DATA &&
            video.videoWidth > 0
          ) {
            const w = Math.min(640, video.videoWidth);
            const h = Math.round((video.videoHeight / video.videoWidth) * w);
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, w, h);
              const imgData = ctx.getImageData(0, 0, w, h);
              const qr = jsQR(imgData.data, w, h, {
                inversionAttempts: "dontInvert",
              });
              if (qr?.data) {
                const text = qr.data.trim();
                const nowMs = Date.now();
                if (
                  text &&
                  (lastCameraQrRef.current.code !== text ||
                    nowMs - lastCameraQrRef.current.ts > 2200)
                ) {
                  lastCameraQrRef.current = { code: text, ts: nowMs };
                  submitGateScan(text);
                }
              }
            }
          }
          rafTimer = window.setTimeout(scanFrame, 120);
        };

        scanFrame();
      } catch (err: unknown) {
        setCameraError(
          err instanceof Error
            ? `Không thể mở Camera: ${err.message}`
            : "Không thể truy cập Camera thiết bị."
        );
      }
    };

    startCamera();

    return () => {
      active = false;
      if (rafTimer !== null) window.clearTimeout(rafTimer);
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
    };
  }, [cameraOpen, submitGateScan]);

  // Danh sách ngày thi duy nhất từ SQL Server
  const uniqueDateOptions = useMemo(() => {
    const map = new Map<
      string,
      { date: string; total: number; moto: number; oto: number }
    >();
    for (const opt of snapshot.examDateOptions || []) {
      if (!opt.date) continue;
      const cur = map.get(opt.date);
      if (!cur || !opt.value.includes("|")) {
        map.set(opt.date, {
          date: opt.date,
          total: opt.totalCount,
          moto: opt.motoCount,
          oto: opt.otoCount,
        });
      }
    }
    return Array.from(map.values());
  }, [snapshot.examDateOptions]);

  const studentByCccd = useMemo(() => {
    const map = new Map<string, LiveCheckinStudentDto>();
    for (const s of snapshot.students) {
      map.set(s.cccd, s);
    }
    return map;
  }, [snapshot.students]);

  // Lượt quét tại trạm hiện tại (mới nhất lên đầu)
  const stationScans = useMemo(() => {
    const pending =
      stationMode === "LT"
        ? snapshot.checkin.lt_pending
        : snapshot.checkin.th_pending;
    const done =
      stationMode === "LT"
        ? snapshot.checkin.lt_done
        : snapshot.checkin.th_done;
    const error =
      stationMode === "LT"
        ? snapshot.checkin.lt_error
        : snapshot.checkin.th_error;

    const combined = [...pending, ...done, ...error];
    combined.sort((a, b) => Number(b.idx) - Number(a.idx));
    return combined;
  }, [snapshot.checkin, stationMode]);

  const stationCounts = useMemo(() => {
    const pending =
      stationMode === "LT"
        ? snapshot.checkin.lt_pending.length
        : snapshot.checkin.th_pending.length;
    const done =
      stationMode === "LT"
        ? snapshot.checkin.lt_done.length
        : snapshot.checkin.th_done.length;
    const error =
      stationMode === "LT"
        ? snapshot.checkin.lt_error.length
        : snapshot.checkin.th_error.length;
    return {
      totalStudents: snapshot.students.length,
      scanned: pending + done + error,
      done,
      pending,
      error,
    };
  }, [snapshot.checkin, snapshot.students.length, stationMode]);

  // Danh sách các Hạng thực tế có mặt trong kỳ thi hiện tại (VD: A1m, Am hoặc B, B.01, C1)
  const availableRanks = useMemo(() => {
    const rankCounts = new Map<string, { label: string; count: number }>();
    for (const item of stationScans) {
      const stu = studentByCccd.get(item.cccd);
      const rawH = String(item.hang || stu?.hang || "").trim();
      if (!rawH) continue;
      const key = rawH.toUpperCase();
      const cur = rankCounts.get(key);
      if (cur) cur.count += 1;
      else rankCounts.set(key, { label: rawH, count: 1 });
    }
    // Bổ sung các hạng có trong danh sách học viên kỳ thi (kể cả khi chưa quét lượt nào)
    for (const stu of snapshot.students) {
      const rawH = String(stu.hang || "").trim();
      if (!rawH) continue;
      const key = rawH.toUpperCase();
      if (!rankCounts.has(key)) {
        rankCounts.set(key, { label: rawH, count: 0 });
      }
    }
    return Array.from(rankCounts.entries())
      .sort(([ka], [kb]) => compareRanks(ka, kb))
      .map(([key, info]) => ({
        key,
        label: info.label,
        scannedCount: info.count,
      }));
  }, [snapshot.students, stationScans, studentByCccd]);

  // Lọc bảng lịch sử bên trái theo đúng mã hạng thực tế
  const filteredStationHistory = useMemo(() => {
    if (historyRankFilter === "ALL") return stationScans;
    return stationScans.filter((item) => {
      const stu = studentByCccd.get(item.cccd);
      const h = String(item.hang || stu?.hang || "")
        .trim()
        .toUpperCase();
      return h === historyRankFilter;
    });
  }, [historyRankFilter, stationScans, studentByCccd]);

  // Thí sinh đang hiển thị trên Thẻ Trung Tâm
  const activeCardData = useMemo((): {
    student: LiveCheckinStudentDto | null;
    item: CheckinItem | null;
  } => {
    const cccd =
      previewStudentCccd ||
      lastScanResult?.student?.cccd ||
      stationScans[0]?.cccd ||
      "";
    if (!cccd) return { student: null, item: null };
    const liveItem = stationScans.find((it) => it.cccd === cccd) || null;
    const stu =
      studentByCccd.get(cccd) ||
      (lastScanResult?.student?.cccd === cccd
        ? lastScanResult.student
        : liveItem
        ? {
            stt: liveItem.stt,
            sbd: liveItem.sbd,
            name: liveItem.name,
            dob: liveItem.dob,
            cccd: liveItem.cccd,
            hang: liveItem.hang,
            school: "",
            shortSchool: "Đại Phát",
            ndsh: liveItem.ndsh,
            ghep: liveItem.ghep,
            pet: "",
            note: liveItem.note,
            gv: liveItem.gv,
            exam_date: snapshot.activeExamDate,
            hasPortrait: true,
            qrReady: false,
            qrItems: [],
          }
        : null);
    return { student: stu, item: liveItem };
  }, [
    lastScanResult?.student,
    previewStudentCccd,
    snapshot.activeExamDate,
    stationScans,
    studentByCccd,
  ]);

  const stationScannedMap = useMemo(() => {
    const m = new Map<string, CheckinItem>();
    for (const it of stationScans) {
      if (!m.has(it.cccd)) m.set(it.cccd, it);
    }
    return m;
  }, [stationScans]);

  const filteredRightStudents = useMemo(() => {
    const q = normalizeSearchText(studentSearch);
    return snapshot.students.filter((s) => {
      const scannedItem = stationScannedMap.get(s.cccd);
      const isDone = scannedItem ? isApprovedStatus(scannedItem.stat) : false;

      if (studentListFilter === "UNSCANNED" && scannedItem) return false;
      if (studentListFilter === "PENDING" && (!scannedItem || isDone)) {
        return false;
      }
      if (studentListFilter === "DONE" && !isDone) return false;

      if (!q) return true;
      const hay = normalizeSearchText(
        `${s.stt} ${s.sbd} ${s.name} ${s.cccd} ${s.hang} ${s.gv || ""}`
      );
      return hay.includes(q);
    });
  }, [snapshot.students, stationScannedMap, studentListFilter, studentSearch]);

  // Giao diện viền, màu STT & trạng thái Thẻ Trung Tâm
  const cardTheme = useMemo(() => {
    const outcome = lastScanResult?.outcome;
    const isSameAsLastScan =
      Boolean(lastScanResult?.student?.cccd) &&
      activeCardData.student?.cccd === lastScanResult?.student?.cccd;

    if (
      outcome === "NOT_FOUND" ||
      (outcome === "CROSS_STATION_BLOCKED" && isSameAsLastScan)
    ) {
      return {
        border: "border-rose-600 ring-4 ring-rose-500/20",
        bannerBg: "bg-rose-600 text-white",
        sttBox: "bg-rose-600 text-white shadow-md",
        bannerText:
          outcome === "CROSS_STATION_BLOCKED"
            ? `⛔ CẤM QUÉT CHÉO: ĐÃ QUÉT Ở TRẠM ${stationMode === "LT" ? "TH" : "LT"}!`
            : "✕ KHÔNG TÌM THẤY THÍ SINH TRONG KỲ THI NÀY",
      };
    }
    if (outcome === "ALREADY_SCANNED" && isSameAsLastScan) {
      return {
        border: "border-amber-500 ring-4 ring-amber-500/20",
        bannerBg: "bg-amber-500 text-white",
        sttBox: "bg-amber-500 text-white shadow-md",
        bannerText: "⚠ HỌC VIÊN ĐÃ QUÉT TRƯỚC ĐÓ TẠI TRẠM NÀY",
      };
    }
    if (outcome === "SUCCESS" && isSameAsLastScan) {
      const isApprovedNow =
        activeCardData.item && isApprovedStatus(activeCardData.item.stat);
      return {
        border: "border-emerald-500 ring-4 ring-emerald-500/20",
        bannerBg: "bg-emerald-600 text-white",
        sttBox: "bg-emerald-600 text-white shadow-md",
        bannerText: isApprovedNow
          ? "✓ CHECK-IN & ĐÃ DUYỆT THÀNH CÔNG"
          : "✓ QUÉT CỔNG THÀNH CÔNG • ĐANG CHỜ DUYỆT",
      };
    }
    if (activeCardData.item && isApprovedStatus(activeCardData.item.stat)) {
      return {
        border: "border-emerald-500",
        bannerBg: "bg-emerald-600 text-white",
        sttBox: "bg-emerald-600 text-white shadow-sm",
        bannerText: `✓ ĐÃ ĐƯỢC DUYỆT LÚC ${
          activeCardData.item.approve_time || activeCardData.item.time_s
        }`,
      };
    }
    if (activeCardData.item) {
      return {
        border:
          stationMode === "LT" ? "border-blue-500" : "border-amber-500",
        bannerBg:
          stationMode === "LT"
            ? "bg-blue-600 text-white"
            : "bg-amber-600 text-white",
        sttBox:
          stationMode === "LT"
            ? "bg-blue-600 text-white shadow-sm"
            : "bg-amber-600 text-white shadow-sm",
        bannerText: `● ĐÃ QUÉT LÚC ${activeCardData.item.time_s} • CHỜ BÀN ADMIN DUYỆT`,
      };
    }
    return {
      border: "border-slate-300",
      bannerBg:
        stationMode === "LT"
          ? "bg-blue-700 text-white"
          : "bg-orange-600 text-white",
      sttBox: "bg-slate-900 text-white",
      bannerText:
        stationMode === "LT"
          ? "TRẠM QUÉT LÝ THUYẾT (LT ▲) — SẴN SÀNG NHẬN MÃ"
          : "TRẠM QUÉT THỰC HÀNH (TH ▼) — SẴN SÀNG NHẬN MÃ",
    };
  }, [
    activeCardData.item,
    activeCardData.student?.cccd,
    lastScanResult,
    stationMode,
  ]);

  const activeSubjects = useMemo(() => {
    if (!activeCardData.student) return null;
    return parseNdshSubjects(
      activeCardData.student.ndsh,
      activeCardData.student.hang
    );
  }, [activeCardData.student]);

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (unlockPin.trim() === STATION_LOCK_PIN) {
      setIsLocked(false);
      setUnlockPin("");
      setUnlockError("");
    } else {
      setUnlockError("Mã PIN mở khóa không đúng!");
    }
  };

  const activeGhepVal = String(
    activeCardData.item?.ghep || activeCardData.student?.ghep || ""
  ).trim();

  return (
    <div
      className={`flex flex-col bg-slate-100 text-slate-900 select-none ${
        isFullscreen
          ? "h-dvh p-2.5 overflow-hidden"
          : "lg:h-[calc(100dvh-4.5rem)] p-2 sm:p-2.5"
      }`}
    >
      {/* Lightbox phóng to ảnh chân dung 3x4 */}
      {zoomedPortrait && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
          onClick={() => setZoomedPortrait(null)}
        >
          <div
            className="relative max-w-sm w-full rounded-2xl bg-white p-4 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomedPortrait(null)}
              className="absolute right-3 top-3 rounded-lg bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/testing/minutes/portrait?cccd=${encodeURIComponent(
                zoomedPortrait.cccd
              )}`}
              alt={zoomedPortrait.name}
              className="mx-auto h-80 w-60 rounded-xl object-cover border-2 border-slate-200 shadow-md"
            />
            <div className="mt-3">
              <span className="inline-block rounded-lg bg-slate-900 px-3 py-0.5 text-lg font-black text-white">
                STT {zoomedPortrait.stt}
              </span>
              <h4 className="mt-1.5 text-lg font-black uppercase text-slate-900">
                {zoomedPortrait.name}
              </h4>
              <p className="text-xs font-bold text-slate-500">
                SBD: {zoomedPortrait.sbd} • CCCD: {zoomedPortrait.cccd}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Màn hình Khóa Trạm (PIN 88889999 / F12) */}
      {isLocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-white shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
                <Lock className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold tracking-tight">
                  TRẠM QUÉT ĐANG TẠM KHÓA
                </h2>
                <p className="text-xs text-slate-400">
                  Trạm{" "}
                  {stationMode === "LT" ? "LÝ THUYẾT (LT ▲)" : "THỰC HÀNH (TH ▼)"}{" "}
                  • Kỳ {snapshot.activeExamDate}
                </p>
              </div>
            </div>

            <form onSubmit={handleUnlockSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nhập mã PIN quản trị viên để mở khóa (hoặc bấm F12):
                </label>
                <input
                  type="password"
                  autoFocus
                  value={unlockPin}
                  onChange={(e) => {
                    setUnlockPin(e.target.value);
                    setUnlockError("");
                  }}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-center text-lg font-bold tracking-widest text-white focus:border-blue-500 focus:outline-none"
                />
                {unlockError && (
                  <p className="mt-1.5 text-xs font-semibold text-rose-400">
                    {unlockError}
                  </p>
                )}
              </div>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-500 transition cursor-pointer"
              >
                <Unlock className="h-4 w-4" />
                Mở khóa trạm quét
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 1. THANH ĐIỀU KHIỂN ĐỈNH TRẠM QUÉT (GỌN, RÕ TRẠM LT / TH) */}
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs mb-2 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Trái: Nút sang Bàn Duyệt + Chọn Kỳ SH + Trạng thái SQL */}
          <div className="flex flex-wrap items-center gap-2">
            <Link
              tabIndex={-1}
              href={`/exams/checkin${
                selectedExamDate
                  ? `?examDate=${encodeURIComponent(selectedExamDate)}${
                      isFullscreen ? "&fullscreen=1" : ""
                    }`
                  : isFullscreen
                  ? "?fullscreen=1"
                  : ""
              }`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-100 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-blue-600" />
              Bàn Duyệt Admin
            </Link>

            <div className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5">
              <Database className="h-3.5 w-3.5 text-blue-600 shrink-0" />
              <select
                data-allow-focus="true"
                value={selectedExamDate}
                onChange={(e) => handleChangeExamDate(e.target.value)}
                className="bg-transparent text-xs font-extrabold text-slate-900 focus:outline-none cursor-pointer"
              >
                {uniqueDateOptions.length === 0 && (
                  <option value={snapshot.activeExamDate}>
                    Kỳ {snapshot.activeExamDate}
                  </option>
                )}
                {uniqueDateOptions.map((opt) => (
                  <option key={opt.date} value={opt.date}>
                    📅 Kỳ {opt.date} ({opt.total} HV)
                  </option>
                ))}
              </select>
            </div>

            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                sseConnected
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-amber-50 text-amber-700 border border-amber-200"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  sseConnected ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                }`}
              />
              <Wifi className="h-3 w-3" />
              {sseConnected ? "SQL REALTIME" : "SQL ONLINE"}
            </div>
          </div>

          {/* Giữa: Công tắc lớn TRẠM LÝ THUYẾT (LT ▲) / TRẠM THỰC HÀNH (TH ▼) */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => handleSwitchStation("LT")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs sm:text-sm font-black tracking-wide transition cursor-pointer ${
                stationMode === "LT"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ArrowUpCircle className="h-4 w-4" />
              TRẠM LÝ THUYẾT (LT ▲)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchStation("TH")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs sm:text-sm font-black tracking-wide transition cursor-pointer ${
                stationMode === "TH"
                  ? "bg-orange-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ArrowDownCircle className="h-4 w-4" />
              TRẠM THỰC HÀNH (TH ▼)
            </button>
          </div>

          {/* Phải: KPI Trạm + Công cụ */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="hidden 2xl:flex items-center gap-1.5 mr-1">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                Tổng: <strong className="text-slate-950">{stationCounts.totalStudents}</strong>
              </span>
              <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-bold text-amber-800">
                Đã quét:{" "}
                <strong className="font-black">{stationCounts.scanned}</strong>
              </span>
              <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-bold text-emerald-800">
                Đã duyệt:{" "}
                <strong className="font-black">{stationCounts.done}</strong>
              </span>
            </div>

            <button
              type="button"
              onClick={toggleBlockCross}
              title="Cảnh báo và chặn nếu học viên đã quét ở trạm kia (LT ↔ TH)"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                blockCrossStation
                  ? "border-rose-300 bg-rose-50 text-rose-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Chặn chéo LT↔TH
            </button>

            <button
              type="button"
              onClick={toggleAutoApprove}
              title="Tự động chuyển sang ĐÃ DUYỆT ngay khi quét cổng"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                autoApprove
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              Tự duyệt
            </button>

            <button
              type="button"
              onClick={toggleSound}
              title="Bật / Tắt âm báo quét thẻ"
              className={`inline-flex items-center justify-center rounded-lg border p-1.5 transition cursor-pointer ${
                soundEnabled
                  ? "border-blue-200 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-400"
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => fetchSnapshot({ forceReload: true })}
              title="Làm mới dữ liệu từ SQL Server"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 transition cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 ${
                  isRefreshing ? "animate-spin text-blue-600" : ""
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setUnlockPin("");
                setUnlockError("");
                setIsLocked(true);
              }}
              title="Khóa màn hình trạm quét (F12 — PIN: 88889999)"
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-[11px] font-extrabold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" />
              Khóa (F12)
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              title="Chế độ Toàn màn hình"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Expand className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 2. DẢI BĂNG HÀNG CHỜ "VỪA QUA" — THU GỌN CÂN ĐỐI, CHỈ HIỆN STT RÕ NÉT, KHÔNG ĐÈ VẠCH */}
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 shadow-2xs mb-2 shrink-0">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 flex-1 py-0.5">
            <div className="inline-flex items-center gap-1.5 shrink-0 pr-2 mr-0.5 border-r border-slate-200">
              <Clock
                className={`h-3.5 w-3.5 ${
                  stationMode === "LT" ? "text-blue-600" : "text-orange-600"
                }`}
              />
              <span className="text-[11px] font-black tracking-wide text-slate-700 uppercase">
                HÀNG CHỜ ({stationMode}):
              </span>
            </div>

            {stationScans.length === 0 ? (
              <span className="text-xs font-medium text-slate-400">
                Chưa có lượt quét tại trạm {stationMode} (kỳ{" "}
                {snapshot.activeExamDate})
              </span>
            ) : (
              stationScans.slice(0, 20).map((item) => {
                const approved = isApprovedStatus(item.stat);
                const isErr = (item.stat || "").toUpperCase() === "ERROR";
                const isSelected = activeCardData.student?.cccd === item.cccd;
                const displayStt = item.stt || item.sbd || "?";
                return (
                  <button
                    key={item.idx}
                    type="button"
                    tabIndex={-1}
                    onClick={() => setPreviewStudentCccd(item.cccd)}
                    title={`STT ${displayStt} • ${item.name} • Hạng ${
                      item.hang
                    } • Quét: ${item.time_s}${
                      approved
                        ? ` • Đã duyệt: ${item.approve_time}`
                        : " • Đang chờ duyệt"
                    }`}
                    className={`inline-flex h-7 min-w-[36px] px-2 items-center justify-center rounded-md border text-xs font-extrabold leading-none tabular-nums shrink-0 transition cursor-pointer ${
                      approved
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : isErr
                        ? "border-rose-600 bg-rose-600 text-white"
                        : "border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100"
                    } ${
                      isSelected
                        ? "outline outline-2 outline-offset-1 outline-blue-600"
                        : ""
                    }`}
                  >
                    {displayStt}
                  </button>
                );
              })
            )}
          </div>

          <div className="hidden xl:flex items-center gap-2.5 shrink-0 pl-2 border-l border-slate-200 text-[11px] font-bold text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs border border-amber-300 bg-amber-50" />
              Chờ ({stationCounts.pending})
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
              Duyệt ({stationCounts.done})
            </span>
          </div>
        </div>
      </div>

      {/* 3. BỐ CỤC 3 CỘT: TRÁI (3/12) • GIỮA THẺ HỌC VIÊN CỠ LỚN (6/12 = 50% MÀN HÌNH) • PHẢI (3/12) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 flex-1 min-h-0">
        {/* CỘT TRÁI (3/12): LỊCH SỬ QUÉT TẠI TRẠM + BỘ LỌC HẠNG ĐỘNG CHUẨN XÁC */}
        <div className="lg:col-span-3 flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden min-h-[320px] lg:min-h-0">
          <div className="border-b border-slate-200 px-3 py-2 bg-slate-800 text-white shrink-0">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-wider">
                Lịch sử quét {stationMode} ({filteredStationHistory.length})
              </h3>
              <span className="text-[11px] font-bold text-emerald-300">
                Duyệt: {stationCounts.done}/{stationCounts.scanned}
              </span>
            </div>

            {/* Bộ lọc Hạng động theo đúng hạng thực tế trong CSDL (A1m, Am, B, B.01, C1...) */}
            <div className="flex flex-wrap gap-1 mt-2">
              <button
                type="button"
                onClick={() => setHistoryRankFilter("ALL")}
                className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold transition cursor-pointer ${
                  historyRankFilter === "ALL"
                    ? "bg-blue-500 text-white"
                    : "bg-slate-700 text-slate-200 hover:bg-slate-600"
                }`}
              >
                Tất cả
              </button>
              {availableRanks.map((rk) => (
                <button
                  key={rk.key}
                  type="button"
                  onClick={() => setHistoryRankFilter(rk.key)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold transition cursor-pointer ${
                    historyRankFilter === rk.key
                      ? "bg-blue-500 text-white"
                      : "bg-slate-700 text-slate-200 hover:bg-slate-600"
                  }`}
                >
                  {rk.label}
                  {rk.scannedCount > 0 ? ` (${rk.scannedCount})` : ""}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-slate-100">
            {filteredStationHistory.length === 0 ? (
              <div className="p-6 text-center text-xs font-medium text-slate-400">
                Chưa có lượt quét nào trong mục này.
              </div>
            ) : (
              filteredStationHistory.map((item) => {
                const stu = studentByCccd.get(item.cccd);
                const ghepVal = String(item.ghep || stu?.ghep || "").trim();
                const hangLabel = String(item.hang || stu?.hang || "").trim();
                const approved = isApprovedStatus(item.stat);
                const isErr = (item.stat || "").toUpperCase() === "ERROR";
                const isSelected = activeCardData.student?.cccd === item.cccd;

                return (
                  <button
                    key={item.idx}
                    type="button"
                    onClick={() => setPreviewStudentCccd(item.cccd)}
                    className={`w-full text-left px-2.5 py-2 transition flex items-center justify-between gap-2 cursor-pointer ${
                      isSelected
                        ? "bg-blue-50 ring-1 ring-inset ring-blue-300"
                        : approved
                        ? "bg-emerald-50/55 hover:bg-emerald-50"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`flex h-9 min-w-[40px] px-1 shrink-0 items-center justify-center rounded-lg text-sm font-black ${
                          approved
                            ? "bg-emerald-600 text-white"
                            : isErr
                            ? "bg-rose-600 text-white"
                            : "bg-amber-100 text-amber-950 border border-amber-300"
                        }`}
                      >
                        {item.stt || "—"}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span
                            className={`text-xs font-extrabold truncate ${
                              ghepVal ? "text-rose-700" : "text-slate-900"
                            }`}
                          >
                            {item.name}
                          </span>
                          {ghepVal && (
                            <span className="rounded bg-rose-100 border border-rose-200 px-1.5 py-0.2 text-[9.5px] font-black text-rose-700">
                              GTL
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate mt-0.5">
                          <span
                            className={`rounded border px-1.5 py-0 text-[10px] font-extrabold ${getRankBadgeStyle(
                              hangLabel
                            )}`}
                          >
                            {hangLabel || "--"}
                          </span>
                          <span>SBD {item.sbd || "—"}</span>
                          {item.ndsh ? (
                            <span className="truncate">• {item.ndsh}</span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[11px] font-bold text-slate-700">
                        {item.time_s.slice(0, 8)}
                      </div>
                      <span
                        className={`inline-block rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                          approved
                            ? "text-emerald-700"
                            : isErr
                            ? "text-rose-700"
                            : "text-amber-700"
                        }`}
                      >
                        {approved ? "✓ Đã duyệt" : isErr ? "✕ Lỗi" : "● Chờ"}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* CỘT GIỮA (6/12 = 50% MÀN HÌNH): THẺ THÔNG TIN HỌC VIÊN CỠ LỚN (STT + ẢNH 3x4 NỔI BẬT) + Ô NHẬP DƯỚI */}
        <div className="lg:col-span-6 flex flex-col gap-2 min-h-0">
          {/* Hộp chọn nhanh khi trùng 4 số cuối CCCD / trùng STT (AMBIGUOUS) */}
          {lastScanResult?.outcome === "AMBIGUOUS" &&
            lastScanResult.candidates &&
            lastScanResult.candidates.length > 0 && (
              <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-3 shadow-sm shrink-0">
                <div className="flex items-center gap-2 text-xs font-black text-amber-900 mb-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>{lastScanResult.message}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {lastScanResult.candidates.map((cand) => (
                    <button
                      key={cand.cccd}
                      type="button"
                      onClick={() => submitGateScan(cand.cccd)}
                      className="flex items-center justify-between rounded-xl border border-amber-300 bg-white p-2.5 text-left hover:border-blue-500 hover:bg-blue-50 transition shadow-2xs cursor-pointer"
                    >
                      <div>
                        <div className="text-sm font-black text-slate-900">
                          STT {cand.stt} • {cand.name}
                        </div>
                        <div className="text-xs font-bold text-slate-600">
                          SBD: {cand.sbd} • NS: {cand.dob} • Hạng {cand.hang}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          CCCD: {cand.cccd}
                        </div>
                      </div>
                      <span className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-extrabold text-white">
                        Chọn
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

          {/* THẺ HỌC VIÊN CỠ LỚN (HERO STUDENT CARD — TÂM ĐIỂM TRẠM QUÉT) */}
          <div
            className={`flex-1 flex flex-col rounded-2xl border-4 bg-white shadow-sm overflow-hidden transition-all min-h-[360px] ${cardTheme.border}`}
          >
            {/* Thanh trạng thái trên cùng chữ lớn */}
            <div
              className={`px-4 py-2 text-center text-xs sm:text-sm font-black tracking-wider uppercase shrink-0 ${cardTheme.bannerBg}`}
            >
              {lastScanResult &&
              lastScanResult.outcome !== "AMBIGUOUS" &&
              lastScanResult.outcome === "NOT_FOUND"
                ? lastScanResult.message
                : cardTheme.bannerText}
            </div>

            {!activeCardData.student ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div
                  className={`flex h-20 w-20 items-center justify-center rounded-3xl mb-4 ${
                    stationMode === "LT"
                      ? "bg-blue-50 text-blue-500"
                      : "bg-orange-50 text-orange-500"
                  }`}
                >
                  <CreditCard className="h-10 w-10" />
                </div>
                <div className="text-6xl font-black text-slate-200 tracking-tight mb-2">
                  STT --
                </div>
                <h3 className="text-xl font-black uppercase text-slate-700">
                  {stationMode === "LT"
                    ? "Sẵn sàng quét Trạm Lý Thuyết (LT ▲)"
                    : "Sẵn sàng quét Trạm Thực Hành (TH ▼)"}
                </h3>
                <p className="mt-1.5 max-w-md text-xs sm:text-sm font-medium text-slate-500">
                  Bắn trực tiếp Súng QR vào CCCD gắn chip / mã QR trên Biên bản,
                  hoặc gõ SBD, STT, 4 số cuối CCCD bên dưới.
                </p>
              </div>
            ) : (
              <div className="flex-1 p-4 sm:p-5 flex flex-col justify-between gap-4 overflow-y-auto">
                {/* KHỐI CHÍNH: TRÁI LÀ ẢNH CHÂN DUNG 3x4 CỠ LỚN • PHẢI LÀ STT KHỔNG LỒ & HỌ TÊN */}
                <div className="flex flex-col sm:flex-row items-center sm:items-stretch gap-5">
                  {/* Khung Ảnh Chân Dung 3x4 Cỡ Lớn Rõ Nét */}
                  <div className="flex flex-col items-center shrink-0">
                    <div
                      onClick={() => {
                        if (!portraitFailedMap[activeCardData.student!.cccd]) {
                          setZoomedPortrait({
                            cccd: activeCardData.student!.cccd,
                            name: activeCardData.student!.name,
                            stt: activeCardData.student!.stt,
                            sbd: activeCardData.student!.sbd,
                          });
                        }
                      }}
                      className="group relative w-44 h-58 sm:w-52 sm:h-68 xl:w-56 xl:h-74 overflow-hidden rounded-2xl border-2 border-slate-300 bg-slate-100 shadow-md cursor-pointer"
                      title="Bấm để phóng to ảnh chân dung 3x4"
                    >
                      {!portraitFailedMap[activeCardData.student.cccd] ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/testing/minutes/portrait?cccd=${encodeURIComponent(
                              activeCardData.student.cccd
                            )}`}
                            alt={activeCardData.student.name}
                            onError={() =>
                              setPortraitFailedMap((prev) => ({
                                ...prev,
                                [activeCardData.student!.cccd]: true,
                              }))
                            }
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute bottom-2 right-2 rounded-lg bg-slate-900/70 p-1.5 text-white opacity-0 group-hover:opacity-100 transition">
                            <ZoomIn className="h-4 w-4" />
                          </span>
                        </>
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500">
                          <span className="text-5xl font-black text-slate-400">
                            {getInitials(activeCardData.student.name)}
                          </span>
                          <span className="mt-2 text-xs font-bold uppercase text-slate-400">
                            Chưa có ảnh 3x4
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Khối STT KHỔNG LỒ + Hạng + SBD + Họ Tên + Thông tin chính */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between text-center sm:text-left">
                    <div>
                      {/* Hàng 1: Ô STT KHỔNG LỒ + Khối HẠNG & SBD nổi bật */}
                      <div className="flex flex-wrap items-stretch justify-center sm:justify-start gap-3">
                        {/* Ô STT KHỔNG LỒ */}
                        <div
                          className={`inline-flex flex-col items-center justify-center rounded-2xl px-6 py-2.5 min-w-[136px] ${cardTheme.sttBox}`}
                        >
                          <span className="text-[11px] font-black uppercase tracking-widest opacity-85">
                            SỐ THỨ TỰ
                          </span>
                          <span className="text-6xl sm:text-7xl xl:text-[84px] font-black leading-none tracking-tight">
                            {activeCardData.student.stt || "--"}
                          </span>
                        </div>

                        {/* Cột SBD & Hạng Cỡ Lớn ngay cạnh STT */}
                        <div className="flex flex-col justify-between gap-2">
                          <div className="rounded-xl border-2 border-blue-200 bg-blue-50 px-4 py-2 text-left">
                            <div className="text-[10px] font-black uppercase tracking-wider text-blue-600">
                              SỐ BÁO DANH
                            </div>
                            <div className="text-2xl sm:text-3xl font-black text-blue-950 leading-tight">
                              {activeCardData.student.sbd || "--"}
                            </div>
                          </div>

                          <div
                            className={`rounded-xl border-2 px-4 py-1.5 text-left ${getRankBadgeStyle(
                              activeCardData.student.hang
                            )}`}
                          >
                            <div className="text-[10px] font-black uppercase tracking-wider opacity-75">
                              HẠNG DỰ THI
                            </div>
                            <div className="text-xl sm:text-2xl font-black leading-tight">
                              {activeCardData.student.hang || "--"}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Hàng 2: HỌ VÀ TÊN HỌC VIÊN CỠ LỚN + NHÃN GTL (NẾU CÓ) */}
                      <div className="mt-4">
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                          <h2
                            className={`text-2xl sm:text-3xl xl:text-[34px] font-black uppercase tracking-tight leading-tight ${
                              activeGhepVal ? "text-rose-700" : "text-slate-950"
                            }`}
                          >
                            {activeCardData.student.name}
                          </h2>
                          {activeGhepVal && (
                            <span className="inline-flex items-center rounded-xl bg-rose-600 px-3 py-1 text-xs sm:text-sm font-black text-white shadow-xs">
                              GTL • PET {activeGhepVal}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Hàng 3: Ngày sinh & Số CCCD chữ lớn rõ ràng */}
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                        <div className="text-[11px] font-bold uppercase text-slate-500">
                          Ngày sinh
                        </div>
                        <div className="text-lg sm:text-xl font-black text-slate-900 mt-0.5">
                          {activeCardData.student.dob || "—"}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                        <div className="text-[11px] font-bold uppercase text-slate-500">
                          Số CCCD
                        </div>
                        <div className="text-lg sm:text-xl font-mono font-black text-slate-900 mt-0.5">
                          <span>
                            {activeCardData.student.cccd.slice(0, -4)}
                          </span>
                          <span className="text-blue-700 underline decoration-blue-300 decoration-2 underline-offset-4">
                            {activeCardData.student.cccd.slice(-4)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* KHỐI DƯỚI: NỘI DUNG SÁT HẠCH • ĐƠN VỊ / GV • TRẠNG THÁI DUYỆT TRỰC TIẾP */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-3 border-t border-slate-200">
                  <div className="sm:col-span-5 rounded-xl bg-slate-50 border border-slate-200/90 px-3.5 py-2.5">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Nội dung sát hạch
                    </div>
                    <div className="text-sm font-black text-slate-900 mt-0.5">
                      {activeCardData.student.ndsh || "Sát hạch mới (Đủ môn)"}
                    </div>
                    {activeSubjects && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-extrabold ${
                            activeSubjects.hasLT
                              ? "bg-blue-100 text-blue-800"
                              : "bg-slate-200/70 text-slate-400 line-through"
                          }`}
                        >
                          Lý thuyết
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-extrabold ${
                            activeSubjects.hasHinh
                              ? "bg-amber-100 text-amber-900"
                              : "bg-slate-200/70 text-slate-400 line-through"
                          }`}
                        >
                          Sa hình
                        </span>
                        {!activeSubjects.isMoto && (
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-extrabold ${
                              activeSubjects.hasDuong
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-slate-200/70 text-slate-400 line-through"
                            }`}
                          >
                            Đường trường
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="sm:col-span-3 rounded-xl bg-slate-50 border border-slate-200/90 px-3.5 py-2.5">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Đơn vị / Giáo viên
                    </div>
                    <div className="text-sm font-black text-slate-900 mt-0.5 truncate">
                      {activeCardData.student.shortSchool || "Đại Phát"}
                    </div>
                    <div className="text-xs font-bold text-slate-600 mt-0.5 truncate">
                      {activeCardData.student.gv
                        ? `GV: ${activeCardData.student.gv}`
                        : "GV: —"}
                    </div>
                  </div>

                  <div className="sm:col-span-4 rounded-xl bg-slate-50 border border-slate-200/90 px-3.5 py-2.5 flex flex-col justify-center">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Trạng thái tại trạm {stationMode}
                    </div>
                    {activeCardData.item ? (
                      isApprovedStatus(activeCardData.item.stat) ? (
                        <div className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-black text-white">
                          <ShieldCheck className="h-4 w-4 shrink-0" />
                          <span>
                            ĐÃ DUYỆT (
                            {activeCardData.item.approve_time ||
                              activeCardData.item.time_s}
                            )
                          </span>
                        </div>
                      ) : (
                        <div className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-amber-100 border border-amber-300 px-3 py-1.5 text-xs font-black text-amber-900">
                          <Clock className="h-4 w-4 shrink-0 text-amber-700" />
                          <span>CHỜ DUYỆT ({activeCardData.item.time_s})</span>
                        </div>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          submitGateScan(activeCardData.student!.cccd)
                        }
                        className={`mt-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black text-white shadow-xs transition cursor-pointer ${
                          stationMode === "LT"
                            ? "bg-blue-600 hover:bg-blue-700"
                            : "bg-orange-600 hover:bg-orange-700"
                        }`}
                      >
                        <UserCheck className="h-4 w-4" />
                        QUÉT VÀO TRẠM {stationMode}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* THANH NHẬP MÃ / SÚNG QR / CAMERA QR ĐẶT GỌN PHÍA DƯỚI THẺ (NHƯ BẢN DESKTOP GỐC) */}
          <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitGateScan(manualCode);
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <QrCode
                  className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 ${
                    stationMode === "LT" ? "text-blue-600" : "text-orange-600"
                  }`}
                />
                <input
                  ref={manualInputRef}
                  data-gate-input="true"
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  type="text"
                  value={manualCode}
                  onFocus={() => setIsInputFocused(true)}
                  onBlur={() => setIsInputFocused(false)}
                  onChange={(e) => handleGateInputChange(e.target.value)}
                  placeholder="Đang khóa nhận Súng QR tại đây — hoặc gõ SBD, STT, 4 số cuối CCCD ➔ Enter"
                  className={`w-full rounded-xl border-2 pl-11 pr-36 py-2.5 text-base font-extrabold text-slate-900 placeholder:text-xs sm:placeholder:text-sm placeholder:font-semibold placeholder:text-slate-400 focus:outline-none transition ${
                    isInputFocused
                      ? "border-emerald-500 bg-white ring-2 ring-emerald-500/15"
                      : "border-slate-300 bg-slate-50"
                  }`}
                />
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  {manualCode && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => {
                        setManualCode("");
                        focusScannerInput();
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={focusScannerInput}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-black uppercase cursor-pointer ${
                      isInputFocused
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-amber-50 text-amber-800 border border-amber-300"
                    }`}
                    title="Tâm điểm Súng QR đang đặt tại ô này"
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isInputFocused
                          ? "bg-emerald-500 animate-pulse"
                          : "bg-amber-500"
                      }`}
                    />
                    {isInputFocused ? "NHẬN SÚNG QR" : "BẤM ĐỂ QUÉT"}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isScanning || !manualCode.trim()}
                className={`rounded-xl px-5 py-2.5 text-xs sm:text-sm font-black uppercase tracking-wider text-white shadow-xs transition shrink-0 disabled:opacity-50 cursor-pointer ${
                  stationMode === "LT"
                    ? "bg-blue-600 hover:bg-blue-700"
                    : "bg-orange-600 hover:bg-orange-700"
                }`}
              >
                {isScanning ? "Đang xử lý..." : `CHECK ${stationMode}`}
              </button>

              <button
                type="button"
                onClick={() => setCameraOpen((prev) => !prev)}
                title="Mở Camera thiết bị để quét QR CCCD / QR Biên bản"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition shrink-0 cursor-pointer ${
                  cameraOpen
                    ? "border-rose-300 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {cameraOpen ? (
                  <>
                    <CameraOff className="h-4 w-4" />
                    Tắt Cam
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4 text-blue-600" />
                    Camera QR
                  </>
                )}
              </button>
            </form>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                <Keyboard className="h-3.5 w-3.5" />
                Súng QR: Tự nhận toàn trang (Chống lỗi Unikey/EVKey)
              </span>
              {lastScanResult && lastScanResult.outcome !== "AMBIGUOUS" ? (
                <span
                  className={`font-extrabold ${
                    lastScanResult.outcome === "SUCCESS"
                      ? "text-emerald-700"
                      : lastScanResult.outcome === "ALREADY_SCANNED"
                      ? "text-amber-700"
                      : "text-rose-600"
                  }`}
                >
                  {lastScanResult.message}
                </span>
              ) : (
                <span>Nhận: QR CCCD • QR STT Biên bản • SBD • 4 số cuối</span>
              )}
            </div>

            {cameraOpen && (
              <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-950 p-2 text-white">
                {cameraError ? (
                  <div className="p-3 text-xs font-semibold text-rose-400">
                    {cameraError}
                  </div>
                ) : (
                  <div className="relative overflow-hidden rounded-lg aspect-video max-h-48 mx-auto bg-black">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="h-full w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-emerald-400/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
                    <div className="absolute bottom-1.5 left-2 right-2 text-center text-[11px] font-bold text-emerald-300 bg-slate-950/75 rounded-lg py-0.5">
                      Đưa mã QR CCCD hoặc Trang 2 Biên bản vào khung xanh
                    </div>
                  </div>
                )}
                <canvas ref={canvasRef} className="hidden" />
              </div>
            )}
          </div>
        </div>

        {/* CỘT PHẢI (3/12): DANH SÁCH THÍ SINH KỲ THI (TÌM & QUÉT 1 CHẠM KHI THẺ MỜ) */}
        <div className="lg:col-span-3 flex flex-col rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden min-h-[320px] lg:min-h-0">
          <div className="border-b border-slate-100 px-3 py-2 bg-slate-50 space-y-2 shrink-0">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                DS Kỳ thi ({filteredRightStudents.length}/
                {snapshot.students.length})
              </h3>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                data-allow-focus="true"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Tìm SBD, STT, Tên, CCCD (Esc về ô quét)..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 py-1.5 text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
              {studentSearch && (
                <button
                  type="button"
                  onClick={() => setStudentSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: "ALL", label: "Tất cả" },
                  { id: "UNSCANNED", label: "Chưa quét" },
                  { id: "PENDING", label: "Chờ" },
                  { id: "DONE", label: "Duyệt" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStudentListFilter(f.id)}
                  className={`rounded-md py-1 text-[10.5px] font-extrabold transition cursor-pointer ${
                    studentListFilter === f.id
                      ? "bg-blue-600 text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-slate-100">
            {filteredRightStudents.length === 0 ? (
              <div className="p-6 text-center text-xs font-medium text-slate-400">
                Không tìm thấy thí sinh phù hợp.
              </div>
            ) : (
              filteredRightStudents.slice(0, 350).map((stu) => {
                const scannedItem = stationScannedMap.get(stu.cccd);
                const approved = scannedItem
                  ? isApprovedStatus(scannedItem.stat)
                  : false;
                const isSelected = activeCardData.student?.cccd === stu.cccd;
                return (
                  <div
                    key={stu.cccd}
                    onClick={() => setPreviewStudentCccd(stu.cccd)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 cursor-pointer transition ${
                      isSelected
                        ? "bg-blue-50 ring-1 ring-inset ring-blue-300"
                        : approved
                        ? "bg-emerald-50/50 hover:bg-emerald-50"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex h-8 min-w-[34px] px-1 items-center justify-center rounded-lg bg-slate-900 text-xs font-black text-white shrink-0">
                        {stu.stt}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span
                            className={`text-xs font-extrabold truncate ${
                              stu.ghep ? "text-rose-700" : "text-slate-900"
                            }`}
                          >
                            {stu.name}
                          </span>
                          {stu.ghep && (
                            <span className="rounded bg-rose-100 px-1 py-0 text-[9px] font-black text-rose-700 shrink-0">
                              GTL
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          SBD <strong>{stu.sbd || "—"}</strong> •{" "}
                          <strong className="text-slate-700">{stu.hang}</strong>{" "}
                          • ...{stu.cccd.slice(-4)}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {scannedItem ? (
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-1 text-[10.5px] font-extrabold ${
                            approved
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {approved ? "✓ Duyệt" : "● Chờ"}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            submitGateScan(stu.cccd);
                          }}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-black text-white shadow-2xs transition cursor-pointer ${
                            stationMode === "LT"
                              ? "bg-blue-600 hover:bg-blue-700"
                              : "bg-orange-600 hover:bg-orange-700"
                          }`}
                        >
                          + {stationMode}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

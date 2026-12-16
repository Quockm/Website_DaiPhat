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
import { QRCodeCanvas } from "qrcode.react";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  Bike,
  Building2,
  Car,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  CloudUpload,
  Database,
  Download,
  ListFilter,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  User,
  UserCheck,
  UserX,
  Users,
  X,
} from "lucide-react";
import {
  isApprovedStatus,
  isGroup1Candidate,
  isMotoHang,
  isTienThanhSchool,
  parseNdshSubjects,
  type CheckinItem,
  type CheckinStatusEntry,
} from "@/lib/testing-utils";
import { stripLeadingZeros } from "@/lib/testing-minutes-config";
import {
  CHECKIN_BOARD_MODES,
  type CheckinBoardMode,
  type LiveCheckinSnapshotDto,
  type LiveCheckinStudentDto,
} from "@/lib/testing-checkin-types";
import { ActionMenu } from "@/components/ui/action-menu";

type ColumnTab = "pending" | "done" | "error";

interface UndoActionState {
  idx: number;
  studentName: string;
  prevStatus: "PENDING" | "DONE" | "ERROR";
  newStatus: "PENDING" | "DONE" | "ERROR";
  expiresAt: number;
}

interface StudentAttendanceEval {
  subj: ReturnType<typeof parseNdshSubjects>;
  ltInfo: { stat: string; scanTime: string; approveTime: string; idx?: number };
  thInfo: { stat: string; scanTime: string; approveTime: string; idx?: number };
  isK: boolean;
  ltScanned: boolean;
  thScanned: boolean;
  ltApproved: boolean;
  thApproved: boolean;
  hasError: boolean;
  isScanned: boolean;
  isApproved: boolean;
}

function isHangA1Only(hang?: string): boolean {
  const h = String(hang || "")
    .trim()
    .toUpperCase();
  return h === "A1" || h === "A1M" || h === "A.03" || h.startsWith("A1");
}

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

function getRankPillStyle(hang?: string): string {
  const h = String(hang || "").trim().toUpperCase();
  if (h === "A1" || h === "A1M" || h.startsWith("A1")) {
    return "bg-sky-100 text-sky-900 border border-sky-300";
  }
  if (h === "A" || h === "AM" || h.startsWith("A")) {
    return "bg-violet-100 text-violet-900 border border-violet-300";
  }
  if (h === "B.01" || h === "B01" || h === "B11" || h === "B1") {
    return "bg-cyan-100 text-cyan-900 border border-cyan-300";
  }
  if (h === "B" || h === "B2") {
    return "bg-indigo-100 text-indigo-900 border border-indigo-300";
  }
  if (h.startsWith("C")) {
    return "bg-amber-100 text-amber-900 border border-amber-300";
  }
  return "bg-slate-100 text-slate-800 border border-slate-300";
}

function normalizeSearchStr(str: string): string {
  return (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function isDaiPhatSchool(schoolName?: string): boolean {
  if (!schoolName) return true;
  return !isTienThanhSchool(schoolName);
}

function cleanScanTimeDisplay(raw?: string): string {
  const s = String(raw || "")
    .replace(/Ok/gi, "")
    .replace(/[()]/g, "")
    .trim();
  return s || String(raw || "").trim() || "--:--";
}

function detectInitialBoardMode(
  urlMode: string | null,
  students: LiveCheckinStudentDto[]
): CheckinBoardMode {
  if (
    urlMode === "oto-daiphat" ||
    urlMode === "oto-tienthanh" ||
    urlMode === "oto-all" ||
    urlMode === "moto" ||
    urlMode === "moto-a1"
  ) {
    return urlMode;
  }

  let motoCnt = 0;
  let otoDpCnt = 0;
  let otoTtCnt = 0;
  for (const s of students) {
    if (isMotoHang(s.hang)) {
      motoCnt++;
    } else if (isTienThanhSchool(s.school)) {
      otoTtCnt++;
    } else {
      otoDpCnt++;
    }
  }

  if (motoCnt > otoDpCnt + otoTtCnt) return "moto";
  if (otoDpCnt > 0 && otoTtCnt > 0) return "oto-all";
  if (otoTtCnt > 0 && otoDpCnt === 0) return "oto-tienthanh";
  return "oto-daiphat";
}

export function TestingCheckinClient({
  initialSnapshot,
}: {
  initialSnapshot: LiveCheckinSnapshotDto;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isFullscreenUrl = searchParams?.get("fullscreen") === "1";

  const [snapshot, setSnapshot] =
    useState<LiveCheckinSnapshotDto>(initialSnapshot);
  const [boardMode, setBoardMode] = useState<CheckinBoardMode>(() =>
    detectInitialBoardMode(
      searchParams?.get("mode") || null,
      initialSnapshot.students || []
    )
  );
  const [customUnitFilter, setCustomUnitFilter] = useState<string>("");

  // Tabs riêng cho 2 cột
  const [col1Tab, setCol1Tab] = useState<ColumnTab>("pending");
  const [col2Tab, setCol2Tab] = useState<ColumnTab>("pending");

  // Cài đặt chạm thẻ 1 chạm duyệt nhanh cho Máy tính bảng
  const [oneTapCardApprove, setOneTapCardApprove] = useState<boolean>(true);
  const [confirmBulkKey, setConfirmBulkKey] = useState<string | null>(null);

  // Bộ lọc trực tiếp trên Bàn Duyệt Admin (Hạng thực tế • Trạm LT/TH • Tìm nhanh)
  const [boardRankFilter, setBoardRankFilter] = useState<string>("ALL");
  const [boardStationFilter, setBoardStationFilter] = useState<
    "ALL" | "LT" | "TH"
  >("ALL");
  const [boardSearch, setBoardSearch] = useState<string>("");
  const [portraitErrorMap, setPortraitErrorMap] = useState<
    Record<string, boolean>
  >({});

  // Theo dõi thẻ NEW vừa quét vào từ cổng
  const knownPendingIdsRef = useRef<Set<number>>(
    new Set([
      ...(initialSnapshot.checkin?.lt_pending || []).map((x) => x.idx),
      ...(initialSnapshot.checkin?.th_pending || []).map((x) => x.idx),
    ])
  );
  const [newArrivalIds, setNewArrivalIds] = useState<Set<number>>(new Set());

  // Trạng thái mạng & đồng bộ SQL Realtime (SSE)
  const [selectedExamDate, setSelectedExamDate] = useState<string>(
    initialSnapshot.activeExamDate || ""
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    Boolean(initialSnapshot.dbConnected)
  );
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [syncErrorText, setSyncErrorText] = useState<string | null>(null);

  // Toast & Undo nhanh 1 chạm
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error" | "info";
  } | null>(null);
  const [undoState, setUndoState] = useState<UndoActionState | null>(null);

  // Ngăn kéo Danh sách tổng & Tra cứu
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [quickLookupInput, setQuickLookupInput] = useState("");
  const [totalSearch, setTotalSearch] = useState("");
  const [totalGvFilter, setTotalGvFilter] = useState("");
  const [totalStatusFilter, setTotalStatusFilter] = useState<
    "ALL" | "APPROVED" | "PENDING" | "ABSENT"
  >("ALL");
  const [selectedStudentCccd, setSelectedStudentCccd] = useState<string>("");
  const [addingManualMode, setAddingManualMode] = useState<"LT" | "TH" | null>(
    null
  );

  // Modals: Thống kê GV, DS Vắng, Xem Mã VietQR, Nạp Kỳ Thi DEMO1
  const [gvModalOpen, setGvModalOpen] = useState(false);
  const [absentModalOpen, setAbsentModalOpen] = useState(false);
  const [absentGvFilter, setAbsentGvFilter] = useState("");
  const [absentTypeFilter, setAbsentTypeFilter] = useState<
    "all" | "unscanned" | "unapproved" | "error"
  >("all");
  const [qrStudentModal, setQrStudentModal] =
    useState<LiveCheckinStudentDto | null>(null);
  const [demo1ModalOpen, setDemo1ModalOpen] = useState(false);
  const [selectedPushDate, setSelectedPushDate] = useState<string>(
    initialSnapshot.examDateOptions?.[0]?.value || ""
  );
  const [clearCheckinOnPush, setClearCheckinOnPush] = useState(true);
  const [pushingDemo1, setPushingDemo1] = useState(false);

  const showToast = useCallback(
    (message: string, type: "success" | "error" | "info" = "success") => {
      setToast({ message, type });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!undoState) return;
    const remain = Math.max(500, undoState.expiresAt - Date.now());
    const t = setTimeout(() => setUndoState(null), remain);
    return () => clearTimeout(t);
  }, [undoState]);

  useEffect(() => {
    if (!confirmBulkKey) return;
    const t = setTimeout(() => setConfirmBulkKey(null), 4000);
    return () => clearTimeout(t);
  }, [confirmBulkKey]);

  const handleSelectBoardMode = (nextMode: CheckinBoardMode) => {
    setBoardMode(nextMode);
    setBoardRankFilter("ALL");
    setConfirmBulkKey(null);
    const sp = new URLSearchParams(searchParams?.toString() || "");
    sp.set("mode", nextMode);
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
  };

  const toggleTabletFullscreen = () => {
    const sp = new URLSearchParams(searchParams?.toString() || "");
    if (isFullscreenUrl) {
      sp.delete("fullscreen");
    } else {
      sp.set("fullscreen", "1");
    }
    const qs = sp.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname || "/exams/checkin", {
      scroll: false,
    });
  };

  // Danh sách ngày thi duy nhất từ SQL Server (gộp theo ngày DD-MM-YYYY)
  const uniqueDateOptions = useMemo(() => {
    const map = new Map<
      string,
      { date: string; total: number; moto: number; oto: number }
    >();
    for (const opt of snapshot.examDateOptions || []) {
      if (!opt.date) continue;
      // Chỉ cộng từ các dòng có school cụ thể hoặc dòng đơn để không nhân đôi dòng "Tất cả N đơn vị"
      const cur = map.get(opt.date);
      if (!cur) {
        map.set(opt.date, {
          date: opt.date,
          total: opt.totalCount,
          moto: opt.motoCount,
          oto: opt.otoCount,
        });
      } else if (!opt.value.includes("|")) {
        // Dòng tổng hợp cả ngày của getTestingMinutesExamDates có sẵn tổng chuẩn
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

  // Fetch Live Snapshot trực tiếp từ SQL Server
  const fetchLiveSnapshot = useCallback(
    async (
      forceReload = false,
      targetDateOverride?: string,
      isDateSwitch = false
    ) => {
      if (forceReload) setIsRefreshing(true);
      const dateToLoad =
        targetDateOverride !== undefined
          ? targetDateOverride
          : selectedExamDate;
      try {
        const qs = new URLSearchParams();
        if (dateToLoad) qs.set("examDate", dateToLoad);
        if (forceReload) qs.set("reload", "1");
        const url = `/api/testing/checkin${
          qs.toString() ? `?${qs.toString()}` : ""
        }`;

        const res = await fetch(url, { cache: "no-store" });
        const data = (await res.json()) as LiveCheckinSnapshotDto;
        if (!res.ok || data.status !== "success") {
          throw new Error(data.message || "Lỗi đồng bộ dữ liệu Check-in SQL");
        }

        const incomingPending = [
          ...(data.checkin?.lt_pending || []),
          ...(data.checkin?.th_pending || []),
        ];
        const nextKnown = new Set<number>();

        setNewArrivalIds((prevArrivals) => {
          const newlyDetected = new Set<number>(prevArrivals);
          if (targetDateOverride !== undefined || isDateSwitch) {
            newlyDetected.clear();
          } else {
            for (const it of incomingPending) {
              if (!knownPendingIdsRef.current.has(it.idx)) {
                newlyDetected.add(it.idx);
              }
            }
          }
          for (const it of incomingPending) {
            nextKnown.add(it.idx);
          }
          for (const oldId of Array.from(newlyDetected)) {
            if (!nextKnown.has(oldId)) newlyDetected.delete(oldId);
          }
          return newlyDetected;
        });

        knownPendingIdsRef.current = nextKnown;
        setSnapshot(data);
        if (data.activeExamDate && data.activeExamDate !== selectedExamDate) {
          setSelectedExamDate(data.activeExamDate);
        }
        if (
          isDateSwitch ||
          (targetDateOverride !== undefined && !searchParams?.get("mode"))
        ) {
          setBoardMode(detectInitialBoardMode(null, data.students || []));
          setBoardRankFilter("ALL");
          setBoardStationFilter("ALL");
          setBoardSearch("");
          setCustomUnitFilter("");
        }
        setIsOnline(Boolean(data.dbConnected));
        setSyncErrorText(null);
        if (forceReload) {
          showToast(
            `Đã làm mới trực tiếp từ SQL Server (kỳ ${data.activeExamDate})!`,
            "success"
          );
        }
      } catch (err: any) {
        setIsOnline(false);
        setSyncErrorText(err?.message || "Mất kết nối máy chủ");
        if (forceReload) {
          showToast(err?.message || "Không thể tải lại dữ liệu.", "error");
        }
      } finally {
        if (forceReload) setIsRefreshing(false);
      }
    },
    [searchParams, selectedExamDate, showToast]
  );

  const handleExamDateChange = async (newDate: string) => {
    setSelectedExamDate(newDate);
    setSelectedStudentCccd("");
    setBoardRankFilter("ALL");
    setBoardStationFilter("ALL");
    setBoardSearch("");
    setCustomUnitFilter("");
    const sp = new URLSearchParams(searchParams?.toString() || "");
    if (newDate) sp.set("examDate", newDate);
    else sp.delete("examDate");
    sp.delete("mode");
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
    await fetchLiveSnapshot(false, newDate, true);
  };

  // Kết nối luồng Realtime SSE + Fallback Poll 8 giây
  useEffect(() => {
    const qs = selectedExamDate
      ? `?examDate=${encodeURIComponent(selectedExamDate)}`
      : "";
    const es = new EventSource(`/api/testing/checkin/stream${qs}`);

    es.addEventListener("connected", () => {
      setSseConnected(true);
      setIsOnline(true);
    });

    es.addEventListener("checkin-change", () => {
      void fetchLiveSnapshot(false);
    });

    es.onerror = () => {
      setSseConnected(false);
    };

    const fallbackTimer = setInterval(() => {
      void fetchLiveSnapshot(false);
    }, 8000);

    return () => {
      es.close();
      setSseConnected(false);
      clearInterval(fallbackTimer);
    };
  }, [fetchLiveSnapshot, selectedExamDate]);

  // Bản đồ tra cứu nhanh học viên theo CCCD / SBD
  const studentLookupMaps = useMemo(() => {
    const byExact = new Map<string, LiveCheckinStudentDto>();
    const byNoZero = new Map<string, LiveCheckinStudentDto>();
    const bySbd = new Map<string, LiveCheckinStudentDto>();

    for (const s of snapshot.students || []) {
      if (s.cccd) {
        byExact.set(s.cccd, s);
        const nz = stripLeadingZeros(s.cccd);
        if (nz) byNoZero.set(nz, s);
      }
      if (s.sbd) {
        bySbd.set(s.sbd.trim(), s);
      }
    }
    return { byExact, byNoZero, bySbd };
  }, [snapshot.students]);

  const findStudentForItem = useCallback(
    (item?: CheckinItem | null): LiveCheckinStudentDto | undefined => {
      if (!item) return undefined;
      const c = String(item.cccd || "").trim();
      const nz = stripLeadingZeros(c);
      return (
        (c ? studentLookupMaps.byExact.get(c) : undefined) ||
        (nz ? studentLookupMaps.byNoZero.get(nz) : undefined) ||
        (item.sbd ? studentLookupMaps.bySbd.get(item.sbd.trim()) : undefined)
      );
    },
    [studentLookupMaps]
  );

  // Lọc tập học viên thuộc Chế độ Bảng đang chọn (khớp chính xác 5 trang gốc)
  const activeModeStudents = useMemo(() => {
    const all = snapshot.students || [];
    return all.filter((s) => {
      const moto = isMotoHang(s.hang);
      if (boardMode === "moto") {
        return moto;
      }
      if (boardMode === "moto-a1") {
        return moto && isHangA1Only(s.hang);
      }
      // Các chế độ Ô tô
      if (moto) return false;
      if (boardMode === "oto-daiphat") {
        if (customUnitFilter) {
          return s.school.toUpperCase() === customUnitFilter.toUpperCase();
        }
        return isDaiPhatSchool(s.school);
      }
      if (boardMode === "oto-tienthanh") {
        if (customUnitFilter) {
          return s.school.toUpperCase() === customUnitFilter.toUpperCase();
        }
        return isTienThanhSchool(s.school);
      }
      return true; // oto-all
    });
  }, [boardMode, customUnitFilter, snapshot.students]);

  const activeModeCccdSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of activeModeStudents) {
      if (s.cccd) {
        set.add(s.cccd);
        const nz = stripLeadingZeros(s.cccd);
        if (nz) set.add(nz);
      }
    }
    return set;
  }, [activeModeStudents]);

  // Đếm số lần quét CCCD để cảnh báo [ TRÙNG ]
  const cccdScanCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const ci = snapshot.checkin;
    if (!ci) return counts;
    const allItems = [
      ...(ci.lt_pending || []),
      ...(ci.lt_done || []),
      ...(ci.lt_error || []),
      ...(ci.th_pending || []),
      ...(ci.th_done || []),
      ...(ci.th_error || []),
    ];
    for (const it of allItems) {
      if (it.cccd) {
        counts[it.cccd] = (counts[it.cccd] || 0) + 1;
      }
    }
    return counts;
  }, [snapshot.checkin]);

  // Đánh giá trạng thái điểm danh của từng học viên (khớp 1:1 với evaluateStudentAttendance bản gốc)
  const evaluateAttendance = useCallback(
    (s: LiveCheckinStudentDto): StudentAttendanceEval => {
      const subj = parseNdshSubjects(s.ndsh, s.hang);
      const st =
        snapshot.status_map?.[s.cccd] ||
        snapshot.status_map?.[stripLeadingZeros(s.cccd)] ||
        {};

      const resolveRoomDetail = (type: "LT" | "TH") => {
        let stat = "VẮNG";
        let scanTime = "";
        let approveTime = "";
        let idx: number | undefined;

        for (const [k, val] of Object.entries(st)) {
          const isMatch =
            k === type ||
            (type === "LT"
              ? k.includes("LT") || (k.includes("UP") && !k.includes("TH"))
              : k.includes("TH") || (k.includes("DOWN") && !k.includes("LT")));
          if (!isMatch || !val) continue;
          const entry = val as CheckinStatusEntry;
          if (entry.time && !scanTime) {
            scanTime = cleanScanTimeDisplay(entry.time);
          }
          if (entry.approve_time) approveTime = entry.approve_time;
          if (isApprovedStatus(entry.stat)) {
            stat = entry.stat;
            if (entry.time) scanTime = cleanScanTimeDisplay(entry.time);
            break;
          }
          if (entry.stat && stat === "VẮNG") {
            stat = entry.stat;
          }
        }

        const ci = snapshot.checkin;
        if (ci) {
          const buckets =
            type === "LT"
              ? [...ci.lt_done, ...ci.lt_pending, ...ci.lt_error]
              : [...ci.th_done, ...ci.th_pending, ...ci.th_error];
          const found = buckets.find(
            (x) =>
              x.cccd === s.cccd ||
              stripLeadingZeros(x.cccd) === stripLeadingZeros(s.cccd)
          );
          if (found) {
            idx = found.idx;
            if (found.time_s) scanTime = cleanScanTimeDisplay(found.time_s);
            if (found.approve_time) approveTime = found.approve_time;
            if (stat === "VẮNG") stat = found.stat || "PENDING";
          }
        }

        return { stat, scanTime, approveTime, idx };
      };

      const ltInfo = resolveRoomDetail("LT");
      const thInfo = resolveRoomDetail("TH");
      const isK = String(s.note || "").trim().toLowerCase() === "k";

      const ltScanned = ltInfo.stat !== "VẮNG";
      const thScanned = thInfo.stat !== "VẮNG";
      const ltApproved = isApprovedStatus(ltInfo.stat) || isK;
      const thApproved = isApprovedStatus(thInfo.stat);
      const hasError = ltInfo.stat === "ERROR" || thInfo.stat === "ERROR";

      const isScanned = ltScanned || thScanned || isK;
      const isApproved = ltApproved || thApproved || isK;

      return {
        subj,
        ltInfo,
        thInfo,
        isK,
        ltScanned,
        thScanned,
        ltApproved,
        thApproved,
        hasError,
        isScanned,
        isApproved,
      };
    },
    [snapshot.checkin, snapshot.status_map]
  );

  // Optimistic cập nhật trạng thái tức thì 0ms khi bấm trên máy tính bảng
  const mutateItemStatusOptimistic = useCallback(
    async (
      item: CheckinItem,
      newStatus: "DONE" | "ERROR" | "PENDING",
      recordUndo = true
    ) => {
      const prevStatus: "DONE" | "ERROR" | "PENDING" = isApprovedStatus(
        item.stat
      )
        ? "DONE"
        : item.stat === "ERROR"
        ? "ERROR"
        : "PENDING";

      if (prevStatus === newStatus) return;

      const nowStr = new Date().toLocaleTimeString("vi-VN", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      // Cập nhật giao diện ngay lập tức (0ms)
      setSnapshot((prev) => {
        const cloneBuckets = {
          lt_pending: [...prev.checkin.lt_pending],
          lt_done: [...prev.checkin.lt_done],
          lt_error: [...prev.checkin.lt_error],
          th_pending: [...prev.checkin.th_pending],
          th_done: [...prev.checkin.th_done],
          th_error: [...prev.checkin.th_error],
        };

        let moved: CheckinItem | null = null;
        let prefix: "lt" | "th" = "lt";
        for (const k of Object.keys(cloneBuckets) as Array<
          keyof typeof cloneBuckets
        >) {
          const arr = cloneBuckets[k];
          const pos = arr.findIndex((x) => x.idx === item.idx);
          if (pos !== -1) {
            moved = { ...arr[pos] };
            arr.splice(pos, 1);
            prefix = k.startsWith("th_") ? "th" : "lt";
            break;
          }
        }
        if (!moved) return prev;

        moved.stat = newStatus === "PENDING" ? "" : newStatus;
        moved.approve_time = newStatus === "DONE" ? nowStr : "";

        const destKey = `${prefix}_${
          newStatus === "DONE"
            ? "done"
            : newStatus === "ERROR"
            ? "error"
            : "pending"
        }` as keyof typeof cloneBuckets;
        cloneBuckets[destKey].unshift(moved);

        const nextStatusMap = { ...prev.status_map };
        if (moved.cccd) {
          const curSt = { ...(nextStatusMap[moved.cccd] || {}) };
          const loai = moved.loai || prefix.toUpperCase();
          const canon =
            loai.includes("TH") ||
            (loai.includes("DOWN") && !loai.includes("LT"))
              ? "TH"
              : "LT";
          const entry: CheckinStatusEntry = {
            stat: newStatus,
            time: moved.time_s,
            approve_time: moved.approve_time,
          };
          curSt[loai] = entry;
          curSt[canon] = entry;
          nextStatusMap[moved.cccd] = curSt;
        }

        const doneCccds = new Set<string>();
        for (const d of [...cloneBuckets.lt_done, ...cloneBuckets.th_done]) {
          if (d.cccd) doneCccds.add(d.cccd);
        }

        return {
          ...prev,
          checkin: {
            ...cloneBuckets,
            stats: {
              ...prev.checkin.stats,
              done: doneCccds.size,
              vang: Math.max(0, prev.checkin.stats.hs - doneCccds.size),
            },
          },
          status_map: nextStatusMap,
        };
      });

      if (newStatus !== "PENDING") {
        setNewArrivalIds((prev) => {
          if (!prev.has(item.idx)) return prev;
          const next = new Set(prev);
          next.delete(item.idx);
          return next;
        });
      }

      if (recordUndo) {
        setUndoState({
          idx: item.idx,
          studentName: item.name,
          prevStatus,
          newStatus,
          expiresAt: Date.now() + 6000,
        });
      }

      try {
        const res = await fetch("/api/testing/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_status",
            idx: item.idx,
            new_status: newStatus,
          }),
        });
        const json = await res.json();
        if (!res.ok || json.status !== "success") {
          throw new Error(json.message || "Không thể cập nhật trạng thái");
        }
      } catch (err: any) {
        showToast(
          err?.message || "Lỗi kết nối khi lưu trạng thái, đang đồng bộ lại...",
          "error"
        );
        void fetchLiveSnapshot(false);
      }
    },
    [fetchLiveSnapshot, showToast]
  );

  const handleUndoLastAction = async () => {
    if (!undoState) return;
    const targetIdx = undoState.idx;
    const revertTo = undoState.prevStatus;
    setUndoState(null);

    const ci = snapshot.checkin;
    const allItems = [
      ...ci.lt_pending,
      ...ci.lt_done,
      ...ci.lt_error,
      ...ci.th_pending,
      ...ci.th_done,
      ...ci.th_error,
    ];
    const found = allItems.find((x) => x.idx === targetIdx);
    if (found) {
      await mutateItemStatusOptimistic(found, revertTo, false);
      showToast(`Đã hoàn tác trạng thái của ${found.name}.`, "info");
    }
  };

  const handleBulkApproveGroup = async (
    groupKey: string,
    items: CheckinItem[]
  ) => {
    if (items.length === 0) return;
    if (confirmBulkKey !== groupKey) {
      setConfirmBulkKey(groupKey);
      return;
    }
    setConfirmBulkKey(null);

    const indices = items.map((x) => x.idx);
    // Optimistic duyệt toàn bộ nhóm
    for (const it of items) {
      void mutateItemStatusOptimistic(it, "DONE", false);
    }

    try {
      const res = await fetch("/api/testing/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_update_status",
          indices,
          new_status: "DONE",
        }),
      });
      const json = await res.json();
      if (!res.ok || json.status !== "success") {
        throw new Error(json.message || "Lỗi duyệt hàng loạt");
      }
      showToast(`Đã duyệt nhanh ${indices.length} học viên!`, "success");
    } catch (err: any) {
      showToast(err?.message || "Lỗi duyệt hàng loạt", "error");
      void fetchLiveSnapshot(false);
    }
  };

  const handleManualAdd = async (cccd: string, mode: "LT" | "TH") => {
    if (!cccd || addingManualMode) return;
    setAddingManualMode(mode);
    try {
      const res = await fetch("/api/testing/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "manual_add",
          examDate: selectedExamDate,
          cccd,
          mode,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.status !== "success") {
        throw new Error(json.message || `Không thể thêm vào ${mode}`);
      }
      showToast(json.message || `Đã thêm & duyệt ${mode}!`, "success");
      await fetchLiveSnapshot(false);
    } catch (err: any) {
      showToast(err?.message || "Lỗi thêm Check-in thủ công", "error");
    } finally {
      setAddingManualMode(null);
    }
  };

  const handleImportLegacyDemo1 = async () => {
    if (pushingDemo1) return;
    setPushingDemo1(true);
    try {
      const res = await fetch("/api/testing/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "import_legacy_demo1",
          overrideExamDate: selectedPushDate || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.status !== "success") {
        throw new Error(json.message || "Không thể nhập dữ liệu từ Sheet cũ");
      }
      setDemo1ModalOpen(false);
      await fetchLiveSnapshot(true);
      showToast(
        json.message || "Đã nhập dữ liệu lịch sử từ Sheet cũ vào SQL Server!",
        "success"
      );
    } catch (err: any) {
      showToast(err?.message || "Lỗi nhập dữ liệu từ Sheet cũ", "error");
    } finally {
      setPushingDemo1(false);
    }
  };

  // Đếm số lượng học viên thực tế theo từng Chế độ Bảng trong kỳ thi đang chọn
  const modeStudentCounts = useMemo(() => {
    const counts: Record<CheckinBoardMode, number> = {
      "oto-daiphat": 0,
      "oto-tienthanh": 0,
      "oto-all": 0,
      moto: 0,
      "moto-a1": 0,
    };
    for (const s of snapshot.students || []) {
      const moto = isMotoHang(s.hang);
      if (moto) {
        counts.moto += 1;
        if (isHangA1Only(s.hang)) counts["moto-a1"] += 1;
      } else {
        counts["oto-all"] += 1;
        if (isTienThanhSchool(s.school)) counts["oto-tienthanh"] += 1;
        else counts["oto-daiphat"] += 1;
      }
    }
    return counts;
  }, [snapshot.students]);

  // Danh sách các Hạng thực tế có trong Chế độ đang xem (VD: A1m, Am hoặc B, B.01, C1) kèm số lượng Chờ / Duyệt
  const availableBoardRanks = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        studentTotal: number;
        pendingCount: number;
        doneCount: number;
      }
    >();

    for (const s of activeModeStudents) {
      const rawH = String(s.hang || "").trim();
      if (!rawH) continue;
      const key = rawH.toUpperCase();
      const cur = map.get(key);
      if (cur) {
        cur.studentTotal += 1;
      } else {
        map.set(key, {
          key,
          label: rawH,
          studentTotal: 1,
          pendingCount: 0,
          doneCount: 0,
        });
      }
    }

    const ci = snapshot.checkin;
    const countBucket = (items: CheckinItem[], type: "pending" | "done") => {
      for (const it of items || []) {
        const stud = findStudentForItem(it);
        const rawH = String(it.hang || stud?.hang || "").trim();
        if (!rawH) continue;
        const moto = isMotoHang(rawH);
        if (boardMode === "moto" && !moto) continue;
        if (boardMode === "moto-a1" && (!moto || !isHangA1Only(rawH))) continue;
        if (!boardMode.startsWith("moto")) {
          if (moto) continue;
          if (
            (boardMode === "oto-daiphat" || boardMode === "oto-tienthanh") &&
            snapshot.students.length > 0 &&
            !activeModeCccdSet.has(it.cccd) &&
            !activeModeCccdSet.has(stripLeadingZeros(it.cccd))
          ) {
            continue;
          }
        }
        const key = rawH.toUpperCase();
        let cur = map.get(key);
        if (!cur) {
          cur = {
            key,
            label: rawH,
            studentTotal: 0,
            pendingCount: 0,
            doneCount: 0,
          };
          map.set(key, cur);
        }
        if (type === "pending") cur.pendingCount += 1;
        else cur.doneCount += 1;
      }
    };

    if (boardStationFilter !== "TH") {
      countBucket(ci.lt_pending, "pending");
      countBucket(ci.lt_done, "done");
    }
    if (boardStationFilter !== "LT") {
      countBucket(ci.th_pending, "pending");
      countBucket(ci.th_done, "done");
    }

    return Array.from(map.values()).sort((a, b) => compareRanks(a.key, b.key));
  }, [
    activeModeCccdSet,
    activeModeStudents,
    boardMode,
    boardStationFilter,
    findStudentForItem,
    snapshot.checkin,
    snapshot.students.length,
  ]);

  // Phân chia thẻ vào 2 Cột & các nhóm Hạng xe ĐỘNG theo đúng mã hạng thực tế trong CSDL
  const boardColumns = useMemo(() => {
    const ci = snapshot.checkin;
    const sortByStt = (arr: CheckinItem[]) =>
      [...arr].sort(
        (a, b) => (parseInt(a.stt, 10) || 0) - (parseInt(b.stt, 10) || 0)
      );

    const col1Pending: CheckinItem[] = [];
    const col1Done: CheckinItem[] = [];
    const col1Error: CheckinItem[] = [];

    const col2Pending: CheckinItem[] = [];
    const col2Done: CheckinItem[] = [];
    const col2Error: CheckinItem[] = [];

    const qNorm = normalizeSearchStr(boardSearch);

    const routeItem = (
      item: CheckinItem,
      statusBucket: ColumnTab,
      stationSrc: "LT" | "TH"
    ) => {
      if (boardStationFilter !== "ALL" && boardStationFilter !== stationSrc) {
        return;
      }

      const stud = findStudentForItem(item);
      const hang = String(item.hang || stud?.hang || "").trim();
      const hangKey = hang.toUpperCase();
      const moto = isMotoHang(hang);

      // Lọc đúng theo phân hệ & đơn vị đang bật
      if (boardMode === "moto") {
        if (!moto) return;
      } else if (boardMode === "moto-a1") {
        if (!moto || !isHangA1Only(hang)) return;
      } else {
        if (moto) return;
        if (boardMode === "oto-daiphat" || boardMode === "oto-tienthanh") {
          if (snapshot.students.length > 0) {
            const matchedInUnit =
              activeModeCccdSet.has(item.cccd) ||
              activeModeCccdSet.has(stripLeadingZeros(item.cccd));
            if (!matchedInUnit) return;
          }
        }
      }

      // Lọc theo Hạng đang chọn trên thanh Filter Hàng chờ
      if (boardRankFilter !== "ALL" && hangKey !== boardRankFilter) {
        return;
      }

      // Lọc theo từ khóa tìm nhanh ngay trên bàn duyệt
      if (qNorm) {
        const hay = normalizeSearchStr(
          `${item.stt} ${item.sbd} ${item.name} ${item.cccd} ${hang} ${
            item.gv || stud?.gv || ""
          }`
        );
        if (!hay.includes(qNorm)) return;
      }

      let goCol1 = true;
      if (boardMode === "oto-all") {
        const sch = stud?.school || "";
        goCol1 = isDaiPhatSchool(sch);
      } else {
        goCol1 = isGroup1Candidate(item, stud);
      }

      if (goCol1) {
        if (statusBucket === "pending") col1Pending.push(item);
        else if (statusBucket === "done") col1Done.push(item);
        else col1Error.push(item);
      } else {
        if (statusBucket === "pending") col2Pending.push(item);
        else if (statusBucket === "done") col2Done.push(item);
        else col2Error.push(item);
      }
    };

    for (const it of ci.lt_pending || []) routeItem(it, "pending", "LT");
    for (const it of ci.th_pending || []) routeItem(it, "pending", "TH");
    for (const it of ci.lt_done || []) routeItem(it, "done", "LT");
    for (const it of ci.th_done || []) routeItem(it, "done", "TH");
    for (const it of ci.lt_error || []) routeItem(it, "error", "LT");
    for (const it of ci.th_error || []) routeItem(it, "error", "TH");

    const targetRanks =
      boardRankFilter !== "ALL"
        ? availableBoardRanks.filter((r) => r.key === boardRankFilter)
        : availableBoardRanks;

    const splitSubGroups = (
      list: CheckinItem[],
      isRightVrMoto = false
    ): Array<{ key: string; title: string; items: CheckinItem[] }> => {
      const buckets = new Map<
        string,
        { label: string; items: CheckinItem[] }
      >();

      for (const rk of targetRanks) {
        buckets.set(rk.key, { label: rk.label, items: [] });
      }

      for (const it of list) {
        const stud = findStudentForItem(it);
        const rawH = String(it.hang || stud?.hang || "KHÁC").trim() || "KHÁC";
        const key = rawH.toUpperCase();
        const existing = buckets.get(key);
        if (existing) {
          existing.items.push(it);
        } else {
          buckets.set(key, { label: rawH, items: [it] });
        }
      }

      return Array.from(buckets.entries())
        .sort(([ka], [kb]) => compareRanks(ka, kb))
        .filter(([, info]) => info.items.length > 0)
        .map(([key, info]) => ({
          key: `${isRightVrMoto ? "vr" : "g"}-${key}`,
          title: isRightVrMoto
            ? `VR HẠNG ${info.label}`
            : `HẠNG ${info.label}`,
          items: info.items,
        }));
    };

    const sortedCol1P = sortByStt(col1Pending);
    const sortedCol2P = sortByStt(col2Pending);

    const col1PendingGroups = splitSubGroups(sortedCol1P, false);
    const col1DoneGroups = splitSubGroups(col1Done, false);
    const col1ErrorGroups = splitSubGroups(col1Error, false);

    const isMotoMode = boardMode === "moto" || boardMode === "moto-a1";
    const col2PendingGroups = splitSubGroups(sortedCol2P, isMotoMode);
    const col2DoneGroups = splitSubGroups(col2Done, isMotoMode);
    const col2ErrorGroups = splitSubGroups(col2Error, isMotoMode);

    const buildRatioSummary = (
      pendingItems: CheckinItem[],
      doneItems: CheckinItem[]
    ) => {
      if (targetRanks.length === 0) {
        return `${pendingItems.length} chờ / ${doneItems.length} duyệt`;
      }
      return targetRanks
        .map((rk) => {
          const pCnt = pendingItems.filter((it) => {
            const h = String(
              it.hang || findStudentForItem(it)?.hang || ""
            )
              .trim()
              .toUpperCase();
            return h === rk.key;
          }).length;
          const dCnt = doneItems.filter((it) => {
            const h = String(
              it.hang || findStudentForItem(it)?.hang || ""
            )
              .trim()
              .toUpperCase();
            return h === rk.key;
          }).length;
          return `${rk.label}: ${pCnt}/${dCnt}`;
        })
        .join(" • ");
    };

    return {
      col1: {
        pendingTotal: sortedCol1P.length,
        doneTotal: col1Done.length,
        errorTotal: col1Error.length,
        pendingGroups: col1PendingGroups,
        doneGroups: col1DoneGroups,
        errorGroups: col1ErrorGroups,
        summaryText: buildRatioSummary(sortedCol1P, col1Done),
      },
      col2: {
        pendingTotal: sortedCol2P.length,
        doneTotal: col2Done.length,
        errorTotal: col2Error.length,
        pendingGroups: col2PendingGroups,
        doneGroups: col2DoneGroups,
        errorGroups: col2ErrorGroups,
        summaryText: buildRatioSummary(sortedCol2P, col2Done),
      },
    };
  }, [
    activeModeCccdSet,
    availableBoardRanks,
    boardMode,
    boardRankFilter,
    boardSearch,
    boardStationFilter,
    findStudentForItem,
    snapshot.checkin,
    snapshot.students.length,
  ]);

  // Tính KPI Tổng HS / Đã Quét / Đã Duyệt / Vắng cho tập học viên đang chọn
  const attendanceSummary = useMemo(() => {
    let total = activeModeStudents.length;
    let scanned = 0;
    let approved = 0;
    let unscannedAbsent = 0;
    let unapprovedAbsent = 0;
    let errorCount = 0;

    const evalMap = new Map<string, StudentAttendanceEval>();
    for (const s of activeModeStudents) {
      const ev = evaluateAttendance(s);
      evalMap.set(s.cccd, ev);
      if (ev.isScanned) scanned++;
      else unscannedAbsent++;

      if (ev.isApproved) approved++;
      else unapprovedAbsent++;

      if (ev.hasError) errorCount++;
    }

    // Trường hợp DATA trống nhưng CHECK_IN có quét trực tiếp
    if (total === 0) {
      total = snapshot.checkin.stats.hs;
      scanned = snapshot.checkin.stats.scan;
      approved = snapshot.checkin.stats.done;
      unscannedAbsent = Math.max(0, total - scanned);
      unapprovedAbsent = Math.max(0, total - approved);
    }

    return {
      total,
      scanned,
      approved,
      unscannedAbsent,
      unapprovedAbsent,
      errorCount,
      evalMap,
    };
  }, [activeModeStudents, evaluateAttendance, snapshot.checkin.stats]);

  const teacherOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of activeModeStudents) {
      set.add(s.gv || "Không rõ");
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [activeModeStudents]);

  // Thống kê theo Giáo viên
  const teacherStatsRows = useMemo(() => {
    const map = new Map<
      string,
      {
        gv: string;
        total: number;
        scanned: number;
        approved: number;
        absentScan: number;
        absentApprove: number;
      }
    >();

    for (const s of activeModeStudents) {
      const gv = s.gv || "Không rõ";
      const cur = map.get(gv) || {
        gv,
        total: 0,
        scanned: 0,
        approved: 0,
        absentScan: 0,
        absentApprove: 0,
      };
      cur.total++;
      const ev =
        attendanceSummary.evalMap.get(s.cccd) || evaluateAttendance(s);
      if (ev.isScanned) cur.scanned++;
      else cur.absentScan++;

      if (ev.isApproved) cur.approved++;
      else cur.absentApprove++;

      map.set(gv, cur);
    }

    return Array.from(map.values()).sort((a, b) =>
      a.gv.localeCompare(b.gv, "vi")
    );
  }, [activeModeStudents, attendanceSummary.evalMap, evaluateAttendance]);

  // Danh sách học viên Vắng / Chưa duyệt
  const absentFilteredRows = useMemo(() => {
    const rows: Array<{
      student: LiveCheckinStudentDto;
      att: StudentAttendanceEval;
    }> = [];
    let countTotalGv = 0;
    let countScannedGv = 0;
    let countApprovedGv = 0;
    let countUnscannedGv = 0;
    let countPendingApproveGv = 0;

    for (const s of activeModeStudents) {
      const sGv = s.gv || "Không rõ";
      if (absentGvFilter && sGv !== absentGvFilter) continue;

      countTotalGv++;
      const att =
        attendanceSummary.evalMap.get(s.cccd) || evaluateAttendance(s);
      if (att.isScanned) countScannedGv++;
      else countUnscannedGv++;

      if (att.isApproved) countApprovedGv++;
      else if (att.isScanned) countPendingApproveGv++;

      let include = false;
      if (absentTypeFilter === "unscanned") {
        include = !att.isScanned;
      } else if (absentTypeFilter === "unapproved") {
        include = att.isScanned && !att.isApproved;
      } else if (absentTypeFilter === "error") {
        include = att.hasError;
      } else {
        include = !att.isApproved;
      }

      if (include) rows.push({ student: s, att });
    }

    return {
      rows,
      countTotalGv,
      countScannedGv,
      countApprovedGv,
      countUnscannedGv,
      countPendingApproveGv,
    };
  }, [
    absentGvFilter,
    absentTypeFilter,
    activeModeStudents,
    attendanceSummary.evalMap,
    evaluateAttendance,
  ]);

  // Danh sách tổng trong Ngăn kéo Tra cứu
  const filteredTotalStudents = useMemo(() => {
    const q = totalSearch.trim().toLowerCase();
    const sorted = [...activeModeStudents].sort(
      (a, b) => (parseInt(a.stt, 10) || 0) - (parseInt(b.stt, 10) || 0)
    );

    return sorted.filter((s) => {
      if (totalGvFilter && (s.gv || "Không rõ") !== totalGvFilter) return false;
      const att =
        attendanceSummary.evalMap.get(s.cccd) || evaluateAttendance(s);
      if (totalStatusFilter === "APPROVED" && !att.isApproved) return false;
      if (
        totalStatusFilter === "PENDING" &&
        (!att.isScanned || att.isApproved)
      ) {
        return false;
      }
      if (totalStatusFilter === "ABSENT" && att.isScanned) return false;

      if (q) {
        const hit =
          s.name.toLowerCase().includes(q) ||
          s.sbd.toLowerCase().includes(q) ||
          s.cccd.toLowerCase().includes(q) ||
          s.stt.toLowerCase() === q;
        if (!hit) return false;
      }
      return true;
    });
  }, [
    activeModeStudents,
    attendanceSummary.evalMap,
    evaluateAttendance,
    totalGvFilter,
    totalSearch,
    totalStatusFilter,
  ]);

  const selectedStudent = useMemo(() => {
    if (!selectedStudentCccd) return null;
    return (
      activeModeStudents.find((s) => s.cccd === selectedStudentCccd) ||
      snapshot.students.find((s) => s.cccd === selectedStudentCccd) ||
      null
    );
  }, [activeModeStudents, selectedStudentCccd, snapshot.students]);

  const selectedStudentEval = useMemo(() => {
    if (!selectedStudent) return null;
    return (
      attendanceSummary.evalMap.get(selectedStudent.cccd) ||
      evaluateAttendance(selectedStudent)
    );
  }, [attendanceSummary.evalMap, evaluateAttendance, selectedStudent]);

  const handleQuickLookupSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = quickLookupInput.trim().toLowerCase();
    if (!q) return;
    const found =
      activeModeStudents.find(
        (s) =>
          s.sbd.toLowerCase() === q ||
          s.stt.toLowerCase() === q ||
          s.cccd.toLowerCase() === q ||
          s.cccd.endsWith(q) ||
          s.name.toLowerCase().includes(q)
      ) ||
      snapshot.students.find(
        (s) =>
          s.sbd.toLowerCase() === q ||
          s.stt.toLowerCase() === q ||
          s.cccd.toLowerCase() === q ||
          s.name.toLowerCase().includes(q)
      );

    if (found) {
      setSelectedStudentCccd(found.cccd);
    } else {
      showToast(`Không tìm thấy học viên khớp với "${quickLookupInput}"`, "error");
    }
  };

  const handleExportAbsentExcel = () => {
    const exportRows = absentFilteredRows.rows.map(({ student: s, att }, i) => ({
      TT: i + 1,
      STT: s.stt,
      SBD: s.sbd,
      "Họ và Tên": s.name,
      "Ngày sinh": s.dob,
      CCCD: s.cccd,
      Hạng: s.hang,
      "Nội dung SH": s.ndsh || "SH lần đầu",
      "Trạng thái": !att.isScanned
        ? "Chưa quét mã (Vắng)"
        : att.hasError
        ? "Báo lỗi"
        : "Đã quét - Chờ duyệt",
      "Giờ quét LT": att.ltInfo.scanTime || "",
      "Giờ quét TH": att.thInfo.scanTime || "",
      "Giáo viên": s.gv || "Không rõ",
      "Đơn vị": s.shortSchool || s.school || "",
    }));
    if (exportRows.length === 0) {
      showToast("Không có học viên nào trong danh sách vắng để xuất.", "info");
      return;
    }
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DS_Vang_ChuaDuyet");
    XLSX.writeFile(
      wb,
      `DS_Vang_Checkin_SH_${snapshot.activeExamDate.replace(/[\\/]/g, "-")}.xlsx`
    );
  };

  const handleExportTeacherStatsExcel = () => {
    const exportRows = teacherStatsRows.map((r, i) => ({
      TT: i + 1,
      "Giáo viên": r.gv,
      "Tổng HS": r.total,
      "Đã quét": r.scanned,
      "Đã duyệt": r.approved,
      "Chưa quét (Vắng)": r.absentScan,
      "Chưa duyệt": r.absentApprove,
    }));
    if (exportRows.length === 0) return;
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Thong_Ke_GV");
    XLSX.writeFile(
      wb,
      `ThongKe_GV_Checkin_SH_${snapshot.activeExamDate.replace(/[\\/]/g, "-")}.xlsx`
    );
  };

  const currentModeConfig =
    CHECKIN_BOARD_MODES.find((m) => m.id === boardMode) ||
    CHECKIN_BOARD_MODES[0];

  // Render 1 thẻ học viên cảm ứng (Touch-First Card tối ưu cho Admin & Máy tính bảng)
  const renderTouchStudentCard = (
    item: CheckinItem,
    tabType: ColumnTab,
    accentTheme: "indigo" | "amber"
  ) => {
    const stud = findStudentForItem(item);
    const ghepVal = String(item.ghep || stud?.ghep || "").trim();
    const isGhep = Boolean(ghepVal);
    const hangVal = String(item.hang || stud?.hang || "").trim();
    const isDup = (cccdScanCounts[item.cccd] || 0) > 1;
    const isNewArrival = tabType === "pending" && newArrivalIds.has(item.idx);
    const gvVal = item.gv || stud?.gv || "";
    const showPortrait = !portraitErrorMap[item.cccd];

    const rawNdsh =
      stud?.ndsh ||
      (item.ndsh && item.ndsh.toUpperCase() !== hangVal.toUpperCase()
        ? item.ndsh
        : "");
    const isRetakeBadge =
      rawNdsh &&
      (rawNdsh.toLowerCase().includes("lại") ||
        rawNdsh.toLowerCase().includes("lai"));

    const loaiUpper = (item.loai || "LT").toUpperCase();
    const isThStation =
      loaiUpper.includes("TH") ||
      (loaiUpper.includes("DOWN") && !loaiUpper.includes("LT"));
    const cleanTime = cleanScanTimeDisplay(item.time_s);

    const openQuickStudentModal = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (stud) {
        setQrStudentModal(stud);
      } else {
        setQrStudentModal({
          stt: item.stt,
          sbd: item.sbd,
          name: item.name,
          dob: item.dob,
          cccd: item.cccd,
          hang: hangVal,
          school: "",
          shortSchool: "Đại Phát",
          ndsh: rawNdsh,
          ghep: ghepVal,
          pet: "",
          note: item.note,
          gv: gvVal,
          exam_date: snapshot.activeExamDate,
          hasPortrait: true,
          qrReady: false,
          qrItems: [],
        });
      }
    };

    const borderLeftClass = isDup
      ? "border-l-4 border-l-rose-600 border-rose-300 bg-rose-50/70"
      : tabType === "error"
      ? "border-l-4 border-l-rose-500 border-rose-200 bg-rose-50/40"
      : tabType === "done"
      ? "border-l-4 border-l-emerald-500 border-emerald-200/80 bg-emerald-50/35"
      : isNewArrival
      ? "border-l-4 border-l-rose-500 border-rose-200 bg-rose-50/30"
      : accentTheme === "indigo"
      ? "border-l-4 border-l-indigo-600 border-slate-200/90 bg-white"
      : "border-l-4 border-l-amber-500 border-slate-200/90 bg-white";

    return (
      <div
        key={`${item.idx}-${item.cccd}-${item.loai}`}
        onClick={() => {
          if (tabType === "pending" && oneTapCardApprove) {
            void mutateItemStatusOptimistic(item, "DONE");
          }
        }}
        className={`group relative rounded-xl border ${borderLeftClass} p-2.5 sm:p-3 shadow-2xs transition-all select-none ${
          tabType === "pending" && oneTapCardApprove
            ? "cursor-pointer active:scale-[0.99] hover:border-indigo-300 hover:shadow-xs"
            : ""
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* STT cực nổi bật & Ảnh chân dung 3x4 rõ nét (bấm vào ảnh để xem hồ sơ / phóng to mà không bị duyệt nhầm) */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`min-w-[52px] h-15 px-2 rounded-xl flex flex-col items-center justify-center font-black leading-none ${
                tabType === "done"
                  ? "bg-emerald-600 text-white"
                  : tabType === "error"
                  ? "bg-rose-600 text-white"
                  : accentTheme === "indigo"
                  ? "bg-indigo-600 text-white"
                  : "bg-amber-600 text-white"
              }`}
            >
              <span className="text-[9px] font-bold uppercase opacity-80">
                STT
              </span>
              <span className="text-xl sm:text-2xl tracking-tight">
                {item.stt || "--"}
              </span>
            </div>

            <div
              onClick={openQuickStudentModal}
              title="Bấm xem ảnh 3x4 cỡ lớn & Mã VietQR"
              className="w-12 h-15 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0 cursor-pointer hover:ring-2 hover:ring-indigo-400 transition"
            >
              {showPortrait ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/testing/minutes/portrait?cccd=${encodeURIComponent(
                    item.cccd
                  )}`}
                  alt={item.name}
                  loading="lazy"
                  onError={() =>
                    setPortraitErrorMap((prev) => ({
                      ...prev,
                      [item.cccd]: true,
                    }))
                  }
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400">
                  <User className="w-5 h-5" />
                </div>
              )}
            </div>
          </div>

          {/* Thông tin chính học viên */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`text-sm sm:text-base font-black leading-snug truncate ${
                  isDup
                    ? "text-rose-700"
                    : isGhep
                    ? "text-rose-700"
                    : "text-slate-950"
                }`}
              >
                {isDup ? "⚠️ " : ""}
                {item.name}
              </span>

              {/* Nhãn Hạng thực tế (A1m, Am, B, B.01, C1...) rõ ràng */}
              <span
                className={`px-2 py-0.5 rounded-md font-black text-[11px] ${getRankPillStyle(
                  hangVal
                )}`}
              >
                Hạng {hangVal || "--"}
              </span>

              {/* Chỉ hiện GTL khi có dữ liệu ghép bằng PET (tuyệt đối không gán nhầm chữ MOTO) */}
              {isGhep && (
                <span className="px-2 py-0.5 rounded-md bg-rose-100 border border-rose-200 text-rose-700 text-[10.5px] font-black">
                  GTL • {ghepVal}
                </span>
              )}

              {isDup && (
                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10.5px] font-black">
                  TRÙNG
                </span>
              )}

              {isNewArrival && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black animate-pulse">
                  MỚI QUÉT
                </span>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 font-semibold">
              <span className="rounded bg-slate-100 px-1.5 py-0.2 text-slate-800">
                SBD:{" "}
                <strong className="text-slate-950 font-black">
                  {item.sbd || "--"}
                </strong>
              </span>
              <span>NS: {item.dob || "--"}</span>
              {rawNdsh && (
                <span
                  className={`px-1.5 py-0.2 rounded font-extrabold text-[11px] ${
                    isRetakeBadge
                      ? "bg-amber-100 text-amber-900 border border-amber-200"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {rawNdsh}
                </span>
              )}
              {gvVal && (
                <span className="text-slate-500 truncate max-w-[150px] hidden md:inline">
                  • GV: {gvVal}
                </span>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-bold">
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.2 text-[10.5px] font-black ${
                  isThStation
                    ? "bg-orange-50 text-orange-700 border border-orange-200"
                    : "bg-blue-50 text-blue-700 border border-blue-200"
                }`}
              >
                {isThStation ? "▼ TRẠM TH" : "▲ TRẠM LT"}
              </span>
              <span>Quét: {cleanTime}</span>

              {item.approve_time && tabType === "done" && (
                <span className="text-emerald-700 font-extrabold">
                  • ✓ Duyệt: {item.approve_time}
                </span>
              )}
            </div>
          </div>

          {/* Cụm nút bấm cảm ứng lớn cho Admin & Máy tính bảng */}
          <div
            className="flex items-center gap-1.5 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {tabType === "pending" && (
              <>
                <button
                  type="button"
                  onClick={() => void mutateItemStatusOptimistic(item, "DONE")}
                  className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-black text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                  title="Duyệt học viên này"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>DUYỆT</span>
                </button>
                <button
                  type="button"
                  onClick={openQuickStudentModal}
                  className="h-11 w-10 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center cursor-pointer transition-colors"
                  title="Xem ảnh chân dung & Mã VietQR"
                >
                  <QrCode className="w-4 h-4 text-indigo-600" />
                </button>
                <button
                  type="button"
                  onClick={() => void mutateItemStatusOptimistic(item, "ERROR")}
                  className="h-11 w-10 rounded-xl bg-white border border-rose-200 hover:bg-rose-50 active:bg-rose-100 text-rose-600 inline-flex items-center justify-center cursor-pointer transition-colors"
                  title="Đánh dấu Báo lỗi"
                >
                  <AlertTriangle className="w-4 h-4" />
                </button>
              </>
            )}

            {tabType === "done" && (
              <>
                <button
                  type="button"
                  onClick={openQuickStudentModal}
                  className="h-10 w-9 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center cursor-pointer"
                  title="Xem ảnh chân dung & Mã VietQR"
                >
                  <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void mutateItemStatusOptimistic(item, "PENDING")
                  }
                  className="h-10 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                  title="Chuyển lại về danh sách Chờ duyệt"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Về chờ</span>
                </button>
                <button
                  type="button"
                  onClick={() => void mutateItemStatusOptimistic(item, "ERROR")}
                  className="h-10 w-9 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center cursor-pointer"
                  title="Chuyển sang Báo lỗi"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {tabType === "error" && (
              <>
                <button
                  type="button"
                  onClick={() => void mutateItemStatusOptimistic(item, "DONE")}
                  className="h-10 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Duyệt</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void mutateItemStatusOptimistic(item, "PENDING")
                  }
                  className="h-10 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Về chờ</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Render 1 Cột Bảng Duyệt (Cột 1 hoặc Cột 2)
  const renderBoardColumn = (params: {
    colId: "col1" | "col2";
    title: string;
    accent: "indigo" | "amber";
    activeTab: ColumnTab;
    onTabChange: (t: ColumnTab) => void;
    colData: typeof boardColumns.col1;
  }) => {
    const { colId, title, accent, activeTab, onTabChange, colData } = params;
    const groups =
      activeTab === "pending"
        ? colData.pendingGroups
        : activeTab === "done"
        ? colData.doneGroups
        : colData.errorGroups;

    const headerBg =
      accent === "indigo"
        ? "bg-indigo-600 text-white"
        : "bg-amber-600 text-white";

    return (
      <section className="flex flex-col bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden min-h-[460px] lg:min-h-0 h-full">
        {/* Tiêu đề cột */}
        <div
          className={`px-3.5 py-2.5 ${headerBg} flex items-center justify-between gap-2 shrink-0`}
        >
          <h3 className="text-sm sm:text-base font-extrabold tracking-tight uppercase truncate">
            {title}
          </h3>
          <span className="text-[11px] font-bold bg-white/20 px-2 py-0.5 rounded-md whitespace-nowrap">
            {colData.summaryText}
          </span>
        </div>

        {/* Thanh Tab cảm ứng lớn: CHỜ DUYỆT / ĐÃ DUYỆT / BÁO LỖI */}
        <div className="grid grid-cols-3 bg-slate-100/90 border-b border-slate-200 p-1 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onTabChange("pending")}
            className={`h-10 rounded-lg text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              activeTab === "pending"
                ? accent === "indigo"
                  ? "bg-white text-indigo-700 shadow-2xs border border-indigo-200/70"
                  : "bg-white text-amber-700 shadow-2xs border border-amber-200/70"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>CHỜ DUYỆT</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[11px] ${
                colData.pendingTotal > 0
                  ? accent === "indigo"
                    ? "bg-indigo-600 text-white"
                    : "bg-amber-600 text-white"
                  : "bg-slate-200 text-slate-600"
              }`}
            >
              {colData.pendingTotal}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange("done")}
            className={`h-10 rounded-lg text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              activeTab === "done"
                ? "bg-white text-emerald-700 shadow-2xs border border-emerald-200/70"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>ĐÃ DUYỆT</span>
            <span className="px-1.5 py-0.2 rounded-full text-[11px] bg-emerald-100 text-emerald-800">
              {colData.doneTotal}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange("error")}
            className={`h-10 rounded-lg text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              activeTab === "error"
                ? "bg-white text-rose-700 shadow-2xs border border-rose-200/70"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>BÁO LỖI</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[11px] ${
                colData.errorTotal > 0
                  ? "bg-rose-600 text-white"
                  : "bg-slate-200 text-slate-600"
              }`}
            >
              {colData.errorTotal}
            </span>
          </button>
        </div>

        {/* Vùng cuộn danh sách thẻ (giữ nguyên scroll position trên máy tính bảng) */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-2.5 space-y-3 bg-slate-50/50">
          {groups.length === 0 ? (
            <div className="h-full min-h-[180px] flex flex-col items-center justify-center p-6 text-center bg-white/80 rounded-xl border border-dashed border-slate-200">
              <CheckCircle2
                className={`w-8 h-8 mb-2 ${
                  activeTab === "pending"
                    ? "text-emerald-400"
                    : "text-slate-300"
                }`}
              />
              <p className="text-xs sm:text-sm font-extrabold text-slate-600">
                {activeTab === "pending"
                  ? "Hiện không có học viên nào đang chờ duyệt"
                  : activeTab === "done"
                  ? "Chưa có học viên nào đã duyệt trong bộ lọc này"
                  : "Không có lượt quét nào bị báo lỗi"}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {boardRankFilter !== "ALL" ||
                boardStationFilter !== "ALL" ||
                boardSearch
                  ? "Đang bật bộ lọc Hạng / Trạm / Tìm kiếm — bấm 'Tất cả hạng' để xem toàn bộ."
                  : "Khi trạm cổng quét mã QR, thẻ học viên sẽ tự động đẩy lên đây tức thì."}
              </p>
            </div>
          ) : (
            groups.map((grp) => {
              const bulkId = `${colId}-${grp.key}`;
              const isConfirmingBulk = confirmBulkKey === bulkId;
              return (
                <div key={grp.key} className="space-y-2">
                  <div className="sticky top-0 z-10 flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-200/90 backdrop-blur-xs text-xs font-black text-slate-800">
                    <span>
                      ▾ {grp.title} ({grp.items.length})
                    </span>

                    {activeTab === "pending" && grp.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleBulkApproveGroup(bulkId, grp.items)}
                        className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          isConfirmingBulk
                            ? "bg-emerald-600 text-white animate-pulse"
                            : "bg-white text-emerald-700 border border-emerald-300 hover:bg-emerald-50"
                        }`}
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>
                          {isConfirmingBulk
                            ? `Bấm lại để duyệt ${grp.items.length} HV`
                            : `Duyệt cả nhóm (${grp.items.length})`}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {grp.items.map((item) =>
                      renderTouchStudentCard(item, activeTab, accent)
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    );
  };

  const extraCustomUnits = useMemo(() => {
    return (snapshot.donViItems || []).filter(
      (d) =>
        !d.name.toUpperCase().includes("ĐẠI PHÁT") &&
        !d.name.toUpperCase().includes("TIẾN THÀNH")
    );
  }, [snapshot.donViItems]);

  return (
    <div
      className={`flex flex-col w-full min-w-0 ${
        isFullscreenUrl
          ? "h-dvh p-2.5 sm:p-3 bg-slate-100 overflow-hidden"
          : "lg:h-[calc(100dvh-5.25rem)] space-y-3"
      }`}
    >
      {/* Toast thông báo */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-white font-bold text-xs sm:text-sm flex items-center gap-2.5 ${
            toast.type === "success"
              ? "bg-emerald-600"
              : toast.type === "error"
              ? "bg-rose-600"
              : "bg-indigo-600"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Thanh Hoàn tác 1 chạm trên Máy tính bảng (6 giây) */}
      {undoState && (
        <div className="fixed bottom-5 left-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-3 text-xs sm:text-sm font-semibold">
          <span>
            {undoState.newStatus === "DONE" ? "Đã duyệt" : "Đã báo lỗi"}:{" "}
            <strong className="text-emerald-300">
              {undoState.studentName}
            </strong>
          </span>
          <button
            type="button"
            onClick={handleUndoLastAction}
            className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Hoàn tác</span>
          </button>
          <button
            type="button"
            onClick={() => setUndoState(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ============================================================
          THANH ĐIỀU KHIỂN ĐẦU TRANG (TABLET TOPBAR)
      ============================================================ */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Cụm Trái: Tên chức năng + Chọn trực tiếp Kỳ thi SQL Server + Trạng thái Realtime */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-2xs shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight">
                    Checkin Sát Hạch
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                      isOnline
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-rose-50 text-rose-700 border border-rose-200"
                    }`}
                    title={
                      syncErrorText ||
                      "Kết nối trực tiếp SQL Server trên VPS (không phụ thuộc Google Sheet)"
                    }
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isOnline ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
                      }`}
                    />
                    {isOnline
                      ? sseConnected
                        ? "SQL REALTIME"
                        : "SQL ONLINE"
                      : "GIÁN ĐOẠN"}
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-slate-500">
                  Trực tiếp CSDL VPS • Không giới hạn tốc độ quét
                  {syncErrorText ? (
                    <span className="text-rose-600 ml-1">• {syncErrorText}</span>
                  ) : null}
                </p>
              </div>
            </div>

            {/* Chọn Kỳ Sát Hạch trực tiếp từ SQL Server */}
            <select
              value={selectedExamDate}
              onChange={(e) => void handleExamDateChange(e.target.value)}
              className="h-10 px-3 rounded-lg border border-indigo-200 bg-indigo-50/50 text-xs sm:text-sm font-extrabold text-indigo-950 focus:outline-none focus:border-indigo-500 cursor-pointer"
              title="Chọn Kỳ Sát hạch / Ngày thi trực tiếp từ SQL Server"
            >
              {uniqueDateOptions.length === 0 && (
                <option value={snapshot.activeExamDate}>
                  Ngày thi: {snapshot.activeExamDate}
                </option>
              )}
              {uniqueDateOptions.map((d) => {
                const tag =
                  d.moto > 0 && d.oto > 0
                    ? `MT:${d.moto} • ÔT:${d.oto}`
                    : d.moto > 0
                    ? `Mô tô • ${d.moto} HV`
                    : `Ô tô • ${d.oto} HV`;
                return (
                  <option key={d.date} value={d.date}>
                    📅 Kỳ {d.date} ({tag})
                  </option>
                );
              })}
            </select>
          </div>

          {/* Cụm Giữa: 4 Ô KPI Tổng hợp (Chạm mở nhanh trên Tablet) */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setTotalStatusFilter("ALL");
                setDrawerOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-center min-w-[68px] cursor-pointer"
            >
              <div className="text-sm sm:text-base font-black text-slate-900 leading-tight">
                {attendanceSummary.total}
              </div>
              <div className="text-[10px] font-bold text-slate-500 uppercase">
                Tổng HS
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setTotalStatusFilter("PENDING");
                setDrawerOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-50/80 hover:bg-amber-100/70 border border-amber-200 text-center min-w-[68px] cursor-pointer"
            >
              <div className="text-sm sm:text-base font-black text-amber-700 leading-tight">
                {attendanceSummary.scanned}
              </div>
              <div className="text-[10px] font-bold text-amber-700 uppercase">
                Đã Quét
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setTotalStatusFilter("APPROVED");
                setDrawerOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-50/80 hover:bg-emerald-100/70 border border-emerald-200 text-center min-w-[68px] cursor-pointer"
            >
              <div className="text-sm sm:text-base font-black text-emerald-700 leading-tight">
                {attendanceSummary.approved}
              </div>
              <div className="text-[10px] font-bold text-emerald-700 uppercase">
                Đã Duyệt
              </div>
            </button>

            <button
              type="button"
              onClick={() => setAbsentModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-rose-50/90 hover:bg-rose-100/80 border border-rose-200 text-center min-w-[74px] cursor-pointer"
              title={`Chưa quét: ${attendanceSummary.unscannedAbsent} | Chưa duyệt: ${attendanceSummary.unapprovedAbsent}`}
            >
              <div className="text-sm sm:text-base font-black text-rose-700 leading-tight">
                {attendanceSummary.unscannedAbsent ===
                attendanceSummary.unapprovedAbsent
                  ? attendanceSummary.unscannedAbsent
                  : `${attendanceSummary.unscannedAbsent}/${attendanceSummary.unapprovedAbsent}`}
              </div>
              <div className="text-[10px] font-bold text-rose-700 uppercase">
                Vắng
              </div>
            </button>
          </div>

          {/* Cụm Phải: Các nút điều phối cảm ứng */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="h-10 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>Danh sách &amp; Tra cứu</span>
            </button>

            <Link
              href={`/exams/checkin/scanner${
                selectedExamDate
                  ? `?examDate=${encodeURIComponent(selectedExamDate)}`
                  : ""
              }`}
              className="h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs"
              title="Mở màn hình Trạm Quét Cổng (LT Trên / TH Dưới) cho Súng bắn QR hoặc Camera"
            >
              <ScanLine className="w-4 h-4 text-emerald-400" />
              <span>Trạm Quét Cổng</span>
            </Link>

            <ActionMenu
              label="Tiện ích"
              size="md"
              className="h-10"
              items={[
                {
                  key: "gv-stats",
                  label: "Thống kê theo Giáo viên",
                  icon: <Users className="w-3.5 h-3.5 text-indigo-600" />,
                  tone: "primary",
                  onClick: () => setGvModalOpen(true),
                },
                {
                  key: "absent-list",
                  label: "Danh sách Vắng mặt",
                  icon: <UserX className="w-3.5 h-3.5 text-rose-600" />,
                  tone: "danger",
                  onClick: () => setAbsentModalOpen(true),
                },
                {
                  key: "one-tap",
                  label: oneTapCardApprove
                    ? "Tắt duyệt nhanh 1 chạm"
                    : "Bật duyệt nhanh 1 chạm",
                  description: oneTapCardApprove
                    ? "Đang bật chạm thẻ duyệt ngay"
                    : "Đang tắt chế độ chạm 1 chạm",
                  icon: <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />,
                  tone: oneTapCardApprove ? "success" : "default",
                  dividerBefore: true,
                  onClick: () => setOneTapCardApprove((v) => !v),
                },
                {
                  key: "demo1-import",
                  label: "Nhập Sheet DEMO1 cũ",
                  icon: <CloudUpload className="w-3.5 h-3.5 text-slate-600" />,
                  onClick: () => setDemo1ModalOpen(true),
                },
                {
                  key: "refresh-sql",
                  label: isRefreshing ? "Đang tải..." : "Làm mới dữ liệu SQL",
                  icon: <RefreshCw className="w-3.5 h-3.5 text-slate-600" />,
                  disabled: isRefreshing,
                  onClick: () => void fetchLiveSnapshot(true),
                },
              ]}
            />

            <button
              type="button"
              onClick={toggleTabletFullscreen}
              className={`h-10 w-10 rounded-lg border inline-flex items-center justify-center cursor-pointer ${
                isFullscreenUrl
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
              title={
                isFullscreenUrl
                  ? "Thu nhỏ màn hình"
                  : "Chế độ Toàn màn hình cho Máy tính bảng"
              }
            >
              {isFullscreenUrl ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Hàng 2: Bộ chuyển nhanh 5 Chế độ Check-in (kèm số lượng thực tế của kỳ thi) + Công tắc 1 chạm */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/75">
          <div className="flex flex-wrap items-center gap-1.5">
            {CHECKIN_BOARD_MODES.map((m) => {
              const active = boardMode === m.id;
              const isMotoBtn = m.id.startsWith("moto");
              const modeCnt = modeStudentCounts[m.id] || 0;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setCustomUnitFilter("");
                    handleSelectBoardMode(m.id);
                  }}
                  className={`h-9 px-3 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                    active
                      ? isMotoBtn
                        ? "bg-blue-600 text-white shadow-2xs"
                        : "bg-indigo-600 text-white shadow-2xs"
                      : modeCnt === 0
                      ? "bg-slate-50 text-slate-400 border border-slate-200/70 hover:bg-slate-100"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
                  }`}
                >
                  {isMotoBtn ? (
                    <Bike className="w-3.5 h-3.5" />
                  ) : (
                    <Car className="w-3.5 h-3.5" />
                  )}
                  <span>{m.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0 text-[10.5px] font-black ${
                      active
                        ? "bg-white/20 text-white"
                        : modeCnt > 0
                        ? "bg-white text-slate-700"
                        : "bg-transparent text-slate-400"
                    }`}
                  >
                    {modeCnt}
                  </span>
                </button>
              );
            })}

            {extraCustomUnits.length > 0 &&
              (boardMode === "oto-daiphat" ||
                boardMode === "oto-tienthanh") && (
                <select
                  value={customUnitFilter}
                  onChange={(e) => setCustomUnitFilter(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700"
                >
                  <option value="">-- Theo mặc định chế độ --</option>
                  {extraCustomUnits.map((u) => (
                    <option key={u.id} value={u.name}>
                      Đơn vị: {u.shortName || u.name}
                    </option>
                  ))}
                </select>
              )}
          </div>

          <button
            type="button"
            onClick={() => setOneTapCardApprove((v) => !v)}
            className={`h-9 px-3 rounded-lg border text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer select-none transition ${
              oneTapCardApprove
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-slate-200 bg-slate-50 text-slate-600"
            }`}
          >
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ${
                oneTapCardApprove ? "bg-emerald-500" : "bg-slate-400"
              }`}
            />
            <span>Chạm thẻ để duyệt nhanh (1 chạm)</span>
          </button>
        </div>

        {/* Hàng 3: BỘ LỌC HẠNG ĐỘNG CHUẨN XÁC • LỌC TRẠM LT/TH • Ô TÌM NHANH NGAY TRÊN BÀN DUYỆT */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          {/* Cụm nút Lọc Hạng theo đúng mã hạng thực tế (A1m, Am, B, B.01, C1...) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase text-slate-500 mr-0.5">
              <ListFilter className="w-3.5 h-3.5 text-indigo-600" />
              Lọc hạng:
            </span>

            <button
              type="button"
              onClick={() => setBoardRankFilter("ALL")}
              className={`h-8 px-2.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition ${
                boardRankFilter === "ALL"
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <span>Tất cả hạng</span>
              <span className="text-[10.5px] opacity-80">
                ({activeModeStudents.length})
              </span>
            </button>

            {availableBoardRanks.map((rk) => {
              const isSelected = boardRankFilter === rk.key;
              return (
                <button
                  key={rk.key}
                  type="button"
                  onClick={() =>
                    setBoardRankFilter(isSelected ? "ALL" : rk.key)
                  }
                  className={`h-8 px-2.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    isSelected
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : getRankPillStyle(rk.label) + " hover:opacity-90"
                  }`}
                  title={`Hạng ${rk.label}: Tổng ${rk.studentTotal} HV • ${rk.pendingCount} chờ duyệt • ${rk.doneCount} đã duyệt`}
                >
                  <span>Hạng {rk.label}</span>
                  <span
                    className={`rounded px-1.5 py-0 text-[10.5px] font-black ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-white/80 text-slate-800"
                    }`}
                  >
                    {rk.pendingCount > 0
                      ? `${rk.pendingCount} chờ • ${rk.doneCount} duyệt`
                      : `${rk.doneCount}/${rk.studentTotal}`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Phải: Lọc Trạm LT / TH + Tìm nhanh ngay trên Bàn Duyệt */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              {(
                [
                  { id: "ALL", label: "Tất cả trạm" },
                  { id: "LT", label: "▲ LT" },
                  { id: "TH", label: "▼ TH" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setBoardStationFilter(st.id)}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold cursor-pointer transition ${
                    boardStationFilter === st.id
                      ? st.id === "TH"
                        ? "bg-orange-600 text-white"
                        : st.id === "LT"
                        ? "bg-blue-600 text-white"
                        : "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={boardSearch}
                onChange={(e) => setBoardSearch(e.target.value)}
                placeholder="Lọc nhanh STT, SBD, Tên..."
                className="h-8 w-44 sm:w-52 pl-8 pr-7 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:outline-none"
              />
              {boardSearch && (
                <button
                  type="button"
                  onClick={() => setBoardSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================
          BẢNG 2 CỘT BẤM DUYỆT NHANH TRÊN MÁY TÍNH BẢNG
      ============================================================ */}
      <div
        className={`grid grid-cols-1 lg:grid-cols-2 gap-3 flex-1 min-h-0 ${
          isFullscreenUrl ? "mt-2.5" : ""
        }`}
      >
        {renderBoardColumn({
          colId: "col1",
          title: customUnitFilter
            ? `${customUnitFilter} — MỚI & 3 MÔN`
            : currentModeConfig.col1Title,
          accent: "indigo",
          activeTab: col1Tab,
          onTabChange: setCol1Tab,
          colData: boardColumns.col1,
        })}

        {renderBoardColumn({
          colId: "col2",
          title: currentModeConfig.col2Title,
          accent: "amber",
          activeTab: col2Tab,
          onTabChange: setCol2Tab,
          colData: boardColumns.col2,
        })}
      </div>

      {/* ============================================================
          NGĂN KÉO TRƯỢT PHẢI: DANH SÁCH TỔNG, TRA CỨU & + ADD LT/TH
      ============================================================ */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-full max-w-[540px] h-dvh bg-white shadow-2xl border-l border-slate-200 flex flex-col">
            {/* Header Drawer */}
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-indigo-400" />
                <h2 className="text-sm sm:text-base font-extrabold uppercase">
                  Danh Sách Tổng &amp; Tra Cứu Nhanh
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Ô Tra cứu nhanh 1 học viên */}
            <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
              <form
                onSubmit={handleQuickLookupSubmit}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={quickLookupInput}
                  onChange={(e) => setQuickLookupInput(e.target.value)}
                  placeholder="Nhập SBD, STT, CCCD hoặc Họ tên..."
                  className="flex-1 h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  Tìm
                </button>
              </form>

              {/* Khung Chi tiết học viên đang chọn */}
              {selectedStudent && selectedStudentEval && (
                <div className="p-3 rounded-xl bg-white border border-indigo-200 shadow-2xs space-y-2.5">
                  <div className="flex items-start gap-3">
                    {selectedStudent.hasPortrait ? (
                      <img
                        src={`/api/testing/minutes/portrait?cccd=${encodeURIComponent(
                          selectedStudent.cccd
                        )}`}
                        alt={selectedStudent.name}
                        className="w-14 h-18 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-18 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                        <User className="w-6 h-6" />
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-base font-extrabold text-slate-900">
                          {selectedStudent.name}
                        </span>
                        {selectedStudent.ghep && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10.5px] font-extrabold">
                            GTL • {selectedStudent.ghep}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-semibold text-slate-600 mt-0.5">
                        STT: <strong>{selectedStudent.stt || "--"}</strong> |
                        SBD: <strong>{selectedStudent.sbd || "--"}</strong> |
                        Hạng: <strong>{selectedStudent.hang || "--"}</strong> |
                        NS: {selectedStudent.dob || "--"}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        CCCD: <strong>{selectedStudent.cccd}</strong>
                        {selectedStudent.gv ? (
                          <>
                            {" "}
                            • GV: <strong>{selectedStudent.gv}</strong>
                          </>
                        ) : null}
                        {selectedStudent.shortSchool ? (
                          <> • ĐV: {selectedStudent.shortSchool}</>
                        ) : null}
                      </p>
                      {(selectedStudent.pet || selectedStudent.note) && (
                        <p className="text-xs text-amber-800 font-semibold mt-0.5">
                          {selectedStudent.pet
                            ? `PET: ${selectedStudent.pet} `
                            : ""}
                          {selectedStudent.note
                            ? `• Ghi chú: ${selectedStudent.note}`
                            : ""}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Thẻ phần thi theo NĐSH */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                    <span className="text-[11px] font-bold text-slate-500">
                      Phần thi ({selectedStudent.ndsh || "SH lần đầu"}):
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-extrabold border ${
                        selectedStudentEval.subj.hasLT
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-slate-100 text-slate-400 border-dashed border-slate-300 line-through"
                      }`}
                    >
                      {selectedStudentEval.subj.hasLT ? "✔" : "✖"} Lý thuyết (L)
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-extrabold border ${
                        selectedStudentEval.subj.hasHinh
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : "bg-slate-100 text-slate-400 border-dashed border-slate-300 line-through"
                      }`}
                    >
                      {selectedStudentEval.subj.hasHinh ? "✔" : "✖"} Hình (H)
                    </span>
                    {!selectedStudentEval.subj.isMoto && (
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-extrabold border ${
                          selectedStudentEval.subj.hasDuong
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-slate-100 text-slate-400 border-dashed border-slate-300 line-through"
                        }`}
                      >
                        {selectedStudentEval.subj.hasDuong ? "✔" : "✖"} Đường
                        (Đ)
                      </span>
                    )}
                  </div>

                  {/* Trạng thái LT & TH chi tiết */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div
                      className={`p-2 rounded-lg border ${
                        !selectedStudentEval.subj.hasLT &&
                        selectedStudentEval.ltInfo.stat === "VẮNG"
                          ? "bg-slate-100 border-dashed border-slate-300 text-slate-400"
                          : selectedStudentEval.ltApproved
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : selectedStudentEval.ltScanned
                          ? "bg-amber-50 border-amber-200 text-amber-800"
                          : "bg-slate-50 border-slate-200 text-slate-600"
                      }`}
                    >
                      <div className="font-extrabold">
                        LÝ THUYẾT:{" "}
                        {!selectedStudentEval.subj.hasLT &&
                        selectedStudentEval.ltInfo.stat === "VẮNG"
                          ? "KHÔNG THI"
                          : selectedStudentEval.isK &&
                            selectedStudentEval.ltInfo.stat === "VẮNG"
                          ? "DUYỆT (K)"
                          : selectedStudentEval.ltApproved
                          ? "ĐÃ DUYỆT"
                          : selectedStudentEval.ltInfo.stat === "ERROR"
                          ? "BÁO LỖI"
                          : selectedStudentEval.ltScanned
                          ? "CHỜ DUYỆT"
                          : "CHƯA QUÉT"}
                      </div>
                      <div className="text-[11px] opacity-85 mt-0.5">
                        Quét: {selectedStudentEval.ltInfo.scanTime || "--"} |
                        Duyệt: {selectedStudentEval.ltInfo.approveTime || "--"}
                      </div>
                    </div>

                    <div
                      className={`p-2 rounded-lg border ${
                        !selectedStudentEval.subj.hasTH &&
                        selectedStudentEval.thInfo.stat === "VẮNG"
                          ? "bg-slate-100 border-dashed border-slate-300 text-slate-400"
                          : selectedStudentEval.thApproved
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : selectedStudentEval.thScanned
                          ? "bg-amber-50 border-amber-200 text-amber-800"
                          : "bg-slate-50 border-slate-200 text-slate-600"
                      }`}
                    >
                      <div className="font-extrabold">
                        THỰC HÀNH:{" "}
                        {!selectedStudentEval.subj.hasTH &&
                        selectedStudentEval.thInfo.stat === "VẮNG"
                          ? "KHÔNG THI"
                          : selectedStudentEval.thApproved
                          ? "ĐÃ DUYỆT"
                          : selectedStudentEval.thInfo.stat === "ERROR"
                          ? "BÁO LỖI"
                          : selectedStudentEval.thScanned
                          ? "CHỜ DUYỆT"
                          : "CHƯA QUÉT"}
                      </div>
                      <div className="text-[11px] opacity-85 mt-0.5">
                        Quét: {selectedStudentEval.thInfo.scanTime || "--"} |
                        Duyệt: {selectedStudentEval.thInfo.approveTime || "--"}
                      </div>
                    </div>
                  </div>

                  {/* Nút cảm ứng + Add LT / + Add TH / Xem Mã VietQR */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={addingManualMode !== null}
                      onClick={() =>
                        handleManualAdd(selectedStudent.cccd, "LT")
                      }
                      className={`flex-1 h-10 px-3 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        selectedStudentEval.subj.hasLT
                          ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                          : "bg-slate-200 text-slate-500"
                      }`}
                    >
                      {addingManualMode === "LT" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>+ Add LT</span>
                    </button>

                    <button
                      type="button"
                      disabled={addingManualMode !== null}
                      onClick={() =>
                        handleManualAdd(selectedStudent.cccd, "TH")
                      }
                      className={`flex-1 h-10 px-3 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        selectedStudentEval.subj.hasTH
                          ? "bg-amber-600 hover:bg-amber-700 text-white"
                          : "bg-slate-200 text-slate-500"
                      }`}
                    >
                      {addingManualMode === "TH" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>+ Add TH</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setQrStudentModal(selectedStudent)}
                      className="h-10 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Mã QR</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Bộ lọc Danh sách tổng */}
              <div className="grid grid-cols-12 gap-2 pt-1">
                <input
                  type="text"
                  value={totalSearch}
                  onChange={(e) => setTotalSearch(e.target.value)}
                  placeholder="Lọc danh sách tổng..."
                  className="col-span-5 h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                />
                <select
                  value={totalGvFilter}
                  onChange={(e) => setTotalGvFilter(e.target.value)}
                  className="col-span-4 h-9 px-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  <option value="">Tất cả GV</option>
                  {teacherOptions.map((gv) => (
                    <option key={gv} value={gv}>
                      {gv}
                    </option>
                  ))}
                </select>
                <select
                  value={totalStatusFilter}
                  onChange={(e) => setTotalStatusFilter(e.target.value as any)}
                  className="col-span-3 h-9 px-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                >
                  <option value="ALL">Tất cả ({activeModeStudents.length})</option>
                  <option value="APPROVED">Đã duyệt</option>
                  <option value="PENDING">Chờ duyệt</option>
                  <option value="ABSENT">Chưa quét</option>
                </select>
              </div>
            </div>

            {/* Bảng danh sách tổng (chạm chọn dòng để mở thẻ chi tiết & Add LT/TH) */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-100 text-slate-700 font-extrabold uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-2 text-center w-12">STT</th>
                    <th className="py-2.5 px-2 text-center w-14">SBD</th>
                    <th className="py-2.5 px-2 text-left">Họ tên</th>
                    <th className="py-2.5 px-2 text-center w-24">Ngày sinh</th>
                    <th className="py-2.5 px-2 text-center w-24">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTotalStudents.map((s) => {
                    const att =
                      attendanceSummary.evalMap.get(s.cccd) ||
                      evaluateAttendance(s);
                    const isSelected = selectedStudentCccd === s.cccd;
                    return (
                      <tr
                        key={s.cccd}
                        onClick={() => setSelectedStudentCccd(s.cccd)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-indigo-50"
                            : att.isApproved
                            ? "bg-emerald-50/50 hover:bg-emerald-50"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="py-2.5 px-2 text-center font-bold text-slate-700">
                          {s.stt}
                        </td>
                        <td className="py-2.5 px-2 text-center font-extrabold text-slate-900">
                          {s.sbd}
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="font-bold text-slate-900">
                            {s.name}
                            {s.ghep && (
                              <span className="ml-1 text-[10px] font-extrabold text-rose-600">
                                [GTL • {s.ghep}]
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            {s.cccd} • Hạng {s.hang}
                            {s.gv ? ` • GV: ${s.gv}` : ""}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-center text-slate-600">
                          {s.dob}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          {att.isApproved ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[10.5px]">
                              Đã duyệt
                            </span>
                          ) : att.hasError ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-extrabold text-[10.5px]">
                              Báo lỗi
                            </span>
                          ) : att.isScanned ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-extrabold text-[10.5px]">
                              Chờ duyệt
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-bold text-[10.5px]">
                              Chưa quét
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </aside>
        </div>
      )}

      {/* ============================================================
          MODAL 1: THỐNG KÊ THEO GIÁO VIÊN
      ============================================================ */}
      {gvModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[85dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Thống Kê Tham Dự Theo Giáo Viên
                </h3>
                <p className="text-xs text-slate-500">
                  Chạm vào tên Giáo viên để xem ngay danh sách học viên vắng của
                  Giáo viên đó.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportTeacherStatsExcel}
                  className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Xuất Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGvModalOpen(false)}
                  className="w-9 h-9 rounded-lg hover:bg-slate-200/70 flex items-center justify-center text-slate-500 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-xs sm:text-sm border-collapse">
                <thead className="sticky top-0 bg-slate-100 text-slate-700 font-extrabold uppercase text-xs border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 text-left">Giáo viên</th>
                    <th className="py-3 px-3 text-center">Tổng</th>
                    <th className="py-3 px-3 text-center text-emerald-700">
                      Tham dự (Quét / Duyệt)
                    </th>
                    <th className="py-3 px-3 text-center text-rose-700">
                      Vắng (Chưa quét / Chưa duyệt)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr className="bg-indigo-50/70 font-extrabold">
                    <td className="py-3 px-4 text-indigo-800">📊 TỔNG CỘNG</td>
                    <td className="py-3 px-3 text-center">
                      {attendanceSummary.total}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className="text-amber-700">
                        {attendanceSummary.scanned}
                      </span>{" "}
                      /{" "}
                      <span className="text-emerald-700">
                        {attendanceSummary.approved}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className="text-rose-700">
                        {attendanceSummary.unscannedAbsent}
                      </span>{" "}
                      /{" "}
                      <span className="text-amber-700">
                        {attendanceSummary.unapprovedAbsent}
                      </span>
                    </td>
                  </tr>
                  {teacherStatsRows.map((row) => (
                    <tr
                      key={row.gv}
                      onClick={() => {
                        setGvModalOpen(false);
                        setAbsentGvFilter(row.gv);
                        setAbsentModalOpen(true);
                      }}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {row.gv}
                      </td>
                      <td className="py-3 px-3 text-center font-semibold">
                        {row.total}
                      </td>
                      <td className="py-3 px-3 text-center font-extrabold">
                        <span className="text-amber-700">{row.scanned}</span>
                        <span className="text-slate-400 mx-1">/</span>
                        <span className="text-emerald-700">{row.approved}</span>
                      </td>
                      <td className="py-3 px-3 text-center font-extrabold">
                        <span className="text-rose-700">{row.absentScan}</span>
                        <span className="text-slate-400 mx-1">/</span>
                        <span className="text-amber-700">
                          {row.absentApprove}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL 2: DANH SÁCH HỌC VIÊN VẮNG / CHƯA DUYỆT
      ============================================================ */}
      {absentModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[88dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Danh Sách Học Viên Vắng / Chưa Duyệt
                </h3>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-xs font-bold">
                  <span className="px-2 py-0.5 rounded bg-slate-200/80 text-slate-800">
                    Tổng HS: {absentFilteredRows.countTotalGv}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                    Quét / Duyệt: {absentFilteredRows.countScannedGv} /{" "}
                    {absentFilteredRows.countApprovedGv}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                    Chưa quét (Vắng): {absentFilteredRows.countUnscannedGv}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                    Chờ duyệt: {absentFilteredRows.countPendingApproveGv}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportAbsentExcel}
                  className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Xuất Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAbsentModalOpen(false)}
                  className="w-9 h-9 rounded-lg hover:bg-slate-200/70 flex items-center justify-center text-slate-500 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-3 bg-white border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={absentGvFilter}
                onChange={(e) => setAbsentGvFilter(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-300 text-xs sm:text-sm font-bold text-slate-800"
              >
                <option value="">-- Tất cả Giáo viên --</option>
                {teacherOptions.map((gv) => (
                  <option key={gv} value={gv}>
                    Giáo viên: {gv}
                  </option>
                ))}
              </select>

              <select
                value={absentTypeFilter}
                onChange={(e) => setAbsentTypeFilter(e.target.value as any)}
                className="h-10 px-3 rounded-lg border border-slate-300 text-xs sm:text-sm font-bold text-slate-800"
              >
                <option value="all">
                  Tất cả (Chưa quét + Đã quét chờ duyệt)
                </option>
                <option value="unscanned">Chưa quét mã (Vắng mặt)</option>
                <option value="unapproved">Đã quét nhưng chưa duyệt</option>
                <option value="error">Đang báo lỗi (ERROR)</option>
              </select>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-xs sm:text-sm border-collapse">
                <thead className="sticky top-0 bg-slate-100 text-slate-700 font-extrabold uppercase text-xs border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 text-center">SBD</th>
                    <th className="py-2.5 px-3 text-left">Họ tên</th>
                    <th className="py-2.5 px-3 text-center">Nội dung SH</th>
                    <th className="py-2.5 px-3 text-center">Trạng thái</th>
                    <th className="py-2.5 px-3 text-center">Giáo viên</th>
                    <th className="py-2.5 px-3 text-right">Duyệt nhanh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {absentFilteredRows.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-slate-400 font-semibold"
                      >
                        Không có học viên nào trong mục này.
                      </td>
                    </tr>
                  ) : (
                    absentFilteredRows.rows.map(({ student: s, att }) => (
                      <tr
                        key={s.cccd}
                        className="hover:bg-slate-50 transition-colors"
                      >
                        <td className="py-2.5 px-3 text-center font-extrabold text-slate-900">
                          {s.sbd || s.stt}
                        </td>
                        <td
                          className="py-2.5 px-3 cursor-pointer"
                          onClick={() => {
                            setAbsentModalOpen(false);
                            setSelectedStudentCccd(s.cccd);
                            setDrawerOpen(true);
                          }}
                        >
                          <div className="font-bold text-slate-900">
                            {s.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            CCCD: {s.cccd} • Hạng {s.hang}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="text-xs font-semibold text-slate-700">
                            {s.ndsh || "SH lần đầu"}
                          </div>
                          <div className="inline-flex items-center gap-1 mt-0.5">
                            <span
                              className={`px-1.5 rounded text-[10px] font-extrabold ${
                                att.subj.hasLT
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-slate-100 text-slate-400 line-through"
                              }`}
                            >
                              L
                            </span>
                            <span
                              className={`px-1.5 rounded text-[10px] font-extrabold ${
                                att.subj.hasHinh
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-400 line-through"
                              }`}
                            >
                              H
                            </span>
                            {!att.subj.isMoto && (
                              <span
                                className={`px-1.5 rounded text-[10px] font-extrabold ${
                                  att.subj.hasDuong
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-slate-400 line-through"
                                }`}
                              >
                                Đ
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center text-xs font-bold">
                          {!att.isScanned ? (
                            <span className="text-rose-600">
                              ❌ Chưa quét mã
                            </span>
                          ) : (
                            <span className="text-amber-700">
                              {att.ltInfo.stat !== "VẮNG"
                                ? `LT: ${
                                    att.ltInfo.stat === "ERROR"
                                      ? "Báo lỗi"
                                      : "Chờ duyệt"
                                  } (${att.ltInfo.scanTime}) `
                                : ""}
                              {att.thInfo.stat !== "VẮNG"
                                ? `TH: ${
                                    att.thInfo.stat === "ERROR"
                                      ? "Báo lỗi"
                                      : "Chờ duyệt"
                                  } (${att.thInfo.scanTime})`
                                : ""}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center text-xs font-bold text-slate-700">
                          {s.gv || "Không rõ"}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {att.subj.hasLT && (
                              <button
                                type="button"
                                onClick={() => handleManualAdd(s.cccd, "LT")}
                                className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
                              >
                                + LT
                              </button>
                            )}
                            {att.subj.hasTH && (
                              <button
                                type="button"
                                onClick={() => handleManualAdd(s.cccd, "TH")}
                                className="h-8 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer"
                              >
                                + TH
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL 3: XEM NHANH HỒ SƠ ẢNH 3x4 & MÃ VIETQR HỌC VIÊN TRÊN TABLET
      ============================================================ */}
      {qrStudentModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5"
          onClick={() => setQrStudentModal(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden max-h-[90dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="rounded-lg bg-indigo-600 px-2.5 py-1 text-sm font-black">
                  STT {qrStudentModal.stt || "--"}
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-black uppercase">
                    {qrStudentModal.name}
                  </h3>
                  <p className="text-xs text-slate-300">
                    SBD: <strong>{qrStudentModal.sbd || "--"}</strong> • Hạng{" "}
                    <strong>{qrStudentModal.hang}</strong> • CCCD:{" "}
                    {qrStudentModal.cccd}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQrStudentModal(null)}
                className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              {/* Khối Ảnh chân dung 3x4 lớn + Thông tin đối chiếu nhanh */}
              <div className="flex flex-col sm:flex-row items-center sm:items-stretch gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="w-36 h-48 rounded-xl overflow-hidden border-2 border-slate-300 bg-white shadow-xs shrink-0">
                  {!portraitErrorMap[qrStudentModal.cccd] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/testing/minutes/portrait?cccd=${encodeURIComponent(
                        qrStudentModal.cccd
                      )}`}
                      alt={qrStudentModal.name}
                      onError={() =>
                        setPortraitErrorMap((prev) => ({
                          ...prev,
                          [qrStudentModal.cccd]: true,
                        }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-300">
                      <User className="w-12 h-12" />
                    </div>
                  )}
                </div>

                <div className="flex-1 grid grid-cols-2 gap-2.5 text-left w-full">
                  <div className="rounded-lg bg-white border border-slate-200 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      STT / Số báo danh
                    </div>
                    <div className="text-base font-black text-slate-950">
                      STT {qrStudentModal.stt || "--"} • SBD{" "}
                      {qrStudentModal.sbd || "--"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Hạng &amp; Ghép PET
                    </div>
                    <div className="text-base font-black text-indigo-800">
                      Hạng {qrStudentModal.hang || "--"}
                      {qrStudentModal.ghep
                        ? ` • GTL (${qrStudentModal.ghep})`
                        : ""}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Ngày sinh &amp; CCCD
                    </div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {qrStudentModal.dob || "--"} •{" "}
                      <span className="font-mono">{qrStudentModal.cccd}</span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Nội dung SH &amp; Giáo viên
                    </div>
                    <div className="text-xs font-extrabold text-slate-800">
                      {qrStudentModal.ndsh || "SH lần đầu"}
                      {qrStudentModal.gv ? ` • GV: ${qrStudentModal.gv}` : ""}
                    </div>
                  </div>
                </div>
              </div>

              {/* Khối Mã VietQR Lệ phí */}
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
                  Mã VietQR Lệ Phí Sát Hạch
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(qrStudentModal.qrItems || []).length === 0 ? (
                    <div className="col-span-3 py-5 text-center text-xs font-semibold text-slate-400 rounded-xl border border-dashed border-slate-200">
                      Học viên này chưa có dữ liệu Mã VietQR trong hệ thống.
                    </div>
                  ) : (
                    qrStudentModal.qrItems.map((q) => (
                      <div
                        key={q.key}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center text-center"
                      >
                        <span className="text-xs font-extrabold text-slate-800 uppercase mb-2">
                          {q.label}
                        </span>
                        <div className="p-2 bg-white rounded-lg border border-slate-200">
                          <QRCodeCanvas
                            value={q.qrString}
                            size={148}
                            level="M"
                          />
                        </div>
                        <span className="mt-2 text-sm font-black text-rose-600">
                          {q.amountDisplay}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL 4: TIỆN ÍCH NHẬP LỊCH SỬ CŨ TỪ GOOGLE SHEET (TÙY CHỌN)
      ============================================================ */}
      {demo1ModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Nhập Dữ Liệu Cũ Từ Sheet DEMO1 Vào SQL
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDemo1ModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-200/70 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 text-xs sm:text-sm">
              <p className="text-xs text-slate-600 leading-relaxed">
                Hệ thống hiện đã chạy <strong>trực tiếp 100% trên SQL Server của VPS</strong> (không cần đẩy dữ liệu lên Google Sheet nữa). Tiện ích này chỉ dùng khi bạn muốn kéo nốt dữ liệu cũ còn sót trên Sheet <code>DEMO1</code> về SQL Server.
              </p>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 uppercase mb-1">
                  Gán vào Kỳ Sát hạch (để trống nếu tự nhận diện)
                </label>
                <select
                  value={selectedPushDate}
                  onChange={(e) => setSelectedPushDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 font-bold text-slate-900"
                >
                  <option value="">-- Tự động nhận diện từ Sheet --</option>
                  {uniqueDateOptions.map((opt) => (
                    <option key={opt.date} value={opt.date}>
                      Kỳ {opt.date} ({opt.total} HV)
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDemo1ModalOpen(false)}
                  className="h-10 px-3.5 rounded-lg border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={pushingDemo1}
                  onClick={handleImportLegacyDemo1}
                  className="h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {pushingDemo1 ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CloudUpload className="w-4 h-4" />
                  )}
                  <span>Kéo dữ liệu cũ về SQL</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

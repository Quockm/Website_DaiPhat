"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as XLSX from "xlsx";
import {
  Activity,
  AlertTriangle,
  Bolt,
  CheckCircle2,
  ClipboardList,
  CloudUpload,
  Download,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getExamSchedules } from "@/actions/exam-schedules.actions";
import {
  CheckinItem,
  hasGhepAndPet,
  isApprovedStatus,
  isGroup1Candidate,
  isMotoHang,
  isTienThanhSchool,
  parseNdshSubjects,
  SupervisionSnapshot,
  SupervisionStudent,
} from "@/lib/testing-utils";

type SupervisionMode = "ALL_OTO" | "OTO_DAIPHAT" | "OTO_TIENTHANH" | "MOTO";
type ColumnTab = "pending" | "done" | "error";

interface ToastMsg {
  id: number;
  text: string;
  type: "success" | "error" | "info";
}

function splitOtoHang(list: CheckinItem[], studentMap: Map<string, SupervisionStudent>) {
  const gA: CheckinItem[] = [];
  const gB: CheckinItem[] = [];
  for (const item of list) {
    const st = findStudentFast(item, studentMap);
    const h = (item.hang || st?.hang || "").toUpperCase().trim();
    if (h === "B" || h === "B2" || h === "B1" || h.startsWith("B.")) {
      // Note: B.01 in checkin-oto-daiphat goes to C1/B.01 if not exact B/B1/B2
      if (h === "B" || h === "B2" || h === "B1") gA.push(item);
      else gB.push(item);
    } else {
      gB.push(item);
    }
  }
  return { groupA: gA, groupB: gB };
}

function splitMotoHang(list: CheckinItem[], studentMap: Map<string, SupervisionStudent>) {
  const a1: CheckinItem[] = [];
  const a: CheckinItem[] = [];
  for (const item of list) {
    const st = findStudentFast(item, studentMap);
    const h = (item.hang || st?.hang || "").toUpperCase().trim();
    if (h === "A1") a1.push(item);
    else a.push(item);
  }
  return { groupA: a1, groupB: a };
}

function findStudentFast(
  item: Pick<CheckinItem, "cccd" | "sbd">,
  byKey: Map<string, SupervisionStudent>
): SupervisionStudent | undefined {
  const c = (item.cccd || "").trim();
  if (c) {
    const exact = byKey.get(c) || byKey.get(c.replace(/^0+/, ""));
    if (exact) return exact;
  }
  const sbd = (item.sbd || "").trim();
  if (sbd) {
    return byKey.get(`SBD:${sbd}`);
  }
  return undefined;
}

function sortByStt(list: CheckinItem[]): CheckinItem[] {
  return [...list].sort((a, b) => (parseInt(a.stt, 10) || 0) - (parseInt(b.stt, 10) || 0));
}

export function ExamSupervisionCenter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isFullscreen = searchParams?.get("fullscreen") === "1";

  const [mode, setMode] = useState<SupervisionMode>("ALL_OTO");
  const [snapshot, setSnapshot] = useState<SupervisionSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [online, setOnline] = useState(true);
  const [selectedExamDate, setSelectedExamDate] = useState("");
  const [schedules, setSchedules] = useState<any[]>([]);

  const [col1Tab, setCol1Tab] = useState<ColumnTab>("pending");
  const [col2Tab, setCol2Tab] = useState<ColumnTab>("pending");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lookupInput, setLookupInput] = useState("");
  const [selectedStudent, setSelectedStudent] = useState<SupervisionStudent | null>(null);
  const [drawerSearch, setDrawerSearch] = useState("");
  const [drawerGvFilter, setDrawerGvFilter] = useState("");

  const [showGvModal, setShowGvModal] = useState(false);
  const [showAbsentModal, setShowAbsentModal] = useState(false);
  const [absentGvFilter, setAbsentGvFilter] = useState("");
  const [absentTypeFilter, setAbsentTypeFilter] = useState<"all" | "not_scanned" | "not_approved">("all");

  const [showSyncModal, setShowSyncModal] = useState(false);
  const [syncScheduleId, setSyncScheduleId] = useState("");
  const [syncSttByOrder, setSyncSttByOrder] = useState(false);
  const [syncClearCheckin, setSyncClearCheckin] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const knownPendingIdsRef = useRef<Set<number>>(new Set());
  const isInitialLoadRef = useRef(true);
  const [newItemIds, setNewItemIds] = useState<Set<number>>(new Set());

  const addToast = useCallback((text: string, type: ToastMsg["type"] = "success") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  const fetchData = useCallback(
    async (force = false) => {
      try {
        if (force) setRefreshing(true);
        const params = new URLSearchParams();
        if (force) params.set("force", "1");
        if (selectedExamDate) params.set("examDate", selectedExamDate);

        const res = await fetch(`/api/testing/supervision?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: SupervisionSnapshot = await res.json();

        const currentPending = new Set<number>();
        const newlyArrived = new Set<number>();
        for (const item of [...(data.checkin?.lt_pending || []), ...(data.checkin?.th_pending || [])]) {
          currentPending.add(item.idx);
          if (!isInitialLoadRef.current && !knownPendingIdsRef.current.has(item.idx)) {
            newlyArrived.add(item.idx);
          }
        }
        knownPendingIdsRef.current = currentPending;
        isInitialLoadRef.current = false;
        if (newlyArrived.size > 0) {
          setNewItemIds(newlyArrived);
        }

        setSnapshot(data);
        setOnline(true);
      } catch (err) {
        console.error("Fetch supervision error:", err);
        setOnline(false);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedExamDate]
  );

  useEffect(() => {
    getExamSchedules("SH").then((res) => {
      if (res.success && res.data) {
        setSchedules(res.data);
        if (res.data.length > 0) {
          setSyncScheduleId(String(res.data[0].id));
        }
      }
    });
  }, []);

  useEffect(() => {
    fetchData(false);
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && !document.hidden) {
        fetchData(false);
      }
    }, 3500);
    return () => clearInterval(timer);
  }, [fetchData]);

  // Fast student lookup index (by cccd, trimmed cccd, and SBD)
  const studentLookupMap = useMemo(() => {
    const map = new Map<string, SupervisionStudent>();
    for (const s of snapshot?.students || []) {
      const c = (s.cccd || "").trim();
      if (c) {
        map.set(c, s);
        map.set(c.replace(/^0+/, ""), s);
      }
      if (s.sbd) {
        map.set(`SBD:${s.sbd.trim()}`, s);
      }
    }
    return map;
  }, [snapshot?.students]);

  // Students scoped by current SupervisionMode
  const modeStudents = useMemo(() => {
    const all = snapshot?.students || [];
    return all.filter((s) => {
      const isMoto = isMotoHang(s.hang);
      if (mode === "MOTO") return isMoto;
      if (isMoto) return false;
      if (mode === "OTO_DAIPHAT") return !isTienThanhSchool(s.school);
      if (mode === "OTO_TIENTHANH") return isTienThanhSchool(s.school);
      return true; // ALL_OTO
    });
  }, [snapshot?.students, mode]);

  const modeStudentMap = useMemo(() => {
    const map = new Map<string, SupervisionStudent>();
    for (const s of modeStudents) {
      const c = (s.cccd || "").trim();
      if (c) {
        map.set(c, s);
        map.set(c.replace(/^0+/, ""), s);
      }
      if (s.sbd) map.set(`SBD:${s.sbd.trim()}`, s);
    }
    return map;
  }, [modeStudents]);

  // Duplicate CCCD count across all check-in lists
  const cccdCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const c = snapshot?.checkin;
    if (!c) return counts;
    const all = [
      ...c.lt_pending,
      ...c.lt_done,
      ...c.lt_error,
      ...c.th_pending,
      ...c.th_done,
      ...c.th_error,
    ];
    for (const item of all) {
      if (item.cccd) {
        counts[item.cccd] = (counts[item.cccd] || 0) + 1;
      }
    }
    return counts;
  }, [snapshot?.checkin]);

  const getCheckinDetail = useCallback(
    (cccd: string, type: "LT" | "TH") => {
      const statusMap = snapshot?.status_map || {};
      const st = statusMap[cccd] || {};
      let stat = "VẮNG";
      let scanTime = "";
      let approveTime = "";

      if (st[type]?.stat) {
        stat = st[type].stat;
        scanTime = (st[type].time || "").replace(/Ok/gi, "").replace(/[()]/g, "").trim();
        approveTime = st[type].approve_time || "";
      } else {
        for (const [k, v] of Object.entries(st)) {
          const isMatch =
            type === "LT"
              ? k.includes("LT") || (k.includes("UP") && !k.includes("TH"))
              : k.includes("TH") || (k.includes("DOWN") && !k.includes("LT"));
          if (isMatch && v) {
            if (isApprovedStatus(v.stat) || stat === "VẮNG") {
              stat = v.stat || stat;
              scanTime = (v.time || scanTime).replace(/Ok/gi, "").replace(/[()]/g, "").trim();
              approveTime = v.approve_time || approveTime;
            }
            if (isApprovedStatus(v.stat)) break;
          }
        }
      }

      if (snapshot?.checkin) {
        const listOrder =
          type === "LT"
            ? [...snapshot.checkin.lt_done, ...snapshot.checkin.lt_pending, ...snapshot.checkin.lt_error]
            : [...snapshot.checkin.th_done, ...snapshot.checkin.th_pending, ...snapshot.checkin.th_error];
        const found = listOrder.find((x) => x.cccd === cccd);
        if (found) {
          if (found.time_s) scanTime = found.time_s.replace(/Ok/gi, "").replace(/[()]/g, "").trim();
          if (found.approve_time) approveTime = found.approve_time;
          if (found.stat && stat === "VẮNG") stat = found.stat;
        }
      }

      return { stat, scanTime, approveTime };
    },
    [snapshot]
  );

  const evaluateAttendance = useCallback(
    (s: SupervisionStudent) => {
      const subj = parseNdshSubjects(s.ndsh, s.hang);
      const ltInfo = getCheckinDetail(s.cccd, "LT");
      const thInfo = getCheckinDetail(s.cccd, "TH");
      const isK = (s.note || "").trim().toLowerCase() === "k";

      const ltScanned = ltInfo.stat !== "VẮNG";
      const thScanned = thInfo.stat !== "VẮNG";
      const ltApproved = isApprovedStatus(ltInfo.stat) || isK;
      const thApproved = isApprovedStatus(thInfo.stat);

      return {
        subj,
        ltInfo,
        thInfo,
        isK,
        ltScanned,
        thScanned,
        ltApproved,
        thApproved,
        isScanned: ltScanned || thScanned || isK,
        isApproved: ltApproved || thApproved || isK,
      };
    },
    [getCheckinDetail]
  );

  // Organize check-in items into Column 1 and Column 2 per SupervisionMode
  const boardData = useMemo(() => {
    const emptyCol = {
      pending: [] as CheckinItem[],
      done: [] as CheckinItem[],
      error: [] as CheckinItem[],
    };
    const col1 = { pending: [...emptyCol.pending], done: [...emptyCol.done], error: [...emptyCol.error] };
    const col2 = { pending: [...emptyCol.pending], done: [...emptyCol.done], error: [...emptyCol.error] };

    const c = snapshot?.checkin;
    if (!c) {
      return { col1, col2, scannedCount: 0, doneCount: 0 };
    }

    const allItems = [
      ...c.lt_pending,
      ...c.th_pending,
      ...c.lt_done,
      ...c.th_done,
      ...c.lt_error,
      ...c.th_error,
    ];

    const scannedSet = new Set<string>();
    const doneSet = new Set<string>();

    for (const item of allItems) {
      const st = findStudentFast(item, modeStudentMap);
      if (!st) continue;

      const cccdKey = st.cccd || item.cccd;
      scannedSet.add(cccdKey);
      if (isApprovedStatus(item.stat)) doneSet.add(cccdKey);

      let belongsToCol1 = true;
      if (mode === "ALL_OTO") {
        belongsToCol1 = !isTienThanhSchool(st.school);
      } else {
        belongsToCol1 = isGroup1Candidate(item, st);
      }

      const targetCol = belongsToCol1 ? col1 : col2;
      if (item.stat === "ERROR") targetCol.error.push(item);
      else if (isApprovedStatus(item.stat)) targetCol.done.push(item);
      else targetCol.pending.push(item);
    }

    col1.pending = sortByStt(col1.pending);
    col2.pending = sortByStt(col2.pending);

    return {
      col1,
      col2,
      scannedCount: scannedSet.size,
      doneCount: doneSet.size,
    };
  }, [snapshot?.checkin, modeStudentMap, mode]);

  const handleUpdateStatus = async (idx: number, newStatus: string) => {
    try {
      const res = await fetch("/api/testing/supervision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_status", idx, new_status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Cập nhật thất bại");
      }
      addToast(
        isApprovedStatus(newStatus)
          ? "✅ Đã duyệt thí sinh"
          : newStatus === "ERROR"
          ? "⚠️ Đã chuyển sang Báo lỗi"
          : "↩️ Đã khôi phục Chờ duyệt",
        isApprovedStatus(newStatus) ? "success" : "info"
      );
      await fetchData(false);
    } catch (err: any) {
      addToast(err?.message || "Lỗi kết nối khi cập nhật", "error");
    }
  };

  const handleManualAdd = async (cccd: string, addMode: "LT" | "TH") => {
    try {
      const res = await fetch("/api/testing/supervision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "manual_add", cccd, mode: addMode }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Lỗi duyệt tay");
      addToast(`✅ Đã duyệt tay ${addMode} thành công!`);
      await fetchData(true);
    } catch (err: any) {
      addToast(err?.message || "Lỗi khi duyệt tay", "error");
    }
  };

  const handleClearCheckin = async () => {
    if (
      !confirm(
        "Bạn có chắc muốn XÓA SẠCH danh sách quét trong sheet CHECK_IN (giữ lại tiêu đề) để bắt đầu ngày thi mới?"
      )
    ) {
      return;
    }
    try {
      const res = await fetch("/api/testing/supervision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear_checkin" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Không thể xóa CHECK_IN");
      addToast("🧹 Đã làm mới sheet CHECK_IN!");
      await fetchData(true);
    } catch (err: any) {
      addToast(err?.message || "Lỗi xóa CHECK_IN", "error");
    }
  };

  const handleSyncToSheet = async () => {
    if (!syncScheduleId) {
      addToast("Vui lòng chọn kỳ Sát hạch cần đồng bộ", "error");
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch("/api/testing/gs-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduleId: syncScheduleId,
          stt_by_order: syncSttByOrder,
          clear_checkin: syncClearCheckin,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || "Đồng bộ thất bại");
      addToast(data.message || "☁️ Đã đồng bộ danh sách lên Google Sheet!");
      setShowSyncModal(false);
      await fetchData(true);
    } catch (err: any) {
      addToast(err?.message || "Lỗi đồng bộ Google Sheet", "error");
    } finally {
      setSyncing(false);
    }
  };

  const handleLookupChange = (val: string) => {
    setLookupInput(val);
    const q = val.trim().toLowerCase();
    if (!q) {
      setSelectedStudent(null);
      return;
    }
    const found =
      modeStudents.find(
        (s) =>
          (s.sbd || "").toLowerCase() === q ||
          s.cccd === q ||
          (s.name || "").toLowerCase().includes(q)
      ) ||
      (snapshot?.students || []).find(
        (s) =>
          (s.sbd || "").toLowerCase() === q ||
          s.cccd === q ||
          (s.name || "").toLowerCase().includes(q)
      );
    setSelectedStudent(found || null);
  };

  const toggleFullscreen = () => {
    const nextParams = new URLSearchParams(searchParams?.toString() || "");
    if (isFullscreen) nextParams.delete("fullscreen");
    else nextParams.set("fullscreen", "1");
    const qs = nextParams.toString();
    router.replace(qs ? `/exams/testing/supervision?${qs}` : "/exams/testing/supervision");
  };

  // Teacher Stats & Absent Lists
  const teachersList = useMemo(() => {
    return Array.from(new Set(modeStudents.map((s) => (s.gv || "").trim()).filter(Boolean))).sort();
  }, [modeStudents]);

  const gvStats = useMemo(() => {
    const map: Record<
      string,
      { gv: string; total: number; scanned: number; approved: number; notScanned: number; notApproved: number }
    > = {};
    for (const s of modeStudents) {
      const gv = (s.gv || "").trim() || "Chưa phân bổ";
      if (!map[gv]) {
        map[gv] = { gv, total: 0, scanned: 0, approved: 0, notScanned: 0, notApproved: 0 };
      }
      const att = evaluateAttendance(s);
      map[gv].total++;
      if (att.isScanned) map[gv].scanned++;
      else map[gv].notScanned++;
      if (att.isApproved) map[gv].approved++;
      else map[gv].notApproved++;
    }
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [modeStudents, evaluateAttendance]);

  const absentStudents = useMemo(() => {
    return modeStudents
      .map((s) => ({ student: s, att: evaluateAttendance(s) }))
      .filter(({ att }) => !att.isApproved)
      .filter(({ student }) => {
        if (!absentGvFilter) return true;
        const gv = (student.gv || "").trim() || "Chưa phân bổ";
        return gv === absentGvFilter;
      })
      .filter(({ att }) => {
        if (absentTypeFilter === "not_scanned") return !att.isScanned;
        if (absentTypeFilter === "not_approved") return att.isScanned && !att.isApproved;
        return true;
      });
  }, [modeStudents, evaluateAttendance, absentGvFilter, absentTypeFilter]);

  const absentTotals = useMemo(() => {
    let notScanned = 0;
    let notApproved = 0;
    for (const { att } of absentStudents) {
      if (!att.isScanned) notScanned++;
      else notApproved++;
    }
    return { total: absentStudents.length, notScanned, notApproved };
  }, [absentStudents]);

  const exportAbsentExcel = () => {
    if (absentStudents.length === 0) {
      addToast("Không có học viên vắng / chưa duyệt để xuất!", "info");
      return;
    }
    const rows = absentStudents.map(({ student: s, att }) => ({
      STT: s.stt,
      SBD: s.sbd,
      "Họ và Tên": s.name,
      "Ngày Sinh": s.dob,
      CCCD: s.cccd,
      Hạng: s.hang,
      "Nội dung SH": s.ndsh || "",
      "Giáo Viên": s.gv || "",
      "Trường": s.school || "",
      "Trạng thái": !att.isScanned ? "Chưa quét mã (Vắng mặt)" : "Đã quét nhưng chưa duyệt",
      "Lý thuyết": att.isK ? "K (Đã duyệt)" : att.ltInfo.stat,
      "Thực hành": att.thInfo.stat,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DS_Vang");
    XLSX.writeFile(wb, `DS_Vang_Sat_Hach_${mode}.xlsx`);
  };

  // Filtered list inside Right Drawer
  const drawerStudents = useMemo(() => {
    const q = drawerSearch.trim().toLowerCase();
    return modeStudents.filter((s) => {
      if (drawerGvFilter) {
        const gv = (s.gv || "").trim() || "Chưa phân bổ";
        if (gv !== drawerGvFilter) return false;
      }
      if (!q) return true;
      return (
        (s.name || "").toLowerCase().includes(q) ||
        (s.sbd || "").toLowerCase().includes(q) ||
        (s.stt || "").toLowerCase().includes(q) ||
        (s.cccd || "").toLowerCase().includes(q)
      );
    });
  }, [modeStudents, drawerSearch, drawerGvFilter]);

  // Column Metadata by Mode
  const colConfig = useMemo(() => {
    if (mode === "ALL_OTO") {
      return {
        col1Title: "ĐẠI PHÁT",
        col1Badge: "Hạng B / C1",
        col2Title: "TIẾN THÀNH",
        col2Badge: "Hạng B / C1",
        subALabel: "Hạng B",
        subBLabel: "Hạng C1 & Khác",
        splitter: (l: CheckinItem[]) => splitOtoHang(l, studentLookupMap),
      };
    }
    if (mode === "MOTO") {
      return {
        col1Title: "HỒ SƠ MỚI",
        col1Badge: "Mô tô Mới",
        col2Title: "VẮNG RỚT (THI LẠI)",
        col2Badge: "Thi lại Mô tô",
        subALabel: "Hạng A1",
        subBLabel: "Hạng A",
        splitter: (l: CheckinItem[]) => splitMotoHang(l, studentLookupMap),
      };
    }
    return {
      col1Title: "MỚI & LẠI 3 MÔN",
      col1Badge: mode === "OTO_DAIPHAT" ? "Ô tô Đại Phát" : "Ô tô Tiến Thành",
      col2Title: "SH LẠI (1–2 MÔN)",
      col2Badge: "Thi lại từng phần",
      subALabel: "Hạng B",
      subBLabel: "Hạng C1, B.01",
      splitter: (l: CheckinItem[]) => splitOtoHang(l, studentLookupMap),
    };
  }, [mode, studentLookupMap]);

  const splitStatsSummary = useMemo(() => {
    if (mode === "MOTO") {
      const p1 = splitMotoHang(boardData.col1.pending, studentLookupMap);
      const d1 = splitMotoHang(boardData.col1.done, studentLookupMap);
      const p2 = splitMotoHang(boardData.col2.pending, studentLookupMap);
      const d2 = splitMotoHang(boardData.col2.done, studentLookupMap);
      return {
        left: `A1: ${p1.groupA.length + p2.groupA.length} chờ / ${d1.groupA.length + d2.groupA.length} duyệt`,
        right: `A: ${p1.groupB.length + p2.groupB.length} chờ / ${d1.groupB.length + d2.groupB.length} duyệt`,
      };
    }
    const p1 = splitOtoHang(boardData.col1.pending, studentLookupMap);
    const d1 = splitOtoHang(boardData.col1.done, studentLookupMap);
    const p2 = splitOtoHang(boardData.col2.pending, studentLookupMap);
    const d2 = splitOtoHang(boardData.col2.done, studentLookupMap);
    return {
      left: `B: ${p1.groupA.length + p2.groupA.length} chờ / ${d1.groupA.length + d2.groupA.length} duyệt`,
      right: `C1: ${p1.groupB.length + p2.groupB.length} chờ / ${d1.groupB.length + d2.groupB.length} duyệt`,
    };
  }, [mode, boardData, studentLookupMap]);

  const totalHs = modeStudents.length;
  const scannedCount = boardData.scannedCount;
  const doneCount = boardData.doneCount;
  const absentCount = Math.max(0, totalHs - scannedCount);

  const renderCard = (item: CheckinItem) => {
    const st = findStudentFast(item, studentLookupMap);
    const isGtl = Boolean((item.ghep || st?.ghep || "").trim());
    const hangVal = item.hang || st?.hang || "";
    const isDuplicate = (cccdCounts[item.cccd] || 0) > 1;
    const isNew = newItemIds.has(item.idx);
    const isTh = item.loai.includes("TH") || (item.loai.includes("DOWN") && !item.loai.includes("LT"));

    const rawNdsh = st?.ndsh || (item.ndsh && item.ndsh.toUpperCase() !== hangVal.toUpperCase() ? item.ndsh : "");
    const showRetakeTag =
      rawNdsh && (rawNdsh.toLowerCase().includes("lại") || rawNdsh.toLowerCase().includes("lai"));

    return (
      <div
        key={`${item.idx}-${item.cccd}`}
        onClick={() => handleUpdateStatus(item.idx, "DONE")}
        onContextMenu={(e) => {
          e.preventDefault();
          handleUpdateStatus(item.idx, "ERROR");
        }}
        title="Click trái để Duyệt (DONE) • Click phải để Báo lỗi (ERROR)"
        className={`group flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 cursor-pointer transition-all select-none ${
          isDuplicate
            ? "bg-rose-50 border-rose-400 shadow-sm"
            : isNew
            ? "bg-emerald-50 border-emerald-400 shadow-sm animate-pulse"
            : "bg-white border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/30 hover:shadow-sm"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center font-black text-slate-800 text-sm shrink-0 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 transition-colors">
            {item.stt || "-"}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {isDuplicate && (
                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                  ⚠ TRÙNG
                </span>
              )}
              <span className={`font-bold text-sm truncate ${isGtl ? "text-amber-700" : "text-slate-900"}`}>
                {item.name}
              </span>
              {isGtl && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                  GTL
                </span>
              )}
              {showRetakeTag && (
                <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 text-[10px] font-bold">
                  {rawNdsh.toUpperCase()}
                </span>
              )}
              {isNew && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                  NEW
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              SBD: <strong className="text-slate-700">{item.sbd || "-"}</strong> | NS: {item.dob || "-"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right">
            <div
              className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold border ${
                hangVal.toUpperCase().includes("B")
                  ? "bg-blue-50 text-blue-700 border-blue-200"
                  : "bg-purple-50 text-purple-700 border-purple-200"
              }`}
            >
              {hangVal || "-"}
            </div>
            <div className="text-[11px] text-slate-600 font-mono mt-0.5 flex items-center justify-end gap-1">
              <span className={isTh ? "text-rose-600 font-bold" : "text-emerald-600 font-bold"}>
                {isTh ? "▼ TH" : "▲ LT"}
              </span>
              <span>{item.time_s}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleUpdateStatus(item.idx, "ERROR");
            }}
            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 transition-all"
            title="Chuyển sang Báo lỗi"
          >
            <XCircle className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  const renderColumnTable = (list: CheckinItem[], tab: ColumnTab) => {
    if (list.length === 0) {
      return (
        <div className="py-10 text-center text-xs text-slate-400 italic">
          {tab === "done" ? "Chưa có học viên đã duyệt" : "Không có mục báo lỗi"}
        </div>
      );
    }
    return (
      <div className="overflow-x-auto overflow-y-hidden bg-white rounded-lg border border-slate-200">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
            <tr>
              <th className="px-2.5 py-2.5 text-center w-12 whitespace-nowrap">STT</th>
              <th className="px-2.5 py-2.5 text-center w-16 whitespace-nowrap">SBD</th>
              <th className="px-2.5 py-2.5">Họ tên</th>
              <th className="px-2.5 py-2.5 text-center whitespace-nowrap">Giờ quét / Duyệt</th>
              <th className="px-2.5 py-2.5 text-center w-20 whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((item) => {
              const st = findStudentFast(item, studentLookupMap);
              const isGtl = Boolean((item.ghep || st?.ghep || "").trim());
              const isTh = item.loai.includes("TH") || (item.loai.includes("DOWN") && !item.loai.includes("LT"));
              const scanClean = (item.time_s || "").replace(/Ok/gi, "").replace(/[()]/g, "").trim();
              return (
                <tr key={`${item.idx}-${item.cccd}`} className="hover:bg-indigo-50/25 transition-colors">
                  <td className="px-2.5 py-2 text-center font-bold text-slate-700 whitespace-nowrap">{item.stt}</td>
                  <td className="px-2.5 py-2 text-center font-semibold text-indigo-700 whitespace-nowrap">{item.sbd}</td>
                  <td className="px-2.5 py-2 font-medium text-slate-800">
                    {item.name}
                    {isGtl && <span className="ml-1 text-[10px] font-bold text-amber-700 whitespace-nowrap">[GTL]</span>}
                    <div className="text-[10px] text-slate-400 whitespace-nowrap">Hạng {item.hang || st?.hang || "-"}</div>
                  </td>
                  <td className="px-2.5 py-2 text-center whitespace-nowrap">
                    <div>
                      <span className={isTh ? "text-rose-600 font-bold" : "text-emerald-600 font-bold"}>
                        {isTh ? "▼ TH" : "▲ LT"}
                      </span>{" "}
                      {scanClean}
                    </div>
                    {item.approve_time && (
                      <div className="text-[10px] text-emerald-600 font-semibold whitespace-nowrap">✅ Duyệt: {item.approve_time}</div>
                    )}
                  </td>
                  <td className="px-2.5 py-2 text-center whitespace-nowrap">
                    <div className="flex items-center justify-center gap-1">
                      {tab !== "done" && (
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(item.idx, "DONE")}
                          className="p-1 rounded bg-emerald-50 text-emerald-600 hover:bg-emerald-100 cursor-pointer"
                          title="Duyệt (DONE)"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(item.idx, "")}
                        className="p-1 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                        title="Đưa lại Chờ duyệt"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const renderColumn = (
    title: string,
    badge: string,
    colData: { pending: CheckinItem[]; done: CheckinItem[]; error: CheckinItem[] },
    activeTab: ColumnTab,
    setActiveTab: (t: ColumnTab) => void,
    accent: "indigo" | "amber"
  ) => {
    const { groupA, groupB } = colConfig.splitter(colData.pending);
    return (
      <div className="flex flex-col bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden min-h-[500px] min-w-0">
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-2.5 h-8 rounded-full shrink-0 ${
                accent === "indigo" ? "bg-indigo-600" : "bg-amber-500"
              }`}
            />
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm sm:text-base leading-snug text-slate-900">
                {title}
              </h3>
              <span className="text-xs text-slate-500 font-medium block mt-0.5">{badge}</span>
            </div>
          </div>
          <div className="flex flex-wrap bg-white p-1 rounded-lg border border-slate-200 gap-1 text-xs font-bold shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab("pending")}
              className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === "pending"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Chờ ({colData.pending.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("done")}
              className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === "done"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Đã duyệt ({colData.done.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("error")}
              className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === "error"
                  ? "bg-rose-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Lỗi ({colData.error.length})
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 bg-slate-50/50">
          {activeTab === "pending" ? (
            colData.pending.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center py-12 text-slate-400 text-sm">
                <CheckCircle2 className="w-8 h-8 mb-2 text-emerald-400/70" />
                Không có học viên chờ duyệt
              </div>
            ) : (
              <div className="grid grid-cols-1 2xl:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase text-blue-700 bg-blue-50 border border-blue-100 rounded-md px-2.5 py-1 flex justify-between">
                    <span>{colConfig.subALabel}</span>
                    <span>{groupA.length}</span>
                  </div>
                  <div className="space-y-1.5">
                    {groupA.map(renderCard)}
                    {groupA.length === 0 && (
                      <div className="text-center text-xs text-slate-400 py-4 italic">Trống</div>
                    )}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase text-purple-700 bg-purple-50 border border-purple-100 rounded-md px-2.5 py-1 flex justify-between">
                    <span>{colConfig.subBLabel}</span>
                    <span>{groupB.length}</span>
                  </div>
                  <div className="space-y-1.5">
                    {groupB.map(renderCard)}
                    {groupB.length === 0 && (
                      <div className="text-center text-xs text-slate-400 py-4 italic">Trống</div>
                    )}
                  </div>
                </div>
              </div>
            )
          ) : activeTab === "done" ? (
            renderColumnTable(colData.done, "done")
          ) : (
            renderColumnTable(colData.error, "error")
          )}
        </div>
      </div>
    );
  };

  const selectedAttendance = selectedStudent ? evaluateAttendance(selectedStudent) : null;

  return (
    <div className={`space-y-4 ${isFullscreen ? "min-h-screen bg-slate-100 p-4" : ""}`}>
      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-semibold text-white pointer-events-auto ${
              t.type === "error" ? "bg-rose-600" : t.type === "info" ? "bg-slate-800" : "bg-emerald-600"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>

      {/* Top Supervision Bar */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
        <div className="p-4 sm:p-5 bg-slate-50/70 space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0 mt-0.5 sm:mt-0">
                <Activity className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-extrabold text-slate-900 leading-snug">
                    Trung Tâm Giám Sát &amp; Điều Hành Sát Hạch
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap shrink-0 border ${
                      online
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-rose-50 text-rose-700 border-rose-200"
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${online ? "bg-emerald-500 animate-ping" : "bg-rose-500"}`} />
                    {online ? "ONLINE" : "OFFLINE"}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Đồng bộ realtime Google Sheet &bull; Click trái thẻ để duyệt, click phải để báo lỗi
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedExamDate}
                onChange={(e) => setSelectedExamDate(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-full"
                title="Lọc nguồn học viên"
              >
                <option value="">Nguồn trực tiếp: Sheet DATA</option>
                {(snapshot?.examDates || []).map((d) => (
                  <option key={d} value={d}>
                    Kỳ thi DB: {d}
                  </option>
                ))}
              </select>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowSyncModal(true)}
                className="gap-1.5 bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50 font-bold rounded-lg h-9"
              >
                <CloudUpload className="w-4 h-4 shrink-0" /> Đồng bộ Sheet
              </Button>
              <Button variant="outline" size="sm" onClick={() => fetchData(true)} disabled={refreshing} className="gap-1.5 bg-white rounded-lg h-9">
                <RefreshCw className={`w-4 h-4 shrink-0 ${refreshing ? "animate-spin" : ""}`} /> Tải lại
              </Button>
              <Link href="/exams/testing/point">
                <Button size="sm" className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg h-9">
                  <Bolt className="w-4 h-4 text-amber-300 shrink-0" /> Nhập điểm SH
                </Button>
              </Link>
              <Button variant="outline" size="sm" onClick={toggleFullscreen} className="gap-1.5 bg-white rounded-lg h-9" title="Chế độ toàn màn hình">
                {isFullscreen ? <Minimize2 className="w-4 h-4 shrink-0" /> : <Maximize2 className="w-4 h-4 shrink-0" />}
                {isFullscreen ? "Thu gọn" : "Toàn màn hình"}
              </Button>
            </div>
          </div>

          {snapshot && !snapshot.sheetConnected && snapshot.sheetWarning && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <strong>Lưu ý kết nối Google Sheet:</strong> {snapshot.sheetWarning}. Hệ thống đang hiển thị danh sách từ SQL Server.
              </span>
            </div>
          )}

          {/* Mode Switcher + KPI Counters */}
          <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3 pt-3 border-t border-slate-200/80">
            <div className="inline-flex flex-wrap bg-white p-1 rounded-xl border border-slate-200 gap-1 self-start max-w-full shadow-2xs">
              {(
                [
                  { id: "ALL_OTO", label: "Tổng hợp Ô tô (ĐP & TT)" },
                  { id: "OTO_DAIPHAT", label: "Ô tô Đại Phát" },
                  { id: "OTO_TIENTHANH", label: "Ô tô Tiến Thành" },
                  { id: "MOTO", label: "Mô tô (A1, A)" },
                ] as { id: SupervisionMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold leading-snug transition-all cursor-pointer ${
                    mode === m.id ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold px-3 py-1.5 rounded-lg bg-white text-slate-700 border border-slate-200">
                <span>{splitStatsSummary.left}</span>
                <span className="text-slate-300">|</span>
                <span>{splitStatsSummary.right}</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                <span className="px-2.5 py-1.5 rounded-lg bg-white text-slate-800 border border-slate-200 whitespace-nowrap">
                  Tổng HS: {totalHs}
                </span>
                <span className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
                  Đã quét: {scannedCount}
                </span>
                <span className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                  Đã duyệt: {doneCount}
                </span>
                <span className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
                  Vắng: {absentCount}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button variant="outline" size="sm" onClick={() => setDrawerOpen(true)} className="gap-1.5 bg-white rounded-lg font-semibold">
                  <ClipboardList className="w-4 h-4 text-indigo-600 shrink-0" /> Tra cứu ({totalHs})
                </Button>
                <Button variant="outline" size="sm" onClick={() => setShowGvModal(true)} className="gap-1.5 bg-white rounded-lg font-semibold">
                  <Users className="w-4 h-4 text-sky-600 shrink-0" /> TK GV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setAbsentGvFilter("");
                    setShowAbsentModal(true);
                  }}
                  className="gap-1.5 bg-white border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg font-bold"
                >
                  <UserX className="w-4 h-4 shrink-0" /> DS Vắng ({totalHs - doneCount})
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column Supervision Board */}
      {loading && !snapshot ? (
        <div className="bg-white rounded-xl border border-slate-200 p-16 text-center text-slate-500">
          Đang tải dữ liệu giám sát Sát hạch...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {renderColumn(colConfig.col1Title, colConfig.col1Badge, boardData.col1, col1Tab, setCol1Tab, "indigo")}
          {renderColumn(colConfig.col2Title, colConfig.col2Badge, boardData.col2, col2Tab, setCol2Tab, "amber")}
        </div>
      )}

      {/* Right Slide-Over Drawer: Lookup & Student List */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-sm"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800 truncate">Danh sách &amp; Tra cứu Học viên</h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearCheckin}
                  className="text-rose-600 hover:bg-rose-50 text-xs font-bold gap-1 rounded-lg"
                  title="Xóa toàn bộ lượt quét trên CHECK_IN khi sang ngày thi mới"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Reset CHECK_IN
                </Button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 border-b border-slate-200 space-y-3 bg-white">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={lookupInput}
                  onChange={(e) => handleLookupChange(e.target.value)}
                  placeholder="Nhập nhanh SBD, CCCD hoặc Họ tên để kiểm tra & duyệt tay..."
                  className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              {selectedStudent && selectedAttendance && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-base font-extrabold text-indigo-950">{selectedStudent.name}</div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        SBD: <strong>{selectedStudent.sbd || "-"}</strong> &bull; STT:{" "}
                        <strong>{selectedStudent.stt || "-"}</strong> &bull; CCCD:{" "}
                        <strong className="font-mono">{selectedStudent.cccd}</strong> &bull; NS:{" "}
                        {selectedStudent.dob || "-"}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        Trường: <strong>{selectedStudent.school || "-"}</strong> &bull; GV:{" "}
                        <strong>{selectedStudent.gv || "-"}</strong> &bull; Hạng:{" "}
                        <strong className="text-indigo-700">{selectedStudent.hang || "-"}</strong>
                      </div>
                      {(selectedStudent.ghep || selectedStudent.pet || selectedStudent.note) && (
                        <div className="text-xs text-amber-800 mt-0.5">
                          {selectedStudent.ghep || selectedStudent.pet
                            ? `Ghép/PET: ${selectedStudent.ghep || selectedStudent.pet} `
                            : ""}
                          {selectedStudent.note ? `| Ghi chú: ${selectedStudent.note}` : ""}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedAttendance.subj.hasLT && (
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-xs font-bold">
                        ✔ Lý thuyết (L)
                      </span>
                    )}
                    {selectedAttendance.subj.hasHinh && (
                      <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-xs font-bold">
                        ✔ Hình (H)
                      </span>
                    )}
                    {selectedAttendance.subj.hasDuong && (
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs font-bold">
                        ✔ Đường (Đ)
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-700">LÝ THUYẾT: </span>
                        {selectedAttendance.isK ? (
                          <span className="text-emerald-600 font-bold">Miễn / Đạt (K)</span>
                        ) : selectedAttendance.ltApproved ? (
                          <span className="text-emerald-600 font-bold">
                            ĐÃ DUYỆT ({selectedAttendance.ltInfo.approveTime || selectedAttendance.ltInfo.scanTime})
                          </span>
                        ) : selectedAttendance.ltScanned ? (
                          <span className="text-amber-600 font-bold">
                            CHỜ DUYỆT ({selectedAttendance.ltInfo.scanTime})
                          </span>
                        ) : (
                          <span className="text-rose-600 font-bold">CHƯA QUÉT</span>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleManualAdd(selectedStudent.cccd, "LT")}
                        className="h-7 px-2 text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50 shrink-0"
                      >
                        + Duyệt LT
                      </Button>
                    </div>

                    <div className="p-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-700">THỰC HÀNH: </span>
                        {selectedAttendance.thApproved ? (
                          <span className="text-emerald-600 font-bold">
                            ĐÃ DUYỆT ({selectedAttendance.thInfo.approveTime || selectedAttendance.thInfo.scanTime})
                          </span>
                        ) : selectedAttendance.thScanned ? (
                          <span className="text-amber-600 font-bold">
                            CHỜ DUYỆT ({selectedAttendance.thInfo.scanTime})
                          </span>
                        ) : (
                          <span className="text-rose-600 font-bold">CHƯA QUÉT</span>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleManualAdd(selectedStudent.cccd, "TH")}
                        className="h-7 px-2 text-xs text-indigo-700 border-indigo-200 hover:bg-indigo-50 shrink-0"
                      >
                        + Duyệt TH
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={drawerSearch}
                  onChange={(e) => setDrawerSearch(e.target.value)}
                  placeholder="Lọc danh sách..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <select
                value={drawerGvFilter}
                onChange={(e) => setDrawerGvFilter(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Tất cả Giáo viên</option>
                {teachersList.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto bg-white">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2.5 text-center whitespace-nowrap">STT</th>
                    <th className="px-3 py-2.5 text-center whitespace-nowrap">SBD</th>
                    <th className="px-3 py-2.5">Họ tên / CCCD</th>
                    <th className="px-3 py-2.5 text-center whitespace-nowrap">Hạng</th>
                    <th className="px-3 py-2.5">Giáo viên</th>
                    <th className="px-3 py-2.5 text-center whitespace-nowrap">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {drawerStudents.map((s) => {
                    const att = evaluateAttendance(s);
                    const isSelected = selectedStudent?.cccd === s.cccd;
                    return (
                      <tr
                        key={s.cccd}
                        onClick={() => {
                          setSelectedStudent(s);
                          setLookupInput(s.sbd || s.cccd);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? "bg-indigo-50" : "hover:bg-indigo-50/25"
                        }`}
                      >
                        <td className="px-3 py-2 text-center font-medium text-slate-500 whitespace-nowrap">{s.stt}</td>
                        <td className="px-3 py-2 text-center font-bold text-indigo-700 whitespace-nowrap">{s.sbd || "-"}</td>
                        <td className="px-3 py-2">
                          <div className="font-bold text-slate-800">{s.name}</div>
                          <div className="text-[10px] text-slate-500 font-mono whitespace-nowrap">{s.cccd}</div>
                        </td>
                        <td className="px-3 py-2 text-center font-bold text-indigo-600 whitespace-nowrap">{s.hang}</td>
                        <td className="px-3 py-2 text-slate-600">{s.gv || "-"}</td>
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          {att.isApproved ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold whitespace-nowrap">
                              Đã duyệt
                            </span>
                          ) : att.isScanned ? (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-700 font-bold whitespace-nowrap">
                              Chờ duyệt
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-bold whitespace-nowrap">Vắng</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
              <Button variant="outline" onClick={() => setDrawerOpen(false)} className="bg-white rounded-lg">
                Đóng
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Thống Kê Theo Giáo Viên */}
      {showGvModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setShowGvModal(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-800">Thống Kê Tham Dự Theo Giáo Viên</h3>
                  <p className="text-xs text-slate-500">Click vào một giáo viên để xem danh sách học viên chưa duyệt / vắng</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGvModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto bg-white">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 sticky top-0 z-10">
                  <tr>
                    <th className="px-4 py-3">Giáo Viên</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">Tổng HV</th>
                    <th className="px-4 py-3 text-center text-blue-700 whitespace-nowrap">Đã quét</th>
                    <th className="px-4 py-3 text-center text-emerald-700 whitespace-nowrap">Đã duyệt</th>
                    <th className="px-4 py-3 text-center text-amber-700 whitespace-nowrap">Chưa duyệt</th>
                    <th className="px-4 py-3 text-center text-rose-700 whitespace-nowrap">Chưa quét (Vắng)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gvStats.map((g) => (
                    <tr
                      key={g.gv}
                      onClick={() => {
                        setShowGvModal(false);
                        setAbsentGvFilter(g.gv);
                        setShowAbsentModal(true);
                      }}
                      className="hover:bg-indigo-50/25 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 font-bold text-slate-800">{g.gv}</td>
                      <td className="px-4 py-3 text-center font-bold whitespace-nowrap">{g.total}</td>
                      <td className="px-4 py-3 text-center font-semibold text-blue-600 whitespace-nowrap">{g.scanned}</td>
                      <td className="px-4 py-3 text-center font-bold text-emerald-600 whitespace-nowrap">{g.approved}</td>
                      <td className="px-4 py-3 text-center font-bold text-amber-600 whitespace-nowrap">{g.notApproved}</td>
                      <td className="px-4 py-3 text-center font-bold text-rose-600 whitespace-nowrap">{g.notScanned}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
              <Button variant="outline" onClick={() => setShowGvModal(false)} className="bg-white rounded-lg">
                Đóng
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Danh Sách Học Viên Vắng / Chưa Duyệt */}
      {showAbsentModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setShowAbsentModal(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <UserX className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-slate-800">Danh Sách Học Viên Vắng / Chưa Duyệt</h3>
                  <p className="text-xs text-slate-500">Click vào học viên để mở khung tra cứu &amp; duyệt tay nhanh</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAbsentModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="px-3 py-1 rounded-lg bg-slate-100 text-slate-800 whitespace-nowrap">
                  Tổng: {absentTotals.total}
                </span>
                <span className="px-3 py-1 rounded-lg bg-rose-100 text-rose-700 whitespace-nowrap">
                  Chưa quét mã: {absentTotals.notScanned}
                </span>
                <span className="px-3 py-1 rounded-lg bg-amber-100 text-amber-700 whitespace-nowrap">
                  Đã quét chờ duyệt: {absentTotals.notApproved}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={absentGvFilter}
                  onChange={(e) => setAbsentGvFilter(e.target.value)}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">Tất cả Giáo viên</option>
                  {teachersList.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <select
                  value={absentTypeFilter}
                  onChange={(e) => setAbsentTypeFilter(e.target.value as any)}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="not_scanned">Chưa quét mã (Vắng mặt)</option>
                  <option value="not_approved">Đã quét nhưng chưa duyệt</option>
                </select>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-white">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 sticky top-0 z-10">
                  <tr>
                    <th className="px-4 py-3 text-center whitespace-nowrap">STT</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">SBD</th>
                    <th className="px-4 py-3">Họ Tên</th>
                    <th className="px-4 py-3 font-mono whitespace-nowrap">CCCD</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">Hạng</th>
                    <th className="px-4 py-3 whitespace-nowrap">Nội dung SH</th>
                    <th className="px-4 py-3">Giáo Viên</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">Tình trạng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {absentStudents.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        Không có học viên nào phù hợp
                      </td>
                    </tr>
                  ) : (
                    absentStudents.map(({ student: s, att }) => (
                      <tr
                        key={s.cccd}
                        onClick={() => {
                          setShowAbsentModal(false);
                          setSelectedStudent(s);
                          setLookupInput(s.sbd || s.cccd);
                          setDrawerOpen(true);
                        }}
                        className="hover:bg-indigo-50/25 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-2.5 text-center font-medium text-slate-500 whitespace-nowrap">{s.stt}</td>
                        <td className="px-4 py-2.5 text-center font-bold text-indigo-700 whitespace-nowrap">{s.sbd || "-"}</td>
                        <td className="px-4 py-2.5 font-bold text-slate-800">{s.name}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">{s.cccd}</td>
                        <td className="px-4 py-2.5 text-center font-bold text-indigo-600 whitespace-nowrap">{s.hang}</td>
                        <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{s.ndsh || "-"}</td>
                        <td className="px-4 py-2.5 text-slate-600">{s.gv || "-"}</td>
                        <td className="px-4 py-2.5 text-center whitespace-nowrap">
                          {!att.isScanned ? (
                            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-bold whitespace-nowrap">Chưa quét</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-700 font-bold whitespace-nowrap">
                              Chưa duyệt
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
              <Button variant="outline" onClick={() => setShowAbsentModal(false)} className="bg-white rounded-lg">
                Đóng
              </Button>
              <Button
                onClick={exportAbsentExcel}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs rounded-lg gap-1.5"
              >
                <Download className="w-4 h-4 shrink-0" /> Xuất Excel DS Vắng
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Đồng bộ danh sách từ DB lên Google Sheet DEMO1 */}
      {showSyncModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setShowSyncModal(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <CloudUpload className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800 leading-snug">
                  Đồng bộ lên Google Sheet
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSyncModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 bg-white space-y-4 text-sm">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Chọn Kỳ Sát hạch</label>
                <select
                  value={syncScheduleId}
                  onChange={(e) => setSyncScheduleId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {schedules.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.title} ({s.exam_date})
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncSttByOrder}
                  onChange={(e) => setSyncSttByOrder(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Giữ thứ tự theo STT thay vì sắp theo SBD</span>
              </label>
              <label className="flex items-center gap-2 text-rose-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncClearCheckin}
                  onChange={(e) => setSyncClearCheckin(e.target.checked)}
                  className="rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                />
                <span>Xóa lượt quét CHECK_IN cũ (Bắt đầu kỳ thi mới)</span>
              </label>
            </div>
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
              <Button variant="outline" onClick={() => setShowSyncModal(false)} className="bg-white rounded-lg">
                Hủy
              </Button>
              <Button
                onClick={handleSyncToSheet}
                disabled={syncing}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg gap-1.5"
              >
                <CloudUpload className="w-4 h-4 shrink-0" />
                {syncing ? "Đang đồng bộ..." : "Đồng bộ ngay"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


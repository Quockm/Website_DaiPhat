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
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Edit3,
  Expand,
  FileSpreadsheet,
  Hash,
  Keyboard,
  ListOrdered,
  Minimize2,
  Printer,
  QrCode,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  UserCheck,
  Wifi,
  X,
} from "lucide-react";
import type {
  GraduationApproveStatus,
  GraduationCheckinSnapshotDto,
  GraduationCheckinStudentDto,
  GraduationParallelPart,
} from "@/lib/graduation-checkin-types";
import { GraduationWorkflowBar } from "@/components/exams/graduation/GraduationWorkflowBar";
import {
  formatPaymentMethodLabel,
  formatVnd,
  printGraduationThermalReceipt,
} from "./GraduationThermalReceipt";
import { GraduationFeeConfigModal } from "./GraduationFeeConfigModal";
import { GraduationBillEditModal } from "./GraduationBillEditModal";
import { GraduationRevenueLedgerModal } from "./GraduationRevenueLedgerModal";

type AdminStatusTab = "PENDING" | "APPROVED" | "ABSENT" | "ERROR" | "ALL";
type ParallelFilterMode = "ALL" | "LUAT" | "HINH" | "BOTH" | "NONE";

function normalizeSearch(str: string): string {
  return (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function getInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "HV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function extractLookupToken(raw: string): {
  stt: number | null;
  cccd: string | null;
} {
  const trimmed = (raw || "").trim();
  if (!trimmed) return { stt: null, cccd: null };

  // 1. Quét mã QR trên tờ Bill nhiệt: BILL-TN|YYYY-MM-DD|CCCD|STT
  if (trimmed.toUpperCase().startsWith("BILL-TN|")) {
    const parts = trimmed.split("|");
    const cccd = (parts[2] || "").replace(/\D/g, "");
    const sttNum = Number(parts[3] || 0);
    return {
      stt: Number.isFinite(sttNum) && sttNum > 0 ? sttNum : null,
      cccd: cccd.length >= 9 ? cccd : null,
    };
  }

  // 2. Quét mã QR CCCD gắn chip: 0792...|...|Ho ten|...
  if (trimmed.includes("|") || trimmed.includes("\\")) {
    const first = (trimmed.split(/[|\\¦]/)[0] || "").replace(/\D/g, "");
    if (first.length === 12) return { stt: null, cccd: first };
  }

  // 3. 12 số CCCD
  if (/^0\d{11}$/.test(trimmed)) {
    return { stt: null, cccd: trimmed };
  }

  // 4. Gõ STT (VD: "42", "#42", "STT 42")
  const sttMatch = trimmed.match(/^(?:stt|#)?\s*(\d{1,4})$/i);
  if (sttMatch) {
    return { stt: Number(sttMatch[1]), cccd: null };
  }

  return { stt: null, cccd: null };
}

interface UndoToastState {
  cccd: string;
  stt: number;
  studentName: string;
  previousStatus: "APPROVED" | "ERROR" | "PENDING";
  newStatus: string;
}

interface GraduationAdminPcClientProps {
  initialSnapshot: GraduationCheckinSnapshotDto;
}

export function GraduationAdminPcClient({
  initialSnapshot,
}: GraduationAdminPcClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isFullscreen = searchParams?.get("fullscreen") === "1";

  const [snapshot, setSnapshot] =
    useState<GraduationCheckinSnapshotDto>(initialSnapshot);
  const [selectedExamDate, setSelectedExamDate] = useState<string>(
    initialSnapshot.activeExamDateIso || ""
  );
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Bộ lọc & Tab trên Máy Duyệt Hồ Sơ (Desktop PC)
  const [statusTab, setStatusTab] = useState<AdminStatusTab>("ALL");
  const [sttQuickLookup, setSttQuickLookup] = useState<string>("");
  const [keywordSearch, setKeywordSearch] = useState<string>("");
  const [courseFilter, setCourseFilter] = useState<string>("ALL");
  const [rankFilter, setRankFilter] = useState<string>("ALL");
  const [retakeFilter, setRetakeFilter] = useState<
    "ALL" | "FIRST" | "RETAKE"
  >("ALL");
  const [teacherFilter, setTeacherFilter] = useState<string>("ALL");
  const [parallelFilter, setParallelFilter] =
    useState<ParallelFilterMode>("ALL");
  const [sttSortAsc, setSttSortAsc] = useState<boolean>(true);

  // Chọn dòng & Duyệt hàng loạt
  const [selectedInspectorCccd, setSelectedInspectorCccd] =
    useState<string>("");
  const [checkedCccds, setCheckedCccds] = useState<Set<string>>(new Set());
  const [errorNoteDraft, setErrorNoteDraft] = useState<string>("");
  const [busyCccd, setBusyCccd] = useState<string>("");
  const [isBulkApproving, setIsBulkApproving] = useState<boolean>(false);
  const [isResequencing, setIsResequencing] = useState<boolean>(false);
  const [lookupFeedback, setLookupFeedback] = useState<string>("");
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [portraitFailedMap, setPortraitFailedMap] = useState<
    Record<string, boolean>
  >({});

  // Modals
  const [openFeeModal, setOpenFeeModal] = useState<boolean>(false);
  const [openLedgerModal, setOpenLedgerModal] = useState<boolean>(false);
  const [editingBillStudent, setEditingBillStudent] =
    useState<GraduationCheckinStudentDto | null>(null);

  const sttInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
        // ignore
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

  // Danh mục Khóa / Hạng / Giáo viên cho bộ lọc PC
  const filterOptions = useMemo(() => {
    const courses = new Set<string>();
    const ranks = new Set<string>();
    const teachers = new Set<string>();
    for (const s of snapshot.students) {
      if (s.maKhoa) courses.add(s.maKhoa);
      if (s.displayHang) ranks.add(s.displayHang);
      if (s.gv) teachers.add(s.gv);
    }
    return {
      courses: Array.from(courses).sort((a, b) => a.localeCompare(b, "vi")),
      ranks: Array.from(ranks),
      teachers: Array.from(teachers).sort((a, b) => a.localeCompare(b, "vi")),
    };
  }, [snapshot.students]);

  // Danh sách học viên đã lọc (mặc định sắp xếp theo STT 1..N)
  const filteredStudents = useMemo(() => {
    const kw = normalizeSearch(keywordSearch);
    const sttToken = extractLookupToken(sttQuickLookup);

    const list = snapshot.students.filter((s) => {
      if (statusTab === "PENDING" && s.approveStatus !== "PENDING")
        return false;
      if (statusTab === "APPROVED" && s.approveStatus !== "APPROVED")
        return false;
      if (statusTab === "ERROR" && s.approveStatus !== "ERROR") return false;
      if (
        statusTab === "ABSENT" &&
        (s.checkedIn || s.approveStatus !== "NONE")
      ) {
        return false;
      }

      if (courseFilter !== "ALL" && s.maKhoa !== courseFilter) return false;
      if (rankFilter !== "ALL" && s.displayHang !== rankFilter) return false;
      if (retakeFilter === "FIRST" && s.isRetake) return false;
      if (retakeFilter === "RETAKE" && !s.isRetake) return false;
      if (teacherFilter !== "ALL" && s.gv !== teacherFilter) return false;

      if (parallelFilter === "LUAT" && !s.luatChecked) return false;
      if (parallelFilter === "HINH" && !s.hinhChecked) return false;
      if (parallelFilter === "BOTH" && !(s.luatChecked && s.hinhChecked))
        return false;
      if (parallelFilter === "NONE" && (s.luatChecked || s.hinhChecked))
        return false;

      // Nếu đang gõ số STT trong ô Dò STT nhanh -> lọc ưu tiên khớp STT
      if (sttQuickLookup.trim()) {
        if (sttToken.stt !== null) {
          if (
            s.stt !== sttToken.stt &&
            !String(s.stt).startsWith(String(sttToken.stt))
          ) {
            return false;
          }
        } else if (sttToken.cccd) {
          if (s.cccd !== sttToken.cccd) return false;
        }
      }

      if (kw) {
        const hit =
          String(s.stt) === kw ||
          s.sttPadded === kw ||
          normalizeSearch(s.name).includes(kw) ||
          s.cccd.includes(kw) ||
          normalizeSearch(s.maKhoa).includes(kw) ||
          normalizeSearch(s.gv).includes(kw) ||
          normalizeSearch(s.billNo).includes(kw);
        if (!hit) return false;
      }

      return true;
    });

    return [...list].sort((a, b) =>
      sttSortAsc ? a.stt - b.stt : b.stt - a.stt
    );
  }, [
    snapshot.students,
    statusTab,
    courseFilter,
    rankFilter,
    retakeFilter,
    teacherFilter,
    parallelFilter,
    sttQuickLookup,
    keywordSearch,
    sttSortAsc,
  ]);

  const inspectorStudent = useMemo<GraduationCheckinStudentDto | null>(() => {
    if (selectedInspectorCccd) {
      const found = snapshot.students.find(
        (s) => s.cccd === selectedInspectorCccd
      );
      if (found) return found;
    }
    return filteredStudents[0] || snapshot.students[0] || null;
  }, [selectedInspectorCccd, filteredStudents, snapshot.students]);

  useEffect(() => {
    if (inspectorStudent) {
      setErrorNoteDraft(inspectorStudent.errorNote || "");
    }
  }, [inspectorStudent?.cccd, inspectorStudent?.errorNote]);

  const showUndoBanner = useCallback((payload: UndoToastState) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoToast(payload);
    undoTimerRef.current = setTimeout(() => {
      setUndoToast(null);
    }, 6500);
  }, []);

  const handleUpdateApproveStatus = useCallback(
    async (
      student: GraduationCheckinStudentDto,
      newStatus: "APPROVED" | "ERROR" | "PENDING",
      customNote?: string,
      skipUndo = false
    ) => {
      setBusyCccd(student.cccd);
      const prevStatus: "APPROVED" | "ERROR" | "PENDING" =
        student.approveStatus === "APPROVED"
          ? "APPROVED"
          : student.approveStatus === "ERROR"
            ? "ERROR"
            : "PENDING";

      try {
        const res = await fetch("/api/graduation/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_approve",
            examDate: student.examDateIso,
            cccd: student.cccd,
            newStatus,
            errorNote: customNote ?? errorNoteDraft,
          }),
        });
        const json = await res.json();
        if (res.ok && json.status === "success") {
          await fetchSnapshot(selectedExamDate, false);
          if (!skipUndo && prevStatus !== newStatus) {
            showUndoBanner({
              cccd: student.cccd,
              stt: student.stt,
              studentName: student.name,
              previousStatus: prevStatus,
              newStatus,
            });
          }
        }
      } finally {
        setBusyCccd("");
      }
    },
    [errorNoteDraft, fetchSnapshot, selectedExamDate, showUndoBanner]
  );

  const handleToggleParallel = useCallback(
    async (
      student: GraduationCheckinStudentDto,
      part: GraduationParallelPart
    ) => {
      const nextChecked =
        part === "LUAT" ? !student.luatChecked : !student.hinhChecked;
      setBusyCccd(student.cccd);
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
        await fetchSnapshot(selectedExamDate, false);
      } finally {
        setBusyCccd("");
      }
    },
    [fetchSnapshot, selectedExamDate]
  );

  const handleQuickIssueBillFromAdmin = useCallback(
    async (student: GraduationCheckinStudentDto, autoPrint: boolean) => {
      setBusyCccd(student.cccd);
      try {
        const res = await fetch("/api/graduation/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "scan_and_bill",
            examDate: student.examDateIso,
            rawInput: student.cccd,
            autoApprove: true,
          }),
        });
        const json = await res.json();
        await fetchSnapshot(selectedExamDate, false);
        if (autoPrint && json.student) {
          await printGraduationThermalReceipt({
            student: json.student,
            feeConfig: snapshot.feeConfig,
            isReprint: json.outcome === "ALREADY_CHECKED_IN",
          });
        }
      } finally {
        setBusyCccd("");
      }
    },
    [fetchSnapshot, selectedExamDate, snapshot.feeConfig]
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
        // ignore
      }
      await printGraduationThermalReceipt({
        student: {
          ...student,
          billPrintedCount: Math.max(2, (student.billPrintedCount || 1) + 1),
        },
        feeConfig: snapshot.feeConfig,
        isReprint: true,
      });
      fetchSnapshot(selectedExamDate, false);
    },
    [snapshot.feeConfig, fetchSnapshot, selectedExamDate]
  );

  // Dò nhanh theo STT (hoặc quét QR trên tờ Bill / CCCD) trên Máy Duyệt Hồ Sơ
  const handleSttLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = sttQuickLookup.trim();
    if (!raw) return;

    const token = extractLookupToken(raw);
    let target: GraduationCheckinStudentDto | undefined;

    if (token.stt !== null) {
      target = snapshot.students.find((s) => s.stt === token.stt);
    } else if (token.cccd) {
      target = snapshot.students.find((s) => s.cccd === token.cccd);
    } else {
      const q = normalizeSearch(raw);
      target = snapshot.students.find(
        (s) =>
          s.cccd.endsWith(raw) ||
          normalizeSearch(s.name).includes(q) ||
          normalizeSearch(s.billNo) === q
      );
    }

    if (!target) {
      setLookupFeedback(`Không tìm thấy hồ sơ khớp "${raw}" trong kỳ thi này.`);
      return;
    }

    // Nếu học viên nằm ở tab khác, tự mở sang Tất cả để nhìn thấy ngay dòng STT đó
    if (!filteredStudents.some((s) => s.cccd === target!.cccd)) {
      setStatusTab("ALL");
    }

    // Nếu đúng hồ sơ STT đó đang được chọn sẵn và bấm Enter lần 2 -> Duyệt Hồ Sơ luôn!
    if (
      selectedInspectorCccd === target.cccd &&
      target.approveStatus !== "APPROVED"
    ) {
      handleUpdateApproveStatus(target, "APPROVED");
      setLookupFeedback(
        `✓ Đã DUYỆT HỒ SƠ STT ${target.stt} – ${target.name}`
      );
      setSttQuickLookup("");
      return;
    }

    setSelectedInspectorCccd(target.cccd);
    setLookupFeedback(
      `Đã trỏ tới STT ${target.stt} • ${target.name} (Bấm Enter lần nữa hoặc phím Space để Duyệt HS)`
    );
    if (raw.toUpperCase().startsWith("BILL-TN|") || raw.includes("|")) {
      setSttQuickLookup(String(target.stt));
    }

    setTimeout(() => {
      const rowEl = rowRefs.current[target!.cccd];
      rowEl?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
  };

  // Phím tắt Desktop cho Máy Duyệt Hồ Sơ:
  // [F3] hoặc [/]: Nhảy vào ô Dò STT
  // [ArrowUp] / [ArrowDown]: Di chuyển dòng học viên
  // [Space]: Duyệt hồ sơ học viên đang chọn
  // [L]: Bật/tắt đã thi Luật • [H]: Bật/tắt đã thi Hình
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (openFeeModal || openLedgerModal || editingBillStudent) return;

      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.key === "F3" || (!inInput && e.key === "/")) {
        e.preventDefault();
        sttInputRef.current?.focus();
        sttInputRef.current?.select();
        return;
      }

      if (inInput) return;

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (filteredStudents.length === 0) return;
        const idx = filteredStudents.findIndex(
          (s) => s.cccd === inspectorStudent?.cccd
        );
        const nextIdx =
          e.key === "ArrowDown"
            ? Math.min(filteredStudents.length - 1, idx + 1)
            : Math.max(0, idx - 1);
        const nextSt = filteredStudents[nextIdx];
        if (nextSt) {
          setSelectedInspectorCccd(nextSt.cccd);
          rowRefs.current[nextSt.cccd]?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        }
        return;
      }

      if (e.code === "Space" && inspectorStudent) {
        e.preventDefault();
        if (inspectorStudent.approveStatus !== "APPROVED") {
          handleUpdateApproveStatus(inspectorStudent, "APPROVED");
        }
        return;
      }

      if ((e.key === "l" || e.key === "L") && inspectorStudent) {
        e.preventDefault();
        handleToggleParallel(inspectorStudent, "LUAT");
        return;
      }

      if ((e.key === "h" || e.key === "H") && inspectorStudent) {
        e.preventDefault();
        handleToggleParallel(inspectorStudent, "HINH");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    openFeeModal,
    openLedgerModal,
    editingBillStudent,
    filteredStudents,
    inspectorStudent,
    handleUpdateApproveStatus,
    handleToggleParallel,
  ]);

  const handleBulkApprove = async () => {
    if (checkedCccds.size === 0 || isBulkApproving) return;
    setIsBulkApproving(true);
    try {
      const res = await fetch("/api/graduation/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_approve",
          examDate: snapshot.activeExamDateIso || selectedExamDate,
          cccds: Array.from(checkedCccds),
          newStatus: "APPROVED",
        }),
      });
      if (res.ok) {
        setCheckedCccds(new Set());
        await fetchSnapshot(selectedExamDate, false);
      }
    } finally {
      setIsBulkApproving(false);
    }
  };

  const handleResequenceStt = async () => {
    const targetDate = snapshot.activeExamDateIso || selectedExamDate;
    if (!targetDate || isResequencing) return;
    if (
      !window.confirm(
        `Chuẩn hóa lại STT liên tục (1..${snapshot.students.length}) cho kỳ thi Tốt nghiệp Ô tô Đại Phát ngày ${snapshot.activeExamDateDisplay}?\n\nLưu ý: STT mới sẽ đồng bộ trên Biên bản TN (in góc trên đầu hồ sơ), Bảng điểm TN và Máy quét Bill.`
      )
    ) {
      return;
    }

    setIsResequencing(true);
    try {
      const res = await fetch("/api/graduation/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "resequence_stt",
          examDate: targetDate,
        }),
      });
      const json = await res.json();
      if (res.ok && json.status === "success") {
        await fetchSnapshot(targetDate, true);
      }
    } finally {
      setIsResequencing(false);
    }
  };

  const handleExportAttendanceExcel = () => {
    const wb = XLSX.utils.book_new();

    const allRows = [...snapshot.students]
      .sort((a, b) => a.stt - b.stt)
      .map((s) => ({
        STT: s.stt,
        "Họ và Tên": s.name,
        "Ngày Sinh": s.dob,
        "Số CCCD": s.cccd,
        "Hạng Xe": s.displayHang,
        "Loại Thi":
          s.candidateType === "FAILED"
            ? "Rớt (Miễn thu)"
            : s.candidateType === "ABSENT"
              ? "Vắng (Thi lại)"
              : "Hồ sơ mới",
        "Khóa Đào Tạo": s.maKhoa || s.tenKhoa,
        "Giáo Viên": s.gv,
        "Đã Quét Check-in": s.checkedIn ? "CÓ MẶT" : "VẮNG",
        "Giờ Check-in": s.checkinTime,
        "Trạng Thái Hồ Sơ":
          s.approveStatus === "APPROVED"
            ? "Đã duyệt HS"
            : s.approveStatus === "PENDING"
              ? "Chờ duyệt HS"
              : s.approveStatus === "ERROR"
                ? "Thiếu/Lỗi HS"
                : "Chưa đến",
        "Người Duyệt": s.approvedBy,
        "Thi Song Song - Luật": s.luatChecked ? `Đã vào (${s.luatTime})` : "",
        "Thi Song Song - Hình": s.hinhChecked ? `Đã vào (${s.hinhTime})` : "",
        "Số Bill": s.billNo,
        "Tiền Thu Ngày Thi (VNĐ)": s.billCancelled ? 0 : s.feeAmount,
        "Ghi Chú / Lỗi HS": s.errorNote || s.billNote || "",
      }));

    const absentRows = allRows.filter((r) => r["Đã Quét Check-in"] === "VẮNG");

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        allRows.length > 0 ? allRows : [{ "Thông báo": "Chưa có dữ liệu" }]
      ),
      "1_DS_Checkin_Theo_STT"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        absentRows.length > 0
          ? absentRows
          : [{ "Thông báo": "Không có học viên vắng mặt" }]
      ),
      "2_Danh_Sach_Vang_TN"
    );

    XLSX.writeFile(
      wb,
      `Checkin_DuyetHoSo_TotNghiep_${snapshot.activeExamDateIso || "KyThi"}.xlsx`
    );
  };

  const handleExamDateChange = (nextIso: string) => {
    setSelectedExamDate(nextIso);
    setSelectedInspectorCccd("");
    setCheckedCccds(new Set());
    setLookupFeedback("");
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

  const allVisibleSelected =
    filteredStudents.length > 0 &&
    filteredStudents.every((s) => checkedCccds.has(s.cccd));

  const toggleSelectAllVisible = () => {
    setCheckedCccds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredStudents.forEach((s) => next.delete(s.cccd));
      } else {
        filteredStudents.forEach((s) => next.add(s.cccd));
      }
      return next;
    });
  };

  const renderApproveBadge = (status: GraduationApproveStatus, checkedIn: boolean) => {
    if (status === "APPROVED") {
      return (
        <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-extrabold">
          ✓ Đã duyệt HS
        </span>
      );
    }
    if (status === "ERROR") {
      return (
        <span className="px-2 py-0.5 rounded-md bg-red-100 text-red-800 border border-red-300 text-[11px] font-extrabold">
          ! Thiếu / Lỗi HS
        </span>
      );
    }
    if (status === "PENDING" || checkedIn) {
      return (
        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-extrabold">
          Chờ duyệt HS
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-semibold">
        Chưa đến
      </span>
    );
  };

  return (
    <div
      className={`flex flex-col bg-slate-100 text-slate-900 ${
        isFullscreen ? "min-h-screen p-3" : "min-h-[calc(100vh-64px)] p-4"
      } gap-3`}
    >
      {!isFullscreen && <GraduationWorkflowBar />}

      {/* 1. THANH HEADER MÁY TÍNH DUYỆT HỒ SƠ TỐT NGHIỆP (DÒ THEO STT & THI SONG SONG) */}
      <div className="bg-slate-900 text-white rounded-xl px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center">
              <UserCheck className="w-4 h-4 text-indigo-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-black tracking-tight">
                  MÁY DUYỆT HỒ SƠ CHECK-IN TỐT NGHIỆP
                </h1>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-extrabold uppercase text-emerald-300">
                  Ô tô Đại Phát • Dò theo STT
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
                Đối chiếu <strong>STT in góc trên đầu Biên bản TN</strong> &amp;
                tờ Bill nhiệt &rarr; Theo dõi thi song song Luật / Hình
              </p>
            </div>
          </div>

          {/* Chọn Kỳ thi TN */}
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

        {/* Các nút tác vụ Quản trị & Kế toán ngày thi */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setOpenLedgerModal(true)}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
          >
            <ReceiptText className="w-3.5 h-3.5" />
            Sổ Thu Tiền ({formatVnd(snapshot.stats.totalRevenue)})
          </button>

          <button
            type="button"
            onClick={handleExportAttendanceExcel}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            Xuất Excel & DS Vắng
          </button>

          <button
            type="button"
            disabled={isResequencing || snapshot.students.length === 0}
            onClick={handleResequenceStt}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            title="Đánh lại STT liên tục 1..N khớp với thứ tự xuất Biên bản Tốt nghiệp"
          >
            <ListOrdered className="w-3.5 h-3.5 text-amber-300" />
            Chuẩn hóa STT (1..N)
          </button>

          <button
            type="button"
            onClick={() => setOpenFeeModal(true)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
            title="Cấu hình đơn giá Bill TN"
          >
            <Settings2 className="w-4 h-4" />
          </button>

          <Link
            href={`/exams/graduation/checkin/roster${
              selectedExamDate
                ? `?examDate=${encodeURIComponent(selectedExamDate)}`
                : ""
            }`}
            className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Danh sách thi TN
          </Link>

          <Link
            href={`/exams/graduation/checkin/scanner${
              selectedExamDate
                ? `?examDate=${encodeURIComponent(selectedExamDate)}`
                : ""
            }`}
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow-xs"
          >
            <QrCode className="w-3.5 h-3.5" />
            Mở Máy Quét & In Bill
          </Link>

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

      {/* 2. DẢI KPI TỔNG QUAN & TIẾN ĐỘ THI SONG SONG (LUẬT / HÌNH) */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
        <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-slate-500">
              Tổng sĩ số Ô tô ĐP
            </div>
            <div className="text-lg font-black text-slate-900">
              {snapshot.stats.totalStudents}
            </div>
          </div>
          <ShieldCheck className="w-5 h-5 text-slate-400" />
        </div>

        <div className="bg-white rounded-xl border border-amber-200 px-3.5 py-2 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-amber-700">
              Đã có Bill • Chờ duyệt HS
            </div>
            <div className="text-lg font-black text-amber-700">
              {snapshot.stats.pendingApproveCount}
            </div>
          </div>
          <span className="text-xs font-bold text-slate-500">
            Đến: {snapshot.stats.checkedInCount}
          </span>
        </div>

        <div className="bg-white rounded-xl border border-emerald-200 px-3.5 py-2 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-emerald-700">
              Đã duyệt Hồ sơ
            </div>
            <div className="text-lg font-black text-emerald-700">
              {snapshot.stats.approvedCount}
            </div>
          </div>
          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
        </div>

        <div className="bg-white rounded-xl border border-indigo-200 px-3.5 py-2 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-indigo-700">
              Thi song song: LUẬT
            </div>
            <div className="text-lg font-black text-indigo-700">
              {snapshot.stats.luatCount}
            </div>
          </div>
          <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
            LT & MP
          </span>
        </div>

        <div className="bg-white rounded-xl border border-teal-200 px-3.5 py-2 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-teal-700">
              Thi song song: HÌNH
            </div>
            <div className="text-lg font-black text-teal-700">
              {snapshot.stats.hinhCount}
            </div>
          </div>
          <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-teal-700">
            Đủ 2: {snapshot.stats.bothParallelCount}
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-slate-500">
              Vắng / Lỗi HS
            </div>
            <div className="text-lg font-black text-slate-800">
              {snapshot.stats.absentCount}{" "}
              <span className="text-xs font-bold text-red-600">
                ({snapshot.stats.errorCount} lỗi)
              </span>
            </div>
          </div>
          <AlertTriangle className="w-5 h-5 text-amber-500" />
        </div>
      </div>

      {/* 3. THANH DÒ NHANH STT (#1 PRIORITY THAY CHO SBD) + BỘ LỌC MÁY TÍNH */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Ô DÒ STT ƯU TIÊN SỐ 1 */}
          <form
            onSubmit={handleSttLookupSubmit}
            className="flex items-center gap-1.5"
          >
            <div className="relative">
              <Hash className="w-4 h-4 text-amber-600 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={sttInputRef}
                type="text"
                value={sttQuickLookup}
                onChange={(e) => {
                  setSttQuickLookup(e.target.value);
                  setLookupFeedback("");
                }}
                placeholder="Dò STT đầu hồ sơ (VD: 42) hoặc quét Bill [F3]"
                className="w-72 pl-8 pr-7 py-1.5 text-xs font-black bg-amber-50/70 border-2 border-amber-400 rounded-lg text-slate-900 placeholder:text-slate-500 placeholder:font-semibold focus:outline-none focus:bg-white focus:border-indigo-600"
              />
              {sttQuickLookup && (
                <button
                  type="button"
                  onClick={() => {
                    setSttQuickLookup("");
                    setLookupFeedback("");
                    sttInputRef.current?.focus();
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 text-xs font-extrabold"
            >
              Dò STT
            </button>
          </form>

          {/* Tìm theo Tên / CCCD / Khóa */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={keywordSearch}
              onChange={(e) => setKeywordSearch(e.target.value)}
              placeholder="Lọc thêm theo Họ tên, CCCD, Số Bill, Khóa, Giáo viên..."
              className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {keywordSearch && (
              <button
                type="button"
                onClick={() => setKeywordSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Các Dropdown lọc nhanh trên Desktop */}
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Tất cả Khóa ({filterOptions.courses.length})</option>
            {filterOptions.courses.map((c) => (
              <option key={c} value={c}>
                Khóa {c}
              </option>
            ))}
          </select>

          <select
            value={rankFilter}
            onChange={(e) => setRankFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Tất cả Hạng Ô tô</option>
            {filterOptions.ranks.map((r) => (
              <option key={r} value={r}>
                Hạng {r}
              </option>
            ))}
          </select>

          <select
            value={retakeFilter}
            onChange={(e) => setRetakeFilter(e.target.value as any)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Chính khóa + Thi lại</option>
            <option value="FIRST">Chỉ Chính khóa</option>
            <option value="RETAKE">Chỉ Thi lại TN</option>
          </select>

          <select
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white max-w-[160px]"
          >
            <option value="ALL">Tất cả Giáo viên</option>
            {filterOptions.teachers.map((t) => (
              <option key={t} value={t}>
                GV: {t}
              </option>
            ))}
          </select>

          <select
            value={parallelFilter}
            onChange={(e) =>
              setParallelFilter(e.target.value as ParallelFilterMode)
            }
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Thi song song: Tất cả</option>
            <option value="LUAT">Đã vào thi Luật</option>
            <option value="HINH">Đã vào thi Hình</option>
            <option value="BOTH">Đã đủ cả Luật & Hình</option>
            <option value="NONE">Chưa vào Luật / Hình</option>
          </select>
        </div>

        {/* Hàng Tab trạng thái quy trình + Duyệt hàng loạt */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
          <div className="flex items-center gap-1 flex-wrap">
            {(
              [
                {
                  id: "ALL",
                  label: `Tất cả STT 1..${snapshot.stats.totalStudents}`,
                },
                {
                  id: "PENDING",
                  label: `Chờ duyệt HS (${snapshot.stats.pendingApproveCount})`,
                },
                {
                  id: "APPROVED",
                  label: `Đã duyệt HS (${snapshot.stats.approvedCount})`,
                },
                {
                  id: "ABSENT",
                  label: `Chưa đến / Vắng (${snapshot.stats.absentCount})`,
                },
                {
                  id: "ERROR",
                  label: `Thiếu / Lỗi HS (${snapshot.stats.errorCount})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                  statusTab === tab.id
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {lookupFeedback && (
              <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg">
                {lookupFeedback}
              </span>
            )}

            {checkedCccds.size > 0 && (
              <button
                type="button"
                disabled={isBulkApproving}
                onClick={handleBulkApprove}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                {isBulkApproving
                  ? "Đang duyệt..."
                  : `Duyệt hàng loạt (${checkedCccds.size} HS)`}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4. MASTER-DETAIL DESKTOP WORKSTATION (8/12 BẢNG STT MẬT ĐỘ CAO • 4/12 KHUNG ĐỐI CHIẾU HỒ SƠ & ẢNH 3X4) */}
      <div className="grid grid-cols-12 gap-3 flex-1 min-h-0">
        {/* CỘT TRÁI (8/12): BẢNG MÁY TÍNH MẬT ĐỘ CAO THEO STT */}
        <div className="col-span-12 xl:col-span-8 bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col overflow-hidden max-h-[calc(100vh-250px)]">
          <div className="overflow-y-auto flex-1">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 border-b border-slate-200">
                <tr>
                  <th className="px-2.5 py-2 text-center w-9">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      className="rounded text-indigo-600"
                    />
                  </th>
                  <th className="px-2 py-2 text-center w-16">
                    <button
                      type="button"
                      onClick={() => setSttSortAsc((v) => !v)}
                      className="inline-flex items-center gap-1 font-black text-slate-900 hover:text-indigo-700"
                      title="Sắp xếp theo STT trên đầu Biên bản TN"
                    >
                      STT
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-2.5 py-2 text-left">Học viên & CCCD</th>
                  <th className="px-2 py-2 text-left">Khóa / Hạng</th>
                  <th className="px-2 py-2 text-right">Bill ngày thi</th>
                  <th className="px-2 py-2 text-center">
                    Thi song song (Luật / Hình)
                  </th>
                  <th className="px-2.5 py-2 text-right">Duyệt Hồ Sơ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-12 text-center text-slate-500"
                    >
                      Không có hồ sơ học viên Ô tô Đại Phát nào khớp bộ lọc hiện
                      tại.
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((st) => {
                    const isSelected = inspectorStudent?.cccd === st.cccd;
                    const isChecked = checkedCccds.has(st.cccd);
                    const isRowBusy = busyCccd === st.cccd;

                    return (
                      <tr
                        key={st.cccd}
                        ref={(el) => {
                          rowRefs.current[st.cccd] = el;
                        }}
                        onClick={() => setSelectedInspectorCccd(st.cccd)}
                        className={`cursor-pointer transition ${
                          isSelected
                            ? "bg-indigo-50/95 ring-1 ring-inset ring-indigo-400"
                            : "hover:bg-slate-50/90"
                        }`}
                      >
                        <td
                          className="px-2.5 py-2 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setCheckedCccds((prev) => {
                                const next = new Set(prev);
                                if (next.has(st.cccd)) next.delete(st.cccd);
                                else next.add(st.cccd);
                                return next;
                              });
                            }}
                            className="rounded text-indigo-600"
                          />
                        </td>

                        {/* CỘT STT NỔI BẬT KHỚP ĐẦU HỒ SƠ */}
                        <td className="px-2 py-2 text-center">
                          <span
                            className={`inline-flex items-center justify-center min-w-[40px] px-2 py-1 rounded-md font-mono font-black text-sm ${
                              st.approveStatus === "APPROVED"
                                ? "bg-emerald-700 text-white"
                                : st.checkedIn
                                  ? "bg-slate-900 text-amber-300"
                                  : "bg-slate-100 text-slate-700 border border-slate-300"
                            }`}
                          >
                            {st.stt}
                          </span>
                        </td>

                        {/* Học viên & Ảnh mini */}
                        <td className="px-2.5 py-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-10 rounded overflow-hidden bg-slate-200 border border-slate-300 shrink-0 flex items-center justify-center text-[10px] font-bold text-slate-500">
                              {st.photoUrl && !portraitFailedMap[st.cccd] ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={st.photoUrl}
                                  alt={st.name}
                                  onError={() =>
                                    setPortraitFailedMap((p) => ({
                                      ...p,
                                      [st.cccd]: true,
                                    }))
                                  }
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                getInitials(st.name)
                              )}
                            </div>
                            <div>
                              <div className="font-extrabold text-slate-900 leading-tight flex items-center gap-1.5">
                                <span>{st.name}</span>
                                {st.isRetake && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9.5px] font-extrabold">
                                    {st.candidateType === "ABSENT" ? "Vắng" : "Rớt"}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                                {st.dob || "---"} • {st.cccd}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Khóa / Hạng / GV */}
                        <td className="px-2 py-2">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900 font-black text-[11px]">
                              {st.displayHang}
                            </span>
                            <span className="font-bold text-slate-800">
                              {st.maKhoa || "---"}
                            </span>
                          </div>
                          {st.gv && (
                            <div className="text-[10.5px] text-slate-500 truncate max-w-[140px] mt-0.5">
                              GV: {st.gv}
                            </div>
                          )}
                        </td>

                        {/* Bill & Phí */}
                        <td className="px-2 py-2 text-right whitespace-nowrap">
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
                                  ? "Bill hủy"
                                  : formatVnd(st.feeAmount)}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {st.checkinTime} •{" "}
                                {formatPaymentMethodLabel(st.paymentMethod)}
                              </div>
                            </>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Chưa quét
                            </span>
                          )}
                        </td>

                        {/* THI SONG SONG LUẬT & HÌNH (Bấm độc lập, không chặn thứ tự) */}
                        <td
                          className="px-2 py-2 text-center whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => handleToggleParallel(st, "LUAT")}
                              className={`px-2 py-1 rounded border text-[11px] font-extrabold transition ${
                                st.luatChecked
                                  ? "bg-indigo-600 text-white border-indigo-600"
                                  : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                              }`}
                              title="Đánh dấu đã vào/thi Phần Luật (Thi song song không bắt buộc thứ tự)"
                            >
                              {st.luatChecked ? "✓ Luật" : "Luật"}
                            </button>
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => handleToggleParallel(st, "HINH")}
                              className={`px-2 py-1 rounded border text-[11px] font-extrabold transition ${
                                st.hinhChecked
                                  ? "bg-teal-600 text-white border-teal-600"
                                  : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                              }`}
                              title="Đánh dấu đã vào/thi Phần Hình (Thi song song không bắt buộc thứ tự)"
                            >
                              {st.hinhChecked ? "✓ Hình" : "Hình"}
                            </button>
                          </div>
                        </td>

                        {/* Trạng thái & Duyệt nhanh 1-click */}
                        <td
                          className="px-2.5 py-2 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {st.approveStatus === "APPROVED" ? (
                            renderApproveBadge(st.approveStatus, st.checkedIn)
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              {renderApproveBadge(
                                st.approveStatus,
                                st.checkedIn
                              )}
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() =>
                                  handleUpdateApproveStatus(st, "APPROVED")
                                }
                                className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold shadow-2xs"
                              >
                                Duyệt
                              </button>
                            </div>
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

        {/* CỘT PHẢI (4/12): KHUNG ĐỐI CHIẾU HỒ SƠ GIẤY & ẢNH 3X4 THEO STT */}
        <div className="col-span-12 xl:col-span-4 bg-white rounded-xl border border-slate-200 shadow-xs p-4 flex flex-col justify-between gap-3 max-h-[calc(100vh-250px)] overflow-y-auto">
          {inspectorStudent ? (
            <>
              <div className="space-y-3">
                {/* Header STT cực rõ để khớp góc trái đầu Biên bản TN */}
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <div className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-center min-w-[78px]">
                      <div className="text-[9.5px] font-bold uppercase text-slate-300">
                        STT ĐẦU HS
                      </div>
                      <div className="text-3xl font-black font-mono text-amber-300 leading-none mt-0.5">
                        {inspectorStudent.stt}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 text-xs font-black">
                          HẠNG {inspectorStudent.displayHang}
                        </span>
                        {renderApproveBadge(
                          inspectorStudent.approveStatus,
                          inspectorStudent.checkedIn
                        )}
                      </div>
                      <h2 className="text-base font-black text-slate-900 uppercase mt-1 leading-snug">
                        {inspectorStudent.name}
                      </h2>
                    </div>
                  </div>
                </div>

                {/* Ảnh chân dung 3x4 lớn + Metadata hồ sơ */}
                <div className="flex gap-3 items-start">
                  <div className="w-28 h-36 rounded-xl overflow-hidden border-2 border-slate-200 shadow-xs bg-slate-100 shrink-0 flex items-center justify-center">
                    {inspectorStudent.photoUrl &&
                    !portraitFailedMap[inspectorStudent.cccd] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={inspectorStudent.photoUrl}
                        alt={inspectorStudent.name}
                        onError={() =>
                          setPortraitFailedMap((p) => ({
                            ...p,
                            [inspectorStudent.cccd]: true,
                          }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center p-2">
                        <div className="text-2xl font-black text-slate-400">
                          {getInitials(inspectorStudent.name)}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1">
                          Chưa có ảnh 3x4
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 space-y-1.5 text-xs">
                    <div>
                      <span className="text-slate-500">Ngày sinh: </span>
                      <span className="font-bold text-slate-900">
                        {inspectorStudent.dob || "---"}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Số CCCD: </span>
                      <span className="font-mono font-bold text-slate-900">
                        {inspectorStudent.cccd}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Khóa học: </span>
                      <span className="font-bold text-indigo-800">
                        {inspectorStudent.maKhoa ||
                          inspectorStudent.tenKhoa ||
                          "---"}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Giáo viên: </span>
                      <span className="font-bold text-slate-900">
                        {inspectorStudent.gv || "---"}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Loại dự thi: </span>
                      <span className="font-bold text-slate-900">
                        {inspectorStudent.candidateType === "FAILED"
                          ? "Thi lại do Rớt (Miễn thu)"
                          : inspectorStudent.candidateType === "ABSENT"
                            ? "Thi lại do Vắng (Thu như hồ sơ mới)"
                            : "Hồ sơ mới"}
                      </span>
                    </div>
                    {inspectorStudent.approvedBy && (
                      <div className="text-[11px] text-emerald-700 font-semibold">
                        Duyệt bởi: {inspectorStudent.approvedBy} (
                        {inspectorStudent.approveTime})
                      </div>
                    )}
                  </div>
                </div>

                {/* Thông tin Biên lai nhiệt & Thu phí ngày thi */}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-700 uppercase text-[11px]">
                      Biên lai nhiệt ngày thi TN
                    </span>
                    {inspectorStudent.checkedIn ? (
                      <span className="font-mono text-[11px] font-bold text-slate-600">
                        {inspectorStudent.billNo}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-amber-700">
                        Chưa xuất Bill tại bàn quét
                      </span>
                    )}
                  </div>

                  {inspectorStudent.checkedIn ? (
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div
                          className={`text-sm font-black font-mono ${
                            inspectorStudent.billCancelled
                              ? "text-red-600 line-through"
                              : "text-emerald-700"
                          }`}
                        >
                          {inspectorStudent.billCancelled
                            ? "ĐÃ HỦY BIÊN LAI"
                            : formatVnd(inspectorStudent.feeAmount)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatPaymentMethodLabel(
                            inspectorStudent.paymentMethod
                          )}{" "}
                          • Quét lúc {inspectorStudent.checkinTime}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleReprintStudent(inspectorStudent)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-bold inline-flex items-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          In lại Bill
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingBillStudent(inspectorStudent)
                          }
                          className="p-1.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700"
                          title="Sửa tiền / hình thức thanh toán"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">
                        Định mức:{" "}
                        <strong className="font-mono">
                          {formatVnd(inspectorStudent.suggestedFeeAmount)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        disabled={busyCccd === inspectorStudent.cccd}
                        onClick={() =>
                          handleQuickIssueBillFromAdmin(inspectorStudent, true)
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold inline-flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Cấp Bill & In ngay
                      </button>
                    </div>
                  )}
                </div>

                {/* Tiến độ Thi song song (Hình & Luật) */}
                <div>
                  <div className="text-[11px] font-extrabold text-slate-600 uppercase mb-1.5">
                    Thi song song Luật & Hình (Phím tắt: L / H)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleParallel(inspectorStudent, "LUAT")
                      }
                      className={`px-3 py-2 rounded-lg border text-xs font-extrabold flex items-center justify-between transition ${
                        inspectorStudent.luatChecked
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <span>
                        {inspectorStudent.luatChecked ? "✓ " : "○ "}PHẦN LUẬT
                      </span>
                      <span className="text-[10px] font-mono opacity-85">
                        {inspectorStudent.luatTime || "---"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleParallel(inspectorStudent, "HINH")
                      }
                      className={`px-3 py-2 rounded-lg border text-xs font-extrabold flex items-center justify-between transition ${
                        inspectorStudent.hinhChecked
                          ? "bg-teal-600 text-white border-teal-600"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <span>
                        {inspectorStudent.hinhChecked ? "✓ " : "○ "}PHẦN HÌNH
                      </span>
                      <span className="text-[10px] font-mono opacity-85">
                        {inspectorStudent.hinhTime || "---"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Ghi chú / Báo thiếu chữ ký hoặc lỗi hồ sơ giấy */}
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1">
                    Ghi chú kiểm hồ sơ giấy / Lý do lỗi
                  </label>
                  <input
                    type="text"
                    value={errorNoteDraft}
                    onChange={(e) => setErrorNoteDraft(e.target.value)}
                    placeholder="VD: Thiếu chữ ký HV trang 2, Chưa dán ảnh thẻ..."
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Cụm nút Quyết định Duyệt Hồ Sơ */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busyCccd === inspectorStudent.cccd}
                    onClick={() =>
                      handleUpdateApproveStatus(
                        inspectorStudent,
                        "APPROVED",
                        errorNoteDraft
                      )
                    }
                    className="col-span-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    [Phím Space] XÁC NHẬN ĐỦ HỒ SƠ • STT {inspectorStudent.stt}
                  </button>

                  <button
                    type="button"
                    disabled={busyCccd === inspectorStudent.cccd}
                    onClick={() =>
                      handleUpdateApproveStatus(
                        inspectorStudent,
                        "ERROR",
                        errorNoteDraft || "Hồ sơ thiếu / cần bổ sung"
                      )
                    }
                    className="py-2 px-3 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-xs font-bold"
                  >
                    Báo Thiếu / Lỗi HS
                  </button>

                  <button
                    type="button"
                    disabled={busyCccd === inspectorStudent.cccd}
                    onClick={() =>
                      handleUpdateApproveStatus(
                        inspectorStudent,
                        "PENDING",
                        errorNoteDraft
                      )
                    }
                    className="py-2 px-3 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold"
                  >
                    Đưa về Chờ duyệt
                  </button>
                </div>

                <div className="text-[10.5px] text-slate-400 flex items-center justify-center gap-1">
                  <Keyboard className="w-3.5 h-3.5" />
                  <span>
                    Phím tắt PC: <strong>F3</strong> Dò STT •{" "}
                    <strong>↑/↓</strong> Chọn dòng • <strong>Space</strong>{" "}
                    Duyệt • <strong>L/H</strong> Luật/Hình
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-slate-500">
              <Hash className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <div className="text-xs font-bold">
                Chọn 1 dòng hoặc gõ STT vào ô Dò STT để kiểm hồ sơ
              </div>
            </div>
          )}
        </div>
      </div>

      {/* TOAST HOÀN TÁC NHANH 6 GIÂY */}
      {undoToast && (
        <div className="fixed bottom-4 right-4 z-40 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl border border-slate-700 flex items-center gap-3 text-xs">
          <span>
            Đã chuyển <strong>STT {undoToast.stt}</strong> (
            {undoToast.studentName}) sang{" "}
            <strong className="text-emerald-400">{undoToast.newStatus}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              const st = snapshot.students.find(
                (s) => s.cccd === undoToast.cccd
              );
              if (st) {
                handleUpdateApproveStatus(
                  st,
                  undoToast.previousStatus,
                  st.errorNote,
                  true
                );
              }
              setUndoToast(null);
            }}
            className="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            Hoàn tác
          </button>
        </div>
      )}

      {/* MODALS */}
      <GraduationFeeConfigModal
        open={openFeeModal}
        initialConfig={snapshot.feeConfig}
        onClose={() => setOpenFeeModal(false)}
        onSaved={(saved) => {
          setSnapshot((prev) => ({ ...prev, feeConfig: saved }));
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

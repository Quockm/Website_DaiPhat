"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Ban,
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FileUp,
  Link2,
  Loader2,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  auditStudentVietQr,
  computeSessionLabel,
  extractRawMsgQr,
  extractSoTienQr,
  extractThongTinSh,
  formatTienVnd,
  isValidVietQrString,
  parseVndDigitsToInt,
  sortDateStringsVn,
  type QrAuditIssue,
  type QrFeeStudentRow,
  type QrStep1AuditStats,
  type QrTeacherSummary,
} from "@/lib/qr-generator-utils";

type StepTab = "step1" | "step2";
type Step1FilterMode = "all" | "full" | "no_gv" | "no_qr";
type SortColumn =
  | "stt"
  | "examDate"
  | "fullName"
  | "dob"
  | "cccd"
  | "hang"
  | "subject"
  | "qrAmount"
  | "totalFee"
  | "teacher"
  | "qrStatus";

interface BannerNotice {
  type: "success" | "warning" | "error" | "info";
  title: string;
  detail?: string;
}

function makeRowKey(r: Pick<QrFeeStudentRow, "cccd" | "examDate">, idx?: number): string {
  const c = String(r.cccd || "").trim();
  const d = String(r.examDate || "").trim();
  return c ? `${c}||${d}` : `row_${idx ?? 0}||${d}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sortStudentRows(
  list: QrFeeStudentRow[],
  sortCol: SortColumn,
  sortAsc: boolean
): QrFeeStudentRow[] {
  const dir = sortAsc ? 1 : -1;
  return [...list].sort((a, b) => {
    if (sortCol === "stt") {
      const na = /^\d+$/.test(a.stt) ? parseInt(a.stt, 10) : 999999;
      const nb = /^\d+$/.test(b.stt) ? parseInt(b.stt, 10) : 999999;
      if (na !== nb) return (na - nb) * dir;
      return a.fullName.localeCompare(b.fullName, "vi") * dir;
    }
    if (sortCol === "qrAmount") {
      const aa = parseVndDigitsToInt(extractSoTienQr(a.qrVietcode));
      const ab = parseVndDigitsToInt(extractSoTienQr(b.qrVietcode));
      return (aa - ab) * dir;
    }
    if (sortCol === "totalFee") {
      const fa = parseVndDigitsToInt(a.totalFee);
      const fb = parseVndDigitsToInt(b.totalFee);
      return (fa - fb) * dir;
    }
    const getText = (r: QrFeeStudentRow): string => {
      switch (sortCol) {
        case "examDate":
          return r.examDate || "";
        case "fullName":
          return r.fullName || "";
        case "dob":
          return r.dob || "";
        case "cccd":
          return r.cccd || "";
        case "hang":
          return r.hang || "";
        case "subject":
          return extractThongTinSh(r.qrVietcode);
        case "teacher":
          return r.teacher || "";
        case "qrStatus":
          return isValidVietQrString(r.qrVietcode) ? "1_OK" : "0_ERR";
        default:
          return "";
      }
    };
    return getText(a).localeCompare(getText(b), "vi") * dir;
  });
}

export default function QrGeneratorClient() {
  const [activeTab, setActiveTab] = useState<StepTab>("step1");
  const [banner, setBanner] = useState<BannerNotice | null>(null);

  // Trạng thái CSDL & Bước 2
  const [dbConnected, setDbConnected] = useState<boolean>(false);
  const [dbHost, setDbHost] = useState<string>("SQL Server");
  const [dbLoading, setDbLoading] = useState<boolean>(true);
  const [usingTempStep1Data, setUsingTempStep1Data] = useState<boolean>(false);

  const [step2Rows, setStep2Rows] = useState<QrFeeStudentRow[]>([]);
  const [step2Sessions, setStep2Sessions] = useState<string[]>(["Tất cả"]);
  const [selectedSession, setSelectedSession] = useState<string>("Tất cả");
  const [selectedTeacher, setSelectedTeacher] = useState<string>("Tất cả");
  const [teacherSearch, setTeacherSearch] = useState<string>("");
  const [step2Search, setStep2Search] = useState<string>("");
  const [step2SortCol, setStep2SortCol] = useState<SortColumn>("stt");
  const [step2SortAsc, setStep2SortAsc] = useState<boolean>(true);

  // Map trạng thái tick ở Bước 2 (mặc định true nếu chưa "Bỏ qua", giống ui.py)
  const [tickOverrides, setTickOverrides] = useState<Record<string, boolean>>({});
  const [inspectedStudent, setInspectedStudent] = useState<QrFeeStudentRow | null>(null);
  const [copiedQrText, setCopiedQrText] = useState<boolean>(false);

  // Bước 1: File & Dữ liệu kiểm định
  const [file1, setFile1] = useState<File | null>(null);
  const [file2, setFile2] = useState<File | null>(null);
  const [wordFiles, setWordFiles] = useState<File[]>([]);
  const [step1Rows, setStep1Rows] = useState<QrFeeStudentRow[]>([]);
  const [step1Stats, setStep1Stats] = useState<QrStep1AuditStats | null>(null);
  const [step1DateFilter, setStep1DateFilter] = useState<string>("Tất cả");
  const [step1FilterMode, setStep1FilterMode] = useState<Step1FilterMode>("all");
  const [step1Search, setStep1Search] = useState<string>("");
  const [step1SortCol, setStep1SortCol] = useState<SortColumn>("stt");
  const [step1SortAsc, setStep1SortAsc] = useState<boolean>(true);

  // Loading states cho các thao tác
  const [parsingStep1, setParsingStep1] = useState<boolean>(false);
  const [savingDb, setSavingDb] = useState<boolean>(false);
  const [appendingWordQr, setAppendingWordQr] = useState<boolean>(false);
  const [updatingSkip, setUpdatingSkip] = useState<boolean>(false);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);
  const [exportingZip, setExportingZip] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [creatingShareLink, setCreatingShareLink] = useState<boolean>(false);

  // Modal Kết quả Kiểm tra QR & Modal Link chia sẻ & Modal Phóng to QR
  const [auditModalResult, setAuditModalResult] = useState<{
    checkedCount: number;
    issues: QrAuditIssue[];
  } | null>(null);
  const [shareModalData, setShareModalData] = useState<{
    url: string;
    downloadUrl: string;
    fileName: string;
    teacher: string;
    totalQrAmount: number;
    copied: boolean;
  } | null>(null);
  const [zoomQrStudent, setZoomQrStudent] = useState<QrFeeStudentRow | null>(null);

  const file1InputRef = useRef<HTMLInputElement>(null);
  const file2InputRef = useRef<HTMLInputElement>(null);
  const wordInputRef = useRef<HTMLInputElement>(null);
  const appendWordInputRef = useRef<HTMLInputElement>(null);

  const applySnapshot = useCallback(
    (
      snap: {
        connected: boolean;
        dbHost: string;
        total: number;
        sessions: string[];
        rows: QrFeeStudentRow[];
        errorMessage?: string;
      },
      preferLatestSession = false
    ) => {
      setDbConnected(Boolean(snap.connected));
      setDbHost(snap.dbHost || "SQL Server");
      const sessions = snap.sessions?.length ? snap.sessions : ["Tất cả"];
      setStep2Rows(Array.isArray(snap.rows) ? snap.rows : []);
      setStep2Sessions(sessions);
      setUsingTempStep1Data(false);

      setSelectedSession((prev) => {
        if (preferLatestSession && sessions.length > 1) {
          return sessions[sessions.length - 1];
        }
        return sessions.includes(prev)
          ? prev
          : sessions.length > 1
          ? sessions[sessions.length - 1]
          : "Tất cả";
      });
    },
    []
  );

  const fetchDbSnapshot = useCallback(
    async (showNotice = false) => {
      setDbLoading(true);
      try {
        const res = await fetch("/api/qr-generator", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok || data.status === "error") {
          throw new Error(data.message || "Không tải được dữ liệu từ CSDL");
        }
        applySnapshot(data, false);
        if (showNotice) {
          if (data.connected) {
            setBanner({
              type: "success",
              title: `Đã tải lại ${data.total} hồ sơ mới nhất từ SQL Server!`,
            });
          } else {
            setBanner({
              type: "warning",
              title: "Chưa kết nối được SQL Server",
              detail: data.errorMessage || "Bạn vẫn có thể đọc file ở Bước 1 và xuất PDF trực tiếp.",
            });
          }
        }
      } catch (err: any) {
        setDbConnected(false);
        if (showNotice) {
          setBanner({
            type: "error",
            title: "Lỗi tải dữ liệu CSDL",
            detail: err?.message || String(err),
          });
        }
      } finally {
        setDbLoading(false);
      }
    },
    [applySnapshot]
  );

  useEffect(() => {
    fetchDbSnapshot(false);
  }, [fetchDbSnapshot]);

  // ======================== BƯỚC 1: LOGIC LỌC & THỐNG KÊ ========================
  const step1DateScopedRows = useMemo(() => {
    if (step1DateFilter === "Tất cả") return step1Rows;
    return step1Rows.filter((r) => r.examDate === step1DateFilter);
  }, [step1Rows, step1DateFilter]);

  const step1LiveCounts = useMemo(() => {
    let full = 0;
    let missingGv = 0;
    let missingQr = 0;
    for (const r of step1DateScopedRows) {
      const noGv = !String(r.teacher || "").trim();
      const noQr = !isValidVietQrString(r.qrVietcode);
      if (noGv) missingGv += 1;
      if (noQr) missingQr += 1;
      if (!noGv && !noQr) full += 1;
    }
    return {
      total: step1DateScopedRows.length,
      full,
      missingGv,
      missingQr,
    };
  }, [step1DateScopedRows]);

  const step1FilteredRows = useMemo(() => {
    let list = step1DateScopedRows;
    if (step1FilterMode === "full") {
      list = list.filter(
        (r) => Boolean(String(r.teacher || "").trim()) && isValidVietQrString(r.qrVietcode)
      );
    } else if (step1FilterMode === "no_gv") {
      list = list.filter((r) => !String(r.teacher || "").trim());
    } else if (step1FilterMode === "no_qr") {
      list = list.filter((r) => !isValidVietQrString(r.qrVietcode));
    }

    const q = step1Search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.fullName.toLowerCase().includes(q) ||
          r.cccd.toLowerCase().includes(q) ||
          r.teacher.toLowerCase().includes(q)
      );
    }
    return sortStudentRows(list, step1SortCol, step1SortAsc);
  }, [step1DateScopedRows, step1FilterMode, step1Search, step1SortCol, step1SortAsc]);

  // ======================== BƯỚC 2: LOGIC THỐNG KÊ ĐẦU MỐI & BẢNG CHI TIẾT ========================
  const step2SessionScopedRows = useMemo(() => {
    if (!selectedSession || selectedSession === "Tất cả") return step2Rows;
    return step2Rows.filter((r) => {
      const lbl = r.sessionLabel || computeSessionLabel(r.examDate, r.hang);
      return lbl === selectedSession;
    });
  }, [step2Rows, selectedSession]);

  const teacherSummaries = useMemo<QrTeacherSummary[]>(() => {
    const map = new Map<string, QrTeacherSummary>();
    for (const r of step2SessionScopedRows) {
      const label = String(r.teacher || "").trim() || "Không xác định";
      let entry = map.get(label);
      if (!entry) {
        entry = {
          teacher: label,
          count: 0,
          activeCount: 0,
          skippedCount: 0,
          missingQrCount: 0,
        };
        map.set(label, entry);
      }
      entry.count += 1;
      if (r.znsStatus === "Bỏ qua") {
        entry.skippedCount += 1;
      } else {
        entry.activeCount += 1;
      }
      if (!isValidVietQrString(r.qrVietcode)) {
        entry.missingQrCount += 1;
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.teacher.localeCompare(b.teacher, "vi");
    });
  }, [step2SessionScopedRows]);

  const filteredTeacherSummaries = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return teacherSummaries;
    return teacherSummaries.filter((t) => t.teacher.toLowerCase().includes(q));
  }, [teacherSummaries, teacherSearch]);

  const step2FilteredRows = useMemo(() => {
    let list = step2SessionScopedRows;
    if (selectedTeacher && selectedTeacher !== "Tất cả") {
      if (selectedTeacher === "Không xác định") {
        list = list.filter((r) => !String(r.teacher || "").trim());
      } else {
        list = list.filter((r) => r.teacher === selectedTeacher);
      }
    }

    const q = step2Search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.fullName.toLowerCase().includes(q) ||
          r.cccd.toLowerCase().includes(q) ||
          r.teacher.toLowerCase().includes(q)
      );
    }
    return sortStudentRows(list, step2SortCol, step2SortAsc);
  }, [step2SessionScopedRows, selectedTeacher, step2Search, step2SortCol, step2SortAsc]);

  const isRowTicked = useCallback(
    (row: QrFeeStudentRow, idx?: number): boolean => {
      const key = makeRowKey(row, idx);
      if (key in tickOverrides) return tickOverrides[key];
      return row.znsStatus !== "Bỏ qua";
    },
    [tickOverrides]
  );

  const tickedStep2Rows = useMemo(
    () => step2FilteredRows.filter((r, idx) => isRowTicked(r, idx)),
    [step2FilteredRows, isRowTicked]
  );

  const tickedTotalQrAmount = useMemo(() => {
    let sum = 0;
    for (const r of tickedStep2Rows) {
      const qAmt = extractSoTienQr(r.qrVietcode);
      sum += parseVndDigitsToInt(qAmt || r.totalFee);
    }
    return sum;
  }, [tickedStep2Rows]);

  // Tự động chọn dòng đầu tiên để xem nhanh chi tiết VietQR nếu chưa chọn
  useEffect(() => {
    if (step2FilteredRows.length === 0) {
      setInspectedStudent(null);
      return;
    }
    setInspectedStudent((prev) => {
      if (!prev) return step2FilteredRows[0];
      const match = step2FilteredRows.find(
        (r) => r.cccd === prev.cccd && r.examDate === prev.examDate
      );
      return match || step2FilteredRows[0];
    });
  }, [step2FilteredRows]);

  // ======================== HANDLERS BƯỚC 1 ========================
  const handleParseStep1 = async () => {
    if (!file1 || !file2) {
      setBanner({
        type: "warning",
        title: "Thiếu file danh sách!",
        detail:
          "Vui lòng chọn đủ File 1 (DS Đầu vào Lệ phí) và File 2 (DS Sát hạch Giáo viên / Đầu mối).",
      });
      return;
    }

    setParsingStep1(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.set("action", "parse_step1");
      fd.set("file1", file1);
      fd.set("file2", file2);
      for (const wf of wordFiles) {
        fd.append("wordFiles", wf);
      }

      const res = await fetch("/api/qr-generator", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        throw new Error(data.message || "Lỗi đọc dữ liệu file");
      }

      const rows: QrFeeStudentRow[] = data.rows || [];
      const stats: QrStep1AuditStats = data.stats;
      setStep1Rows(rows);
      setStep1Stats(stats);
      setStep1DateFilter("Tất cả");
      setStep1FilterMode("all");
      setStep1Search("");

      const warnings: string[] = [];
      if (stats.swappedFiles) {
        warnings.push("Đã tự động đảo lại thứ tự File 1 & File 2 cho đúng cột Lệ phí / Ngày thi.");
      }
      if (stats.missingGv > 0) {
        warnings.push(`Có ${stats.missingGv} hồ sơ chưa có tên Giáo viên/Đầu mối.`);
      }
      if (wordFiles.length > 0 && stats.missingQr > 0) {
        warnings.push(`Có ${stats.missingQr} hồ sơ chưa tìm thấy mã VietQR trong file Word.`);
      } else if (wordFiles.length === 0) {
        warnings.push("Chưa đính kèm file Word VietQR (bạn có thể nạp bổ sung ở Bước 2).");
      }

      setBanner({
        type: stats.missingGv > 0 || (wordFiles.length > 0 && stats.missingQr > 0) ? "warning" : "success",
        title: `Đã đọc và ghép thành công ${stats.total} hồ sơ${
          wordFiles.length > 0 ? ` (giải mã ${stats.decodedQrImagesCount || 0} ảnh QR)` : ""
        }!`,
        detail:
          warnings.join(" ") ||
          "Tất cả hồ sơ đã khớp đầy đủ Giáo viên và Mã VietQR. Bấm 'Đồng bộ vào CSDL' để lưu và chuyển sang Bước 2.",
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Lỗi đọc dữ liệu Bước 1",
        detail: err?.message || String(err),
      });
    } finally {
      setParsingStep1(false);
    }
  };

  const handleSaveStep1ToDb = async () => {
    if (step1Rows.length === 0) {
      setBanner({
        type: "warning",
        title: "Chưa có dữ liệu ở Bước 1",
        detail: "Vui lòng chọn file và bấm 'Đọc dữ liệu & Kiểm định' trước khi đồng bộ CSDL.",
      });
      return;
    }

    setSavingDb(true);
    setBanner(null);
    try {
      const res = await fetch("/api/qr-generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_db",
          rows: step1Rows,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        throw new Error(data.message || "Không thể đồng bộ lên SQL Server");
      }

      if (data.snapshot) {
        applySnapshot(data.snapshot, true);
      }
      setSelectedTeacher("Tất cả");
      setTickOverrides({});
      setActiveTab("step2");
      setBanner({
        type: "success",
        title: `Đã đồng bộ thành công ${data.savedCount} hồ sơ lên SQL Server!`,
        detail: "Đã chuyển sang Bước 2 để lọc theo Đầu mối / Giáo viên và xuất PDF.",
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Lỗi đồng bộ SQL Server",
        detail: `${err?.message || String(err)} — Bạn vẫn có thể bấm 'Chuyển sang Bước 2' để xuất PDF ngay không cần chờ CSDL.`,
      });
    } finally {
      setSavingDb(false);
    }
  };

  const handleQuickMoveToStep2 = () => {
    if (step1Rows.length === 0) {
      setBanner({
        type: "warning",
        title: "Chưa có dữ liệu ở Bước 1",
        detail: "Vui lòng đọc dữ liệu ở Bước 1 trước khi chuyển nhanh sang Bước 2.",
      });
      return;
    }

    const prepared = step1Rows.map((r) => ({
      ...r,
      sessionLabel: r.sessionLabel || computeSessionLabel(r.examDate, r.hang),
    }));
    const sessionSet = new Set<string>();
    for (const r of prepared) {
      if (r.sessionLabel) sessionSet.add(r.sessionLabel);
    }
    const sessions = ["Tất cả", ...sortDateStringsVn(Array.from(sessionSet))];

    setStep2Rows(prepared);
    setStep2Sessions(sessions);
    setSelectedSession(sessions.length > 1 ? sessions[sessions.length - 1] : "Tất cả");
    setSelectedTeacher("Tất cả");
    setTickOverrides({});
    setUsingTempStep1Data(true);
    setActiveTab("step2");
    setBanner({
      type: "info",
      title: `Đang dùng tạm ${prepared.length} hồ sơ từ Bước 1 (chưa lưu CSDL)`,
      detail: "Bạn có thể kiểm tra mã VietQR và xuất PDF / Excel ngay lập tức.",
    });
  };

  // ======================== HANDLERS BƯỚC 2 ========================
  const handleAppendWordQrFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAppendingWordQr(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.set("action", "append_word_qr");
      fd.set("examSessionFilter", selectedSession);
      Array.from(files).forEach((f) => fd.append("wordFiles", f));

      const res = await fetch("/api/qr-generator", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        throw new Error(data.message || "Lỗi trích xuất mã QR từ file Word");
      }

      if (data.snapshot) {
        applySnapshot(data.snapshot, false);
      }
      setBanner({
        type: "success",
        title: `Đã giải mã ${data.decodedImagesCount} ảnh QR và cập nhật VietQR vào CSDL cho ${data.updatedCount} học viên!`,
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Lỗi nạp bổ sung ảnh QR từ Word",
        detail: err?.message || String(err),
      });
    } finally {
      setAppendingWordQr(false);
      if (appendWordInputRef.current) {
        appendWordInputRef.current.value = "";
      }
    }
  };

  const handleSelectAllVisible = () => {
    const next = { ...tickOverrides };
    step2FilteredRows.forEach((r, idx) => {
      next[makeRowKey(r, idx)] = true;
    });
    setTickOverrides(next);
  };

  const handleDeselectAllVisible = () => {
    const next = { ...tickOverrides };
    step2FilteredRows.forEach((r, idx) => {
      next[makeRowKey(r, idx)] = false;
    });
    setTickOverrides(next);
  };

  const handleToggleRowTick = (row: QrFeeStudentRow, idx: number) => {
    const key = makeRowKey(row, idx);
    const current = isRowTicked(row, idx);
    setTickOverrides((prev) => ({
      ...prev,
      [key]: !current,
    }));
  };

  const handleUpdateSkipStatus = async (skipped: boolean, targetRows?: QrFeeStudentRow[]) => {
    const list = targetRows || tickedStep2Rows;
    if (list.length === 0) {
      setBanner({
        type: "warning",
        title: "Chưa chọn học viên nào",
        detail: "Vui lòng tick chọn ít nhất 1 học viên trên bảng trước khi Bỏ qua / Khôi phục.",
      });
      return;
    }

    const nextZns = skipped ? "Bỏ qua" : "Chưa gửi";
    const targetKeySet = new Set(list.map((r) => makeRowKey(r)));

    // Cập nhật tức thì trên giao diện
    setStep2Rows((prev) =>
      prev.map((r) =>
        targetKeySet.has(makeRowKey(r)) ? { ...r, znsStatus: nextZns } : r
      )
    );
    setTickOverrides((prev) => {
      const copy = { ...prev };
      for (const r of list) {
        copy[makeRowKey(r)] = !skipped;
      }
      return copy;
    });

    if (usingTempStep1Data || !dbConnected) {
      setBanner({
        type: "info",
        title: skipped
          ? `Đã đánh dấu Bỏ qua ${list.length} học viên (trên phiên tạm)`
          : `Đã khôi phục ${list.length} học viên (trên phiên tạm)`,
      });
      return;
    }

    setUpdatingSkip(true);
    try {
      const res = await fetch("/api/qr-generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_skip_status",
          skipped,
          targets: list.map((r) => ({ cccd: r.cccd, examDate: r.examDate })),
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        throw new Error(data.message || "Lỗi cập nhật trạng thái");
      }
      setBanner({
        type: "success",
        title: skipped
          ? `Đã đánh dấu Bỏ qua ${list.length} học viên trong CSDL.`
          : `Đã khôi phục ${list.length} học viên trong CSDL.`,
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Lỗi lưu trạng thái vào CSDL",
        detail: err?.message || String(err),
      });
    } finally {
      setUpdatingSkip(false);
    }
  };

  const handleBatchAuditQr = () => {
    if (tickedStep2Rows.length === 0) {
      setBanner({
        type: "warning",
        title: "Chưa tick chọn học viên",
        detail: "Vui lòng tick chọn ít nhất 1 học viên trên bảng để kiểm định mã VietQR!",
      });
      return;
    }
    const issues: QrAuditIssue[] = [];
    for (const r of tickedStep2Rows) {
      const issue = auditStudentVietQr(r);
      if (issue) issues.push(issue);
    }
    setAuditModalResult({
      checkedCount: tickedStep2Rows.length,
      issues,
    });
  };

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const handleExportSelectedPdf = async (downloadDirect: boolean) => {
    if (tickedStep2Rows.length === 0) {
      setBanner({
        type: "warning",
        title: "Chưa tick chọn học viên",
        detail: "Vui lòng tick chọn ít nhất 1 học viên trên bảng để in / xuất PDF!",
      });
      return;
    }

    setExportingPdf(true);
    setBanner(null);
    try {
      const res = await fetch("/api/qr-generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export_pdf",
          rows: tickedStep2Rows,
          teacherLabel: selectedTeacher,
          examSession: selectedSession,
          download: downloadDirect,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.message || "Lỗi tạo file PDF");
      }

      const rawName = res.headers.get("X-File-Name");
      const fileName = rawName ? decodeURIComponent(rawName) : "DanhSach_VietQR.pdf";
      const blob = await res.blob();

      if (downloadDirect) {
        triggerBlobDownload(blob, fileName);
      } else {
        const pdfUrl = URL.createObjectURL(blob);
        const win = window.open(pdfUrl, "_blank");
        if (!win) {
          triggerBlobDownload(blob, fileName);
        }
      }
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Lỗi xuất PDF",
        detail: err?.message || String(err),
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportAllTeachersZip = async () => {
    if (!selectedSession || selectedSession === "Tất cả") {
      setBanner({
        type: "warning",
        title: "Vui lòng chọn 1 Kỳ sát hạch cụ thể",
        detail:
          "Chọn một Kỳ sát hạch (Ngày thi) cụ thể ở thanh lọc phía trên trước khi xuất trọn bộ PDF theo Giáo viên!",
      });
      return;
    }

    setExportingZip(true);
    setBanner(null);
    try {
      const res = await fetch("/api/qr-generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export_all_teachers_zip",
          rows: step2SessionScopedRows,
          examSession: selectedSession,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.message || "Lỗi xuất bộ PDF theo Giáo viên");
      }

      const rawName = res.headers.get("X-File-Name");
      const teacherCount = res.headers.get("X-Teacher-Count") || "0";
      const studentCount = res.headers.get("X-Student-Count") || "0";
      const fileName = rawName
        ? decodeURIComponent(rawName)
        : "DanhSach_TheoGiaoVien.zip";
      const blob = await res.blob();
      triggerBlobDownload(blob, fileName);

      setBanner({
        type: "success",
        title: `Đã xuất thành công ${teacherCount} file PDF riêng theo Giáo viên (${studentCount} học viên)!`,
        detail: `Tệp nén ${fileName} đã được tải về máy.`,
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Lỗi xuất PDF hàng loạt theo Giáo viên",
        detail: err?.message || String(err),
      });
    } finally {
      setExportingZip(false);
    }
  };

  const handleExportExcel = async () => {
    if (tickedStep2Rows.length === 0) {
      setBanner({
        type: "warning",
        title: "Chưa tick chọn học viên",
        detail: "Vui lòng tick chọn ít nhất 1 học viên trên bảng để xuất Excel!",
      });
      return;
    }

    setExportingExcel(true);
    setBanner(null);
    try {
      const res = await fetch("/api/qr-generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export_excel",
          rows: tickedStep2Rows,
          teacherLabel: selectedTeacher,
          examSession: selectedSession,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.message || "Lỗi xuất file Excel");
      }

      const rawName = res.headers.get("X-File-Name");
      const fileName = rawName ? decodeURIComponent(rawName) : "DanhSach_VietQR.xlsx";
      const blob = await res.blob();
      triggerBlobDownload(blob, fileName);
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Lỗi xuất Excel",
        detail: err?.message || String(err),
      });
    } finally {
      setExportingExcel(false);
    }
  };

  const handleCreateShareLink = async () => {
    if (tickedStep2Rows.length === 0) {
      setBanner({
        type: "warning",
        title: "Chưa tick chọn học viên",
        detail: "Vui lòng tick chọn ít nhất 1 học viên trên bảng để tạo Link chia sẻ PDF!",
      });
      return;
    }

    setCreatingShareLink(true);
    setBanner(null);
    try {
      const res = await fetch("/api/qr-generator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_share_link",
          rows: tickedStep2Rows,
          teacherLabel: selectedTeacher,
          examSession: selectedSession,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        throw new Error(data.message || "Không thể tạo link chia sẻ");
      }

      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const fullUrl = `${origin}${data.sharePath}`;
      setShareModalData({
        url: fullUrl,
        downloadUrl: `${fullUrl}?download=1`,
        fileName: data.fileName,
        teacher: selectedTeacher,
        totalQrAmount: Number(data.totalQrAmount || 0),
        copied: false,
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        title: "Lỗi tạo Link chia sẻ PDF",
        detail: err?.message || String(err),
      });
    } finally {
      setCreatingShareLink(false);
    }
  };

  const toggleSort = (
    tab: StepTab,
    col: SortColumn
  ) => {
    if (tab === "step1") {
      if (step1SortCol === col) setStep1SortAsc((p) => !p);
      else {
        setStep1SortCol(col);
        setStep1SortAsc(true);
      }
    } else {
      if (step2SortCol === col) setStep2SortAsc((p) => !p);
      else {
        setStep2SortCol(col);
        setStep2SortAsc(true);
      }
    }
  };

  const handleCopyQrText = (qrText: string) => {
    if (!qrText) return;
    navigator.clipboard?.writeText(qrText);
    setCopiedQrText(true);
    setTimeout(() => setCopiedQrText(false), 1800);
  };

  const allVisibleTicked =
    step2FilteredRows.length > 0 &&
    step2FilteredRows.every((r, idx) => isRowTicked(r, idx));

  return (
    <div className="space-y-5 pb-10">
      {/* HEADER & CHUYỂN BƯỚC */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                  Tạo mã QR — Quản lý Hồ sơ Sát hạch & Mã VietQR
                </h1>
                {dbLoading ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Đang kết nối CSDL...
                  </span>
                ) : dbConnected ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    SQL Server ({dbHost}) • {step2Rows.length} hồ sơ
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    Chế độ tạm thời (Offline CSDL)
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Ghép tự động Danh sách Đầu vào (Lệ phí) + Danh sách Đầu mối/Giáo viên + Giải mã file Word VietQR, kiểm định khớp CCCD và xuất PDF thu phí chuẩn A4 Ngang.
              </p>
            </div>
          </div>

          {/* 2-Step Segmented Tabs */}
          <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200/80 self-start lg:self-center">
            <button
              type="button"
              onClick={() => setActiveTab("step1")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "step1"
                  ? "bg-white text-indigo-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full text-[11px] flex items-center justify-center font-bold ${
                  activeTab === "step1"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                1
              </span>
              <span>Nhập File & Kiểm Định</span>
              {step1Rows.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700">
                  {step1Rows.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("step2")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "step2"
                  ? "bg-white text-indigo-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full text-[11px] flex items-center justify-center font-bold ${
                  activeTab === "step2"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                2
              </span>
              <span>Thống Kê Đầu Mối & Xuất PDF</span>
              {step2Rows.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700">
                  {step2Rows.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* BANNER THÔNG BÁO */}
      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 flex items-start justify-between gap-3 ${
            banner.type === "success"
              ? "bg-emerald-50/90 border-emerald-200 text-emerald-900"
              : banner.type === "warning"
              ? "bg-amber-50/90 border-amber-200 text-amber-900"
              : banner.type === "error"
              ? "bg-rose-50/90 border-rose-200 text-rose-900"
              : "bg-indigo-50/90 border-indigo-200 text-indigo-900"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : banner.type === "warning" ? (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            ) : banner.type === "error" ? (
              <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <QrCode className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="text-sm font-semibold">{banner.title}</div>
              {banner.detail && (
                <div className="text-xs opacity-90 mt-0.5 leading-relaxed">{banner.detail}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded-lg hover:bg-black/5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================================================================================= */}
      {/* BƯỚC 1: NHẬP FILE & KIỂM ĐỊNH TỰ ĐỘNG */}
      {/* ================================================================================= */}
      {activeTab === "step1" && (
        <div className="space-y-5">
          {/* 3 Ô Chọn File */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
                  Chọn bộ tệp đầu vào của kỳ sát hạch
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hệ thống tự động chọn đúng Sheet theo ngày trên tên file, tự dò dòng tiêu đề và tự động đảo lại nếu chọn nhầm vị trí File 1 & File 2.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* FILE 1 */}
              <div
                onClick={() => file1InputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) setFile1(f);
                }}
                className={`group relative rounded-xl border-2 border-dashed p-4 transition-all cursor-pointer ${
                  file1
                    ? "border-indigo-300 bg-indigo-50/40"
                    : "border-slate-200 hover:border-indigo-300 hover:bg-slate-50/70"
                }`}
              >
                <input
                  ref={file1InputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setFile1(f);
                  }}
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        1. DS Đầu Vào (Lệ phí)
                      </div>
                      <span className="inline-block text-[10px] font-semibold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded mt-0.5">
                        Bắt buộc • .xlsx / .xls / .csv
                      </span>
                    </div>
                  </div>
                  {file1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFile1(null);
                        if (file1InputRef.current) file1InputRef.current.value = "";
                      }}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="Bỏ chọn file"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-200/60">
                  {file1 ? (
                    <div className="text-xs font-semibold text-indigo-950 truncate" title={file1.name}>
                      {file1.name}{" "}
                      <span className="text-slate-500 font-normal">
                        ({formatFileSize(file1.size)})
                      </span>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <FileUp className="w-3.5 h-3.5 text-indigo-500" />
                      Bấm chọn hoặc kéo thả DS Đầu Vào...
                    </div>
                  )}
                </div>
              </div>

              {/* FILE 2 */}
              <div
                onClick={() => file2InputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) setFile2(f);
                }}
                className={`group relative rounded-xl border-2 border-dashed p-4 transition-all cursor-pointer ${
                  file2
                    ? "border-indigo-300 bg-indigo-50/40"
                    : "border-slate-200 hover:border-indigo-300 hover:bg-slate-50/70"
                }`}
              >
                <input
                  ref={file2InputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setFile2(f);
                  }}
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        2. DS Sát Hạch (Giáo viên / SĐT)
                      </div>
                      <span className="inline-block text-[10px] font-semibold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded mt-0.5">
                        Bắt buộc • .xlsx / .xls / .csv
                      </span>
                    </div>
                  </div>
                  {file2 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFile2(null);
                        if (file2InputRef.current) file2InputRef.current.value = "";
                      }}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="Bỏ chọn file"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-200/60">
                  {file2 ? (
                    <div className="text-xs font-semibold text-indigo-950 truncate" title={file2.name}>
                      {file2.name}{" "}
                      <span className="text-slate-500 font-normal">
                        ({formatFileSize(file2.size)})
                      </span>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <FileUp className="w-3.5 h-3.5 text-sky-600" />
                      Bấm chọn hoặc kéo thả DS Giáo viên...
                    </div>
                  )}
                </div>
              </div>

              {/* FILE 3: WORD VIETQR */}
              <div
                onClick={() => wordInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const dropped = Array.from(e.dataTransfer.files || []);
                  if (dropped.length > 0) setWordFiles(dropped);
                }}
                className={`group relative rounded-xl border-2 border-dashed p-4 transition-all cursor-pointer ${
                  wordFiles.length > 0
                    ? "border-emerald-300 bg-emerald-50/40"
                    : "border-slate-200 hover:border-emerald-300 hover:bg-slate-50/70"
                }`}
              >
                <input
                  ref={wordInputRef}
                  type="file"
                  accept=".docx,.zip"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files || []);
                    if (picked.length > 0) setWordFiles(picked);
                  }}
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        3. File Word (Ảnh Mã VietQR)
                      </div>
                      <span className="inline-block text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded mt-0.5">
                        Tùy chọn • Chọn 1 hoặc nhiều .docx / .zip
                      </span>
                    </div>
                  </div>
                  {wordFiles.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setWordFiles([]);
                        if (wordInputRef.current) wordInputRef.current.value = "";
                      }}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="Bỏ chọn file Word"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-200/60">
                  {wordFiles.length === 1 ? (
                    <div
                      className="text-xs font-semibold text-emerald-950 truncate"
                      title={wordFiles[0].name}
                    >
                      {wordFiles[0].name}{" "}
                      <span className="text-slate-500 font-normal">
                        ({formatFileSize(wordFiles[0].size)})
                      </span>
                    </div>
                  ) : wordFiles.length > 1 ? (
                    <div className="text-xs font-semibold text-emerald-950 truncate">
                      Đã chọn {wordFiles.length} file Word QR (
                      {formatFileSize(wordFiles.reduce((s, f) => s + f.size, 0))})
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <FileUp className="w-3.5 h-3.5 text-emerald-600" />
                      Bấm chọn file Word QR (hoặc nạp sau ở Bước 2)...
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Thanh Nút Hành Động Bước 1 */}
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleParseStep1}
                disabled={parsingStep1}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
              >
                {parsingStep1 ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>
                  {parsingStep1 ? "Đang đọc & giải mã VietQR..." : "1. Đọc Dữ Liệu & Kiểm Định"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleSaveStep1ToDb}
                disabled={savingDb || step1Rows.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
              >
                {savingDb ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Database className="w-4 h-4" />
                )}
                <span>2. Đồng Bộ Vào CSDL & Sang Bước 2</span>
              </button>

              <button
                type="button"
                onClick={handleQuickMoveToStep2}
                disabled={step1Rows.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 disabled:opacity-50 text-amber-800 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>Chuyển nhanh sang Bước 2 (Không cần lưu CSDL)</span>
              </button>
            </div>
          </div>

          {/* KẾT QUẢ KIỂM ĐỊNH & BẢNG XEM TRƯỚC BƯỚC 1 */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
            {/* 4 Thẻ KPI lọc nhanh */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => setStep1FilterMode("all")}
                className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                  step1FilterMode === "all"
                    ? "border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-500/15"
                    : "border-slate-200 hover:border-slate-300 bg-slate-50/40"
                }`}
              >
                <div className="text-xs font-medium text-slate-500">Tổng hồ sơ</div>
                <div className="text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums">
                  {step1LiveCounts.total}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setStep1FilterMode("full")}
                className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                  step1FilterMode === "full"
                    ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/15"
                    : "border-emerald-200/80 hover:border-emerald-300 bg-emerald-50/30"
                }`}
              >
                <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Đầy đủ (GV + QR)
                </div>
                <div className="text-xl font-extrabold text-emerald-800 mt-0.5 tabular-nums">
                  {step1LiveCounts.full}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setStep1FilterMode("no_gv")}
                className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                  step1FilterMode === "no_gv"
                    ? "border-amber-500 bg-amber-50/80 ring-2 ring-amber-500/15"
                    : "border-amber-200/80 hover:border-amber-300 bg-amber-50/30"
                }`}
              >
                <div className="text-xs font-semibold text-amber-700 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Thiếu Giáo viên
                </div>
                <div className="text-xl font-extrabold text-amber-800 mt-0.5 tabular-nums">
                  {step1LiveCounts.missingGv}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setStep1FilterMode("no_qr")}
                className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                  step1FilterMode === "no_qr"
                    ? "border-rose-500 bg-rose-50/80 ring-2 ring-rose-500/15"
                    : "border-rose-200/80 hover:border-rose-300 bg-rose-50/30"
                }`}
              >
                <div className="text-xs font-semibold text-rose-700 flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5" />
                  Thiếu / Lỗi QR
                </div>
                <div className="text-xl font-extrabold text-rose-800 mt-0.5 tabular-nums">
                  {step1LiveCounts.missingQr}
                </div>
              </button>
            </div>

            {/* Thanh lọc Ngày thi & Tìm kiếm */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="text-xs font-semibold text-slate-600">Ngày thi:</label>
                <select
                  value={step1DateFilter}
                  onChange={(e) => setStep1DateFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {(step1Stats?.dates || ["Tất cả"]).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                {step1FilterMode !== "all" && (
                  <button
                    type="button"
                    onClick={() => setStep1FilterMode("all")}
                    className="text-xs text-indigo-600 hover:underline font-medium cursor-pointer"
                  >
                    Xóa lọc trạng thái ({step1FilteredRows.length} dòng)
                  </button>
                )}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={step1Search}
                  onChange={(e) => setStep1Search(e.target.value)}
                  placeholder="Tìm Tên, CCCD hoặc Giáo viên..."
                  className="w-full pl-9 pr-8 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
                {step1Search && (
                  <button
                    type="button"
                    onClick={() => setStep1Search("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Bảng dữ liệu Bước 1 */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-[520px]">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100/95 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    {[
                      { col: "stt" as SortColumn, label: "STT", cls: "w-14 text-center" },
                      { col: "examDate" as SortColumn, label: "Ngày thi", cls: "w-24 text-center" },
                      { col: "fullName" as SortColumn, label: "Họ và tên", cls: "min-w-[170px]" },
                      { col: "dob" as SortColumn, label: "Ngày sinh", cls: "w-24 text-center" },
                      { col: "cccd" as SortColumn, label: "Số CCCD", cls: "w-32 text-center" },
                      { col: "hang" as SortColumn, label: "Hạng", cls: "w-16 text-center" },
                      { col: "subject" as SortColumn, label: "Nội dung thu", cls: "w-28 text-center" },
                      { col: "qrAmount" as SortColumn, label: "Tiền QR", cls: "w-24 text-right" },
                      { col: "totalFee" as SortColumn, label: "Tổng phí", cls: "w-24 text-right" },
                      { col: "teacher" as SortColumn, label: "Giáo viên / Đầu mối", cls: "min-w-[150px]" },
                      { col: "qrStatus" as SortColumn, label: "Mã VietQR", cls: "w-36 text-center" },
                    ].map((h) => (
                      <th
                        key={h.col}
                        onClick={() => toggleSort("step1", h.col)}
                        className={`px-3 py-2.5 font-bold select-none cursor-pointer hover:bg-slate-200/60 transition-colors ${h.cls}`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {h.label}
                          <ArrowUpDown className="w-3 h-3 opacity-50" />
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {step1FilteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-16 text-center text-slate-400">
                        {step1Rows.length === 0
                          ? "Chọn File 1 + File 2 (và File Word QR nếu có), sau đó bấm '1. Đọc Dữ Liệu & Kiểm Định'."
                          : "Không có hồ sơ nào khớp với bộ lọc hiện tại."}
                      </td>
                    </tr>
                  ) : (
                    step1FilteredRows.map((row, idx) => {
                      const hasQr = isValidVietQrString(row.qrVietcode);
                      const hasGv = Boolean(String(row.teacher || "").trim());
                      const subject = extractThongTinSh(row.qrVietcode);
                      const qrAmt = extractSoTienQr(row.qrVietcode);

                      return (
                        <tr
                          key={makeRowKey(row, idx)}
                          className={`transition-colors ${
                            !hasQr && wordFiles.length > 0
                              ? "bg-rose-50/50 hover:bg-rose-50"
                              : !hasGv
                              ? "bg-amber-50/40 hover:bg-amber-50/80"
                              : "hover:bg-slate-50"
                          }`}
                        >
                          <td className="px-3 py-2 text-center font-semibold text-slate-700 tabular-nums">
                            {row.stt || idx + 1}
                          </td>
                          <td className="px-3 py-2 text-center text-slate-600 tabular-nums">
                            {row.examDate || "—"}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            {row.fullName}
                          </td>
                          <td className="px-3 py-2 text-center text-slate-600 tabular-nums">
                            {row.dob || "—"}
                          </td>
                          <td className="px-3 py-2 text-center font-mono font-semibold text-slate-800">
                            {row.cccd}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold">
                              {row.hang || "—"}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center font-medium text-indigo-700">
                            {subject || "—"}
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-emerald-700 tabular-nums">
                            {qrAmt || "—"}
                          </td>
                          <td className="px-3 py-2 text-right font-medium text-slate-700 tabular-nums">
                            {formatTienVnd(row.totalFee) || "—"}
                          </td>
                          <td className="px-3 py-2">
                            {hasGv ? (
                              <span className="font-medium text-slate-800">{row.teacher}</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Thiếu GV
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {hasQr ? (
                              <button
                                type="button"
                                onClick={() => setZoomQrStudent(row)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold cursor-pointer"
                                title="Bấm để xem mã QR"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                Đã gắn QR
                              </button>
                            ) : row.qrVietcode ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 font-semibold">
                                {row.qrVietcode}
                              </span>
                            ) : (
                              <span className="text-slate-400">Chưa nạp QR</span>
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
      )}

      {/* ================================================================================= */}
      {/* BƯỚC 2: THỐNG KÊ THEO ĐẦU MỐI / GIÁO VIÊN, KIỂM TRA QR & XUẤT PDF */}
      {/* ================================================================================= */}
      {activeTab === "step2" && (
        <div className="space-y-4">
          {/* THANH ĐIỀU KHIỂN KỲ SÁT HẠCH & NẠP BỔ SUNG WORD QR */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fetchDbSnapshot(true)}
                  disabled={dbLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${dbLoading ? "animate-spin" : ""}`} />
                  <span>Tải lại CSDL</span>
                </button>

                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-700">Kỳ sát hạch:</label>
                  <select
                    value={selectedSession}
                    onChange={(e) => {
                      setSelectedSession(e.target.value);
                      setSelectedTeacher("Tất cả");
                      setTickOverrides({});
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-bold text-indigo-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {step2Sessions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-700">Đầu mối / GV:</label>
                  <select
                    value={selectedTeacher}
                    onChange={(e) => {
                      setSelectedTeacher(e.target.value);
                      setTickOverrides({});
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 max-w-[210px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="Tất cả">Tất cả ({step2SessionScopedRows.length})</option>
                    {teacherSummaries.map((t) => (
                      <option key={t.teacher} value={t.teacher}>
                        {t.teacher} ({t.count})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={appendWordInputRef}
                  type="file"
                  accept=".docx,.zip"
                  multiple
                  className="hidden"
                  onChange={(e) => handleAppendWordQrFiles(e.target.files)}
                />
                <button
                  type="button"
                  onClick={() => appendWordInputRef.current?.click()}
                  disabled={appendingWordQr}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                >
                  {appendingWordQr ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileUp className="w-4 h-4" />
                  )}
                  <span>
                    {appendingWordQr
                      ? "Đang giải mã Word QR..."
                      : "Nạp bổ sung ảnh QR từ Word vào CSDL"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleExportAllTeachersZip}
                  disabled={exportingZip || step2SessionScopedRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                  title="Tự động tách riêng từng file PDF cho từng Giáo viên trong Kỳ sát hạch đang chọn và nén thành 1 file .ZIP"
                >
                  {exportingZip ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileArchive className="w-4 h-4" />
                  )}
                  <span>Xuất tất cả PDF theo Giáo viên (.ZIP)</span>
                </button>
              </div>
            </div>
          </div>

          {/* KHUNG 2 CỘT: TRÁI (THỐNG KÊ ĐẦU MỐI) - PHẢI (DANH SÁCH CHI TIẾT & XEM NHANH VIETQR) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* CỘT TRÁI: THỐNG KÊ THEO ĐẦU MỐI / GIÁO VIÊN */}
            <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="p-3.5 border-b border-slate-100 bg-slate-50/70">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    Đầu mối / Giáo viên
                  </h3>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {teacherSummaries.length} đầu mối
                  </span>
                </div>
                <div className="relative mt-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={teacherSearch}
                    onChange={(e) => setTeacherSearch(e.target.value)}
                    placeholder="Lọc nhanh tên GV..."
                    className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                  {teacherSearch && (
                    <button
                      type="button"
                      onClick={() => setTeacherSearch("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Dòng TỔNG CỘNG cố định trên đầu để bấm quay về Tất cả nhanh */}
              <button
                type="button"
                onClick={() => {
                  setSelectedTeacher("Tất cả");
                  setTickOverrides({});
                }}
                className={`w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold border-b border-slate-100 transition-colors cursor-pointer ${
                  selectedTeacher === "Tất cả"
                    ? "bg-emerald-600 text-white"
                    : "bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100/70"
                }`}
              >
                <span>TỔNG CỘNG</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] tabular-nums ${
                    selectedTeacher === "Tất cả"
                      ? "bg-white/20 text-white"
                      : "bg-emerald-200/70 text-emerald-900"
                  }`}
                >
                  {step2SessionScopedRows.length} HV
                </span>
              </button>

              <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-100">
                {filteredTeacherSummaries.length === 0 ? (
                  <div className="py-10 px-4 text-center text-xs text-slate-400">
                    Chưa có dữ liệu giáo viên
                  </div>
                ) : (
                  filteredTeacherSummaries.map((item) => {
                    const active = selectedTeacher === item.teacher;
                    return (
                      <button
                        key={item.teacher}
                        type="button"
                        onClick={() => {
                          setSelectedTeacher(item.teacher);
                          setTickOverrides({});
                        }}
                        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                          active
                            ? "bg-indigo-600 text-white font-bold"
                            : "hover:bg-slate-50 text-slate-800"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate">{item.teacher}</div>
                          {item.missingQrCount > 0 && (
                            <div
                              className={`text-[10px] mt-0.5 ${
                                active ? "text-rose-100" : "text-rose-600 font-medium"
                              }`}
                            >
                              Thiếu QR: {item.missingQrCount}
                            </div>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums shrink-0 ${
                            active
                              ? "bg-white/20 text-white"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {item.count}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* CỘT PHẢI: BẢNG CHI TIẾT HỌC VIÊN & XEM NHANH VIETQR */}
            <div className="lg:col-span-9 space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 space-y-3.5">
                {/* Thanh Công Cụ Thao Tác Hàng Loạt */}
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllVisible}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      <CheckSquare className="w-3.5 h-3.5 text-indigo-600" />
                      Chọn hết
                    </button>
                    <button
                      type="button"
                      onClick={handleDeselectAllVisible}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5 text-slate-500" />
                      Bỏ chọn
                    </button>

                    <div className="h-4 w-px bg-slate-200 mx-0.5" />

                    <button
                      type="button"
                      onClick={() => handleUpdateSkipStatus(true)}
                      disabled={updatingSkip}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                      title="Đánh dấu Bỏ qua các học viên đang tick để không xuất PDF"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Bỏ qua
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateSkipStatus(false)}
                      disabled={updatingSkip}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                      title="Khôi phục các học viên đang tick"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Khôi phục
                    </button>

                    <button
                      type="button"
                      onClick={handleBatchAuditQr}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-sky-600" />
                      Kiểm tra QR
                    </button>
                  </div>

                  {/* Nhóm Nút Xuất File */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      disabled={exportingExcel || tickedStep2Rows.length === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 disabled:opacity-50 text-xs font-bold transition-colors cursor-pointer"
                    >
                      {exportingExcel ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      Xuất Excel
                    </button>

                    <button
                      type="button"
                      onClick={handleCreateShareLink}
                      disabled={creatingShareLink || tickedStep2Rows.length === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 disabled:opacity-50 text-xs font-bold transition-colors cursor-pointer"
                      title="Tạo đường dẫn xem & tải PDF trực tiếp để gửi Zalo cho Giáo viên"
                    >
                      {creatingShareLink ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5 text-indigo-600" />
                      )}
                      Link Chia Sẻ
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExportSelectedPdf(false)}
                      disabled={exportingPdf || tickedStep2Rows.length === 0}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                    >
                      {exportingPdf ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Printer className="w-3.5 h-3.5" />
                      )}
                      In PDF DS Chọn
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExportSelectedPdf(true)}
                      disabled={exportingPdf || tickedStep2Rows.length === 0}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                      title="Tải trực tiếp file PDF về máy"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Tải PDF
                    </button>
                  </div>
                </div>

                {/* Dòng Tóm Tắt Tổng Tiền QR Đang Tick + Ô Tìm Kiếm */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 font-bold">
                      Đã tick chọn: {tickedStep2Rows.length} / {step2FilteredRows.length} HV
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-200/70">
                      Tổng tiền quét QR: {formatTienVnd(tickedTotalQrAmount) || "0"} đ
                    </span>
                  </div>

                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={step2Search}
                      onChange={(e) => setStep2Search(e.target.value)}
                      placeholder="Tìm nhanh Tên / CCCD / Giáo viên..."
                      className="w-full pl-9 pr-8 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                    {step2Search && (
                      <button
                        type="button"
                        onClick={() => setStep2Search("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* BẢNG CHI TIẾT HỌC VIÊN BƯỚC 2 */}
                <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-[420px]">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100/95 text-slate-700 sticky top-0 z-10 border-b border-slate-200">
                      <tr>
                        <th className="w-10 px-2.5 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={allVisibleTicked}
                            onChange={() =>
                              allVisibleTicked
                                ? handleDeselectAllVisible()
                                : handleSelectAllVisible()
                            }
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        </th>
                        {[
                          { col: "stt" as SortColumn, label: "STT", cls: "w-12 text-center" },
                          { col: "examDate" as SortColumn, label: "Ngày thi", cls: "w-24 text-center" },
                          { col: "fullName" as SortColumn, label: "Họ và tên", cls: "min-w-[165px]" },
                          { col: "dob" as SortColumn, label: "Ngày sinh", cls: "w-24 text-center" },
                          { col: "cccd" as SortColumn, label: "CCCD", cls: "w-32 text-center" },
                          { col: "hang" as SortColumn, label: "Hạng", cls: "w-14 text-center" },
                          { col: "subject" as SortColumn, label: "Nội dung thu", cls: "w-28 text-center" },
                          { col: "qrAmount" as SortColumn, label: "Tiền QR", cls: "w-24 text-right" },
                          { col: "totalFee" as SortColumn, label: "Tổng phí", cls: "w-24 text-right" },
                          { col: "teacher" as SortColumn, label: "Giáo viên", cls: "min-w-[130px]" },
                          { col: "qrStatus" as SortColumn, label: "Mã VietQR", cls: "w-32 text-center" },
                        ].map((h) => (
                          <th
                            key={h.col}
                            onClick={() => toggleSort("step2", h.col)}
                            className={`px-2.5 py-2.5 font-bold select-none cursor-pointer hover:bg-slate-200/60 transition-colors ${h.cls}`}
                          >
                            <span className="inline-flex items-center gap-1">
                              {h.label}
                              <ArrowUpDown className="w-3 h-3 opacity-50" />
                            </span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {step2FilteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="py-14 text-center text-slate-400">
                            Chưa có hồ sơ nào trong kỳ sát hạch / bộ lọc đang chọn.
                          </td>
                        </tr>
                      ) : (
                        step2FilteredRows.map((row, idx) => {
                          const checked = isRowTicked(row, idx);
                          const skipped = row.znsStatus === "Bỏ qua";
                          const hasQr = isValidVietQrString(row.qrVietcode);
                          const hasGv = Boolean(String(row.teacher || "").trim());
                          const isInspected =
                            inspectedStudent?.cccd === row.cccd &&
                            inspectedStudent?.examDate === row.examDate;
                          const subject = extractThongTinSh(row.qrVietcode);
                          const qrAmt = extractSoTienQr(row.qrVietcode);

                          return (
                            <tr
                              key={makeRowKey(row, idx)}
                              onClick={() => setInspectedStudent(row)}
                              className={`cursor-pointer transition-colors ${
                                isInspected
                                  ? "bg-indigo-50/90 ring-1 ring-inset ring-indigo-300"
                                  : skipped
                                  ? "bg-slate-50 text-slate-400 italic"
                                  : !hasQr
                                  ? "bg-rose-50/50 hover:bg-rose-50"
                                  : !hasGv
                                  ? "bg-amber-50/40 hover:bg-amber-50/80"
                                  : "hover:bg-slate-50"
                              }`}
                            >
                              <td
                                className="px-2.5 py-2 text-center"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleRowTick(row, idx);
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {}}
                                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                />
                              </td>
                              <td className="px-2.5 py-2 text-center font-semibold tabular-nums">
                                {row.stt || idx + 1}
                              </td>
                              <td className="px-2.5 py-2 text-center tabular-nums">
                                {row.examDate || "—"}
                              </td>
                              <td className="px-2.5 py-2 font-semibold text-slate-900">
                                {row.fullName}
                              </td>
                              <td className="px-2.5 py-2 text-center tabular-nums">
                                {row.dob || "—"}
                              </td>
                              <td className="px-2.5 py-2 text-center font-mono font-semibold">
                                {row.cccd}
                              </td>
                              <td className="px-2.5 py-2 text-center font-bold">
                                {row.hang || "—"}
                              </td>
                              <td className="px-2.5 py-2 text-center font-medium text-indigo-700">
                                {subject || "—"}
                              </td>
                              <td className="px-2.5 py-2 text-right font-bold text-emerald-700 tabular-nums">
                                {qrAmt || "—"}
                              </td>
                              <td className="px-2.5 py-2 text-right tabular-nums">
                                {formatTienVnd(row.totalFee) || "—"}
                              </td>
                              <td className="px-2.5 py-2">
                                {hasGv ? (
                                  <span>{row.teacher}</span>
                                ) : (
                                  <span className="text-amber-700 font-semibold">
                                    Chưa phân GV
                                  </span>
                                )}
                              </td>
                              <td className="px-2.5 py-2 text-center">
                                {skipped ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200 text-slate-600 font-semibold not-italic">
                                    Đã bỏ qua
                                  </span>
                                ) : hasQr ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-semibold">
                                    <Check className="w-3.5 h-3.5" />
                                    Đã gắn QR
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 font-semibold">
                                    Thiếu QR
                                  </span>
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

              {/* KHUNG XEM NHANH CHI TIẾT MÃ VIETQR (DƯỚI BẢNG BƯỚC 2 - KHỚP 100% DESKTOP APP) */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-indigo-600" />
                    Xem nhanh chi tiết Mã VietQR của học viên đang chọn
                  </h3>
                  {inspectedStudent && (
                    <div className="flex items-center gap-2">
                      {inspectedStudent.znsStatus === "Bỏ qua" ? (
                        <button
                          type="button"
                          onClick={() => handleUpdateSkipStatus(false, [inspectedStudent])}
                          className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          ↩ Khôi phục học viên này
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleUpdateSkipStatus(true, [inspectedStudent])}
                          className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          🚫 Bỏ qua học viên này
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {!inspectedStudent ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    Bấm chọn 1 dòng học viên trên bảng để kiểm tra hình ảnh mã VietQR và thông tin giải mã EMVCo.
                  </div>
                ) : (
                  <div className="flex flex-col md:flex-row items-center md:items-start gap-5">
                    {/* Ô vẽ QR thực tế có thể quét thử bằng App Ngân hàng */}
                    <div className="w-44 h-44 rounded-2xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center p-2.5 shrink-0">
                      {isValidVietQrString(inspectedStudent.qrVietcode) ? (
                        <div
                          onClick={() => setZoomQrStudent(inspectedStudent)}
                          className="bg-white p-2 rounded-xl shadow-xs cursor-pointer hover:scale-[1.02] transition-transform"
                          title="Bấm để phóng to mã QR"
                        >
                          <QRCodeCanvas
                            value={inspectedStudent.qrVietcode}
                            size={140}
                            level="M"
                          />
                        </div>
                      ) : (
                        <div className="text-center px-2">
                          <XCircle className="w-8 h-8 text-rose-500 mx-auto mb-1.5" />
                          <div className="text-xs font-bold text-rose-600">
                            Chưa có Mã VietQR
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Bảng giải mã thông tin EMVCo */}
                    <div className="flex-1 min-w-0 w-full space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
                        <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-2">
                          <div className="text-[11px] text-slate-500">Học viên & CCCD</div>
                          <div className="text-xs font-bold text-slate-900 truncate mt-0.5">
                            {inspectedStudent.fullName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-600">
                            {inspectedStudent.cccd} • Hạng {inspectedStudent.hang || "—"}
                          </div>
                        </div>

                        <div className="rounded-xl bg-indigo-50/60 border border-indigo-200/70 px-3 py-2">
                          <div className="text-[11px] text-indigo-700">Nội dung thu (Tag 62)</div>
                          <div className="text-sm font-extrabold text-indigo-950 mt-0.5">
                            {extractThongTinSh(inspectedStudent.qrVietcode) || "—"}
                          </div>
                          <div className="text-[11px] text-indigo-700/80">
                            Kỳ thi: {inspectedStudent.examDate || "—"}
                          </div>
                        </div>

                        <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 px-3 py-2">
                          <div className="text-[11px] text-emerald-700">Tiền quét QR (Tag 54)</div>
                          <div className="text-sm font-extrabold text-emerald-900 mt-0.5 tabular-nums">
                            {extractSoTienQr(inspectedStudent.qrVietcode)
                              ? `${extractSoTienQr(inspectedStudent.qrVietcode)} đ`
                              : isValidVietQrString(inspectedStudent.qrVietcode)
                              ? "Không cố định"
                              : "—"}
                          </div>
                          <div className="text-[11px] text-emerald-800/80 tabular-nums">
                            Tổng lệ phí: {formatTienVnd(inspectedStudent.totalFee) || "0"} đ
                          </div>
                        </div>

                        <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-2">
                          <div className="text-[11px] text-slate-500">Đầu mối / Giáo viên</div>
                          <div className="text-xs font-bold text-slate-900 truncate mt-0.5">
                            {inspectedStudent.teacher || "Chưa phân Giáo viên"}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            SĐT: {inspectedStudent.phone || "—"}
                          </div>
                        </div>
                      </div>

                      {isValidVietQrString(inspectedStudent.qrVietcode) ? (
                        <div className="rounded-xl bg-slate-900 text-slate-100 p-3 text-xs space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-400 font-medium">
                              Lời nhắn chuyển khoản:{" "}
                              <strong className="text-amber-300 font-mono">
                                {extractRawMsgQr(inspectedStudent.qrVietcode) || "—"}
                              </strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyQrText(inspectedStudent.qrVietcode)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white shrink-0 cursor-pointer"
                            >
                              {copiedQrText ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  Đã chép
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Chép mã VietQR
                                </>
                              )}
                            </button>
                          </div>
                          <div className="font-mono text-[11px] text-slate-400 break-all leading-relaxed">
                            {inspectedStudent.qrVietcode}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
                          {inspectedStudent.qrVietcode ||
                            "⚠️ Học viên này chưa có dữ liệu mã VietQR. Bạn có thể bấm nút 'Nạp bổ sung ảnh QR từ Word vào CSDL' ở phía trên."}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================================= */}
      {/* MODAL KIỂM ĐỊNH MÃ QR HÀNG LOẠT */}
      {/* ================================================================================= */}
      {auditModalResult && (
        <div
          onClick={() => setAuditModalResult(null)}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full overflow-hidden"
          >
            <div
              className={`px-5 py-4 flex items-center justify-between ${
                auditModalResult.issues.length === 0
                  ? "bg-emerald-600 text-white"
                  : "bg-rose-600 text-white"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5" />
                <h3 className="text-sm font-bold">
                  {auditModalResult.issues.length === 0
                    ? "Kiểm định Mã VietQR hoàn tất — Chính xác 100%"
                    : `Cảnh báo: Phát hiện ${auditModalResult.issues.length} hồ sơ lỗi Mã QR`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAuditModalResult(null)}
                className="p-1 rounded-lg hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              {auditModalResult.issues.length === 0 ? (
                <div className="text-sm text-slate-700 leading-relaxed">
                  ✅ Đối chiếu thành công: Tất cả{" "}
                  <strong className="text-emerald-700">
                    {auditModalResult.checkedCount} / {auditModalResult.checkedCount}
                  </strong>{" "}
                  học viên đang chọn đều có mã VietQR hợp lệ và nhúng khớp 100% số CCCD!
                </div>
              ) : (
                <>
                  <p className="text-xs text-slate-600">
                    Đã kiểm tra <strong>{auditModalResult.checkedCount}</strong> hồ sơ, phát hiện{" "}
                    <strong className="text-rose-600">{auditModalResult.issues.length}</strong> hồ sơ thiếu hoặc lệch số CCCD:
                  </p>
                  <div className="max-h-64 overflow-y-auto rounded-xl border border-rose-200 divide-y divide-rose-100 bg-rose-50/40">
                    {auditModalResult.issues.map((iss, i) => (
                      <div key={`${iss.cccd}_${i}`} className="px-3.5 py-2 text-xs">
                        <div className="font-bold text-slate-900">
                          {iss.fullName}{" "}
                          <span className="font-mono text-slate-600">({iss.cccd})</span>
                        </div>
                        <div className="text-rose-700 font-medium mt-0.5">
                          • {iss.reason} {iss.teacher ? `— GV: ${iss.teacher}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setAuditModalResult(null)}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================================= */}
      {/* MODAL LINK CHIA SẺ PDF GỬI ZALO CHO GIÁO VIÊN */}
      {/* ================================================================================= */}
      {shareModalData && (
        <div
          onClick={() => setShareModalData(null)}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-4 bg-indigo-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link2 className="w-5 h-5" />
                <h3 className="text-sm font-bold">Đã tạo Link chia sẻ PDF thành công!</h3>
              </div>
              <button
                type="button"
                onClick={() => setShareModalData(null)}
                className="p-1 rounded-lg hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="text-xs text-slate-600 space-y-1">
                <div>
                  • Đầu mối / Giáo viên: <strong className="text-slate-900">{shareModalData.teacher}</strong>
                </div>
                <div>
                  • Tệp PDF: <strong className="text-slate-900">{shareModalData.fileName}</strong>
                </div>
                <div>
                  • Tổng tiền quét QR:{" "}
                  <strong className="text-emerald-700">
                    {formatTienVnd(shareModalData.totalQrAmount) || "0"} đ
                  </strong>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-500 uppercase">
                  Đường dẫn xem & tải PDF (Gửi qua Zalo mở được ngay không cần đăng nhập)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareModalData.url}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono text-xs text-indigo-800 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareModalData.url);
                      setShareModalData((p) => (p ? { ...p, copied: true } : null));
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white transition-colors cursor-pointer ${
                      shareModalData.copied
                        ? "bg-emerald-600"
                        : "bg-indigo-600 hover:bg-indigo-700"
                    }`}
                  >
                    {shareModalData.copied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Đã Copy
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Link
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <a
                    href={shareModalData.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Mở xem PDF
                  </a>
                  <a
                    href={shareModalData.downloadUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Tải xuống
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() => setShareModalData(null)}
                  className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================================= */}
      {/* MODAL PHÓNG TO MÃ VIETQR ĐỂ QUÉT THỬ */}
      {/* ================================================================================= */}
      {zoomQrStudent && isValidVietQrString(zoomQrStudent.qrVietcode) && (
        <div
          onClick={() => setZoomQrStudent(null)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-sm w-full p-5 text-center space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-full">
                {extractThongTinSh(zoomQrStudent.qrVietcode) || "Mã VietQR Sát Hạch"}
              </span>
              <button
                type="button"
                onClick={() => setZoomQrStudent(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <div className="text-base font-extrabold text-slate-900">
                {zoomQrStudent.fullName}
              </div>
              <div className="text-xs font-mono text-slate-500 mt-0.5">
                CCCD: {zoomQrStudent.cccd} • Hạng {zoomQrStudent.hang || "—"}
              </div>
            </div>

            <div className="inline-block p-3.5 rounded-2xl border-2 border-indigo-100 bg-white shadow-xs">
              <QRCodeCanvas value={zoomQrStudent.qrVietcode} size={230} level="M" />
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 py-2 px-3">
              <div className="text-[11px] text-emerald-700 font-medium">Số tiền quét VietQR</div>
              <div className="text-lg font-extrabold text-emerald-800 tabular-nums">
                {extractSoTienQr(zoomQrStudent.qrVietcode)
                  ? `${extractSoTienQr(zoomQrStudent.qrVietcode)} đ`
                  : `${formatTienVnd(zoomQrStudent.totalFee) || "0"} đ`}
              </div>
            </div>

            <div className="text-[11px] font-mono text-slate-500 bg-slate-50 rounded-lg p-2 break-all">
              {extractRawMsgQr(zoomQrStudent.qrVietcode)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

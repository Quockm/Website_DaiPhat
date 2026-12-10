"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  AlertCircle,
  Archive,
  Bike,
  Building2,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  IdCard,
  Layers,
  Link2,
  ListOrdered,
  Loader2,
  MapPin,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  type TestingArchiveRecord,
  type TestingArchiveType,
  type TestingCardColor,
  type TestingCatalogItem,
  type TestingCatalogType,
  type TestingCheckExamResult,
  type TestingExamDateOption,
  type TestingMinutesStudentRow,
  type TestingPrintSort,
  type TestingPrintType,
  type TestingSubsystemFilter,
  type TestingSystemStatus,
} from "@/lib/testing-minutes-config";
import {
  addTestingCatalogItemAction,
  checkTestingExamDataAction,
  deleteTestingArchiveAction,
  deleteTestingCatalogItemAction,
  deleteTestingSourceFileAction,
  fetchTestingArchivesAction,
  fetchTestingExamDatesAction,
  fetchTestingMinutesStatusAction,
  fetchTestingStudentsWithQrAction,
  mergeTestingShortCccdAction,
} from "@/actions/testing/minutes.actions";

type WorkspaceTab = "workspace" | "uploads" | "archives";
type StudentQuickFilter =
  | "ALL"
  | "MISSING_QR"
  | "MISSING_SBD"
  | "MISSING_GV"
  | "MISSING_PHOTO";

function decodeBase64Utf8(b64: string | null): string {
  if (!b64) return "";
  try {
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return "";
  }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const ARCHIVE_TYPE_META: Record<
  TestingArchiveType,
  { label: string; badgeClass: string }
> = {
  BIEN_BAN: {
    label: "Biên bản SH",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  THE_THI: {
    label: "Thẻ dự thi PDF",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  TRON_BO: {
    label: "Trọn bộ BB + Thẻ",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  IN_LE: {
    label: "In lẻ HV",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  DANH_SACH_THI: {
    label: "Danh sách thi Excel",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
  },
  FILE_QR_WORD: {
    label: "File Mã VietQR",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
  },
  HO_SO_UPLOAD: {
    label: "Dữ liệu gốc nạp vào",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

const PAGE_SIZE = 50;

export function TestingMinutesClient({
  initialStatus,
  initialDateOptions,
  initialDefaultExamDate,
  initialStudents,
  initialDonViItems,
  initialSanThiItems,
  initialArchives,
}: {
  initialStatus: TestingSystemStatus;
  initialDateOptions: TestingExamDateOption[];
  initialDefaultExamDate: string;
  initialStudents: TestingMinutesStudentRow[];
  initialDonViItems: TestingCatalogItem[];
  initialSanThiItems: TestingCatalogItem[];
  initialArchives: TestingArchiveRecord[];
}) {
  const [activeMainTab, setActiveMainTab] = useState<WorkspaceTab>("workspace");
  const [subsystem, setSubsystem] = useState<TestingSubsystemFilter>("ALL");

  const [statusData, setStatusData] =
    useState<TestingSystemStatus>(initialStatus);
  const [dateOptions, setDateOptions] =
    useState<TestingExamDateOption[]>(initialDateOptions);
  const [donViItems, setDonViItems] =
    useState<TestingCatalogItem[]>(initialDonViItems);
  const [sanThiItems, setSanThiItems] =
    useState<TestingCatalogItem[]>(initialSanThiItems);
  const [students, setStudents] =
    useState<TestingMinutesStudentRow[]>(initialStudents);
  const [archives, setArchives] =
    useState<TestingArchiveRecord[]>(initialArchives);

  // Cấu hình ngày thi & in ấn
  const [selectedExamDate, setSelectedExamDate] = useState<string>(
    initialDefaultExamDate
  );
  const [day, setDay] = useState<string>(() => {
    const raw = (initialDefaultExamDate || "").split("|")[0];
    const parts = raw.split(/[-/.]/);
    if (parts.length === 3) {
      return (parts[0].length <= 2 ? parts[0] : parts[2]).padStart(2, "0");
    }
    return String(new Date().getDate()).padStart(2, "0");
  });
  const [month, setMonth] = useState<string>(() => {
    const raw = (initialDefaultExamDate || "").split("|")[0];
    const parts = raw.split(/[-/.]/);
    if (parts.length === 3) {
      return parts[1].padStart(2, "0");
    }
    return String(new Date().getMonth() + 1).padStart(2, "0");
  });
  const [donVi, setDonVi] = useState<string>(() => {
    const sch = initialDefaultExamDate.includes("|")
      ? initialDefaultExamDate.split("|")[1]
      : "";
    return sch || initialDonViItems[0]?.name || "TRUNG TÂM GDNN ĐẠI PHÁT";
  });
  const [ttSh, setTtSh] = useState<string>(
    initialSanThiItems[0]?.name || "TTSH Hóc Môn"
  );
  const [cardColor, setCardColor] = useState<TestingCardColor>("white");
  const [printSort, setPrintSort] = useState<TestingPrintSort>("gv");
  const [sttByOrder, setSttByOrder] = useState<boolean>(false);
  const [testIdInput, setTestIdInput] = useState<string>("");

  // Lọc bảng học viên
  const [studentSearch, setStudentSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState<StudentQuickFilter>("ALL");
  const [selectedCccds, setSelectedCccds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [loadingStudents, setLoadingStudents] = useState(false);

  // Lọc bảng Kho lưu trữ hậu kiểm
  const [archiveTypeFilter, setArchiveTypeFilter] = useState<string>("ALL");
  const [archiveOnlySelectedDate, setArchiveOnlySelectedDate] = useState(false);
  const [archiveSearch, setArchiveSearch] = useState("");
  const [loadingArchives, setLoadingArchives] = useState(false);

  // Loading, Banner & Toast
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error" | "info";
  } | null>(null);

  // Modal 1: Xem nhanh Mã VietQR Học viên bất kỳ
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrModalStudent, setQrModalStudent] =
    useState<TestingMinutesStudentRow | null>(null);
  const [globalQrQuery, setGlobalQrQuery] = useState("");
  const [globalQrResults, setGlobalQrResults] = useState<
    TestingMinutesStudentRow[]
  >([]);
  const [searchingGlobalQr, setSearchingGlobalQr] = useState(false);

  // Modal 2: Quản lý Đơn vị Đào tạo & Sân thi
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [catalogTab, setCatalogTab] = useState<TestingCatalogType>("DON_VI");
  const [newCatalogName, setNewCatalogName] = useState("");
  const [newCatalogShort, setNewCatalogShort] = useState("");
  const [savingCatalog, setSavingCatalog] = useState(false);

  // Modal 3: Kiểm tra dữ liệu & Gộp CCCD thiếu số
  const [checkModalOpen, setCheckModalOpen] = useState(false);
  const [checkResult, setCheckResult] = useState<TestingCheckExamResult | null>(
    null
  );
  const [candidateTargets, setCandidateTargets] = useState<
    Record<string, string>
  >({});
  const [manualSourceCccd, setManualSourceCccd] = useState("");
  const [manualTargetCccd, setManualTargetCccd] = useState("");

  // Modal 4: Báo cáo đối chiếu sau in / xem lại báo cáo lưu trữ
  const [summaryModalText, setSummaryModalText] = useState<string | null>(null);

  // Hidden file inputs
  const baseInputRef = useRef<HTMLInputElement>(null);
  const sbdInputRef = useRef<HTMLInputElement>(null);
  const xmlInputRef = useRef<HTMLInputElement>(null);
  const mau06InputRef = useRef<HTMLInputElement>(null);
  const gvInputRef = useRef<HTMLInputElement>(null);
  const qrFolderInputRef = useRef<HTMLInputElement>(null);
  const qrFilesInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback(
    (message: string, type: "success" | "error" | "info" = "success") => {
      setToast({ message, type });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (qrFolderInputRef.current) {
      qrFolderInputRef.current.setAttribute("webkitdirectory", "");
      qrFolderInputRef.current.setAttribute("directory", "");
    }
  }, []);

  // Lọc danh sách ngày thi theo Phân hệ đang chọn
  const visibleDateOptions = useMemo(() => {
    if (subsystem === "MOTO") {
      return dateOptions.filter((opt) => opt.motoCount > 0);
    }
    if (subsystem === "OTO") {
      return dateOptions.filter((opt) => opt.otoCount > 0);
    }
    return dateOptions;
  }, [dateOptions, subsystem]);

  const loadStudentsForDate = useCallback(
    async (examDateVal: string, subVal: TestingSubsystemFilter) => {
      setLoadingStudents(true);
      try {
        const res = await fetchTestingStudentsWithQrAction({
          examDateParam: examDateVal,
          subsystem: subVal,
          limit: 1200,
        });
        if (res.status === "success") {
          setStudents(res.students);
          setSelectedCccds(new Set());
          setCurrentPage(1);
        }
      } finally {
        setLoadingStudents(false);
      }
    },
    []
  );

  const loadArchives = useCallback(
    async (opts?: { examDate?: string; type?: string; q?: string }) => {
      setLoadingArchives(true);
      try {
        const list = await fetchTestingArchivesAction({
          examDate: opts?.examDate ?? "",
          artifactType: opts?.type ?? archiveTypeFilter,
          search: opts?.q ?? archiveSearch,
        });
        setArchives(list);
      } finally {
        setLoadingArchives(false);
      }
    },
    [archiveSearch, archiveTypeFilter]
  );

  const refreshAll = useCallback(async () => {
    setLoadingStudents(true);
    try {
      const [st, dt, arch] = await Promise.all([
        fetchTestingMinutesStatusAction(),
        fetchTestingExamDatesAction(),
        fetchTestingArchivesAction({
          examDate: archiveOnlySelectedDate ? selectedExamDate : "",
          artifactType: archiveTypeFilter,
          search: archiveSearch,
        }),
      ]);
      if (st.status === "success") setStatusData(st);
      if (dt.status === "success") setDateOptions(dt.date_options);
      setArchives(arch);
      if (selectedExamDate) {
        await loadStudentsForDate(selectedExamDate, subsystem);
      }
    } finally {
      setLoadingStudents(false);
    }
  }, [
    archiveOnlySelectedDate,
    archiveSearch,
    archiveTypeFilter,
    loadStudentsForDate,
    selectedExamDate,
    subsystem,
  ]);

  const applyExamDateSelection = useCallback(
    async (val: string, subOverride?: TestingSubsystemFilter) => {
      setSelectedExamDate(val);
      if (val) {
        const realDate = val.includes("|") ? val.split("|")[0] : val;
        const school = val.includes("|") ? val.split("|")[1] : "";
        if (school) setDonVi(school);
        const parts = realDate.split(/[-/.]/);
        if (parts.length === 3) {
          if (parts[0].length <= 2) {
            setDay(parts[0].padStart(2, "0"));
            setMonth(parts[1].padStart(2, "0"));
          } else {
            setDay(parts[2].padStart(2, "0"));
            setMonth(parts[1].padStart(2, "0"));
          }
        }
      }
      await loadStudentsForDate(val, subOverride ?? subsystem);
    },
    [loadStudentsForDate, subsystem]
  );

  const handleSubsystemChange = async (newSub: TestingSubsystemFilter) => {
    setSubsystem(newSub);
    let nextDate = selectedExamDate;
    const pool =
      newSub === "MOTO"
        ? dateOptions.filter((o) => o.motoCount > 0)
        : newSub === "OTO"
        ? dateOptions.filter((o) => o.otoCount > 0)
        : dateOptions;

    if (pool.length > 0 && !pool.some((o) => o.value === nextDate)) {
      nextDate = pool[0].value;
    }
    await applyExamDateSelection(nextDate, newSub);
  };

  const handleDonViChange = async (newDonVi: string) => {
    setDonVi(newDonVi);
    if (!selectedExamDate) return;
    const realDate = selectedExamDate.includes("|")
      ? selectedExamDate.split("|")[0]
      : selectedExamDate;
    const targetVal = `${realDate}|${newDonVi}`;
    if (dateOptions.some((opt) => opt.value === targetVal)) {
      await applyExamDateSelection(targetVal);
    }
  };

  // Tìm kiếm toàn cục Xem Nhanh Mã QR cho bất kỳ học viên nào trong DB
  useEffect(() => {
    if (!qrModalOpen) return;
    const q = globalQrQuery.trim();
    if (!q) {
      setGlobalQrResults(students.slice(0, 12));
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingGlobalQr(true);
      try {
        const res = await fetchTestingStudentsWithQrAction({
          search: q,
          globalLookup: true,
          limit: 25,
        });
        if (res.status === "success") {
          setGlobalQrResults(res.students);
        }
      } finally {
        setSearchingGlobalQr(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [globalQrQuery, qrModalOpen, students]);

  const openQrQuickModal = (stu?: TestingMinutesStudentRow) => {
    if (stu) {
      setQrModalStudent(stu);
      setGlobalQrQuery("");
    } else {
      setQrModalStudent(students[0] || null);
      setGlobalQrQuery("");
    }
    setQrModalOpen(true);
  };

  const downloadQrCanvasAsPng = (canvasId: string, fileName: string) => {
    const canvasEl = document.getElementById(
      canvasId
    ) as HTMLCanvasElement | null;
    if (!canvasEl) return;
    const url = canvasEl.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // Lọc danh sách học viên trên bảng
  const kpiStats = useMemo(() => {
    const total = students.length;
    let hasSbd = 0;
    let qrOk = 0;
    let hasGv = 0;
    let hasPhoto = 0;
    for (const s of students) {
      if (s.sbd) hasSbd++;
      if (s.qrReady) qrOk++;
      if (s.gv) hasGv++;
      if (s.hasPortrait) hasPhoto++;
    }
    return { total, hasSbd, qrOk, hasGv, hasPhoto };
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (quickFilter === "MISSING_QR" && s.qrReady) return false;
      if (quickFilter === "MISSING_SBD" && s.sbd) return false;
      if (quickFilter === "MISSING_GV" && s.gv) return false;
      if (quickFilter === "MISSING_PHOTO" && s.hasPortrait) return false;

      if (q) {
        const hit =
          s.name.toLowerCase().includes(q) ||
          s.cccd.toLowerCase().includes(q) ||
          s.sbd.toLowerCase().includes(q) ||
          s.stt.toLowerCase() === q ||
          s.gv.toLowerCase().includes(q) ||
          s.ndsh.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [quickFilter, studentSearch, students]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const pagedStudents = useMemo(() => {
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStudents.slice(start, start + PAGE_SIZE);
  }, [currentPage, filteredStudents, totalPages]);

  const toggleSelectAllVisible = () => {
    const allSelected =
      filteredStudents.length > 0 &&
      filteredStudents.every((s) => selectedCccds.has(s.cccd));
    if (allSelected) {
      setSelectedCccds(new Set());
    } else {
      setSelectedCccds(new Set(filteredStudents.map((s) => s.cccd)));
    }
  };

  const toggleSelectOne = (cccd: string) => {
    setSelectedCccds((prev) => {
      const next = new Set(prev);
      if (next.has(cccd)) next.delete(cccd);
      else next.add(cccd);
      return next;
    });
  };

  // Upload files
  const handleUploadFiles = async (
    type: "base" | "sbd" | "xml" | "hphuong" | "gv" | "qr_folder",
    fileList: FileList | null,
    inputEl?: HTMLInputElement | null
  ) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => {
      if (type === "qr_folder") {
        const low = f.name.toLowerCase();
        return (
          !f.name.startsWith("~$") &&
          (low.endsWith(".docx") || low.endsWith(".zip"))
        );
      }
      return true;
    });

    if (files.length === 0) {
      if (inputEl) inputEl.value = "";
      showToast(
        "Không tìm thấy file Word (.docx) hợp lệ trong thư mục đã chọn.",
        "error"
      );
      return;
    }

    const labelMap: Record<typeof type, string> = {
      base: "Đang nạp Danh Sách Gốc & lưu trữ bản gốc...",
      sbd: "Đang cập nhật SBD, Ngày thi, PET, Giáo viên...",
      xml: "Đang nạp Hồ Sơ Gốc & trích xuất ảnh chân dung 3x4 vào CSDL...",
      hphuong: "Đang cập nhật Mẫu 06 (STT chuẩn & kết quả Đậu Luật/Hình)...",
      gv: "Đang cập nhật phân công Giáo Viên...",
      qr_folder: `Đang quét mã VietQR từ ${files.length} file & lưu trữ hậu kiểm...`,
    };

    setLoadingMsg(labelMap[type]);
    try {
      const formData = new FormData();
      formData.append("type", type);
      for (const f of files) {
        formData.append("files", f, f.name);
      }

      const res = await fetch("/api/testing/minutes/upload", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (res.ok && json.status === "success") {
        showToast(json.message || "Nạp dữ liệu thành công!", "success");
        await refreshAll();
      } else {
        showToast(json.message || "Lỗi khi xử lý tệp tải lên.", "error");
      }
    } catch (err: any) {
      showToast(err?.message || "Lỗi kết nối khi tải tệp lên.", "error");
    } finally {
      if (inputEl) inputEl.value = "";
      setLoadingMsg(null);
    }
  };

  // Thêm / Xóa Đơn vị Đào tạo hoặc Sân thi
  const handleAddCatalogItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatalogName.trim()) return;
    setSavingCatalog(true);
    try {
      const res = await addTestingCatalogItemAction({
        catalogType: catalogTab,
        name: newCatalogName.trim(),
        shortName: newCatalogShort.trim() || undefined,
      });
      if (res.status === "success") {
        if (res.donViItems) setDonViItems(res.donViItems);
        if (res.sanThiItems) setSanThiItems(res.sanThiItems);
        if (catalogTab === "DON_VI") setDonVi(newCatalogName.trim());
        else setTtSh(newCatalogName.trim());
        setNewCatalogName("");
        setNewCatalogShort("");
        showToast(res.message, "success");
      } else {
        showToast(res.message, "error");
      }
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleDeleteCatalogItem = async (id: number) => {
    setSavingCatalog(true);
    try {
      const res = await deleteTestingCatalogItemAction(id);
      if (res.status === "success") {
        if (res.donViItems) setDonViItems(res.donViItems);
        if (res.sanThiItems) setSanThiItems(res.sanThiItems);
        showToast(res.message, "info");
      } else {
        showToast(res.message, "error");
      }
    } finally {
      setSavingCatalog(false);
    }
  };

  // Xuất Danh sách dự thi chuẩn (Đã bỏ Xuất Bảng Điểm!)
  const handleExportExamList = async () => {
    setLoadingMsg("Đang xuất Danh sách dự thi Sát hạch & lưu vào Kho hậu kiểm...");
    try {
      const res = await fetch("/api/testing/minutes/export-excel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examDate: selectedExamDate,
          donVi,
          ttSh,
          subsystem,
          selectedCccds: Array.from(selectedCccds),
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        showToast(
          errJson.message || "Không thể xuất danh sách dự thi.",
          "error"
        );
        return;
      }
      const rawName = res.headers.get("X-Export-Filename");
      const fileName = rawName
        ? decodeURIComponent(rawName)
        : "Danh_Sach_Thi_Sat_Hach.xlsx";
      const count = res.headers.get("X-Export-Count") || "";
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      showToast(
        `Đã xuất & lưu trữ Danh sách dự thi (${count} học viên)!`,
        "success"
      );
      await loadArchives({
        examDate: archiveOnlySelectedDate ? selectedExamDate : "",
      });
      const st = await fetchTestingMinutesStatusAction();
      if (st.status === "success") setStatusData(st);
    } catch (err: any) {
      showToast(err?.message || "Lỗi kết nối khi xuất danh sách.", "error");
    } finally {
      setLoadingMsg(null);
    }
  };

  // Kết xuất Biên bản / Thẻ dự thi / In Tất cả / In Lẻ
  const handleTriggerPrint = async (params: {
    printType: TestingPrintType;
    isTestPrint?: boolean;
    overrideTestId?: string;
  }) => {
    const effectiveTestId =
      params.overrideTestId !== undefined
        ? params.overrideTestId.trim()
        : params.isTestPrint
        ? testIdInput.trim()
        : "";

    if (params.isTestPrint && !effectiveTestId && selectedCccds.size === 0) {
      showToast(
        "Vui lòng nhập STT / SBD / CCCD vào ô In lẻ hoặc tick chọn học viên trên bảng.",
        "info"
      );
      return;
    }

    setLoadingMsg(
      effectiveTestId
        ? `Đang kết xuất & lưu trữ hồ sơ In lẻ (${effectiveTestId})...`
        : params.printType === "docs"
        ? "Đang tạo Biên bản Sát hạch 2 mặt (Ảnh 3x4 + VietQR) & lưu trữ..."
        : params.printType === "cards"
        ? "Đang dàn trang Thẻ dự sát hạch PDF A4 (10 thẻ/tờ) & lưu trữ..."
        : "Đang kết xuất trọn bộ Biên bản Word + Thẻ dự thi PDF & lưu trữ..."
    );

    try {
      const res = await fetch("/api/testing/minutes/print", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          printType: params.printType,
          isTestPrint: Boolean(params.isTestPrint),
          testIdFilter: effectiveTestId,
          examDate: selectedExamDate,
          config: {
            day: day.trim(),
            month: month.trim(),
            don_vi: donVi,
            tt_sh: ttSh,
            stt_by_order: sttByOrder ? "true" : "false",
            card_color: cardColor,
            print_sort: printSort,
            subsystem,
            selected_cccds: effectiveTestId ? [] : Array.from(selectedCccds),
          },
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        showToast(
          errJson.message || "Không thể kết xuất hồ sơ sát hạch.",
          "error"
        );
        return;
      }

      const rawFilename = res.headers.get("X-Print-Filename");
      const fileName = rawFilename
        ? decodeURIComponent(rawFilename)
        : "HoSo_SatHach.zip";
      const msgText =
        decodeBase64Utf8(res.headers.get("X-Print-Message-B64")) ||
        "Đã tạo và lưu trữ hồ sơ sát hạch!";
      const summaryText = decodeBase64Utf8(
        res.headers.get("X-Print-Summary-B64")
      );

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      showToast(msgText, "success");
      if (summaryText) setSummaryModalText(summaryText);

      await loadArchives({
        examDate: archiveOnlySelectedDate ? selectedExamDate : "",
      });
      const st = await fetchTestingMinutesStatusAction();
      if (st.status === "success") setStatusData(st);
    } catch (err: any) {
      showToast("Lỗi hệ thống: " + (err?.message || err), "error");
    } finally {
      setLoadingMsg(null);
    }
  };

  // Kiểm tra dữ liệu & Gộp CCCD
  const runCheckExamData = useCallback(
    async (keepLoading = false) => {
      if (!selectedExamDate) {
        showToast("Vui lòng chọn Ngày thi để kiểm tra dữ liệu.", "info");
        return;
      }
      if (!keepLoading) {
        setLoadingMsg("Đang đối chiếu SBD, Mã VietQR, Giáo viên & CCCD lệch số...");
      }
      try {
        const res = await checkTestingExamDataAction(
          selectedExamDate,
          subsystem
        );
        if (res.status === "success") {
          setCheckResult(res);
          const initTargets: Record<string, string> = {};
          for (const cand of res.short_cccd_candidates || []) {
            initTargets[cand.source_cccd] = cand.suggested_target_cccd || "";
          }
          setCandidateTargets(initTargets);
          setCheckModalOpen(true);
        } else {
          showToast(res.message || "Không thể kiểm tra dữ liệu.", "error");
        }
      } finally {
        if (!keepLoading) setLoadingMsg(null);
      }
    },
    [selectedExamDate, showToast, subsystem]
  );

  const handleMergeShortCccd = async (
    sourceCccd: string,
    targetCccd: string
  ) => {
    if (!sourceCccd || !targetCccd) {
      showToast("Vui lòng chọn học viên đích để kết hợp.", "error");
      return;
    }
    setLoadingMsg("Đang kết hợp Mã QR & Giáo viên vào học viên chuẩn...");
    try {
      const res = await mergeTestingShortCccdAction(sourceCccd, targetCccd);
      if (res.status === "success") {
        showToast(res.message, "success");
        setManualSourceCccd("");
        await runCheckExamData(true);
        await refreshAll();
      } else {
        showToast(res.message, "error");
      }
    } finally {
      setLoadingMsg(null);
    }
  };

  const handleDeleteSourceFile = async (fname: string) => {
    setLoadingMsg(`Đang xóa hồ sơ gốc ${fname}...`);
    try {
      const res = await deleteTestingSourceFileAction(fname);
      if (res.status === "success") {
        showToast(res.message, "info");
        await refreshAll();
      } else {
        showToast(res.message, "error");
      }
    } finally {
      setLoadingMsg(null);
    }
  };

  const handleDeleteArchive = async (id: number) => {
    setLoadingMsg("Đang xóa bản lưu trữ...");
    try {
      const res = await deleteTestingArchiveAction(id);
      if (res.status === "success") {
        showToast(res.message, "info");
        await loadArchives({
          examDate: archiveOnlySelectedDate ? selectedExamDate : "",
        });
        const st = await fetchTestingMinutesStatusAction();
        if (st.status === "success") setStatusData(st);
      } else {
        showToast(res.message, "error");
      }
    } finally {
      setLoadingMsg(null);
    }
  };

  const checkReportText = useMemo(() => {
    if (!checkResult || checkResult.status !== "success") return "";
    const headerDate = checkResult.exam_date || selectedExamDate;
    const headerSchool = checkResult.school_filter
      ? ` (${checkResult.school_filter})`
      : " (Tất cả đơn vị)";
    let msg = `THỐNG KÊ NGÀY THI: ${headerDate}${headerSchool}\n\n`;

    if (
      checkResult.school_breakdown &&
      checkResult.school_breakdown.length > 1
    ) {
      msg +=
        `[PHÂN BỔ THEO ĐƠN VỊ TRONG NGÀY ${headerDate}]:\n` +
        checkResult.school_breakdown.join("\n") +
        `\n\n`;
    }
    const total = checkResult.total ?? 0;
    const sbdC = checkResult.sbd_count ?? 0;
    const qrC = checkResult.qr_count ?? 0;
    const gvC = checkResult.gv_count ?? 0;

    msg +=
      `• Tổng số học viên: ${total}\n` +
      `• Đã có SBD: ${sbdC} / ${total}\n` +
      `• Đã đủ mã VietQR theo NĐSH: ${qrC} / ${total}\n` +
      `   - Có QR Cấp GPLX (115k): ${checkResult.qr_gplx_count ?? 0}\n` +
      `   - Có QR Thi Hình: ${checkResult.qr_hinh_count ?? 0}\n` +
      ((checkResult.qr_duong_count ?? 0) > 0
        ? `   - Có QR Thi Đường (80k): ${checkResult.qr_duong_count}\n`
        : "") +
      `• Đã có Giáo Viên: ${gvC} / ${total}\n\n`;

    if (total > 0 && total === sbdC && total === qrC && total === gvC) {
      msg += "=> DỮ LIỆU ĐÃ ĐẦY ĐỦ 100%, SẴN SÀNG KẾT XUẤT & IN!";
    } else {
      msg += "=> CÁC MỤC CẦN BỔ SUNG / KIỂM TRA:\n";
      if (checkResult.missing_qr?.length) {
        msg +=
          `\n[THIẾU MÃ QR (${checkResult.missing_qr.length} HV)]:\n` +
          checkResult.missing_qr.slice(0, 25).join("\n") +
          (checkResult.missing_qr.length > 25 ? "\n..." : "") +
          "\n";
      }
      if (checkResult.missing_gv?.length) {
        msg +=
          `\n[THIẾU GIÁO VIÊN (${checkResult.missing_gv.length} HV)]:\n` +
          checkResult.missing_gv.slice(0, 25).join("\n") +
          (checkResult.missing_gv.length > 25 ? "\n..." : "") +
          "\n";
      }
      if (checkResult.missing_sbd?.length) {
        msg +=
          `\n[THIẾU SBD (${checkResult.missing_sbd.length} HV)]:\n` +
          checkResult.missing_sbd.slice(0, 25).join("\n") +
          (checkResult.missing_sbd.length > 25 ? "\n..." : "") +
          "\n";
      }
    }
    return msg;
  }, [checkResult, selectedExamDate]);

  const unmatchedList = checkResult?.unmatched_students || [];
  const shortCandidates = checkResult?.short_cccd_candidates || [];
  const dropdownPool = useMemo(() => {
    const m = unmatchedList.filter((u) => u.missing_qr);
    return m.length > 0 ? m : unmatchedList;
  }, [unmatchedList]);

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Hidden File Inputs */}
      <input
        ref={baseInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) =>
          handleUploadFiles("base", e.target.files, baseInputRef.current)
        }
      />
      <input
        ref={sbdInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) =>
          handleUploadFiles("sbd", e.target.files, sbdInputRef.current)
        }
      />
      <input
        ref={xmlInputRef}
        type="file"
        accept=".xml,.xlsx,.xls"
        multiple
        className="hidden"
        onChange={(e) =>
          handleUploadFiles("xml", e.target.files, xmlInputRef.current)
        }
      />
      <input
        ref={mau06InputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) =>
          handleUploadFiles("hphuong", e.target.files, mau06InputRef.current)
        }
      />
      <input
        ref={gvInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) =>
          handleUploadFiles("gv", e.target.files, gvInputRef.current)
        }
      />
      <input
        ref={qrFolderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) =>
          handleUploadFiles(
            "qr_folder",
            e.target.files,
            qrFolderInputRef.current
          )
        }
      />
      <input
        ref={qrFilesInputRef}
        type="file"
        accept=".docx,.zip"
        multiple
        className="hidden"
        onChange={(e) =>
          handleUploadFiles(
            "qr_folder",
            e.target.files,
            qrFilesInputRef.current
          )
        }
      />

      {/* Loading Overlay */}
      {loadingMsg && (
        <div className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 shadow-xl rounded-xl px-6 py-5 flex items-center gap-3.5 max-w-md">
            <Loader2 className="w-6 h-6 text-indigo-600 animate-spin shrink-0" />
            <div>
              <p className="text-sm font-extrabold text-slate-900">
                {loadingMsg}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Dữ liệu đang được xử lý và tự động lưu trữ hậu kiểm.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-white font-semibold text-xs sm:text-sm flex items-center gap-2.5 ${
            toast.type === "success"
              ? "bg-emerald-600"
              : toast.type === "error"
              ? "bg-rose-600"
              : "bg-indigo-600"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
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

      {/* MAIN WORKSPACE CARD (Đồng bộ 100% chuẩn thiết kế hệ thống web) */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        {/* TOP HEADER */}
        <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200/80 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
                <Printer className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                  Biên Bản, Thẻ Dự Thi &amp; Mã VietQR Sát Hạch
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kết xuất Biên bản Word 2 mặt (Ảnh 3x4 + VietQR), Thẻ dự thi PDF
                  A4, tra cứu nhanh Mã QR học viên và lưu trữ hậu kiểm toàn bộ kỳ
                  thi.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openQrQuickModal()}
                className="h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Xem nhanh Mã QR học viên</span>
              </button>

              <button
                type="button"
                onClick={() => setCatalogModalOpen(true)}
                className="h-9 px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                title="Thêm hoặc quản lý Đơn vị Đào tạo và Sân thi / Trung tâm Sát hạch"
              >
                <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                <span>Đơn vị &amp; Sân thi</span>
              </button>

              <button
                type="button"
                onClick={() => runCheckExamData(false)}
                className="h-9 px-3 rounded-lg bg-white border border-amber-200 hover:bg-amber-50 text-amber-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                title="Kiểm tra thiếu SBD/QR/GV và gộp CCCD thiếu số"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-amber-600" />
                <span>Kiểm tra &amp; Gộp CCCD</span>
              </button>

              <button
                type="button"
                onClick={refreshAll}
                disabled={loadingStudents}
                className="h-9 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    loadingStudents ? "animate-spin" : ""
                  }`}
                />
                <span>Làm mới</span>
              </button>
            </div>
          </div>

          {/* TABS & PHÂN HỆ SWITCHER */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-200/75">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/75 text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveMainTab("workspace")}
                className={`px-3 py-1.5 rounded-md cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                  activeMainTab === "workspace"
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-700 hover:text-slate-900"
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Danh sách thi &amp; Kết xuất ({students.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveMainTab("uploads")}
                className={`px-3 py-1.5 rounded-md cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                  activeMainTab === "uploads"
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-700 hover:text-slate-900"
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  Nạp dữ liệu &amp; Quét QR ({statusData.source_files.length} HS
                  gốc)
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveMainTab("archives");
                  loadArchives({
                    examDate: archiveOnlySelectedDate ? selectedExamDate : "",
                  });
                }}
                className={`px-3 py-1.5 rounded-md cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                  activeMainTab === "archives"
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-700 hover:text-slate-900"
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>
                  Kho Lưu Trữ Kiểm Tra Lại ({statusData.archive_count})
                </span>
              </button>
            </div>

            {/* Bộ lọc Phân hệ */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/75 text-xs font-bold">
              <button
                type="button"
                onClick={() => handleSubsystemChange("ALL")}
                className={`px-2.5 py-1.5 rounded-md cursor-pointer transition-all ${
                  subsystem === "ALL"
                    ? "bg-slate-800 text-white shadow-2xs"
                    : "text-slate-700 hover:text-slate-900"
                }`}
              >
                Tất cả hạng
              </button>
              <button
                type="button"
                onClick={() => handleSubsystemChange("MOTO")}
                className={`px-2.5 py-1.5 rounded-md cursor-pointer transition-all inline-flex items-center gap-1 ${
                  subsystem === "MOTO"
                    ? "bg-blue-600 text-white shadow-2xs"
                    : "text-slate-700 hover:text-slate-900"
                }`}
              >
                <Bike className="w-3.5 h-3.5" />
                <span>Mô tô (A1/A)</span>
              </button>
              <button
                type="button"
                onClick={() => handleSubsystemChange("OTO")}
                className={`px-2.5 py-1.5 rounded-md cursor-pointer transition-all inline-flex items-center gap-1 ${
                  subsystem === "OTO"
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-700 hover:text-slate-900"
                }`}
              >
                <Car className="w-3.5 h-3.5" />
                <span>Ô tô (B/C1)</span>
              </button>
            </div>
          </div>
        </div>

        {/* ============================================================
            TAB 1: DANH SÁCH DỰ THI, CẤU HÌNH IN & XEM NHANH MÃ QR
        ============================================================ */}
        {activeMainTab === "workspace" && (
          <div>
            {/* THANH CẤU HÌNH KỲ THI, ĐƠN VỊ, SÂN THI & TÙY CHỌN IN */}
            <div className="p-4 bg-white border-b border-slate-200/80 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                {/* Ngày thi */}
                <div className="md:col-span-4">
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                    Kỳ Sát hạch / Ngày thi
                  </label>
                  <select
                    value={selectedExamDate}
                    onChange={(e) => applyExamDateSelection(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50/40 text-xs font-bold text-slate-900 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">-- Chọn kỳ sát hạch --</option>
                    {visibleDateOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Đơn vị Đào tạo (+ nút thêm nhanh) */}
                <div className="md:col-span-3">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-500 uppercase">
                      Đơn vị Đào tạo
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setCatalogTab("DON_VI");
                        setCatalogModalOpen(true);
                      }}
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Thêm đơn vị
                    </button>
                  </div>
                  <select
                    value={donVi}
                    onChange={(e) => handleDonViChange(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
                  >
                    {donViItems.map((dv) => (
                      <option key={dv.id} value={dv.name}>
                        {dv.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Sân thi / Trung tâm Sát hạch (+ nút thêm nhanh) */}
                <div className="md:col-span-3">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-500 uppercase">
                      Sân thi / Trung tâm Sát hạch
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setCatalogTab("SAN_THI");
                        setCatalogModalOpen(true);
                      }}
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Thêm sân thi
                    </button>
                  </div>
                  <select
                    value={ttSh}
                    onChange={(e) => setTtSh(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
                  >
                    {sanThiItems.map((st) => (
                      <option key={st.id} value={st.name}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Ngày / Tháng in trên Biên bản */}
                <div className="md:col-span-2 grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                      Ngày in
                    </label>
                    <input
                      type="text"
                      value={day}
                      onChange={(e) => setDay(e.target.value)}
                      placeholder="DD"
                      className="w-full h-9 px-2 text-center rounded-lg border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                      Tháng in
                    </label>
                    <input
                      type="text"
                      value={month}
                      onChange={(e) => setMonth(e.target.value)}
                      placeholder="MM"
                      className="w-full h-9 px-2 text-center rounded-lg border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Dòng cấu hình Thẻ thi + Nút Kết xuất chính */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={cardColor}
                    onChange={(e) =>
                      setCardColor(e.target.value as TestingCardColor)
                    }
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700"
                    title="Màu nền tiêu đề Thẻ dự sát hạch"
                  >
                    <option value="white">Tiêu đề thẻ: Không màu</option>
                    <option value="blue">Tiêu đề thẻ: Màu xanh</option>
                  </select>

                  <select
                    value={printSort}
                    onChange={(e) =>
                      setPrintSort(e.target.value as TestingPrintSort)
                    }
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700"
                    title="Cách chia file PDF Thẻ dự thi"
                  >
                    <option value="gv">Chia thẻ: Theo từng Giáo viên</option>
                    <option value="mau6">Chia thẻ: Gộp chung Mẫu 06</option>
                  </select>

                  <label className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={sttByOrder}
                      onChange={(e) => setSttByOrder(e.target.checked)}
                      className="w-3.5 h-3.5 rounded text-indigo-600"
                    />
                    <span>STT theo thứ tự Hồ sơ gốc</span>
                  </label>

                  {/* Ô In lẻ nhanh */}
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={testIdInput}
                      onChange={(e) => setTestIdInput(e.target.value)}
                      placeholder="In lẻ: STT / SBD / CCCD"
                      className="h-8 w-40 px-2.5 rounded-lg border border-slate-200 text-xs font-medium focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleTriggerPrint({
                          printType: "both",
                          isTestPrint: true,
                        })
                      }
                      className="h-8 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>In lẻ</span>
                    </button>
                  </div>
                </div>

                {/* CÁC NÚT KẾT XUẤT CHÍNH (Đã bỏ Xuất Bảng Điểm, sửa chuẩn Xuất Danh Sách Thi) */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleTriggerPrint({
                        printType: "docs",
                        isTestPrint: false,
                      })
                    }
                    className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      Tạo Biên Bản
                      {selectedCccds.size > 0
                        ? ` (${selectedCccds.size})`
                        : ""}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleTriggerPrint({
                        printType: "cards",
                        isTestPrint: false,
                      })
                    }
                    className="h-9 px-3.5 rounded-lg bg-white hover:bg-indigo-50 border border-indigo-600 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <IdCard className="w-3.5 h-3.5" />
                    <span>
                      Tạo Thẻ Thi
                      {selectedCccds.size > 0
                        ? ` (${selectedCccds.size})`
                        : ""}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleTriggerPrint({
                        printType: "both",
                        isTestPrint: false,
                      })
                    }
                    className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      In Tất Cả
                      {selectedCccds.size > 0
                        ? ` (${selectedCccds.size})`
                        : ""}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportExamList}
                    className="h-9 px-3.5 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-300 text-teal-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    title="Xuất file Excel Danh sách dự thi chuẩn theo đúng Kỳ thi / Đơn vị / Phân hệ đang chọn và tự động lưu trữ"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700" />
                    <span>
                      Xuất Danh Sách Thi
                      {selectedCccds.size > 0
                        ? ` (${selectedCccds.size})`
                        : ""}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* THANH THỐNG KÊ KPI & TÌM KIẾM NHANH TRONG BẢNG */}
            <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setQuickFilter("ALL");
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-bold border cursor-pointer ${
                    quickFilter === "ALL"
                      ? "bg-slate-800 text-white border-slate-800"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Tổng: {kpiStats.total} HV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickFilter(
                      quickFilter === "MISSING_SBD" ? "ALL" : "MISSING_SBD"
                    );
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold border cursor-pointer ${
                    quickFilter === "MISSING_SBD"
                      ? "bg-amber-600 text-white border-amber-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  SBD: {kpiStats.hasSbd}/{kpiStats.total}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickFilter(
                      quickFilter === "MISSING_QR" ? "ALL" : "MISSING_QR"
                    );
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold border cursor-pointer ${
                    quickFilter === "MISSING_QR"
                      ? "bg-rose-600 text-white border-rose-600"
                      : kpiStats.qrOk === kpiStats.total && kpiStats.total > 0
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  Đủ VietQR: {kpiStats.qrOk}/{kpiStats.total}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickFilter(
                      quickFilter === "MISSING_GV" ? "ALL" : "MISSING_GV"
                    );
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold border cursor-pointer ${
                    quickFilter === "MISSING_GV"
                      ? "bg-purple-600 text-white border-purple-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Có GV: {kpiStats.hasGv}/{kpiStats.total}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickFilter(
                      quickFilter === "MISSING_PHOTO" ? "ALL" : "MISSING_PHOTO"
                    );
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold border cursor-pointer ${
                    quickFilter === "MISSING_PHOTO"
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Ảnh 3x4: {kpiStats.hasPhoto}/{kpiStats.total}
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => {
                    setStudentSearch(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Lọc tên, CCCD, SBD, Giáo viên..."
                  className="w-full h-8 pl-8 pr-7 bg-white border border-slate-200 rounded-lg text-xs font-medium focus:outline-none focus:border-indigo-500"
                />
                {studentSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setStudentSearch("");
                      setCurrentPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* BẢNG DANH SÁCH HỌC VIÊN & XEM NHANH MÃ QR */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/90 border-b border-slate-200 text-[11px] font-extrabold text-slate-600 uppercase">
                    <th className="py-2.5 px-3 w-9 text-center">
                      <input
                        type="checkbox"
                        checked={
                          filteredStudents.length > 0 &&
                          filteredStudents.every((s) =>
                            selectedCccds.has(s.cccd)
                          )
                        }
                        onChange={toggleSelectAllVisible}
                        className="w-3.5 h-3.5 rounded text-indigo-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-2.5 w-16 text-center">STT / SBD</th>
                    <th className="py-2.5 px-2.5 w-14 text-center">Ảnh</th>
                    <th className="py-2.5 px-3">Học viên / CCCD</th>
                    <th className="py-2.5 px-3">Hạng &amp; Nội dung SH</th>
                    <th className="py-2.5 px-3">Giáo viên &amp; Đơn vị</th>
                    <th className="py-2.5 px-3">Mã VietQR Lệ phí</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedStudents.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-12 text-center text-slate-500"
                      >
                        {loadingStudents
                          ? "Đang tải danh sách học viên kỳ sát hạch..."
                          : "Không có học viên nào khớp với bộ lọc hiện tại."}
                      </td>
                    </tr>
                  ) : (
                    pagedStudents.map((stu, idx) => {
                      const checked = selectedCccds.has(stu.cccd);
                      const rowNum =
                        stu.stt || String((currentPage - 1) * PAGE_SIZE + idx + 1);
                      return (
                        <tr
                          key={stu.cccd}
                          className={`hover:bg-indigo-50/35 transition-colors ${
                            checked ? "bg-indigo-50/50" : ""
                          }`}
                        >
                          <td className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectOne(stu.cccd)}
                              className="w-3.5 h-3.5 rounded text-indigo-600 cursor-pointer"
                            />
                          </td>

                          <td className="py-2 px-2.5 text-center">
                            <div className="font-bold text-slate-700">
                              #{rowNum}
                            </div>
                            {stu.sbd ? (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-extrabold text-[11px]">
                                SBD {stu.sbd}
                              </span>
                            ) : (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold">
                                Chưa SBD
                              </span>
                            )}
                          </td>

                          <td className="py-2 px-2.5 text-center">
                            {stu.hasPortrait ? (
                              <img
                                src={`/api/testing/minutes/portrait?cccd=${encodeURIComponent(
                                  stu.cccd
                                )}`}
                                alt={stu.name}
                                loading="lazy"
                                className="w-9 h-12 object-cover rounded border border-slate-200 mx-auto bg-slate-100"
                              />
                            ) : (
                              <div className="w-9 h-12 rounded border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center mx-auto text-slate-400">
                                <User className="w-4 h-4" />
                              </div>
                            )}
                          </td>

                          <td className="py-2 px-3">
                            <div className="font-extrabold text-slate-900 text-xs">
                              {stu.name || "(Chưa có họ tên)"}
                            </div>
                            <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                              CCCD: {stu.cccd}
                            </div>
                            {stu.dob && (
                              <div className="text-[11px] text-slate-400">
                                NS: {stu.dob}
                              </div>
                            )}
                          </td>

                          <td className="py-2 px-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded font-extrabold text-[11px] border ${
                                  stu.isMoto
                                    ? "bg-blue-50 text-blue-700 border-blue-200"
                                    : "bg-indigo-50 text-indigo-700 border-indigo-200"
                                }`}
                              >
                                Hạng {stu.hang || "?"}
                              </span>
                              {stu.ndsh && (
                                <span className="text-[11px] font-semibold text-slate-700">
                                  {stu.ndsh}
                                </span>
                              )}
                            </div>
                            {(stu.pet || stu.ghep) && (
                              <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                                PET: {stu.pet || stu.ghep}
                              </div>
                            )}
                          </td>

                          <td className="py-2 px-3">
                            <div className="font-semibold text-slate-800">
                              {stu.gv || (
                                <span className="text-slate-400 italic">
                                  Chưa gán GV
                                </span>
                              )}
                            </div>
                            {stu.shortSchool && (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {stu.shortSchool}
                              </div>
                            )}
                          </td>

                          <td className="py-2 px-3">
                            {stu.qrItems.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => openQrQuickModal(stu)}
                                className="flex flex-wrap items-center gap-1 text-left cursor-pointer group"
                                title="Bấm để xem nhanh hình ảnh Mã VietQR của học viên này"
                              >
                                {stu.qrItems
                                  .filter(
                                    (q) =>
                                      q.isRequiredByNdsh || !q.isDerived
                                  )
                                  .map((q) => (
                                    <span
                                      key={q.key}
                                      className={`px-1.5 py-0.5 rounded text-[10.5px] font-bold border transition-colors ${
                                        q.isDerived
                                          ? "bg-sky-50 text-sky-700 border-sky-200 group-hover:bg-sky-100"
                                          : "bg-emerald-50 text-emerald-800 border-emerald-200 group-hover:bg-emerald-100"
                                      }`}
                                    >
                                      {q.key === "hinh"
                                        ? "Hình"
                                        : q.key === "duong"
                                        ? "Đường"
                                        : q.key === "gplx"
                                        ? "GPLX"
                                        : "LT"}{" "}
                                      {Math.round(q.amount / 1000)}k
                                    </span>
                                  ))}
                              </button>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                                Chưa có mã QR
                              </span>
                            )}
                          </td>

                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openQrQuickModal(stu)}
                                className="h-7 px-2.5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <QrCode className="w-3 h-3" />
                                <span>Xem QR</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleTriggerPrint({
                                    printType: "both",
                                    isTestPrint: true,
                                    overrideTestId: stu.cccd,
                                  })
                                }
                                className="h-7 px-2.5 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                title="In lẻ Biên bản & Thẻ dự thi của học viên này"
                              >
                                <Printer className="w-3 h-3" />
                                <span>In lẻ</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* PHÂN TRANG */}
            {totalPages > 1 && (
              <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-200/80 flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">
                  Hiển thị {(currentPage - 1) * PAGE_SIZE + 1}–
                  {Math.min(currentPage * PAGE_SIZE, filteredStudents.length)}{" "}
                  trong tổng số <b>{filteredStudents.length}</b> học viên
                </span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="h-7 px-2.5 rounded border border-slate-200 bg-white text-slate-700 font-bold disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Trước
                  </button>
                  <span className="px-2 font-bold text-slate-700">
                    Trang {currentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="h-7 px-2.5 rounded border border-slate-200 bg-white text-slate-700 font-bold disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                  >
                    Sau <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================
            TAB 2: NẠP DỮ LIỆU EXCEL / XML & QUÉT MÃ QR WORD
        ============================================================ */}
        {activeMainTab === "uploads" && (
          <div className="p-4 sm:p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {/* 1. Danh Sách Gốc */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-indigo-300 transition-colors flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-2">
                    <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900">
                      1. Danh Sách Gốc (.xlsx)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed mb-4">
                    Nạp danh sách học viên cơ bản (CCCD, Họ tên, Ngày sinh, Hạng,
                    Ngày thi, Đơn vị). Tự động lưu bản gốc để hậu kiểm.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => baseInputRef.current?.click()}
                  className="w-full h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Chọn file Danh Sách Gốc
                </button>
              </div>

              {/* 2. Cập nhật SBD */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-indigo-300 transition-colors flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-2">
                    <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                      <ListOrdered className="w-4 h-4" />
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900">
                      2. Cập nhật SBD &amp; PET
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed mb-4">
                    Bổ sung Số Báo Danh, Ngày thi, Nội dung SH, Giáo viên và Số
                    GPLX PET miễn Lý thuyết Mô tô.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => sbdInputRef.current?.click()}
                  className="w-full h-9 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Chọn file SBD
                </button>
              </div>

              {/* 3. Hồ Sơ Gốc XML / Excel */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-emerald-300 transition-colors flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-2">
                    <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <FileCode2 className="w-4 h-4" />
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900">
                      3. Hồ Sơ Gốc (XML / Excel có ảnh)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed mb-4">
                    Nạp file XML BC1/BC2 hoặc Excel nhúng ảnh cột V. Trích xuất
                    ảnh 3x4 &amp; lưu vĩnh viễn vào CSDL (không xóa các kỳ cũ).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => xmlInputRef.current?.click()}
                  className="w-full h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Chọn XML / Excel Hồ Sơ Gốc
                </button>
              </div>

              {/* 4. Mẫu 06 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-cyan-300 transition-colors flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-2">
                    <div className="w-9 h-9 rounded-lg bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0">
                      <Table2 className="w-4 h-4" />
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900">
                      4. Mẫu 06 (Danh Sách Sát Hạch)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed mb-4">
                    Cập nhật STT chuẩn Mẫu 06, Nội dung SH và Ngày Đạt để tự điền
                    HỌC VIÊN ĐẬU LUẬT / ĐẬU HÌNH.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => mau06InputRef.current?.click()}
                  className="w-full h-9 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Chọn file Mẫu 06
                </button>
              </div>

              {/* 5. Danh Sách Giáo Viên */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white hover:border-purple-300 transition-colors flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-2">
                    <div className="w-9 h-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" />
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900">
                      5. Danh Sách Giáo Viên
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed mb-4">
                    Ánh xạ CCCD học viên với Giáo viên phụ trách để gom nhóm file
                    PDF Thẻ dự sát hạch theo từng Giáo viên.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => gvInputRef.current?.click()}
                  className="w-full h-9 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Chọn file Giáo Viên
                </button>
              </div>

              {/* 6. Quét Mã VietQR từ File Word */}
              <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/35 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-2">
                    <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                      <QrCode className="w-4 h-4" />
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900">
                      6. Quét Mã VietQR (File Word)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">
                    Tự động giải mã toàn bộ file Word (<code>.docx</code>) và
                    phân loại theo số tiền: 60k/100k (LT), 70k/350k (Hình), 80k
                    (Đường), 115k (GPLX).
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => qrFolderInputRef.current?.click()}
                    className="h-9 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" /> Thư mục QR
                  </button>
                  <button
                    type="button"
                    onClick={() => qrFilesInputRef.current?.click()}
                    className="h-9 px-2 rounded-lg bg-white hover:bg-slate-50 border border-indigo-200 text-indigo-700 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" /> File .docx/.zip
                  </button>
                </div>
              </div>
            </div>

            {/* BẢNG HỒ SƠ GỐC ĐANG LƯU TRONG CSDL */}
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="text-xs font-extrabold text-slate-800">
                  Hồ Sơ Gốc XML / Excel Đã Lưu Trong CSDL (
                  {statusData.source_file_details?.length || 0} tệp •{" "}
                  {statusData.portrait_count.toLocaleString("vi-VN")} ảnh chân
                  dung 3x4)
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-100/75 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                      <th className="py-2 px-3">Tên tệp Hồ Sơ Gốc</th>
                      <th className="py-2 px-3">Kỳ sát hạch khớp</th>
                      <th className="py-2 px-3 text-center">Số hồ sơ</th>
                      <th className="py-2 px-3">Thời gian nạp</th>
                      <th className="py-2 px-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {!statusData.source_file_details ||
                    statusData.source_file_details.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-6 text-center text-slate-400"
                        >
                          Chưa có tệp Hồ Sơ Gốc nào được nạp.
                        </td>
                      </tr>
                    ) : (
                      statusData.source_file_details.map((sf) => (
                        <tr key={sf.fileName} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-bold text-slate-800">
                            {sf.fileName}
                          </td>
                          <td className="py-2 px-3 text-slate-600 font-semibold">
                            {sf.examDatesCsv || "Tất cả kỳ"}
                          </td>
                          <td className="py-2 px-3 text-center font-bold text-indigo-700">
                            {sf.studentCount} HV
                          </td>
                          <td className="py-2 px-3 text-slate-500">
                            {new Date(sf.uploadedAt).toLocaleString("vi-VN")}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteSourceFile(sf.fileName)}
                              className="h-7 px-2.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> Xóa
                            </button>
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
            TAB 3: KHO LƯU TRỮ HẬU KIỂM (BIÊN BẢN • THẺ • MÃ QR • DS THI)
        ============================================================ */}
        {activeMainTab === "archives" && (
          <div>
            <div className="p-4 bg-slate-50/60 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={archiveTypeFilter}
                  onChange={(e) => {
                    const v = e.target.value;
                    setArchiveTypeFilter(v);
                    loadArchives({
                      type: v,
                      examDate: archiveOnlySelectedDate ? selectedExamDate : "",
                    });
                  }}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700"
                >
                  <option value="ALL">Tất cả loại hồ sơ đã lưu</option>
                  <option value="BIEN_BAN">Biên bản Sát hạch (.ZIP/.DOCX)</option>
                  <option value="THE_THI">Thẻ dự sát hạch (.ZIP/.PDF)</option>
                  <option value="TRON_BO">Trọn bộ Biên bản + Thẻ</option>
                  <option value="IN_LE">Hồ sơ In lẻ</option>
                  <option value="DANH_SACH_THI">
                    Danh sách dự thi (.XLSX)
                  </option>
                  <option value="FILE_QR_WORD">Bộ File Word Mã VietQR</option>
                  <option value="HO_SO_UPLOAD">File Excel/XML nạp gốc</option>
                </select>

                <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={archiveOnlySelectedDate}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setArchiveOnlySelectedDate(next);
                      loadArchives({
                        examDate: next ? selectedExamDate : "",
                      });
                    }}
                    className="w-3.5 h-3.5 rounded text-indigo-600"
                  />
                  <span>
                    Chỉ hiện kỳ đang chọn (
                    {(selectedExamDate || "").split("|")[0] || "Tất cả"})
                  </span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={archiveSearch}
                    onChange={(e) => setArchiveSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        loadArchives({
                          q: archiveSearch,
                          examDate: archiveOnlySelectedDate
                            ? selectedExamDate
                            : "",
                        });
                      }
                    }}
                    placeholder="Tìm ngày thi, tên tệp, đơn vị..."
                    className="w-full h-9 pl-8 pr-3 bg-white border border-slate-200 rounded-lg text-xs font-medium"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    loadArchives({
                      q: archiveSearch,
                      examDate: archiveOnlySelectedDate
                        ? selectedExamDate
                        : "",
                    })
                  }
                  className="h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  Tìm
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-100/90 border-b border-slate-200 text-[11px] font-extrabold text-slate-600 uppercase">
                    <th className="py-2.5 px-3">Thời gian lưu</th>
                    <th className="py-2.5 px-3">Loại hồ sơ</th>
                    <th className="py-2.5 px-3">Tiêu đề &amp; Tên tệp</th>
                    <th className="py-2.5 px-3">Kỳ thi / Đơn vị / Sân thi</th>
                    <th className="py-2.5 px-3 text-center">Số lượng</th>
                    <th className="py-2.5 px-3 text-right">Thao tác kiểm tra</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {archives.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-12 text-center text-slate-500"
                      >
                        {loadingArchives
                          ? "Đang tải lịch sử lưu trữ hậu kiểm..."
                          : "Chưa có bản lưu nào. Mọi Biên bản, Thẻ dự thi, Danh sách thi và File Mã QR khi tạo/nạp sẽ tự động được lưu tại đây để kiểm tra lại."}
                      </td>
                    </tr>
                  ) : (
                    archives.map((ar) => {
                      const meta = ARCHIVE_TYPE_META[ar.artifactType] || {
                        label: ar.artifactType,
                        badgeClass:
                          "bg-slate-100 text-slate-700 border-slate-200",
                      };
                      return (
                        <tr key={ar.id} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-bold text-slate-800">
                              {new Date(ar.createdAt).toLocaleString("vi-VN")}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Bởi: {ar.createdBy || "Hệ thống"}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-md border font-bold text-[11px] ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="font-extrabold text-slate-900">
                              {ar.title}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                              <span className="font-mono">{ar.fileName}</span>
                              <span>• {formatBytes(ar.fileSize)}</span>
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            {ar.examDate && (
                              <div className="font-bold text-indigo-700">
                                Ngày thi: {ar.examDate}
                              </div>
                            )}
                            {ar.school && (
                              <div className="text-[11px] text-slate-600">
                                {ar.school}
                              </div>
                            )}
                            {ar.ttSh && (
                              <div className="text-[11px] text-slate-400">
                                {ar.ttSh}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-center font-extrabold text-slate-800">
                            {ar.studentCount > 0 ? `${ar.studentCount} HV` : "—"}
                          </td>

                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {ar.summaryReport && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSummaryModalText(ar.summaryReport)
                                  }
                                  className="h-7 px-2.5 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                  title="Xem biên bản đối chiếu số lượng lúc xuất"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>Đối chiếu</span>
                                </button>
                              )}

                              {ar.hasFile && (
                                <a
                                  href={`/api/testing/minutes/archive/${ar.id}`}
                                  className="h-7 px-2.5 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-bold text-[11px] inline-flex items-center gap-1"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Tải lại</span>
                                </a>
                              )}

                              <button
                                type="button"
                                onClick={() => handleDeleteArchive(ar.id)}
                                className="h-7 px-2 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] inline-flex items-center cursor-pointer"
                                title="Xóa bản lưu này"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================
          MODAL 1: XEM NHANH MÃ VIETQR CỦA 1 HỌC VIÊN BẤT KỲ
      ============================================================ */}
      {qrModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <QrCode className="w-5 h-5 text-indigo-400" />
                <div>
                  <h3 className="font-extrabold text-sm sm:text-base">
                    Tra Cứu &amp; Xem Nhanh Mã VietQR Học Viên Sát Hạch
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Tìm bất kỳ học viên nào trong toàn bộ CSDL (
                    {statusData.total_students.toLocaleString("vi-VN")} học
                    viên) để quét trực tiếp hoặc tải mã QR.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="text-white/75 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Ô tìm kiếm toàn cục bất kỳ học viên nào */}
            <div className="p-4 bg-slate-50 border-b border-slate-200">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={globalQrQuery}
                  onChange={(e) => setGlobalQrQuery(e.target.value)}
                  placeholder="Nhập Họ tên, Số CCCD, Số Báo Danh (SBD) hoặc Ngày thi của bất kỳ học viên nào..."
                  className="w-full h-10 pl-9 pr-9 rounded-xl border border-indigo-200 bg-white text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-indigo-500 shadow-2xs"
                  autoFocus
                />
                {searchingGlobalQr && (
                  <Loader2 className="w-4 h-4 text-indigo-600 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                )}
              </div>

              {globalQrQuery.trim() && globalQrResults.length > 0 && (
                <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm">
                  {globalQrResults.map((cand) => (
                    <button
                      key={cand.cccd}
                      type="button"
                      onClick={() => {
                        setQrModalStudent(cand);
                        setGlobalQrQuery("");
                      }}
                      className={`w-full px-3 py-2 text-left text-xs hover:bg-indigo-50 flex flex-wrap items-center justify-between gap-2 cursor-pointer ${
                        qrModalStudent?.cccd === cand.cccd
                          ? "bg-indigo-50/70 font-bold"
                          : ""
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-slate-900">
                          {cand.name || "(Chưa có tên)"}
                        </span>
                        <span className="font-mono text-slate-500">
                          ({cand.cccd})
                        </span>
                        {cand.sbd && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold text-[11px]">
                            SBD {cand.sbd}
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[11px]">
                          Hạng {cand.hang || "?"}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-semibold">
                        Kỳ thi: {cand.examDate || "Chưa gán"} •{" "}
                        {cand.qrItems.length > 0
                          ? `${cand.qrItems.length} mã QR`
                          : "Chưa có QR"}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Nội dung chi tiết học viên & các thẻ mã QR */}
            <div className="p-5 overflow-y-auto flex-1 space-y-5">
              {!qrModalStudent ? (
                <div className="py-12 text-center text-slate-500 text-sm">
                  Hãy gõ tên, số CCCD hoặc SBD ở ô trên để xem nhanh mã VietQR
                  của học viên.
                </div>
              ) : (
                <>
                  {/* Thông tin tóm tắt + Ảnh 3x4 */}
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      {qrModalStudent.hasPortrait ? (
                        <img
                          src={`/api/testing/minutes/portrait?cccd=${encodeURIComponent(
                            qrModalStudent.cccd
                          )}`}
                          alt={qrModalStudent.name}
                          className="w-16 h-20 object-cover rounded-lg border border-slate-300 bg-white shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-20 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-slate-400 shrink-0">
                          <User className="w-6 h-6" />
                        </div>
                      )}
                      <div className="space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-base font-extrabold text-slate-900">
                            {qrModalStudent.name}
                          </h4>
                          <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-extrabold text-xs">
                            Hạng {qrModalStudent.hang || "?"}
                          </span>
                          {qrModalStudent.sbd && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-extrabold text-xs">
                              SBD: {qrModalStudent.sbd}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-600 font-medium">
                          CCCD:{" "}
                          <b className="font-mono text-slate-900">
                            {qrModalStudent.cccd}
                          </b>{" "}
                          • Ngày sinh: <b>{qrModalStudent.dob || "—"}</b> • Ngày
                          thi: <b>{qrModalStudent.examDate || "—"}</b>
                        </div>
                        <div className="text-slate-600">
                          Nội dung SH:{" "}
                          <b className="text-indigo-700">
                            {qrModalStudent.ndsh || "Mặc định"}
                          </b>{" "}
                          {qrModalStudent.gv && (
                            <>
                              • Giáo viên: <b>{qrModalStudent.gv}</b>
                            </>
                          )}{" "}
                          {qrModalStudent.shortSchool && (
                            <>
                              • Đơn vị: <b>{qrModalStudent.shortSchool}</b>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleTriggerPrint({
                          printType: "both",
                          isTestPrint: true,
                          overrideTestId: qrModalStudent.cccd,
                        })
                      }
                      className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>In lẻ Biên bản &amp; Thẻ</span>
                    </button>
                  </div>

                  {/* Danh sách các thẻ VietQR */}
                  {qrModalStudent.qrItems.length === 0 ? (
                    <div className="p-8 rounded-xl border border-rose-200 bg-rose-50/50 text-center space-y-1">
                      <p className="text-sm font-extrabold text-rose-800">
                        Học viên này chưa có dữ liệu Mã VietQR trong hệ thống
                      </p>
                      <p className="text-xs text-rose-600">
                        Vui lòng nạp file Word Mã QR của kỳ thi tại mục{" "}
                        <b>Nạp dữ liệu &amp; Quét QR</b> hoặc kiểm tra mục{" "}
                        <b>Kiểm tra &amp; Gộp CCCD</b> nếu CCCD trong file Word
                        bị gõ thiếu số.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {qrModalStudent.qrItems.map((qr) => {
                        const canvasId = `qr_canvas_${qrModalStudent.cccd}_${qr.key}`;
                        return (
                          <div
                            key={qr.key}
                            className={`rounded-xl border p-4 flex flex-col items-center text-center shadow-2xs ${
                              qr.isRequiredByNdsh
                                ? "border-indigo-200 bg-white"
                                : "border-slate-200 bg-slate-50/60"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2">
                              <span
                                className={`px-2 py-0.5 rounded text-[10.5px] font-extrabold ${
                                  qr.isRequiredByNdsh
                                    ? "bg-indigo-100 text-indigo-800"
                                    : "bg-slate-200 text-slate-600"
                                }`}
                              >
                                {qr.isRequiredByNdsh
                                  ? "In trên Biên bản"
                                  : "Mã dự phòng"}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${
                                  qr.isDerived
                                    ? "bg-sky-100 text-sky-800"
                                    : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {qr.isDerived
                                  ? "Tự nội suy VietQR"
                                  : "QR gốc từ Word"}
                              </span>
                            </div>

                            <h5 className="font-extrabold text-slate-900 text-sm mb-2">
                              {qr.label}
                            </h5>

                            <div className="p-3 bg-white rounded-xl border border-slate-200 mb-2.5">
                              <QRCodeCanvas
                                id={canvasId}
                                value={qr.qrString}
                                size={176}
                                level="M"
                                includeMargin
                              />
                            </div>

                            <div className="text-sm font-extrabold text-emerald-700 mb-3">
                              Số tiền: {qr.amountDisplay}
                            </div>

                            <div className="grid grid-cols-2 gap-2 w-full mt-auto">
                              <button
                                type="button"
                                onClick={() =>
                                  downloadQrCanvasAsPng(
                                    canvasId,
                                    `QR_${qr.key.toUpperCase()}_${
                                      qrModalStudent.sbd || qrModalStudent.cccd
                                    }_${qrModalStudent.name}.png`
                                  )
                                }
                                className="h-8 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3 h-3" /> Tải ảnh QR
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(qr.qrString);
                                  showToast(
                                    `Đã sao chép chuỗi ${qr.label}!`,
                                    "info"
                                  );
                                }}
                                className="h-8 px-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" /> Sao chép mã
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL 2: QUẢN LÝ ĐƠN VỊ ĐÀO TẠO & SÂN THI (TRUNG TÂM SÁT HẠCH)
      ============================================================ */}
      {catalogModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-400" />
                <h3 className="font-extrabold text-sm sm:text-base">
                  Quản Lý Đơn Vị Đào Tạo &amp; Sân Thi Sát Hạch
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCatalogModalOpen(false)}
                className="text-white/75 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setCatalogTab("DON_VI")}
                  className={`py-2 rounded-lg cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                    catalogTab === "DON_VI"
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-slate-700"
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Đơn vị Đào tạo ({donViItems.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCatalogTab("SAN_THI")}
                  className={`py-2 rounded-lg cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                    catalogTab === "SAN_THI"
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-slate-700"
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Sân thi / TTSH ({sanThiItems.length})</span>
                </button>
              </div>

              <form onSubmit={handleAddCatalogItem} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div
                    className={
                      catalogTab === "DON_VI"
                        ? "sm:col-span-7"
                        : "sm:col-span-9"
                    }
                  >
                    <input
                      type="text"
                      value={newCatalogName}
                      onChange={(e) => setNewCatalogName(e.target.value)}
                      placeholder={
                        catalogTab === "DON_VI"
                          ? "Tên đầy đủ (VD: TRUNG TÂM GDNN HOÀ BÌNH)"
                          : "Tên Sân thi / TTSH (VD: TTSH Củ Chi)"
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold focus:outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                  {catalogTab === "DON_VI" && (
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        value={newCatalogShort}
                        onChange={(e) => setNewCatalogShort(e.target.value)}
                        placeholder="Tên ngắn (Hoà Bình)"
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  )}
                  <div
                    className={
                      catalogTab === "DON_VI"
                        ? "sm:col-span-2"
                        : "sm:col-span-3"
                    }
                  >
                    <button
                      type="submit"
                      disabled={savingCatalog}
                      className="w-full h-9 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Thêm
                    </button>
                  </div>
                </div>
              </form>

              <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {(catalogTab === "DON_VI" ? donViItems : sanThiItems).map(
                  (item) => (
                    <div
                      key={item.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          {item.name}
                        </div>
                        {catalogTab === "DON_VI" && (
                          <div className="text-[11px] text-slate-500">
                            In trên Biên bản: <b>{item.shortName}</b>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteCatalogItem(item.id)}
                        disabled={savingCatalog}
                        className="h-7 px-2 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Xóa
                      </button>
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL 3: KIỂM TRA DỮ LIỆU NGÀY THI & KẾT HỢP CCCD LỆCH SỐ
      ============================================================ */}
      {checkModalOpen && checkResult && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-5 py-3.5 bg-indigo-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5" />
                <h3 className="font-extrabold text-sm sm:text-base">
                  Kiểm Tra Dữ Liệu &amp; Gộp CCCD Ngày Thi:{" "}
                  {checkResult.exam_date}
                  {checkResult.school_filter
                    ? ` (${checkResult.school_filter})`
                    : ""}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckModalOpen(false)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {shortCandidates.length > 0 && unmatchedList.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
                  <div>
                    <h4 className="font-extrabold text-amber-900 text-xs sm:text-sm flex items-center gap-1.5">
                      <Link2 className="w-4 h-4 text-amber-600" />
                      PHÁT HIỆN MÃ CCCD BỊ THIẾU SỐ / LỆCH MÃ QR — CHỌN HỌC VIÊN
                      ĐỂ KẾT HỢP
                    </h4>
                    <p className="text-xs text-amber-800 mt-0.5">
                      Các bản ghi dưới đây có CCCD thiếu số trong file Word QR /
                      file GV. Chọn học viên tương ứng và bấm <b>Kết hợp</b>.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {shortCandidates.map((cand) => (
                      <div
                        key={cand.source_cccd}
                        className="bg-white border border-amber-200 rounded-lg p-2.5 flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">
                            {cand.is_short ? "Thiếu số" : "Lệch CCCD"}
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {cand.display_cccd}
                          </span>
                          <span className="font-bold text-indigo-700">
                            {cand.qr_name}
                          </span>
                          {cand.qr_types.length > 0 && (
                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-semibold">
                              QR: {cand.qr_types.join(", ")}
                            </span>
                          )}
                          {cand.gv && (
                            <span className="px-2 py-0.5 bg-purple-100 text-purple-800 rounded font-semibold">
                              GV: {cand.gv}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 w-full md:w-auto">
                          <select
                            value={candidateTargets[cand.source_cccd] || ""}
                            onChange={(e) =>
                              setCandidateTargets((prev) => ({
                                ...prev,
                                [cand.source_cccd]: e.target.value,
                              }))
                            }
                            className="flex-1 md:w-72 h-8 px-2.5 text-xs border border-slate-300 rounded-lg bg-slate-50"
                          >
                            <option value="">-- Chọn học viên đích --</option>
                            {dropdownPool.map((u) => (
                              <option key={u.cccd} value={u.cccd}>
                                {u.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              handleMergeShortCccd(
                                cand.source_cccd,
                                candidateTargets[cand.source_cccd] || ""
                              )
                            }
                            className="h-8 px-3 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" /> Kết hợp
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {unmatchedList.length > 0 && (
                <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3.5">
                  <h4 className="font-bold text-indigo-950 text-xs uppercase mb-2 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                    Kết hợp thủ công CCCD bị sai/thiếu vào Học viên
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={manualSourceCccd}
                      onChange={(e) => setManualSourceCccd(e.target.value)}
                      placeholder="Nhập CCCD bị thiếu (VD: 05206017810)"
                      className="md:col-span-4 h-8 px-2.5 text-xs border border-indigo-200 rounded-lg bg-white"
                    />
                    <select
                      value={manualTargetCccd}
                      onChange={(e) => setManualTargetCccd(e.target.value)}
                      className="md:col-span-6 h-8 px-2.5 text-xs border border-indigo-200 rounded-lg bg-white"
                    >
                      <option value="">
                        -- Chọn học viên chưa đủ mã QR / GV --
                      </option>
                      {unmatchedList.map((u) => (
                        <option key={u.cccd} value={u.cccd}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        handleMergeShortCccd(
                          manualSourceCccd.trim(),
                          manualTargetCccd.trim()
                        )
                      }
                      className="md:col-span-2 h-8 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg cursor-pointer"
                    >
                      Kết hợp
                    </button>
                  </div>
                </div>
              )}

              <pre className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700 font-mono whitespace-pre-wrap leading-relaxed">
                {checkReportText}
              </pre>
            </div>

            <div className="px-5 py-3 bg-slate-100 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => runCheckExamData(false)}
                className="h-8 px-3 bg-white border border-slate-300 text-slate-700 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Làm mới
              </button>
              <button
                type="button"
                onClick={() => setCheckModalOpen(false)}
                className="h-8 px-4 bg-indigo-600 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL 4: BÁO CÁO ĐỐI CHIẾU HẬU KIỂM
      ============================================================ */}
      {summaryModalText && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-5 py-3.5 bg-emerald-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileArchive className="w-5 h-5" />
                <h3 className="font-extrabold text-sm sm:text-base">
                  Biên Bản Đối Chiếu &amp; Lưu Trữ Hậu Kiểm
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSummaryModalText(null)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              <pre className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-800 font-mono whitespace-pre-wrap leading-relaxed">
                {summaryModalText}
              </pre>
            </div>

            <div className="px-5 py-3 bg-slate-100 border-t border-slate-200 flex justify-between items-center">
              <span className="text-xs text-emerald-700 font-semibold">
                Hồ sơ đã được tự động lưu vào tab Kho Lưu Trữ Kiểm Tra Lại.
              </span>
              <button
                type="button"
                onClick={() => setSummaryModalText(null)}
                className="h-8 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileArchive,
  FileText,
  FolderSync,
  ImagePlus,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Upload,
  User,
  X,
} from "lucide-react";
import { GraduationWorkflowBar } from "./GraduationWorkflowBar";
import {
  getGraduationMinutesCandidates,
  saveGraduationTheoryMaxConfig,
  syncGraduationMinutesPortraitsFromNas,
} from "@/actions/graduation/minutes.actions";
import type { GraduationMinutesStudentRow } from "@/lib/graduation-minutes";
import {
  DEFAULT_THEORY_MAX_SCORES,
  resolveTheoryMaxScoreForHang,
  type CourseLabelMode,
  type GraduationMinutesDocType,
  type TheoryMaxScoreConfig,
} from "@/lib/graduation-minutes-config";
import { DateInput } from "@/components/ui/date-input";
import { ActionMenu } from "@/components/ui/action-menu";

type QueueFilter = "WAITING_QUEUE" | "SCHEDULED" | "ALL_ELIGIBLE";
type PhotoFilter = "ALL" | "HAS_PHOTO" | "NO_PHOTO";

export function GraduationMinutesClient({
  initialStudents,
  initialCourses,
  initialExamDates,
  initialTheoryMaxScores = DEFAULT_THEORY_MAX_SCORES,
}: {
  initialStudents: GraduationMinutesStudentRow[];
  initialCourses: Array<{ maKhoa: string; tenKhoa: string; count: number }>;
  initialExamDates: Array<{
    examDate: string;
    examDateDmy: string;
    count: number;
  }>;
  initialTheoryMaxScores?: TheoryMaxScoreConfig;
}) {
  const [students, setStudents] =
    useState<GraduationMinutesStudentRow[]>(initialStudents);
  const [courses, setCourses] = useState(initialCourses);
  const [examDates, setExamDates] = useState(initialExamDates);

  const [queueFilter, setQueueFilter] = useState<QueueFilter>(() => {
    const hasWaiting = initialStudents.some(
      (s) => s.queueState === "WAITING_QUEUE"
    );
    return hasWaiting ? "WAITING_QUEUE" : "ALL_ELIGIBLE";
  });
  const [selectedScheduleDate, setSelectedScheduleDate] = useState("");
  const [filterKhoa, setFilterKhoa] = useState("");
  const [filterHang, setFilterHang] = useState("");
  const [photoFilter, setPhotoFilter] = useState<PhotoFilter>("ALL");
  const [searchTerm, setSearchTerm] = useState("");

  // Cấu hình xuất Biên bản Word
  const [docType, setDocType] = useState<GraduationMinutesDocType>("TONG_HOP");
  const [examDateForPrint, setExamDateForPrint] = useState("");
  const [fillTeacher, setFillTeacher] = useState(true);
  const [autoNumberSbd, setAutoNumberSbd] = useState(false);
  const [courseLabelMode, setCourseLabelMode] =
    useState<CourseLabelMode>("CA_HAI");

  // Cấu hình Điểm tối đa phần thi Lý thuyết theo từng Hạng (có thể thay đổi & lưu cố định khi luật đổi)
  const [theoryMaxScores, setTheoryMaxScores] = useState<TheoryMaxScoreConfig>(
    initialTheoryMaxScores
  );
  const [savedTheoryMaxScores, setSavedTheoryMaxScores] =
    useState<TheoryMaxScoreConfig>(initialTheoryMaxScores);
  const [savingTheoryConfig, setSavingTheoryConfig] = useState(false);
  const [showScoreConfig, setShowScoreConfig] = useState(false);

  const isTheoryConfigDirty = useMemo(
    () =>
      theoryMaxScores.B01 !== savedTheoryMaxScores.B01 ||
      theoryMaxScores.B !== savedTheoryMaxScores.B ||
      theoryMaxScores.C1 !== savedTheoryMaxScores.C1 ||
      theoryMaxScores.C !== savedTheoryMaxScores.C ||
      theoryMaxScores.D_E !== savedTheoryMaxScores.D_E,
    [theoryMaxScores, savedTheoryMaxScores]
  );

  const handleTheoryScoreInput = (
    key: keyof TheoryMaxScoreConfig,
    rawVal: string
  ) => {
    const cleaned = rawVal.replace(/[^0-9]/g, "");
    const num = cleaned ? Math.min(1000, Math.max(1, Number(cleaned))) : 0;
    setTheoryMaxScores((prev) => ({
      ...prev,
      [key]: num,
    }));
  };

  const handleSaveTheoryConfig = async () => {
    setSavingTheoryConfig(true);
    setBanner(null);
    try {
      const res = await saveGraduationTheoryMaxConfig(theoryMaxScores);
      if (res.success && res.theoryMaxScores) {
        setTheoryMaxScores(res.theoryMaxScores);
        setSavedTheoryMaxScores(res.theoryMaxScores);
        setBanner({
          kind: "success",
          text: `Đã lưu cấu hình Điểm tối đa Lý thuyết (B01: ${res.theoryMaxScores.B01}, B: ${res.theoryMaxScores.B}, C1: ${res.theoryMaxScores.C1}, C: ${res.theoryMaxScores.C}, D/E: ${res.theoryMaxScores.D_E}).`,
        });
      } else {
        setBanner({
          kind: "error",
          text: res.error || "Không thể lưu cấu hình điểm tối đa Lý thuyết.",
        });
      }
    } finally {
      setSavingTheoryConfig(false);
    }
  };

  const handleResetTheoryConfig = async () => {
    setSavingTheoryConfig(true);
    setBanner(null);
    try {
      const res = await saveGraduationTheoryMaxConfig(DEFAULT_THEORY_MAX_SCORES);
      if (res.success && res.theoryMaxScores) {
        setTheoryMaxScores(res.theoryMaxScores);
        setSavedTheoryMaxScores(res.theoryMaxScores);
        setBanner({
          kind: "info",
          text: "Đã khôi phục Điểm tối đa Lý thuyết về mức mặc định hiện hành (B01/B: 30, C1: 35, C: 40, D/E: 45).",
        });
      }
    } finally {
      setSavingTheoryConfig(false);
    }
  };

  const [selectedCccds, setSelectedCccds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [scanningNas, setScanningNas] = useState(false);
  const [exportingKind, setExportingKind] = useState<
    "MERGED_DOCX" | "ZIP" | string | null
  >(null);
  const [uploadingPhotoFor, setUploadingPhotoFor] = useState<string | null>(
    null
  );
  const [batchUploading, setBatchUploading] = useState(false);
  const [photoCacheBuster, setPhotoCacheBuster] = useState(0);
  const [banner, setBanner] = useState<{
    kind: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const singlePhotoInputRef = useRef<HTMLInputElement>(null);
  const batchPhotoInputRef = useRef<HTMLInputElement>(null);
  const activeUploadCccdRef = useRef<string | null>(null);

  const reloadCandidates = async () => {
    setLoading(true);
    try {
      const res = await getGraduationMinutesCandidates();
      if (res.success) {
        setStudents(res.students);
        setCourses(res.courses);
        setExamDates(res.examDates);
        setPhotoCacheBuster(Date.now());
      } else {
        setBanner({
          kind: "error",
          text: res.error || "Lỗi tải danh sách học viên.",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  // Tự động quét ngầm ảnh từ NAS 1 lần đầu nếu danh sách có HV thiếu ảnh
  const autoScannedOnceRef = useRef(false);
  useEffect(() => {
    if (autoScannedOnceRef.current) return;
    const missingAny = initialStudents.some(
      (s) => s.queueState !== "PASSED" && !s.hasPhoto && Boolean(s.maKhoa)
    );
    if (!missingAny) return;
    autoScannedOnceRef.current = true;
    (async () => {
      setScanningNas(true);
      try {
        const res = await syncGraduationMinutesPortraitsFromNas();
        if (res.success && res.students) {
          setStudents(res.students);
          if (res.courses) setCourses(res.courses);
          if (res.examDates) setExamDates(res.examDates);
          setPhotoCacheBuster(Date.now());
        }
      } finally {
        setScanningNas(false);
      }
    })();
  }, [initialStudents]);

  const counts = useMemo(() => {
    let waiting = 0;
    let scheduled = 0;
    let allActive = 0;
    for (const s of students) {
      if (s.queueState === "WAITING_QUEUE") {
        waiting++;
        allActive++;
      } else if (s.queueState === "SCHEDULED") {
        scheduled++;
        allActive++;
      }
    }
    return { waiting, scheduled, allActive };
  }, [students]);

  const hangOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      if (s.displayHang) set.add(s.displayHang);
    }
    return Array.from(set).sort();
  }, [students]);

  const visibleStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students.filter((s) => {
      if (queueFilter === "WAITING_QUEUE" && s.queueState !== "WAITING_QUEUE") {
        return false;
      }
      if (queueFilter === "SCHEDULED") {
        if (s.queueState !== "SCHEDULED") return false;
        if (selectedScheduleDate && s.examDate !== selectedScheduleDate) {
          return false;
        }
      }
      if (queueFilter === "ALL_ELIGIBLE" && s.queueState === "PASSED") {
        return false;
      }
      if (filterKhoa && s.maKhoa !== filterKhoa) return false;
      if (filterHang && s.displayHang !== filterHang) return false;
      if (photoFilter === "HAS_PHOTO" && !s.hasPhoto) return false;
      if (photoFilter === "NO_PHOTO" && s.hasPhoto) return false;
      if (q) {
        return (
          String(s.dbStt || "").toLowerCase() === q ||
          s.hoTen.toLowerCase().includes(q) ||
          s.cccd.toLowerCase().includes(q) ||
          s.maDk.toLowerCase().includes(q) ||
          s.fptMaDk.toLowerCase().includes(q) ||
          s.maKhoa.toLowerCase().includes(q) ||
          s.tenKhoa.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    students,
    queueFilter,
    selectedScheduleDate,
    filterKhoa,
    filterHang,
    photoFilter,
    searchTerm,
  ]);

  // Mặc định chọn toàn bộ danh sách đang hiển thị để xuất nhanh 1-click
  useEffect(() => {
    setSelectedCccds(new Set(visibleStudents.map((s) => s.cccd)));
  }, [queueFilter, selectedScheduleDate, filterKhoa, filterHang, photoFilter]);

  const visibleWithPhotoCount = useMemo(
    () => visibleStudents.filter((s) => s.hasPhoto).length,
    [visibleStudents]
  );

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedCccds(new Set(visibleStudents.map((s) => s.cccd)));
    } else {
      setSelectedCccds(new Set());
    }
  };

  const toggleOne = (cccd: string) => {
    setSelectedCccds((prev) => {
      const next = new Set(prev);
      if (next.has(cccd)) next.delete(cccd);
      else next.add(cccd);
      return next;
    });
  };

  const handleScanNasPortraits = async () => {
    setScanningNas(true);
    setBanner(null);
    try {
      const res = await syncGraduationMinutesPortraitsFromNas(
        filterKhoa || undefined
      );
      if (res.success && res.students) {
        setStudents(res.students);
        if (res.courses) setCourses(res.courses);
        if (res.examDates) setExamDates(res.examDates);
        setPhotoCacheBuster(Date.now());
        setBanner({
          kind: "success",
          text: `Đã quét NAS hoàn tất: ghép được ảnh 3x4 cho ${res.matchedStudents}/${res.totalStudents} học viên.`,
        });
      } else {
        setBanner({
          kind: "error",
          text: res.error || "Không thể quét ảnh từ ổ NAS.",
        });
      }
    } finally {
      setScanningNas(false);
    }
  };

  const handleSinglePhotoClick = (cccd: string) => {
    activeUploadCccdRef.current = cccd;
    singlePhotoInputRef.current?.click();
  };

  const handleSinglePhotoChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const cccd = activeUploadCccdRef.current;
    e.target.value = "";
    if (!file || !cccd) return;

    setUploadingPhotoFor(cccd);
    setBanner(null);
    const fd = new FormData();
    fd.append("cccd", cccd);
    fd.append("file", file);

    try {
      const res = await fetch("/api/graduation/minutes/photo", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBanner({
          kind: "success",
          text: `Đã cập nhật ảnh 3x4 cho học viên (CCCD: ${cccd}).`,
        });
        await reloadCandidates();
      } else {
        setBanner({
          kind: "error",
          text: data.error || "Tải ảnh 3x4 thất bại.",
        });
      }
    } catch {
      setBanner({
        kind: "error",
        text: "Lỗi kết nối khi tải ảnh 3x4.",
      });
    } finally {
      setUploadingPhotoFor(null);
      activeUploadCccdRef.current = null;
    }
  };

  const handleBatchPhotoChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const picked = Array.from(fileList);
    e.target.value = "";

    setBatchUploading(true);
    setBanner(null);
    const fd = new FormData();
    for (const f of picked) {
      fd.append("files", f);
    }

    try {
      const res = await fetch("/api/graduation/minutes/photo", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const unmatchedNote =
          data.unmatchedFiles?.length > 0
            ? ` (${data.unmatchedFiles.length} tệp chưa khớp tên/CCCD/Mã ĐK)`
            : "";
        setBanner({
          kind: data.matchedCount > 0 ? "success" : "info",
          text: `Đã ghép thành công ${data.matchedCount}/${data.totalUploaded} ảnh 3x4 vào học viên${unmatchedNote}.`,
        });
        await reloadCandidates();
      } else {
        setBanner({
          kind: "error",
          text: data.error || "Tải ảnh hàng loạt thất bại.",
        });
      }
    } catch {
      setBanner({
        kind: "error",
        text: "Lỗi kết nối khi tải ảnh hàng loạt.",
      });
    } finally {
      setBatchUploading(false);
    }
  };

  const triggerExport = async (params: {
    targetCccds: string[];
    format: "MERGED_DOCX" | "ZIP";
    overrideDocType?: GraduationMinutesDocType;
    loadingKey: string;
  }) => {
    if (params.targetCccds.length === 0) {
      setBanner({
        kind: "error",
        text: "Vui lòng tick chọn ít nhất 1 học viên trong bảng để xuất Biên bản Tốt nghiệp.",
      });
      return;
    }

    const effectiveDocType = params.overrideDocType || docType;
    const effectiveFormat =
      effectiveDocType === "CA_HAI" ? "ZIP" : params.format;

    setExportingKind(params.loadingKey);
    setBanner(null);
    try {
      const res = await fetch("/api/graduation/minutes/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cccds: params.targetCccds,
          docType: effectiveDocType,
          outputFormat: effectiveFormat,
          examDateDmy: examDateForPrint,
          fillTeacher,
          autoNumberSbd,
          courseLabelMode,
          theoryMaxScores,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        setBanner({
          kind: "error",
          text: errJson.error || "Lỗi khi xuất Biên bản Tốt nghiệp.",
        });
        return;
      }

      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") || "";
      const utf8Match = cd.match(/filename\*=UTF-8''([^;]+)/i);
      const fileName = utf8Match
        ? decodeURIComponent(utf8Match[1])
        : effectiveFormat === "ZIP"
          ? `Bien_Ban_Tot_Nghiep_(${params.targetCccds.length}_HV).zip`
          : `Bien_Ban_Tot_Nghiep_(${params.targetCccds.length}_HV).docx`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setBanner({
        kind: "success",
        text: `Đã tạo và tải xuống "${fileName}" (${params.targetCccds.length} học viên).`,
      });
    } catch {
      setBanner({
        kind: "error",
        text: "Lỗi kết nối máy chủ khi tải file Biên bản Tốt nghiệp.",
      });
    } finally {
      setExportingKind(null);
    }
  };

  const orderedSelectedCccds = useMemo(() => {
    const inOrder = visibleStudents
      .filter((s) => selectedCccds.has(s.cccd))
      .map((s) => s.cccd);
    return inOrder;
  }, [visibleStudents, selectedCccds]);

  return (
    <div className="space-y-4 w-full min-w-0">
      <GraduationWorkflowBar />

      <input
        type="file"
        ref={singlePhotoInputRef}
        onChange={handleSinglePhotoChange}
        accept=".jpg,.jpeg,.png,.webp,.jp2,.j2k"
        className="hidden"
      />
      <input
        type="file"
        ref={batchPhotoInputRef}
        onChange={handleBatchPhotoChange}
        accept=".jpg,.jpeg,.png,.webp,.jp2,.j2k"
        multiple
        className="hidden"
      />

      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        {/* TIÊU ĐỀ & BỘ CHỌN NGUỒN HÀNG CHỜ THI TN */}
        <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200/80 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
                <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                  Tạo Biên Bản Tốt Nghiệp Học Viên (Chèn Thông Tin &amp; Ảnh 3x4)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tự động lấy danh sách học viên Ô tô đã tick hoàn thiện hồ sơ
                  chuyển sang hàng chờ thi Tốt nghiệp và ghép ảnh chân dung 3x4.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleScanNasPortraits}
                disabled={scanningNas}
                className="h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-2xs"
                title="Quét ảnh .jp2 / .jpg của học viên từ thư mục ANH_CM trên ổ NAS"
              >
                {scanningNas ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FolderSync className="w-3.5 h-3.5" />
                )}
                <span>
                  {scanningNas ? "Đang quét ảnh NAS..." : "Quét ảnh 3x4 NAS"}
                </span>
              </button>

              <ActionMenu
                label="Tiện ích"
                size="md"
                items={[
                  {
                    key: "upload-batch-photos",
                    label: batchUploading ? "Đang tải ảnh..." : "Tải nhiều ảnh 3x4 lên",
                    icon: <ImagePlus className="w-3.5 h-3.5 text-indigo-600" />,
                    tone: "primary",
                    disabled: batchUploading,
                    onClick: () => batchPhotoInputRef.current?.click(),
                  },
                  {
                    key: "toggle-score-config",
                    label: showScoreConfig
                      ? "Ẩn cấu hình điểm tối đa LT"
                      : "Cấu hình điểm tối đa LT",
                    icon: <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600" />,
                    tone: "warning",
                    onClick: () => setShowScoreConfig((v) => !v),
                  },
                  {
                    key: "refresh",
                    label: loading ? "Đang tải..." : "Làm mới dữ liệu",
                    icon: <RefreshCw className="w-3.5 h-3.5 text-slate-600" />,
                    disabled: loading,
                    dividerBefore: true,
                    onClick: reloadCandidates,
                  },
                ]}
              />
            </div>
          </div>

          {/* THANH LỌC ĐỐI TƯỢNG HỌC VIÊN */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-200/75">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/75 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setQueueFilter("WAITING_QUEUE")}
                  className={`px-2.5 py-1.5 rounded-md cursor-pointer transition-all ${
                    queueFilter === "WAITING_QUEUE"
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-slate-700 hover:text-slate-900"
                  }`}
                >
                  Hàng chờ thi TN ({counts.waiting})
                </button>
                <button
                  type="button"
                  onClick={() => setQueueFilter("SCHEDULED")}
                  className={`px-2.5 py-1.5 rounded-md cursor-pointer transition-all ${
                    queueFilter === "SCHEDULED"
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-slate-700 hover:text-slate-900"
                  }`}
                >
                  Đã xếp lịch TN ({counts.scheduled})
                </button>
                <button
                  type="button"
                  onClick={() => setQueueFilter("ALL_ELIGIBLE")}
                  className={`px-2.5 py-1.5 rounded-md cursor-pointer transition-all ${
                    queueFilter === "ALL_ELIGIBLE"
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-slate-700 hover:text-slate-900"
                  }`}
                >
                  Tất cả đủ ĐK ({counts.allActive})
                </button>
              </div>

              {queueFilter === "SCHEDULED" && examDates.length > 0 && (
                <select
                  value={selectedScheduleDate}
                  onChange={(e) => {
                    setSelectedScheduleDate(e.target.value);
                    const found = examDates.find(
                      (d) => d.examDate === e.target.value
                    );
                    if (found?.examDateDmy) {
                      setExamDateForPrint(found.examDateDmy);
                    }
                  }}
                  className="h-9 px-2.5 rounded-lg border border-indigo-200 bg-white text-xs font-bold text-indigo-900"
                >
                  <option value="">Tất cả ngày thi TN</option>
                  {examDates.map((d) => (
                    <option key={d.examDate} value={d.examDate}>
                      Kỳ TN {d.examDateDmy} ({d.count} HV)
                    </option>
                  ))}
                </select>
              )}

              <select
                value={filterKhoa}
                onChange={(e) => setFilterKhoa(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 max-w-[210px]"
              >
                <option value="">Tất cả khóa ({courses.length})</option>
                {courses.map((c) => (
                  <option key={c.maKhoa} value={c.maKhoa}>
                    {c.tenKhoa !== c.maKhoa
                      ? `${c.tenKhoa} [${c.maKhoa}]`
                      : c.maKhoa}{" "}
                    ({c.count})
                  </option>
                ))}
              </select>

              <select
                value={filterHang}
                onChange={(e) => setFilterHang(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                <option value="">Tất cả hạng</option>
                {hangOptions.map((h) => (
                  <option key={h} value={h}>
                    Hạng {h}
                  </option>
                ))}
              </select>

              <select
                value={photoFilter}
                onChange={(e) => setPhotoFilter(e.target.value as PhotoFilter)}
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                <option value="ALL">
                  Ảnh 3x4: {visibleWithPhotoCount}/{visibleStudents.length} có ảnh
                </option>
                <option value="HAS_PHOTO">Đã có ảnh 3x4</option>
                <option value="NO_PHOTO">Chưa có ảnh 3x4</option>
              </select>

              <div className="relative w-48 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Tìm họ tên, CCCD, Mã ĐK..."
                  className="w-full h-9 pl-8 pr-7 bg-white border border-slate-200 rounded-lg text-xs font-medium"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* CẤU HÌNH ĐIỂM TỐI ĐA PHẦN THI LÝ THUYẾT THEO TỪNG HẠNG (ẩn mặc định, mở từ Tiện ích) */}
          {showScoreConfig && (
          <div className="px-3 py-2.5 rounded-xl bg-amber-50/60 border border-amber-200/80 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-extrabold text-amber-950">
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Điểm tối đa Lý thuyết theo Hạng:</span>
              </span>

              {(
                [
                  { key: "B01", label: "Hạng B01" },
                  { key: "B", label: "Hạng B / B2" },
                  { key: "C1", label: "Hạng C1" },
                  { key: "C", label: "Hạng C" },
                  { key: "D_E", label: "Hạng D / E" },
                ] as Array<{ key: keyof TheoryMaxScoreConfig; label: string }>
              ).map((item) => (
                <label
                  key={item.key}
                  className="inline-flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-lg border border-amber-200/90 shadow-2xs"
                >
                  <span className="font-bold text-slate-700">{item.label}:</span>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={theoryMaxScores[item.key] || ""}
                    onChange={(e) =>
                      handleTheoryScoreInput(item.key, e.target.value)
                    }
                    onBlur={() => {
                      if (!theoryMaxScores[item.key]) {
                        setTheoryMaxScores((prev) => ({
                          ...prev,
                          [item.key]: DEFAULT_THEORY_MAX_SCORES[item.key],
                        }));
                      }
                    }}
                    className="w-12 h-6 px-1.5 text-center rounded border border-slate-200 font-extrabold text-indigo-700 bg-slate-50 focus:bg-white focus:outline-none focus:border-indigo-500 tabular-nums"
                  />
                </label>
              ))}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleSaveTheoryConfig}
                disabled={savingTheoryConfig}
                className={`h-7 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  isTheoryConfigDirty
                    ? "bg-amber-600 hover:bg-amber-700 text-white shadow-2xs"
                    : "bg-white border border-amber-300 text-amber-900 hover:bg-amber-100/60"
                }`}
                title="Lưu cố định mức điểm tối đa Lý thuyết vào hệ thống"
              >
                {savingTheoryConfig ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Save className="w-3 h-3" />
                )}
                <span>
                  {isTheoryConfigDirty ? "Lưu thay đổi điểm" : "Lưu mức điểm"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleResetTheoryConfig}
                disabled={savingTheoryConfig}
                className="h-7 px-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                title="Khôi phục mặc định (B01/B: 30, C1: 35, C: 40, D/E: 45)"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Mặc định</span>
              </button>
            </div>
          </div>
          )}

          {/* THANH CẤU HÌNH MẪU BIÊN BẢN & NÚT XUẤT HÀNG LOẠT */}
          <div className="p-3 rounded-xl bg-white border border-indigo-200/80 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-700">Mẫu xuất:</span>
                <select
                  value={docType}
                  onChange={(e) =>
                    setDocType(e.target.value as GraduationMinutesDocType)
                  }
                  className="h-8 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50/50 font-bold text-indigo-950"
                >
                  <option value="TONG_HOP">
                    Biên bản Tổng hợp KQ HTKH (Có chèn Ảnh 3x4 • 1 trang/HV)
                  </option>
                  <option value="THUC_HANH">
                    Bộ 3 Biên bản chấm Thực hành (Chữ chi • Hình • Đường)
                  </option>
                  <option value="CA_HAI">
                    Trọn bộ cả 2 mẫu (BB Tổng hợp có Ảnh 3x4 + 3 BB Thực hành)
                  </option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-600">
                  Ngày in trên BB:
                </span>
                <div className="w-36">
                  <DateInput
                    outputFormat="dmy-dash"
                    value={examDateForPrint}
                    onValueChange={setExamDateForPrint}
                    placeholder="Để trống = ngày …"
                    className="h-8 px-2 text-xs bg-white"
                  />
                </div>
              </div>

              <select
                value={courseLabelMode}
                onChange={(e) =>
                  setCourseLabelMode(e.target.value as CourseLabelMode)
                }
                className="h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                title="Cách ghi thông tin Khóa trên Biên bản Thực hành"
              >
                <option value="CA_HAI">Khóa: Mã Sở (Tên khóa)</option>
                <option value="TEN_KHOA">Khóa: Chỉ Tên khóa</option>
                <option value="MA_KHOA">Khóa: Chỉ Mã khóa Sở</option>
              </select>

              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={fillTeacher}
                  onChange={(e) => setFillTeacher(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600"
                />
                <span>Điền tên GV</span>
              </label>

              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoNumberSbd}
                  onChange={(e) => setAutoNumberSbd(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600"
                />
                <span>Tự đánh SBD (001..)</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {docType !== "CA_HAI" && (
                <button
                  type="button"
                  disabled={
                    Boolean(exportingKind) || orderedSelectedCccds.length === 0
                  }
                  onClick={() =>
                    triggerExport({
                      targetCccds: orderedSelectedCccds,
                      format: "MERGED_DOCX",
                      loadingKey: "MERGED_DOCX",
                    })
                  }
                  className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  {exportingKind === "MERGED_DOCX" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Printer className="w-3.5 h-3.5" />
                  )}
                  <span>
                    Xuất Word gộp ({orderedSelectedCccds.length} HV)
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={
                  Boolean(exportingKind) || orderedSelectedCccds.length === 0
                }
                onClick={() =>
                  triggerExport({
                    targetCccds: orderedSelectedCccds,
                    format: "ZIP",
                    loadingKey: "ZIP",
                  })
                }
                className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
              >
                {exportingKind === "ZIP" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileArchive className="w-3.5 h-3.5" />
                )}
                <span>
                  Tải ZIP từng HV ({orderedSelectedCccds.length} HV)
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* THÔNG BÁO PHẢN HỒI */}
        {banner && (
          <div
            className={`px-4 py-2.5 border-b text-xs font-semibold flex items-center justify-between gap-2 ${
              banner.kind === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : banner.kind === "error"
                  ? "bg-rose-50 text-rose-800 border-rose-200"
                  : "bg-sky-50 text-sky-800 border-sky-200"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {banner.kind === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* BẢNG HỌC VIÊN & XEM TRƯỚC ẢNH CHÂN DUNG 3X4 */}
        <div className="max-h-[68dvh] overflow-auto bg-white">
          <table className="w-full text-xs sm:text-sm text-left text-slate-600">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-3 py-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={
                      visibleStudents.length > 0 &&
                      visibleStudents.every((s) => selectedCccds.has(s.cccd))
                    }
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                  />
                </th>
                <th className="px-2.5 py-3 w-12 text-center">STT</th>
                <th className="px-3 py-3 w-20 text-center">Ảnh 3x4</th>
                <th className="px-3 py-3">Thông tin Học viên</th>
                <th className="px-3 py-3">Khóa / Hạng / Trung tâm</th>
                <th className="px-3 py-3">Trạng thái Hàng chờ TN</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-14 text-center text-slate-400 text-sm"
                  >
                    Chưa có học viên Ô tô nào trong nhóm lọc này. (Khi học viên
                    được tick đủ điều kiện tại{" "}
                    <b className="text-slate-600">Theo dõi HV</b> hoặc{" "}
                    <b className="text-slate-600">Phòng chờ Xét ĐK</b>, danh
                    sách sẽ tự động hiện tại đây).
                  </td>
                </tr>
              ) : (
                visibleStudents.map((st, idx) => {
                  const isChecked = selectedCccds.has(st.cccd);
                  const isUploadingThis = uploadingPhotoFor === st.cccd;
                  const isExportingThis = exportingKind === `ONE_${st.cccd}`;
                  const imgSrc = st.photoUrl
                    ? `${st.photoUrl}${
                        photoCacheBuster ? `&t=${photoCacheBuster}` : ""
                      }`
                    : null;

                  return (
                    <tr
                      key={st.cccd}
                      className={`transition-colors ${
                        isChecked
                          ? "bg-indigo-50/30 hover:bg-indigo-50/50"
                          : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleOne(st.cccd)}
                          className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-2.5 py-2.5 text-center tabular-nums">
                        <span
                          title="STT này được in cố định ở góc trên bên trái đầu mỗi Biên bản Word để dò nhanh trên Máy Duyệt Hồ Sơ"
                          className="inline-flex items-center justify-center min-w-[30px] px-1.5 py-0.5 rounded bg-slate-900 text-amber-300 font-mono font-extrabold text-xs"
                        >
                          {st.dbStt || idx + 1}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="w-11 h-14 mx-auto rounded-md border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shadow-2xs">
                          {imgSrc ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={imgSrc}
                              alt={st.hoTen}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="flex flex-col items-center text-slate-400">
                              <User className="w-4 h-4" />
                              <span className="text-[9px] font-bold">
                                Chưa có
                              </span>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="font-extrabold text-slate-900">
                          {st.hoTen}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span className="font-mono">CCCD: {st.cccd}</span>
                          {st.ngaySinh && <span>NS: {st.ngaySinh}</span>}
                          {(st.fptMaDk || st.maDk) && (
                            <span className="font-mono text-[11px] text-slate-400">
                              Mã ĐK: {st.fptMaDk || st.maDk}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-extrabold">
                            Hạng {st.displayHang}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold tabular-nums">
                            LT tối đa:{" "}
                            {resolveTheoryMaxScoreForHang(
                              st.hang,
                              st.maKhoa,
                              theoryMaxScores
                            )}
                          </span>
                          <span className="text-xs font-bold text-slate-800">
                            {st.tenKhoa || st.maKhoa || "Chưa gán khóa"}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {st.trungTam}
                          {st.giaoVien ? ` • GV: ${st.giaoVien}` : ""}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {st.queueState === "WAITING_QUEUE" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Đủ ĐK • Hàng chờ TN
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold">
                            Kỳ TN: {st.examDateDmy}
                            {st.sbd ? ` • SBD ${st.sbd}` : ""}
                          </span>
                        )}
                        <div className="mt-1 text-[11px]">
                          {st.hasPhoto ? (
                            <span className="text-emerald-600 font-semibold">
                              ✓ Đã ghép ảnh 3x4 (
                              {st.photoSource === "MANUAL" ? "Tải tay" : "NAS"})
                            </span>
                          ) : (
                            <span className="text-amber-600 font-semibold">
                              • Chưa có ảnh (giữ khung dán 3x4)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSinglePhotoClick(st.cccd)}
                            disabled={isUploadingThis}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                            title="Tải lên hoặc thay ảnh chân dung 3x4 (.jpg, .png, .jp2)"
                          >
                            {isUploadingThis ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Upload className="w-3 h-3 text-indigo-600" />
                            )}
                            <span>{st.hasPhoto ? "Đổi ảnh" : "Tải ảnh"}</span>
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(exportingKind)}
                            onClick={() =>
                              triggerExport({
                                targetCccds: [st.cccd],
                                format:
                                  docType === "CA_HAI" ? "ZIP" : "MERGED_DOCX",
                                loadingKey: `ONE_${st.cccd}`,
                              })
                            }
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer disabled:opacity-50"
                            title="Tải Biên bản Tốt nghiệp Word của riêng học viên này"
                          >
                            {isExportingThis ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Download className="w-3 h-3" />
                            )}
                            <span>Xuất BB</span>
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
    </div>
  );
}

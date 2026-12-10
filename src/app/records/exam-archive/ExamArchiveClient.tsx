"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Archive,
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FolderCheck,
  GraduationCap,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  getArchiveDocsByCategory,
  type ExamArchiveCategory,
} from "@/lib/exam-archive-types";
import {
  createExamArchivePeriod,
  type ExamArchiveTargetOption,
} from "@/actions/exam-archive";
import { DateInput } from "@/components/ui/date-input";
import { parseDateParts, toDmyDash } from "@/lib/date-utils";

type StoredFile = {
  id: string;
  name: string;
  webViewLink: string;
  createdTime?: string;
  size?: number;
};

type BannerState = {
  kind: "success" | "error" | "info";
  text: string;
} | null;

const TAB_CONFIG: Array<{
  id: ExamArchiveCategory;
  title: string;
  unitBadge: string;
  desc: string;
  targetPlaceholder: string;
  icon: any;
}> = [
  {
    id: "BC1",
    title: "1. Lưu trữ BC1",
    unitBadge: "Theo Khóa",
    desc: "Thông báo chiêu sinh, QĐ mở khóa, Báo cáo mở khóa, Kế hoạch đào tạo & Hồ sơ BC1.",
    targetPlaceholder: "-- Chọn Khóa đào tạo --",
    icon: FolderCheck,
  },
  {
    id: "TOT_NGHIEP",
    title: "2. Lưu trữ Tốt nghiệp",
    unitBadge: "Theo Kỳ TN",
    desc: "Bộ QĐ & Biên bản Hội đồng xét HTKH, Danh sách dự thi & Bảng điểm kết quả Tốt nghiệp Ô tô.",
    targetPlaceholder: "-- Chọn Kỳ Tốt nghiệp --",
    icon: GraduationCap,
  },
  {
    id: "BC2",
    title: "3. Lưu trữ BC2",
    unitBadge: "Theo Kỳ TN & SH",
    desc: "Quyết định HTKH, File KQĐT, PDKQĐT Sở duyệt, File Kết xuất BC2 đi & KQBC2 Sở trả về.",
    targetPlaceholder: "-- Chọn Kỳ Tốt nghiệp hoặc Kỳ Sát hạch --",
    icon: FileCode2,
  },
  {
    id: "SAT_HACH",
    title: "4. Lưu trữ Sát hạch",
    unitBadge: "Theo Kỳ SH",
    desc: "Mẫu 02 đề nghị SH, Mẫu 03 DS dự thi, Mẫu 06 CSGT, BB kiểm tra HS, File KQSH & BBTH kỳ thi.",
    targetPlaceholder: "-- Chọn Kỳ Sát hạch --",
    icon: Award,
  },
];

function getTodayIso(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getTodayDmy(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function pickBestDefaultTarget(
  tab: ExamArchiveCategory,
  list: ExamArchiveTargetOption[]
): string {
  if (!list || list.length === 0) return "";
  if (tab === "BC1") return list[0]?.id || "";
  const todayIso = getTodayIso();
  const activeOrRecent = list.find(
    (item) => Boolean(item.isoDate) && (item.isoDate as string) <= todayIso
  );
  return activeOrRecent?.id || list[0]?.id || "";
}

function normalizeTabParam(raw?: string | null): ExamArchiveCategory | null {
  const up = String(raw || "").trim().toUpperCase();
  if (
    up === "BC1" ||
    up === "TOT_NGHIEP" ||
    up === "BC2" ||
    up === "SAT_HACH"
  ) {
    return up;
  }
  return null;
}

export default function ExamArchiveClient({
  initialCategory = "BC1",
  initialTarget = "",
  bc1Targets,
  graduationTargets,
  bc2Targets,
  testingTargets,
}: {
  initialCategory?: ExamArchiveCategory;
  initialTarget?: string;
  bc1Targets: ExamArchiveTargetOption[];
  graduationTargets: ExamArchiveTargetOption[];
  bc2Targets: ExamArchiveTargetOption[];
  testingTargets: ExamArchiveTargetOption[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectRef = useRef<HTMLSelectElement>(null);

  const [activeTab, setActiveTab] =
    useState<ExamArchiveCategory>(initialCategory);
  const [searchQuery, setSearchQuery] = useState("");
  const [hangFilter, setHangFilter] = useState<"ALL" | "OTO" | "MOTO">("ALL");
  const [bc2KindFilter, setBc2KindFilter] = useState<"ALL" | "TN" | "SH">(
    "ALL"
  );
  const [banner, setBanner] = useState<BannerState>(null);

  const [customPeriods, setCustomPeriods] = useState<
    Record<ExamArchiveCategory, ExamArchiveTargetOption[]>
  >({
    BC1: [],
    TOT_NGHIEP: [],
    BC2: [],
    SAT_HACH: [],
  });
  const [newPeriodDate, setNewPeriodDate] = useState(() => getTodayDmy());
  const [newPeriodTitle, setNewPeriodTitle] = useState("");
  const [newPeriodKind, setNewPeriodKind] = useState<"TN" | "SH">("SH");
  const [addingPeriodOpen, setAddingPeriodOpen] = useState(false);
  const [creatingPeriod, setCreatingPeriod] = useState(false);

  const getRawListForTab = useCallback(
    (tab: ExamArchiveCategory) => {
      const base =
        tab === "BC1"
          ? bc1Targets
          : tab === "TOT_NGHIEP"
            ? graduationTargets
            : tab === "BC2"
              ? bc2Targets
              : testingTargets;
      const extras = customPeriods[tab] || [];
      const seen = new Set(base.map((x) => x.id));
      return [...extras.filter((x) => !seen.has(x.id)), ...base];
    },
    [bc1Targets, graduationTargets, bc2Targets, testingTargets, customPeriods]
  );

  const baseTargets = useMemo(
    () => getRawListForTab(activeTab),
    [activeTab, getRawListForTab]
  );

  const filteredTargets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseTargets.filter((t) => {
      if (activeTab === "BC1") {
        if (hangFilter === "OTO" && t.isMoto) return false;
        if (hangFilter === "MOTO" && !t.isMoto) return false;
      }
      if (activeTab === "BC2" && bc2KindFilter !== "ALL") {
        if (t.periodKind !== bc2KindFilter) return false;
      }
      if (q) {
        return (
          t.id.toLowerCase().includes(q) ||
          t.label.toLowerCase().includes(q) ||
          t.subLabel.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [baseTargets, activeTab, hangFilter, bc2KindFilter, searchQuery]);

  const [selectedTarget, setSelectedTarget] = useState<string>(() => {
    const list =
      initialCategory === "BC1"
        ? bc1Targets
        : initialCategory === "TOT_NGHIEP"
          ? graduationTargets
          : initialCategory === "BC2"
            ? bc2Targets
            : testingTargets;
    if (initialTarget && list.some((x) => x.id === initialTarget)) {
      return initialTarget;
    }
    if (initialTarget) return initialTarget;
    return pickBestDefaultTarget(initialCategory, list);
  });

  // Đồng bộ tự động khi người dùng bấm menu con bên Sidebar hoặc nút Back/Forward trình duyệt
  const urlTabParam = searchParams?.get("tab") || "";
  const urlTargetParam =
    searchParams?.get("target") || searchParams?.get("course") || "";
  const lastUrlKeyRef = useRef<string>(
    `${normalizeTabParam(urlTabParam) || initialCategory}::${
      urlTargetParam.trim() || initialTarget
    }`
  );

  useEffect(() => {
    const nextUrlTab =
      normalizeTabParam(urlTabParam) ||
      (urlTargetParam.trim() ? "BC1" : initialCategory);
    const trimmedUrlTarget = urlTargetParam.trim();
    const nextKey = `${nextUrlTab}::${trimmedUrlTarget}`;

    if (lastUrlKeyRef.current === nextKey) {
      return;
    }
    lastUrlKeyRef.current = nextKey;

    setActiveTab(nextUrlTab);
    setSearchQuery("");
    setAddingPeriodOpen(false);
    setBanner(null);

    const list = getRawListForTab(nextUrlTab);
    if (trimmedUrlTarget) {
      setSelectedTarget(trimmedUrlTarget);
    } else {
      setSelectedTarget(pickBestDefaultTarget(nextUrlTab, list));
    }
  }, [urlTabParam, urlTargetParam, initialCategory, getRawListForTab]);

  // Nếu dữ liệu kỳ thi mới tải về mà selectedTarget đang rỗng thì tự chọn kỳ mặc định
  useEffect(() => {
    if (!selectedTarget && filteredTargets.length > 0 && !searchQuery.trim()) {
      setSelectedTarget(pickBestDefaultTarget(activeTab, filteredTargets));
    }
  }, [activeTab, filteredTargets, selectedTarget, searchQuery]);

  const [files, setFiles] = useState<StoredFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);
  const currentDocIdRef = useRef<string | null>(null);
  const fetchSeqRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentTargetMeta = useMemo(
    () => baseTargets.find((t) => t.id === selectedTarget) || null,
    [baseTargets, selectedTarget]
  );

  const handleSwitchTab = (nextTab: ExamArchiveCategory) => {
    lastUrlKeyRef.current = `${nextTab}::`;
    setActiveTab(nextTab);
    setSearchQuery("");
    setAddingPeriodOpen(false);
    setBanner(null);
    const list = getRawListForTab(nextTab);
    setSelectedTarget(pickBestDefaultTarget(nextTab, list));
    router.replace(`/records/exam-archive?tab=${nextTab}`, { scroll: false });
  };

  const handleHangFilterChange = (nextHang: "ALL" | "OTO" | "MOTO") => {
    setHangFilter(nextHang);
    const matching = baseTargets.filter((t) => {
      if (nextHang === "OTO" && t.isMoto) return false;
      if (nextHang === "MOTO" && !t.isMoto) return false;
      return true;
    });
    if (!matching.some((t) => t.id === selectedTarget)) {
      setSelectedTarget(matching[0]?.id || "");
    }
  };

  const handleBc2KindFilterChange = (nextKind: "ALL" | "TN" | "SH") => {
    setBc2KindFilter(nextKind);
    const matching = baseTargets.filter((t) =>
      nextKind === "ALL" ? true : t.periodKind === nextKind
    );
    if (!matching.some((t) => t.id === selectedTarget)) {
      setSelectedTarget(pickBestDefaultTarget("BC2", matching));
    }
  };

  const loadStoredFiles = useCallback(
    async (cat: ExamArchiveCategory, targetId: string) => {
      const seq = ++fetchSeqRef.current;
      if (!targetId) {
        setFiles([]);
        setLoadingFiles(false);
        return;
      }
      setLoadingFiles(true);
      try {
        const res = await fetch(
          `/api/exam-archive/files?category=${encodeURIComponent(
            cat
          )}&targetId=${encodeURIComponent(targetId)}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (seq !== fetchSeqRef.current) return;
        if (!res.ok) {
          setBanner({
            kind: "error",
            text: data.error || "Không thể đọc danh sách tệp lưu trữ.",
          });
          setFiles([]);
        } else {
          setFiles(data.files || []);
        }
      } catch {
        if (seq !== fetchSeqRef.current) return;
        setFiles([]);
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoadingFiles(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    loadStoredFiles(activeTab, selectedTarget);
  }, [activeTab, selectedTarget, loadStoredFiles]);

  const docs = useMemo(
    () => getArchiveDocsByCategory(activeTab),
    [activeTab]
  );

  const getUploadedFile = useCallback(
    (docId: string) => files.find((f) => f.name.startsWith(docId + ".")),
    [files]
  );

  const requiredDocs = useMemo(
    () => docs.filter((d) => !d.optional),
    [docs]
  );
  const uploadedRequiredCount = useMemo(
    () => requiredDocs.filter((d) => Boolean(getUploadedFile(d.id))).length,
    [requiredDocs, getUploadedFile]
  );
  const totalUploadedCount = useMemo(
    () => docs.filter((d) => Boolean(getUploadedFile(d.id))).length,
    [docs, getUploadedFile]
  );
  const progressPercent =
    requiredDocs.length === 0
      ? 0
      : Math.min(
          100,
          Math.round((uploadedRequiredCount / requiredDocs.length) * 100)
        );

  const groupedDocs = useMemo(() => {
    const map = new Map<string, typeof docs>();
    for (const d of docs) {
      const arr = map.get(d.group) || [];
      arr.push(d);
      map.set(d.group, arr);
    }
    return Array.from(map.entries());
  }, [docs]);

  const requireSelectedTarget = (): boolean => {
    if (selectedTarget) return true;
    setBanner({
      kind: "error",
      text:
        activeTab === "BC1"
          ? "Vui lòng chọn Khóa đào tạo ở thanh chọn phía trên trước khi thao tác."
          : "Vui lòng chọn Kỳ thi ở thanh chọn phía trên (hoặc bấm '+ Thêm ngày kỳ thi') trước khi thao tác.",
    });
    selectRef.current?.focus();
    return false;
  };

  const handleUploadClick = (docId: string) => {
    if (!requireSelectedTarget()) return;
    currentDocIdRef.current = docId;
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const docId = currentDocIdRef.current;
    e.target.value = "";
    if (!file || !docId || !selectedTarget) return;

    setUploadingDocId(docId);
    setBanner(null);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("category", activeTab);
    formData.append("targetId", selectedTarget);
    formData.append("docId", docId);

    try {
      const res = await fetch("/api/exam-archive/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBanner({
          kind: "success",
          text: `Đã tải lên và lưu trữ tệp "${data.file?.name || file.name}" thành công.`,
        });
        await loadStoredFiles(activeTab, selectedTarget);
      } else {
        setBanner({
          kind: "error",
          text: "Lỗi tải tệp lên: " + (data.error || "Không xác định"),
        });
      }
    } catch {
      setBanner({
        kind: "error",
        text: "Lỗi kết nối máy chủ khi tải tệp lên.",
      });
    } finally {
      setUploadingDocId(null);
      currentDocIdRef.current = null;
    }
  };

  const handleDelete = async (fileId: string, fileName: string) => {
    if (!confirm(`Xóa tệp "${fileName}" khỏi kho lưu trữ?`)) return;
    setBanner(null);
    try {
      const res = await fetch(
        `/api/exam-archive/delete?fileId=${encodeURIComponent(fileId)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (res.ok && data.success) {
        setFiles((prev) => prev.filter((f) => f.id !== fileId));
        setBanner({
          kind: "info",
          text: `Đã xóa tệp "${fileName}" khỏi danh mục lưu trữ.`,
        });
      } else {
        setBanner({
          kind: "error",
          text: "Lỗi xóa tệp: " + (data.error || "Không xác định"),
        });
      }
    } catch {
      setBanner({
        kind: "error",
        text: "Lỗi kết nối máy chủ khi xóa tệp.",
      });
    }
  };

  const handleToggleAddPeriod = () => {
    setAddingPeriodOpen((prev) => {
      const next = !prev;
      if (next) {
        if (!newPeriodDate.trim()) setNewPeriodDate(getTodayDmy());
        if (activeTab === "BC2" && bc2KindFilter !== "ALL") {
          setNewPeriodKind(bc2KindFilter);
        }
      }
      return next;
    });
  };

  const handleCreateCustomPeriod = async () => {
    const parsed = parseDateParts(newPeriodDate.trim());
    if (!parsed) {
      setBanner({
        kind: "error",
        text: "Vui lòng nhập đúng ngày kỳ thi theo định dạng dd-mm-yyyy (ví dụ: 08-12-2026).",
      });
      return;
    }

    const dmy = toDmyDash(`${parsed.dd}-${parsed.mm}-${parsed.yyyy}`, false);
    const effectiveKind: "TN" | "SH" =
      activeTab === "TOT_NGHIEP"
        ? "TN"
        : activeTab === "SAT_HACH"
          ? "SH"
          : newPeriodKind;

    setCreatingPeriod(true);
    setBanner(null);
    try {
      const res = await createExamArchivePeriod({
        periodKind: effectiveKind,
        rawDate: dmy,
        title: newPeriodTitle.trim(),
      });

      if (!res.success || !res.target) {
        setBanner({
          kind: "error",
          text: res.error || "Không thể tạo kỳ lưu trữ mới.",
        });
        return;
      }

      const created = res.target;
      const bc2Entry: ExamArchiveTargetOption = {
        ...created,
        label: `[${
          effectiveKind === "TN" ? "Kỳ Tốt nghiệp" : "Kỳ Sát hạch"
        }] ${dmy}${newPeriodTitle.trim() ? ` — ${newPeriodTitle.trim()}` : ""}`,
        subLabel: `Báo cáo 2 theo ${created.subLabel}`,
      };
      const primaryCat: ExamArchiveCategory =
        effectiveKind === "TN" ? "TOT_NGHIEP" : "SAT_HACH";

      setCustomPeriods((prev) => ({
        ...prev,
        [primaryCat]: [
          created,
          ...(prev[primaryCat] || []).filter((x) => x.id !== created.id),
        ],
        BC2: [
          bc2Entry,
          ...(prev.BC2 || []).filter((x) => x.id !== created.id),
        ],
      }));

      if (
        activeTab === "BC2" &&
        bc2KindFilter !== "ALL" &&
        bc2KindFilter !== effectiveKind
      ) {
        setBc2KindFilter("ALL");
      }

      setSearchQuery("");
      setSelectedTarget(created.id);
      setNewPeriodTitle("");
      setAddingPeriodOpen(false);
      setBanner({
        kind: "success",
        text: `Đã mở ${
          effectiveKind === "TN" ? "Kỳ Tốt nghiệp" : "Kỳ Sát hạch"
        } ngày ${dmy} để lưu trữ hồ sơ.`,
      });
    } catch {
      setBanner({
        kind: "error",
        text: "Lỗi kết nối khi tạo kỳ lưu trữ mới.",
      });
    } finally {
      setCreatingPeriod(false);
    }
  };

  const activeTabMeta =
    TAB_CONFIG.find((t) => t.id === activeTab) || TAB_CONFIG[0];

  return (
    <div className="space-y-4 w-full min-w-0">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        className="hidden"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.xlsm,.csv,.xml,.zip,.txt,.jpg,.jpeg,.png"
      />

      {/* 4 TAB LƯU TRỮ BÁO CÁO GỌN GÀNG */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {TAB_CONFIG.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSwitchTab(tab.id)}
              className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                isActive
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                  : "bg-white text-slate-800 border-slate-200 hover:border-indigo-300 hover:bg-slate-50/70"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold">{tab.title}</span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {tab.unitBadge}
                </span>
              </div>
              <p
                className={`text-[11.5px] mt-1.5 leading-snug ${
                  isActive ? "text-indigo-100" : "text-slate-500"
                }`}
              >
                {tab.desc}
              </p>
            </button>
          );
        })}
      </div>

      {/* BẢNG CHỌN KHÓA / KỲ THI & DANH SÁCH HỒ SƠ */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            {activeTab === "BC1" && (
              <select
                value={hangFilter}
                onChange={(e) =>
                  handleHangFilterChange(
                    e.target.value as "ALL" | "OTO" | "MOTO"
                  )
                }
                className="h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Tất cả hạng (Ô tô &amp; Mô tô)</option>
                <option value="OTO">Khóa Ô tô (B, B01, C1...)</option>
                <option value="MOTO">Khóa Mô tô (A1, A)</option>
              </select>
            )}

            {activeTab === "BC2" && (
              <select
                value={bc2KindFilter}
                onChange={(e) =>
                  handleBc2KindFilterChange(
                    e.target.value as "ALL" | "TN" | "SH"
                  )
                }
                className="h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Tất cả (Kỳ TN &amp; Kỳ SH)</option>
                <option value="TN">Theo Kỳ Tốt nghiệp</option>
                <option value="SH">Theo Kỳ Sát hạch</option>
              </select>
            )}

            <div className="relative w-44 sm:w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === "BC1"
                    ? "Tìm nhanh mã khóa..."
                    : "Tìm nhanh ngày kỳ thi..."
                }
                className="w-full h-9 pl-8 pr-7 bg-white border border-slate-200 rounded-lg text-xs font-medium"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title="Xóa tìm kiếm"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              ref={selectRef}
              value={selectedTarget}
              onChange={(e) => {
                setBanner(null);
                setSelectedTarget(e.target.value);
              }}
              className="h-9 px-3 bg-white border border-indigo-200 rounded-lg text-xs sm:text-sm font-bold text-slate-900 min-w-[240px] max-w-[420px]"
            >
              <option value="">
                {activeTabMeta.targetPlaceholder} ({filteredTargets.length})
              </option>
              {filteredTargets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>

            {activeTab !== "BC1" && (
              <button
                type="button"
                onClick={handleToggleAddPeriod}
                className="h-9 px-2.5 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/60 hover:bg-indigo-100/70 text-indigo-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm ngày kỳ thi</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedTarget && (
              <>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-lg border tabular-nums whitespace-nowrap ${
                    progressPercent === 100
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-indigo-50 text-indigo-700 border-indigo-200"
                  }`}
                >
                  Đã lưu: {uploadedRequiredCount}/{requiredDocs.length} (
                  {progressPercent}%)
                </span>

                <button
                  type="button"
                  onClick={() => loadStoredFiles(activeTab, selectedTarget)}
                  disabled={loadingFiles}
                  className="h-9 px-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      loadingFiles ? "animate-spin text-indigo-600" : ""
                    }`}
                  />
                  <span>{loadingFiles ? "Đang tải..." : "Làm mới"}</span>
                </button>

                {totalUploadedCount > 0 && (
                  <a
                    href={`/api/exam-archive/zip?category=${encodeURIComponent(
                      activeTab
                    )}&targetId=${encodeURIComponent(selectedTarget)}`}
                    className="h-9 px-3.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Tải trọn bộ (.ZIP)</span>
                  </a>
                )}
              </>
            )}
          </div>
        </div>

        {/* Thanh tạo nhanh Kỳ thi theo ngày bất kỳ (lưu cố định vào CSDL lịch kỳ thi) */}
        {addingPeriodOpen && activeTab !== "BC1" && (
          <div className="px-4 py-2.5 bg-indigo-50/60 border-b border-indigo-100 flex flex-wrap items-center gap-2 text-xs">
            {activeTab === "BC2" ? (
              <select
                value={newPeriodKind}
                onChange={(e) =>
                  setNewPeriodKind(e.target.value as "TN" | "SH")
                }
                className="h-8 px-2.5 rounded-lg border border-indigo-200 bg-white font-bold text-indigo-900"
              >
                <option value="SH">Kỳ Sát hạch</option>
                <option value="TN">Kỳ Tốt nghiệp</option>
              </select>
            ) : (
              <span className="font-bold text-indigo-900">
                Ngày{" "}
                {activeTab === "TOT_NGHIEP" ? "Kỳ Tốt nghiệp" : "Kỳ Sát hạch"}:
              </span>
            )}
            <div className="w-40">
              <DateInput
                outputFormat="dmy-dash"
                value={newPeriodDate}
                onValueChange={setNewPeriodDate}
                placeholder="dd-mm-yyyy"
                className="h-8 px-2.5 text-xs bg-white"
              />
            </div>
            <input
              type="text"
              value={newPeriodTitle}
              onChange={(e) => setNewPeriodTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreateCustomPeriod();
                }
              }}
              placeholder="Ghi chú kỳ thi (tùy chọn, VD: SH Ô tô ĐP)"
              className="h-8 px-2.5 rounded-lg border border-indigo-200 bg-white text-xs text-slate-800 w-60"
            />
            <button
              type="button"
              onClick={handleCreateCustomPeriod}
              disabled={creatingPeriod}
              className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {creatingPeriod && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              )}
              <span>Mở kỳ lưu trữ này</span>
            </button>
            <button
              type="button"
              onClick={() => setAddingPeriodOpen(false)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold cursor-pointer"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Thông báo phản hồi thao tác */}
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
              className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Thông tin tóm tắt ngắn gọn của Khóa / Kỳ đang chọn */}
        {selectedTarget ? (
          <div className="px-4 py-2 bg-white border-b border-slate-100 text-xs text-slate-600 flex items-center justify-between gap-2">
            <div>
              Đang chọn:{" "}
              <b className="text-slate-900">
                {currentTargetMeta?.label || selectedTarget}
              </b>
              {currentTargetMeta?.subLabel ? (
                <>
                  {" "}
                  &bull; <span>{currentTargetMeta.subLabel}</span>
                </>
              ) : null}
            </div>
            {loadingFiles && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-600 shrink-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Đang đồng bộ danh sách tệp...
              </span>
            )}
          </div>
        ) : (
          <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-200/70 text-xs font-semibold text-amber-800">
            {activeTab === "BC1"
              ? "Chưa chọn Khóa đào tạo — hãy chọn một Khóa ở danh sách phía trên để tải biểu mẫu hoặc tải tệp lên."
              : "Chưa chọn Kỳ thi — hãy chọn một Kỳ thi ở danh sách phía trên (hoặc bấm '+ Thêm ngày kỳ thi') để tải tệp lên."}
          </div>
        )}

        {/* BẢNG DANH MỤC HỒ SƠ TINH GỌN (LUÔN GIỮ CỐ ĐỊNH TRÊN MÀN HÌNH ĐỂ BẤM MƯỢT) */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-left text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Tên báo cáo / hồ sơ</th>
                <th className="px-4 py-2.5 w-44 whitespace-nowrap">
                  Định dạng
                </th>
                <th className="px-4 py-2.5 w-56 whitespace-nowrap">
                  Trạng thái
                </th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groupedDocs.map(([groupTitle, groupItems]) => (
                <React.Fragment key={groupTitle}>
                  <tr className="bg-slate-50/80">
                    <td
                      colSpan={4}
                      className="px-4 py-2 text-xs font-extrabold text-slate-800 border-y border-slate-200/70"
                    >
                      {groupTitle}
                    </td>
                  </tr>
                  {groupItems.map((doc) => {
                    const uploadedFile = selectedTarget
                      ? getUploadedFile(doc.id)
                      : undefined;
                    const isUploading = uploadingDocId === doc.id;

                    return (
                      <tr
                        key={doc.id}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          uploadedFile ? "bg-emerald-50/20" : "bg-white"
                        }`}
                      >
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {uploadedFile ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <span className="font-semibold text-slate-900">
                              {doc.name}
                            </span>
                            {doc.optional && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                                Tùy chọn
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-mono font-semibold">
                            {doc.acceptHint}
                          </span>
                        </td>

                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {uploadedFile ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Đã lưu ({uploadedFile.name})
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-slate-400">
                              Chưa tải lên
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {doc.template && (
                              <a
                                href={
                                  selectedTarget
                                    ? `/api/decisions/export-template?courseId=${encodeURIComponent(
                                        selectedTarget
                                      )}&template=${encodeURIComponent(
                                        doc.template
                                      )}`
                                    : "#"
                                }
                                onClick={(e) => {
                                  if (!selectedTarget) {
                                    e.preventDefault();
                                    requireSelectedTarget();
                                  }
                                }}
                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                title="Tải biểu mẫu Word tự động điền thông tin"
                              >
                                <Download className="w-3 h-3 shrink-0" />
                                <span>Tải mẫu</span>
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => handleUploadClick(doc.id)}
                              disabled={isUploading}
                              className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                                uploadedFile
                                  ? "bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200"
                                  : "bg-indigo-600 text-white hover:bg-indigo-700"
                              }`}
                            >
                              {isUploading ? (
                                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                              ) : (
                                <Upload className="w-3 h-3 shrink-0" />
                              )}
                              <span>
                                {isUploading
                                  ? "Đang tải..."
                                  : uploadedFile
                                    ? "Thay tệp"
                                    : "Tải lên"}
                              </span>
                            </button>

                            {uploadedFile && (
                              <>
                                <a
                                  href={uploadedFile.webViewLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 whitespace-nowrap"
                                >
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                  <span>Mở xem</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDelete(
                                      uploadedFile.id,
                                      uploadedFile.name
                                    )
                                  }
                                  className="inline-flex items-center justify-center h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                                  title="Xóa tệp"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

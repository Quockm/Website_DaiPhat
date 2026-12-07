"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  HardDrive,
  Folder,
  FolderOpen,
  FolderPlus,
  FileSpreadsheet,
  FileCode2,
  FileText,
  Image as ImageIcon,
  FileArchive,
  File as FileIcon,
  Search,
  RefreshCw,
  Upload,
  Download,
  Eye,
  Trash2,
  Pencil,
  ChevronRight,
  ArrowLeft,
  LayoutGrid,
  List as ListIcon,
  Lock,
  Unlock,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
  RotateCw,
  ExternalLink,
  CheckSquare,
  Square,
  AlertTriangle,
  Sparkles,
  Copy,
  Check,
  ChevronLeft,
  ShieldCheck,
} from "lucide-react";
import {
  NasAccessDeniedGate,
  NasAdminAccessModal,
  type NasDeniedPayload,
} from "./NasAccessControlViews";

type NasRootId = "backup" | "web";

type NasFileCategory =
  | "folder"
  | "excel"
  | "xml"
  | "pdf"
  | "word"
  | "image"
  | "archive"
  | "text"
  | "other";

interface NasRootInfo {
  id: NasRootId;
  label: string;
  shortLabel: string;
  description: string;
  remotePath: string;
  protectedByDefault: boolean;
}

interface NasEntryItem {
  name: string;
  relativePath: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
  modifiedDisplay: string;
  extension: string;
  category: NasFileCategory;
  mimeType: string;
}

interface PermissionsState {
  role: string;
  canUpload: boolean;
  canManage: boolean;
}

interface ExcelSheetPreview {
  name: string;
  rows: string[][];
  rowLimitReached: boolean;
}

type CategoryFilter = "all" | "folder" | "excel" | "xml" | "doc_pdf" | "image" | "archive";
type SortMode = "name_asc" | "date_desc" | "size_desc";

function normalizeSearch(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 || i === 0 ? Math.round(val) : val.toFixed(i === 1 ? 1 : 2)} ${units[i]}`;
}

function buildStreamUrl(root: string, relPath: string, download = false): string {
  const params = new URLSearchParams({
    root,
    path: relPath,
  });
  if (download) params.set("download", "1");
  return `/api/nas/stream?${params.toString()}`;
}

function renderEntryIcon(entry: NasEntryItem, sizeClass = "w-5 h-5") {
  if (entry.isDirectory) {
    return <Folder className={`${sizeClass} text-amber-500 fill-amber-100 shrink-0`} />;
  }
  switch (entry.category) {
    case "excel":
      return <FileSpreadsheet className={`${sizeClass} text-emerald-600 shrink-0`} />;
    case "xml":
      return <FileCode2 className={`${sizeClass} text-orange-600 shrink-0`} />;
    case "pdf":
      return <FileText className={`${sizeClass} text-rose-600 shrink-0`} />;
    case "word":
      return <FileText className={`${sizeClass} text-blue-600 shrink-0`} />;
    case "image":
      return <ImageIcon className={`${sizeClass} text-violet-600 shrink-0`} />;
    case "archive":
      return <FileArchive className={`${sizeClass} text-amber-700 shrink-0`} />;
    case "text":
      return <FileCode2 className={`${sizeClass} text-slate-600 shrink-0`} />;
    default:
      return <FileIcon className={`${sizeClass} text-slate-400 shrink-0`} />;
  }
}

function getCategoryBadge(entry: NasEntryItem): { label: string; cls: string } {
  if (entry.isDirectory) {
    return { label: "Thư mục", cls: "bg-amber-50 text-amber-700 border-amber-200" };
  }
  const extUpper = (entry.extension || "").replace(/^\./, "").toUpperCase();
  switch (entry.category) {
    case "excel":
      return { label: extUpper || "EXCEL", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "xml":
      return { label: "XML", cls: "bg-orange-50 text-orange-700 border-orange-200" };
    case "pdf":
      return { label: "PDF", cls: "bg-rose-50 text-rose-700 border-rose-200" };
    case "word":
      return { label: extUpper || "WORD", cls: "bg-blue-50 text-blue-700 border-blue-200" };
    case "image":
      return { label: extUpper || "ẢNH", cls: "bg-violet-50 text-violet-700 border-violet-200" };
    case "archive":
      return { label: extUpper || "NÉN", cls: "bg-amber-50 text-amber-800 border-amber-200" };
    default:
      return { label: extUpper || "TỆP", cls: "bg-slate-100 text-slate-600 border-slate-200" };
  }
}

const viCollator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

export default function NasExplorerClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialRoot = (searchParams?.get("root") === "web" ? "web" : "backup") as NasRootId;
  const initialPath = searchParams?.get("path") || "";

  const [activeRoot, setActiveRoot] = useState<NasRootId>(initialRoot);
  const [currentPath, setCurrentPath] = useState<string>(initialPath);

  const [roots, setRoots] = useState<NasRootInfo[]>([
    {
      id: "backup",
      label: "Backup Server D",
      shortLabel: "Backup_Server_D",
      description: "Thư mục sao lưu từ Server D (Hồ sơ, Kết xuất BC1/BC2, Hợp đồng, Giáo án, FPT...)",
      remotePath: "/Backup_Server_D",
      protectedByDefault: true,
    },
    {
      id: "web",
      label: "Kho tệp Web Đào tạo",
      shortLabel: "Web_DaoTao_Files",
      description: "Kho tệp đính kèm hệ thống Web Đào tạo",
      remotePath: "/Web_DaoTao_Files",
      protectedByDefault: false,
    },
  ]);

  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ label: string; subPath: string }>>([
    { label: "Backup Server D", subPath: "" },
  ]);
  const [entries, setEntries] = useState<NasEntryItem[]>([]);
  const [stats, setStats] = useState({ folderCount: 0, fileCount: 0, totalSizeBytes: 0 });
  const [connection, setConnection] = useState<{ host: string; port: number; username: string } | null>(null);
  const [permissions, setPermissions] = useState<PermissionsState>({
    role: "Guest",
    canUpload: false,
    canManage: false,
  });

  const [loading, setLoading] = useState(true);
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Kiểm soát quyền truy cập theo thiết bị IP-MAC
  const [accessDenied, setAccessDenied] = useState<NasDeniedPayload | null>(null);
  const [deviceAccessInfo, setDeviceAccessInfo] = useState<{
    isAdmin: boolean;
    clientIp: string;
    deviceCode: string;
    lanMac: string | null;
    deviceLabel: string;
    strictIpMatch: boolean;
  } | null>(null);
  const [pendingAccessCount, setPendingAccessCount] = useState(0);
  const [adminAccessModalOpen, setAdminAccessModalOpen] = useState(false);

  const applyAccessDeniedFromApi = useCallback((data: any): boolean => {
    if (!data?.accessDenied) return false;
    setPreviewEntry(null);
    setAccessDenied({
      accessStatus: data.accessStatus || "NONE",
      reasonCode: data.reasonCode,
      message: data.message || "Máy tính này chưa được cấp quyền truy cập Ổ NAS.",
      account: data.account,
      identity: data.identity || {
        clientIp: "—",
        deviceCode: "—",
        lanMac: null,
        userAgentSummary: "",
      },
      record: data.record || null,
    });
    return true;
  }, []);

  // Bộ lọc & hiển thị
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("name_asc");
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");

  // Tìm kiếm sâu
  const [deepResults, setDeepResults] = useState<NasEntryItem[] | null>(null);
  const [deepSearching, setDeepSearching] = useState(false);
  const [deepTruncated, setDeepTruncated] = useState(false);

  // Khóa bảo vệ ghi/xóa trên Backup Server D
  const [backupUnlocked, setBackupUnlocked] = useState(false);

  // Chọn nhiều tệp
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [zipping, setZipping] = useState(false);

  // Upload & Tạo thư mục & Đổi tên & Xóa
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [mkdirModalOpen, setMkdirModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [submittingModal, setSubmittingModal] = useState(false);

  const [renameTarget, setRenameTarget] = useState<NasEntryItem | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const [deleteTargets, setDeleteTargets] = useState<NasEntryItem[] | null>(null);

  // Modal Xem trước trực tiếp
  const [previewEntry, setPreviewEntry] = useState<NasEntryItem | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<{
    kind: "excel" | "text" | "too_large" | "error";
    sheets?: ExcelSheetPreview[];
    content?: string;
    truncated?: boolean;
    collapsedBase64Count?: number;
    message?: string;
  } | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [previewSearch, setPreviewSearch] = useState("");
  const [imgZoom, setImgZoom] = useState(1);
  const [imgRotate, setImgRotate] = useState(0);
  const [copiedText, setCopiedText] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3800);
  }, []);

  const currentRootInfo = useMemo(
    () => roots.find((r) => r.id === activeRoot) || roots[0],
    [roots, activeRoot]
  );

  const isWriteUnlocked = useMemo(() => {
    if (!currentRootInfo?.protectedByDefault) return true;
    return backupUnlocked;
  }, [currentRootInfo, backupUnlocked]);

  // Đồng bộ khi bấm Back/Forward trình duyệt
  useEffect(() => {
    const spRoot = (searchParams?.get("root") === "web" ? "web" : "backup") as NasRootId;
    const spPath = searchParams?.get("path") || "";
    setActiveRoot(spRoot);
    setCurrentPath(spPath);
  }, [searchParams]);

  const navigateTo = useCallback(
    (nextRoot: NasRootId, nextPath: string) => {
      setDeepResults(null);
      setSelectedPaths(new Set());
      setActionError(null);
      setActiveRoot(nextRoot);
      setCurrentPath(nextPath);

      const params = new URLSearchParams();
      if (nextRoot !== "backup") params.set("root", nextRoot);
      if (nextPath) params.set("path", nextPath);
      const qs = params.toString();
      router.push(qs ? `/nas?${qs}` : "/nas", { scroll: false });
    },
    [router]
  );

  const fetchDirectory = useCallback(
    async (rootId: NasRootId, subPath: string) => {
      setLoading(true);
      setOfflineError(null);
      setActionError(null);
      try {
        const params = new URLSearchParams({ root: rootId, path: subPath });
        const res = await fetch(`/api/nas/browse?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();

        if (applyAccessDeniedFromApi(data)) {
          setEntries([]);
          return;
        }

        setAccessDenied(null);
        if (data.roots) setRoots(data.roots);
        if (data.permissions) setPermissions(data.permissions);
        if (data.deviceAccess) setDeviceAccessInfo(data.deviceAccess);
        if (typeof data.pendingAccessCount === "number") {
          setPendingAccessCount(data.pendingAccessCount);
        }

        if (!res.ok || !data.ok) {
          if (data.offline) {
            setOfflineError(data.message || "Không thể kết nối tới ổ NAS.");
            setEntries([]);
          } else {
            setActionError(data.message || "Không thể đọc thư mục trên NAS.");
          }
          return;
        }

        setBreadcrumbs(data.breadcrumbs || [{ label: data.root?.label || "Ổ NAS", subPath: "" }]);
        setEntries(data.entries || []);
        setStats(data.stats || { folderCount: 0, fileCount: 0, totalSizeBytes: 0 });
        if (data.connection) setConnection(data.connection);
      } catch (err: any) {
        setOfflineError(err?.message || "Lỗi mạng khi kết nối máy chủ.");
      } finally {
        setLoading(false);
      }
    },
    [applyAccessDeniedFromApi]
  );

  useEffect(() => {
    fetchDirectory(activeRoot, currentPath);
  }, [activeRoot, currentPath, fetchDirectory]);

  // Tự động cập nhật số lượng yêu cầu chờ duyệt mỗi 20 giây cho Admin
  useEffect(() => {
    if (!permissions.canManage || adminAccessModalOpen) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/nas/access?admin=1", { cache: "no-store" });
        const data = await res.json();
        if (res.ok && data?.overview && typeof data.overview.pendingCount === "number") {
          setPendingAccessCount(data.overview.pendingCount);
        }
      } catch {
        // Ignore
      }
    }, 20000);
    return () => clearInterval(timer);
  }, [permissions.canManage, adminAccessModalOpen]);

  const handleDeepSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setDeepResults(null);
      return;
    }
    setDeepSearching(true);
    setActionError(null);
    try {
      const params = new URLSearchParams({
        root: activeRoot,
        path: currentPath,
        deep: "1",
        q,
      });
      const res = await fetch(`/api/nas/browse?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (applyAccessDeniedFromApi(data)) return;
      if (!res.ok || !data.ok) {
        setActionError(data.message || "Tìm kiếm thất bại.");
        return;
      }
      setDeepResults(data.results || []);
      setDeepTruncated(Boolean(data.truncated));
    } catch (err: any) {
      setActionError(err?.message || "Lỗi khi tìm kiếm sâu trên NAS.");
    } finally {
      setDeepSearching(false);
    }
  };

  // Danh sách hiển thị sau lọc & sắp xếp
  const displayedEntries = useMemo(() => {
    const baseList = deepResults !== null ? deepResults : entries;
    const normQ = normalizeSearch(searchQuery.trim());

    const filtered = baseList.filter((item) => {
      if (deepResults === null && normQ) {
        if (!normalizeSearch(item.name).includes(normQ)) return false;
      }
      if (categoryFilter === "folder") return item.isDirectory;
      if (categoryFilter === "excel") return item.category === "excel";
      if (categoryFilter === "xml") return item.category === "xml";
      if (categoryFilter === "doc_pdf") return item.category === "pdf" || item.category === "word";
      if (categoryFilter === "image") return item.category === "image";
      if (categoryFilter === "archive") return item.category === "archive";
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      if (sortMode === "date_desc") {
        return new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime();
      }
      if (sortMode === "size_desc") {
        return b.size - a.size;
      }
      return viCollator.compare(a.name, b.name);
    });

    return sorted;
  }, [entries, deepResults, searchQuery, categoryFilter, sortMode]);

  const previewableFiles = useMemo(
    () => displayedEntries.filter((e) => !e.isDirectory),
    [displayedEntries]
  );

  const openPreview = useCallback(
    async (entry: NasEntryItem) => {
      setPreviewEntry(entry);
      setPreviewSearch("");
      setActiveSheetIdx(0);
      setImgZoom(1);
      setImgRotate(0);
      setCopiedText(false);
      setPreviewData(null);

      if (entry.category === "excel" || entry.category === "xml" || entry.category === "text") {
        setPreviewLoading(true);
        try {
          const params = new URLSearchParams({
            root: activeRoot,
            path: entry.relativePath,
            preview: "1",
          });
          const res = await fetch(`/api/nas/browse?${params.toString()}`, { cache: "no-store" });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            setPreviewData({
              kind: "error",
              message: data.message || "Không thể đọc nội dung xem trước.",
            });
          } else if (data.previewKind === "excel") {
            setPreviewData({
              kind: "excel",
              sheets: data.sheets || [],
            });
          } else if (data.previewKind === "too_large") {
            setPreviewData({
              kind: "too_large",
              message: data.message,
            });
          } else {
            setPreviewData({
              kind: "text",
              content: data.content || "",
              truncated: Boolean(data.truncated),
              collapsedBase64Count: data.collapsedBase64Count || 0,
            });
          }
        } catch (err: any) {
          setPreviewData({
            kind: "error",
            message: err?.message || "Lỗi kết nối khi tải xem trước.",
          });
        } finally {
          setPreviewLoading(false);
        }
      }
    },
    [activeRoot]
  );

  // Phím tắt Esc / Trái / Phải khi đang mở Modal xem trước
  useEffect(() => {
    if (!previewEntry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPreviewEntry(null);
      } else if (
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        document.activeElement?.tagName !== "INPUT"
      ) {
        const idx = previewableFiles.findIndex((f) => f.relativePath === previewEntry.relativePath);
        if (idx === -1) return;
        const nextIdx = e.key === "ArrowLeft" ? idx - 1 : idx + 1;
        if (nextIdx >= 0 && nextIdx < previewableFiles.length) {
          openPreview(previewableFiles[nextIdx]);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewEntry, previewableFiles, openPreview]);

  const handleEntryClick = (entry: NasEntryItem) => {
    if (entry.isDirectory) {
      setSearchQuery("");
      navigateTo(activeRoot, entry.relativePath);
    } else {
      openPreview(entry);
    }
  };

  const toggleSelectOne = (relPath: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(relPath)) next.delete(relPath);
      else next.add(relPath);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (displayedEntries.length === 0) return;
    if (selectedPaths.size === displayedEntries.length) {
      setSelectedPaths(new Set());
    } else {
      setSelectedPaths(new Set(displayedEntries.map((e) => e.relativePath)));
    }
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;

    if (!permissions.canUpload) {
      setActionError("Tài khoản của bạn không có quyền tải tệp lên ổ NAS.");
      return;
    }
    if (!isWriteUnlocked) {
      setActionError(
        "Phân vùng Backup Server D đang bật Khóa bảo vệ. Hãy bấm 'Mở khóa ghi' trên thanh công cụ trước khi tải tệp lên."
      );
      return;
    }

    setUploading(true);
    setActionError(null);
    try {
      const fd = new FormData();
      fd.set("root", activeRoot);
      fd.set("path", currentPath);
      fd.set("unlocked", isWriteUnlocked ? "1" : "0");
      for (const f of arr) {
        fd.append("files", f);
      }

      const res = await fetch("/api/nas/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setActionError(data.message || "Tải tệp lên thất bại.");
        return;
      }

      showToast(data.message || `Đã tải lên ${arr.length} tệp thành công!`);
      await fetchDirectory(activeRoot, currentPath);
    } catch (err: any) {
      setActionError(err?.message || "Lỗi kết nối khi tải tệp lên NAS.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setSubmittingModal(true);
    setActionError(null);
    try {
      const res = await fetch("/api/nas/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          root: activeRoot,
          path: currentPath,
          folderName: newFolderName.trim(),
          unlocked: isWriteUnlocked,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setActionError(data.message || "Không thể tạo thư mục.");
        return;
      }
      setMkdirModalOpen(false);
      setNewFolderName("");
      showToast(data.message || "Đã tạo thư mục mới!");
      await fetchDirectory(activeRoot, currentPath);
    } catch (err: any) {
      setActionError(err?.message || "Lỗi tạo thư mục.");
    } finally {
      setSubmittingModal(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    setSubmittingModal(true);
    setActionError(null);
    try {
      const res = await fetch("/api/nas/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "rename",
          root: activeRoot,
          path: renameTarget.relativePath,
          newName: renameValue.trim(),
          unlocked: isWriteUnlocked,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setActionError(data.message || "Không thể đổi tên.");
        return;
      }
      setRenameTarget(null);
      showToast(data.message || "Đã đổi tên thành công!");
      await fetchDirectory(activeRoot, currentPath);
    } catch (err: any) {
      setActionError(err?.message || "Lỗi đổi tên.");
    } finally {
      setSubmittingModal(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargets || deleteTargets.length === 0) return;
    setSubmittingModal(true);
    setActionError(null);
    try {
      const res = await fetch("/api/nas/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete",
          root: activeRoot,
          paths: deleteTargets.map((t) => t.relativePath),
          unlocked: isWriteUnlocked,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setActionError(data.message || "Không thể xóa mục đã chọn.");
        return;
      }
      setDeleteTargets(null);
      setSelectedPaths(new Set());
      showToast(data.message || "Đã xóa thành công!");
      await fetchDirectory(activeRoot, currentPath);
    } catch (err: any) {
      setActionError(err?.message || "Lỗi khi xóa trên NAS.");
    } finally {
      setSubmittingModal(false);
    }
  };

  const handleDownloadZip = async (pathsToZip: string[]) => {
    if (pathsToZip.length === 0) return;
    setZipping(true);
    setActionError(null);
    try {
      const res = await fetch("/api/nas/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "zip",
          root: activeRoot,
          paths: pathsToZip,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setActionError(errData.message || "Không thể nén tệp ZIP.");
        return;
      }

      const blob = await res.blob();
      const disp = res.headers.get("Content-Disposition") || "";
      const match = disp.match(/filename\*=UTF-8''([^;]+)/i);
      const fileName = match?.[1] ? decodeURIComponent(match[1]) : `NAS_${activeRoot}.zip`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`Đã tải xuống gói nén ${fileName}!`);
    } catch (err: any) {
      setActionError(err?.message || "Lỗi khi tải gói ZIP.");
    } finally {
      setZipping(false);
    }
  };

  const goParentFolder = () => {
    if (!currentPath) return;
    const parent = currentPath.includes("/")
      ? currentPath.slice(0, currentPath.lastIndexOf("/"))
      : "";
    navigateTo(activeRoot, parent);
  };

  // Lọc dòng khi xem trước Excel / XML
  const filteredExcelRows = useMemo(() => {
    const sheet = previewData?.sheets?.[activeSheetIdx];
    if (!sheet) return [];
    const q = normalizeSearch(previewSearch.trim());
    if (!q) return sheet.rows;
    return sheet.rows.filter((row, idx) => {
      if (idx === 0) return true; // Giữ dòng tiêu đề
      return row.some((cell) => normalizeSearch(cell).includes(q));
    });
  }, [previewData, activeSheetIdx, previewSearch]);

  const filteredTextLines = useMemo(() => {
    if (previewData?.kind !== "text" || !previewData.content) return [];
    const lines = previewData.content.split(/\r?\n/);
    const q = normalizeSearch(previewSearch.trim());
    if (!q) return lines.map((text, i) => ({ lineNo: i + 1, text }));
    return lines
      .map((text, i) => ({ lineNo: i + 1, text }))
      .filter((item) => normalizeSearch(item.text).includes(q));
  }, [previewData, previewSearch]);

  const previewIndex = useMemo(() => {
    if (!previewEntry) return -1;
    return previewableFiles.findIndex((f) => f.relativePath === previewEntry.relativePath);
  }, [previewEntry, previewableFiles]);

  // Nếu tài khoản không phải Admin và máy tính / IP hiện tại chưa được cấp phép -> Hiển thị màn hình Xin quyền IP/MAC
  if (accessDenied) {
    return (
      <div className="w-full min-w-0 relative">
        {toastMsg && (
          <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-lg border border-slate-700 flex items-center gap-2.5 text-xs sm:text-sm font-medium animate-in fade-in slide-in-from-bottom-3">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}
        <NasAccessDeniedGate
          denied={accessDenied}
          onApproved={() => {
            setAccessDenied(null);
            fetchDirectory(activeRoot, currentPath);
          }}
          onDeniedStateChange={setAccessDenied}
          onToast={showToast}
        />
      </div>
    );
  }

  return (
    <div
      className="space-y-4 w-full min-w-0 relative"
      onDragOver={(e) => {
        if (!permissions.canUpload || !isWriteUnlocked) return;
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingOver(false);
      }}
      onDrop={(e) => {
        if (!permissions.canUpload || !isWriteUnlocked) return;
        e.preventDefault();
        setIsDraggingOver(false);
        if (e.dataTransfer.files?.length) {
          handleUploadFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Lớp phủ kéo-thả tệp */}
      {isDraggingOver && (
        <div className="fixed inset-0 z-40 bg-indigo-950/40 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white rounded-2xl border-2 border-dashed border-indigo-500 px-10 py-8 shadow-2xl flex flex-col items-center gap-3 text-center">
            <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Upload className="w-7 h-7" />
            </div>
            <p className="text-base font-bold text-slate-900">
              Thả tệp vào đây để tải thẳng lên Ổ NAS
            </p>
            <p className="text-xs text-slate-500">
              Thư mục đích: <span className="font-semibold text-indigo-600">{currentRootInfo.shortLabel}/{currentPath || ""}</span>
            </p>
          </div>
        </div>
      )}

      {/* Thông báo Toast nổi */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-lg border border-slate-700 flex items-center gap-2.5 text-xs sm:text-sm font-medium animate-in fade-in slide-in-from-bottom-3">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 1. HEADER & CHUYỂN PHÂN VÙNG NAS */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                  Ổ NAS — Lưu trữ & Backup Dữ liệu
                </h1>
                {offlineError ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    Chưa kết nối SFTP
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Trực tuyến {connection ? `(${connection.host})` : "Synology NAS"}
                  </span>
                )}
                {deviceAccessInfo && !deviceAccessInfo.isAdmin && (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200"
                    title={`Thiết bị được duyệt: ${deviceAccessInfo.deviceLabel || "Máy hiện tại"}`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                    <span>
                      Đã duyệt IP {deviceAccessInfo.clientIp} • MAC {deviceAccessInfo.deviceCode}
                    </span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Truy cập trực tiếp dữ liệu sao lưu trên Synology DS425+ • Truyền tải Streaming không chiếm bộ nhớ máy chủ web
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Nút Quản trị Cấp quyền & Lịch sử IP/MAC dành cho Admin */}
            {permissions.canManage && (
              <button
                type="button"
                onClick={() => setAdminAccessModalOpen(true)}
                className="h-9 px-3.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Quản lý phê duyệt thiết bị (Allow / Từ chối / Thu hồi) & Lịch sử IP/MAC"
              >
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <span>Cấp quyền & Lịch sử IP/MAC</span>
                {pendingAccessCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[11px] font-extrabold animate-pulse">
                    {pendingAccessCount}
                  </span>
                )}
              </button>
            )}

            {/* Công tắc Khóa bảo vệ cho phân vùng Backup Server D */}
            {currentRootInfo?.protectedByDefault && (permissions.canUpload || permissions.canManage) && (
              <button
                type="button"
                onClick={() => setBackupUnlocked((v) => !v)}
                className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  backupUnlocked
                    ? "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
                title="Chế độ khóa bảo vệ ngăn xóa hoặc ghi đè nhầm dữ liệu gốc trên Backup Server D"
              >
                {backupUnlocked ? (
                  <>
                    <Unlock className="w-3.5 h-3.5 text-amber-600" />
                    <span>Đã mở khóa ghi</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Khóa bảo vệ: Bật</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => fetchDirectory(activeRoot, currentPath)}
              disabled={loading}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-indigo-600" : ""}`} />
              <span>Làm mới</span>
            </button>

            {permissions.canUpload && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (!isWriteUnlocked) {
                      setActionError(
                        "Phân vùng Backup Server D đang bật Khóa bảo vệ. Hãy bấm 'Khóa bảo vệ: Bật' để mở khóa trước khi tạo thư mục."
                      );
                      return;
                    }
                    setNewFolderName("");
                    setMkdirModalOpen(true);
                  }}
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Tạo thư mục</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      handleUploadFiles(e.target.files);
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => {
                    if (!isWriteUnlocked) {
                      setActionError(
                        "Phân vùng Backup Server D đang bật Khóa bảo vệ. Hãy bấm 'Khóa bảo vệ: Bật' để mở khóa trước khi tải tệp lên."
                      );
                      return;
                    }
                    fileInputRef.current?.click();
                  }}
                  className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{uploading ? "Đang tải lên..." : "Tải tệp lên"}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Chuyển đổi giữa 2 ổ NAS */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {roots.map((r) => {
              const isSelected = r.id === activeRoot;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    if (r.id !== activeRoot) {
                      setSearchQuery("");
                      navigateTo(r.id, "");
                    } else if (currentPath) {
                      navigateTo(r.id, "");
                    }
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-bold flex items-center gap-2 transition-all border cursor-pointer ${
                    isSelected
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:text-indigo-700"
                  }`}
                >
                  <HardDrive className={`w-3.5 h-3.5 ${isSelected ? "text-indigo-100" : "text-slate-400"}`} />
                  <span>{r.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                      isSelected ? "bg-indigo-500/60 text-white" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {r.remotePath}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="text-xs text-slate-500 font-medium">
            <span className="font-semibold text-slate-700">{stats.folderCount}</span> thư mục •{" "}
            <span className="font-semibold text-slate-700">{stats.fileCount}</span> tệp •{" "}
            <span className="font-semibold text-indigo-600">{formatBytes(stats.totalSizeBytes)}</span>
          </div>
        </div>
      </div>

      {/* Cảnh báo lỗi thao tác (nếu có) */}
      {actionError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-medium">{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. THANH BREADCRUMB + TÌM KIẾM + BỘ LỌC */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3 sm:p-4 space-y-3">
        {/* Đường dẫn Breadcrumb */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
          <button
            type="button"
            disabled={!currentPath}
            onClick={goParentFolder}
            className="h-7 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none text-slate-700 text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
            title="Quay lại thư mục cha"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Lùi</span>
          </button>

          <div className="flex items-center gap-1 text-xs sm:text-[13px] min-w-0">
            {breadcrumbs.map((bc, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <React.Fragment key={bc.subPath || "__root"}>
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                  <button
                    type="button"
                    onClick={() => navigateTo(activeRoot, bc.subPath)}
                    className={`px-2 py-1 rounded-md truncate max-w-[220px] transition-colors cursor-pointer ${
                      isLast
                        ? "bg-indigo-50 text-indigo-700 font-bold"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium"
                    }`}
                    title={bc.label}
                  >
                    {bc.label}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Tìm kiếm & Lọc loại tệp */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-1 border-t border-slate-100">
          <form onSubmit={handleDeepSearch} className="flex items-center gap-2 flex-1 max-w-xl">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!e.target.value.trim() && deepResults !== null) {
                    setDeepResults(null);
                  }
                }}
                placeholder="Lọc nhanh tên tệp/thư mục (hoặc bấm Tìm sâu)..."
                className="w-full h-9 pl-9 pr-8 rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:outline-none text-xs sm:text-sm text-slate-800"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setDeepResults(null);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={!searchQuery.trim() || deepSearching}
              className="h-9 px-3 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-45 text-indigo-700 text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
              title="Quét tìm trong cả các thư mục con bên dưới thư mục hiện tại"
            >
              {deepSearching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>Tìm sâu</span>
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
            {/* Bộ lọc định dạng */}
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: "Tất cả" },
                  { id: "folder", label: "Thư mục" },
                  { id: "excel", label: "Excel" },
                  { id: "xml", label: "XML" },
                  { id: "doc_pdf", label: "PDF/Word" },
                  { id: "image", label: "Ảnh" },
                  { id: "archive", label: "Nén" },
                ] as Array<{ id: CategoryFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    categoryFilter === tab.id
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Sắp xếp & Kiểu hiển thị */}
            <div className="flex items-center gap-1.5">
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="name_asc">Tên A → Z</option>
                <option value="date_desc">Mới cập nhật</option>
                <option value="size_desc">Dung lượng lớn</option>
              </select>

              <div className="flex items-center rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    viewMode === "table" ? "bg-white text-indigo-600 shadow-2xs" : "text-slate-400 hover:text-slate-700"
                  }`}
                  title="Xem dạng bảng chi tiết"
                >
                  <ListIcon className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    viewMode === "grid" ? "bg-white text-indigo-600 shadow-2xs" : "text-slate-400 hover:text-slate-700"
                  }`}
                  title="Xem dạng lưới biểu tượng"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Thanh thông báo đang ở chế độ Tìm kiếm sâu */}
        {deepResults !== null && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-indigo-50/80 border border-indigo-200 text-xs text-indigo-900">
            <span>
              Kết quả tìm sâu cho từ khóa <strong>&ldquo;{searchQuery}&rdquo;</strong>: tìm thấy{" "}
              <strong>{deepResults.length}</strong> mục
              {deepTruncated ? " (đã giới hạn 120 kết quả đầu tiên)" : ""}.
            </span>
            <button
              type="button"
              onClick={() => setDeepResults(null)}
              className="font-bold text-indigo-700 hover:underline cursor-pointer"
            >
              Quay lại thư mục hiện tại
            </button>
          </div>
        )}

        {/* Thanh thao tác hàng loạt khi đã chọn mục */}
        {selectedPaths.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs">
            <div className="flex items-center gap-2.5">
              <span className="font-bold">Đã chọn {selectedPaths.size} mục</span>
              <button
                type="button"
                onClick={() => setSelectedPaths(new Set())}
                className="text-slate-300 hover:text-white underline cursor-pointer"
              >
                Bỏ chọn
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={zipping}
                onClick={() => handleDownloadZip(Array.from(selectedPaths))}
                className="h-7 px-3 rounded-md bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {zipping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>{zipping ? "Đang nén ZIP..." : "Tải xuống .ZIP"}</span>
              </button>

              {permissions.canManage && isWriteUnlocked && (
                <button
                  type="button"
                  onClick={() => {
                    const items = displayedEntries.filter((e) => selectedPaths.has(e.relativePath));
                    if (items.length) setDeleteTargets(items);
                  }}
                  className="h-7 px-3 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa ({selectedPaths.size})</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. NỘI DUNG DANH SÁCH TỆP & THƯ MỤC */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2.5 text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
            <span className="text-xs sm:text-sm font-medium text-slate-600">
              Đang đọc danh sách tệp từ ổ NAS...
            </span>
          </div>
        ) : offlineError ? (
          <div className="p-8 sm:p-12 text-center max-w-xl mx-auto space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <HardDrive className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              Không thể kết nối trực tiếp tới Synology NAS từ môi trường hiện tại
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{offlineError}</p>
            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
              Lưu ý bảo mật: Tường lửa Synology NAS chỉ cho phép kết nối SFTP (cổng 22888) từ{" "}
              <strong>VPS chính thức (quantridaiphat.com.vn)</strong> hoặc mạng nội bộ văn phòng có khóa SSH.
            </p>
            <button
              type="button"
              onClick={() => fetchDirectory(activeRoot, currentPath)}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử kết nối lại</span>
            </button>
          </div>
        ) : displayedEntries.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <FolderOpen className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              {searchQuery || categoryFilter !== "all"
                ? "Không có tệp hoặc thư mục nào khớp bộ lọc hiện tại"
                : "Thư mục này hiện đang trống"}
            </p>
            {(searchQuery || categoryFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setCategoryFilter("all");
                  setDeepResults(null);
                }}
                className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
              >
                Xóa bộ lọc tìm kiếm
              </button>
            )}
          </div>
        ) : viewMode === "table" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="w-10 py-2.5 pl-4 pr-2">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className="text-slate-400 hover:text-indigo-600 flex items-center cursor-pointer"
                      title="Chọn / Bỏ chọn tất cả"
                    >
                      {selectedPaths.size > 0 && selectedPaths.size === displayedEntries.length ? (
                        <CheckSquare className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th className="py-2.5 px-3">Tên thư mục / Tệp tin</th>
                  <th className="py-2.5 px-3 w-28 hidden sm:table-cell">Loại</th>
                  <th className="py-2.5 px-3 w-28 text-right hidden md:table-cell">Dung lượng</th>
                  <th className="py-2.5 px-3 w-40 hidden lg:table-cell">Cập nhật</th>
                  <th className="py-2.5 pl-3 pr-4 w-36 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-[13.5px]">
                {displayedEntries.map((entry) => {
                  const isChecked = selectedPaths.has(entry.relativePath);
                  const badge = getCategoryBadge(entry);
                  const parentHint =
                    deepResults !== null && entry.relativePath.includes("/")
                      ? entry.relativePath.slice(0, entry.relativePath.lastIndexOf("/"))
                      : null;

                  return (
                    <tr
                      key={entry.relativePath}
                      onClick={() => handleEntryClick(entry)}
                      className={`group transition-colors cursor-pointer ${
                        isChecked ? "bg-indigo-50/60" : "hover:bg-slate-50/90"
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2" onClick={(e) => toggleSelectOne(entry.relativePath, e)}>
                        {isChecked ? (
                          <CheckSquare className="w-4 h-4 text-indigo-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-300 group-hover:text-slate-400" />
                        )}
                      </td>

                      <td className="py-2.5 px-3 min-w-[220px] max-w-[460px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {renderEntryIcon(entry, "w-5 h-5")}
                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate ${
                                entry.isDirectory
                                  ? "font-bold text-slate-900 group-hover:text-indigo-700"
                                  : "font-medium text-slate-800 group-hover:text-indigo-600"
                              }`}
                              title={entry.name}
                            >
                              {entry.name}
                            </p>
                            {parentHint && (
                              <p className="text-[11px] text-slate-400 truncate">
                                Trong: {parentHint}
                              </p>
                            )}
                            <p className="text-[11px] text-slate-400 md:hidden mt-0.5">
                              {entry.isDirectory ? "Thư mục" : formatBytes(entry.size)} • {entry.modifiedDisplay}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 hidden sm:table-cell">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10.5px] font-bold border ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-600 hidden md:table-cell">
                        {entry.isDirectory ? "—" : formatBytes(entry.size)}
                      </td>

                      <td className="py-2.5 px-3 text-xs text-slate-500 font-mono hidden lg:table-cell">
                        {entry.modifiedDisplay}
                      </td>

                      <td
                        className="py-2.5 pl-3 pr-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1">
                          {entry.isDirectory ? (
                            <button
                              type="button"
                              onClick={() => navigateTo(activeRoot, entry.relativePath)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                              title="Mở thư mục"
                            >
                              <FolderOpen className="w-4 h-4" />
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => openPreview(entry)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                                title="Xem trước"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <a
                                href={buildStreamUrl(activeRoot, entry.relativePath, true)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
                                title="Tải xuống trực tiếp"
                              >
                                <Download className="w-4 h-4" />
                              </a>
                            </>
                          )}

                          {permissions.canManage && isWriteUnlocked && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenameTarget(entry);
                                  setRenameValue(entry.name);
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer"
                                title="Đổi tên"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTargets([entry])}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title="Xóa"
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
              </tbody>
            </table>
          </div>
        ) : (
          /* Chế độ xem dạng Lưới (Grid) */
          <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
            {displayedEntries.map((entry) => {
              const isChecked = selectedPaths.has(entry.relativePath);
              return (
                <div
                  key={entry.relativePath}
                  onClick={() => handleEntryClick(entry)}
                  className={`group relative rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-all cursor-pointer ${
                    isChecked
                      ? "border-indigo-400 bg-indigo-50/50 shadow-xs"
                      : "border-slate-200 hover:border-indigo-300 hover:shadow-xs bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={(e) => toggleSelectOne(entry.relativePath, e)}
                      className="text-slate-300 hover:text-indigo-600 cursor-pointer"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>

                    {!entry.isDirectory && (
                      <a
                        href={buildStreamUrl(activeRoot, entry.relativePath, true)}
                        onClick={(e) => e.stopPropagation()}
                        className="p-1 rounded-md text-slate-400 hover:text-emerald-600 hover:bg-emerald-50"
                        title="Tải xuống"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  <div className="flex flex-col items-center text-center gap-2 py-1">
                    {entry.category === "image" ? (
                      <div className="w-full h-20 rounded-lg bg-slate-100 overflow-hidden flex items-center justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={buildStreamUrl(activeRoot, entry.relativePath, false)}
                          alt={entry.name}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-slate-50 flex items-center justify-center">
                        {renderEntryIcon(entry, "w-7 h-7")}
                      </div>
                    )}
                    <p
                      className="text-xs font-semibold text-slate-800 line-clamp-2 break-all leading-snug"
                      title={entry.name}
                    >
                      {entry.name}
                    </p>
                  </div>

                  <div className="text-[10.5px] text-slate-400 flex items-center justify-between border-t border-slate-100 pt-1.5">
                    <span>{entry.isDirectory ? "Thư mục" : formatBytes(entry.size)}</span>
                    <span>{entry.modifiedDisplay.split(" ")[0]}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* MODAL TẠO THƯ MỤC MỚI */}
      {/* =================================================================== */}
      {mkdirModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateFolder}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-indigo-600" />
                Tạo thư mục mới trên NAS
              </h3>
              <button
                type="button"
                onClick={() => setMkdirModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-500">
                Vị trí tạo:{" "}
                <span className="font-mono font-semibold text-slate-700">
                  {currentRootInfo.remotePath}/{currentPath}
                </span>
              </p>
              <input
                type="text"
                autoFocus
                required
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Nhập tên thư mục mới..."
                className="w-full h-10 px-3 rounded-lg border border-slate-300 focus:border-indigo-500 focus:outline-none text-sm"
              />
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMkdirModalOpen(false)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submittingModal || !newFolderName.trim()}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {submittingModal ? "Đang tạo..." : "Tạo thư mục"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL ĐỔI TÊN */}
      {/* =================================================================== */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleRenameSubmit}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Pencil className="w-4 h-4 text-amber-600" />
                Đổi tên mục trên NAS
              </h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <input
                type="text"
                autoFocus
                required
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 focus:border-indigo-500 focus:outline-none text-sm"
              />
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submittingModal || !renameValue.trim()}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {submittingModal ? "Đang lưu..." : "Lưu tên mới"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL XÁC NHẬN XÓA (CHỈ ADMIN) */}
      {/* =================================================================== */}
      {deleteTargets && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2.5 text-rose-600">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="text-sm font-bold">Xác nhận xóa vĩnh viễn trên ổ NAS</h3>
            </div>
            <div className="p-5 space-y-3 text-xs sm:text-sm text-slate-700">
              <p>
                Bạn sắp xóa <strong>{deleteTargets.length}</strong> mục khỏi phân vùng{" "}
                <strong>{currentRootInfo.label}</strong>:
              </p>
              <ul className="max-h-36 overflow-y-auto bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1 text-xs font-mono">
                {deleteTargets.map((item) => (
                  <li key={item.relativePath} className="truncate">
                    • {item.isDirectory ? "[Thư mục] " : ""}
                    {item.name}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-rose-600 font-medium">
                Thao tác này xóa trực tiếp trên Synology NAS và không thể hoàn tác từ web.
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargets(null)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Giữ lại
              </button>
              <button
                type="button"
                disabled={submittingModal}
                onClick={handleConfirmDelete}
                className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {submittingModal ? "Đang xóa..." : "Xác nhận xóa"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL XEM TRƯỚC TRỰC TIẾP (ẢNH / PDF / EXCEL / XML / TEXT) */}
      {/* =================================================================== */}
      {previewEntry && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">
            {/* Header Xem trước */}
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                {renderEntryIcon(previewEntry, "w-5 h-5")}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate max-w-[260px] sm:max-w-lg" title={previewEntry.name}>
                    {previewEntry.name}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {formatBytes(previewEntry.size)} • Cập nhật: {previewEntry.modifiedDisplay}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {/* Chuyển nhanh tệp trước / sau */}
                {previewableFiles.length > 1 && previewIndex !== -1 && (
                  <div className="flex items-center gap-1 mr-1">
                    <button
                      type="button"
                      disabled={previewIndex <= 0}
                      onClick={() => openPreview(previewableFiles[previewIndex - 1])}
                      className="h-8 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-xs flex items-center cursor-pointer"
                      title="Tệp trước (Phím ←)"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-[11px] font-mono text-slate-500 px-1">
                      {previewIndex + 1}/{previewableFiles.length}
                    </span>
                    <button
                      type="button"
                      disabled={previewIndex >= previewableFiles.length - 1}
                      onClick={() => openPreview(previewableFiles[previewIndex + 1])}
                      className="h-8 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-xs flex items-center cursor-pointer"
                      title="Tệp kế tiếp (Phím →)"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {previewEntry.category === "image" && (
                  <div className="hidden sm:flex items-center gap-1 mr-1">
                    <button
                      type="button"
                      onClick={() => setImgZoom((z) => Math.max(0.4, +(z - 0.25).toFixed(2)))}
                      className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                      title="Thu nhỏ"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-mono text-slate-600 w-12 text-center">
                      {Math.round(imgZoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setImgZoom((z) => Math.min(3.5, +(z + 0.25).toFixed(2)))}
                      className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                      title="Phóng to"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setImgRotate((r) => (r + 90) % 360)}
                      className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                      title="Xoay 90°"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {(previewEntry.category === "pdf" || previewEntry.category === "image") && (
                  <a
                    href={buildStreamUrl(activeRoot, previewEntry.relativePath, false)}
                    target="_blank"
                    rel="noreferrer"
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold hidden sm:inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Tab mới</span>
                  </a>
                )}

                <a
                  href={buildStreamUrl(activeRoot, previewEntry.relativePath, true)}
                  className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải xuống</span>
                </a>

                <button
                  type="button"
                  onClick={() => setPreviewEntry(null)}
                  className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center text-slate-500 cursor-pointer"
                  title="Đóng (Esc)"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Thân Xem trước */}
            <div className="flex-1 min-h-0 overflow-hidden flex flex-col bg-slate-100">
              {previewEntry.category === "image" ? (
                <div className="flex-1 overflow-auto bg-slate-900 flex items-center justify-center p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={buildStreamUrl(activeRoot, previewEntry.relativePath, false)}
                    alt={previewEntry.name}
                    style={{
                      transform: `scale(${imgZoom}) rotate(${imgRotate}deg)`,
                      transition: "transform 150ms ease",
                    }}
                    className="max-w-full max-h-full object-contain rounded shadow-lg"
                  />
                </div>
              ) : previewEntry.category === "pdf" ? (
                <iframe
                  src={buildStreamUrl(activeRoot, previewEntry.relativePath, false)}
                  title={previewEntry.name}
                  className="w-full h-full border-0 bg-white"
                />
              ) : previewLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-2.5 text-slate-500">
                  <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
                  <span className="text-xs sm:text-sm font-medium">
                    Đang đọc dữ liệu xem trước từ ổ NAS...
                  </span>
                </div>
              ) : previewData?.kind === "excel" && previewData.sheets ? (
                <div className="flex-1 min-h-0 flex flex-col bg-white">
                  {/* Thanh chọn Sheet + Tìm dòng trong Excel */}
                  <div className="px-4 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-1 overflow-x-auto">
                      {previewData.sheets.map((sh, idx) => (
                        <button
                          key={sh.name}
                          type="button"
                          onClick={() => setActiveSheetIdx(idx)}
                          className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                            idx === activeSheetIdx
                              ? "bg-emerald-600 text-white"
                              : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {sh.name}
                        </button>
                      ))}
                    </div>

                    <div className="relative w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={previewSearch}
                        onChange={(e) => setPreviewSearch(e.target.value)}
                        placeholder="Lọc nhanh dòng trong bảng..."
                        className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  {previewData.sheets[activeSheetIdx]?.rowLimitReached && (
                    <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-[11.5px] text-amber-800">
                      Đang hiển thị 250 dòng đầu tiên của Sheet để xem nhanh. Bấm{" "}
                      <strong>Tải xuống</strong> để mở toàn bộ bảng tính trên Excel.
                    </div>
                  )}

                  <div className="flex-1 overflow-auto">
                    <table className="w-full border-collapse text-xs">
                      <tbody>
                        {filteredExcelRows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={
                              rIdx === 0
                                ? "bg-slate-100 font-bold text-slate-800 sticky top-0 z-10 shadow-2xs"
                                : "border-b border-slate-100 hover:bg-emerald-50/40 text-slate-700"
                            }
                          >
                            <td className="px-2.5 py-1.5 border-r border-slate-200 bg-slate-50 text-slate-400 font-mono text-right w-10 select-none">
                              {rIdx + 1}
                            </td>
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="px-3 py-1.5 border-r border-slate-100 whitespace-nowrap max-w-[320px] truncate"
                                title={cell}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : previewData?.kind === "text" ? (
                <div className="flex-1 min-h-0 flex flex-col bg-slate-950 text-slate-100">
                  <div className="px-4 py-2 border-b border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span>{filteredTextLines.length} dòng hiển thị</span>
                      {previewData.collapsedBase64Count ? (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          Đã rút gọn {previewData.collapsedBase64Count} khối ảnh Base64 để đọc nhanh
                        </span>
                      ) : null}
                      {previewData.truncated ? (
                        <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                          Hiển thị 768 KB đầu tiên — Tải tệp gốc để xem trọn vẹn
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative w-56">
                        <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={previewSearch}
                          onChange={(e) => setPreviewSearch(e.target.value)}
                          placeholder="Tìm mã HV, CCCD, thẻ XML..."
                          className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-700 bg-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (!previewData.content) return;
                          navigator.clipboard.writeText(previewData.content);
                          setCopiedText(true);
                          setTimeout(() => setCopiedText(false), 2000);
                        }}
                        className="h-8 px-2.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedText ? "Đã chép" : "Sao chép"}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed">
                    {filteredTextLines.map((line) => (
                      <div key={line.lineNo} className="flex hover:bg-slate-900/90">
                        <span className="w-12 pr-3 text-right text-slate-600 select-none shrink-0">
                          {line.lineNo}
                        </span>
                        <span className="whitespace-pre-wrap break-all text-slate-200">
                          {line.text}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 bg-white">
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center">
                    {renderEntryIcon(previewEntry, "w-8 h-8")}
                  </div>
                  <h4 className="text-sm sm:text-base font-bold text-slate-900">
                    {previewEntry.name}
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-500 max-w-md">
                    {previewData?.message ||
                      `Định dạng tệp ${previewEntry.extension || "này"} (${formatBytes(
                        previewEntry.size
                      )}) được tải trực tiếp về máy để mở bằng phần mềm chuyên dụng.`}
                  </p>
                  <a
                    href={buildStreamUrl(activeRoot, previewEntry.relativePath, true)}
                    className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs"
                  >
                    <Download className="w-4 h-4" />
                    <span>Tải xuống tệp ({formatBytes(previewEntry.size)})</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL QUẢN TRỊ CẤP QUYỀN & LỊCH SỬ IP/MAC (CHỈ ADMIN) */}
      {/* =================================================================== */}
      {permissions.canManage && (
        <NasAdminAccessModal
          open={adminAccessModalOpen}
          onClose={() => setAdminAccessModalOpen(false)}
          onPendingCountChange={setPendingAccessCount}
          onToast={showToast}
        />
      )}
    </div>
  );
}

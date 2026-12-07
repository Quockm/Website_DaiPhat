"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import * as XLSX from "xlsx";
import {
  Package,
  Search,
  Plus,
  Archive,
  ExternalLink,
  RotateCcw,
  Trash2,
  UserSearch,
  LogOut,
  Edit2,
  RefreshCw,
  FileSpreadsheet,
  Upload,
  Sparkles,
  FolderInput,
  AlertTriangle,
  Clock,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { toDmyDash } from "@/lib/date-utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getAbsentRecords,
  addAbsentRecord,
  returnAbsentRecord,
  deleteAbsentRecord,
  searchStudentsByCCCD,
  updateAbsentRecord,
  bulkCheckoutAbsentRecords,
  bulkAssignStorageLocation,
  bulkDeleteAbsentRecords,
  previewExamFailuresForSync,
  syncExamFailuresToInventory,
  importAbsentRecordsBatch,
} from "@/actions/absent/absent.actions";
import { getStorageLocations } from "@/actions/absent/storage.actions";
import { getExamSchedules } from "@/actions/exam-schedules.actions";

interface AbsentInventoryTabProps {
  type: "TN" | "SH";
  title: string;
}

type QuickStatusFilter = "ALL" | "IN_STOCK" | "UNASSIGNED" | "CHECKED_OUT" | "OVERDUE";

const HANG_OPTIONS = [
  "A1",
  "A",
  "A2",
  "B",
  "B.01",
  "B-TD",
  "B-SS",
  "B1",
  "B2",
  "C1",
  "C",
  "D2",
  "D",
  "E",
  "FC",
];

const RESULT_OPTIONS = [
  "Vắng LT",
  "Vắng MP",
  "Vắng Hình",
  "Vắng Đường",
  "Vắng SH",
  "Rớt LT",
  "Rớt MP",
  "Rớt Hình",
  "Rớt Đường",
  "Rớt SH",
  "Vắng",
  "Rớt",
];

function formatSafeDate(val?: string | Date | null): string {
  if (!val) return "---";
  if (val instanceof Date) return toDmyDash(val) || "---";
  const formatted = toDmyDash(String(val));
  return formatted || String(val);
}

function extractTeacherName(r: any): string {
  if (r.gv && String(r.gv).trim()) return String(r.gv).trim();
  const noteStr = String(r.note || "");
  const m = noteStr.match(/Giáo viên:\s*([^.\n;|]+)/i);
  return m ? m[1].trim() : "";
}

function cleanNoteWithoutTeacher(r: any): string {
  const noteStr = String(r.note || "").trim();
  if (!noteStr) return "";
  return noteStr.replace(/Giáo viên:\s*[^.\n;|]+\.?\s*/gi, "").trim();
}

function getDaysInStock(r: any): number {
  if (r.status !== "Đang lưu kho" || !r.created_at) return 0;
  const created = new Date(r.created_at).getTime();
  if (Number.isNaN(created)) return 0;
  return Math.max(0, Math.floor((Date.now() - created) / 86400000));
}

function dmyToTimestamp(dmy: string): number {
  const m = dmy.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return 0;
  return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime();
}

export function AbsentInventoryTab({ type, title }: AbsentInventoryTabProps) {
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Pagination
  const [search, setSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickStatusFilter>("ALL");
  const [examDateFilter, setExamDateFilter] = useState("");
  const [hangFilter, setHangFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [gvFilter, setGvFilter] = useState("");
  const [pageSize, setPageSize] = useState(50);
  const [currentPage, setCurrentPage] = useState(1);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);

  // Batch selection
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Modals
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isUpdateLocationOpen, setIsUpdateLocationOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isReturnOpen, setIsReturnOpen] = useState(false);
  const [isBulkAssignOpen, setIsBulkAssignOpen] = useState(false);
  const [isSyncOpen, setIsSyncOpen] = useState(false);

  const [selectedRecord, setSelectedRecord] = useState<any>(null);
  const [checkoutTargetIds, setCheckoutTargetIds] = useState<number[]>([]);
  const [checkoutDate, setCheckoutDate] = useState("");
  const [pushToRetakeQueue, setPushToRetakeQueue] = useState(true);
  const [submittingAction, setSubmittingAction] = useState(false);

  const [bulkLocation, setBulkLocation] = useState("");
  const [returnLocation, setReturnLocation] = useState("");

  // Sync from Exam Results Modal State
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncCandidates, setSyncCandidates] = useState<any[]>([]);
  const [syncSelectedCccds, setSyncSelectedCccds] = useState<Set<string>>(new Set());
  const [syncSearch, setSyncSearch] = useState("");
  const [syncDateFilter, setSyncDateFilter] = useState("");
  const [syncDefaultLocation, setSyncDefaultLocation] = useState("");

  const excelInputRef = useRef<HTMLInputElement>(null);
  const [importingExcel, setImportingExcel] = useState(false);

  const [formData, setFormData] = useState({
    cccd: "",
    sbd: "",
    name: "",
    hang: "B",
    original_exam_date: "",
    result: "Vắng LT",
    storage_location: "",
    note: "",
    gv: "",
  });

  const [editFormData, setEditFormData] = useState({
    name: "",
    cccd: "",
    hang: "",
    original_exam_date: "",
    result: "",
    storage_location: "",
    note: "",
    gv: "",
  });

  const [storageLocations, setStorageLocations] = useState<any[]>([]);
  const [showStorageSuggestions, setShowStorageSuggestions] = useState(false);
  const storageWrapperRef = useRef<HTMLDivElement>(null);

  const [studentSuggestions, setStudentSuggestions] = useState<any[]>([]);
  const [showStudentSuggestions, setShowStudentSuggestions] = useState(false);
  const cccdWrapperRef = useRef<HTMLDivElement>(null);

  const [showUpdateStorageSuggestions, setShowUpdateStorageSuggestions] = useState(false);
  const updateStorageWrapperRef = useRef<HTMLDivElement>(null);

  const [schedules, setSchedules] = useState<any[]>([]);
  const [showScheduleSuggestions, setShowScheduleSuggestions] = useState(false);
  const scheduleWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadData();
    loadStorageLocations();
    loadExamSchedules();
    setSelectedIds(new Set());
    setCurrentPage(1);
  }, [type]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, quickFilter, examDateFilter, hangFilter, locationFilter, gvFilter, pageSize]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (storageWrapperRef.current && !storageWrapperRef.current.contains(event.target as Node)) {
        setShowStorageSuggestions(false);
      }
      if (cccdWrapperRef.current && !cccdWrapperRef.current.contains(event.target as Node)) {
        setShowStudentSuggestions(false);
      }
      if (
        updateStorageWrapperRef.current &&
        !updateStorageWrapperRef.current.contains(event.target as Node)
      ) {
        setShowUpdateStorageSuggestions(false);
      }
      if (scheduleWrapperRef.current && !scheduleWrapperRef.current.contains(event.target as Node)) {
        setShowScheduleSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const loadData = async () => {
    setLoading(true);
    const res = await getAbsentRecords(type);
    if (res.success) {
      setRecords(res.data || []);
    }
    setLoading(false);
  };

  const loadStorageLocations = async () => {
    const res = await getStorageLocations();
    if (res.success) setStorageLocations(res.data || []);
  };

  const loadExamSchedules = async () => {
    const res = await getExamSchedules(type);
    if (res.success) {
      setSchedules(res.data || []);
    }
  };

  // Enriched records with normalized teacher, formatted exam dates & days in stock
  const enrichedRecords = useMemo(() => {
    return records.map((r) => ({
      ...r,
      _gv: extractTeacherName(r),
      _cleanNote: cleanNoteWithoutTeacher(r),
      _daysInStock: getDaysInStock(r),
      _isUnassigned: r.status === "Đang lưu kho" && !String(r.storage_location || "").trim(),
      _origDateDmy: r.original_exam_date ? toDmyDash(String(r.original_exam_date)) || String(r.original_exam_date).trim() : "",
      _targetDateDmy: r.target_exam_date ? toDmyDash(String(r.target_exam_date)) || String(r.target_exam_date).trim() : "",
    }));
  }, [records]);

  const distinctExamDates = useMemo(() => {
    const set = new Set<string>();
    for (const r of enrichedRecords) {
      if (r._origDateDmy && r._origDateDmy !== "---") set.add(r._origDateDmy);
    }
    return Array.from(set).sort((a, b) => dmyToTimestamp(b) - dmyToTimestamp(a));
  }, [enrichedRecords]);

  const kpiStats = useMemo(() => {
    let inStock = 0;
    let unassigned = 0;
    let checkedOut = 0;
    let overdue = 0;
    for (const r of enrichedRecords) {
      if (r.status === "Đang lưu kho") {
        inStock++;
        if (r._isUnassigned) unassigned++;
        if (r._daysInStock >= 60) overdue++;
      } else {
        checkedOut++;
      }
    }
    return {
      total: enrichedRecords.length,
      inStock,
      unassigned,
      checkedOut,
      overdue,
    };
  }, [enrichedRecords]);

  const distinctHangs = useMemo(() => {
    return Array.from(
      new Set(enrichedRecords.map((r) => String(r.hang || "").trim()).filter(Boolean))
    ).sort();
  }, [enrichedRecords]);

  const distinctTeachers = useMemo(() => {
    return Array.from(
      new Set(enrichedRecords.map((r) => r._gv).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, "vi"));
  }, [enrichedRecords]);

  const distinctUsedLocations = useMemo(() => {
    const fromMaster = storageLocations.map((l) => String(l.name || "").trim());
    const fromRecords = enrichedRecords.map((r) => String(r.storage_location || "").trim());
    return Array.from(new Set([...fromMaster, ...fromRecords].filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, "vi", { numeric: true })
    );
  }, [storageLocations, enrichedRecords]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedRecords.filter((r) => {
      if (quickFilter === "IN_STOCK" && r.status !== "Đang lưu kho") return false;
      if (quickFilter === "UNASSIGNED" && !r._isUnassigned) return false;
      if (quickFilter === "CHECKED_OUT" && r.status === "Đang lưu kho") return false;
      if (quickFilter === "OVERDUE" && !(r.status === "Đang lưu kho" && r._daysInStock >= 60)) {
        return false;
      }

      if (examDateFilter && r._origDateDmy !== examDateFilter && r._targetDateDmy !== examDateFilter) {
        return false;
      }
      if (hangFilter && String(r.hang || "").trim() !== hangFilter) return false;
      if (locationFilter === "__UNASSIGNED__") {
        if (!r._isUnassigned) return false;
      } else if (
        locationFilter &&
        String(r.storage_location || "").trim().toUpperCase() !== locationFilter.toUpperCase()
      ) {
        return false;
      }
      if (gvFilter && r._gv !== gvFilter) return false;

      if (!q) return true;
      return (
        r.name?.toLowerCase().includes(q) ||
        r.cccd?.toLowerCase().includes(q) ||
        r.sbd?.toLowerCase().includes(q) ||
        r.storage_location?.toLowerCase().includes(q) ||
        r._gv?.toLowerCase().includes(q) ||
        r.result?.toLowerCase().includes(q)
      );
    });
  }, [enrichedRecords, search, quickFilter, hangFilter, locationFilter, gvFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedRecords = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, safePage, pageSize]);

  // Selection helpers
  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isCurrentPageAllSelected =
    pagedRecords.length > 0 && pagedRecords.every((r) => selectedIds.has(r.id));

  const toggleSelectCurrentPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (isCurrentPageAllSelected) {
        for (const r of pagedRecords) next.delete(r.id);
      } else {
        for (const r of pagedRecords) next.add(r.id);
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(filteredRecords.map((r) => r.id)));
  };

  // Student Autocomplete in Add Dialog
  const handleStudentSearch = async (val: string) => {
    setFormData({ ...formData, cccd: val });
    if (val.trim().length >= 2) {
      const res = await searchStudentsByCCCD(val, type);
      if (res.success && res.data && res.data.length > 0) {
        setStudentSuggestions(res.data);
        setShowStudentSuggestions(true);
      } else {
        setStudentSuggestions([]);
      }
    } else {
      setStudentSuggestions([]);
      setShowStudentSuggestions(false);
    }
  };

  const handleSelectStudent = (student: any) => {
    setFormData({
      ...formData,
      cccd: student.cccd || "",
      sbd: student.sbd || "",
      name: student.name || "",
      hang: student.hang || "B",
      original_exam_date: student.original_exam_date || "",
      result: student.result || "Vắng LT",
      gv: student.gv || "",
    });
    setShowStudentSuggestions(false);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) return alert("Vui lòng nhập họ tên học viên!");
    setSubmittingAction(true);
    const res = await addAbsentRecord({ ...formData, type });
    setSubmittingAction(false);
    if (res.success) {
      setIsAddOpen(false);
      setFormData({
        cccd: "",
        sbd: "",
        name: "",
        hang: "B",
        original_exam_date: "",
        result: "Vắng LT",
        storage_location: "",
        note: "",
        gv: "",
      });
      loadData();
      loadStorageLocations();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const openSingleCheckout = (r: any) => {
    setSelectedRecord(r);
    setCheckoutTargetIds([r.id]);
    setCheckoutDate("");
    setPushToRetakeQueue(true);
    setIsCheckoutOpen(true);
  };

  const openBulkCheckout = () => {
    const inStockSelected = enrichedRecords
      .filter((r) => selectedIds.has(r.id) && r.status === "Đang lưu kho")
      .map((r) => r.id);
    if (inStockSelected.length === 0) {
      alert("Vui lòng chọn ít nhất 1 hồ sơ đang lưu kho để xuất kho!");
      return;
    }
    setSelectedRecord(null);
    setCheckoutTargetIds(inStockSelected);
    setCheckoutDate("");
    setPushToRetakeQueue(true);
    setIsCheckoutOpen(true);
  };

  const handleConfirmCheckout = async () => {
    if (checkoutTargetIds.length === 0) return;
    if (!checkoutDate) return alert("Vui lòng chọn ngày thi mới!");
    setSubmittingAction(true);
    const res = await bulkCheckoutAbsentRecords(
      checkoutTargetIds,
      checkoutDate,
      pushToRetakeQueue
    );
    setSubmittingAction(false);
    if (res.success) {
      setIsCheckoutOpen(false);
      setSelectedRecord(null);
      setCheckoutTargetIds([]);
      setSelectedIds(new Set());
      setCheckoutDate("");
      await loadData();
      await loadStorageLocations();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleBulkAssignSubmit = async () => {
    if (selectedIds.size === 0) return;
    if (!bulkLocation.trim()) return alert("Vui lòng nhập hoặc chọn ngăn xếp lưu trữ!");
    setSubmittingAction(true);
    const res = await bulkAssignStorageLocation(Array.from(selectedIds), bulkLocation.trim());
    setSubmittingAction(false);
    if (res.success) {
      setIsBulkAssignOpen(false);
      setBulkLocation("");
      setSelectedIds(new Set());
      await loadData();
      await loadStorageLocations();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn xóa vĩnh viễn ${selectedIds.size} hồ sơ đã chọn khỏi danh sách?`
      )
    ) {
      return;
    }
    setSubmittingAction(true);
    const res = await bulkDeleteAbsentRecords(Array.from(selectedIds));
    setSubmittingAction(false);
    if (res.success) {
      setSelectedIds(new Set());
      await loadData();
      await loadStorageLocations();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleReturn = async () => {
    if (!selectedRecord) return;
    if (!returnLocation.trim()) return alert("Vui lòng nhập vị trí lưu kho!");
    setSubmittingAction(true);
    const res = await returnAbsentRecord(selectedRecord.id, returnLocation.trim());
    setSubmittingAction(false);
    if (res.success) {
      setIsReturnOpen(false);
      setSelectedRecord(null);
      setReturnLocation("");
      await loadData();
      await loadStorageLocations();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleDeleteOne = async (id: number) => {
    if (window.confirm("Bạn có chắc chắn muốn xoá hồ sơ này?")) {
      const res = await deleteAbsentRecord(id);
      if (res.success) {
        await loadData();
        await loadStorageLocations();
      } else {
        alert("Lỗi: " + res.error);
      }
    }
  };

  const handleUpdateRecord = async () => {
    if (!selectedRecord) return;
    if (!editFormData.name) return alert("Vui lòng nhập tên học viên!");
    setSubmittingAction(true);
    const res = await updateAbsentRecord(selectedRecord.id, editFormData);
    setSubmittingAction(false);
    if (res.success) {
      setIsUpdateLocationOpen(false);
      setSelectedRecord(null);
      await loadData();
      await loadStorageLocations();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  // 1-Click Sync from Exam Results
  const openSyncModal = async () => {
    setIsSyncOpen(true);
    setSyncLoading(true);
    setSyncSearch("");
    setSyncDateFilter("");
    const res = await previewExamFailuresForSync(type);
    if (res.success) {
      const list = res.data || [];
      setSyncCandidates(list);
      setSyncSelectedCccds(new Set(list.map((c: any) => c.cccd)));
    } else {
      alert("Lỗi quét kết quả thi: " + res.error);
      setSyncCandidates([]);
    }
    setSyncLoading(false);
  };

  const syncDates = useMemo(() => {
    return Array.from(
      new Set(syncCandidates.map((c) => c.original_exam_date).filter(Boolean))
    );
  }, [syncCandidates]);

  const filteredSyncCandidates = useMemo(() => {
    const q = syncSearch.trim().toLowerCase();
    return syncCandidates.filter((c) => {
      if (syncDateFilter && c.original_exam_date !== syncDateFilter) return false;
      if (!q) return true;
      return (
        c.name?.toLowerCase().includes(q) ||
        c.cccd?.toLowerCase().includes(q) ||
        c.gv?.toLowerCase().includes(q)
      );
    });
  }, [syncCandidates, syncDateFilter, syncSearch]);

  const handleConfirmSync = async () => {
    const toImport = filteredSyncCandidates.filter((c) => syncSelectedCccds.has(c.cccd));
    if (toImport.length === 0) {
      return alert("Vui lòng chọn ít nhất 1 học viên để đưa vào kho Vắng/Rớt!");
    }
    setSubmittingAction(true);
    const res = await syncExamFailuresToInventory(type, toImport, syncDefaultLocation);
    setSubmittingAction(false);
    if (res.success) {
      setIsSyncOpen(false);
      alert(`Đã đồng bộ ${res.count} hồ sơ Vắng/Rớt vào kho thành công!`);
      await loadData();
      await loadStorageLocations();
    } else {
      alert("Lỗi đồng bộ: " + res.error);
    }
  };

  // Excel Export & Import
  const handleExportExcel = () => {
    if (filteredRecords.length === 0) {
      return alert("Không có hồ sơ nào trong bộ lọc hiện tại để xuất Excel!");
    }
    const rows = filteredRecords.map((r, idx) => ({
      STT: idx + 1,
      "Họ và Tên": r.name || "",
      CCCD: r.cccd || "",
      SBD: r.sbd || "",
      Hạng: r.hang || "",
      "Giáo Viên": r._gv || "",
      "Kỳ thi cũ": formatSafeDate(r.original_exam_date),
      "Tình trạng VR": r.result || "",
      "Trạng thái kho": r.status || "",
      "Vị trí lưu trữ": r.storage_location || "Chưa xếp ngăn",
      "Ngày nhập kho": formatSafeDate(r.created_at),
      "Số ngày tồn": r.status === "Đang lưu kho" ? r._daysInStock : "",
      "Ngày xuất kho": r.checkout_date ? formatSafeDate(r.checkout_date) : "",
      "Kỳ thi lại": r.target_exam_date ? formatSafeDate(r.target_exam_date) : "",
      "Ghi chú": r._cleanNote || "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `VR_${type}`);
    XLSX.writeFile(wb, `Ho_So_Vang_Rot_${type}_${toDmyDash(new Date())}.xlsx`);
  };

  const handleImportExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingExcel(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows: any[][] = XLSX.utils.sheet_to_json(ws, {
        header: 1,
        raw: false,
        defval: "",
      });

      let headerIdx = 0;
      for (let i = 0; i < Math.min(10, rawRows.length); i++) {
        const joined = (rawRows[i] || []).map((c) => String(c || "").toUpperCase()).join(" ");
        if (joined.includes("CCCD") || joined.includes("HỌ") || joined.includes("TÊN")) {
          headerIdx = i;
          break;
        }
      }

      const headers = (rawRows[headerIdx] || []).map((h) => String(h || "").toUpperCase().trim());
      const findCol = (preds: string[]) => headers.findIndex((h) => preds.some((p) => h.includes(p)));

      const iName = findCol(["HỌ VÀ TÊN", "HỌ TÊN", "TÊN"]);
      const iCccd = findCol(["CCCD", "CMND", "CĂN CƯỚC"]);
      const iSbd = findCol(["SBD", "BÁO DANH"]);
      const iHang = findCol(["HẠNG"]);
      const iDate = findCol(["KỲ THI CŨ", "NGÀY THI"]);
      const iResult = findCol(["TÌNH TRẠNG", "KẾT QUẢ", "LÝ DO"]);
      const iLoc = findCol(["VỊ TRÍ", "NGĂN XẾP", "CỤC", "TỦ"]);
      const iGv = findCol(["GIÁO VIÊN", "GV"]);
      const iNote = findCol(["GHI CHÚ"]);

      if (iName === -1) {
        alert("Không tìm thấy cột 'Họ và Tên' trong file Excel!");
        return;
      }

      const parsed: any[] = [];
      for (let i = headerIdx + 1; i < rawRows.length; i++) {
        const r = rawRows[i];
        if (!r || !r[iName]) continue;
        parsed.push({
          name: String(r[iName]).trim(),
          cccd: iCccd !== -1 ? String(r[iCccd] || "").trim() : "",
          sbd: iSbd !== -1 ? String(r[iSbd] || "").trim() : "",
          hang: iHang !== -1 ? String(r[iHang] || "B").trim() : "B",
          original_exam_date: iDate !== -1 ? String(r[iDate] || "").trim() : "",
          result: iResult !== -1 ? String(r[iResult] || "Vắng/Rớt").trim() : "Vắng/Rớt",
          storage_location: iLoc !== -1 ? String(r[iLoc] || "").trim() : "",
          gv: iGv !== -1 ? String(r[iGv] || "").trim() : "",
          note: iNote !== -1 ? String(r[iNote] || "").trim() : "",
        });
      }

      const res = await importAbsentRecordsBatch(type, parsed);
      if (res.success) {
        alert(`Đã nhập thành công ${res.count} hồ sơ vào kho Vắng/Rớt!`);
        await loadData();
        await loadStorageLocations();
      } else {
        alert("Lỗi nhập Excel: " + res.error);
      }
    } catch (err: any) {
      alert("Lỗi đọc file Excel: " + err?.message);
    } finally {
      setImportingExcel(false);
      if (excelInputRef.current) excelInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-4 min-w-0">
      {/* 5 Minimal Monochrome KPI Filter Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
        {[
          {
            id: "ALL" as QuickStatusFilter,
            label: "Tổng hồ sơ VR",
            value: kpiStats.total,
            sub: "Toàn bộ danh sách",
          },
          {
            id: "IN_STOCK" as QuickStatusFilter,
            label: "Đang lưu kho",
            value: kpiStats.inStock,
            sub: "Hiện có trong kho",
          },
          {
            id: "UNASSIGNED" as QuickStatusFilter,
            label: "Chưa xếp ngăn",
            value: kpiStats.unassigned,
            sub: "Chờ gán tủ / cục",
          },
          {
            id: "CHECKED_OUT" as QuickStatusFilter,
            label: "Đã xuất kho",
            value: kpiStats.checkedOut,
            sub: "Đã xếp kỳ thi lại",
          },
          {
            id: "OVERDUE" as QuickStatusFilter,
            label: "Tồn kho > 60 ngày",
            value: kpiStats.overdue,
            sub: "Cần nhắc thi lại",
          },
        ].map((card, idx) => {
          const isActive = quickFilter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setQuickFilter(isActive && card.id !== "ALL" ? "ALL" : card.id)}
              className={`${
                idx === 4 ? "col-span-2 sm:col-span-1" : ""
              } text-left bg-white p-3.5 sm:p-4 rounded-xl border transition-all cursor-pointer min-w-0 ${
                isActive
                  ? "border-slate-800 bg-slate-50/90 ring-1 ring-slate-900/10 shadow-xs"
                  : "border-slate-200/85 hover:border-slate-300 shadow-2xs"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 truncate">{card.label}</span>
                {isActive && (
                  <span className="w-2 h-2 rounded-full bg-slate-800 shrink-0" />
                )}
              </div>
              <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5 tabular-nums tracking-tight">
                {card.value.toLocaleString("vi-VN")}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden min-w-0">
        {/* Compact Header & Multi-Filter Toolbar */}
        <div className="p-4 border-b border-slate-200/85 bg-slate-50/60 space-y-3">
          <div className="flex items-center justify-between gap-3 min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200/80 shrink-0">
                <Archive className="w-4 h-4" />
              </div>
              <span className="truncate">Kho Hồ sơ Vắng / Rớt — {title}</span>
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-600 tabular-nums shrink-0">
                {filteredRecords.length}
              </span>
            </h2>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={handleImportExcelFile}
              />

              {/* Compact Utility Dropdown Menu */}
              <div className="relative">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setToolsMenuOpen((v) => !v)}
                  className="bg-white text-slate-700 font-semibold h-8 px-2.5"
                >
                  <span>Tiện ích</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </Button>

                {toolsMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setToolsMenuOpen(false)}
                    />
                    <div className="absolute right-0 mt-1.5 w-52 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-40 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          openSyncModal();
                        }}
                        className="w-full px-3.5 py-2 text-left font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>Đồng bộ từ KQ Thi</span>
                      </button>
                      <button
                        type="button"
                        disabled={importingExcel}
                        onClick={() => {
                          setToolsMenuOpen(false);
                          excelInputRef.current?.click();
                        }}
                        className="w-full px-3.5 py-2 text-left font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>{importingExcel ? "Đang nhập..." : "Nhập từ Excel"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          handleExportExcel();
                        }}
                        className="w-full px-3.5 py-2 text-left font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>Xuất danh sách Excel</span>
                      </button>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          loadData();
                        }}
                        className="w-full px-3.5 py-2 text-left font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>Làm mới dữ liệu</span>
                      </button>
                    </div>
                  </>
                )}
              </div>

              <Button
                type="button"
                size="sm"
                onClick={() => setIsAddOpen(true)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold h-8 px-3"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Lưu hồ sơ</span>
              </Button>
            </div>
          </div>

          {/* Filter Row with Exam Date Filter (Ngày SH / Ngày TN) */}
          <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 pt-2.5 border-t border-slate-200/75 min-w-0">
            <div className="relative flex-1 min-w-[180px] xl:max-w-[260px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm tên, CCCD, GV, vị trí..."
                className="w-full pl-8 pr-3 h-8 border border-slate-200/90 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white text-xs font-medium text-slate-800 rounded-lg"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="relative min-w-0 w-full sm:w-40 shrink-0">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={examDateFilter}
                onChange={(e) => setExamDateFilter(e.target.value)}
                className="w-full h-8 pl-7 pr-2 rounded-lg border border-slate-200/90 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 truncate tabular-nums"
              >
                <option value="">
                  {type === "SH" ? "Tất cả ngày SH" : "Tất cả ngày TN"}
                </option>
                {distinctExamDates.map((d) => (
                  <option key={d} value={d}>
                    {type === "SH" ? `SH: ${d}` : `TN: ${d}`}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={hangFilter}
              onChange={(e) => setHangFilter(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-200/90 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 w-full sm:w-28 shrink-0"
            >
              <option value="">Tất cả hạng</option>
              {distinctHangs.map((h) => (
                <option key={h} value={h}>
                  Hạng {h}
                </option>
              ))}
            </select>

            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-200/90 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 min-w-0 w-full sm:w-40 max-w-[180px] truncate"
            >
              <option value="">Tất cả ngăn xếp</option>
              <option value="__UNASSIGNED__">Chưa xếp ngăn ({kpiStats.unassigned})</option>
              {distinctUsedLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>

            {distinctTeachers.length > 0 && (
              <select
                value={gvFilter}
                onChange={(e) => setGvFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200/90 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 min-w-0 w-full sm:w-40 max-w-[180px] truncate"
              >
                <option value="">Tất cả Giáo viên</option>
                {distinctTeachers.map((gv) => (
                  <option key={gv} value={gv}>
                    GV: {gv}
                  </option>
                ))}
              </select>
            )}

            {(search ||
              quickFilter !== "ALL" ||
              examDateFilter ||
              hangFilter ||
              locationFilter ||
              gvFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setQuickFilter("ALL");
                  setExamDateFilter("");
                  setHangFilter("");
                  setLocationFilter("");
                  setGvFilter("");
                }}
                className="h-8 px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Xóa lọc
              </button>
            )}
          </div>

          {/* Compact Bulk Action Bar */}
          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900 text-white">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                <CheckSquare className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                <span>
                  Đã chọn <strong className="font-bold tabular-nums">{selectedIds.size}</strong>
                </span>
                {selectedIds.size < filteredRecords.length && (
                  <button
                    type="button"
                    onClick={selectAllFiltered}
                    className="text-xs underline text-slate-300 hover:text-white cursor-pointer"
                  >
                    Chọn cả {filteredRecords.length}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setBulkLocation("");
                    setIsBulkAssignOpen(true);
                  }}
                  className="h-7 px-2.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <FolderInput className="w-3.5 h-3.5 shrink-0" />
                  <span>Xếp ngăn</span>
                </button>
                <button
                  type="button"
                  onClick={openBulkCheckout}
                  className="h-7 px-2.5 rounded-md bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>Xuất kho</span>
                </button>
                <button
                  type="button"
                  onClick={handleBulkDelete}
                  disabled={submittingAction}
                  className="h-7 px-2 rounded-md hover:bg-rose-500/20 text-rose-300 hover:text-rose-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Xóa</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="h-7 px-2 text-xs text-slate-400 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Main Data Table */}
        <div className="overflow-x-auto max-h-[68dvh] overflow-y-auto bg-white">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 sticky top-0 z-10 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-3.5 py-3.5 w-10 text-center whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={isCurrentPageAllSelected}
                    onChange={toggleSelectCurrentPage}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3.5">Học viên / Giáo viên</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Kỳ thi cũ</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Tình trạng VR</th>
                <th className="px-4 py-3.5 text-center whitespace-nowrap">Trạng thái kho</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Vị trí ngăn xếp</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Lịch sử kho / Thi lại</th>
                <th className="px-4 py-3.5 text-right whitespace-nowrap w-28">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2.5">
                      <div className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                      <p className="text-xs font-medium">Đang tải dữ liệu {title}...</p>
                    </div>
                  </td>
                </tr>
              ) : pagedRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                    <Package className="w-9 h-9 mx-auto text-slate-300 mb-2.5" />
                    <p className="text-sm font-medium">Không có hồ sơ nào phù hợp với bộ lọc.</p>
                  </td>
                </tr>
              ) : (
                pagedRecords.map((r) => {
                  const isChecked = selectedIds.has(r.id);
                  return (
                    <tr
                      key={r.id}
                      className={`transition-colors ${
                        isChecked ? "bg-indigo-50/50" : "hover:bg-indigo-50/25"
                      }`}
                    >
                      <td className="px-3.5 py-3 text-center whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectOne(r.id)}
                          className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-800">{r.name}</div>
                        <div className="text-xs text-slate-500 font-mono mt-0.5 flex flex-wrap items-center gap-1.5 tabular-nums">
                          <span className="whitespace-nowrap">{r.cccd || "---"}</span>
                          <span>&bull;</span>
                          <span className="font-semibold text-indigo-700 font-sans whitespace-nowrap">
                            Hạng {r.hang || "-"}
                          </span>
                          {r._gv && (
                            <>
                              <span>&bull;</span>
                              <span className="font-sans text-slate-600 whitespace-nowrap">
                                GV: <strong className="font-semibold">{r._gv}</strong>
                              </span>
                            </>
                          )}
                        </div>
                        {r._cleanNote && (
                          <div className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                            {r._cleanNote}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-800 font-semibold whitespace-nowrap tabular-nums">
                        {formatSafeDate(r.original_exam_date)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-0.5 bg-rose-50 text-rose-700 font-semibold rounded-md text-xs border border-rose-200/70 whitespace-nowrap">
                          {r.result || "Vắng/Rớt"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {r.status === "Đang lưu kho" ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-50 text-emerald-700 font-bold rounded-md text-xs border border-emerald-200/80 whitespace-nowrap">
                              <Archive className="w-3 h-3 shrink-0" /> Lưu kho
                            </span>
                            {r._daysInStock >= 60 && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 whitespace-nowrap tabular-nums">
                                <Clock className="w-3 h-3 shrink-0" /> {r._daysInStock} ngày
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-indigo-50 text-indigo-700 font-bold rounded-md text-xs border border-indigo-200/80 whitespace-nowrap">
                            <ExternalLink className="w-3 h-3 shrink-0" /> Đã xuất kho
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {r.status === "Đang lưu kho" ? (
                          r.storage_location?.trim() ? (
                            <span className="inline-flex items-center font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-md border border-indigo-100 text-xs whitespace-nowrap">
                              {r.storage_location}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedIds(new Set([r.id]));
                                setBulkLocation("");
                                setIsBulkAssignOpen(true);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                              title="Bấm để xếp ngăn lưu trữ"
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>+ Xếp ngăn</span>
                            </button>
                          )
                        ) : (
                          <span className="text-slate-400 text-xs italic whitespace-nowrap">
                            Đã rút khỏi kho
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                        <div className="text-xs text-slate-600">
                          <span className="font-semibold text-slate-700">Nhận:</span>{" "}
                          {formatSafeDate(r.created_at)}
                        </div>
                        {r.checkout_date && (
                          <div className="text-xs text-slate-600 mt-0.5">
                            <span className="font-semibold text-amber-700">Xuất:</span>{" "}
                            {formatSafeDate(r.checkout_date)}
                          </div>
                        )}
                        {r.target_exam_date && (
                          <div className="text-xs text-indigo-700 font-bold mt-0.5">
                            Thi lại: {formatSafeDate(r.target_exam_date)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {r.status === "Đang lưu kho" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedRecord(r);
                                  setEditFormData({
                                    name: r.name || "",
                                    cccd: r.cccd || "",
                                    hang: r.hang || "B",
                                    original_exam_date: r.original_exam_date || "",
                                    result: r.result || "Vắng LT",
                                    storage_location: r.storage_location || "",
                                    note: r._cleanNote || "",
                                    gv: r._gv || "",
                                  });
                                  setIsUpdateLocationOpen(true);
                                }}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors shrink-0 cursor-pointer"
                                title="Chỉnh sửa thông tin hồ sơ"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openSingleCheckout(r)}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 transition-colors shrink-0 cursor-pointer"
                                title="Xuất kho & Xếp kỳ thi lại"
                              >
                                <LogOut className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRecord(r);
                                setReturnLocation(r.storage_location || "");
                                setIsReturnOpen(true);
                              }}
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition-colors shrink-0 cursor-pointer"
                              title="Nhập lại kho"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteOne(r.id)}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
                            title="Xoá hồ sơ"
                          >
                            <Trash2 className="w-4 h-4" />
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

        {/* Pagination Footer */}
        {filteredRecords.length > 0 && (
          <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-200/85 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-600 tabular-nums">
              <span>
                Hiển thị{" "}
                <strong className="text-slate-900">
                  {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredRecords.length)}
                </strong>{" "}
                / <strong className="text-slate-900">{filteredRecords.length}</strong> hồ sơ
              </span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="h-8 px-2 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700"
              >
                <option value={50}>50 / trang</option>
                <option value={100}>100 / trang</option>
                <option value={200}>200 / trang</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 tabular-nums">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="bg-white h-8 px-2.5"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="px-2.5 font-bold text-slate-700">
                Trang {safePage} / {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="bg-white h-8 px-2.5"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Dialog 1: Đồng bộ tự động từ Kết quả Thi (TN / SH) */}
      <Dialog open={isSyncOpen} onOpenChange={setIsSyncOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                    Đồng bộ tự động Học viên Vắng / Rớt từ KQ Thi {title}
                  </DialogTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Hệ thống tự động lọc các thí sinh có kết quả Rớt / Vắng chưa có trong kho lưu trữ hiện tại.
                  </p>
                </div>
              </div>
            </DialogHeader>
          </div>

          <div className="flex flex-col min-h-0 overflow-hidden bg-white">
            <div className="px-5 py-3 border-b border-slate-200/80 bg-slate-50/40 flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={syncSearch}
                  onChange={(e) => setSyncSearch(e.target.value)}
                  placeholder="Tìm tên, CCCD, GV..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </div>

              <select
                value={syncDateFilter}
                onChange={(e) => setSyncDateFilter(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 max-w-[180px] truncate"
              >
                <option value="">Tất cả kỳ thi</option>
                {syncDates.map((d) => (
                  <option key={d} value={d}>
                    {formatSafeDate(d)}
                  </option>
                ))}
              </select>

              <select
                value={syncDefaultLocation}
                onChange={(e) => setSyncDefaultLocation(e.target.value)}
                className="h-9 px-3 rounded-lg border border-indigo-200 bg-indigo-50/40 text-xs font-semibold text-indigo-900 max-w-[200px] truncate"
              >
                <option value="">Ngăn xếp: Xếp sau</option>
                {storageLocations.map((loc) => (
                  <option key={loc.id} value={loc.name}>
                    Xếp vào: {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto">
              {syncLoading ? (
                <div className="py-16 text-center text-slate-400 text-xs font-medium">
                  Đang quét dữ liệu kết quả thi {title}...
                </div>
              ) : filteredSyncCandidates.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-sm">
                  Tất cả học viên Vắng / Rớt từ kết quả thi đều đã có mặt trong kho!
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 font-bold text-slate-600 uppercase border-b border-slate-200 sticky top-0 z-10">
                    <tr>
                      <th className="px-4 py-2.5 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={
                            filteredSyncCandidates.length > 0 &&
                            filteredSyncCandidates.every((c) => syncSelectedCccds.has(c.cccd))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSyncSelectedCccds(
                                new Set(filteredSyncCandidates.map((c) => c.cccd))
                              );
                            } else {
                              setSyncSelectedCccds(new Set());
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                        />
                      </th>
                      <th className="px-3 py-2.5">Học viên</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Hạng</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Kỳ thi</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Chi tiết KQ</th>
                      <th className="px-3 py-2.5">Giáo viên</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSyncCandidates.map((c) => {
                      const checked = syncSelectedCccds.has(c.cccd);
                      return (
                        <tr
                          key={c.cccd}
                          onClick={() => {
                            const next = new Set(syncSelectedCccds);
                            if (next.has(c.cccd)) next.delete(c.cccd);
                            else next.add(c.cccd);
                            setSyncSelectedCccds(next);
                          }}
                          className={`cursor-pointer ${
                            checked ? "bg-indigo-50/40" : "hover:bg-slate-50"
                          }`}
                        >
                          <td
                            className="px-4 py-2.5 text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const next = new Set(syncSelectedCccds);
                                if (next.has(c.cccd)) next.delete(c.cccd);
                                else next.add(c.cccd);
                                setSyncSelectedCccds(next);
                              }}
                              className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-800">{c.name}</div>
                            <div className="font-mono text-[11px] text-slate-500">{c.cccd}</div>
                          </td>
                          <td className="px-3 py-2.5 font-bold text-indigo-700 whitespace-nowrap">
                            {c.hang || "-"}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                            {formatSafeDate(c.original_exam_date)}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/80 font-semibold">
                              {c.result}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{c.gv || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-600 tabular-nums">
              Đã chọn:{" "}
              <strong className="text-indigo-700">
                {filteredSyncCandidates.filter((c) => syncSelectedCccds.has(c.cccd)).length}
              </strong>{" "}
              học viên
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setIsSyncOpen(false)}>
                Đóng
              </Button>
              <Button
                onClick={handleConfirmSync}
                disabled={submittingAction || filteredSyncCandidates.length === 0}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  {submittingAction ? "Đang nhập kho..." : "Đưa vào kho Vắng/Rớt"}
                </span>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Gán / Chuyển ngăn xếp hàng loạt */}
      <Dialog open={isBulkAssignOpen} onOpenChange={setIsBulkAssignOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <FolderInput className="w-5 h-5" />
                </div>
                <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                  Xếp / Chuyển ngăn xếp ({selectedIds.size} hồ sơ)
                </DialogTitle>
              </div>
            </DialogHeader>
          </div>

          <div className="p-5 bg-white space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Chọn nhanh từ danh mục Ngăn xếp / Cục
              </label>
              <select
                value={bulkLocation}
                onChange={(e) => setBulkLocation(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              >
                <option value="">-- Chọn ngăn xếp có sẵn --</option>
                {storageLocations.map((loc) => (
                  <option key={loc.id} value={loc.name}>
                    {loc.name} {loc.code ? `(${loc.code})` : ""} — Đang lưu: {loc.total_in_stock || 0}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Hoặc nhập tên ngăn xếp tùy chỉnh
              </label>
              <Input
                value={bulkLocation}
                onChange={(e) => setBulkLocation(e.target.value)}
                placeholder="VD: CỤC SỐ 01, Tủ 2 - Ngăn B..."
                className="h-10 font-semibold"
              />
            </div>
          </div>

          <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIsBulkAssignOpen(false)}>
              Huỷ
            </Button>
            <Button
              onClick={handleBulkAssignSubmit}
              disabled={submittingAction}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {submittingAction ? "Đang lưu..." : "Xác nhận xếp ngăn"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog 3: Tiếp nhận hồ sơ mới */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-xl p-0 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-visible">
          <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4 rounded-t-2xl">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Plus className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                    Tiếp nhận hồ sơ Vắng / Rớt
                  </DialogTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Nhập CCCD hoặc Họ tên để tự động điền thông tin từ kỳ thi cũ.
                  </p>
                </div>
              </div>
            </DialogHeader>
          </div>

          <form onSubmit={handleAddSubmit}>
            <div className="p-5 bg-white space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 relative" ref={cccdWrapperRef}>
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    CCCD / Tìm nhanh HV <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <UserSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <Input
                      required
                      className="pl-9 h-10 font-mono"
                      value={formData.cccd}
                      onChange={(e) => handleStudentSearch(e.target.value)}
                      onFocus={() => {
                        if (studentSuggestions.length > 0) setShowStudentSuggestions(true);
                      }}
                      placeholder="Nhập CCCD hoặc tên..."
                    />
                    {showStudentSuggestions && studentSuggestions.length > 0 && (
                      <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-slate-100">
                        {studentSuggestions.map((s, idx) => (
                          <div
                            key={idx}
                            className="px-3.5 py-2.5 hover:bg-indigo-50/70 cursor-pointer transition-colors"
                            onClick={() => handleSelectStudent(s)}
                          >
                            <div className="font-bold text-slate-800 text-sm">{s.name}</div>
                            <div className="text-xs text-slate-500 font-mono mt-0.5">
                              {s.cccd} | Hạng: {s.hang}
                              {s.gv && ` | GV: ${s.gv}`}
                            </div>
                            {s.original_exam_date && (
                              <div className="text-xs text-indigo-600 mt-0.5 font-medium tabular-nums">
                                Thi: {formatSafeDate(s.original_exam_date)} — KQ: {s.result}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Họ và tên <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    required
                    className="h-10 font-medium"
                    placeholder="Nguyễn Văn A..."
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Hạng GPLX
                  </label>
                  <select
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 text-sm text-slate-900 font-semibold"
                    value={formData.hang}
                    onChange={(e) => setFormData({ ...formData, hang: e.target.value })}
                  >
                    {HANG_OPTIONS.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Tình trạng VR
                  </label>
                  <select
                    className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 text-sm text-slate-900 font-semibold"
                    value={formData.result}
                    onChange={(e) => setFormData({ ...formData, result: e.target.value })}
                  >
                    {RESULT_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5 relative" ref={storageWrapperRef}>
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Vị trí lưu kho (Để trống nếu xếp sau)
                  </label>
                  <div className="relative">
                    <Input
                      className="h-10 font-semibold"
                      value={formData.storage_location}
                      onChange={(e) => {
                        setFormData({ ...formData, storage_location: e.target.value });
                        setShowStorageSuggestions(true);
                      }}
                      onFocus={() => setShowStorageSuggestions(true)}
                      placeholder="Chọn hoặc nhập ngăn xếp..."
                    />
                    {showStorageSuggestions && storageLocations.length > 0 && (
                      <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
                        {storageLocations
                          .filter(
                            (l) =>
                              !formData.storage_location.trim() ||
                              l.name
                                .toLowerCase()
                                .includes(formData.storage_location.toLowerCase()) ||
                              (l.code &&
                                l.code
                                  .toLowerCase()
                                  .includes(formData.storage_location.toLowerCase()))
                          )
                          .map((loc) => (
                            <div
                              key={loc.id}
                              className="px-3.5 py-2 hover:bg-indigo-50/70 cursor-pointer flex justify-between items-center text-sm"
                              onClick={() => {
                                setFormData({ ...formData, storage_location: loc.name });
                                setShowStorageSuggestions(false);
                              }}
                            >
                              <span className="font-semibold text-slate-700">{loc.name}</span>
                              <span className="text-xs text-slate-400 tabular-nums">
                                {loc.total_in_stock || 0} HS
                              </span>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Ngày thi cũ
                  </label>
                  <Input
                    type="date"
                    className="h-10 font-semibold"
                    value={formData.original_exam_date}
                    onChange={(e) =>
                      setFormData({ ...formData, original_exam_date: e.target.value })
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Giáo viên phụ trách
                  </label>
                  <Input
                    className="h-10"
                    placeholder="Tên giáo viên..."
                    value={formData.gv}
                    onChange={(e) => setFormData({ ...formData, gv: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                    Ghi chú thêm
                  </label>
                  <Input
                    className="h-10"
                    placeholder="VD: Bổ sung giấy khám sức khỏe..."
                    value={formData.note}
                    onChange={(e) => setFormData({ ...formData, note: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 rounded-b-2xl flex items-center justify-end gap-2.5">
              <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)}>
                Huỷ
              </Button>
              <Button
                type="submit"
                disabled={submittingAction}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                {submittingAction ? "Đang lưu..." : "Tiếp nhận hồ sơ"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog 4: Chỉnh sửa hồ sơ */}
      <Dialog open={isUpdateLocationOpen} onOpenChange={setIsUpdateLocationOpen}>
        <DialogContent className="max-w-xl p-0 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-visible">
          <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4 rounded-t-2xl">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                    Chỉnh sửa thông tin hồ sơ
                  </DialogTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Cập nhật hạng thi, kỳ thi cũ, giáo viên hoặc vị trí ngăn xếp.
                  </p>
                </div>
              </div>
            </DialogHeader>
          </div>

          <div className="p-5 space-y-4 bg-white">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Họ và tên
                </label>
                <Input
                  readOnly
                  value={editFormData.name}
                  className="h-10 bg-slate-100 text-slate-600 font-medium cursor-not-allowed"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  CCCD
                </label>
                <Input
                  readOnly
                  value={editFormData.cccd}
                  className="h-10 bg-slate-100 text-slate-600 font-mono cursor-not-allowed"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Hạng GPLX
                </label>
                <select
                  className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white text-sm text-slate-900 font-semibold"
                  value={editFormData.hang}
                  onChange={(e) => setEditFormData({ ...editFormData, hang: e.target.value })}
                >
                  {!HANG_OPTIONS.includes(editFormData.hang) && editFormData.hang && (
                    <option value={editFormData.hang}>{editFormData.hang}</option>
                  )}
                  {HANG_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Kỳ thi cũ
                </label>
                <DateInput
                  outputFormat="dmy-dash"
                  value={editFormData.original_exam_date || ""}
                  onValueChange={(v) =>
                    setEditFormData({ ...editFormData, original_exam_date: v })
                  }
                  className="h-10 font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Tình trạng VR
                </label>
                <select
                  className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white text-sm font-semibold text-slate-900"
                  value={editFormData.result}
                  onChange={(e) => setEditFormData({ ...editFormData, result: e.target.value })}
                >
                  {!RESULT_OPTIONS.includes(editFormData.result) && editFormData.result && (
                    <option value={editFormData.result}>{editFormData.result}</option>
                  )}
                  {RESULT_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 relative" ref={updateStorageWrapperRef}>
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Vị trí ngăn xếp
                </label>
                <div className="relative">
                  <Input
                    className="h-10 font-semibold"
                    value={editFormData.storage_location}
                    onChange={(e) => {
                      setEditFormData({ ...editFormData, storage_location: e.target.value });
                      setShowUpdateStorageSuggestions(true);
                    }}
                    onFocus={() => setShowUpdateStorageSuggestions(true)}
                    placeholder="Chọn hoặc nhập ngăn xếp..."
                  />

                  {showUpdateStorageSuggestions && storageLocations.length > 0 && (
                    <div className="absolute z-50 w-full bottom-full mb-1.5 bg-white border border-slate-200 rounded-xl shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
                      {storageLocations
                        .filter(
                          (l) =>
                            !editFormData.storage_location.trim() ||
                            l.name
                              .toLowerCase()
                              .includes(editFormData.storage_location.toLowerCase()) ||
                            (l.code &&
                              l.code
                                .toLowerCase()
                                .includes(editFormData.storage_location.toLowerCase()))
                        )
                        .map((loc) => (
                          <div
                            key={loc.id}
                            className="px-3.5 py-2 hover:bg-indigo-50/70 cursor-pointer flex justify-between items-center text-sm"
                            onClick={() => {
                              setEditFormData({ ...editFormData, storage_location: loc.name });
                              setShowUpdateStorageSuggestions(false);
                            }}
                          >
                            <span className="font-semibold text-slate-700">{loc.name}</span>
                            <span className="text-xs text-slate-400 tabular-nums">
                              {loc.total_in_stock || 0} HS
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Giáo viên phụ trách
                </label>
                <Input
                  value={editFormData.gv}
                  onChange={(e) => setEditFormData({ ...editFormData, gv: e.target.value })}
                  className="h-10"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Ghi chú
                </label>
                <Input
                  value={editFormData.note}
                  onChange={(e) => setEditFormData({ ...editFormData, note: e.target.value })}
                  className="h-10"
                />
              </div>
            </div>
          </div>

          <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 rounded-b-2xl flex items-center justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIsUpdateLocationOpen(false)}>
              Huỷ
            </Button>
            <Button
              onClick={handleUpdateRecord}
              disabled={submittingAction}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {submittingAction ? "Đang lưu..." : "Lưu thay đổi"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog 5: Xuất kho & Xếp kỳ thi lại (Đơn lẻ hoặc Hàng loạt) */}
      <Dialog open={isCheckoutOpen} onOpenChange={setIsCheckoutOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-visible">
          <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4 rounded-t-2xl">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-amber-50 text-amber-600 border border-amber-100 shrink-0">
                  <LogOut className="w-5 h-5" />
                </div>
                <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                  Xuất kho &amp; Xếp lịch thi lại
                </DialogTitle>
              </div>
            </DialogHeader>
          </div>

          <div className="p-5 bg-white space-y-4">
            <p className="text-sm text-slate-600">
              {selectedRecord ? (
                <>
                  Xuất kho hồ sơ của học viên{" "}
                  <strong className="text-slate-900">{selectedRecord.name}</strong>.
                </>
              ) : (
                <>
                  Xuất kho hàng loạt cho{" "}
                  <strong className="text-slate-900 tabular-nums">
                    {checkoutTargetIds.length} hồ sơ
                  </strong>{" "}
                  đã chọn.
                </>
              )}
            </p>

            <div className="space-y-1.5 relative" ref={scheduleWrapperRef}>
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Ngày kỳ thi lại mục tiêu <span className="text-rose-500">*</span>
              </label>
              <DateInput
                outputFormat="dmy-dash"
                value={checkoutDate}
                onValueChange={(v) => {
                  setCheckoutDate(v);
                  setShowScheduleSuggestions(true);
                }}
                onFocus={() => setShowScheduleSuggestions(true)}
                placeholder="dd-mm-yyyy"
                className="h-10 font-semibold"
              />
              {showScheduleSuggestions && schedules.length > 0 && (
                <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {schedules.slice(0, 15).map((s, idx) => {
                    const dmyLabel = toDmyDash(s.exam_date);
                    return (
                      <div
                        key={idx}
                        className="px-3.5 py-2 hover:bg-indigo-50/70 cursor-pointer text-sm flex items-center justify-between gap-2"
                        onClick={() => {
                          setCheckoutDate(dmyLabel);
                          setShowScheduleSuggestions(false);
                        }}
                      >
                        <span className="font-semibold text-indigo-600 tabular-nums shrink-0">
                          {dmyLabel}
                        </span>
                        <span className="text-slate-500 text-xs truncate">
                          {s.title || s.type || ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/60 border border-indigo-100 cursor-pointer">
              <input
                type="checkbox"
                checked={pushToRetakeQueue}
                onChange={(e) => setPushToRetakeQueue(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="text-indigo-950 block">
                  Đồng thời xếp thẳng vào Danh sách dự thi {title}
                </strong>
                Cập nhật tự động ngày thi mới cho học viên bên phân hệ {title} để không phải nhập lại thủ công.
              </span>
            </label>
          </div>

          <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 rounded-b-2xl flex items-center justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIsCheckoutOpen(false)}>
              Huỷ
            </Button>
            <Button
              onClick={handleConfirmCheckout}
              disabled={submittingAction}
              className="bg-amber-600 hover:bg-amber-700 text-white border-amber-600/10"
            >
              {submittingAction ? "Đang xử lý..." : "Xác nhận xuất kho"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog 6: Nhập lại kho */}
      <Dialog open={isReturnOpen} onOpenChange={setIsReturnOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100 shrink-0">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                  Nhập lại hồ sơ vào kho
                </DialogTitle>
              </div>
            </DialogHeader>
          </div>
          <div className="p-5 bg-white space-y-4">
            <p className="text-sm text-slate-600">
              Nhập lại hồ sơ của học viên{" "}
              <strong className="text-slate-900">{selectedRecord?.name}</strong> vào kho lưu trữ.
            </p>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Chọn ngăn xếp lưu trữ
              </label>
              <select
                value={returnLocation}
                onChange={(e) => setReturnLocation(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-800"
              >
                <option value="">-- Chọn ngăn xếp --</option>
                {storageLocations.map((loc) => (
                  <option key={loc.id} value={loc.name}>
                    {loc.name} {loc.code ? `(${loc.code})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Hoặc nhập tên vị trí
              </label>
              <Input
                className="h-10 font-semibold"
                value={returnLocation}
                onChange={(e) => setReturnLocation(e.target.value)}
                placeholder="Tên hoặc mã ngăn xếp..."
              />
            </div>
          </div>
          <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIsReturnOpen(false)}>
              Huỷ
            </Button>
            <Button
              onClick={handleReturn}
              disabled={submittingAction}
              className="bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600/10"
            >
              {submittingAction ? "Đang lưu..." : "Xác nhận nhập kho"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

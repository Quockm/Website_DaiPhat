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
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Expand,
  FileSpreadsheet,
  ListOrdered,
  Loader2,
  Minimize2,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Wifi,
  X,
} from "lucide-react";
import type {
  GraduationCandidateType,
  GraduationCheckinSnapshotDto,
  GraduationCheckinStudentDto,
} from "@/lib/graduation-checkin-types";
import {
  removeStudentsFromCheckinRoster,
  saveCheckinRosterStudent,
  searchCandidatesForCheckinRoster,
  type CheckinRosterCourseOption,
  type CheckinRosterSearchCandidate,
} from "@/actions/graduation/checkin-roster.actions";
import { GraduationWorkflowBar } from "@/components/exams/graduation/GraduationWorkflowBar";
import { useToast } from "@/components/ui/toast";
import { formatVnd } from "./GraduationThermalReceipt";

function normalizeSearch(str: string): string {
  return (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

const RANK_OPTIONS = ["B-SS", "B-TD", "B", "B01", "C1", "C", "D2", "D", "E", "F"];

interface RosterFormState {
  originalCccd: string;
  stt: string;
  cccd: string;
  name: string;
  dob: string;
  hang: string;
  maKhoa: string;
  tenKhoa: string;
  maDk: string;
  gv: string;
  candidateType: GraduationCandidateType;
  markEligible: boolean;
}

const EMPTY_FORM: RosterFormState = {
  originalCccd: "",
  stt: "",
  cccd: "",
  name: "",
  dob: "",
  hang: "B-SS",
  maKhoa: "",
  tenKhoa: "",
  maDk: "",
  gv: "",
  candidateType: "NEW",
  markEligible: true,
};

export function GraduationCheckinRosterClient({
  initialSnapshot,
  courses,
}: {
  initialSnapshot: GraduationCheckinSnapshotDto;
  courses: CheckinRosterCourseOption[];
}) {
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isFullscreen = searchParams?.get("fullscreen") === "1";

  const [snapshot, setSnapshot] =
    useState<GraduationCheckinSnapshotDto>(initialSnapshot);
  const [selectedExamDate, setSelectedExamDate] = useState<string>(
    initialSnapshot.activeExamDateIso || ""
  );
  const [customDateInput, setCustomDateInput] = useState<string>(
    initialSnapshot.activeExamDateIso || ""
  );
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isResequencing, setIsResequencing] = useState<boolean>(false);

  // Bộ lọc bảng danh sách
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<
    "ALL" | "NEW" | "ABSENT" | "FAILED"
  >("ALL");
  const [checkedCccds, setCheckedCccds] = useState<Set<string>>(new Set());
  const [removing, setRemoving] = useState<boolean>(false);

  // Modal Thêm / Điều chỉnh học viên
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [formState, setFormState] = useState<RosterFormState>(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState<boolean>(false);

  // Tìm kiếm nguồn học viên khi Thêm mới
  const [dbSearchQuery, setDbSearchQuery] = useState<string>("");
  const [dbSearching, setDbSearching] = useState<boolean>(false);
  const [dbResults, setDbResults] = useState<CheckinRosterSearchCandidate[]>(
    []
  );
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchSnapshot = useCallback(
    async (targetDate?: string, showSpinner = false) => {
      const dateQuery = targetDate ?? selectedExamDate;
      if (showSpinner) setIsRefreshing(true);
      try {
        const res = await fetch(
          `/api/graduation/checkin${
            dateQuery ? `?examDate=${encodeURIComponent(dateQuery)}` : ""
          }`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const json: GraduationCheckinSnapshotDto = await res.json();
        if (json?.status === "success") {
          setSnapshot(json);
          if (json.activeExamDateIso) {
            setSelectedExamDate(json.activeExamDateIso);
            setCustomDateInput(json.activeExamDateIso);
          }
        }
      } catch {
        // ignore transient error
      } finally {
        if (showSpinner) setIsRefreshing(false);
      }
    },
    [selectedExamDate]
  );

  // Realtime SSE đồng bộ tức thời với 2 máy Check-in
  useEffect(() => {
    const activeDate = snapshot.activeExamDateIso || selectedExamDate;
    const url = `/api/graduation/checkin/stream${
      activeDate ? `?examDate=${encodeURIComponent(activeDate)}` : ""
    }`;
    const es = new EventSource(url);
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);
    es.addEventListener("checkin-update", () => {
      fetchSnapshot(activeDate, false);
    });
    const fallbackTimer = setInterval(
      () => fetchSnapshot(activeDate, false),
      20_000
    );
    return () => {
      es.close();
      clearInterval(fallbackTimer);
    };
  }, [snapshot.activeExamDateIso, selectedExamDate, fetchSnapshot]);

  const handleExamDateChange = (nextIso: string) => {
    if (!nextIso) return;
    setSelectedExamDate(nextIso);
    setCustomDateInput(nextIso);
    setCheckedCccds(new Set());
    const params = new URLSearchParams(searchParams?.toString() || "");
    params.set("examDate", nextIso);
    router.replace(`${pathname}?${params.toString()}`);
    fetchSnapshot(nextIso, true);
  };

  const toggleFullscreen = () => {
    const params = new URLSearchParams(searchParams?.toString() || "");
    if (isFullscreen) params.delete("fullscreen");
    else params.set("fullscreen", "1");
    router.replace(`${pathname}?${params.toString()}`);
  };

  const filteredStudents = useMemo(() => {
    const q = normalizeSearch(searchTerm);
    return snapshot.students.filter((s) => {
      if (typeFilter !== "ALL" && s.candidateType !== typeFilter) return false;
      if (!q) return true;
      if (String(s.stt) === q || s.sttPadded === q) return true;
      return (
        normalizeSearch(s.name).includes(q) ||
        s.cccd.includes(q) ||
        normalizeSearch(s.maDk).includes(q) ||
        normalizeSearch(s.maKhoa).includes(q) ||
        normalizeSearch(s.tenKhoa).includes(q) ||
        normalizeSearch(s.gv).includes(q)
      );
    });
  }, [snapshot.students, searchTerm, typeFilter]);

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

  const openAddModal = () => {
    const maxStt = snapshot.students.reduce(
      (mx, s) => Math.max(mx, Number(s.stt) || 0),
      0
    );
    setFormState({
      ...EMPTY_FORM,
      stt: String(maxStt + 1),
    });
    setDbSearchQuery("");
    setDbResults([]);
    setModalOpen(true);
  };

  const openEditModal = (st: GraduationCheckinStudentDto) => {
    setFormState({
      originalCccd: st.cccd,
      stt: st.stt ? String(st.stt) : "",
      cccd: st.cccd,
      name: st.name,
      dob: st.dob || "",
      hang: st.hang || "B-SS",
      maKhoa: st.maKhoa || "",
      tenKhoa: st.tenKhoa || "",
      maDk: st.maDk || "",
      gv: st.gv || "",
      candidateType: st.candidateType,
      markEligible: st.isEligible,
    });
    setDbSearchQuery("");
    setDbResults([]);
    setModalOpen(true);
  };

  const runDbSearch = useCallback(
    async (q: string) => {
      const clean = q.trim();
      if (clean.length < 2) {
        setDbResults([]);
        return;
      }
      setDbSearching(true);
      const res = await searchCandidatesForCheckinRoster(
        clean,
        snapshot.activeExamDateIso || selectedExamDate
      );
      setDbSearching(false);
      if (res.success) {
        setDbResults(res.candidates || []);
        if (res.parsedQr && (!res.candidates || res.candidates.length === 0)) {
          // Tự điền sẵn từ mã QR CCCD gắn chip nếu học viên chưa có trong CSDL
          setFormState((prev) => ({
            ...prev,
            cccd: res.parsedQr?.cccd || prev.cccd,
            name: res.parsedQr?.name || prev.name,
            dob: res.parsedQr?.dob || prev.dob,
          }));
          toast({
            type: "info",
            title: "Đã giải mã QR CCCD gắn chip",
            description:
              "Học viên chưa có trong CSDL — đã điền sẵn CCCD, Họ tên, Ngày sinh vào form bên dưới.",
          });
        }
      }
    },
    [snapshot.activeExamDateIso, selectedExamDate, toast]
  );

  const handleDbSearchChange = (val: string) => {
    setDbSearchQuery(val);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (val.includes("|")) {
      void runDbSearch(val);
      return;
    }
    searchTimerRef.current = setTimeout(() => {
      void runDbSearch(val);
    }, 280);
  };

  const fillFormFromCandidate = (cand: CheckinRosterSearchCandidate) => {
    setFormState((prev) => ({
      ...prev,
      cccd: cand.cccd,
      name: cand.name,
      dob: cand.dob || prev.dob,
      hang: cand.hang || prev.hang,
      maKhoa: cand.maKhoa || "",
      tenKhoa: cand.tenKhoa || cand.maKhoa || "",
      maDk: cand.maDk || "",
      gv: cand.gv || "",
      candidateType: cand.candidateType,
      markEligible: true,
    }));
  };

  const handleQuickAddCandidate = async (cand: CheckinRosterSearchCandidate) => {
    if (cand.alreadyInTargetDate) {
      toast({
        type: "info",
        title: `${cand.name} đã có trong danh sách thi ngày này rồi.`,
      });
      return;
    }
    setSavingForm(true);
    const res = await saveCheckinRosterStudent({
      examDate: snapshot.activeExamDateIso || selectedExamDate,
      cccd: cand.cccd,
      name: cand.name,
      dob: cand.dob,
      hang: cand.hang,
      maKhoa: cand.maKhoa,
      tenKhoa: cand.tenKhoa,
      maDk: cand.maDk,
      gv: cand.gv,
      candidateType: cand.candidateType,
      markEligible: true,
    });
    setSavingForm(false);
    if (res.success) {
      toast({ type: "success", title: res.message || "Đã thêm học viên!" });
      await fetchSnapshot(snapshot.activeExamDateIso || selectedExamDate, false);
      setDbResults((prev) =>
        prev.map((x) =>
          x.cccd === cand.cccd ? { ...x, alreadyInTargetDate: true } : x
        )
      );
    } else {
      toast({
        type: "error",
        title: "Không thể thêm học viên",
        description: res.error,
      });
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingForm) return;
    setSavingForm(true);

    const parsedStt = formState.stt.trim()
      ? parseInt(formState.stt.trim(), 10)
      : null;

    const res = await saveCheckinRosterStudent({
      examDate: snapshot.activeExamDateIso || selectedExamDate,
      originalCccd: formState.originalCccd || undefined,
      cccd: formState.cccd,
      stt: parsedStt,
      name: formState.name,
      dob: formState.dob,
      hang: formState.hang,
      maKhoa: formState.maKhoa,
      tenKhoa: formState.tenKhoa,
      maDk: formState.maDk,
      gv: formState.gv,
      candidateType: formState.candidateType,
      markEligible: formState.markEligible,
    });
    setSavingForm(false);

    if (res.success) {
      toast({
        type: "success",
        title: res.message || "Đã lưu & đồng bộ 2 máy Check-in!",
      });
      setModalOpen(false);
      await fetchSnapshot(snapshot.activeExamDateIso || selectedExamDate, false);
    } else {
      toast({
        type: "error",
        title: "Không thể lưu học viên",
        description: res.error,
      });
    }
  };

  const handleRemoveStudents = async (cccds: string[]) => {
    if (cccds.length === 0 || removing) return;
    const examDateIso = snapshot.activeExamDateIso || selectedExamDate;
    if (
      !window.confirm(
        `Gỡ ${cccds.length} học viên khỏi danh sách thi ngày ${snapshot.activeExamDateDisplay}?`
      )
    ) {
      return;
    }

    setRemoving(true);
    let res = await removeStudentsFromCheckinRoster({
      examDate: examDateIso,
      cccds,
      forceRemoveCheckedIn: false,
    });

    if (res.requireConfirm) {
      const okForce = window.confirm(
        `${res.message}\n\nBấm OK để xác nhận GỠ KỂ CẢ DỮ LIỆU CHECK-IN/BILL ĐÃ QUÉT trong ngày này.`
      );
      if (!okForce) {
        setRemoving(false);
        return;
      }
      res = await removeStudentsFromCheckinRoster({
        examDate: examDateIso,
        cccds,
        forceRemoveCheckedIn: true,
      });
    }
    setRemoving(false);

    if (res.success) {
      toast({ type: "success", title: res.message || "Đã gỡ khỏi danh sách!" });
      setCheckedCccds(new Set());
      await fetchSnapshot(examDateIso, false);
    } else {
      toast({
        type: "error",
        title: "Không thể gỡ học viên",
        description: res.error,
      });
    }
  };

  const handleResequenceStt = async () => {
    const activeDate = snapshot.activeExamDateIso || selectedExamDate;
    if (!activeDate || isResequencing) return;
    if (
      !window.confirm(
        `Đánh lại STT liên tục (1..N theo bảng chữ cái Tên) cho kỳ thi ngày ${snapshot.activeExamDateDisplay} và đồng bộ 2 máy Check-in?`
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
          examDate: activeDate,
        }),
      });
      const json = await res.json();
      if (json.status === "success") {
        toast({
          type: "success",
          title: json.message || "Đã chuẩn hóa STT 1..N!",
        });
        await fetchSnapshot(activeDate, true);
      } else {
        toast({ type: "error", title: json.message || "Lỗi chuẩn hóa STT" });
      }
    } finally {
      setIsResequencing(false);
    }
  };

  const handleExportExcel = () => {
    const rows = snapshot.students.map((s) => ({
      STT: s.stt,
      "Mã ĐK": s.maDk || "",
      CCCD: s.cccd,
      "Họ và Tên": s.name,
      "Ngày Sinh": s.dob,
      Hạng: s.displayHang,
      "Mã Khóa": s.maKhoa,
      "Tên Khóa": s.tenKhoa,
      "Giáo Viên": s.gv,
      "Phân loại":
        s.candidateType === "FAILED"
          ? "Rớt thi lại (Miễn thu)"
          : s.candidateType === "ABSENT"
            ? "Vắng thi lại (Thu 100k)"
            : "Hồ sơ mới (Thu 100k)",
      "Check-in": s.checkedIn ? `Có mặt (${s.checkinTime})` : "Chưa quét",
      "Duyệt HS":
        s.approveStatus === "APPROVED"
          ? "Đã duyệt"
          : s.approveStatus === "ERROR"
            ? "Lỗi/Thiếu"
            : s.approveStatus === "PENDING"
              ? "Chờ duyệt"
              : "Chưa đến",
    }));
    const ws = XLSX.utils.json_to_sheet(
      rows.length > 0 ? rows : [{ "Thông báo": "Chưa có học viên" }]
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DS_Thi_TotNghiep");
    XLSX.writeFile(
      wb,
      `DanhSach_Thi_TotNghiep_${snapshot.activeExamDateDisplay || "KyThi"}.xlsx`
    );
  };

  return (
    <div
      className={`flex flex-col bg-slate-100 text-slate-900 ${
        isFullscreen ? "min-h-screen p-3" : "min-h-[calc(100vh-64px)] p-4"
      } gap-3`}
    >
      {!isFullscreen && <GraduationWorkflowBar />}

      {/* THANH HEADER ĐỒNG BỘ 2 MÁY CHECK-IN */}
      <div className="bg-slate-900 text-white rounded-xl px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center">
              <ClipboardList className="w-4 h-4 text-sky-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm font-black tracking-tight">
                  DANH SÁCH THI TỐT NGHIỆP (ĐỒNG BỘ 2 MÁY CHECK-IN)
                </h1>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-extrabold uppercase text-emerald-300">
                  Ô tô Đại Phát • {snapshot.students.length} HV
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
                Thêm / Điều chỉnh thông tin, STT hoặc loại thi (Mới / Vắng / Rớt)
                &rarr; tự đồng bộ tức thời sang <strong>Máy Duyệt HS</strong> &amp;{" "}
                <strong>Máy Quét CCCD</strong>
              </p>
            </div>
          </div>

          {/* Chọn hoặc Tạo nhanh ngày thi TN */}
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
                  Chưa có kỳ thi TN
                </option>
              ) : (
                snapshot.examDateOptions.map((opt) => (
                  <option
                    key={opt.isoDate}
                    value={opt.isoDate}
                    className="text-slate-900"
                  >
                    {opt.displayDate} ({opt.checkedInCount}/{opt.studentCount} HV)
                  </option>
                ))
              )}
            </select>
            <div className="h-3.5 w-px bg-slate-700 mx-0.5" />
            <label
              className="inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-white cursor-pointer"
              title="Chọn hoặc mở ngày thi bất kỳ (DD-MM-YYYY)"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <input
                type="date"
                value={customDateInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomDateInput(val);
                  if (val) handleExamDateChange(val);
                }}
                className="bg-slate-900/70 text-white text-[11px] font-semibold rounded px-1.5 py-0.5 border border-slate-600 focus:outline-none cursor-pointer"
              />
            </label>
            <button
              type="button"
              onClick={() => fetchSnapshot(selectedExamDate, true)}
              className="p-1 rounded hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
              title="Làm mới danh sách"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>

        {/* Các nút tác vụ & Chuyển nhanh sang 2 máy Check-in */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={openAddModal}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Thêm Học Viên
          </button>

          <button
            type="button"
            disabled={isResequencing || snapshot.students.length === 0}
            onClick={handleResequenceStt}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <ListOrdered className="w-3.5 h-3.5 text-amber-300" />
            Chuẩn hóa STT (1..N)
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            Xuất Excel
          </button>

          <Link
            href={`/exams/graduation/checkin${
              selectedExamDate
                ? `?examDate=${encodeURIComponent(selectedExamDate)}`
                : ""
            }`}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <UserCheck className="w-3.5 h-3.5" />
            Máy Duyệt Hồ Sơ
          </Link>

          <Link
            href={`/exams/graduation/checkin/scanner${
              selectedExamDate
                ? `?examDate=${encodeURIComponent(selectedExamDate)}`
                : ""
            }`}
            className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black inline-flex items-center gap-1.5"
          >
            <QrCode className="w-3.5 h-3.5" />
            Máy Quét CCCD &amp; Bill
          </Link>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
            title={isFullscreen ? "Thoát toàn màn hình" : "Mở rộng toàn màn hình"}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Expand className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* BỘ LỌC & THAO TÁC NHANH */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-md min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm nhanh theo STT, Họ tên, CCCD, Mã ĐK, Khóa, Giáo viên..."
              className="w-full h-9 pl-9 pr-3 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-bold">
            {(
              [
                { id: "ALL", label: "Tất cả" },
                { id: "NEW", label: "Hồ sơ mới" },
                { id: "ABSENT", label: "Vắng thi lại" },
                { id: "FAILED", label: "Rớt thi lại" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  typeFilter === opt.id
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {checkedCccds.size > 0 && (
            <button
              type="button"
              disabled={removing}
              onClick={() => handleRemoveStudents(Array.from(checkedCccds))}
              className="h-9 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Gỡ {checkedCccds.size} HV khỏi ngày thi
            </button>
          )}
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            Hiển thị <b>{filteredStudents.length}</b> / {snapshot.students.length} học viên
          </span>
        </div>
      </div>

      {/* BẢNG DANH SÁCH THI TỐT NGHIỆP */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex-1 min-h-0 flex flex-col">
        <div className="overflow-auto max-h-[calc(100vh-300px)]">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
              <tr>
                <th className="px-3 py-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                  />
                </th>
                <th className="px-3 py-3 w-16 text-center">STT</th>
                <th className="px-3 py-3 min-w-[180px]">Học viên</th>
                <th className="px-3 py-3">CCCD / Mã ĐK</th>
                <th className="px-3 py-3">Hạng</th>
                <th className="px-3 py-3 min-w-[170px]">Khóa &amp; Giáo viên</th>
                <th className="px-3 py-3">Phân loại &amp; Lệ phí</th>
                <th className="px-3 py-3">Check-in / Duyệt HS</th>
                <th className="px-3 py-3 text-right w-32">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-12 text-center text-slate-400 text-sm"
                  >
                    {snapshot.students.length === 0
                      ? `Ngày thi ${snapshot.activeExamDateDisplay} chưa có học viên Ô tô Đại Phát nào. Bấm "Thêm Học Viên" để đưa học viên vào danh sách thi.`
                      : "Không tìm thấy học viên khớp bộ lọc."}
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st) => {
                  const isChecked = checkedCccds.has(st.cccd);
                  return (
                    <tr
                      key={st.cccd}
                      className={`hover:bg-indigo-50/30 transition-colors ${
                        st.checkedIn ? "bg-emerald-50/20" : "bg-white"
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            const next = new Set(checkedCccds);
                            if (next.has(st.cccd)) next.delete(st.cccd);
                            else next.add(st.cccd);
                            setCheckedCccds(next);
                          }}
                          className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span className="inline-flex items-center justify-center min-w-[34px] h-7 px-2 rounded-lg bg-slate-900 text-white font-mono text-xs font-black tabular-nums">
                          {st.stt}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">{st.name}</div>
                        <div className="text-[11px] text-slate-500">
                          NS: {st.dob || "—"}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs">
                        <div className="font-bold text-slate-800">{st.cccd}</div>
                        {st.maDk && (
                          <div className="text-[11px] text-slate-400">
                            {st.maDk}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-extrabold">
                          {st.displayHang}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        <div className="font-semibold text-slate-800">
                          {st.tenKhoa || st.maKhoa || "—"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          GV: {st.gv || "—"}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {st.candidateType === "FAILED" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 font-bold text-[11px]">
                            Rớt thi lại (Miễn thu)
                          </span>
                        ) : st.candidateType === "ABSENT" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[11px]">
                            Vắng thi lại ({formatVnd(st.suggestedFeeAmount)})
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 font-bold text-[11px]">
                            Hồ sơ mới ({formatVnd(st.suggestedFeeAmount)})
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-1">
                          {st.checkedIn ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                              ✓ Check-in {st.checkinTime?.split(" ")[1] || ""}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 font-semibold text-[11px]">
                              Chưa quét
                            </span>
                          )}
                          {st.approveStatus === "APPROVED" && (
                            <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold text-[11px]">
                              Đã duyệt HS
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(st)}
                            className="h-7 px-2 rounded-md border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 hover:text-indigo-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Sửa
                          </button>
                          <button
                            type="button"
                            disabled={removing}
                            onClick={() => handleRemoveStudents([st.cccd])}
                            className="h-7 px-2 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center cursor-pointer"
                            title="Gỡ khỏi danh sách thi ngày này"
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

      {/* MODAL THÊM / ĐIỀU CHỈNH HỌC VIÊN TRONG DANH SÁCH THI TN */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                {formState.originalCccd ? (
                  <Edit3 className="w-4 h-4 text-sky-400" />
                ) : (
                  <UserPlus className="w-4 h-4 text-emerald-400" />
                )}
                <h3 className="text-sm sm:text-base font-extrabold">
                  {formState.originalCccd
                    ? `Điều chỉnh Học viên — STT ${formState.stt || "?"}`
                    : `Thêm Học viên vào DS Thi TN (${snapshot.activeExamDateDisplay})`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Khối tìm nhanh từ CSDL hoặc quét QR CCCD khi thêm mới */}
            {!formState.originalCccd && (
              <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-2.5">
                <label className="block text-xs font-bold text-slate-700">
                  Tìm nhanh từ CSDL Học viên / Phòng chờ (hoặc Quét mã QR trên CCCD gắn chip)
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={dbSearchQuery}
                    onChange={(e) => handleDbSearchChange(e.target.value)}
                    placeholder="Gõ Tên, CCCD, Mã ĐK, Mã Khóa hoặc quét QR CCCD..."
                    className="w-full h-9 pl-9 pr-9 border border-slate-300 rounded-lg text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  {dbSearching && (
                    <Loader2 className="w-4 h-4 text-indigo-600 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                  )}
                </div>

                {dbResults.length > 0 && (
                  <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                    {dbResults.map((cand) => (
                      <div
                        key={cand.cccd}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-indigo-50/40"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">
                            {cand.name}{" "}
                            <span className="font-mono text-indigo-700">
                              ({cand.cccd})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            Hạng {cand.hang} •{" "}
                            {cand.tenKhoa || cand.maKhoa || "Chưa gán khóa"}
                            {cand.gv ? ` • GV: ${cand.gv}` : ""}
                            {cand.currentExamDateDisplay
                              ? ` • Đang xếp ngày: ${cand.currentExamDateDisplay}`
                              : ""}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => fillFormFromCandidate(cand)}
                            className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                          >
                            Điền vào form
                          </button>
                          <button
                            type="button"
                            disabled={cand.alreadyInTargetDate || savingForm}
                            onClick={() => handleQuickAddCandidate(cand)}
                            className={`px-2.5 py-1 rounded font-bold inline-flex items-center gap-1 cursor-pointer ${
                              cand.alreadyInTargetDate
                                ? "bg-emerald-100 text-emerald-700 cursor-default"
                                : "bg-indigo-600 hover:bg-indigo-700 text-white"
                            }`}
                          >
                            {cand.alreadyInTargetDate ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" /> Đã có
                              </>
                            ) : (
                              <>
                                <Plus className="w-3 h-3" /> Thêm ngay
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSubmitForm} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    STT trong kỳ thi
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formState.stt}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, stt: e.target.value }))
                    }
                    placeholder="Tự động nối đuôi"
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono font-bold text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Số CCCD / CMND <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.cccd}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, cccd: e.target.value }))
                    }
                    placeholder="VD: 079200012345"
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono font-bold text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Họ và tên <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.name}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, name: e.target.value }))
                    }
                    placeholder="VD: NGUYỄN VĂN A"
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg font-semibold text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Ngày sinh (dd-mm-yyyy)
                  </label>
                  <input
                    type="text"
                    value={formState.dob}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, dob: e.target.value }))
                    }
                    placeholder="15-08-1995"
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Hạng GPLX
                  </label>
                  <select
                    value={formState.hang}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, hang: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-lg font-bold text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    {Array.from(
                      new Set([
                        ...RANK_OPTIONS,
                        ...(formState.hang ? [formState.hang] : []),
                      ])
                    ).map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Khóa đào tạo (Ô tô Đại Phát)
                  </label>
                  <input
                    type="text"
                    list="grad-checkin-roster-courses"
                    value={formState.maKhoa}
                    onChange={(e) => {
                      const val = e.target.value;
                      const found = courses.find(
                        (c) =>
                          c.maKhoa.toLowerCase() === val.toLowerCase() ||
                          c.tenKhoa.toLowerCase() === val.toLowerCase()
                      );
                      setFormState((p) => ({
                        ...p,
                        maKhoa: found ? found.maKhoa : val,
                        tenKhoa: found ? found.tenKhoa : val,
                        hang: found ? found.hang : p.hang,
                      }));
                    }}
                    placeholder="Chọn hoặc gõ Mã khóa / Tên khóa..."
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  <datalist id="grad-checkin-roster-courses">
                    {courses.map((c) => (
                      <option key={c.maKhoa} value={c.maKhoa}>
                        {c.tenKhoa} ({c.hang})
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Giáo viên hướng dẫn
                  </label>
                  <input
                    type="text"
                    value={formState.gv}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, gv: e.target.value }))
                    }
                    placeholder="Tên giáo viên..."
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mã Đăng ký (nếu có — để tìm ảnh NAS)
                  </label>
                  <input
                    type="text"
                    value={formState.maDk}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, maDk: e.target.value }))
                    }
                    placeholder="VD: DP-K40-2026-0001"
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Phân loại &amp; Áp dụng thu Bill
                  </label>
                  <select
                    value={formState.candidateType}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        candidateType: e.target.value as GraduationCandidateType,
                      }))
                    }
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-lg font-bold text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="NEW">
                      Hồ sơ mới (Thu {formatVnd(snapshot.feeConfig.newAndAbsentFee)})
                    </option>
                    <option value="ABSENT">
                      Vắng thi lại (Thu {formatVnd(snapshot.feeConfig.newAndAbsentFee)})
                    </option>
                    <option value="FAILED">
                      Rớt thi lại (Miễn thu {formatVnd(snapshot.feeConfig.failedRetakeFee)})
                    </option>
                  </select>
                </div>

                <label className="flex items-center gap-2.5 pt-5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={formState.markEligible}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        markEligible: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                  />
                  <span className="font-bold text-slate-700">
                    Đánh dấu Đủ 4 ĐK dự thi Tốt nghiệp
                  </span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-4 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {savingForm && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {formState.originalCccd
                    ? "Lưu điều chỉnh & Đồng bộ"
                    : "Thêm & Đồng bộ 2 Máy"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

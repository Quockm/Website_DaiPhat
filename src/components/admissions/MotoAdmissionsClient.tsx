"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  addStudent,
  getWaitingListStudents,
  assignWaitingStudentsToCourse,
  updateAdmissionStudent,
  deleteAdmissionStudent,
  getCourseDetailsForAdmissions,
  getNguoiNopSuggestions,
  submitCourseForApproval,
} from "@/actions/admissions";
import {
  Loader2,
  Pencil,
  Trash2,
  Check,
  X,
  Search,
  Users,
  UserPlus,
  CheckCircle2,
  Lock,
  Pin,
  Send,
  Inbox,
  ArrowDownToLine,
  Building2,
  FileText,
  MapPin,
  Zap,
  Link2,
  QrCode,
} from "lucide-react";
import CourseDecisionExportModal from "@/components/courses/CourseDecisionExportModal";
import CourseZaloGroupModal from "@/components/admissions/CourseZaloGroupModal";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { autoMaskDmyDash } from "@/lib/date-utils";

function formatDobInput(raw: string): string {
  return autoMaskDmyDash(raw);
}

function toTitleCaseVN(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function formatMonthLabel(monthKey: string): string {
  if (!monthKey) return "Chưa rõ tháng";
  const [y, m] = monthKey.split("-");
  if (!y || !m) return monthKey;
  return `Tháng ${m}/${y}`;
}

function statusBadgeStyle(status?: string) {
  if (status === "Đang tuyển sinh") return "bg-emerald-100 text-emerald-800 border-emerald-300";
  if (status === "Chờ duyệt" || status === "Mới tạo") return "bg-amber-50 text-amber-700 border-amber-200";
  if (status === "Đang đào tạo" || status === "Đang hoạt động") return "bg-blue-50 text-blue-700 border-blue-200";
  return "bg-slate-100 text-slate-600 border-slate-200";
}

export default function MotoAdmissionsClient({
  initialCourses,
  initialWaitingList = [],
  currentRecorder,
}: {
  initialCourses: any[];
  initialWaitingList?: any[];
  currentRecorder?: { nguoiNhap: string; loaiTaiKhoanNhap: string; role: string };
}) {
  const [courses, setCourses] = useState<any[]>(initialCourses);
  const [waitingList, setWaitingList] = useState<any[]>(initialWaitingList);
  const [selectedCourse, setSelectedCourse] = useState("");
  const [courseDetails, setCourseDetails] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [submittingApproval, setSubmittingApproval] = useState(false);

  // Bộ lọc gọn gàng trên 1 dải ngang duy nhất
  const [trungTamFilter, setTrungTamFilter] = useState("Đại Phát");
  const [monthFilter, setMonthFilter] = useState<string>("ALL");
  const [onlyEnrolling, setOnlyEnrolling] = useState<boolean>(false);
  const [hangFilter, setHangFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [studentSearch, setStudentSearch] = useState("");

  // Hộp thoại lấy từ Hàng chờ vào khóa đang mở
  const [pullDialogOpen, setPullDialogOpen] = useState(false);
  const [pullSelectedIds, setPullSelectedIds] = useState<string[]>([]);
  const [pullSourceFilter, setPullSourceFilter] = useState<string>("ALL");
  const [pullNguoiNopFilter, setPullNguoiNopFilter] = useState<string>("ALL");
  const [pullSearch, setPullSearch] = useState("");
  const [pulling, setPulling] = useState(false);
  const [decisionModalCourseId, setDecisionModalCourseId] = useState<string | null>(null);
  const [zaloModalCourse, setZaloModalCourse] = useState<any | null>(null);

  const [nguoiNopSuggestions, setNguoiNopSuggestions] = useState<string[]>([]);

  const entrySectionRef = useRef<HTMLDivElement>(null);
  const quickHoTenRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => setCourses(initialCourses), [initialCourses]);
  useEffect(() => setWaitingList(initialWaitingList), [initialWaitingList]);

  const reloadWaitingList = async () => {
    const fresh = await getWaitingListStudents();
    setWaitingList(fresh);
  };

  const centerCourses = useMemo(
    () => courses.filter((c) => c.trungTam === trungTamFilter),
    [courses, trungTamFilter]
  );

  const motoWaitingCount = useMemo(
    () =>
      waitingList.filter(
        (w) =>
          w.trungTamDangKy === trungTamFilter &&
          (w.hangDangKy === "A1" || w.hangDangKy === "A")
      ).length,
    [waitingList, trungTamFilter]
  );

  const availableMonths = useMemo(() => {
    const map = new Map<string, { count: number; enrolling: number }>();
    for (const c of centerCourses) {
      const mk = c.monthKey || "";
      if (!mk) continue;
      const prev = map.get(mk) || { count: 0, enrolling: 0 };
      prev.count += 1;
      if (c.status === "Đang tuyển sinh") prev.enrolling += 1;
      map.set(mk, prev);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0], "vi"))
      .map(([key, info]) => ({ key, ...info }));
  }, [centerCourses]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      if (p.get("course") || p.get("courseId")) return;
    }
    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const monthWithEnrolling = availableMonths.find((m) => m.enrolling > 0);
    if (availableMonths.some((m) => m.key === currentMonthKey)) {
      setMonthFilter(currentMonthKey);
    } else if (monthWithEnrolling) {
      setMonthFilter(monthWithEnrolling.key);
    } else if (availableMonths.length > 0) {
      setMonthFilter(availableMonths[0].key);
    } else {
      setMonthFilter("ALL");
    }
  }, [trungTamFilter, availableMonths.length]);

  useEffect(() => {
    getNguoiNopSuggestions().then(setNguoiNopSuggestions);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const centerParam = params.get("center");
      const courseParam = params.get("course") || params.get("courseId");
      if (centerParam) setTrungTamFilter(centerParam);
      if (courseParam) {
        const matched = initialCourses.find(
          (c) => String(c.id || "").trim().toLowerCase() === courseParam.trim().toLowerCase()
        );
        if (matched) {
          if (matched.trungTam) setTrungTamFilter(matched.trungTam);
          setMonthFilter("ALL");
          setSelectedCourse(matched.id);
          setTimeout(
            () => entrySectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
            120
          );
        } else {
          setSelectedCourse(courseParam);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setStudentSearch("");
    if (selectedCourse) {
      setLoading(true);
      getCourseDetailsForAdmissions(selectedCourse).then((res) => {
        setCourseDetails(res);
        setCourses((prev) =>
          prev.map((c) => {
            if (c.id !== selectedCourse) return c;
            const entered = res?.students?.length || 0;
            const cap = Number(c.luuLuong) || 0;
            return { ...c, soHocVienDaNhap: entered, isFull: cap > 0 && entered >= cap };
          })
        );
        setLoading(false);
        setTimeout(() => quickHoTenRef.current?.focus(), 100);
      });
    } else {
      setCourseDetails(null);
    }
  }, [selectedCourse]);

  const visibleCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return centerCourses
      .filter((c) => {
        if (monthFilter !== "ALL" && c.monthKey !== monthFilter) return false;
        if (onlyEnrolling && c.status !== "Đang tuyển sinh") return false;
        if (hangFilter !== "ALL" && c.hangXe !== hangFilter) return false;
        if (q) {
          return (
            String(c.id || "").toLowerCase().includes(q) ||
            String(c.name || "").toLowerCase().includes(q) ||
            String(c.khaiGiang || "").toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const aCan = a.status === "Đang tuyển sinh" && !a.isFull ? 1 : 0;
        const bCan = b.status === "Đang tuyển sinh" && !b.isFull ? 1 : 0;
        if (aCan !== bCan) return bCan - aCan;
        const aEn = a.status === "Đang tuyển sinh" ? 1 : 0;
        const bEn = b.status === "Đang tuyển sinh" ? 1 : 0;
        if (aEn !== bEn) return bEn - aEn;
        return (b.sortTs || 0) - (a.sortTs || 0);
      });
  }, [centerCourses, monthFilter, onlyEnrolling, hangFilter, searchQuery]);

  const selectedCourseData = courses.find((c) => c.id === selectedCourse);
  const feeNorm = selectedCourseData ? courseDetails?.feeNorms?.[selectedCourseData.hangXe] || 0 : 0;
  const isSelectedCourseEnrolling = selectedCourseData?.status === "Đang tuyển sinh";
  const selectedEnteredCount =
    courseDetails?.students?.length ?? (Number(selectedCourseData?.soHocVienDaNhap) || 0);
  const selectedCap = Number(selectedCourseData?.luuLuong) || 0;
  const selectedRemainingSlots =
    selectedCap > 0 ? Math.max(0, selectedCap - selectedEnteredCount) : null;
  const canEnterIntoSelected =
    Boolean(isSelectedCourseEnrolling) &&
    (selectedRemainingSlots === null || selectedRemainingSlots > 0);

  const matchingWaitingForSelectedCourse = useMemo(() => {
    if (!selectedCourseData) return [];
    return waitingList.filter(
      (w) =>
        w.trungTamDangKy === trungTamFilter && w.hangDangKy === selectedCourseData.hangXe
    );
  }, [waitingList, trungTamFilter, selectedCourseData]);

  const refreshSelectedCourse = () => {
    if (selectedCourse) {
      getCourseDetailsForAdmissions(selectedCourse).then((res) => {
        setCourseDetails(res);
        setCourses((prev) =>
          prev.map((c) => {
            if (c.id !== selectedCourse) return c;
            const entered = res?.students?.length || 0;
            const cap = Number(c.luuLuong) || 0;
            return { ...c, soHocVienDaNhap: entered, isFull: cap > 0 && entered >= cap };
          })
        );
      });
    }
    reloadWaitingList();
    router.refresh();
  };

  const handleSubmitSelectedForApproval = async () => {
    if (!selectedCourseData || selectedEnteredCount === 0) return;
    if (
      !confirm(
        `Chốt danh sách ${selectedEnteredCount} học viên của khóa "${selectedCourseData.name}" và gửi sang Chờ duyệt?`
      )
    ) {
      return;
    }
    setSubmittingApproval(true);
    const res = await submitCourseForApproval(selectedCourseData.id);
    setSubmittingApproval(false);
    if (res.success) {
      setCourses((prev) =>
        prev.map((c) => (c.id === selectedCourseData.id ? { ...c, status: "Chờ duyệt" } : c))
      );
      router.refresh();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const pullNguoiNopOptions = useMemo(() => {
    const counts = new Map<string, number>();
    let emptyCount = 0;
    for (const w of matchingWaitingForSelectedCourse) {
      const name = String(w.nguoiNop || "").trim();
      if (!name) {
        emptyCount += 1;
      } else {
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], "vi"))
      .map(([name, count]) => ({ value: name, label: `${name} (${count})` }));
    if (emptyCount > 0) {
      sorted.push({
        value: "__EMPTY__",
        label: `Chưa ghi người nộp (${emptyCount})`,
      });
    }
    return sorted;
  }, [matchingWaitingForSelectedCourse]);

  const filterPullList = (
    sourceVal: string,
    nguoiNopVal: string,
    searchVal: string
  ) => {
    const q = searchVal.trim().toLowerCase();
    return matchingWaitingForSelectedCourse.filter((w) => {
      if (sourceVal !== "ALL" && w.loaiTaiKhoanNhap !== sourceVal) return false;
      const nn = String(w.nguoiNop || "").trim();
      if (nguoiNopVal === "__EMPTY__") {
        if (nn !== "") return false;
      } else if (nguoiNopVal !== "ALL") {
        if (nn !== nguoiNopVal) return false;
      }
      if (q) {
        return (
          String(w.hoTen || "").toLowerCase().includes(q) ||
          String(w.cccd || "").toLowerCase().includes(q) ||
          String(w.soDienThoai || "").toLowerCase().includes(q) ||
          nn.toLowerCase().includes(q) ||
          String(w.nguoiNhap || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  };

  const openPullFromQueueDialog = () => {
    const maxTake =
      selectedRemainingSlots !== null
        ? Math.min(selectedRemainingSlots, matchingWaitingForSelectedCourse.length)
        : matchingWaitingForSelectedCourse.length;
    setPullSelectedIds(matchingWaitingForSelectedCourse.slice(0, maxTake).map((w) => w.id));
    setPullSourceFilter("ALL");
    setPullNguoiNopFilter("ALL");
    setPullSearch("");
    setPullDialogOpen(true);
  };

  const filteredPullCandidates = useMemo(
    () => filterPullList(pullSourceFilter, pullNguoiNopFilter, pullSearch),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matchingWaitingForSelectedCourse, pullSourceFilter, pullNguoiNopFilter, pullSearch]
  );

  const handleConfirmPull = async () => {
    if (!selectedCourseData || pullSelectedIds.length === 0) return;
    setPulling(true);
    const res = await assignWaitingStudentsToCourse(selectedCourseData.id, pullSelectedIds);
    setPulling(false);
    if (res.success) {
      setPullDialogOpen(false);
      refreshSelectedCourse();
    } else {
      alert(res.error || "Không thể đổ học viên vào khóa!");
    }
  };

  const filteredStudentsInCourse = useMemo(() => {
    const list: any[] = courseDetails?.students || [];
    const q = studentSearch.trim().toLowerCase();
    const indexed = list.map((s, idx) => ({ ...s, stt: idx + 1 }));
    if (!q) return [...indexed].reverse();
    return indexed
      .filter(
        (s) =>
          String(s.hoTen || "").toLowerCase().includes(q) ||
          String(s.cccd || "").toLowerCase().includes(q) ||
          String(s.soDienThoai || "").toLowerCase().includes(q) ||
          String(s.nguoiNop || "").toLowerCase().includes(q) ||
          String(s.nguoiNhap || "").toLowerCase().includes(q)
      )
      .reverse();
  }, [courseDetails?.students, studentSearch]);

  const isSanRecorder = currentRecorder?.loaiTaiKhoanNhap === "Tuyển sinh Sân";

  return (
    <div className="w-full space-y-4">
      {/* THANH ĐIỀU KHIỂN TINH GỌN TRÊN 1 HÀNG DUY NHẤT */}
      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-2 flex-nowrap overflow-x-auto [scrollbar-width:none]">
        <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
          {/* Segmented Trung tâm */}
          <div className="inline-flex bg-slate-100 p-0.5 rounded-lg shrink-0 flex-nowrap">
            {["Đại Phát", "Tiến Thành"].map((centerName) => {
              const active = trungTamFilter === centerName;
              return (
                <button
                  key={centerName}
                  type="button"
                  onClick={() => {
                    setTrungTamFilter(centerName);
                    setSelectedCourse("");
                  }}
                  className={`h-7 px-2 py-1 rounded-md text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    active ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {centerName}
                </button>
              );
            })}
          </div>

          {/* Dropdown chọn Tháng gọn gàng */}
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="h-8 border border-slate-200 rounded-lg px-2 text-xs font-bold bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 shrink-0"
          >
            <option value="ALL">Tất cả tháng ({centerCourses.length})</option>
            {availableMonths.map((m) => (
              <option key={m.key} value={m.key}>
                {formatMonthLabel(m.key)} ({m.count}{m.enrolling > 0 ? ` · ${m.enrolling} TS` : ""})
              </option>
            ))}
          </select>

          {/* Dropdown Hạng */}
          <select
            value={hangFilter}
            onChange={(e) => setHangFilter(e.target.value)}
            className="h-8 border border-slate-200 rounded-lg px-2 text-xs font-bold bg-slate-50 text-slate-700 shrink-0"
          >
            <option value="ALL">Mọi hạng</option>
            <option value="A1">Hạng A1</option>
            <option value="A">Hạng A</option>
          </select>

          {/* Checkbox lọc nhanh Đang tuyển sinh */}
          <label
            className="inline-flex items-center gap-1.5 px-2 h-8 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer select-none whitespace-nowrap shrink-0"
            title="Chỉ hiện khóa Đang tuyển sinh"
          >
            <input
              type="checkbox"
              checked={onlyEnrolling}
              onChange={(e) => setOnlyEnrolling(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-emerald-600"
            />
            <span>Đang TS</span>
          </label>

          {/* Tìm kiếm gọn */}
          <div className="relative w-36 xl:w-44 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã / tên..."
              className="w-full h-8 border border-slate-200 rounded-lg pl-8 pr-2 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>

        {/* Cụm bên phải: Nhãn TK nhập + Nút chuyển nhanh qua Hàng Chờ Tuyển Sinh */}
        <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
          {currentRecorder && (
            <span
              className={`hidden 2xl:inline-flex items-center gap-1 px-2 h-8 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
                isSanRecorder
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-slate-50 text-slate-600 border-slate-200"
              }`}
            >
              {isSanRecorder ? <MapPin className="w-3.5 h-3.5 text-amber-600" /> : <Building2 className="w-3.5 h-3.5 text-indigo-600" />}
              <span>{currentRecorder.nguoiNhap}</span>
            </span>
          )}

          <Link
            href={`/admissions/queue?center=${encodeURIComponent(trungTamFilter)}&hang=${
              hangFilter !== "ALL" ? hangFilter : "A1"
            }`}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-bold bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
            title="Mở Hàng Chờ Tuyển Sinh"
          >
            <Inbox className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>Hàng chờ</span>
            {motoWaitingCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[10.5px] font-black leading-none tabular-nums">
                {motoWaitingCount}
              </span>
            )}
          </Link>
        </div>
      </div>

      {/* DANH SÁCH KHÓA MÔ TÔ TRONG THÁNG (GỌN, RÕ SĨ SỐ & SỐ CHỖ CÒN NHẬN) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[360px] overflow-y-auto pr-0.5">
        {visibleCourses.length === 0 ? (
          <div className="col-span-full bg-white rounded-xl border border-slate-200 py-10 text-center text-sm text-slate-400">
            Không có khóa Mô tô nào khớp bộ lọc.
          </div>
        ) : (
          visibleCourses.map((c) => {
            const isSelected = selectedCourse === c.id;
            const isEnrolling = c.status === "Đang tuyển sinh";
            const entered = Number(c.soHocVienDaNhap) || 0;
            const cap = Number(c.luuLuong) || 0;
            const remaining = cap > 0 ? Math.max(0, cap - entered) : null;
            const canEnter = isEnrolling && (remaining === null || remaining > 0);
            const pct = cap > 0 ? Math.min(100, Math.round((entered / cap) * 100)) : entered > 0 ? 50 : 0;

            return (
              <div
                key={c.id}
                onClick={() => {
                  setSelectedCourse(c.id);
                  setTimeout(
                    () => entrySectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
                    80
                  );
                }}
                className={`rounded-xl border p-3.5 transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                  isSelected
                    ? "bg-indigo-50/70 border-indigo-500 ring-2 ring-indigo-500/20"
                    : canEnter
                    ? "bg-white border-slate-200 hover:border-indigo-300 shadow-2xs"
                    : "bg-slate-50/80 border-slate-200 opacity-85 hover:opacity-100"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 truncate" title={c.name}>
                      {c.name}
                    </div>
                    <div className="flex items-center gap-1.5 flex-nowrap overflow-hidden mt-0.5 text-xs text-slate-500">
                      <span className="whitespace-nowrap truncate">
                        Hạng <b className="text-indigo-700">{c.hangXe}</b> · KG: <b>{c.khaiGiang || "—"}</b>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setZaloModalCourse(c);
                        }}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          c.zaloGroupLink
                            ? "bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100"
                            : "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                        }`}
                        title={
                          c.zaloGroupLink
                            ? "Xem QR / sửa link nhóm Zalo lớp"
                            : "Bấm để gắn link nhóm Zalo cho khóa này"
                        }
                      >
                        {c.zaloGroupLink ? (
                          <>
                            <QrCode className="w-3 h-3 shrink-0" />
                            <span>Zalo ✓</span>
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3 h-3 shrink-0" />
                            <span>Gắn Zalo</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0 ${statusBadgeStyle(c.status)}`}>
                    {c.status}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 font-medium">
                      Đã có: <b className="text-slate-900">{entered}</b>
                      {cap > 0 ? ` / ${cap} HV` : " HV"}
                    </span>
                    <span
                      className={`font-extrabold ${
                        !isEnrolling
                          ? "text-slate-400"
                          : remaining === null || remaining > 0
                          ? "text-emerald-600"
                          : "text-rose-600"
                      }`}
                    >
                      {!isEnrolling
                        ? "Chỉ xem"
                        : remaining === null
                        ? "Đang nhận HV"
                        : remaining > 0
                        ? `Còn nhận ${remaining} HV`
                        : "Đủ chỉ tiêu"}
                    </span>
                  </div>

                  {cap > 0 && (
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          !isEnrolling ? "bg-slate-400" : remaining === 0 ? "bg-rose-500" : "bg-emerald-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* KHUNG NHẬP HỒ SƠ CỦA KHÓA ĐANG CHỌN */}
      <div ref={entrySectionRef}>
        {!selectedCourse || !selectedCourseData ? (
          <div className="border border-dashed border-slate-200 rounded-xl bg-white/60 py-8 text-center text-xs sm:text-sm text-slate-400">
            Chọn một khóa ở trên để xem danh sách học viên hoặc nhập tiếp hồ sơ.
          </div>
        ) : (
          <Card className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
            {/* Header khóa gọn sạch 1 hàng */}
            <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2 flex-nowrap overflow-x-auto [scrollbar-width:none]">
              <div className="flex items-center gap-2 min-w-0 flex-nowrap whitespace-nowrap text-xs tabular-nums">
                <span className="font-extrabold text-xs sm:text-sm truncate max-w-[180px] xl:max-w-[260px]">
                  {selectedCourseData.name}
                </span>
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono shrink-0">
                  {selectedCourseData.id}
                </span>
                <span className="text-[11px] text-slate-300 shrink-0">
                  <b className="text-white">{selectedEnteredCount}</b>
                  {selectedCap > 0 ? `/${selectedCap}` : ""} HV
                  {isSelectedCourseEnrolling && selectedRemainingSlots !== null && (
                    <span className="text-emerald-400 font-bold ml-1">
                      (Còn {selectedRemainingSlots})
                    </span>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setZaloModalCourse(selectedCourseData)}
                  className={
                    selectedCourseData.zaloGroupLink
                      ? "h-7 px-2 bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/40 font-bold text-[11px] cursor-pointer whitespace-nowrap shrink-0"
                      : "h-7 px-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] cursor-pointer whitespace-nowrap shrink-0"
                  }
                  title={
                    selectedCourseData.zaloGroupLink
                      ? "Xem QR, sao chép hoặc đổi link nhóm Zalo lớp"
                      : "Gắn link nhóm Zalo lớp cho khóa này"
                  }
                >
                  {selectedCourseData.zaloGroupLink ? (
                    <>
                      <QrCode className="w-3 h-3" />
                      <span>Zalo ✓</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3 h-3" />
                      <span>Gắn Zalo</span>
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => setDecisionModalCourseId(selectedCourseData.id)}
                  className="h-7 px-2 bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-[11px] cursor-pointer whitespace-nowrap shrink-0"
                  title="Xem trước, in hoặc tải file Word Quyết định mở khóa"
                >
                  <FileText className="w-3 h-3" />
                  <span>In QĐ</span>
                </Button>

                {canEnterIntoSelected && matchingWaitingForSelectedCourse.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={openPullFromQueueDialog}
                    className="h-7 px-2 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-[11px] cursor-pointer whitespace-nowrap shrink-0"
                    title="Lấy học viên từ Hàng chờ Tuyển sinh"
                  >
                    <ArrowDownToLine className="w-3 h-3" />
                    <span>Hàng chờ ({matchingWaitingForSelectedCourse.length})</span>
                  </Button>
                )}

                {isSelectedCourseEnrolling && selectedEnteredCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSubmitSelectedForApproval}
                    disabled={submittingApproval}
                    className="h-7 px-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[11px] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {submittingApproval ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Send className="w-3 h-3" />
                    )}
                    <span>Gửi duyệt</span>
                  </Button>
                )}
              </div>
            </div>

            {canEnterIntoSelected ? (
              <FastMotoEntryBar
                inputRef={quickHoTenRef}
                maKhoa={selectedCourseData.id}
                feeNorm={feeNorm}
                giaoVien={courseDetails?.teachers?.[0]?.name || ""}
                remainingSlots={selectedRemainingSlots}
                nguoiNopSuggestions={nguoiNopSuggestions}
                onAdded={refreshSelectedCourse}
              />
            ) : (
              <div className="px-4 py-3 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between gap-2 flex-wrap text-xs font-medium text-amber-900">
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                  {!isSelectedCourseEnrolling
                    ? `Khóa đang ở trạng thái "${selectedCourseData.status}" (chỉ xem danh sách).`
                    : `Khóa đã đủ lưu lượng (${selectedEnteredCount}/${selectedCap} HV).`}
                </span>
                <Link
                  href={`/admissions/queue?center=${encodeURIComponent(trungTamFilter)}&hang=${selectedCourseData.hangXe}`}
                  className="text-amber-800 font-bold underline hover:text-amber-950"
                >
                  Nhập tiếp vào Hàng chờ &rarr;
                </Link>
              </div>
            )}

            {/* Thanh tìm kiếm học viên trong khóa */}
            <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-indigo-600" />
                Học viên trong khóa ({selectedEnteredCount})
              </span>
              <div className="relative w-56 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Tìm tên, CCCD, người nhập..."
                  className="w-full h-8 border border-slate-200 rounded-lg pl-8 pr-2.5 text-xs bg-slate-50 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="overflow-x-auto bg-white">
              <div className="min-w-[1080px]">
                <div className="grid grid-cols-[48px_1.8fr_110px_110px_135px_1.2fr_1.3fr_70px_70px_86px] gap-2.5 bg-slate-50 px-4 py-2 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200">
                  <div className="text-center">STT</div>
                  <div>Họ và tên</div>
                  <div>Ngày sinh</div>
                  <div>Số ĐT</div>
                  <div>CCCD</div>
                  <div>Người nộp</div>
                  <div>Người nhập</div>
                  <div className="text-center">TT</div>
                  <div className="text-center">HĐ</div>
                  <div className="text-right">Thao tác</div>
                </div>

                {loading ? (
                  <div className="py-10 text-center text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin mx-auto text-indigo-500" />
                  </div>
                ) : filteredStudentsInCourse.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Chưa có học viên nào trong khóa này.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredStudentsInCourse.map((student: any) => (
                      <SavedMotoStudentRow
                        key={student.id}
                        student={student}
                        stt={student.stt}
                        editable={isSelectedCourseEnrolling}
                        feeNorm={feeNorm}
                        maKhoa={selectedCourse}
                        nguoiNopSuggestions={nguoiNopSuggestions}
                        onUpdated={refreshSelectedCourse}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Card>
        )}
      </div>

      {/* HỘP THOẠI LẤY TỪ HÀNG CHỜ */}
      <Dialog open={pullDialogOpen} onOpenChange={setPullDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[88vh] grid grid-rows-[auto_auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
          <div className="bg-slate-900 text-white px-5 py-4">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-white">
                Lấy học viên từ Hàng chờ vào {selectedCourseData?.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-300">
                {selectedRemainingSlots !== null
                  ? `Khóa còn nhận tối đa ${selectedRemainingSlots} học viên.`
                  : "Tích chọn học viên để đưa vào khóa."}
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            {selectedRemainingSlots !== null && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setPullSelectedIds(
                    filteredPullCandidates.slice(0, selectedRemainingSlots).map((w) => w.id)
                  )
                }
                className="h-8 text-xs font-bold"
              >
                <Zap className="w-3.5 h-3.5 text-indigo-600" />
                Chọn đủ {Math.min(selectedRemainingSlots, filteredPullCandidates.length)} chỗ trống
              </Button>
            )}
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <select
                value={pullNguoiNopFilter}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setPullNguoiNopFilter(nextVal);
                  const nextCandidates = filterPullList(
                    pullSourceFilter,
                    nextVal,
                    pullSearch
                  );
                  const maxTake =
                    selectedRemainingSlots !== null
                      ? Math.min(selectedRemainingSlots, nextCandidates.length)
                      : nextCandidates.length;
                  setPullSelectedIds(
                    nextCandidates.slice(0, maxTake).map((w) => w.id)
                  );
                }}
                aria-label="Lọc theo người nộp"
                className="h-8 border border-indigo-200 rounded-lg px-2 text-xs font-semibold bg-white text-slate-800 max-w-[210px]"
              >
                <option value="ALL">
                  Tất cả người nộp ({matchingWaitingForSelectedCourse.length})
                </option>
                {pullNguoiNopOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={pullSourceFilter}
                onChange={(e) => {
                  const nextSource = e.target.value;
                  setPullSourceFilter(nextSource);
                  const nextCandidates = filterPullList(
                    nextSource,
                    pullNguoiNopFilter,
                    pullSearch
                  );
                  const maxTake =
                    selectedRemainingSlots !== null
                      ? Math.min(selectedRemainingSlots, nextCandidates.length)
                      : nextCandidates.length;
                  setPullSelectedIds(
                    nextCandidates.slice(0, maxTake).map((w) => w.id)
                  );
                }}
                className="h-8 border border-slate-200 rounded-lg px-2 text-xs bg-white"
              >
                <option value="ALL">Mọi nguồn TK</option>
                <option value="Tuyển sinh Văn phòng">TK Văn phòng</option>
                <option value="Tuyển sinh Sân">TK Bên Sân</option>
              </select>
              <input
                type="text"
                value={pullSearch}
                onChange={(e) => setPullSearch(e.target.value)}
                placeholder="Tìm tên / CCCD / người nộp..."
                className="h-8 border border-slate-200 rounded-lg px-2.5 text-xs bg-white"
              />
            </div>
          </div>

          <div className="overflow-y-auto bg-white divide-y divide-slate-100">
            {filteredPullCandidates.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-400">
                Không có học viên nào trong Hàng chờ khớp bộ lọc Người nộp hiện tại.
              </div>
            ) : (
              filteredPullCandidates.map((w, idx) => {
                const checked = pullSelectedIds.includes(w.id);
                const disabled =
                  !checked &&
                  selectedRemainingSlots !== null &&
                  pullSelectedIds.length >= selectedRemainingSlots;
                const isSan = w.loaiTaiKhoanNhap === "Tuyển sinh Sân";
                return (
                  <label
                    key={w.id}
                    className={`px-5 py-2.5 flex items-center justify-between gap-3 text-xs cursor-pointer ${
                      checked ? "bg-emerald-50/50" : "hover:bg-slate-50"
                    } ${disabled ? "opacity-50" : ""}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() =>
                          setPullSelectedIds((prev) =>
                            prev.includes(w.id) ? prev.filter((x) => x !== w.id) : [...prev, w.id]
                          )
                        }
                        className="w-4 h-4 rounded text-emerald-600"
                      />
                      <span className="text-slate-400 font-semibold">#{idx + 1}</span>
                      <div>
                        <div className="font-bold text-slate-900">{w.hoTen}</div>
                        <div className="text-slate-500">
                          {w.ngaySinh} · {w.soDienThoai} · CCCD: {w.cccd}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      {w.nguoiNop && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-violet-50 text-violet-700 border border-violet-200">
                          Người nộp: {w.nguoiNop}
                        </span>
                      )}
                      {w.nguoiNhap && (
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            isSan ? "bg-amber-50 text-amber-800" : "bg-sky-50 text-sky-700"
                          }`}
                        >
                          {w.nguoiNhap} ({isSan ? "Sân" : "VP"})
                        </span>
                      )}
                    </div>
                  </label>
                );
              })
            )}
          </div>

          <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              Đã chọn: <b>{pullSelectedIds.length}</b> học viên
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setPullDialogOpen(false)}>
                Hủy
              </Button>
              <Button
                size="sm"
                disabled={pulling || pullSelectedIds.length === 0}
                onClick={handleConfirmPull}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {pulling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Đổ vào khóa
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <CourseDecisionExportModal
        open={Boolean(decisionModalCourseId)}
        maKhoa={decisionModalCourseId}
        onClose={() => setDecisionModalCourseId(null)}
      />

      <CourseZaloGroupModal
        course={zaloModalCourse}
        onClose={() => setZaloModalCourse(null)}
        onSaved={(maKhoa, link, name) => {
          setCourses((prev) =>
            prev.map((item) =>
              item.id === maKhoa
                ? { ...item, zaloGroupLink: link, zaloGroupName: name }
                : item
            )
          );
        }}
      />
    </div>
  );
}

function FastMotoEntryBar({
  inputRef,
  maKhoa,
  feeNorm,
  giaoVien,
  remainingSlots,
  nguoiNopSuggestions,
  onAdded,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  maKhoa: string;
  feeNorm: number;
  giaoVien: string;
  remainingSlots: number | null;
  nguoiNopSuggestions: string[];
  onAdded: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    hoTen: "",
    ngaySinh: "",
    soDienThoai: "",
    cccd: "",
    nguoiNop: "",
  });
  const [pinNguoiNop, setPinNguoiNop] = useState(true);
  const [thanhToan, setThanhToan] = useState(false);
  const [hopDong, setHopDong] = useState(false);
  const [justSavedName, setJustSavedName] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = toTitleCaseVN(formData.hoTen);
    if (!cleanName || !formData.ngaySinh.trim() || !formData.soDienThoai.trim() || !formData.cccd.trim()) {
      alert("Vui lòng nhập đủ Họ tên, Ngày sinh, SĐT và Số CCCD!");
      return;
    }

    setSaving(true);
    const effectiveFee = feeNorm > 0 ? feeNorm : 1;
    const res = await addStudent({
      maKhoa,
      giaoVien,
      hoTen: cleanName,
      ngaySinh: formData.ngaySinh.trim(),
      soDienThoai: formData.soDienThoai.trim(),
      cccd: formData.cccd.trim(),
      nguoiNop: formData.nguoiNop.trim(),
      tienThu: thanhToan ? "Đã thanh toán" : "",
      hinhThucThu: hopDong ? "Đã nộp HD" : "",
      daNop: thanhToan ? effectiveFee : 0,
      conNo: thanhToan ? 0 : effectiveFee,
    });
    setSaving(false);

    if (res.success) {
      setJustSavedName(cleanName);
      setTimeout(() => setJustSavedName(null), 2200);
      setFormData((prev) => ({
        hoTen: "",
        ngaySinh: "",
        soDienThoai: "",
        cccd: "",
        nguoiNop: pinNguoiNop ? prev.nguoiNop : "",
      }));
      onAdded();
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      alert(res.error || "Không thể thêm học viên!");
    }
  };

  return (
    <div className="p-4 bg-slate-50/80 border-b border-slate-200 space-y-2.5">
      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-center">
        <div className="lg:col-span-3">
          <Input
            ref={inputRef}
            placeholder="Họ và tên *"
            value={formData.hoTen}
            onChange={(e) => setFormData({ ...formData, hoTen: e.target.value })}
            onBlur={() =>
              formData.hoTen.trim() &&
              setFormData((prev) => ({ ...prev, hoTen: toTitleCaseVN(prev.hoTen) }))
            }
            className="h-9 bg-white font-semibold"
          />
        </div>
        <div className="lg:col-span-2">
          <Input
            placeholder="Ngày sinh (dd-mm-yyyy) *"
            value={formData.ngaySinh}
            onChange={(e) => setFormData({ ...formData, ngaySinh: formatDobInput(e.target.value) })}
            className="h-9 bg-white"
          />
        </div>
        <div className="lg:col-span-2">
          <Input
            placeholder="Số điện thoại *"
            value={formData.soDienThoai}
            onChange={(e) => setFormData({ ...formData, soDienThoai: e.target.value })}
            className="h-9 bg-white"
          />
        </div>
        <div className="lg:col-span-2">
          <Input
            placeholder="Số CCCD *"
            value={formData.cccd}
            onChange={(e) => setFormData({ ...formData, cccd: e.target.value })}
            className="h-9 bg-white font-mono"
          />
        </div>
        <div className="lg:col-span-3">
          <Input
            placeholder="Người nộp / Đầu mối"
            value={formData.nguoiNop}
            onChange={(e) => setFormData({ ...formData, nguoiNop: e.target.value })}
            list={`fast-moto-${maKhoa}`}
            className="h-9 bg-white"
          />
          <datalist id={`fast-moto-${maKhoa}`}>
            {nguoiNopSuggestions?.map((name: string, i: number) => (
              <option key={i} value={name} />
            ))}
          </datalist>
        </div>

        <div className="sm:col-span-2 lg:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={thanhToan}
                onChange={(e) => setThanhToan(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600"
              />
              <span>Đã thanh toán</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hopDong}
                onChange={(e) => setHopDong(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600"
              />
              <span>Có Hợp đồng</span>
            </label>
            <button
              type="button"
              onClick={() => setPinNguoiNop((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs cursor-pointer ${
                pinNguoiNop ? "bg-indigo-100 text-indigo-700" : "text-slate-400"
              }`}
            >
              <Pin className="w-3 h-3" />
              <span>Ghim Người nộp</span>
            </button>
            {justSavedName && (
              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Đã lưu {justSavedName}
              </span>
            )}
          </div>

          <Button
            type="submit"
            disabled={saving}
            className="h-9 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            <span>
              Lưu Học Viên (Enter){remainingSlots !== null ? ` · Còn ${remainingSlots} chỗ` : ""}
            </span>
          </Button>
        </div>
      </form>
    </div>
  );
}

function SavedMotoStudentRow({
  student,
  stt,
  editable,
  feeNorm,
  maKhoa,
  nguoiNopSuggestions,
  onUpdated,
}: any) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    hoTen: student.hoTen || "",
    ngaySinh: student.ngaySinh || "",
    soDienThoai: student.soDienThoai || "",
    cccd: student.cccd || "",
    nguoiNop: student.nguoiNop || "",
  });
  const isPaidInitial =
    student.tienThu === "Đã thanh toán" || student.tienThu === "1" || student.daNop > 0;
  const isHdInitial = student.hinhThucThu === "Đã nộp HD" || student.hinhThucThu === "1";
  const [thanhToan, setThanhToan] = useState(isPaidInitial);
  const [hopDong, setHopDong] = useState(isHdInitial);
  const isSan = student.loaiTaiKhoanNhap === "Tuyển sinh Sân";

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const effectiveFee = feeNorm > 0 ? feeNorm : 1;
    const res = await updateAdmissionStudent({
      maDK: student.id,
      ...formData,
      hoTen: toTitleCaseVN(formData.hoTen),
      tienThu: thanhToan ? "Đã thanh toán" : "",
      hinhThucThu: hopDong ? "Đã nộp HD" : "",
      daNop: thanhToan ? effectiveFee : 0,
      conNo: thanhToan ? 0 : effectiveFee,
    });
    setSaving(false);
    if (res.success) {
      setEditing(false);
      onUpdated();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`Xóa học viên "${student.hoTen}" khỏi khóa?`)) return;
    setSaving(true);
    const res = await deleteAdmissionStudent(student.id);
    setSaving(false);
    if (res.success) onUpdated();
    else alert("Lỗi: " + res.error);
  };

  if (editing && editable) {
    return (
      <form
        onSubmit={handleUpdate}
        className="grid grid-cols-[48px_1.8fr_110px_110px_135px_1.2fr_1.3fr_70px_70px_86px] gap-2.5 px-4 py-2 items-center bg-indigo-50/40"
      >
        <div className="text-center text-xs font-bold">{stt}</div>
        <Input
          value={formData.hoTen}
          onChange={(e) => setFormData({ ...formData, hoTen: e.target.value })}
          className="h-8 text-xs bg-white"
        />
        <Input
          value={formData.ngaySinh}
          onChange={(e) => setFormData({ ...formData, ngaySinh: formatDobInput(e.target.value) })}
          className="h-8 text-xs bg-white"
        />
        <Input
          value={formData.soDienThoai}
          onChange={(e) => setFormData({ ...formData, soDienThoai: e.target.value })}
          className="h-8 text-xs bg-white"
        />
        <Input
          value={formData.cccd}
          onChange={(e) => setFormData({ ...formData, cccd: e.target.value })}
          className="h-8 text-xs bg-white font-mono"
        />
        <Input
          value={formData.nguoiNop}
          onChange={(e) => setFormData({ ...formData, nguoiNop: e.target.value })}
          list={`edit-m-${maKhoa}-${student.id}`}
          className="h-8 text-xs bg-white"
        />
        <div className="text-xs text-slate-500 truncate">{student.nguoiNhap || "—"}</div>
        <div className="flex justify-center">
          <input type="checkbox" checked={thanhToan} onChange={(e) => setThanhToan(e.target.checked)} />
        </div>
        <div className="flex justify-center">
          <input type="checkbox" checked={hopDong} onChange={(e) => setHopDong(e.target.checked)} />
        </div>
        <div className="flex justify-end gap-1">
          <Button type="submit" size="sm" disabled={saving} className="h-7 px-2 bg-emerald-600 text-white">
            <Check className="w-3.5 h-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)} className="h-7 px-2">
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
        <datalist id={`edit-m-${maKhoa}-${student.id}`}>
          {nguoiNopSuggestions?.map((name: string, i: number) => (
            <option key={i} value={name} />
          ))}
        </datalist>
      </form>
    );
  }

  return (
    <div className="grid grid-cols-[48px_1.8fr_110px_110px_135px_1.2fr_1.3fr_70px_70px_86px] gap-2.5 px-4 py-2.5 items-center text-sm hover:bg-slate-50/80">
      <div className="text-center text-xs font-semibold text-slate-400">{stt}</div>
      <div className="font-bold text-slate-900 truncate" title={student.hoTen}>
        {student.hoTen}
      </div>
      <div className="text-xs text-slate-600 whitespace-nowrap">{student.ngaySinh}</div>
      <div className="text-xs text-slate-600 whitespace-nowrap">{student.soDienThoai}</div>
      <div className="font-mono text-xs text-slate-600 whitespace-nowrap">{student.cccd}</div>
      <div className="text-xs text-slate-600 truncate">{student.nguoiNop || "—"}</div>
      <div className="min-w-0">
        {student.nguoiNhap ? (
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-medium text-slate-700 truncate">{student.nguoiNhap}</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                isSan ? "bg-amber-50 text-amber-800" : "bg-sky-50 text-sky-700"
              }`}
            >
              {isSan ? "Sân" : "VP"}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )}
      </div>
      <div className="text-center text-xs font-bold text-emerald-600">{isPaidInitial ? "✓" : ""}</div>
      <div className="text-center text-xs font-bold text-indigo-600">{isHdInitial ? "✓" : ""}</div>
      <div className="flex items-center justify-end gap-1">
        {editable ? (
          <>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded cursor-pointer"
              title="Sửa"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
              title="Xóa"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <span className="text-[11px] text-slate-300">—</span>
        )}
      </div>
    </div>
  );
}

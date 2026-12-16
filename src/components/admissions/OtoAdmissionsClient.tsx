"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
  User,
  Car,
  Briefcase,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  ChevronsUpDown,
  Inbox,
  Pencil,
  Trash2,
  Check,
  X,
  Building2,
  MapPin,
  Search,
  Send,
  ArrowDownToLine,
  FileText,
  Zap,
  Link2,
  QrCode,
} from "lucide-react";
import CourseDecisionExportModal from "@/components/courses/CourseDecisionExportModal";
import CourseZaloGroupModal from "@/components/admissions/CourseZaloGroupModal";
import { ActionMenu } from "@/components/ui/action-menu";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getDauMois, DauMoi } from "@/actions/daumoi";

import { autoMaskDmyDash } from "@/lib/date-utils";

function formatDobInput(raw: string): string {
  return autoMaskDmyDash(raw);
}

function formatMonthLabel(monthKey: string): string {
  if (!monthKey) return "Chưa rõ tháng";
  const [y, m] = monthKey.split("-");
  if (!y || !m) return monthKey;
  return `Tháng ${m}/${y}`;
}

function statusBadgeStyle(status?: string) {
  if (status === "Đang tuyển sinh")
    return "bg-emerald-100 text-emerald-800 border-emerald-300";
  if (status === "Chờ duyệt" || status === "Mới tạo")
    return "bg-amber-50 text-amber-700 border-amber-200";
  if (status === "Đang đào tạo" || status === "Đang hoạt động")
    return "bg-blue-50 text-blue-700 border-blue-200";
  return "bg-slate-100 text-slate-600 border-slate-200";
}

function isMatchingOtoHang(studentHang: string, courseHang: string): boolean {
  const s = (studentHang || "").trim().toUpperCase();
  const c = (courseHang || "").trim().toUpperCase();
  if (!s || !c || s === c) return true;
  const btd = ["B-TD", "B1", "B11", "B.01", "B01", "BSTD"];
  const bss = ["B-SS", "B2", "B", "BSS"];
  if (btd.includes(s) && btd.includes(c)) return true;
  if (bss.includes(s) && bss.includes(c)) return true;
  return false;
}

export default function OtoAdmissionsClient({
  initialCourses,
  initialWaitingList = [],
  currentRecorder,
  isTienThanhOtoOnly = false,
}: {
  initialCourses: any[];
  initialWaitingList?: any[];
  currentRecorder?: { nguoiNhap: string; loaiTaiKhoanNhap: string; role: string };
  isTienThanhOtoOnly?: boolean;
}) {
  const [courses, setCourses] = useState<any[]>(initialCourses);
  const [waitingList, setWaitingList] = useState<any[]>(initialWaitingList);
  const [selectedCourse, setSelectedCourse] = useState("");
  const [courseDetails, setCourseDetails] = useState<any>(null);
  const [loadingCourse, setLoadingCourse] = useState(false);
  const [submittingApproval, setSubmittingApproval] = useState(false);

  // Bộ lọc trên 1 thanh điều khiển giống Tuyển sinh Moto
  const [trungTamFilter, setTrungTamFilter] = useState(
    isTienThanhOtoOnly ? "Tiến Thành" : "Đại Phát"
  );
  const [monthFilter, setMonthFilter] = useState<string>("ALL");
  const [hangFilter, setHangFilter] = useState<string>("ALL");
  const [onlyAvailable, setOnlyAvailable] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [expandedCar, setExpandedCar] = useState<string | null>(null);
  const [expandAll, setExpandAll] = useState<boolean>(false);
  const [, setDaumois] = useState<DauMoi[]>([]);
  const [nguoiNopSuggestions, setNguoiNopSuggestions] = useState<string[]>([]);

  // Hộp thoại lấy từ Hàng chờ vào khóa Ô tô đang chọn
  const [pullDialogOpen, setPullDialogOpen] = useState(false);
  const [pullSelectedIds, setPullSelectedIds] = useState<string[]>([]);
  const [pullTargetCar, setPullTargetCar] = useState<string>("");
  const [pullSourceFilter, setPullSourceFilter] = useState<string>("ALL");
  const [pullNguoiNopFilter, setPullNguoiNopFilter] = useState<string>("ALL");
  const [pullSearch, setPullSearch] = useState("");
  const [pulling, setPulling] = useState(false);
  const [decisionModalCourseId, setDecisionModalCourseId] = useState<string | null>(null);
  const [zaloModalCourse, setZaloModalCourse] = useState<any | null>(null);

  const entrySectionRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => setCourses(initialCourses), [initialCourses]);
  useEffect(() => setWaitingList(initialWaitingList), [initialWaitingList]);

  const reloadWaitingList = async () => {
    const fresh = await getWaitingListStudents();
    setWaitingList(fresh);
  };

  const fetchDauMoiList = async () => {
    const list = await getDauMois();
    setDaumois(list);
    const suggestions = await getNguoiNopSuggestions();
    setNguoiNopSuggestions(suggestions);
  };

  useEffect(() => {
    fetchDauMoiList();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const centerParam = params.get("center");
      const courseParam = params.get("course") || params.get("courseId");
      if (centerParam && !isTienThanhOtoOnly) {
        setTrungTamFilter(centerParam);
      }
      if (courseParam) {
        const matched = initialCourses.find(
          (c) => String(c.id || "").trim().toLowerCase() === courseParam.trim().toLowerCase()
        );
        if (matched) {
          if (!isTienThanhOtoOnly && matched.trungTam) {
            setTrungTamFilter(matched.trungTam);
          }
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
  }, [isTienThanhOtoOnly, initialCourses]);

  const centerCourses = useMemo(
    () => courses.filter((c) => c.trungTam === trungTamFilter),
    [courses, trungTamFilter]
  );

  const availableHangs = useMemo(() => {
    const set = new Set<string>();
    centerCourses.forEach((c) => {
      if (c.hangXe) set.add(c.hangXe);
    });
    return Array.from(set);
  }, [centerCourses]);

  const availableMonths = useMemo(() => {
    const map = new Map<string, { count: number; availableCount: number }>();
    for (const c of centerCourses) {
      const mk = c.monthKey || "";
      if (!mk) continue;
      const prev = map.get(mk) || { count: 0, availableCount: 0 };
      prev.count += 1;
      if (!c.isFull) prev.availableCount += 1;
      map.set(mk, prev);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0], "vi"))
      .map(([key, info]) => ({ key, ...info }));
  }, [centerCourses]);

  useEffect(() => {
    if (selectedCourse) {
      setLoadingCourse(true);
      getCourseDetailsForAdmissions(selectedCourse).then((res) => {
        setCourseDetails(res);
        setCourses((prev) =>
          prev.map((c) => {
            if (c.id !== selectedCourse) return c;
            const entered = res?.students?.length || 0;
            const cap = Number(c.luuLuong) || 0;
            return {
              ...c,
              soHocVienDaNhap: entered,
              soXe: res?.cars?.length ?? c.soXe ?? 0,
              soGV: res?.teachers?.length ?? c.soGV ?? 0,
              isFull: cap > 0 && entered >= cap,
            };
          })
        );
        setLoadingCourse(false);
        if (res?.cars?.length > 0) {
          const courseObj = courses.find((c) => c.id === selectedCourse);
          const r = courseObj ? res?.rates?.[courseObj.hangXe] || 5 : 5;
          const firstAvailableCar = res.cars.find((car: any, idx: number) => {
            const teacher = res.teachers?.[idx] || { name: "Chưa có GV" };
            const enrolled = (res.students || []).filter((s: any) =>
              s.dauMoi ? s.dauMoi === car.bienSo : s.giaoVien === teacher.name
            ).length;
            return enrolled < r;
          });
          setExpandedCar((firstAvailableCar || res.cars[0]).bienSo);
        }
      });
    } else {
      setCourseDetails(null);
      setExpandedCar(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCourse]);

  const visibleCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return centerCourses
      .filter((c) => {
        if (monthFilter !== "ALL" && c.monthKey !== monthFilter) return false;
        if (hangFilter !== "ALL" && c.hangXe !== hangFilter) return false;
        if (onlyAvailable && c.isFull) return false;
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
        // Ưu tiên khóa Đang tuyển sinh và còn chỗ trống lên đầu (giống Moto)
        const aOpen = a.status === "Đang tuyển sinh" && !a.isFull ? 1 : 0;
        const bOpen = b.status === "Đang tuyển sinh" && !b.isFull ? 1 : 0;
        if (aOpen !== bOpen) return bOpen - aOpen;
        if (a.isFull !== b.isFull) return a.isFull ? 1 : -1;
        return (b.sortTs || 0) - (a.sortTs || 0);
      });
  }, [centerCourses, monthFilter, hangFilter, onlyAvailable, searchQuery]);

  const selectedCourseData = courses.find((c) => c.id === selectedCourse);
  const rate = selectedCourseData
    ? courseDetails?.rates?.[selectedCourseData.hangXe] || 5
    : 5;
  const feeNorm = selectedCourseData
    ? courseDetails?.feeNorms?.[selectedCourseData.hangXe] || 0
    : 0;

  const selectedEnteredCount =
    courseDetails?.students?.length ?? (Number(selectedCourseData?.soHocVienDaNhap) || 0);
  const selectedCap = Number(selectedCourseData?.luuLuong) || 0;
  const selectedRemainingSlots =
    selectedCap > 0 ? Math.max(0, selectedCap - selectedEnteredCount) : null;
  const selectedSoXe =
    courseDetails?.cars?.length ?? (Number(selectedCourseData?.soXe) || 0);
  const selectedSoGV =
    courseDetails?.teachers?.length ?? (Number(selectedCourseData?.soGV) || 0);

  const canPullFromQueue =
    Boolean(selectedCourseData) &&
    (selectedCourseData.status === "Đang tuyển sinh" ||
      selectedCourseData.status === "Mới tạo") &&
    (selectedRemainingSlots === null || selectedRemainingSlots > 0);

  const matchingWaitingForSelectedCourse = useMemo(() => {
    if (!selectedCourseData) return [];
    return waitingList.filter(
      (w) =>
        w.trungTamDangKy === trungTamFilter &&
        w.hangDangKy !== "A1" &&
        w.hangDangKy !== "A" &&
        isMatchingOtoHang(w.hangDangKy, selectedCourseData.hangXe)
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
            return {
              ...c,
              soHocVienDaNhap: entered,
              soXe: res?.cars?.length ?? c.soXe ?? 0,
              soGV: res?.teachers?.length ?? c.soGV ?? 0,
              isFull: cap > 0 && entered >= cap,
            };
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
      setCourses((prev) => prev.filter((c) => c.id !== selectedCourseData.id));
      setSelectedCourse("");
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

  const filterPullList = useCallback(
    (sourceVal: string, nguoiNopVal: string, searchVal: string) => {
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
    },
    [matchingWaitingForSelectedCourse]
  );

  const openPullFromQueueDialog = () => {
    const defaultCar = expandedCar || courseDetails?.cars?.[0]?.bienSo || "";
    setPullTargetCar(defaultCar);
    const maxTake =
      selectedRemainingSlots !== null
        ? Math.min(selectedRemainingSlots, matchingWaitingForSelectedCourse.length)
        : matchingWaitingForSelectedCourse.length;
    setPullSelectedIds(
      matchingWaitingForSelectedCourse.slice(0, maxTake).map((w) => w.id)
    );
    setPullSourceFilter("ALL");
    setPullNguoiNopFilter("ALL");
    setPullSearch("");
    setPullDialogOpen(true);
  };

  const filteredPullCandidates = useMemo(
    () => filterPullList(pullSourceFilter, pullNguoiNopFilter, pullSearch),
    [filterPullList, pullSourceFilter, pullNguoiNopFilter, pullSearch]
  );

  const handleConfirmPull = async () => {
    if (!selectedCourseData || pullSelectedIds.length === 0) return;
    setPulling(true);
    let chosenGV = "";
    if (pullTargetCar && courseDetails?.cars) {
      const idx = courseDetails.cars.findIndex(
        (c: any) => c.bienSo === pullTargetCar
      );
      if (idx >= 0 && courseDetails.teachers?.[idx]) {
        chosenGV = courseDetails.teachers[idx].name || "";
      }
    }
    const res = await assignWaitingStudentsToCourse(
      selectedCourseData.id,
      pullSelectedIds,
      {
        dauMoi: pullTargetCar || undefined,
        giaoVien: chosenGV || undefined,
      }
    );
    setPulling(false);
    if (res.success) {
      setPullDialogOpen(false);
      refreshSelectedCourse();
    } else {
      alert(res.error || "Không thể đổ học viên vào khóa!");
    }
  };

  const otoWaitingCount = useMemo(
    () =>
      waitingList.filter(
        (w) =>
          w.trungTamDangKy === trungTamFilter &&
          w.hangDangKy !== "A1" &&
          w.hangDangKy !== "A"
      ).length,
    [waitingList, trungTamFilter]
  );

  const isSanRecorder = currentRecorder?.loaiTaiKhoanNhap === "Tuyển sinh Sân";

  return (
    <div className="w-full space-y-4">
      {/* THANH ĐIỀU KHIỂN TINH GỌN TRÊN 1 HÀNG */}
      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/85 shadow-2xs flex items-center justify-between gap-2 flex-nowrap overflow-x-auto [scrollbar-width:none]">
        <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
          {/* Segmented Trung tâm */}
          {isTienThanhOtoOnly ? (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 h-8 rounded-lg bg-cyan-50 border border-cyan-200 text-cyan-900 text-xs font-extrabold tabular-nums whitespace-nowrap shrink-0">
              <span>Tiến Thành ({centerCourses.length} Ô tô)</span>
            </div>
          ) : (
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg shrink-0 flex-nowrap">
              {["Đại Phát", "Tiến Thành"].map((centerName) => {
                const count = courses.filter((c) => c.trungTam === centerName).length;
                const active = trungTamFilter === centerName;
                return (
                  <button
                    key={centerName}
                    type="button"
                    onClick={() => {
                      setTrungTamFilter(centerName);
                      setSelectedCourse("");
                    }}
                    className={`h-7 px-2 py-1 rounded-md text-xs font-bold transition-all cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
                      active
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {centerName} <span className="text-[11px] opacity-70">({count})</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Lọc theo Tháng */}
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="h-8 border border-slate-200 rounded-lg px-2 text-xs font-semibold bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shrink-0"
          >
            <option value="ALL">Tất cả tháng ({centerCourses.length})</option>
            {availableMonths.map((m) => (
              <option key={m.key} value={m.key}>
                {formatMonthLabel(m.key)} ({m.count}
                {m.availableCount > 0 ? ` · ${m.availableCount} trống` : ""})
              </option>
            ))}
          </select>

          {/* Lọc theo Hạng xe Ô tô */}
          <select
            value={hangFilter}
            onChange={(e) => setHangFilter(e.target.value)}
            className="h-8 border border-slate-200 rounded-lg px-2 text-xs font-semibold bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shrink-0"
          >
            <option value="ALL">Mọi hạng</option>
            {(availableHangs.length > 0
              ? availableHangs
              : ["B-TD", "B-SS", "C1", "C", "D2", "D"]
            ).map((h) => (
              <option key={h} value={h}>
                Hạng {h}
              </option>
            ))}
          </select>

          {/* Checkbox chỉ hiện khóa còn chỗ trống */}
          <label
            className="inline-flex items-center gap-1.5 px-2 h-8 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer select-none whitespace-nowrap shrink-0"
            title="Chỉ hiện các khóa còn chỗ trống"
          >
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => setOnlyAvailable(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-emerald-600"
            />
            <span>Còn trống</span>
          </label>

          {/* Tìm nhanh khóa */}
          <div className="relative w-36 xl:w-44 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã / tên..."
              className="w-full h-8 border border-slate-200 rounded-lg pl-8 pr-2 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Cụm phải: Người nhập + Hàng Chờ Tuyển Sinh */}
        <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
          {currentRecorder && (
            <span
              className={`hidden 2xl:inline-flex items-center gap-1 px-2 h-8 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
                isSanRecorder
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-slate-50 text-slate-600 border-slate-200"
              }`}
            >
              {isSanRecorder ? (
                <MapPin className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <Building2 className="w-3.5 h-3.5 text-indigo-600" />
              )}
              <span>{currentRecorder.nguoiNhap}</span>
            </span>
          )}

          {!isTienThanhOtoOnly && (
            <Link
              href={`/admissions/queue?center=${encodeURIComponent(trungTamFilter)}&hang=${
                selectedCourseData?.hangXe ||
                (hangFilter !== "ALL" ? hangFilter : "B-TD")
              }`}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-bold bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
              title="Mở Hàng Chờ Tuyển Sinh"
            >
              <Inbox className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Hàng chờ</span>
              {otoWaitingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[10.5px] font-black leading-none tabular-nums">
                  {otoWaitingCount}
                </span>
              )}
            </Link>
          )}
        </div>
      </div>

      {/* DANH SÁCH THẺ KHÓA Ô TÔ (GIỐNG MOTO + HIỂN THỊ THÊM SL XE & SL GV) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[380px] overflow-y-auto pr-0.5">
        {visibleCourses.length === 0 ? (
          <div className="col-span-full bg-white rounded-xl border border-slate-200 py-10 text-center text-sm text-slate-400">
            Không có khóa Ô tô nào khớp bộ lọc.
          </div>
        ) : (
          visibleCourses.map((c) => {
            const isSelected = selectedCourse === c.id;
            const entered = Number(c.soHocVienDaNhap) || 0;
            const cap = Number(c.luuLuong) || 0;
            const remaining = cap > 0 ? Math.max(0, cap - entered) : null;
            const soXe = Number(c.soXe) || 0;
            const soGV = Number(c.soGV) || 0;
            const hasSlots = remaining === null || remaining > 0;
            const pct =
              cap > 0
                ? Math.min(100, Math.round((entered / cap) * 100))
                : entered > 0
                  ? 50
                  : 0;

            return (
              <div
                key={c.id}
                onClick={() => {
                  setSelectedCourse(c.id);
                  setTimeout(
                    () =>
                      entrySectionRef.current?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      }),
                    80
                  );
                }}
                className={`rounded-xl border p-3.5 transition-all cursor-pointer flex flex-col justify-between gap-2.5 tabular-nums ${
                  isSelected
                    ? "bg-indigo-50/70 border-indigo-500 ring-2 ring-indigo-500/20"
                    : hasSlots
                      ? "bg-white border-slate-200/90 hover:border-indigo-300 shadow-2xs"
                      : "bg-slate-50/80 border-slate-200 opacity-85 hover:opacity-100"
                }`}
              >
                {/* Dòng 1: Tên khóa + Trạng thái */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div
                      className="font-bold text-sm text-slate-900 truncate"
                      title={c.name}
                    >
                      {c.name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Hạng <b className="text-indigo-700">{c.hangXe}</b> · KG:{" "}
                      <b>{c.khaiGiang || "—"}</b>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0 ${statusBadgeStyle(
                      c.status
                    )}`}
                  >
                    {c.status}
                  </span>
                </div>

                {/* Dòng 2: SL Xe & SL Giáo viên phân bổ */}
                <div className="flex items-center gap-1.5 flex-nowrap overflow-hidden">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 ${
                      soXe > 0
                        ? "bg-amber-50/80 text-amber-800 border-amber-200/80"
                        : "bg-rose-50 text-rose-700 border-rose-200"
                    }`}
                  >
                    <Car className="w-3 h-3 shrink-0" />
                    Xe: <b>{soXe}</b>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 ${
                      soGV > 0
                        ? "bg-purple-50/80 text-purple-800 border-purple-200/80"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    <Briefcase className="w-3 h-3 shrink-0" />
                    GV: <b>{soGV}</b>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setZaloModalCourse(c);
                    }}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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

                {/* Dòng 3: Sĩ số đã có, số chỗ còn trống & Thanh tiến độ */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 font-medium">
                      Đã có: <b className="text-slate-900">{entered}</b>
                      {cap > 0 ? ` / ${cap} HV` : " HV"}
                    </span>
                    <span
                      className={`font-extrabold ${
                        remaining === null || remaining > 0
                          ? "text-emerald-600"
                          : "text-rose-600"
                      }`}
                    >
                      {remaining === null
                        ? "Đang nhận HV"
                        : remaining > 0
                          ? `Còn nhận ${remaining} HV`
                          : "Đủ chỉ tiêu"}
                    </span>
                  </div>

                  {cap > 0 && (
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          remaining === 0 ? "bg-rose-500" : "bg-emerald-500"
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

      {/* KHUNG NHẬP HỒ SƠ CỦA KHÓA Ô TÔ ĐANG CHỌN */}
      <div ref={entrySectionRef}>
        {!selectedCourse || !selectedCourseData ? (
          <div className="border border-dashed border-slate-200 rounded-xl bg-white/60 py-8 text-center text-xs sm:text-sm text-slate-400">
            Chọn một khóa Ô tô ở trên để xem danh sách xe phân công và nhập hồ sơ học viên.
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Thanh tiêu đề khóa đang chọn (đồng bộ phong cách Moto + tóm tắt nhanh các xe) */}
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-white shadow-2xs">
              <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2 flex-nowrap overflow-x-auto [scrollbar-width:none]">
                <div className="flex items-center gap-2 min-w-0 flex-nowrap whitespace-nowrap text-xs tabular-nums">
                  <span className="font-extrabold text-xs sm:text-sm truncate max-w-[180px] xl:max-w-[260px]">
                    {selectedCourseData.name}
                  </span>
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono shrink-0">
                    {selectedCourseData.id}
                  </span>
                  <span className="hidden lg:inline-block text-[11px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold shrink-0">
                    {selectedSoXe} Xe · {selectedSoGV} GV ({rate})
                  </span>
                  <span className="text-[11px] text-slate-300 shrink-0">
                    <b className="text-white">{selectedEnteredCount}</b>
                    {selectedCap > 0 ? `/${selectedCap}` : ""} HV
                    {selectedRemainingSlots !== null && selectedRemainingSlots > 0 && (
                      <span className="text-emerald-400 font-bold ml-1">
                        (Còn {selectedRemainingSlots})
                      </span>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
                  {canPullFromQueue && matchingWaitingForSelectedCourse.length > 0 && (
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

                  {selectedCourseData.status === "Đang tuyển sinh" &&
                    selectedEnteredCount > 0 && (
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

                  <ActionMenu
                    iconOnly
                    label="Thao tác"
                    variant="dark"
                    items={[
                      {
                        key: "decision-print",
                        label: "In QĐ mở khóa (.docx)",
                        icon: <FileText className="w-3.5 h-3.5 text-indigo-600" />,
                        tone: "primary",
                        onClick: () => setDecisionModalCourseId(selectedCourseData.id),
                      },
                      {
                        key: "toggle-expand",
                        label: expandAll
                          ? "Thu gọn các xe"
                          : `Mở tất cả (${courseDetails?.cars?.length || 0} xe)`,
                        icon: <ChevronsUpDown className="w-3.5 h-3.5 text-slate-600" />,
                        hidden: !(courseDetails?.cars?.length > 1),
                        onClick: () => setExpandAll((prev) => !prev),
                      },
                    ]}
                  />
                </div>
              </div>

              {/* Dải chip nhảy nhanh tới từng xe phân công (hiển thị rõ xe nào còn trống) */}
              {courseDetails?.cars?.length > 0 && (
                <div className="px-4 py-2.5 bg-slate-50/80 border-t border-slate-200/80 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500 mr-1">
                    Chọn nhanh xe:
                  </span>
                  {courseDetails.cars.map((car: any, index: number) => {
                    const teacher = courseDetails.teachers?.[index] || {
                      name: "Chưa có GV",
                    };
                    const enrolled = (courseDetails.students || []).filter(
                      (s: any) =>
                        s.dauMoi ? s.dauMoi === car.bienSo : s.giaoVien === teacher.name
                    ).length;
                    const carHasRoom = enrolled < rate;
                    const isFocused = expandedCar === car.bienSo && !expandAll;

                    return (
                      <button
                        key={car.bienSo}
                        type="button"
                        onClick={() => {
                          setExpandAll(false);
                          setExpandedCar(car.bienSo);
                          setTimeout(() => {
                            document
                              .getElementById(`car-block-${car.bienSo}`)
                              ?.scrollIntoView({ behavior: "smooth", block: "start" });
                          }, 80);
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer tabular-nums ${
                          isFocused
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                            : carHasRoom
                              ? "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                              : "bg-slate-100 text-slate-500 border-slate-200"
                        }`}
                        title={`GV: ${teacher.name}${car.chuXe ? ` · Chủ xe: ${car.chuXe}` : ""}`}
                      >
                        <span>{car.bienSo}</span>
                        <span
                          className={`font-bold ${
                            isFocused
                              ? "text-indigo-100"
                              : carHasRoom
                                ? "text-emerald-600"
                                : "text-rose-600"
                          }`}
                        >
                          {enrolled}/{rate}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {loadingCourse ? (
              <div className="bg-white rounded-xl border border-slate-200 py-12 text-center">
                <Loader2 className="w-6 h-6 animate-spin mx-auto text-indigo-600" />
              </div>
            ) : (
              (() => {
                const allocatedIds = new Set();
                const carBlocks = courseDetails?.cars?.map((car: any, index: number) => {
                  const teacher = courseDetails.teachers?.[index] || {
                    name: "Chưa có GV",
                  };
                  const studentsInBlock = (courseDetails.students || []).filter(
                    (s: any) => {
                      const match = s.dauMoi
                        ? s.dauMoi === car.bienSo
                        : s.giaoVien === teacher.name;
                      if (match) allocatedIds.add(s.id);
                      return match;
                    }
                  );

                  return (
                    <CarTeacherBlock
                      key={car.bienSo + index}
                      car={car}
                      teacher={teacher}
                      rate={rate}
                      feeNorm={feeNorm}
                      students={studentsInBlock}
                      maKhoa={selectedCourse}
                      isExpanded={expandAll || expandedCar === car.bienSo}
                      onToggle={() => {
                        if (expandAll) {
                          setExpandAll(false);
                          setExpandedCar(car.bienSo);
                        } else {
                          setExpandedCar(
                            expandedCar === car.bienSo ? null : car.bienSo
                          );
                        }
                      }}
                      onSuccess={(nextIndexToFocus?: number) => {
                        getCourseDetailsForAdmissions(selectedCourse).then((data) => {
                          setCourseDetails(data);
                          setCourses((prev) =>
                            prev.map((c) => {
                              if (c.id !== selectedCourse) return c;
                              const entered = data?.students?.length || 0;
                              const cap = Number(c.luuLuong) || 0;
                              return {
                                ...c,
                                soHocVienDaNhap: entered,
                                soXe: data?.cars?.length ?? c.soXe ?? 0,
                                soGV: data?.teachers?.length ?? c.soGV ?? 0,
                                isFull: cap > 0 && entered >= cap,
                              };
                            })
                          );
                          if (nextIndexToFocus !== undefined) {
                            setTimeout(() => {
                              const nextInput = document.getElementById(
                                `input-hoten-${car.bienSo}-${nextIndexToFocus}`
                              );
                              if (nextInput) nextInput.focus();
                            }, 200);
                          }
                        });
                        router.refresh();
                      }}
                      nguoiNopSuggestions={nguoiNopSuggestions}
                    />
                  );
                });

                const unallocatedStudents =
                  courseDetails?.students?.filter(
                    (s: any) => !allocatedIds.has(s.id)
                  ) || [];

                return (
                  <>
                    {(!courseDetails?.cars || courseDetails.cars.length === 0) &&
                      (isTienThanhOtoOnly ? (
                        <Card className="bg-white rounded-xl shadow-2xs border border-indigo-200 overflow-hidden mb-4">
                          <div className="bg-indigo-50/80 border-b border-indigo-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="font-bold text-sm sm:text-base flex items-center gap-2 text-indigo-900">
                              <User className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>
                                Nhập hồ sơ học viên cho khóa {selectedCourseData?.name}
                              </span>
                            </div>
                            <span className="text-xs font-bold text-indigo-700">
                              Khóa chưa gán xe riêng — Nhập trực tiếp vào danh sách khóa
                            </span>
                          </div>
                          {(selectedRemainingSlots === null ||
                            selectedRemainingSlots > 0) && (
                            <div className="overflow-x-auto bg-white p-3">
                              <div className="min-w-[1450px]">
                                <EmptySlotForm
                                  maKhoa={selectedCourse}
                                  giaoVien={courseDetails?.teachers?.[0]?.name || ""}
                                  chuXe=""
                                  dauMoi=""
                                  feeNorm={feeNorm}
                                  index={unallocatedStudents.length}
                                  onSuccess={refreshSelectedCourse}
                                  nguoiNopSuggestions={nguoiNopSuggestions}
                                />
                              </div>
                            </div>
                          )}
                        </Card>
                      ) : (
                        <div className="flex items-center justify-center border border-dashed border-rose-200 rounded-xl bg-rose-50 p-8 text-center text-rose-700">
                          <div className="flex flex-col items-center gap-3">
                            <AlertCircle className="w-8 h-8" />
                            <p className="font-bold">
                              Khóa này chưa được phân công xe nào!
                            </p>
                            <p className="text-sm">
                              Bạn có thể phân bổ xe &amp; giáo viên cho khóa học trước khi nhập hồ sơ theo xe.
                            </p>
                            <Link
                              href={`/allocations?courseId=${encodeURIComponent(
                                selectedCourse
                              )}`}
                              className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-bold shadow-xs transition-colors"
                            >
                              Đi tới Phân công Xe &amp; Giáo viên &rarr;
                            </Link>
                          </div>
                        </div>
                      ))}

                    {unallocatedStudents.length > 0 && (
                      <Card className="bg-white rounded-xl shadow-sm border border-amber-200 overflow-hidden mb-4">
                        <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 flex justify-between items-center">
                          <div className="font-bold text-sm sm:text-base flex items-center gap-2 text-amber-800">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>
                              Hồ sơ chưa gán xe hoặc nhập chung ({unallocatedStudents.length} HV)
                            </span>
                          </div>
                        </div>
                        <div className="overflow-x-auto overflow-y-hidden bg-white">
                          <div className="min-w-[1450px] divide-y divide-amber-100">
                            {unallocatedStudents.map((student: any, idx: number) => (
                              <div
                                key={student.id || idx}
                                className="p-3 flex items-start gap-3 hover:bg-amber-50/30 transition-colors"
                              >
                                <div className="w-10 flex-shrink-0 flex items-center justify-center pt-1.5">
                                  <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-700 font-bold text-xs flex items-center justify-center">
                                    {idx + 1}
                                  </span>
                                </div>
                                <div className="flex-1">
                                  <SavedStudentRow
                                    student={student}
                                    feeNorm={feeNorm}
                                    maKhoa={selectedCourse}
                                    nguoiNopSuggestions={nguoiNopSuggestions}
                                    onUpdated={refreshSelectedCourse}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </Card>
                    )}

                    {carBlocks}
                  </>
                );
              })()
            )}
          </div>
        )}
      </div>

      {/* HỘP THOẠI LẤY TỪ HÀNG CHỜ VÀO KHÓA Ô TÔ */}
      <Dialog open={pullDialogOpen} onOpenChange={setPullDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[88vh] grid grid-rows-[auto_auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
          <div className="bg-slate-900 text-white px-5 py-4">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-white">
                Lấy học viên từ Hàng chờ vào {selectedCourseData?.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-300">
                {selectedRemainingSlots !== null
                  ? `Khóa còn nhận tối đa ${selectedRemainingSlots} học viên. Có thể gán thẳng vào xe tập lái bên dưới.`
                  : "Tích chọn học viên để đưa vào khóa."}
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {courseDetails?.cars?.length > 0 && (
                <select
                  value={pullTargetCar}
                  onChange={(e) => setPullTargetCar(e.target.value)}
                  className="h-8 border border-slate-200 rounded-lg px-2.5 text-xs font-semibold bg-white text-slate-800"
                >
                  <option value="">-- Gán chung (chưa chọn xe) --</option>
                  {courseDetails.cars.map((car: any, idx: number) => {
                    const gv = courseDetails.teachers?.[idx]?.name || "Chưa có GV";
                    const enrolled = (courseDetails.students || []).filter((s: any) =>
                      s.dauMoi ? s.dauMoi === car.bienSo : s.giaoVien === gv
                    ).length;
                    return (
                      <option key={car.bienSo} value={car.bienSo}>
                        Xe {car.bienSo} — GV {gv} ({enrolled}/{rate} HV)
                      </option>
                    );
                  })}
                </select>
              )}

              {selectedRemainingSlots !== null && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setPullSelectedIds(
                      filteredPullCandidates
                        .slice(0, selectedRemainingSlots)
                        .map((w) => w.id)
                    )
                  }
                  className="h-8 text-xs font-bold"
                >
                  <Zap className="w-3.5 h-3.5 text-indigo-600" />
                  Chọn đủ{" "}
                  {Math.min(selectedRemainingSlots, filteredPullCandidates.length)} chỗ trống
                </Button>
              )}
            </div>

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
                            prev.includes(w.id)
                              ? prev.filter((x) => x !== w.id)
                              : [...prev, w.id]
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
                            isSan
                              ? "bg-amber-50 text-amber-800"
                              : "bg-sky-50 text-sky-700"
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
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPullDialogOpen(false)}
              >
                Hủy
              </Button>
              <Button
                size="sm"
                onClick={handleConfirmPull}
                disabled={pulling || pullSelectedIds.length === 0}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {pulling ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  `Đổ ${pullSelectedIds.length} học viên vào khóa`
                )}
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

function CarTeacherBlock({
  car,
  teacher,
  rate,
  feeNorm,
  students,
  maKhoa,
  isExpanded,
  onToggle,
  onSuccess,
  nguoiNopSuggestions,
}: any) {
  const remaining = Math.max(0, rate - students.length);
  return (
    <Card
      id={`car-block-${car.bienSo}`}
      className="bg-white rounded-xl shadow-2xs border border-slate-200/90 overflow-hidden scroll-mt-24"
    >
      <div
        className="bg-slate-50/80 border-b border-slate-200/80 px-4 py-3 text-slate-900 flex flex-wrap justify-between items-center gap-2 cursor-pointer hover:bg-indigo-50/40 transition-colors"
        onClick={onToggle}
      >
        <div className="font-bold text-sm sm:text-base flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
            <User className="w-4 h-4" />
          </div>
          <span className="break-words">
            <span className="whitespace-nowrap">Xe: {car.bienSo}</span>
            {car.chuXe && (
              <span className="text-indigo-700 font-bold ml-1.5">
                (Chủ xe: {car.chuXe})
              </span>
            )}
            <span className="ml-2 text-slate-600">
              — GV: <strong className="text-slate-900">{teacher.name}</strong>
            </span>
          </span>
        </div>
        <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-bold border whitespace-nowrap ${
              remaining > 0
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-slate-100 text-slate-600 border-slate-200"
            }`}
          >
            Đã nhập: {students.length}/{rate}
            {remaining > 0 ? ` · Còn ${remaining} chỗ` : " · Đủ"}
          </span>
          {isExpanded ? (
            <ChevronUp className="w-5 h-5 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-slate-500 shrink-0" />
          )}
        </div>
      </div>

      {isExpanded && (
        <div className="overflow-x-auto overflow-y-hidden bg-white animate-in slide-in-from-top-2 duration-200">
          <div className="min-w-[1480px]">
            <div className="flex items-center gap-3 bg-slate-50 p-3 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
              <div className="w-10 flex-shrink-0 text-center whitespace-nowrap">STT</div>
              <div className="flex-1 flex items-center gap-3">
                <div className="flex-[2] min-w-[180px] whitespace-nowrap">Họ tên *</div>
                <div className="flex-[1] min-w-[120px] whitespace-nowrap">Ngày sinh *</div>
                <div className="flex-[1] min-w-[120px] whitespace-nowrap">SĐT *</div>
                <div className="flex-[1.5] min-w-[140px] whitespace-nowrap">CCCD *</div>
                <div className="flex-[1.5] min-w-[150px] whitespace-nowrap">Người nộp</div>
                <div className="w-[90px] shrink-0 text-center whitespace-nowrap">Thanh Toán</div>
                <div className="w-[90px] shrink-0 text-center whitespace-nowrap">HD</div>
                <div className="w-[105px] shrink-0 whitespace-nowrap">Thao tác</div>
              </div>
            </div>

            <div className="divide-y divide-slate-100 bg-white">
              {Array.from({ length: Math.max(rate, students.length) }).map((_, index) => {
                const student = students[index];
                return (
                  <div
                    key={student?.id || index}
                    className={`p-3 flex items-start gap-3 transition-colors ${
                      student
                        ? "bg-slate-50/70 hover:bg-indigo-50/25"
                        : "hover:bg-indigo-50/25"
                    }`}
                  >
                    <div className="w-10 flex-shrink-0 flex items-center justify-center pt-1.5">
                      <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center">
                        {index + 1}
                      </span>
                    </div>
                    <div className="flex-1">
                      {student ? (
                        <SavedStudentRow
                          student={student}
                          feeNorm={feeNorm}
                          maKhoa={maKhoa}
                          nguoiNopSuggestions={nguoiNopSuggestions}
                          onUpdated={() => onSuccess()}
                        />
                      ) : (
                        <EmptySlotForm
                          maKhoa={maKhoa}
                          giaoVien={teacher.name}
                          chuXe={car.chuXe}
                          dauMoi={car.bienSo}
                          feeNorm={feeNorm}
                          index={index}
                          onSuccess={() => onSuccess(index + 1)}
                          nguoiNopSuggestions={nguoiNopSuggestions}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

function SavedStudentRow({
  student,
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

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !formData.hoTen ||
      !formData.ngaySinh ||
      !formData.cccd ||
      !formData.soDienThoai
    ) {
      alert("Vui lòng nhập đầy đủ thông tin bắt buộc!");
      return;
    }
    setSaving(true);
    const effectiveFee = feeNorm > 0 ? feeNorm : 1;
    const res = await updateAdmissionStudent({
      maDK: student.id,
      ...formData,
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
    if (!confirm(`Xóa học viên "${student.hoTen}" khỏi danh sách tuyển sinh khóa này?`))
      return;
    setSaving(true);
    const res = await deleteAdmissionStudent(student.id);
    setSaving(false);
    if (res.success) {
      onUpdated();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  if (editing) {
    return (
      <form onSubmit={handleUpdate} className="flex gap-3 items-center">
        <div className="flex-[2] min-w-[180px]">
          <Input
            value={formData.hoTen}
            onChange={(e) => setFormData({ ...formData, hoTen: e.target.value })}
            className="h-9 text-sm w-full bg-white"
          />
        </div>
        <div className="flex-[1] min-w-[120px]">
          <Input
            value={formData.ngaySinh}
            onChange={(e) =>
              setFormData({ ...formData, ngaySinh: formatDobInput(e.target.value) })
            }
            className="h-9 text-sm w-full bg-white"
          />
        </div>
        <div className="flex-[1] min-w-[120px]">
          <Input
            value={formData.soDienThoai}
            onChange={(e) =>
              setFormData({ ...formData, soDienThoai: e.target.value })
            }
            className="h-9 text-sm w-full bg-white"
          />
        </div>
        <div className="flex-[1.5] min-w-[140px]">
          <Input
            value={formData.cccd}
            onChange={(e) => setFormData({ ...formData, cccd: e.target.value })}
            className="h-9 text-sm w-full bg-white"
          />
        </div>
        <div className="flex-[1.5] min-w-[150px]">
          <Input
            value={formData.nguoiNop}
            onChange={(e) => setFormData({ ...formData, nguoiNop: e.target.value })}
            className="h-9 text-xs bg-white"
            list={`edit-daumoi-${maKhoa}-${student.id}`}
          />
          <datalist id={`edit-daumoi-${maKhoa}-${student.id}`}>
            {nguoiNopSuggestions?.map((name: string, i: number) => (
              <option key={i} value={name} />
            ))}
          </datalist>
        </div>
        <label className="w-[90px] shrink-0 flex items-center justify-center gap-1.5 cursor-pointer select-none py-1.5">
          <input
            type="checkbox"
            checked={thanhToan}
            onChange={(e) => setThanhToan(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-emerald-600"
          />
          <span className="text-xs font-medium text-slate-600">Đã TT</span>
        </label>
        <label className="w-[90px] shrink-0 flex items-center justify-center gap-1.5 cursor-pointer select-none py-1.5">
          <input
            type="checkbox"
            checked={hopDong}
            onChange={(e) => setHopDong(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-indigo-600"
          />
          <span className="text-xs font-medium text-slate-600">Có HĐ</span>
        </label>
        <div className="w-[105px] shrink-0 flex items-center gap-1">
          <Button
            type="submit"
            size="sm"
            disabled={saving}
            className="h-8 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setEditing(false)}
            className="h-8 px-2.5"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex items-center gap-3 py-1 text-sm text-slate-900">
      <div className="flex-[2] min-w-[180px] font-bold truncate" title={student.hoTen}>
        {student.hoTen}
      </div>
      <div className="flex-[1] min-w-[120px] whitespace-nowrap">{student.ngaySinh}</div>
      <div className="flex-[1] min-w-[120px] whitespace-nowrap">
        {student.soDienThoai}
      </div>
      <div className="flex-[1.5] min-w-[140px] font-mono text-xs whitespace-nowrap">
        {student.cccd}
      </div>
      <div
        className="flex-[1.5] min-w-[150px] text-xs truncate"
        title={student.nguoiNop || "-"}
      >
        {student.nguoiNop || "-"}
      </div>
      <div className="w-[90px] shrink-0 flex justify-center whitespace-nowrap">
        {isPaidInitial ? (
          <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 whitespace-nowrap">
            ✓ Đã TT
          </span>
        ) : (
          <span className="text-xs text-slate-400 whitespace-nowrap">Chưa TT</span>
        )}
      </div>
      <div className="w-[90px] shrink-0 flex justify-center whitespace-nowrap">
        {isHdInitial ? (
          <span className="text-xs font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 whitespace-nowrap">
            ✓ Có HĐ
          </span>
        ) : (
          <span className="text-xs text-slate-400 whitespace-nowrap">Chưa HĐ</span>
        )}
      </div>
      <div className="w-[105px] shrink-0 flex items-center gap-1 whitespace-nowrap">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex items-center gap-1 text-xs text-indigo-700 font-semibold px-2 py-1 bg-indigo-50 hover:bg-indigo-100 rounded transition-colors cursor-pointer"
          title="Sửa thông tin học viên"
        >
          <Pencil className="w-3 h-3" /> Sửa
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={saving}
          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
          title="Xóa học viên"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function EmptySlotForm({
  maKhoa,
  giaoVien,
  chuXe,
  dauMoi,
  feeNorm,
  index,
  onSuccess,
  nguoiNopSuggestions,
}: any) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    hoTen: "",
    ngaySinh: "",
    cccd: "",
    soDienThoai: "",
    nguoiNop: chuXe || "",
  });
  const [thanhToan, setThanhToan] = useState(false);
  const [hopDong, setHopDong] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !formData.hoTen ||
      !formData.ngaySinh ||
      !formData.cccd ||
      !formData.soDienThoai
    ) {
      alert("Vui lòng nhập đầy đủ thông tin bắt buộc!");
      return;
    }
    setLoading(true);
    const effectiveFee = feeNorm > 0 ? feeNorm : 1;
    const res = await addStudent({
      maKhoa,
      giaoVien,
      dauMoi,
      ...formData,
      tienThu: thanhToan ? "Đã thanh toán" : "",
      hinhThucThu: hopDong ? "Đã nộp HD" : "",
      daNop: thanhToan ? effectiveFee : 0,
      conNo: thanhToan ? 0 : effectiveFee,
    });
    setLoading(false);
    if (res.success) {
      setFormData({
        hoTen: "",
        ngaySinh: "",
        cccd: "",
        soDienThoai: "",
        nguoiNop: chuXe || "",
      });
      setThanhToan(false);
      setHopDong(false);
      onSuccess();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-3 items-center">
      <div className="flex-[2] min-w-[180px]">
        <Input
          id={`input-hoten-${dauMoi}-${index}`}
          placeholder="Họ tên"
          value={formData.hoTen}
          onChange={(e) => setFormData({ ...formData, hoTen: e.target.value })}
          className="h-9 text-sm w-full"
        />
      </div>
      <div className="flex-[1] min-w-[120px]">
        <Input
          type="text"
          placeholder="dd-mm-yyyy"
          value={formData.ngaySinh}
          onChange={(e) =>
            setFormData({ ...formData, ngaySinh: formatDobInput(e.target.value) })
          }
          className="h-9 text-sm w-full"
        />
      </div>
      <div className="flex-[1] min-w-[120px]">
        <Input
          placeholder="SĐT"
          value={formData.soDienThoai}
          onChange={(e) =>
            setFormData({ ...formData, soDienThoai: e.target.value })
          }
          className="h-9 text-sm w-full"
        />
      </div>
      <div className="flex-[1.5] min-w-[140px]">
        <Input
          placeholder="CCCD"
          value={formData.cccd}
          onChange={(e) => setFormData({ ...formData, cccd: e.target.value })}
          className="h-9 text-sm w-full"
        />
      </div>
      <div className="flex-[1.5] min-w-[150px]">
        <Input
          placeholder="Người nộp"
          value={formData.nguoiNop}
          onChange={(e) => setFormData((p) => ({ ...p, nguoiNop: e.target.value }))}
          className="h-9 text-xs"
          list={`daumoi-list-${maKhoa}-${dauMoi}`}
        />
        <datalist id={`daumoi-list-${maKhoa}-${dauMoi}`}>
          {nguoiNopSuggestions?.map((name: string, i: number) => (
            <option key={i} value={name} />
          ))}
        </datalist>
      </div>
      <label className="w-[90px] shrink-0 flex items-center justify-center gap-1.5 cursor-pointer select-none py-1.5 rounded hover:bg-emerald-50/70 transition-colors">
        <input
          type="checkbox"
          checked={thanhToan}
          onChange={(e) => setThanhToan(e.target.checked)}
          className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
        />
        <span className="text-xs font-medium text-slate-600">Đã TT</span>
      </label>
      <label className="w-[90px] shrink-0 flex items-center justify-center gap-1.5 cursor-pointer select-none py-1.5 rounded hover:bg-indigo-50/70 transition-colors">
        <input
          type="checkbox"
          checked={hopDong}
          onChange={(e) => setHopDong(e.target.checked)}
          className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
        />
        <span className="text-xs font-medium text-slate-600">Có HĐ</span>
      </label>
      <Button
        type="submit"
        size="sm"
        className="w-[105px] shrink-0 h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg"
        disabled={loading}
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Lưu"}
      </Button>
    </form>
  );
}

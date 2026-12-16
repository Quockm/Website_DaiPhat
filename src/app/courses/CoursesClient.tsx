"use client";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Search,
  Edit,
  Car,
  ChevronLeft,
  ChevronRight,
  CalendarClock,
  RotateCcw,
  Layers,
  Share2,
} from "lucide-react";
import Link from "next/link";
import { Fragment, useState, useRef, useCallback, useMemo, useEffect } from "react";
import EditCourseModal, {
  type EditableCourseValues,
} from "@/components/courses/EditCourseModal";
import CourseShareModal from "@/components/courses/CourseShareModal";

type Course = {
  id: string;
  name: string;
  hangXe?: string;
  gv: number;
  xe: number;
  allocatedXe?: number;
  soXeKeHoach?: number;
  hv: number;
  soHocVienDaNhap?: number;
  khaiGiang: string;
  beGiang: string;
  totNghiep?: string;
  satHach: string;
  rawStatus?: string;
  ghiChu?: string;
  tongNgay?: string;
  status: string;
  type: string;
  lt: { bd: string; kt: string };
  sh: { bd: string; kt: string };
  cb?: { bd: string; kt: string };
  dat?: { bd: string; kt: string };
  trungTam: string;
};

function stripAccents(str: string): string {
  return (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function parseCourseDate(dateStr: string | null | undefined): Date | null {
  if (!dateStr || dateStr === "-") return null;
  const clean = dateStr.trim().split(" ")[0];
  if (clean.includes("-")) {
    const parts = clean.split("-");
    if (parts.length !== 3) return null;
    if (parseInt(parts[0], 10) > 1000) {
      return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    }
    return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
  }
  const parts = clean.split("/");
  if (parts.length !== 3) return null;
  if (parseInt(parts[0], 10) > 1000) {
    return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  }
  return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
}

function normalizeHangGroup(
  rawHang: string | undefined,
  courseId: string,
  courseName?: string
): string {
  const h = (rawHang || "").trim().toUpperCase();
  if (h) {
    if (["B-TD", "BSTD", "B1", "B11", "B01", "B.01"].includes(h)) return "B-TD";
    if (["B-SS", "BSS", "B2", "B"].includes(h)) return "B-SS";
    return h;
  }
  const combined = `${courseName || ""} ${courseId || ""}`.toUpperCase();
  if (combined.includes("A1")) return "A1";
  if (/\bA\b|_A\b|-A\b/.test(combined) && !combined.includes("B") && !combined.includes("C")) {
    return "A";
  }
  if (combined.includes("B01") || combined.includes("B1") || combined.includes("B-TD")) {
    return "B-TD";
  }
  if (combined.includes("C1")) return "C1";
  if (combined.includes("C")) return "C";
  return "B-SS";
}

const HANG_GROUP_META: Record<
  string,
  {
    order: number;
    shortLabel: string;
    fullTitle: string;
    headerBg: string;
    badgeCls: string;
  }
> = {
  "B-TD": {
    order: 1,
    shortLabel: "Hạng B01 / B-TD",
    fullTitle: "Hạng B01 / B-TD — Số tự động",
    headerBg: "bg-teal-50/90 border-y border-teal-200/80 text-teal-950",
    badgeCls: "bg-teal-600 text-white",
  },
  "B-SS": {
    order: 2,
    shortLabel: "Hạng B / B-SS",
    fullTitle: "Hạng B / B-SS — Số sàn",
    headerBg: "bg-indigo-50/90 border-y border-indigo-200/80 text-indigo-950",
    badgeCls: "bg-indigo-600 text-white",
  },
  C1: {
    order: 3,
    shortLabel: "Hạng C1",
    fullTitle: "Hạng C1 — Xe tải",
    headerBg: "bg-amber-50/90 border-y border-amber-200/80 text-amber-950",
    badgeCls: "bg-amber-600 text-white",
  },
  C: {
    order: 4,
    shortLabel: "Hạng C",
    fullTitle: "Hạng C — Xe tải nặng",
    headerBg: "bg-purple-50/90 border-y border-purple-200/80 text-purple-950",
    badgeCls: "bg-purple-600 text-white",
  },
  D2: {
    order: 5,
    shortLabel: "Hạng D2",
    fullTitle: "Hạng D2 — Xe khách",
    headerBg: "bg-slate-100 border-y border-slate-300 text-slate-900",
    badgeCls: "bg-slate-800 text-white",
  },
  A1: {
    order: 10,
    shortLabel: "Hạng A1",
    fullTitle: "Hạng A1 — Mô tô hai bánh",
    headerBg: "bg-sky-50/90 border-y border-sky-200/80 text-sky-950",
    badgeCls: "bg-sky-600 text-white",
  },
  A: {
    order: 11,
    shortLabel: "Hạng A",
    fullTitle: "Hạng A — Mô tô phân khối lớn",
    headerBg: "bg-rose-50/90 border-y border-rose-200/80 text-rose-950",
    badgeCls: "bg-rose-600 text-white",
  },
};

function getHangMeta(group: string) {
  return (
    HANG_GROUP_META[group] || {
      order: 99,
      shortLabel: `Hạng ${group}`,
      fullTitle: `Hạng ${group}`,
      headerBg: "bg-slate-100 border-y border-slate-200 text-slate-900",
      badgeCls: "bg-slate-700 text-white",
    }
  );
}

function matchesPhaseFilter(status: string, phaseFilter: string): boolean {
  if (phaseFilter === "ALL") return true;
  const s = stripAccents(status);
  switch (phaseFilter) {
    case "CHUA_KG":
      return (
        s.includes("chua khai giang") ||
        s.includes("tuyen sinh") ||
        s.includes("ke hoach") ||
        s.includes("cho duyet")
      );
    case "LY_THUYET":
      return s.includes("ly thuyet");
    case "SA_HINH":
      return s.includes("sa hinh");
    case "CABIN":
      return s.includes("cabin");
    case "DAT":
      return s.includes("dat");
    case "DA_BE_GIANG":
      return s.includes("da be giang");
    default:
      return s.includes(stripAccents(phaseFilter));
  }
}

export default function CoursesClient({
  initialCourses,
  initialCenter = "Đại Phát",
  canManageCourse = false,
  isTienThanhOtoOnly = false,
  hideHeader = false,
}: {
  initialCourses: Course[];
  initialCenter?: string;
  canManageCourse?: boolean;
  isTienThanhOtoOnly?: boolean;
  title?: string;
  description?: string;
  hideHeader?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<"OTO" | "MOTO">("OTO");
  const [coursesState, setCoursesState] = useState<Course[]>(initialCourses);
  const [editingCourse, setEditingCourse] = useState<EditableCourseValues | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [hideGraduated, setHideGraduated] = useState(false);
  // "ALL": Hiển thị mọi khóa đang mở (+ bế giảng <= 2 tháng); "MONTH": Lọc các khóa diễn ra trong Tháng đang chọn
  const [monthScope, setMonthScope] = useState<"ALL" | "MONTH">("ALL");
  const [trungTamFilter, setTrungTamFilter] = useState(
    isTienThanhOtoOnly || initialCenter === "Tiến Thành" ? "Tiến Thành" : "Đại Phát"
  );
  const [hangFilter, setHangFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [phaseFilter, setPhaseFilter] = useState("ALL");

  useEffect(() => {
    setCoursesState(initialCourses);
  }, [initialCourses]);

  useEffect(() => {
    setTrungTamFilter(
      isTienThanhOtoOnly || initialCenter === "Tiến Thành" ? "Tiến Thành" : "Đại Phát"
    );
  }, [initialCenter, isTienThanhOtoOnly]);

  const handleSelectCenter = (cName: string) => {
    if (isTienThanhOtoOnly) return;
    setTrungTamFilter(cName);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (cName === "Tiến Thành") {
        url.searchParams.set("center", "Tiến Thành");
      } else {
        url.searchParams.delete("center");
      }
      window.history.replaceState({}, "", url.toString());
    }
  };

  const tableScrollRef = useRef<HTMLDivElement>(null);
  const stickyColRef = useRef<HTMLTableCellElement>(null);
  const todayRef = useRef<HTMLTableCellElement>(null);

  const [viewDate, setViewDate] = useState(() => new Date());
  const currentMonth = viewDate.getMonth();
  const currentYear = viewDate.getFullYear();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const [today] = useState(() => new Date());
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth();
  const todayDate = today.getDate();
  const todayStartTs = new Date(todayYear, todayMonth, todayDate).getTime();

  const monthStartTs = new Date(currentYear, currentMonth, 1, 0, 0, 0, 0).getTime();
  const monthEndTs = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59, 999).getTime();

  const isCurrentMonth = todayMonth === currentMonth && todayYear === currentYear;

  const scrollToTodayColumn = useCallback(() => {
    const container = tableScrollRef.current;
    const todayCell = todayRef.current;
    if (!container || !todayCell) return;

    const stickyWidth = stickyColRef.current?.offsetWidth || 180;
    const visibleWidth = Math.max(200, container.clientWidth - stickyWidth);
    const targetLeft = Math.max(
      0,
      todayCell.offsetLeft - stickyWidth - visibleWidth / 2 + todayCell.offsetWidth / 2
    );
    container.scrollTo({ left: targetLeft, behavior: "smooth" });
  }, []);

  const handlePrevMonth = () => {
    setViewDate(new Date(currentYear, currentMonth - 1, 1));
    setMonthScope("MONTH");
  };

  const handleNextMonth = () => {
    setViewDate(new Date(currentYear, currentMonth + 1, 1));
    setMonthScope("MONTH");
  };

  const handleToday = () => {
    setViewDate(new Date());
    setMonthScope("ALL");
    setTimeout(() => {
      scrollToTodayColumn();
    }, 80);
  };

  const handleResetFilters = () => {
    setHangFilter("ALL");
    setPhaseFilter("ALL");
    setSearchQuery("");
    setHideGraduated(false);
    setMonthScope("ALL");
    setViewDate(new Date());
  };

  // Chuẩn hóa thông tin khóa học một lần
  const normalizedAllCourses = useMemo(() => {
    return coursesState.map((c) => {
      const kgDateObj = parseCourseDate(c.khaiGiang);
      const bgDateObj = parseCourseDate(c.beGiang);
      const kgTs = kgDateObj ? kgDateObj.getTime() : null;
      const bgTs = bgDateObj ? bgDateObj.getTime() : null;

      const rawStat = (c.status || "").trim();
      const isGraduated =
        (bgTs !== null && bgTs < todayStartTs) ||
        rawStat === "Đã bế giảng" ||
        rawStat === "Đã sát hạch" ||
        rawStat === "Hoàn thành";

      const effectiveStatus = isGraduated ? "Đã bế giảng" : rawStat;

      const normalizedCenter = (c.trungTam || "Đại Phát").trim() || "Đại Phát";
      const hangGroup = normalizeHangGroup(c.hangXe, c.id, c.name);
      const searchBlob = stripAccents(
        `${c.id} ${c.name} ${c.hangXe || ""} ${hangGroup} ${effectiveStatus} ${c.khaiGiang} ${c.beGiang} ${c.satHach}`
      );

      return {
        ...c,
        trungTam: normalizedCenter,
        status: effectiveStatus,
        isGraduated,
        kgTs,
        bgTs,
        hangGroup,
        searchBlob,
      };
    });
  }, [coursesState, todayStartTs]);

  const matchesSelectedMonth = useCallback(
    (c: { kgTs: number | null; bgTs: number | null }) => {
      if (c.kgTs !== null && c.bgTs !== null) {
        return c.kgTs <= monthEndTs && c.bgTs >= monthStartTs;
      }
      if (c.bgTs !== null) {
        return c.bgTs >= monthStartTs && c.bgTs <= monthEndTs;
      }
      if (c.kgTs !== null) {
        return c.kgTs >= monthStartTs && c.kgTs <= monthEndTs;
      }
      return false;
    },
    [monthStartTs, monthEndTs]
  );

  const passesVisibilityMode = useCallback(
    (c: (typeof normalizedAllCourses)[number]) => {
      if (hideGraduated && c.isGraduated) return false;
      return monthScope === "MONTH" ? matchesSelectedMonth(c) : true;
    },
    [hideGraduated, monthScope, matchesSelectedMonth]
  );

  const isOto = activeTab === "OTO";

  // Đếm khóa đã bế giảng bị ẩn trong tháng đang chọn để gợi ý 1-click bỏ tick "Ẩn đã bế giảng"
  const hiddenGraduatedInMonthCount = useMemo(() => {
    if (!hideGraduated || monthScope !== "MONTH") return 0;
    return normalizedAllCourses.filter(
      (c) =>
        c.type?.toUpperCase() === activeTab &&
        c.trungTam === trungTamFilter &&
        c.isGraduated &&
        matchesSelectedMonth(c)
    ).length;
  }, [
    hideGraduated,
    monthScope,
    normalizedAllCourses,
    activeTab,
    trungTamFilter,
    matchesSelectedMonth,
  ]);

  // Danh sách tất cả các tháng nằm trong khoảng đào tạo của các khóa
  const availableYearMonths = useMemo(() => {
    const ymSet = new Set<string>();
    ymSet.add(`${currentYear}-${String(currentMonth + 1).padStart(2, "0")}`);
    ymSet.add(`${todayYear}-${String(todayMonth + 1).padStart(2, "0")}`);
    for (const c of normalizedAllCourses) {
      if (c.type?.toUpperCase() !== activeTab || c.trungTam !== trungTamFilter) {
        continue;
      }
      const startTs = c.kgTs ?? c.bgTs;
      const endTs = c.bgTs ?? c.kgTs;
      if (startTs !== null && endTs !== null) {
        const startD = new Date(startTs);
        const endD = new Date(endTs);
        const cur = new Date(startD.getFullYear(), startD.getMonth(), 1);
        const limit = new Date(endD.getFullYear(), endD.getMonth(), 1);
        let guard = 0;
        while (cur <= limit && guard < 24) {
          ymSet.add(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}`);
          cur.setMonth(cur.getMonth() + 1);
          guard++;
        }
      }
    }
    return Array.from(ymSet).sort((a, b) => b.localeCompare(a, "vi"));
  }, [
    normalizedAllCourses,
    activeTab,
    trungTamFilter,
    currentYear,
    currentMonth,
    todayYear,
    todayMonth,
  ]);

  const otoTabCount = useMemo(
    () =>
      normalizedAllCourses.filter(
        (c) =>
          c.type?.toUpperCase() === "OTO" &&
          c.trungTam === trungTamFilter &&
          passesVisibilityMode(c)
      ).length,
    [normalizedAllCourses, trungTamFilter, passesVisibilityMode]
  );

  const motoTabCount = useMemo(
    () =>
      normalizedAllCourses.filter(
        (c) =>
          c.type?.toUpperCase() === "MOTO" &&
          c.trungTam === trungTamFilter &&
          passesVisibilityMode(c)
      ).length,
    [normalizedAllCourses, trungTamFilter, passesVisibilityMode]
  );

  // Tập cơ sở sau khi áp dụng loại xe + cơ sở + chế độ hiển thị + tìm kiếm + giai đoạn (dùng để tính số lượng từng Hạng)
  const baseCoursesBeforeHang = useMemo(() => {
    let list = normalizedAllCourses.filter(
      (c) =>
        c.type?.toUpperCase() === activeTab &&
        c.trungTam === trungTamFilter &&
        passesVisibilityMode(c)
    );

    if (searchQuery.trim()) {
      const q = stripAccents(searchQuery.trim());
      list = list.filter((c) => c.searchBlob.includes(q));
    }

    if (phaseFilter !== "ALL") {
      list = list.filter((c) => matchesPhaseFilter(c.status, phaseFilter));
    }

    return list;
  }, [
    normalizedAllCourses,
    activeTab,
    trungTamFilter,
    passesVisibilityMode,
    searchQuery,
    phaseFilter,
  ]);

  const hangOptions = useMemo(() => {
    const countMap = new Map<string, number>();
    for (const c of baseCoursesBeforeHang) {
      countMap.set(c.hangGroup, (countMap.get(c.hangGroup) || 0) + 1);
    }

    const baseKeys = isOto ? ["B-TD", "B-SS", "C1", "C"] : ["A1", "A"];
    const known = new Set(baseKeys);
    for (const c of normalizedAllCourses) {
      if (c.type?.toUpperCase() === activeTab && c.hangGroup && !known.has(c.hangGroup)) {
        known.add(c.hangGroup);
        baseKeys.push(c.hangGroup);
      }
    }

    const items = baseKeys
      .filter((k) => {
        // Ẩn hạng C nếu không có khóa nào trong toàn hệ thống
        if (k === "C") {
          return normalizedAllCourses.some((c) => c.hangGroup === "C");
        }
        return true;
      })
      .map((k) => {
        const meta = getHangMeta(k);
        return {
          value: k,
          label: meta.shortLabel,
          count: countMap.get(k) || 0,
        };
      });

    return [
      { value: "ALL", label: "Tất cả hạng", count: baseCoursesBeforeHang.length },
      ...items,
    ];
  }, [isOto, activeTab, baseCoursesBeforeHang, normalizedAllCourses]);

  // Danh sách khóa sau khi lọc Hạng & sắp xếp theo Hạng -> Ngày Khai Giảng tăng dần
  const courses = useMemo(() => {
    let list = baseCoursesBeforeHang;
    if (hangFilter !== "ALL") {
      list = list.filter(
        (c) =>
          c.hangGroup === hangFilter ||
          (c.hangXe || "").trim().toUpperCase() === hangFilter
      );
    }

    return [...list].sort((a, b) => {
      const aOrder = getHangMeta(a.hangGroup).order;
      const bOrder = getHangMeta(b.hangGroup).order;
      if (aOrder !== bOrder) return aOrder - bOrder;
      if (a.hangGroup !== b.hangGroup) return a.hangGroup.localeCompare(b.hangGroup, "vi");

      // Sắp xếp theo thứ tự Ngày Khai Giảng tăng dần trong từng Hạng
      const aKg = a.kgTs ?? Number.MAX_SAFE_INTEGER;
      const bKg = b.kgTs ?? Number.MAX_SAFE_INTEGER;
      if (aKg !== bKg) return aKg - bKg;

      const nameCmp = (a.name || a.id).localeCompare(b.name || b.id, "vi", {
        numeric: true,
      });
      if (nameCmp !== 0) return nameCmp;
      return a.id.localeCompare(b.id, "vi", { numeric: true });
    });
  }, [baseCoursesBeforeHang, hangFilter]);

  // Chia rõ thành từng nhóm Hạng theo thứ tự chuẩn
  const groupedCourses = useMemo(() => {
    const groups: Array<{
      hangKey: string;
      meta: ReturnType<typeof getHangMeta>;
      items: typeof courses;
      totalXe: number;
      totalHv: number;
      totalGv: number;
    }> = [];
    const map = new Map<string, (typeof groups)[number]>();

    for (const c of courses) {
      let grp = map.get(c.hangGroup);
      if (!grp) {
        grp = {
          hangKey: c.hangGroup,
          meta: getHangMeta(c.hangGroup),
          items: [],
          totalXe: 0,
          totalHv: 0,
          totalGv: 0,
        };
        map.set(c.hangGroup, grp);
        groups.push(grp);
      }
      grp.items.push(c);
      grp.totalXe += Number(c.xe) || 0;
      grp.totalHv += Number(c.hv) || 0;
      grp.totalGv += Number(c.gv) || 0;
    }

    return groups;
  }, [courses]);

  const hasActiveFilter =
    hangFilter !== "ALL" ||
    phaseFilter !== "ALL" ||
    searchQuery.trim() !== "" ||
    hideGraduated ||
    monthScope === "MONTH";

  const currentYmValue = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}`;
  const totalDesktopCols = (isOto ? 15 : 10) + daysInMonth;

  return (
    <div className={hideHeader ? "" : "space-y-4"}>
      <Card className="bg-white rounded-xl border border-slate-200/85 overflow-hidden">
        <CardHeader className="p-3.5 sm:p-4 bg-white border-b border-slate-200/80 space-y-3">
          {/* Hàng 1: Tab Ô tô / Mô tô + Cơ sở + Bộ lọc chi tiết */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {isTienThanhOtoOnly ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-cyan-50 border border-cyan-200 text-cyan-900 text-xs sm:text-sm font-extrabold tabular-nums">
                  <span>Khóa Ô tô — Trung tâm Tiến Thành ({otoTabCount})</span>
                </div>
              ) : (
                <>
                  <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("OTO");
                        setHangFilter("ALL");
                        setPhaseFilter("ALL");
                      }}
                      className={`px-3 py-1.5 font-semibold rounded-md text-xs sm:text-sm transition-all cursor-pointer tabular-nums ${
                        activeTab === "OTO"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Ô tô ({otoTabCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("MOTO");
                        setHangFilter("ALL");
                        setPhaseFilter("ALL");
                      }}
                      className={`px-3 py-1.5 font-semibold rounded-md text-xs sm:text-sm transition-all cursor-pointer tabular-nums ${
                        activeTab === "MOTO"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Mô tô ({motoTabCount})
                    </button>
                  </div>

                  {!hideHeader && (
                    <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200/70">
                      {["Đại Phát", "Tiến Thành"].map((cName) => (
                        <button
                          key={cName}
                          type="button"
                          onClick={() => handleSelectCenter(cName)}
                          className={`px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition-all cursor-pointer ${
                            trungTamFilter === cName
                              ? "bg-white text-indigo-700 shadow-2xs"
                              : "text-slate-500 hover:text-slate-800"
                          }`}
                        >
                          {cName}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Cụm phải: Tìm kiếm + Lọc giai đoạn + Tick Đã bế giảng + Xóa lọc */}
            <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto [scrollbar-width:none] w-full xl:w-auto">
              <div className="relative w-40 xl:w-48 shrink-0">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên/mã khóa..."
                  className="h-8 pl-8 pr-2.5 border border-slate-200/90 bg-white rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 w-full transition-all"
                />
              </div>

              <select
                value={phaseFilter}
                onChange={(e) => setPhaseFilter(e.target.value)}
                aria-label="Lọc theo giai đoạn"
                className="h-8 shrink-0 border border-slate-200/90 bg-white hover:border-slate-300 text-slate-700 px-2.5 rounded-lg text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
              >
                <option value="ALL">Tất cả giai đoạn</option>
                <option value="CHUA_KG">Chưa khai giảng / Tuyển sinh</option>
                <option value="LY_THUYET">Đang học Lý thuyết</option>
                <option value="SA_HINH">Đang học Sa hình</option>
                {isOto && <option value="CABIN">Đang học Cabin</option>}
                {isOto && <option value="DAT">Đang chạy DAT</option>}
                {!hideGraduated && <option value="DA_BE_GIANG">Đã bế giảng</option>}
              </select>

              <label
                className={`inline-flex items-center gap-1.5 h-8 text-xs font-semibold cursor-pointer px-2.5 rounded-lg select-none border transition-colors whitespace-nowrap shrink-0 ${
                  hideGraduated
                    ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                    : "text-slate-600 hover:text-slate-900 bg-slate-50/80 border-slate-200/80"
                }`}
                title="Khi tick vào: ẩn toàn bộ các khóa đã bế giảng, chỉ hiển thị các khóa đang đào tạo / đang tuyển sinh"
              >
                <input
                  type="checkbox"
                  checked={hideGraduated}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setHideGraduated(checked);
                    if (checked && phaseFilter === "DA_BE_GIANG") {
                      setPhaseFilter("ALL");
                    }
                  }}
                  className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300"
                />
                Ẩn bế giảng
              </label>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="h-8 px-2.5 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100/80 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Đặt lại toàn bộ bộ lọc"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Xóa lọc
                </button>
              )}

              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="h-8 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1 shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Lấy link chung chia sẻ tiến độ đào tạo cho Giáo viên (nhập hậu tố Mã khóa)"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>Link GV</span>
              </button>
            </div>
          </div>

          {/* Hàng 2: Nút chọn nhanh từng Hạng + Bộ lọc Tháng & Chú giải */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                <Layers className="w-3.5 h-3.5" />
                Hạng:
              </span>
              {hangOptions.map((opt) => {
                const active = hangFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setHangFilter(opt.value)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer tabular-nums ${
                      active
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {opt.label} ({opt.count})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 ml-auto">
              {/* Chuyển đổi phạm vi Tháng (Áp dụng cho cả khóa đang mở lẫn khóa đã bế giảng) */}
              <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setMonthScope("ALL")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    monthScope === "ALL"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {hideGraduated ? "Tất cả đang mở" : "Tất cả khóa"}
                </button>
                <button
                  type="button"
                  onClick={() => setMonthScope("MONTH")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    monthScope === "MONTH"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Theo Tháng {currentMonth + 1}/{currentYear}
                </button>
              </div>

              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  title="Lọc & xem tháng trước"
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-white text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  value={currentYmValue}
                  onChange={(e) => {
                    const [yStr, mStr] = e.target.value.split("-");
                    if (yStr && mStr) {
                      setViewDate(new Date(parseInt(yStr, 10), parseInt(mStr, 10) - 1, 1));
                      setMonthScope("MONTH");
                    }
                  }}
                  aria-label="Chọn tháng xem tiến độ"
                  className="h-7 px-2 bg-transparent text-xs font-bold text-slate-800 tabular-nums focus:outline-none cursor-pointer"
                >
                  {availableYearMonths.map((ym) => {
                    const [y, m] = ym.split("-");
                    return (
                      <option key={ym} value={ym}>
                        Tháng {parseInt(m, 10)}/{y}
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  title="Lọc & xem tháng sau"
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md hover:bg-white text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleToday}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                title="Chuyển về tháng hiện tại & cuộn đến ngày hôm nay"
              >
                <CalendarClock className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                Hôm nay
              </button>
            </div>
          </div>

          {/* Hàng 3: Chú giải màu giai đoạn */}
          <div className="hidden md:flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-3.5">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-400 inline-block" />
                Lý thuyết
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block" />
                Sa hình
              </span>
              {isOto && (
                <>
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="w-2.5 h-2.5 rounded-xs bg-orange-400 inline-block" />
                    Cabin
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="w-2.5 h-2.5 rounded-xs bg-sky-400 inline-block" />
                    DAT
                  </span>
                </>
              )}
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-500">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" />
                Đã bế giảng
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-rose-600">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
                Hôm nay
              </span>
            </div>
            <div className="text-[11px] font-semibold text-slate-500 tabular-nums">
              Sắp xếp: Chia theo Hạng &bull; Thứ tự Ngày khai giảng tăng dần ({courses.length} khóa)
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {/* Giao diện Mobile — Chia nhóm rõ theo Hạng */}
          <div className="md:hidden">
            {groupedCourses.length === 0 ? (
              <div className="px-4 py-8 text-center text-slate-500 font-medium space-y-2">
                <div>
                  {monthScope === "MONTH"
                    ? `Không có khóa ${hangFilter !== "ALL" ? `${hangFilter} ` : ""}nào khớp bộ lọc trong Tháng ${currentMonth + 1}/${currentYear}.`
                    : "Chưa có dữ liệu khóa học nào khớp bộ lọc hiện tại."}
                </div>
                {hiddenGraduatedInMonthCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setHideGraduated(false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold cursor-pointer"
                  >
                    Hiện {hiddenGraduatedInMonthCount} khóa đã bế giảng trong Tháng {currentMonth + 1}/{currentYear}
                  </button>
                )}
              </div>
            ) : (
              groupedCourses.map((grp) => (
                <div key={grp.hangKey} className="border-b border-slate-200 last:border-b-0">
                  <div className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${grp.meta.headerBg}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold shrink-0 ${grp.meta.badgeCls}`}>
                        {grp.meta.shortLabel}
                      </span>
                      <span className="text-xs font-bold truncate">{grp.meta.fullTitle}</span>
                    </div>
                    <span className="text-[11px] font-bold tabular-nums shrink-0">
                      {grp.items.length} khóa &bull; {grp.totalHv} HV
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {grp.items.map((course, idx) => (
                      <div key={course.id} className="p-3 bg-white">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            {isTienThanhOtoOnly ? (
                              <button
                                type="button"
                                onClick={() => setEditingCourse(course)}
                                className="font-bold text-indigo-700 hover:underline break-all text-left cursor-pointer"
                              >
                                {idx + 1}. {course.name || course.id}
                              </button>
                            ) : (
                              <Link
                                href={`/courses/${course.id}`}
                                className="font-bold text-indigo-700 hover:underline break-all"
                              >
                                {idx + 1}. {course.name || course.id}
                              </Link>
                            )}
                            <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 whitespace-nowrap">
                              {course.status}
                            </span>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 shrink-0">
                            {course.hangXe || grp.hangKey}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-1 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span>Mã: {course.id}</span>
                            <span className="font-sans text-slate-400">&bull; {course.trungTam}</span>
                          </div>
                          {canManageCourse && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingCourse(course)}
                                title="Sửa ngày đào tạo"
                                className="h-7 px-2 rounded-md text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 inline-flex items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer"
                              >
                                <Edit className="w-3.5 h-3.5" />
                                <span>Ngày</span>
                              </button>
                              {!isTienThanhOtoOnly && (
                                <Link
                                  href={`/allocations?courseId=${encodeURIComponent(course.id)}`}
                                  title="Phân công Xe & Giáo viên"
                                  className="h-7 px-2 rounded-md text-slate-500 hover:text-teal-700 hover:bg-teal-50 inline-flex items-center gap-1 text-[11px] font-semibold transition-colors"
                                >
                                  <Car className="w-3.5 h-3.5" />
                                  <span>Xe/GV</span>
                                </Link>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                          {isOto && (
                            <div>
                              SL Xe: <b className="text-rose-600">{course.xe}</b>
                            </div>
                          )}
                          <div>
                            SL HV: <b>{course.hv}</b>
                          </div>
                          <div>
                            SL GV: <b className="text-indigo-700">{course.gv}</b>
                          </div>
                          <div>
                            Khai giảng: <b className="whitespace-nowrap">{course.khaiGiang || "-"}</b>
                          </div>
                          <div>
                            Lý thuyết:{" "}
                            <b className="whitespace-nowrap">
                              {course.lt.bd || "-"} → {course.lt.kt || "-"}
                            </b>
                          </div>
                          <div>
                            Sa hình:{" "}
                            <b className="whitespace-nowrap">
                              {course.sh.bd || "-"} → {course.sh.kt || "-"}
                            </b>
                          </div>
                          {isOto && (
                            <div>
                              Cabin:{" "}
                              <b className="whitespace-nowrap">
                                {course.cb?.bd || "-"} → {course.cb?.kt || "-"}
                              </b>
                            </div>
                          )}
                          {isOto && (
                            <div>
                              DAT:{" "}
                              <b className="whitespace-nowrap">
                                {course.dat?.bd || "-"} → {course.dat?.kt || "-"}
                              </b>
                            </div>
                          )}
                          <div>
                            Bế giảng: <b className="whitespace-nowrap">{course.beGiang || "-"}</b>
                          </div>
                          <div>
                            Sát hạch:{" "}
                            <b className="text-rose-600 whitespace-nowrap">{course.satHach || "-"}</b>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Giao diện Bảng Desktop — Chia rõ theo từng Hạng & Sắp xếp theo Ngày Khai Giảng */}
          <div
            ref={tableScrollRef}
            className="hidden md:block isolate w-full min-w-0 max-w-full max-h-[74dvh] overflow-auto bg-white overscroll-x-contain"
          >
            <table className="w-max min-w-full text-left text-sm text-slate-600 border-separate border-spacing-0">
              <thead className="sticky top-0 z-30 text-xs font-bold text-slate-600 uppercase tracking-wider">
                <tr>
                  <th
                    ref={stickyColRef}
                    rowSpan={2}
                    className="sticky left-0 z-40 px-4 py-2.5 bg-slate-50 border-r border-b border-slate-200 shadow-[2px_0_5px_-2px_rgba(15,23,42,0.08)] whitespace-nowrap"
                  >
                    Khóa Học / Mã Khóa
                  </th>
                  {isOto && (
                    <th
                      rowSpan={2}
                      className="px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 text-center whitespace-nowrap"
                    >
                      SL Xe
                    </th>
                  )}
                  <th
                    rowSpan={2}
                    className="px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 text-center whitespace-nowrap"
                  >
                    SL HV
                  </th>
                  <th
                    rowSpan={2}
                    className="px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 text-center text-indigo-700 whitespace-nowrap"
                  >
                    SL GV
                  </th>
                  <th
                    rowSpan={2}
                    className="px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 whitespace-nowrap"
                  >
                    Khai Giảng ↑
                  </th>
                  <th
                    colSpan={2}
                    className="px-3 py-1.5 bg-emerald-50 text-emerald-800 border-r border-b border-slate-200 text-center whitespace-nowrap"
                  >
                    Lý Thuyết
                  </th>
                  <th
                    colSpan={2}
                    className="px-3 py-1.5 bg-amber-50 text-amber-800 border-r border-b border-slate-200 text-center whitespace-nowrap"
                  >
                    Thực Hành (Sa Hình)
                  </th>
                  {isOto && (
                    <>
                      <th
                        colSpan={2}
                        className="px-3 py-1.5 bg-orange-50 text-orange-800 border-r border-b border-slate-200 text-center whitespace-nowrap"
                      >
                        Cabin
                      </th>
                      <th
                        colSpan={2}
                        className="px-3 py-1.5 bg-sky-50 text-sky-800 border-r border-b border-slate-200 text-center whitespace-nowrap"
                      >
                        DAT
                      </th>
                    </>
                  )}
                  <th
                    rowSpan={2}
                    className="px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 whitespace-nowrap"
                  >
                    Bế Giảng
                  </th>
                  <th
                    rowSpan={2}
                    className="px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 whitespace-nowrap"
                  >
                    Sát Hạch
                  </th>
                  <th
                    colSpan={daysInMonth}
                    className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-left whitespace-nowrap"
                  >
                    <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 normal-case">
                      <span>Biểu đồ tiến độ Tháng {currentMonth + 1}/{currentYear}</span>
                      <span className="text-slate-400 font-medium">
                        ({courses.length} khóa hiển thị)
                      </span>
                    </div>
                  </th>
                </tr>
                <tr>
                  <th className="px-2.5 py-1.5 bg-emerald-50 text-emerald-800 border-r border-b border-slate-200 text-center whitespace-nowrap">
                    BĐ
                  </th>
                  <th className="px-2.5 py-1.5 bg-emerald-50 text-emerald-800 border-r border-b border-slate-200 text-center whitespace-nowrap">
                    KT
                  </th>
                  <th className="px-2.5 py-1.5 bg-amber-50 text-amber-800 border-r border-b border-slate-200 text-center whitespace-nowrap">
                    BĐ
                  </th>
                  <th className="px-2.5 py-1.5 bg-amber-50 text-amber-800 border-r border-b border-slate-200 text-center whitespace-nowrap">
                    KT
                  </th>
                  {isOto && (
                    <>
                      <th className="px-2.5 py-1.5 bg-orange-50 text-orange-800 border-r border-b border-slate-200 text-center whitespace-nowrap">
                        BĐ
                      </th>
                      <th className="px-2.5 py-1.5 bg-orange-50 text-orange-800 border-r border-b border-slate-200 text-center whitespace-nowrap">
                        KT
                      </th>
                      <th className="px-2.5 py-1.5 bg-sky-50 text-sky-800 border-r border-b border-slate-200 text-center whitespace-nowrap">
                        BĐ
                      </th>
                      <th className="px-2.5 py-1.5 bg-sky-50 text-sky-800 border-r border-b border-slate-200 text-center whitespace-nowrap">
                        KT
                      </th>
                    </>
                  )}
                  {days.map((d) => {
                    const isTodayCol = isCurrentMonth && d === todayDate;
                    return (
                      <th
                        key={d}
                        ref={isTodayCol ? todayRef : null}
                        className={`px-1.5 py-1.5 text-center w-7 min-w-[28px] border-r border-b whitespace-nowrap ${
                          isTodayCol
                            ? "bg-rose-600 text-white font-extrabold border-rose-600"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {d}
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {groupedCourses.length === 0 ? (
                  <tr>
                    <td
                      colSpan={totalDesktopCols}
                      className="px-4 py-10 text-center text-slate-500 font-medium border-b border-slate-100"
                    >
                      <div className="space-y-2">
                        <div>
                          {monthScope === "MONTH"
                            ? `Không có khóa ${hangFilter !== "ALL" ? `${hangFilter} ` : ""}nào khớp bộ lọc trong Tháng ${currentMonth + 1}/${currentYear}.`
                            : "Chưa có dữ liệu khóa học nào khớp bộ lọc hiện tại."}
                        </div>
                        {hiddenGraduatedInMonthCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setHideGraduated(false)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold cursor-pointer transition-colors"
                          >
                            Hiện {hiddenGraduatedInMonthCount} khóa đã bế giảng trong Tháng {currentMonth + 1}/{currentYear}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  groupedCourses.map((grp) => (
                    <Fragment key={grp.hangKey}>
                      {/* Dòng phân tách rõ ràng từng Hạng */}
                      <tr className={grp.meta.headerBg}>
                        <td
                          colSpan={totalDesktopCols}
                          className="px-4 py-2 border-b border-slate-200/90"
                        >
                          <div className="sticky left-4 inline-flex flex-wrap items-center gap-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-md text-xs font-extrabold tracking-wide uppercase ${grp.meta.badgeCls}`}
                            >
                              {grp.meta.shortLabel}
                            </span>
                            <span className="text-xs sm:text-sm font-bold">
                              {grp.meta.fullTitle}
                            </span>
                            <span className="text-xs font-semibold opacity-80 tabular-nums">
                              &bull; {grp.items.length} khóa
                              {isOto ? ` • Tổng ${grp.totalXe} xe` : ""}
                              {` • Tổng ${grp.totalHv} học viên`}
                            </span>
                          </div>
                        </td>
                      </tr>

                      {grp.items.map((course, idx) => {
                        const isCompleted = course.isGraduated;
                        let statusClass = "bg-indigo-50 text-indigo-700 border-indigo-200";
                        const stat = course.status.toLowerCase();
                        if (isCompleted) {
                          statusClass = "bg-slate-100 text-slate-600 border-slate-200";
                        } else if (stat.includes("lý thuyết")) {
                          statusClass = "bg-emerald-50 text-emerald-700 border-emerald-200";
                        } else if (stat.includes("sa hình")) {
                          statusClass = "bg-amber-50 text-amber-700 border-amber-200";
                        } else if (stat.includes("cabin")) {
                          statusClass = "bg-orange-50 text-orange-700 border-orange-200";
                        } else if (stat.includes("dat")) {
                          statusClass = "bg-sky-50 text-sky-700 border-sky-200";
                        } else if (
                          stat.includes("chưa khai giảng") ||
                          stat.includes("tuyển sinh") ||
                          stat === "lên kế hoạch"
                        ) {
                          statusClass = "bg-slate-100 text-slate-600 border-slate-300";
                        }

                        const rowBaseBg = isCompleted
                          ? "bg-slate-50/70 text-slate-500"
                          : "bg-white hover:bg-slate-50";

                        const isPlannedXeOnly =
                          (course.allocatedXe || 0) === 0 && (course.soXeKeHoach || 0) > 0;

                        return (
                          <tr key={course.id} className={`group transition-colors ${rowBaseBg}`}>
                            <td
                              className={`sticky left-0 z-20 px-4 py-2.5 border-r border-b border-slate-200 shadow-[2px_0_5px_-2px_rgba(15,23,42,0.08)] whitespace-nowrap transition-colors ${
                                isCompleted
                                  ? "bg-slate-50 group-hover:bg-slate-100"
                                  : "bg-white group-hover:bg-slate-50"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 w-full">
                                <div className="flex flex-col gap-1 items-start min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] font-bold text-slate-400 tabular-nums w-4">
                                      {idx + 1}.
                                    </span>
                                    {isTienThanhOtoOnly ? (
                                      <button
                                        type="button"
                                        onClick={() => setEditingCourse(course)}
                                        title="Chỉnh sửa lịch ngày khóa học Ô tô Tiến Thành"
                                        className={`hover:underline inline-flex items-center gap-1 font-bold whitespace-nowrap cursor-pointer ${
                                          isCompleted ? "text-slate-700" : "text-indigo-700"
                                        }`}
                                      >
                                        {course.name || course.id}
                                      </button>
                                    ) : (
                                      <Link
                                        href={`/courses/${course.id}`}
                                        title="Xem chi tiết khóa học & danh sách học viên"
                                        className={`hover:underline inline-flex items-center gap-1 font-bold whitespace-nowrap ${
                                          isCompleted ? "text-slate-700" : "text-indigo-700"
                                        }`}
                                      >
                                        {course.name || course.id}
                                      </Link>
                                    )}
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap ${statusClass}`}
                                    >
                                      {course.status}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 pl-5 text-[11px] text-slate-500">
                                    {course.name && course.name !== course.id && (
                                      <span className="font-mono text-slate-400">
                                        {course.id}
                                      </span>
                                    )}
                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700">
                                      {course.hangXe || grp.hangKey}
                                    </span>
                                    <span className="text-[10px] font-medium text-slate-400">
                                      &bull; {course.trungTam}
                                    </span>
                                  </div>
                                </div>

                                {canManageCourse && (
                                  <div className="inline-flex items-center gap-0.5 shrink-0 opacity-45 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                    <button
                                      type="button"
                                      onClick={() => setEditingCourse(course)}
                                      title="Chỉnh sửa lịch ngày khai giảng, bế giảng, thi & giai đoạn học"
                                      aria-label="Sửa ngày khóa học"
                                      className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                                    >
                                      <Edit className="w-3.5 h-3.5" />
                                    </button>
                                    {!isTienThanhOtoOnly && (
                                      <Link
                                        href={`/allocations?courseId=${encodeURIComponent(course.id)}`}
                                        title="Phân công Xe & Giáo viên cho khóa đào tạo"
                                        aria-label="Phân công Xe và Giáo viên"
                                        className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 hover:text-teal-700 hover:bg-teal-50 transition-colors"
                                      >
                                        <Car className="w-3.5 h-3.5" />
                                      </Link>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>

                            {isOto && (
                              <td
                                className={`px-3.5 py-2.5 text-center font-bold border-r border-b border-slate-100 whitespace-nowrap tabular-nums ${
                                  isCompleted ? "text-slate-500" : "text-rose-600"
                                }`}
                                title={
                                  isPlannedXeOnly
                                    ? "Số lượng xe theo kế hoạch tiến độ (chưa gán biển số chi tiết)"
                                    : "Số lượng xe phân công cho khóa"
                                }
                              >
                                {course.xe}
                                {isPlannedXeOnly && !isCompleted && (
                                  <span className="ml-1 text-[10px] font-semibold text-amber-600">
                                    (KH)
                                  </span>
                                )}
                              </td>
                            )}
                            <td
                              className={`px-3.5 py-2.5 text-center font-bold border-r border-b border-slate-100 whitespace-nowrap tabular-nums ${
                                isCompleted ? "text-slate-600" : "text-slate-800"
                              }`}
                            >
                              {course.hv}
                            </td>
                            <td
                              className={`px-3.5 py-2.5 text-center font-bold border-r border-b border-slate-100 whitespace-nowrap tabular-nums ${
                                isCompleted
                                  ? "text-slate-500"
                                  : "text-indigo-600 bg-indigo-50/30"
                              }`}
                            >
                              {course.gv}
                            </td>
                            <td className="px-3.5 py-2.5 font-semibold border-r border-b border-slate-100 whitespace-nowrap tabular-nums">
                              {course.khaiGiang || "-"}
                            </td>

                            <td className="px-2.5 py-2.5 border-r border-b border-slate-100 text-center text-xs whitespace-nowrap tabular-nums">
                              {course.lt.bd || "-"}
                            </td>
                            <td className="px-2.5 py-2.5 border-r border-b border-slate-100 text-center text-xs whitespace-nowrap tabular-nums">
                              {course.lt.kt || "-"}
                            </td>

                            <td className="px-2.5 py-2.5 border-r border-b border-slate-100 text-center text-xs whitespace-nowrap tabular-nums">
                              {course.sh.bd || "-"}
                            </td>
                            <td className="px-2.5 py-2.5 border-r border-b border-slate-100 text-center text-xs whitespace-nowrap tabular-nums">
                              {course.sh.kt || "-"}
                            </td>

                            {isOto && (
                              <>
                                <td className="px-2.5 py-2.5 border-r border-b border-slate-100 text-center text-xs whitespace-nowrap tabular-nums">
                                  {course.cb?.bd || "-"}
                                </td>
                                <td className="px-2.5 py-2.5 border-r border-b border-slate-100 text-center text-xs whitespace-nowrap tabular-nums">
                                  {course.cb?.kt || "-"}
                                </td>

                                <td className="px-2.5 py-2.5 border-r border-b border-slate-100 text-center text-xs whitespace-nowrap tabular-nums">
                                  {course.dat?.bd || "-"}
                                </td>
                                <td className="px-2.5 py-2.5 border-r border-b border-slate-100 text-center text-xs whitespace-nowrap tabular-nums">
                                  {course.dat?.kt || "-"}
                                </td>
                              </>
                            )}

                            <td className="px-3.5 py-2.5 font-semibold border-r border-b border-slate-100 whitespace-nowrap tabular-nums">
                              <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-xs whitespace-nowrap">
                                {course.beGiang || "-"}
                              </span>
                            </td>
                            <td
                              className={`px-3.5 py-2.5 font-semibold border-r border-b border-slate-200 whitespace-nowrap tabular-nums ${
                                isCompleted ? "text-slate-500" : "text-rose-600"
                              }`}
                            >
                              {course.satHach || "-"}
                            </td>

                            {days.map((d) => {
                              const currentLoopDate = new Date(
                                currentYear,
                                currentMonth,
                                d
                              ).getTime();

                              const kgDate = course.kgTs ?? undefined;
                              const bgDate = course.bgTs ?? undefined;

                              const ltBd = parseCourseDate(course.lt.bd)?.getTime();
                              const ltKt = parseCourseDate(course.lt.kt)?.getTime();

                              const shBd = parseCourseDate(course.sh.bd)?.getTime();
                              const shKt = parseCourseDate(course.sh.kt)?.getTime();

                              const cbBd = course.cb?.bd
                                ? parseCourseDate(course.cb.bd)?.getTime()
                                : undefined;
                              const cbKt = course.cb?.kt
                                ? parseCourseDate(course.cb.kt)?.getTime()
                                : undefined;

                              const datBd = course.dat?.bd
                                ? parseCourseDate(course.dat.bd)?.getTime()
                                : undefined;
                              const datKt = course.dat?.kt
                                ? parseCourseDate(course.dat.kt)?.getTime()
                                : undefined;

                              let activeColor = "";
                              if (isCompleted) {
                                if (
                                  kgDate &&
                                  bgDate &&
                                  currentLoopDate >= kgDate &&
                                  currentLoopDate <= bgDate
                                ) {
                                  activeColor = "bg-slate-300/80";
                                }
                              } else if (
                                ltBd &&
                                ltKt &&
                                currentLoopDate >= ltBd &&
                                currentLoopDate <= ltKt
                              ) {
                                activeColor = "bg-emerald-400";
                              } else if (
                                shBd &&
                                shKt &&
                                currentLoopDate >= shBd &&
                                currentLoopDate <= shKt
                              ) {
                                activeColor = "bg-amber-400";
                              } else if (
                                cbBd &&
                                cbKt &&
                                currentLoopDate >= cbBd &&
                                currentLoopDate <= cbKt
                              ) {
                                activeColor = "bg-orange-400";
                              } else if (
                                datBd &&
                                datKt &&
                                currentLoopDate >= datBd &&
                                currentLoopDate <= datKt
                              ) {
                                activeColor = "bg-sky-400";
                              } else if (
                                kgDate &&
                                bgDate &&
                                currentLoopDate >= kgDate &&
                                currentLoopDate <= bgDate
                              ) {
                                activeColor = "bg-indigo-200";
                              }

                              const isTodayCol = isCurrentMonth && d === todayDate;

                              return (
                                <td
                                  key={d}
                                  className={`p-0 w-7 min-w-[28px] border-r border-b border-slate-200 ${activeColor} ${
                                    isTodayCol
                                      ? "shadow-[inset_2px_0_0_0_#ef4444,inset_-2px_0_0_0_#ef4444]"
                                      : ""
                                  }`}
                                />
                              );
                            })}
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <EditCourseModal
        course={editingCourse}
        isTienThanhOtoOnly={isTienThanhOtoOnly}
        onClose={() => setEditingCourse(null)}
        onSaved={(upd) => {
          setCoursesState((prev) =>
            prev.map((c) =>
              c.id === upd.id
                ? {
                    ...c,
                    ...upd,
                    cb: upd.cb || c.cb,
                    dat: upd.dat || c.dat,
                    type: ["A1", "A", "A2"].includes((upd.hangXe || "").toUpperCase())
                      ? "MOTO"
                      : "OTO",
                  }
                : c
            )
          );
        }}
      />
      <CourseShareModal
        open={shareModalOpen}
        courses={courses}
        canManageBaseCode={canManageCourse}
        onClose={() => setShareModalOpen(false)}
      />
    </div>
  );
}

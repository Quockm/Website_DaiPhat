"use client";

import { ArrowRight, Car, Edit, ExternalLink, Inbox, Search, Share2 } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import EditCourseModal, {
  type EditableCourseValues,
} from "@/components/courses/EditCourseModal";
import CourseShareModal from "@/components/courses/CourseShareModal";

type Course = {
  id: string;
  name: string;
  hangXe?: string;
  gv?: number;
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
  trungTam?: string;
  lt: { bd: string; kt: string };
  sh: { bd: string; kt: string };
  cb?: { bd: string; kt: string };
  dat?: { bd: string; kt: string };
};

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

const DASHBOARD_HANG_META: Record<
  string,
  { order: number; shortLabel: string; fullTitle: string; headerBg: string; badgeCls: string }
> = {
  "B-TD": {
    order: 1,
    shortLabel: "Hạng B01 / B-TD",
    fullTitle: "Hạng B01 / B-TD — Số tự động",
    headerBg: "bg-teal-50/90 text-teal-950",
    badgeCls: "bg-teal-600 text-white",
  },
  "B-SS": {
    order: 2,
    shortLabel: "Hạng B / B-SS",
    fullTitle: "Hạng B / B-SS — Số sàn",
    headerBg: "bg-indigo-50/90 text-indigo-950",
    badgeCls: "bg-indigo-600 text-white",
  },
  C1: {
    order: 3,
    shortLabel: "Hạng C1",
    fullTitle: "Hạng C1 — Xe tải",
    headerBg: "bg-amber-50/90 text-amber-950",
    badgeCls: "bg-amber-600 text-white",
  },
  C: {
    order: 4,
    shortLabel: "Hạng C",
    fullTitle: "Hạng C",
    headerBg: "bg-purple-50/90 text-purple-950",
    badgeCls: "bg-purple-600 text-white",
  },
  D2: {
    order: 5,
    shortLabel: "Hạng D2",
    fullTitle: "Hạng D2 — Xe khách",
    headerBg: "bg-slate-100 text-slate-900",
    badgeCls: "bg-slate-800 text-white",
  },
  A1: {
    order: 10,
    shortLabel: "Hạng A1",
    fullTitle: "Hạng A1 — Mô tô hai bánh",
    headerBg: "bg-sky-50/90 text-sky-950",
    badgeCls: "bg-sky-600 text-white",
  },
  A: {
    order: 11,
    shortLabel: "Hạng A",
    fullTitle: "Hạng A — Mô tô phân khối lớn",
    headerBg: "bg-rose-50/90 text-rose-950",
    badgeCls: "bg-rose-600 text-white",
  },
};

function getMeta(group: string) {
  return (
    DASHBOARD_HANG_META[group] || {
      order: 99,
      shortLabel: `Hạng ${group}`,
      fullTitle: `Hạng ${group}`,
      headerBg: "bg-slate-100 text-slate-900",
      badgeCls: "bg-slate-700 text-white",
    }
  );
}

function isTienThanhCenter(trungTam?: string): boolean {
  return (trungTam || "").toLowerCase().includes("tiến thành");
}

function getCourseCenterName(trungTam?: string): "Tiến Thành" | "Đại Phát" {
  return isTienThanhCenter(trungTam) ? "Tiến Thành" : "Đại Phát";
}

function getTodayStartMs(todayIso?: string): number {
  if (todayIso && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)) {
    const [y, m, d] = todayIso.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

export default function DashboardTable({
  initialCourses,
  selectedCenter = "Tất cả",
  todayIso,
}: {
  initialCourses: Course[];
  selectedCenter?: string;
  todayIso?: string;
}) {
  const [coursesState, setCoursesState] = useState<Course[]>(initialCourses);
  const [editingCourse, setEditingCourse] = useState<EditableCourseValues | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"OTO" | "MOTO">("OTO");
  const [centerSubFilter, setCenterSubFilter] = useState<"ALL" | "Đại Phát" | "Tiến Thành">("ALL");
  const [hangFilter, setHangFilter] = useState("ALL");
  const [phaseFilter, setPhaseFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const isOto = activeTab === "OTO";

  useEffect(() => {
    setCoursesState(initialCourses);
  }, [initialCourses]);

  useEffect(() => {
    setCenterSubFilter("ALL");
  }, [selectedCenter]);

  const parseDate = (dateStr: string) => {
    if (!dateStr || dateStr === "-") return null;
    if (dateStr.includes("-")) {
      const parts = dateStr.split("-");
      if (parts.length !== 3) return null;
      if (parseInt(parts[0], 10) > 1000) {
        return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      }
      return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
    }
    const parts = dateStr.split("/");
    if (parts.length !== 3) return null;
    return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
  };

  const { groupedCourses, totalCourses, otoCount, motoCount, dpTabCount, ttTabCount, hangOptions } = useMemo(() => {
    const todayStart = getTodayStartMs(todayIso);
    const excludedStatuses = new Set([
      "Đã bế giảng",
      "Đã sát hạch",
      "Hoàn thành",
      "Chờ duyệt",
    ]);

    // Trên Tổng quan: KHÔNG hiển thị khóa đã bế giảng; chỉ hiển thị khóa đang học + đang tuyển sinh / chưa khai giảng
    const isVisibleOnDashboard = (c: Course) => {
      if (selectedCenter !== "Tất cả") {
        const center = getCourseCenterName(c.trungTam);
        if (center !== selectedCenter) return false;
      }
      const rawStat = (c.status || "").trim();
      if (excludedStatuses.has(rawStat)) return false;
      const bgTs = parseDate(c.beGiang)?.getTime();
      if (bgTs !== undefined && bgTs < todayStart) return false;
      return true;
    };

    const enriched = coursesState.filter(isVisibleOnDashboard).map((c) => {
      const kgTs = parseDate(c.khaiGiang)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const hangGroup = normalizeHangGroup(c.hangXe, c.id, c.name);
      return { ...c, kgTs, hangGroup };
    });

    const oto = enriched.filter((c) => c.type?.toUpperCase() === "OTO");
    const moto = enriched.filter((c) => c.type?.toUpperCase() === "MOTO");
    const tabPool = activeTab === "OTO" ? oto : moto;
    const dpTabCount = tabPool.filter((c) => !isTienThanhCenter(c.trungTam)).length;
    const ttTabCount = tabPool.filter((c) => isTienThanhCenter(c.trungTam)).length;

    let pool = tabPool;
    if (selectedCenter === "Tất cả" && centerSubFilter !== "ALL") {
      pool = pool.filter((c) => getCourseCenterName(c.trungTam) === centerSubFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      pool = pool.filter(
        (c) =>
          c.id.toLowerCase().includes(q) ||
          (c.name || "").toLowerCase().includes(q) ||
          (c.hangXe || "").toLowerCase().includes(q) ||
          (c.status || "").toLowerCase().includes(q)
      );
    }

    if (phaseFilter !== "ALL") {
      pool = pool.filter((c) => {
        const s = (c.status || "").toLowerCase();
        if (phaseFilter === "UPCOMING") {
          return s.includes("tuyển sinh") || s.includes("chưa khai giảng");
        }
        return s.includes(phaseFilter.toLowerCase());
      });
    }

    const baseKeys = activeTab === "OTO" ? ["B-TD", "B-SS", "C1"] : ["A1", "A"];
    if (activeTab === "OTO") {
      for (const extra of ["C", "D2"]) {
        if (pool.some((x) => x.hangGroup === extra)) baseKeys.push(extra);
      }
    }
    const opts = [
      { value: "ALL", label: `Tất cả hạng (${pool.length})` },
      ...baseKeys.map((k) => ({
        value: k,
        label: `${getMeta(k).shortLabel} (${pool.filter((x) => x.hangGroup === k).length})`,
      })),
    ];

    if (hangFilter !== "ALL") {
      pool = pool.filter((c) => c.hangGroup === hangFilter);
    }

    const sorted = [...pool].sort((a, b) => {
      const aOrd = getMeta(a.hangGroup).order;
      const bOrd = getMeta(b.hangGroup).order;
      if (aOrd !== bOrd) return aOrd - bOrd;
      if (a.kgTs !== b.kgTs) return a.kgTs - b.kgTs;
      return (a.name || a.id).localeCompare(b.name || b.id, "vi", { numeric: true });
    });

    const groups: Array<{
      hangKey: string;
      meta: ReturnType<typeof getMeta>;
      items: typeof sorted;
    }> = [];
    const map = new Map<string, (typeof groups)[number]>();
    for (const c of sorted) {
      let g = map.get(c.hangGroup);
      if (!g) {
        g = { hangKey: c.hangGroup, meta: getMeta(c.hangGroup), items: [] };
        map.set(c.hangGroup, g);
        groups.push(g);
      }
      g.items.push(c);
    }

    return {
      groupedCourses: groups,
      totalCourses: sorted.length,
      otoCount: oto.length,
      motoCount: moto.length,
      dpTabCount,
      ttTabCount,
      hangOptions: opts,
    };
  }, [coursesState, selectedCenter, todayIso, centerSubFilter, activeTab, hangFilter, phaseFilter, searchQuery]);

  const getStatusBadge = (status: string) => {
    const stat = status.toLowerCase();
    if (stat.includes("lý thuyết"))
      return {
        pill: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
        dot: "bg-emerald-500",
      };
    if (stat.includes("sa hình"))
      return {
        pill: "bg-amber-50 text-amber-700 border-amber-200/80",
        dot: "bg-amber-500",
      };
    if (stat.includes("cabin"))
      return {
        pill: "bg-orange-50 text-orange-700 border-orange-200/80",
        dot: "bg-orange-500",
      };
    if (stat.includes("dat"))
      return {
        pill: "bg-blue-50 text-blue-700 border-blue-200/80",
        dot: "bg-blue-500",
      };
    if (stat.includes("tuyển sinh"))
      return {
        pill: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
        dot: "bg-indigo-500",
      };
    return {
      pill: "bg-slate-100 text-slate-700 border-slate-200",
      dot: "bg-slate-400",
    };
  };

  // Tổng số cột Desktop:
  // 9 cột chính (Mã khóa, Tên khóa, Xe, Giáo viên, Học viên, Khai giảng, Bế giảng, Sát hạch, Trạng thái)
  // + Lý thuyết (2) + Sa hình (2) + [Ô tô: Cabin (2) + DAT (2)] = 17 (Ô tô) hoặc 13 (Mô tô)
  const totalDesktopCols = isOto ? 17 : 13;

  return (
    <div className="w-full min-w-0 bg-white rounded-xl border border-slate-200/85 shadow-[0_1px_3px_0_rgba(15,23,42,0.04)] overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-sm sm:text-base font-semibold text-slate-900">
            Tiến độ khóa đang mở ({selectedCenter})
          </h3>
          <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200/70">
            <button
              type="button"
              onClick={() => {
                setActiveTab("OTO");
                setHangFilter("ALL");
                setPhaseFilter("ALL");
              }}
              className={`px-3 py-1 font-semibold rounded-md transition-all text-xs cursor-pointer tabular-nums ${
                activeTab === "OTO"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Ô tô ({otoCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("MOTO");
                setHangFilter("ALL");
                setPhaseFilter("ALL");
              }}
              className={`px-3 py-1 font-semibold rounded-md transition-all text-xs cursor-pointer tabular-nums ${
                activeTab === "MOTO"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Mô tô ({motoCount})
            </button>
          </div>
          {selectedCenter === "Tất cả" && (
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200/70 text-[11px] tabular-nums">
              <button
                type="button"
                onClick={() => setCenterSubFilter("ALL")}
                className={`px-2 py-1 rounded-md font-bold cursor-pointer transition-colors ${
                  centerSubFilter === "ALL"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Cả 2 ({dpTabCount + ttTabCount})
              </button>
              <button
                type="button"
                onClick={() => setCenterSubFilter("Đại Phát")}
                className={`px-2 py-1 rounded-md font-bold cursor-pointer transition-colors ${
                  centerSubFilter === "Đại Phát"
                    ? "bg-indigo-600 text-white"
                    : "text-indigo-700 hover:bg-white"
                }`}
              >
                ĐP ({dpTabCount})
              </button>
              <button
                type="button"
                onClick={() => setCenterSubFilter("Tiến Thành")}
                className={`px-2 py-1 rounded-md font-bold cursor-pointer transition-colors ${
                  centerSubFilter === "Tiến Thành"
                    ? "bg-amber-500 text-slate-950"
                    : "text-amber-700 hover:bg-white"
                }`}
              >
                TT ({ttTabCount})
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã / tên khóa..."
              className="h-8 pl-8 pr-2.5 border border-slate-200 rounded-lg text-xs text-slate-800 w-36 sm:w-44 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={hangFilter}
            onChange={(e) => setHangFilter(e.target.value)}
            aria-label="Lọc theo hạng"
            className="h-8 px-2.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 bg-white cursor-pointer focus:outline-none focus:border-indigo-500"
          >
            {hangOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={phaseFilter}
            onChange={(e) => setPhaseFilter(e.target.value)}
            aria-label="Lọc theo giai đoạn"
            className="h-8 px-2.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 bg-white cursor-pointer focus:outline-none focus:border-indigo-500"
          >
            <option value="ALL">Mọi giai đoạn</option>
            <option value="UPCOMING">Đang tuyển sinh / Chưa KG</option>
            <option value="lý thuyết">Đang học Lý thuyết</option>
            <option value="sa hình">Đang học Sa hình</option>
            {isOto && <option value="cabin">Đang học Cabin &amp; DAT</option>}
          </select>

          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            className="h-8 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            title="Lấy link chung theo dõi tiến độ khóa học cho Giáo viên (nhập hậu tố Mã khóa)"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" />
            <span>Chia sẻ link GV</span>
          </button>

          <Link
            href={
              selectedCenter === "Tất cả"
                ? "/courses"
                : `/courses?center=${encodeURIComponent(selectedCenter)}`
            }
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 transition-colors ml-1"
          >
            Bảng điều độ đầy đủ <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Giao diện Mobile */}
      <div className="md:hidden">
        {totalCourses === 0 ? (
          <div className="px-4 py-10 text-center text-slate-400 text-sm">
            Không có khóa đang đào tạo hoặc đang tuyển sinh tại cơ sở {selectedCenter}.
          </div>
        ) : (
          groupedCourses.map((grp) => (
            <div key={grp.hangKey} className="border-b border-slate-200 last:border-b-0">
              <div
                className={`px-3.5 py-2 text-xs font-bold flex items-center justify-between ${grp.meta.headerBg}`}
              >
                <span>{grp.meta.fullTitle}</span>
                <span>{grp.items.length} khóa</span>
              </div>
              <div className="divide-y divide-slate-100">
                {grp.items.map((course) => {
                  const badge = getStatusBadge(course.status);
                  const isTT = isTienThanhCenter(course.trungTam);
                  return (
                    <div
                      key={course.id}
                      className={`p-3.5 border-l-4 ${
                        isTT
                          ? "border-l-amber-500 bg-amber-50/20"
                          : "border-l-indigo-600 bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase shrink-0 ${
                            isTT
                              ? "bg-amber-500 text-slate-950"
                              : "bg-indigo-600 text-white"
                          }`}
                        >
                          {isTT ? "TT" : "ĐP"}
                        </span>
                        <Link
                          href={`/courses/${course.id}`}
                          className="font-bold text-indigo-600 hover:underline whitespace-nowrap"
                        >
                          {course.name || course.id}
                        </Link>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 whitespace-nowrap ${badge.pill}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                          {course.status}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex items-center justify-between gap-2">
                        <span>Mã khóa: {course.id}</span>
                        <div className="inline-flex items-center gap-1 font-sans">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingCourse({
                                ...course,
                                trungTam:
                                  course.trungTam ||
                                  (selectedCenter === "Tất cả" ? "Đại Phát" : selectedCenter),
                              })
                            }
                            className="h-7 px-2 rounded-md text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 inline-flex items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            <span>Ngày</span>
                          </button>
                          <Link
                            href={`/allocations?courseId=${encodeURIComponent(course.id)}`}
                            className="h-7 px-2 rounded-md text-slate-500 hover:text-teal-700 hover:bg-teal-50 inline-flex items-center gap-1 text-[11px] font-semibold transition-colors"
                          >
                            <Car className="w-3.5 h-3.5" />
                            <span>Xe/GV</span>
                          </Link>
                        </div>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                        <div>
                          Xe: <b className="text-rose-600">{course.xe}</b>
                        </div>
                        <div>
                          Giáo viên: <b className="text-indigo-600">{course.gv || 0}</b>
                        </div>
                        <div>
                          Học viên: <b className="text-slate-900">{course.hv}</b>
                        </div>
                        <div>
                          Khai giảng: <b className="whitespace-nowrap">{course.khaiGiang || "-"}</b>
                        </div>
                        <div>
                          Bế giảng: <b className="whitespace-nowrap">{course.beGiang || "-"}</b>
                        </div>
                        <div>
                          Sát hạch:{" "}
                          <b className="text-rose-600 whitespace-nowrap">{course.satHach || "-"}</b>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Giao diện Bảng Desktop — Đúng thứ tự cột: Mã khóa, Tên khóa, Xe, Giáo viên, Học viên, Khai giảng, Bế giảng, Sát hạch, Trạng thái -> Lý thuyết, Sa hình, Cabin, DAT */}
      <div className="hidden md:block isolate w-full min-w-0 max-w-full max-h-[72dvh] overflow-auto bg-white overscroll-x-contain">
        <table className="w-max min-w-full text-left text-sm text-slate-600 border-separate border-spacing-0">
          <thead className="sticky top-0 z-30 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            <tr>
              <th
                rowSpan={2}
                className="sticky left-0 z-40 w-[178px] min-w-[178px] px-3 py-2.5 border-r border-b border-slate-200 bg-slate-50 shadow-[2px_0_5px_-2px_rgba(15,23,42,0.08)] whitespace-nowrap"
              >
                Mã khóa
              </th>
              <th
                rowSpan={2}
                className="min-w-[310px] px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 whitespace-nowrap"
              >
                Tên khóa
              </th>
              <th
                rowSpan={2}
                className="w-[68px] min-w-[68px] px-3 py-2.5 bg-slate-50 border-r border-b border-slate-200 text-center whitespace-nowrap"
              >
                Xe
              </th>
              <th
                rowSpan={2}
                className="w-[84px] min-w-[84px] px-3 py-2.5 bg-slate-50 border-r border-b border-slate-200 text-center whitespace-nowrap"
              >
                Giáo viên
              </th>
              <th
                rowSpan={2}
                className="w-[84px] min-w-[84px] px-3 py-2.5 bg-slate-50 border-r border-b border-slate-200 text-center whitespace-nowrap"
              >
                Học viên
              </th>
              <th
                rowSpan={2}
                className="w-[106px] min-w-[106px] px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 text-center whitespace-nowrap"
              >
                Khai giảng ↑
              </th>
              <th
                rowSpan={2}
                className="w-[106px] min-w-[106px] px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 text-center whitespace-nowrap"
              >
                Bế giảng
              </th>
              <th
                rowSpan={2}
                className="w-[106px] min-w-[106px] px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 text-center whitespace-nowrap"
              >
                Sát hạch
              </th>
              <th
                rowSpan={2}
                className="w-[148px] min-w-[148px] px-3.5 py-2.5 bg-slate-50 border-r border-b border-slate-200 text-center whitespace-nowrap"
              >
                Trạng thái
              </th>
              <th
                colSpan={2}
                className="px-3 py-1.5 border-r border-b border-slate-200 text-center bg-emerald-50 text-emerald-800 whitespace-nowrap"
              >
                Lý thuyết
              </th>
              <th
                colSpan={2}
                className="px-3 py-1.5 border-r border-b border-slate-200 text-center bg-amber-50 text-amber-800 whitespace-nowrap"
              >
                Sa hình
              </th>
              {isOto && (
                <>
                  <th
                    colSpan={2}
                    className="px-3 py-1.5 border-r border-b border-slate-200 text-center bg-orange-50 text-orange-800 whitespace-nowrap"
                  >
                    Cabin
                  </th>
                  <th
                    colSpan={2}
                    className="px-3 py-1.5 border-b border-slate-200 text-center bg-sky-50 text-sky-800 whitespace-nowrap"
                  >
                    DAT
                  </th>
                </>
              )}
            </tr>
            <tr>
              <th className="w-[92px] min-w-[92px] px-2.5 py-1.5 border-r border-b border-slate-200 bg-emerald-50 text-emerald-800 text-center whitespace-nowrap">
                BĐ
              </th>
              <th className="w-[92px] min-w-[92px] px-2.5 py-1.5 border-r border-b border-slate-200 bg-emerald-50 text-emerald-800 text-center whitespace-nowrap">
                KT
              </th>
              <th className="w-[92px] min-w-[92px] px-2.5 py-1.5 border-r border-b border-slate-200 bg-amber-50 text-amber-800 text-center whitespace-nowrap">
                BĐ
              </th>
              <th
                className={`w-[92px] min-w-[92px] px-2.5 py-1.5 ${
                  isOto ? "border-r " : ""
                }border-b border-slate-200 bg-amber-50 text-amber-800 text-center whitespace-nowrap`}
              >
                KT
              </th>
              {isOto && (
                <>
                  <th className="w-[92px] min-w-[92px] px-2.5 py-1.5 border-r border-b border-slate-200 bg-orange-50 text-orange-800 text-center whitespace-nowrap">
                    BĐ
                  </th>
                  <th className="w-[92px] min-w-[92px] px-2.5 py-1.5 border-r border-b border-slate-200 bg-orange-50 text-orange-800 text-center whitespace-nowrap">
                    KT
                  </th>
                  <th className="w-[92px] min-w-[92px] px-2.5 py-1.5 border-r border-b border-slate-200 bg-sky-50 text-sky-800 text-center whitespace-nowrap">
                    BĐ
                  </th>
                  <th className="w-[92px] min-w-[92px] px-2.5 py-1.5 border-b border-slate-200 bg-sky-50 text-sky-800 text-center whitespace-nowrap">
                    KT
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {totalCourses === 0 ? (
              <tr>
                <td colSpan={totalDesktopCols} className="px-4 py-12 text-center">
                  <div className="flex flex-col items-center justify-center gap-1.5 text-slate-400">
                    <Inbox className="w-6 h-6 text-slate-300" />
                    <span className="text-sm font-medium text-slate-500">
                      Không có khóa đang đào tạo hoặc đang tuyển sinh tại cơ sở {selectedCenter}
                    </span>
                  </div>
                </td>
              </tr>
            ) : (
              groupedCourses.map((grp) => (
                <Fragment key={grp.hangKey}>
                  <tr className={grp.meta.headerBg}>
                    <td
                      colSpan={totalDesktopCols}
                      className="px-4 py-2 border-y border-slate-200/80"
                    >
                      <div className="sticky left-4 inline-flex items-center gap-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${grp.meta.badgeCls}`}
                        >
                          {grp.meta.shortLabel}
                        </span>
                        <span className="text-xs font-bold">{grp.meta.fullTitle}</span>
                        <span className="text-xs font-semibold opacity-75">
                          &bull; {grp.items.length} khóa
                        </span>
                      </div>
                    </td>
                  </tr>

                  {grp.items.map((course, idx) => {
                    const stat = course.status.toLowerCase();
                    const inLt = stat.includes("lý thuyết");
                    const inSh = stat.includes("sa hình");
                    const inCb = stat.includes("cabin");
                    const inDat = stat.includes("dat");
                    const badge = getStatusBadge(course.status);
                    const isTT = isTienThanhCenter(course.trungTam);
                    const isPlannedXeOnly =
                      (course.allocatedXe || 0) === 0 && (course.soXeKeHoach || 0) > 0;

                    return (
                      <tr
                        key={course.id}
                        className={`group transition-colors [&>td]:border-b [&>td]:border-slate-100 ${
                          isTT
                            ? "bg-amber-50/20 hover:bg-amber-50/45"
                            : "bg-white hover:bg-slate-50"
                        }`}
                      >
                        {/* 1. Mã khóa */}
                        <td
                          className={`sticky left-0 z-20 w-[178px] min-w-[178px] px-3 py-2.5 font-mono text-xs font-semibold text-slate-700 border-r border-slate-200 border-l-[3.5px] shadow-[2px_0_5px_-2px_rgba(15,23,42,0.08)] whitespace-nowrap ${
                            isTT
                              ? "border-l-amber-500 bg-[#fffdf5] group-hover:bg-amber-50"
                              : "border-l-indigo-600 bg-white group-hover:bg-slate-50"
                          }`}
                        >
                          <Link
                            href={`/courses/${course.id}`}
                            className="hover:text-indigo-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <span className="inline-block w-5 text-right shrink-0 text-[11px] font-sans text-slate-400 tabular-nums">
                              {idx + 1}.
                            </span>
                            <span
                              className={`inline-flex items-center justify-center w-6 py-0.5 rounded font-sans text-[9.5px] font-black uppercase shrink-0 ${
                                isTT
                                  ? "bg-amber-500 text-slate-950"
                                  : "bg-indigo-600 text-white"
                              }`}
                            >
                              {isTT ? "TT" : "ĐP"}
                            </span>
                            <span>{course.id}</span>
                          </Link>
                        </td>

                        {/* 2. Tên khóa (kèm nút Sửa ngày & Phân công căn thẳng cột phải) */}
                        <td className="min-w-[310px] px-3.5 py-2.5 border-r border-slate-100 whitespace-nowrap">
                          <div className="flex items-center justify-between gap-3 w-full">
                            <Link
                              href={`/courses/${course.id}`}
                              title={`Xem chi tiết khóa ${course.name || course.id}`}
                              className="font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 min-w-0 truncate"
                            >
                              <span className="truncate">{course.name || course.id}</span>
                              <ExternalLink className="w-3 h-3 text-slate-300 group-hover:text-indigo-400 shrink-0 transition-colors" />
                            </Link>
                            <div className="inline-flex items-center gap-0.5 shrink-0 opacity-45 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingCourse({
                                    ...course,
                                    trungTam:
                                      course.trungTam ||
                                      (selectedCenter === "Tất cả" ? "Đại Phát" : selectedCenter),
                                  })
                                }
                                title="Chỉnh sửa lịch ngày khóa đào tạo"
                                aria-label="Sửa ngày khóa đào tạo"
                                className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                              <Link
                                href={`/allocations?courseId=${encodeURIComponent(course.id)}`}
                                title="Phân công Xe & Giáo viên"
                                aria-label="Phân công Xe và Giáo viên"
                                className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 hover:text-teal-700 hover:bg-teal-50 transition-colors"
                              >
                                <Car className="w-3.5 h-3.5" />
                              </Link>
                            </div>
                          </div>
                        </td>

                        {/* 3. Xe */}
                        <td
                          className="px-3 py-2.5 text-center font-semibold text-rose-600 border-r border-slate-100 whitespace-nowrap tabular-nums"
                          title={
                            isPlannedXeOnly
                              ? "Số lượng xe theo kế hoạch tiến độ (chưa gán biển số)"
                              : "Số lượng xe phân bổ"
                          }
                        >
                          {course.xe}
                          {isPlannedXeOnly && (
                            <span className="ml-0.5 text-[10px] font-semibold text-amber-600">
                              (KH)
                            </span>
                          )}
                        </td>

                        {/* 4. Giáo viên */}
                        <td className="px-3 py-2.5 text-center font-semibold text-indigo-600 border-r border-slate-100 whitespace-nowrap tabular-nums">
                          {course.gv || 0}
                        </td>

                        {/* 5. Học viên */}
                        <td className="px-3 py-2.5 text-center font-semibold text-slate-900 border-r border-slate-100 whitespace-nowrap tabular-nums">
                          {course.hv}
                        </td>

                        {/* 6. Khai giảng */}
                        <td className="px-3.5 py-2.5 text-center text-slate-700 font-medium border-r border-slate-100 whitespace-nowrap tabular-nums">
                          {course.khaiGiang || "-"}
                        </td>

                        {/* 7. Bế giảng */}
                        <td className="px-3.5 py-2.5 text-center text-slate-700 border-r border-slate-100 whitespace-nowrap tabular-nums">
                          {course.beGiang || "-"}
                        </td>

                        {/* 8. Sát hạch */}
                        <td className="px-3.5 py-2.5 text-center font-semibold text-rose-600 border-r border-slate-100 whitespace-nowrap tabular-nums">
                          {course.satHach || "-"}
                        </td>

                        {/* 9. Trạng thái */}
                        <td className="px-3.5 py-2.5 text-center border-r border-slate-200 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${badge.pill}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                            {course.status}
                          </span>
                        </td>

                        {/* Các cột còn lại: Lý thuyết -> Sa hình -> Cabin -> DAT */}
                        <td
                          className={`px-2.5 py-2.5 border-r border-slate-100 text-center text-xs whitespace-nowrap tabular-nums ${
                            inLt
                              ? "bg-emerald-50 text-emerald-900 font-semibold"
                              : "text-slate-600"
                          }`}
                        >
                          {course.lt.bd || "-"}
                        </td>
                        <td
                          className={`px-2.5 py-2.5 border-r border-slate-100 text-center text-xs whitespace-nowrap tabular-nums ${
                            inLt
                              ? "bg-emerald-50 text-emerald-900 font-semibold"
                              : "text-slate-600"
                          }`}
                        >
                          {course.lt.kt || "-"}
                        </td>

                        <td
                          className={`px-2.5 py-2.5 border-r border-slate-100 text-center text-xs whitespace-nowrap tabular-nums ${
                            inSh ? "bg-amber-50 text-amber-900 font-semibold" : "text-slate-600"
                          }`}
                        >
                          {course.sh.bd || "-"}
                        </td>
                        <td
                          className={`px-2.5 py-2.5 ${
                            isOto ? "border-r border-slate-100 " : ""
                          }text-center text-xs whitespace-nowrap tabular-nums ${
                            inSh ? "bg-amber-50 text-amber-900 font-semibold" : "text-slate-600"
                          }`}
                        >
                          {course.sh.kt || "-"}
                        </td>

                        {isOto && (
                          <>
                            <td
                              className={`px-2.5 py-2.5 border-r border-slate-100 text-center text-xs whitespace-nowrap tabular-nums ${
                                inCb
                                  ? "bg-orange-50 text-orange-900 font-semibold"
                                  : "text-slate-500"
                              }`}
                            >
                              {course.cb?.bd || "-"}
                            </td>
                            <td
                              className={`px-2.5 py-2.5 border-r border-slate-100 text-center text-xs whitespace-nowrap tabular-nums ${
                                inCb
                                  ? "bg-orange-50 text-orange-900 font-semibold"
                                  : "text-slate-500"
                              }`}
                            >
                              {course.cb?.kt || "-"}
                            </td>

                            <td
                              className={`px-2.5 py-2.5 border-r border-slate-100 text-center text-xs whitespace-nowrap tabular-nums ${
                                inDat
                                  ? "bg-blue-50 text-blue-900 font-semibold"
                                  : "text-slate-500"
                              }`}
                            >
                              {course.dat?.bd || "-"}
                            </td>
                            <td
                              className={`px-2.5 py-2.5 text-center text-xs whitespace-nowrap tabular-nums ${
                                inDat
                                  ? "bg-blue-50 text-blue-900 font-semibold"
                                  : "text-slate-500"
                              }`}
                            >
                              {course.dat?.kt || "-"}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>

      <EditCourseModal
        course={editingCourse}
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
        courses={groupedCourses.flatMap((g) => g.items)}
        canManageBaseCode
        onClose={() => setShareModalOpen(false)}
      />
    </div>
  );
}

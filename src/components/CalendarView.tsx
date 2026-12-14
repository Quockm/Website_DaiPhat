"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Maximize,
  Minimize,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import Link from "next/link";

type Course = {
  id: string;
  name: string;
  hangXe?: string;
  xe: number;
  hv: number;
  khaiGiang: string;
  beGiang: string;
  satHach: string;
  totNghiep?: string;
  status: string;
  type: string;
  trungTam?: string;
  lt: { bd: string; kt: string };
  sh: { bd: string; kt: string };
  cb?: { bd: string; kt: string };
  dat?: { bd: string; kt: string };
};

type CapacitySummary = {
  dpOto: number;
  ttOto: number;
  dpMoto: number;
  ttMoto: number;
};

const CALENDAR_ZOOM_KEY = "daiphat_calendar_zoom_v2";
const CALENDAR_FIT_KEY = "daiphat_calendar_fit";
const CALENDAR_ZOOM_DEFAULT = 1;
const CALENDAR_ZOOM_MIN = 0.6;
const CALENDAR_ZOOM_MAX = 1.5;
const CALENDAR_ZOOM_STEP = 0.1;

type CalendarEventItem = {
  course?: Course;
  schedule?: any;
  phase: string;
  color: string;
  statusText?: string;
  sortOrder: number;
};

function isTienThanhCenter(trungTam?: string): boolean {
  return (trungTam || "").toLowerCase().includes("tiến thành");
}

function getCenterDisplayName(trungTam?: string): "Tiến Thành" | "Đại Phát" {
  return isTienThanhCenter(trungTam) ? "Tiến Thành" : "Đại Phát";
}

function parseServerTodayIso(iso?: string): [number, number, number] {
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split("-").map(Number);
    return [y, m - 1, d];
  }
  const now = new Date();
  return [now.getFullYear(), now.getMonth(), now.getDate()];
}

export default function CalendarView({
  initialCourses,
  initialSchedules = [],
  initialDats = [],
  initialPracticeDays = [],
  selectedCenter = "Tất cả",
  initialTodayIso,
  capacitySummary,
}: {
  initialCourses: Course[];
  initialSchedules?: any[];
  initialDats?: any[];
  initialPracticeDays?: any[];
  selectedCenter?: string;
  initialTodayIso?: string;
  capacitySummary?: CapacitySummary;
}) {
  const [todayYear, todayMonth, todayDay] = parseServerTodayIso(initialTodayIso);
  const [viewDate, setViewDate] = useState(
    () => new Date(todayYear, todayMonth, 1)
  );
  const [centerFilter, setCenterFilter] = useState<string>(selectedCenter);
  const [selectedEvent, setSelectedEvent] = useState<{
    course?: Course;
    schedule?: any;
    phase: string;
  } | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number>(CALENDAR_ZOOM_DEFAULT);
  // Chế độ "Vừa màn hình": tự tính chiều cao ô để cả tháng hiển thị trọn 1 màn hình, giữ nguyên chiều ngang
  const [fitMode, setFitMode] = useState<boolean>(true);
  const [fitCellHeight, setFitCellHeight] = useState<number | null>(null);
  const gridWrapRef = useRef<HTMLDivElement>(null);
  const weekHeaderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const savedFit = localStorage.getItem(CALENDAR_FIT_KEY);
      if (savedFit === "0") setFitMode(false);
    } catch {
      // ignore
    }
  }, []);

  const toggleFitMode = () => {
    setFitMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CALENDAR_FIT_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    try {
      const saved = parseFloat(localStorage.getItem(CALENDAR_ZOOM_KEY) || "");
      if (!isNaN(saved) && saved >= CALENDAR_ZOOM_MIN && saved <= CALENDAR_ZOOM_MAX) {
        setZoom(saved);
      }
    } catch {
      // ignore
    }
  }, []);

  const applyZoom = (next: number) => {
    const clamped = Math.round(
      Math.min(CALENDAR_ZOOM_MAX, Math.max(CALENDAR_ZOOM_MIN, next)) * 10
    ) / 10;
    setZoom(clamped);
    try {
      localStorage.setItem(CALENDAR_ZOOM_KEY, String(clamped));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    setCenterFilter(selectedCenter);
  }, [selectedCenter]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const handleSelectCenter = (nextCenter: "Tất cả" | "Đại Phát" | "Tiến Thành") => {
    setCenterFilter(nextCenter);
    if (typeof window !== "undefined") {
      const nextUrl =
        nextCenter === "Tất cả"
          ? "/calendar"
          : `/calendar?center=${encodeURIComponent(nextCenter)}`;
      window.history.replaceState(null, "", nextUrl);
    }
  };

  const currentMonth = viewDate.getMonth();
  const currentYear = viewDate.getFullYear();

  const handlePrevMonth = () =>
    setViewDate(new Date(currentYear, currentMonth - 1, 1));
  const handleNextMonth = () =>
    setViewDate(new Date(currentYear, currentMonth + 1, 1));
  const handleToday = () =>
    setViewDate(new Date(todayYear, todayMonth, 1));

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen().catch((err) => {
        console.error(`Error attempting to enable fullscreen: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  const visibleCourses = useMemo(() => {
    if (centerFilter === "Tất cả") return initialCourses;
    return initialCourses.filter(
      (c) => getCenterDisplayName(c.trungTam) === centerFilter
    );
  }, [initialCourses, centerFilter]);

  const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

  const parseDate = (dateStr: string | undefined) => {
    if (!dateStr || dateStr === "-") return null;
    const normalized = dateStr.replace(/-/g, "/");
    const parts = normalized.split("/");

    if (parts.length === 3) {
      if (parts[0].length === 4) {
        return new Date(
          parseInt(parts[0], 10),
          parseInt(parts[1], 10) - 1,
          parseInt(parts[2], 10)
        );
      }
      return new Date(
        parseInt(parts[2], 10),
        parseInt(parts[1], 10) - 1,
        parseInt(parts[0], 10)
      );
    }

    const d = new Date(dateStr);
    if (!Number.isNaN(d.getTime())) return d;
    return null;
  };

  const getEventsForDay = (day: number): CalendarEventItem[] => {
    const currentLoopDate = new Date(currentYear, currentMonth, day).getTime();
    const events: CalendarEventItem[] = [];

    // 1. Lịch thi / tập xe / kiểm tra xe độc lập
    initialSchedules.forEach((sc) => {
      const examTime = parseDate(sc.exam_date)?.getTime();
      if (examTime === currentLoopDate) {
        if (sc.type === "KT_XE") {
          events.push({
            schedule: sc,
            phase: sc.title || "Lịch Kiểm Tra Xe",
            color:
              "bg-amber-500 text-white border-amber-600 shadow-xs",
            statusText: sc.location
              ? `KT XE • ${sc.location}`
              : "KIỂM TRA XE",
            sortOrder: 0,
          });
        } else if (sc.type === "TAP_XE") {
          events.push({
            schedule: sc,
            phase: sc.title || "Lịch Tập Xe",
            color:
              "bg-cyan-600 text-white border-cyan-700 shadow-xs",
            statusText: sc.location ? `TẬP XE • ${sc.location}` : "TẬP XE",
            sortOrder: 0,
          });
        } else {
          const isTN = sc.type === "TN";
          const yard = String(sc.location || "").trim();
          events.push({
            schedule: sc,
            phase:
              sc.title || (isTN ? "Kỳ thi Tốt Nghiệp" : "Kỳ thi Sát Hạch"),
            color: isTN
              ? "bg-indigo-600 text-white border-indigo-700 shadow-xs"
              : "bg-rose-600 text-white border-rose-700 shadow-xs",
            statusText: isTN
              ? yard
                ? `TN • ${yard}`
                : "LỊCH THI TN"
              : yard
                ? `Sân: ${yard}`
                : "LỊCH THI SH",
            sortOrder: 0,
          });
        }
      }
    });

    // 2. Bàn giao DAT
    initialDats.forEach((dat) => {
      const datTime = parseDate(dat.NgayNhan)?.getTime();
      if (datTime === currentLoopDate) {
        events.push({
          schedule: {
            id: `dat-${dat.Id}`,
            type: "DAT",
            title: `Bàn giao DAT (${dat.SoLuong})`,
          },
          phase: `Bàn giao DAT (${dat.SoLuong})`,
          color: "bg-teal-600 text-white border-teal-700 shadow-xs",
          statusText: dat.NguoiNhan ? `Giao: ${dat.NguoiNhan}` : "Nhận DAT",
          sortOrder: 0,
        });
      }
    });

    // 3. Lịch tập xe sân sát hạch
    initialPracticeDays.forEach((pd) => {
      const pdTime = parseDate(pd.practice_date)?.getTime();
      if (pdTime === currentLoopDate) {
        events.push({
          schedule: {
            id: `practice-${pd.id}`,
            type: "TẬP XE",
            title: `Tập xe — ${pd.ten_san}`,
            location: pd.dia_diem || pd.ten_san,
          },
          phase: `Tập xe — ${pd.ten_san}`,
          color: "bg-cyan-600 text-white border-cyan-700 shadow-xs",
          statusText: `${pd.start_hour}H-${pd.end_hour}H`,
          sortOrder: 0,
        });
      }
    });

    // 4. Các mốc tiến độ khóa học: chỉ giữ KG, BG, Tốt nghiệp và chạy DAT (phân tách [ĐP] vs [TT])
    visibleCourses.forEach((course) => {
      const kg = parseDate(course.khaiGiang)?.getTime();
      const bg = parseDate(course.beGiang)?.getTime();
      const tn = parseDate(course.totNghiep)?.getTime();

      const isMoto =
        course.type === "MOTO" ||
        course.hangXe === "A1" ||
        course.hangXe === "A";

      const dayPhases: { text: string; type: string }[] = [];

      if (kg === currentLoopDate) {
        dayPhases.push({ text: "Khai giảng", type: "kg" });
      }

      if (bg === currentLoopDate) {
        dayPhases.push({ text: "Bế giảng", type: "bg" });
      }

      if (tn === currentLoopDate) {
        dayPhases.push({ text: "Tốt nghiệp", type: "tn" });
      }

      if (!isMoto) {
        const datBd = parseDate(course.dat?.bd)?.getTime();
        const datKt = parseDate(course.dat?.kt)?.getTime();

        if (datBd === currentLoopDate)
          dayPhases.push({ text: "BĐ Chạy DAT", type: "dat" });
        if (datKt === currentLoopDate)
          dayPhases.push({ text: "KT Chạy DAT", type: "dat" });
      }

      if (dayPhases.length > 0) {
        let phaseNames = dayPhases.map((p) => p.text);
        const types = dayPhases.map((p) => p.type);

        let statusText = "";
        const milestones = ["kg", "bg", "tn"];
        for (const ms of milestones) {
          if (types.includes(ms)) {
            if (ms === "kg") statusText = "Khai giảng";
            if (ms === "bg") statusText = "Bế giảng";
            if (ms === "tn") statusText = "Tốt nghiệp";
            break;
          }
        }

        if (types.length > 1) {
          const milestoneTexts = ["Khai giảng", "Bế giảng", "Tốt nghiệp"];
          const nonMilestones = phaseNames.filter(
            (name) => !milestoneTexts.includes(name)
          );
          if (nonMilestones.length > 0) {
            phaseNames = nonMilestones;
          }
        }

        const combinedText = phaseNames.join(" + ");
        const isTT = isTienThanhCenter(course.trungTam);
        const centerStripe = isTT
          ? "border-l-[5px] xl:border-l-[6px] border-l-orange-500 ring-1 ring-orange-300/80"
          : "border-l-[5px] xl:border-l-[6px] border-l-blue-600 ring-1 ring-blue-200/80";

        let phaseSurface = "bg-slate-100 text-slate-800 border-slate-300";
        if (types.includes("tn"))
          phaseSurface =
            "bg-indigo-50 text-indigo-950 border-indigo-200";
        else if (types.includes("dat"))
          phaseSurface =
            "bg-purple-50 text-purple-950 border-purple-200";
        else if (types.includes("kg"))
          phaseSurface = "bg-emerald-50 text-emerald-950 border-emerald-200";
        else if (types.includes("bg"))
          phaseSurface =
            "bg-slate-100 text-slate-700 border-slate-300";

        events.push({
          course,
          phase: combinedText,
          color: `${phaseSurface} ${centerStripe}`,
          statusText,
          sortOrder: isTT ? 2 : 1,
        });
      }
    });

    events.sort((a, b) => a.sortOrder - b.sortOrder);
    return events;
  };

  const daysOfWeek = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const rowCount = Math.ceil((firstDayOfMonth + daysInMonth) / 7);

  useEffect(() => {
    if (!fitMode) {
      setFitCellHeight(null);
      return;
    }
    const getScrollParent = (node: HTMLElement): HTMLElement | null => {
      let p = node.parentElement;
      while (p) {
        const oy = getComputedStyle(p).overflowY;
        if (oy === "auto" || oy === "scroll") return p;
        p = p.parentElement;
      }
      return null;
    };
    const compute = () => {
      const el = gridWrapRef.current;
      if (!el) return;
      const sp = getScrollParent(el);
      const elTop = el.getBoundingClientRect().top;
      const spTop = sp ? sp.getBoundingClientRect().top : 0;
      const scrollTop = sp ? sp.scrollTop : window.scrollY;
      const offsetInSp = elTop - spTop + scrollTop;
      const viewportH = sp ? sp.clientHeight : window.innerHeight;
      const padBottom = sp ? parseFloat(getComputedStyle(sp).paddingBottom) || 0 : 0;
      const headerH = weekHeaderRef.current?.getBoundingClientRect().height || 32;
      const available = viewportH - offsetInSp - padBottom - 6;
      const cell = Math.floor((available - headerH - rowCount) / rowCount);
      setFitCellHeight(Math.max(64, cell));
    };
    const raf = requestAnimationFrame(compute);
    window.addEventListener("resize", compute);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", compute);
    };
  }, [fitMode, rowCount, isFullscreen, currentMonth, currentYear]);

  const useFitSizing = fitMode && fitCellHeight !== null;
  const cellStyle: React.CSSProperties | undefined = useFitSizing
    ? { height: fitCellHeight as number }
    : undefined;
  const cellMinHeightClass = useFitSizing
    ? ""
    : isFullscreen
      ? "min-h-[9.5rem] xl:min-h-[11rem] 2xl:min-h-[13.5rem]"
      : "min-h-[4rem] md:min-h-[6rem] xl:min-h-[7.5rem] 2xl:min-h-[9.5rem]";
  const gridCells: React.ReactElement[] = [];

  for (let i = 0; i < firstDayOfMonth; i++) {
    gridCells.push(
      <div
        key={`empty-${i}`}
        style={cellStyle}
        className={`${cellMinHeightClass} min-w-0 overflow-hidden bg-slate-50/70 border border-slate-200`}
      />
    );
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const isToday =
      todayDay === d &&
      todayMonth === currentMonth &&
      todayYear === currentYear;
    const events = getEventsForDay(d);

    gridCells.push(
      <div
        key={`day-${d}`}
        style={cellStyle}
        className={`${cellMinHeightClass} min-w-0 overflow-hidden border p-1 md:p-1.5 xl:p-2 2xl:p-2.5 flex flex-col relative ${
          isToday
            ? "bg-rose-50/45 border-rose-500 shadow-[inset_0_0_8px_rgba(244,63,94,0.14)]"
            : "bg-white border-slate-200"
        }`}
      >
        <div
          className={`text-right text-xs xl:text-sm 2xl:text-base font-extrabold px-0.5 ${
            isToday
              ? "text-rose-600 flex items-center justify-between gap-1"
              : "text-slate-700"
          }`}
        >
          {isToday && (
            <span className="hidden md:inline text-[9.5px] xl:text-[11px] 2xl:text-xs uppercase tracking-wider text-rose-700 font-extrabold bg-rose-100 px-1.5 py-0.5 rounded border border-rose-200">
              Hôm nay
            </span>
          )}
          <span
            className={
              isToday
                ? "bg-rose-600 text-white rounded-full w-5 h-5 xl:w-6 xl:h-6 2xl:w-7 2xl:h-7 inline-flex items-center justify-center text-[11px] xl:text-xs 2xl:text-sm shadow-xs ml-auto tabular-nums"
                : "tabular-nums"
            }
          >
            {d}
          </span>
        </div>

        <div
          className={`flex flex-col gap-1 xl:gap-1.5 mt-1 min-w-0 ${
            useFitSizing
              ? "flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin] pr-0.5"
              : ""
          }`}
          style={useFitSizing ? { zoom } : undefined}
        >
          {events.map((evt, idx) => {
            const centerName = evt.course
              ? getCenterDisplayName(evt.course.trungTam)
              : "";
            const isTT = evt.course
              ? isTienThanhCenter(evt.course.trungTam)
              : false;
            const centerShort = isTT ? "TT" : "ĐP";

            const title = evt.course
              ? `[${centerName}] ${evt.course.hangXe || evt.course.type} ${evt.course.id}${evt.phase ? ` — ${evt.phase}` : ""}${evt.statusText ? ` — ${evt.statusText}` : ""}`
              : `${evt.schedule?.title || evt.phase}${evt.statusText ? ` — ${evt.statusText}` : ""}`;
            const name = evt.course
              ? evt.course.id
              : evt.schedule?.title || evt.phase;
            const isMilestoneOnly = [
              "Khai giảng",
              "Bế giảng",
              "Sát hạch",
              "Tốt nghiệp",
            ].includes(evt.phase);

            return (
              <div
                key={
                  evt.schedule
                    ? `sched-${evt.schedule.id}-${idx}`
                    : `${evt.course?.id}-${evt.phase}-${idx}`
                }
                onClick={() => {
                  if (evt.course || evt.schedule) {
                    setSelectedEvent({
                      course: evt.course,
                      schedule: evt.schedule,
                      phase: evt.phase,
                    });
                  }
                }}
                className={`min-w-0 overflow-hidden px-1.5 py-1 md:px-2 md:py-1.5 xl:px-2.5 xl:py-1.5 2xl:px-3 2xl:py-2 rounded-md border ${
                  evt.course || evt.schedule ? "cursor-pointer hover:brightness-98" : "cursor-default"
                } ${evt.color}`}
                title={title}
              >
                {/* Mobile chip: chỉ còn chấm màu trung tâm (viền trái đã phân biệt ĐP/TT) để dành chỗ cho tên khóa */}
                <div className="flex md:hidden items-center gap-1 min-w-0">
                  {evt.course && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isTT ? "bg-orange-500" : "bg-blue-600"
                      }`}
                      aria-label={centerShort}
                    />
                  )}
                  <span
                    className={`truncate font-bold text-[10.5px] leading-4 min-w-0 flex-1 ${
                      evt.schedule ? "text-white" : "text-slate-900"
                    }`}
                  >
                    {name}
                  </span>
                </div>

                {/* Desktop chip: Dòng 1 = tên khóa (toàn bộ chiều rộng), Dòng 2 = nhãn nhỏ ĐP/TT + hạng + mốc */}
                <div className="hidden md:flex flex-col gap-0.5 min-w-0">
                  <span
                    className={`font-extrabold text-[11px] md:text-xs xl:text-[13px] 2xl:text-[15px] leading-snug truncate min-w-0 ${
                      evt.schedule ? "text-white" : "text-slate-900"
                    }`}
                  >
                    {name}
                  </span>
                  <div className="flex items-center gap-1 min-w-0 text-[10px] xl:text-[11px] 2xl:text-xs leading-none">
                    {evt.course && (
                      <span
                        className={`px-1 py-[2px] rounded-[3px] text-[9px] xl:text-[10px] font-black shrink-0 text-white ${
                          isTT ? "bg-orange-500" : "bg-blue-600"
                        }`}
                      >
                        {centerShort}
                      </span>
                    )}
                    {evt.course && (
                      <span className="font-extrabold text-slate-700 uppercase shrink-0">
                        {evt.course.hangXe || evt.course.type}
                      </span>
                    )}
                    {evt.schedule && (
                      <span className="bg-white/20 text-white px-1 py-[2px] rounded-[3px] text-[9px] xl:text-[10px] font-black uppercase shrink-0 border border-white/30">
                        {evt.schedule.type}
                      </span>
                    )}
                    {evt.course && evt.statusText && (
                      <span className="font-semibold text-slate-600 truncate min-w-0">
                        • {evt.statusText}
                      </span>
                    )}
                  </div>
                  {!isMilestoneOnly && evt.phase && !evt.schedule && (
                    <span className="text-[10.5px] md:text-[11px] xl:text-xs 2xl:text-[13.5px] leading-snug font-semibold truncate text-slate-800">
                      {evt.phase}
                    </span>
                  )}
                  {evt.schedule && evt.statusText && (
                    <span className="text-[10.5px] md:text-[11px] xl:text-xs 2xl:text-[13.5px] leading-snug font-semibold text-white/95 break-words">
                      {evt.statusText}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const totalCells = gridCells.length;
  const cellsToAdd = (7 - (totalCells % 7)) % 7;
  for (let i = 0; i < cellsToAdd; i++) {
    gridCells.push(
      <div
        key={`empty-end-${i}`}
        style={cellStyle}
        className={`${cellMinHeightClass} min-w-0 overflow-hidden bg-slate-50/70 border border-slate-200`}
      />
    );
  }

  const dpCap = capacitySummary?.dpOto ?? 0;
  const ttCap = capacitySummary?.ttOto ?? 0;

  return (
    <div
      ref={containerRef}
      className={`space-y-2.5 ${
        isFullscreen ? "p-4 bg-slate-50 h-screen overflow-y-auto" : ""
      }`}
    >
      {/* Thanh điều khiển gọn: Bộ lọc 2 Trung tâm + Lưu lượng nhanh + Điều hướng tháng */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-3 sm:p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex bg-slate-100 p-1 rounded-xl gap-1 border border-slate-200/80">
            <button
              type="button"
              onClick={() => handleSelectCenter("Tất cả")}
              className={`px-3 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                centerFilter === "Tất cả"
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Cả 2 Trung tâm
            </button>
            <button
              type="button"
              onClick={() => handleSelectCenter("Đại Phát")}
              className={`px-3 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                centerFilter === "Đại Phát"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-slate-700 hover:bg-white"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  centerFilter === "Đại Phát" ? "bg-white" : "bg-blue-600"
                }`}
              />
              Đại Phát
            </button>
            <button
              type="button"
              onClick={() => handleSelectCenter("Tiến Thành")}
              className={`px-3 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                centerFilter === "Tiến Thành"
                  ? "bg-orange-500 text-white shadow-xs"
                  : "text-slate-700 hover:bg-white"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  centerFilter === "Tiến Thành" ? "bg-white" : "bg-orange-500"
                }`}
              />
              Tiến Thành
            </button>
          </div>

          {capacitySummary && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] xl:text-xs tabular-nums">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 font-bold">
                <span className="px-1.5 py-0.2 rounded bg-blue-600 text-white text-[10px] font-black">
                  ĐP
                </span>
                Ô tô: {dpCap}/1.000
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-50 border border-orange-200 text-orange-950 font-bold">
                <span className="px-1.5 py-0.2 rounded bg-orange-500 text-white text-[10px] font-black">
                  TT
                </span>
                Ô tô: {ttCap}/1.000
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center justify-between sm:justify-center gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200 flex-1 sm:flex-none">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="px-2.5 py-1 rounded-md hover:bg-white text-slate-600 font-bold transition-colors cursor-pointer"
              aria-label="Tháng trước"
            >
              &larr;
            </button>
            <div
              className="relative flex items-center justify-center w-32 sm:w-36 h-8 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
              onClick={(e) => {
                const input = e.currentTarget.querySelector("input");
                if (input && typeof input.showPicker === "function") {
                  try {
                    input.showPicker();
                  } catch {
                    // ignore
                  }
                }
              }}
            >
              <span className="pointer-events-none font-extrabold text-slate-900 text-xs sm:text-sm whitespace-nowrap">
                Tháng {currentMonth + 1}/{currentYear}
              </span>
              <input
                type="month"
                className="absolute w-0 h-0 opacity-0 overflow-hidden"
                value={`${currentYear}-${String(currentMonth + 1).padStart(2, "0")}`}
                onChange={(e) => {
                  if (e.target.value) {
                    const [year, month] = e.target.value.split("-");
                    setViewDate(
                      new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1)
                    );
                  }
                }}
              />
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              className="px-2.5 py-1 rounded-md hover:bg-white text-slate-600 font-bold transition-colors cursor-pointer"
              aria-label="Tháng sau"
            >
              &rarr;
            </button>
            <button
              type="button"
              onClick={handleToday}
              className="hidden sm:block px-2.5 py-1 rounded-md bg-white hover:bg-indigo-50 text-indigo-600 font-bold transition-colors text-xs border border-indigo-100 ml-0.5 cursor-pointer whitespace-nowrap"
            >
              Hôm nay
            </button>
          </div>

          <button
            type="button"
            onClick={toggleFitMode}
            className={`h-9 px-2.5 rounded-lg border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
              fitMode
                ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
            title="Tự co giãn chiều cao ô để xem trọn tháng trên 1 màn hình"
          >
            Vừa màn hình
          </button>

          <div className="flex items-center gap-0.5 bg-slate-50 p-1 rounded-lg border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => applyZoom(zoom - CALENDAR_ZOOM_STEP)}
              disabled={zoom <= CALENDAR_ZOOM_MIN}
              className="p-1.5 rounded-md hover:bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title={fitMode ? "Thu nhỏ chữ trong ô" : "Thu nhỏ lịch"}
              aria-label="Thu nhỏ lịch"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => applyZoom(CALENDAR_ZOOM_DEFAULT)}
              className="min-w-[3.25rem] px-1.5 py-1 rounded-md hover:bg-white text-xs font-extrabold text-slate-700 tabular-nums cursor-pointer"
              title="Đặt lại cỡ mặc định"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => applyZoom(zoom + CALENDAR_ZOOM_STEP)}
              disabled={zoom >= CALENDAR_ZOOM_MAX}
              className="p-1.5 rounded-md hover:bg-white text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title={fitMode ? "Phóng to chữ trong ô" : "Phóng to lịch"}
              aria-label="Phóng to lịch"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 bg-white rounded-lg border border-slate-200 shadow-2xs hover:bg-slate-50 text-slate-700 transition-colors shrink-0 cursor-pointer"
            title="Toàn màn hình"
          >
            {isFullscreen ? (
              <Minimize className="h-4 w-4" />
            ) : (
              <Maximize className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Thanh chú thích 2 Trung tâm & màu giai đoạn đặt gọn ngay trên lưới lịch */}
      <div className="bg-white px-3.5 py-2.5 rounded-xl shadow-2xs border border-slate-200 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[11px] xl:text-xs 2xl:text-[13px]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-bold text-slate-700">Phân biệt Trung tâm:</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 border-l-[5px] border-l-blue-600 font-extrabold text-blue-950 shadow-2xs">
            <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-black">
              ĐP
            </span>
            ĐẠI PHÁT
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-orange-50 border border-orange-200 border-l-[5px] border-l-orange-500 font-extrabold text-orange-950 shadow-2xs">
            <span className="px-1.5 py-0.5 rounded bg-orange-500 text-white text-[10px] font-black">
              TT
            </span>
            TIẾN THÀNH
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-slate-700 font-semibold">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-emerald-100 border border-emerald-300" />
            Khai giảng
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-purple-100 border border-purple-300" />
            DAT
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-slate-200 border border-slate-400" />
            Bế giảng
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-amber-500" />
            Kiểm tra xe
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-indigo-600" />
            Thi TN
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-rose-600" />
            Thi SH
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-cyan-600" />
            Tập xe
          </span>
        </div>
      </div>

      {/* Lưới lịch tháng */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        <div ref={gridWrapRef} className="w-full min-w-0" style={fitMode ? undefined : { zoom }}>
          <div ref={weekHeaderRef} className="grid grid-cols-7 bg-slate-50 border-b border-slate-200">
            {daysOfWeek.map((day, i) => (
              <div
                key={day}
                className={`py-1.5 xl:py-2.5 2xl:py-3 text-center text-[11px] xl:text-xs 2xl:text-sm font-extrabold uppercase tracking-wider ${
                  i === 0 || i === 6
                    ? "text-indigo-600 bg-indigo-50/50"
                    : "text-slate-600"
                }`}
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 w-full min-w-0 bg-slate-200 gap-px">
            {gridCells}
          </div>
        </div>
      </div>

      {/* Modal chi tiết sự kiện */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <CalendarDays className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-slate-800 truncate">
                  Chi tiết sự kiện
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 bg-white space-y-3.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                {selectedEvent.course && (
                  <span
                    className={`px-2.5 py-0.5 rounded font-black text-xs whitespace-nowrap ${
                      isTienThanhCenter(selectedEvent.course.trungTam)
                        ? "bg-orange-500 text-white"
                        : "bg-blue-600 text-white"
                    }`}
                  >
                    {isTienThanhCenter(selectedEvent.course.trungTam)
                      ? "TT • Tiến Thành"
                      : "ĐP • Đại Phát"}
                  </span>
                )}
                <span
                  className={`px-2.5 py-0.5 rounded font-bold text-xs border whitespace-nowrap ${
                    selectedEvent.course
                      ? "bg-indigo-50 text-indigo-800 border-indigo-200"
                      : "bg-rose-100 text-rose-800 border-rose-200"
                  }`}
                >
                  {selectedEvent.course
                    ? selectedEvent.course.hangXe || selectedEvent.course.type
                    : selectedEvent.schedule?.type || "LỊCH"}
                </span>
                <h4 className="text-base font-extrabold text-slate-800 min-w-0 break-words">
                  {selectedEvent.course
                    ? selectedEvent.course.name || selectedEvent.course.id
                    : selectedEvent.schedule?.title}
                </h4>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 text-sm">
                <div className="flex justify-between items-center gap-2 border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">
                    Sự kiện trên lịch:
                  </span>
                  <span className="font-bold text-slate-800 text-right">
                    {selectedEvent.phase}
                  </span>
                </div>

                {selectedEvent.course && (
                  <>
                    <div className="flex justify-between items-center gap-2 border-b border-slate-200 pb-2">
                      <span className="text-slate-500 font-medium">
                        Mã khóa:
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {selectedEvent.course.id}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2 border-b border-slate-200 pb-2">
                      <span className="text-slate-500 font-medium">
                        Trạng thái:
                      </span>
                      <span className="font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100 whitespace-nowrap text-xs">
                        {selectedEvent.course.status}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500 font-medium">
                        Số lượng Học viên:
                      </span>
                      <span className="font-bold text-slate-800 whitespace-nowrap">
                        {selectedEvent.course.hv} học viên
                      </span>
                    </div>
                    {selectedEvent.course.type === "OTO" && (
                      <div className="flex justify-between items-center gap-2 pt-2 border-t border-slate-200">
                        <span className="text-slate-500 font-medium">
                          Số lượng Xe phân bổ:
                        </span>
                        <span className="font-bold text-slate-800 whitespace-nowrap">
                          {selectedEvent.course.xe} xe
                        </span>
                      </div>
                    )}
                  </>
                )}

                {selectedEvent.schedule && !selectedEvent.course && (
                  <>
                    <div className="flex justify-between items-center gap-2 border-b border-slate-200 pb-2">
                      <span className="text-slate-500 font-medium">
                        Sân Thi:
                      </span>
                      <span className="font-bold text-indigo-700 text-right">
                        {selectedEvent.schedule.location || "Chưa cập nhật"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2 border-b border-slate-200 pb-2">
                      <span className="text-slate-500 font-medium">
                        Số lượng HV dự kiến:
                      </span>
                      <span className="font-bold text-slate-800 whitespace-nowrap">
                        {selectedEvent.schedule.student_count
                          ? `${selectedEvent.schedule.student_count} học viên`
                          : "Chưa cập nhật"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500 font-medium">
                        Loại lịch:
                      </span>
                      <span className="font-bold text-slate-800 text-right">
                        {selectedEvent.schedule.type === "DAT"
                          ? "Bàn giao DAT"
                          : selectedEvent.schedule.type === "TẬP XE" ||
                              selectedEvent.schedule.type === "TAP_XE"
                            ? "Lịch tập xe"
                            : selectedEvent.schedule.type === "KT_XE"
                              ? "Lịch kiểm tra xe"
                              : "Lịch Thi"}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-end gap-2">
              {selectedEvent.course && (
                <Link
                  href={`/courses/${encodeURIComponent(selectedEvent.course.id)}`}
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg inline-flex items-center gap-1 transition-colors"
                >
                  <span>Xem khóa học</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="px-4 py-1.5 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-lg transition-colors border border-slate-200 cursor-pointer"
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

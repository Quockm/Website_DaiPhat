import { Card } from "@/components/ui/card";
import {
  Users,
  Car,
  GraduationCap,
  Briefcase,
  ArrowUpRight,
  UserPlus,
  KeyRound,
  Plus,
  CheckCircle2,
} from "lucide-react";
import DashboardTable from "@/components/DashboardTable";
import { getCourses, getCurrentCapacity, getDashboardStats } from "@/actions/courses";
import Link from "next/link";

export const dynamic = "force-dynamic";

function isTienThanhCenter(trungTam?: string): boolean {
  return (trungTam || "").toLowerCase().includes("tiến thành");
}

function summarizeCourses(courses: Awaited<ReturnType<typeof getCourses>>) {
  const startedCourses = courses.filter(
    (c) =>
      c.status !== "Đã bế giảng" &&
      c.status !== "Đã sát hạch" &&
      c.status !== "Hoàn thành" &&
      c.status !== "Đang tuyển sinh" &&
      c.status !== "Chưa khai giảng" &&
      c.status !== "Lên kế hoạch" &&
      c.status !== "Chờ duyệt"
  );
  const upcomingCourses = courses.filter(
    (c) => c.status === "Đang tuyển sinh" || c.status === "Chưa khai giảng"
  );
  const startedOtoCoursesCount = startedCourses.filter(
    (c) => c.type?.toUpperCase() === "OTO"
  ).length;
  const totalStudents = courses.reduce(
    (sum, c) => sum + (Number(c.soHocVienDaNhap) || 0),
    0
  );
  return {
    startedCount: startedCourses.length,
    upcomingCount: upcomingCourses.length,
    startedOtoCoursesCount,
    totalStudents,
  };
}

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ center?: string }>;
}) {
  const params = await searchParams;
  const selectedCenter =
    params.center === "Đại Phát"
      ? "Đại Phát"
      : params.center === "Tiến Thành"
        ? "Tiến Thành"
        : "Tất cả";

  const todayIso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date());

  const [allCourses, dpCapacity, ttCapacity, dpStats, ttStats] = await Promise.all([
    getCourses(),
    getCurrentCapacity("Đại Phát"),
    getCurrentCapacity("Tiến Thành"),
    getDashboardStats("Đại Phát"),
    getDashboardStats("Tiến Thành"),
  ]);

  const dpCourses = allCourses.filter((c) => !isTienThanhCenter(c.trungTam));
  const ttCourses = allCourses.filter((c) => isTienThanhCenter(c.trungTam));

  const dpCourseSummary = summarizeCourses(dpCourses);
  const ttCourseSummary = summarizeCourses(ttCourses);

  const isAll = selectedCenter === "Tất cả";
  const activeCourses =
    selectedCenter === "Đại Phát"
      ? dpCourses
      : selectedCenter === "Tiến Thành"
        ? ttCourses
        : allCourses;

  const activeSummary =
    selectedCenter === "Đại Phát"
      ? dpCourseSummary
      : selectedCenter === "Tiến Thành"
        ? ttCourseSummary
        : {
            startedCount: dpCourseSummary.startedCount + ttCourseSummary.startedCount,
            upcomingCount: dpCourseSummary.upcomingCount + ttCourseSummary.upcomingCount,
            startedOtoCoursesCount:
              dpCourseSummary.startedOtoCoursesCount + ttCourseSummary.startedOtoCoursesCount,
            totalStudents: dpCourseSummary.totalStudents + ttCourseSummary.totalStudents,
          };

  const activeStats =
    selectedCenter === "Đại Phát"
      ? dpStats
      : selectedCenter === "Tiến Thành"
        ? ttStats
        : {
            totalCars: dpStats.totalCars + ttStats.totalCars,
            totalTeachers: dpStats.totalTeachers + ttStats.totalTeachers,
            otoTotalCars: dpStats.otoTotalCars + ttStats.otoTotalCars,
            motoTotalCars: dpStats.motoTotalCars + ttStats.motoTotalCars,
            otoAllocatedCars: dpStats.otoAllocatedCars + ttStats.otoAllocatedCars,
            motoAllocatedCars: dpStats.motoAllocatedCars + ttStats.motoAllocatedCars,
            otoTotalTeachers: dpStats.otoTotalTeachers + ttStats.otoTotalTeachers,
            motoTotalTeachers: dpStats.motoTotalTeachers + ttStats.motoTotalTeachers,
            otoAllocatedTeachers: dpStats.otoAllocatedTeachers + ttStats.otoAllocatedTeachers,
            motoAllocatedTeachers:
              dpStats.motoAllocatedTeachers + ttStats.motoAllocatedTeachers,
          };

  const otoFreeCars = Math.max(0, activeStats.otoTotalCars - activeStats.otoAllocatedCars);
  const motoFreeCars = Math.max(0, activeStats.motoTotalCars - activeStats.motoAllocatedCars);
  const otoCarPct =
    activeStats.otoTotalCars > 0
      ? Math.min(100, Math.round((activeStats.otoAllocatedCars / activeStats.otoTotalCars) * 100))
      : 0;
  const motoCarPct =
    activeStats.motoTotalCars > 0
      ? Math.min(100, Math.round((activeStats.motoAllocatedCars / activeStats.motoTotalCars) * 100))
      : 0;

  const otoFreeTeachers = Math.max(
    0,
    activeStats.otoTotalTeachers - activeStats.otoAllocatedTeachers
  );
  const motoFreeTeachers = Math.max(
    0,
    activeStats.motoTotalTeachers - activeStats.motoAllocatedTeachers
  );
  const otoTeacherPct =
    activeStats.otoTotalTeachers > 0
      ? Math.min(
          100,
          Math.round((activeStats.otoAllocatedTeachers / activeStats.otoTotalTeachers) * 100)
        )
      : 0;
  const motoTeacherPct =
    activeStats.motoTotalTeachers > 0
      ? Math.min(
          100,
          Math.round((activeStats.motoAllocatedTeachers / activeStats.motoTotalTeachers) * 100)
        )
      : 0;

  const maxCapacity = 1000;
  const dpCapPct = Math.round((dpCapacity / maxCapacity) * 100);
  const ttCapPct = Math.round((ttCapacity / maxCapacity) * 100);
  const singleCap = selectedCenter === "Tiến Thành" ? ttCapacity : dpCapacity;
  const singleCapPct = Math.round((singleCap / maxCapacity) * 100);
  const centerQuerySuffix = isAll ? "" : `?center=${encodeURIComponent(selectedCenter)}`;

  return (
    <div className="w-full min-w-0 space-y-3.5">
      {/* Thanh điều khiển 2 Trung tâm + Lối tắt thao tác nhanh */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex bg-slate-200/80 p-1 rounded-xl gap-1">
            <Link
              href="/"
              className={`px-3 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-all whitespace-nowrap ${
                selectedCenter === "Tất cả"
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Cả 2 Trung tâm
            </Link>
            <Link
              href="/?center=%C4%90%E1%BA%A1i%20Ph%C3%A1t"
              className={`px-3 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-all whitespace-nowrap inline-flex items-center gap-1.5 ${
                selectedCenter === "Đại Phát"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-700 hover:bg-white/80"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  selectedCenter === "Đại Phát" ? "bg-white" : "bg-indigo-600"
                }`}
              />
              Đại Phát
            </Link>
            <Link
              href="/?center=Ti%E1%BA%BFn%20Th%C3%A0nh"
              className={`px-3 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-all whitespace-nowrap inline-flex items-center gap-1.5 ${
                selectedCenter === "Tiến Thành"
                  ? "bg-amber-500 text-slate-950 shadow-xs"
                  : "text-slate-700 hover:bg-white/80"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  selectedCenter === "Tiến Thành" ? "bg-slate-950" : "bg-amber-500"
                }`}
              />
              Tiến Thành
            </Link>
          </div>
          <span className="hidden xl:inline text-xs text-slate-500">
            {isAll ? (
              <>
                Đang theo dõi đồng thời <b className="text-indigo-700">Đại Phát</b> &amp;{" "}
                <b className="text-amber-700">Tiến Thành</b>
              </>
            ) : (
              <>
                Số liệu cập nhật theo cơ sở <b className="text-slate-700">{selectedCenter}</b>
              </>
            )}
          </span>
        </div>

        {/* Lối tắt tác vụ hằng ngày */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admissions/queue${centerQuerySuffix}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-50 hover:border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5 text-indigo-600" />
            Hàng chờ Tuyển sinh
          </Link>
          <Link
            href="/yard-practice"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-50 hover:border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
            Thuê xe tập sân
          </Link>
          <Link
            href="/courses/approval"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-50 hover:border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-amber-600" />
            Duyệt khóa
          </Link>
          <Link
            href="/courses/create"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Tạo khóa mới
          </Link>
        </div>
      </div>

      {/* 4 Thẻ chỉ số chính (Gọn + hiển thị đối chiếu ĐP / TT khi xem Cả 2 Trung tâm) */}
      <div className="grid w-full min-w-0 gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href={`/courses${centerQuerySuffix}`}
          className="group block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
        >
          <Card className="h-full p-3.5 sm:p-4 border-l-4 border-l-indigo-500 transition-all duration-150 group-hover:border-indigo-300 group-hover:border-l-indigo-600 group-hover:shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Khóa đang đào tạo</span>
              <div className="flex items-center gap-1.5">
                <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold tracking-tight text-indigo-700 tabular-nums">
                {activeSummary.startedCount}
              </span>
              <span className="text-xs font-medium text-slate-400">
                khóa (+{activeSummary.upcomingCount} chờ KG)
              </span>
            </div>
            {isAll ? (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200/80 text-indigo-900 font-bold">
                  <span className="text-[9.5px] font-black text-indigo-700">ĐP</span>
                  {dpCourseSummary.startedCount} học · {dpCourseSummary.upcomingCount} TS
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200/80 text-amber-950 font-bold">
                  <span className="text-[9.5px] font-black text-amber-700">TT</span>
                  {ttCourseSummary.startedCount} học · {ttCourseSummary.upcomingCount} TS
                </span>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                Đang tuyển sinh / Chưa KG:{" "}
                <span className="font-semibold text-indigo-600 tabular-nums">
                  {activeSummary.upcomingCount}
                </span>{" "}
                khóa
              </p>
            )}
          </Card>
        </Link>

        <Link
          href={`/students${centerQuerySuffix}`}
          className="group block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30"
        >
          <Card className="h-full p-3.5 sm:p-4 border-l-4 border-l-emerald-500 transition-all duration-150 group-hover:border-emerald-300 group-hover:border-l-emerald-600 group-hover:shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Tổng học viên hồ sơ</span>
              <div className="flex items-center gap-1.5">
                <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
                  <Users className="h-4 w-4" />
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold tracking-tight text-emerald-700 tabular-nums">
                {activeSummary.totalStudents.toLocaleString("vi-VN")}
              </span>
              <span className="text-xs font-medium text-slate-400">học viên</span>
            </div>
            {isAll ? (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200/80 text-indigo-900 font-bold">
                  <span className="text-[9.5px] font-black text-indigo-700">ĐP</span>
                  {dpCourseSummary.totalStudents.toLocaleString("vi-VN")} HV
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200/80 text-amber-950 font-bold">
                  <span className="text-[9.5px] font-black text-amber-700">TT</span>
                  {ttCourseSummary.totalStudents.toLocaleString("vi-VN")} HV
                </span>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                Thuộc các khóa của cơ sở{" "}
                <span className="font-semibold text-emerald-700">{selectedCenter}</span>
              </p>
            )}
          </Card>
        </Link>

        {/* Phương tiện phân bổ */}
        <Link
          href={`/cars${centerQuerySuffix}`}
          className="group block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/30"
        >
          <Card className="h-full p-3.5 sm:p-4 border-l-4 border-l-amber-500 transition-all duration-150 group-hover:border-amber-300 group-hover:border-l-amber-600 group-hover:shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Phương tiện phân bổ</span>
              <div className="flex items-center gap-1.5">
                <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600">
                  <Car className="h-4 w-4" />
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-amber-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
            </div>

            <div className="mt-2 space-y-1.5">
              <div>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-700">Ô tô</span>
                  <span className="text-slate-600">
                    <b className="text-sm text-amber-700">{activeStats.otoAllocatedCars}</b> /{" "}
                    {activeStats.otoTotalCars} xe{" "}
                    <span className="ml-1 text-[10.5px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/70 px-1.5 py-0.5 rounded-full">
                      Trống {otoFreeCars}
                    </span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 rounded-full transition-all"
                    style={{ width: `${otoCarPct}%` }}
                  />
                </div>
              </div>

              <div className="pt-1 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-700">Mô tô</span>
                  <span className="text-slate-600">
                    <b className="text-sm text-sky-700">{activeStats.motoAllocatedCars}</b> /{" "}
                    {activeStats.motoTotalCars} xe{" "}
                    <span className="ml-1 text-[10.5px] font-semibold text-sky-700 bg-sky-50 border border-sky-200/70 px-1.5 py-0.5 rounded-full">
                      Trống {motoFreeCars}
                    </span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-500 rounded-full transition-all"
                    style={{ width: `${motoCarPct}%` }}
                  />
                </div>
              </div>
            </div>
          </Card>
        </Link>

        {/* Giáo viên phân bổ */}
        <Link
          href={`/teachers${centerQuerySuffix}`}
          className="group block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/30"
        >
          <Card className="h-full p-3.5 sm:p-4 border-l-4 border-l-violet-500 transition-all duration-150 group-hover:border-violet-300 group-hover:border-l-violet-600 group-hover:shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Giáo viên phân bổ</span>
              <div className="flex items-center gap-1.5">
                <div className="p-1.5 rounded-lg bg-violet-50 text-violet-600">
                  <Briefcase className="h-4 w-4" />
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-violet-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
            </div>

            <div className="mt-2 space-y-1.5">
              <div>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-700">GV Ô tô</span>
                  <span className="text-slate-600">
                    <b className="text-sm text-violet-700">{activeStats.otoAllocatedTeachers}</b> /{" "}
                    {activeStats.otoTotalTeachers} GV{" "}
                    <span className="ml-1 text-[10.5px] font-semibold text-violet-700 bg-violet-50 border border-violet-200/70 px-1.5 py-0.5 rounded-full">
                      Trống {otoFreeTeachers}
                    </span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-violet-500 rounded-full transition-all"
                    style={{ width: `${otoTeacherPct}%` }}
                  />
                </div>
              </div>

              <div className="pt-1 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-700">GV Mô tô</span>
                  <span className="text-slate-600">
                    <b className="text-sm text-teal-700">{activeStats.motoAllocatedTeachers}</b> /{" "}
                    {activeStats.motoTotalTeachers} GV{" "}
                    <span className="ml-1 text-[10.5px] font-semibold text-teal-700 bg-teal-50 border border-teal-200/70 px-1.5 py-0.5 rounded-full">
                      Trống {motoFreeTeachers}
                    </span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-500 rounded-full transition-all"
                    style={{ width: `${motoTeacherPct}%` }}
                  />
                </div>
              </div>
            </div>
          </Card>
        </Link>
      </div>

      {/* Lưu lượng đào tạo Ô tô: Song song 2 trung tâm trên cùng 1 hàng khi xem Cả 2 Trung tâm */}
      {isAll ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <Link href="/?center=%C4%90%E1%BA%A1i%20Ph%C3%A1t" className="block group">
            <Card className="px-4 py-3 border-l-4 border-l-indigo-600 group-hover:border-indigo-300 group-hover:shadow-xs transition-all">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-black shrink-0">
                    ĐP
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                    Lưu lượng Ô tô — Đại Phát
                  </span>
                  <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
                    ({dpCourseSummary.startedOtoCoursesCount} khóa đang học)
                  </span>
                </div>
                <span className="text-xs sm:text-sm font-bold text-indigo-700 tabular-nums">
                  {dpCapacity.toLocaleString("vi-VN")}{" "}
                  <span className="text-slate-400 font-normal">
                    / {maxCapacity.toLocaleString("vi-VN")} HV ({dpCapPct}%)
                  </span>
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    dpCapPct > 90 ? "bg-rose-500" : "bg-indigo-600"
                  }`}
                  style={{ width: `${Math.min(dpCapPct, 100)}%` }}
                />
              </div>
            </Card>
          </Link>

          <Link href="/?center=Ti%E1%BA%BFn%20Th%C3%A0nh" className="block group">
            <Card className="px-4 py-3 border-l-4 border-l-amber-500 group-hover:border-amber-300 group-hover:shadow-xs transition-all">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black shrink-0">
                    TT
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                    Lưu lượng Ô tô — Tiến Thành
                  </span>
                  <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
                    ({ttCourseSummary.startedOtoCoursesCount} khóa đang học)
                  </span>
                </div>
                <span className="text-xs sm:text-sm font-bold text-amber-700 tabular-nums">
                  {ttCapacity.toLocaleString("vi-VN")}{" "}
                  <span className="text-slate-400 font-normal">
                    / {maxCapacity.toLocaleString("vi-VN")} HV ({ttCapPct}%)
                  </span>
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    ttCapPct > 90 ? "bg-rose-500" : "bg-amber-500"
                  }`}
                  style={{ width: `${Math.min(ttCapPct, 100)}%` }}
                />
              </div>
            </Card>
          </Link>
        </div>
      ) : (
        <Card
          className={`px-4 py-3 flex items-center justify-between gap-4 border-l-4 ${
            selectedCenter === "Tiến Thành" ? "border-l-amber-500" : "border-l-indigo-600"
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                    selectedCenter === "Tiến Thành"
                      ? "bg-amber-500 text-slate-950"
                      : "bg-indigo-600 text-white"
                  }`}
                >
                  {selectedCenter === "Tiến Thành" ? "TT" : "ĐP"}
                </span>
                <span className="text-xs sm:text-sm font-semibold text-slate-800">
                  Lưu lượng đào tạo Ô tô ({selectedCenter})
                </span>
                <span className="text-[11px] text-slate-400 font-medium">
                  &bull; Tính từ ngày khai giảng đến ngày bế giảng (
                  {activeSummary.startedOtoCoursesCount} khóa đang học)
                </span>
              </div>
              <span className="text-xs sm:text-sm font-bold text-sky-700 tabular-nums">
                {singleCap.toLocaleString("vi-VN")}{" "}
                <span className="text-slate-400 font-normal">
                  / {maxCapacity.toLocaleString("vi-VN")} HV ({singleCapPct}%)
                </span>
              </span>
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  singleCapPct > 90
                    ? "bg-rose-500"
                    : selectedCenter === "Tiến Thành"
                      ? "bg-amber-500"
                      : "bg-indigo-600"
                }`}
                style={{ width: `${Math.min(singleCapPct, 100)}%` }}
              />
            </div>
          </div>
        </Card>
      )}

      {/* Bảng tiến độ các khóa đang diễn ra & đang tuyển sinh / chưa khai giảng */}
      <div className="w-full min-w-0">
        <DashboardTable
          initialCourses={activeCourses}
          selectedCenter={selectedCenter}
          todayIso={todayIso}
        />
      </div>
    </div>
  );
}

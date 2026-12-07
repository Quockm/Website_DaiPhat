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

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ center?: string }>;
}) {
  const params = await searchParams;
  const selectedCenter = params.center === "Tiến Thành" ? "Tiến Thành" : "Đại Phát";

  const [initialCourses, currentCapacity, stats] = await Promise.all([
    getCourses(selectedCenter),
    getCurrentCapacity(selectedCenter),
    getDashboardStats(selectedCenter),
  ]);

  // Khóa đang học thực tế (đã khai giảng & chưa bế giảng)
  const startedCourses = initialCourses.filter(
    (c) =>
      c.status !== "Đã bế giảng" &&
      c.status !== "Đã sát hạch" &&
      c.status !== "Hoàn thành" &&
      c.status !== "Đang tuyển sinh" &&
      c.status !== "Chưa khai giảng" &&
      c.status !== "Lên kế hoạch" &&
      c.status !== "Chờ duyệt"
  );

  // Khóa đang tuyển sinh / chưa khai giảng
  const upcomingCourses = initialCourses.filter(
    (c) => c.status === "Đang tuyển sinh" || c.status === "Chưa khai giảng"
  );

  const startedOtoCoursesCount = startedCourses.filter(
    (c) => c.type?.toUpperCase() === "OTO"
  ).length;

  const totalStudents = initialCourses.reduce(
    (sum, c) => sum + (Number(c.soHocVienDaNhap) || 0),
    0
  );

  // Phân định rõ Phương tiện Ô tô & Mô tô
  const otoFreeCars = Math.max(0, stats.otoTotalCars - stats.otoAllocatedCars);
  const motoFreeCars = Math.max(0, stats.motoTotalCars - stats.motoAllocatedCars);
  const otoCarPct =
    stats.otoTotalCars > 0
      ? Math.min(100, Math.round((stats.otoAllocatedCars / stats.otoTotalCars) * 100))
      : 0;
  const motoCarPct =
    stats.motoTotalCars > 0
      ? Math.min(100, Math.round((stats.motoAllocatedCars / stats.motoTotalCars) * 100))
      : 0;

  // Phân định rõ Giáo viên Ô tô & Mô tô
  const otoFreeTeachers = Math.max(0, stats.otoTotalTeachers - stats.otoAllocatedTeachers);
  const motoFreeTeachers = Math.max(0, stats.motoTotalTeachers - stats.motoAllocatedTeachers);
  const otoTeacherPct =
    stats.otoTotalTeachers > 0
      ? Math.min(100, Math.round((stats.otoAllocatedTeachers / stats.otoTotalTeachers) * 100))
      : 0;
  const motoTeacherPct =
    stats.motoTotalTeachers > 0
      ? Math.min(100, Math.round((stats.motoAllocatedTeachers / stats.motoTotalTeachers) * 100))
      : 0;

  const maxCapacity = selectedCenter === "Tiến Thành" ? 1000 : 1000;
  const capacityPercentage = Math.round((currentCapacity / maxCapacity) * 100);

  return (
    <div className="w-full min-w-0 space-y-5">
      {/* Thanh điều khiển trung tâm + Lối tắt thao tác nhanh */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex bg-slate-200/75 p-1 rounded-xl gap-1">
            {["Đại Phát", "Tiến Thành"].map((centerName) => {
              const active = selectedCenter === centerName;
              return (
                <Link
                  key={centerName}
                  href={`/?center=${encodeURIComponent(centerName)}`}
                  className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                    active
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {centerName}
                </Link>
              );
            })}
          </div>
          <span className="hidden sm:inline text-xs text-slate-400">
            Số liệu cập nhật theo cơ sở <b className="text-slate-600">{selectedCenter}</b>
          </span>
        </div>

        {/* Lối tắt tác vụ hằng ngày */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admissions/queue?center=${encodeURIComponent(selectedCenter)}`}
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

      {/* 4 Thẻ chỉ số chính */}
      <div className="grid w-full min-w-0 gap-3.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href={`/courses?center=${encodeURIComponent(selectedCenter)}`}
          className="group block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
        >
          <Card className="h-full p-4 sm:p-5 border-l-4 border-l-indigo-500 transition-all duration-150 group-hover:border-indigo-300 group-hover:border-l-indigo-600 group-hover:shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Khóa đang đào tạo</span>
              <div className="flex items-center gap-1.5">
                <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold tracking-tight text-indigo-700 tabular-nums">
                {startedCourses.length}
              </span>
              <span className="text-xs font-medium text-slate-400">khóa đã khai giảng</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Đang tuyển sinh / Chưa KG:{" "}
              <span className="font-semibold text-indigo-600 tabular-nums">
                {upcomingCourses.length}
              </span>{" "}
              khóa
            </p>
          </Card>
        </Link>

        <Link
          href={`/students?center=${encodeURIComponent(selectedCenter)}`}
          className="group block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30"
        >
          <Card className="h-full p-4 sm:p-5 border-l-4 border-l-emerald-500 transition-all duration-150 group-hover:border-emerald-300 group-hover:border-l-emerald-600 group-hover:shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Tổng học viên hồ sơ</span>
              <div className="flex items-center gap-1.5">
                <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
                  <Users className="h-4 w-4" />
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold tracking-tight text-emerald-700 tabular-nums">
                {totalStudents.toLocaleString("vi-VN")}
              </span>
              <span className="text-xs font-medium text-slate-400">học viên</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Thuộc các khóa của cơ sở{" "}
              <span className="font-semibold text-emerald-700">{selectedCenter}</span>
            </p>
          </Card>
        </Link>

        {/* Phương tiện phân bổ — Tách rõ Ô tô và Mô tô */}
        <Link
          href={`/cars?center=${encodeURIComponent(selectedCenter)}`}
          className="group block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/30"
        >
          <Card className="h-full p-4 sm:p-5 border-l-4 border-l-amber-500 transition-all duration-150 group-hover:border-amber-300 group-hover:border-l-amber-600 group-hover:shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Phương tiện phân bổ</span>
              <div className="flex items-center gap-1.5">
                <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600">
                  <Car className="h-4 w-4" />
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-amber-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
            </div>

            <div className="mt-2.5 space-y-2">
              <div>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-700">Ô tô</span>
                  <span className="text-slate-600">
                    <b className="text-sm text-amber-700">{stats.otoAllocatedCars}</b> /{" "}
                    {stats.otoTotalCars} xe{" "}
                    <span className="ml-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/70 px-1.5 py-0.5 rounded-full">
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

              <div className="pt-1.5 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-700">Mô tô</span>
                  <span className="text-slate-600">
                    <b className="text-sm text-sky-700">{stats.motoAllocatedCars}</b> /{" "}
                    {stats.motoTotalCars} xe{" "}
                    <span className="ml-1 text-[11px] font-semibold text-sky-700 bg-sky-50 border border-sky-200/70 px-1.5 py-0.5 rounded-full">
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

        {/* Giáo viên phân bổ — Tách rõ Ô tô và Mô tô */}
        <Link
          href={`/teachers?center=${encodeURIComponent(selectedCenter)}`}
          className="group block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/30"
        >
          <Card className="h-full p-4 sm:p-5 border-l-4 border-l-violet-500 transition-all duration-150 group-hover:border-violet-300 group-hover:border-l-violet-600 group-hover:shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Giáo viên phân bổ</span>
              <div className="flex items-center gap-1.5">
                <div className="p-1.5 rounded-lg bg-violet-50 text-violet-600">
                  <Briefcase className="h-4 w-4" />
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-violet-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
            </div>

            <div className="mt-2.5 space-y-2">
              <div>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-700">GV Ô tô</span>
                  <span className="text-slate-600">
                    <b className="text-sm text-violet-700">{stats.otoAllocatedTeachers}</b> /{" "}
                    {stats.otoTotalTeachers} GV{" "}
                    <span className="ml-1 text-[11px] font-semibold text-violet-700 bg-violet-50 border border-violet-200/70 px-1.5 py-0.5 rounded-full">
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

              <div className="pt-1.5 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-slate-700">GV Mô tô</span>
                  <span className="text-slate-600">
                    <b className="text-sm text-teal-700">{stats.motoAllocatedTeachers}</b> /{" "}
                    {stats.motoTotalTeachers} GV{" "}
                    <span className="ml-1 text-[11px] font-semibold text-teal-700 bg-teal-50 border border-teal-200/70 px-1.5 py-0.5 rounded-full">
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

      {/* Thanh Lưu lượng đào tạo Ô tô (Chỉ tính khi khóa bắt đầu khai giảng; không hiển thị lưu lượng Mô tô trên Tổng quan) */}
      <Card className="px-4 py-3.5 flex items-center justify-between gap-4 border-l-4 border-l-sky-500">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-sm font-semibold text-slate-800">
                Lưu lượng đào tạo Ô tô ({selectedCenter})
              </span>
              <span className="text-[11px] text-slate-400 font-medium">
                &bull; Tính từ ngày khóa bắt đầu khai giảng đến ngày bế giảng ({startedOtoCoursesCount} khóa đang học)
              </span>
            </div>
            <span className="text-xs sm:text-sm font-bold text-sky-700 tabular-nums">
              {currentCapacity}{" "}
              <span className="text-slate-400 font-normal">
                / {maxCapacity} HV ({capacityPercentage}%)
              </span>
            </span>
          </div>
          <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                capacityPercentage > 90 ? "bg-rose-500" : "bg-sky-500"
              }`}
              style={{ width: `${Math.min(capacityPercentage, 100)}%` }}
            />
          </div>
        </div>
      </Card>

      {/* Bảng tiến độ các khóa đang diễn ra & đang tuyển sinh / chưa khai giảng */}
      <div className="w-full min-w-0">
        <DashboardTable initialCourses={initialCourses} selectedCenter={selectedCenter} />
      </div>
    </div>
  );
}

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, Car, GraduationCap, Briefcase, Activity } from "lucide-react";
import DashboardTable from "@/components/DashboardTable";
import { getCourses, getCurrentCapacity, getDashboardStats } from "@/actions/courses";

import Link from "next/link";

// Revalidate every 60 seconds (ISR) instead of force-dynamic to reduce DB load
export const revalidate = 60;

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ center?: string }> }) {
  const params = await searchParams;
  const selectedCenter = params.center || 'Đại Phát';

  const [initialCourses, currentCapacity, currentMotoCapacity, stats] = await Promise.all([
    getCourses(selectedCenter),
    getCurrentCapacity(selectedCenter),
    getCurrentCapacity(selectedCenter, 'MOTO'),
    getDashboardStats(selectedCenter),
  ]);
  
  const activeCourses = initialCourses.filter(c => c.status !== 'Đã bế giảng' && c.status !== 'Chưa khai giảng' && c.status !== 'Lên kế hoạch');
  const totalStudents = initialCourses.reduce((sum, c) => sum + (Number(c.soHocVienDaNhap) || 0), 0);
  const allocatedCars = activeCourses.reduce((sum, c) => sum + (Number(c.xe) || 0), 0);
  const allocatedTeachers = activeCourses.reduce((sum, c) => sum + (Number(c.gv) || 0), 0);
  
  const unallocatedCars = Math.max(0, stats.totalCars - allocatedCars);
  const unallocatedTeachers = Math.max(0, stats.totalTeachers - allocatedTeachers);
  
  const maxCapacity = selectedCenter === 'Tiến Thành' ? 1000 : 1000; // Adjust if Tiến Thành has different max capacity
  const capacityPercentage = Math.round((currentCapacity / maxCapacity) * 100);

  const maxMotoCapacity = selectedCenter === 'Tiến Thành' ? 500 : 726; // Adjust accordingly
  const capacityMotoPercentage = Math.round((currentMotoCapacity / maxMotoCapacity) * 100);

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="inline-flex flex-wrap bg-slate-200/70 p-1 rounded-xl gap-1 self-start">
          <Link
            href="/?center=Đại Phát"
            className={`px-4 py-2 text-sm font-bold rounded-lg transition-all whitespace-nowrap ${
              selectedCenter === 'Đại Phát'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đại Phát
          </Link>
          <Link
            href="/?center=Tiến Thành"
            className={`px-4 py-2 text-sm font-bold rounded-lg transition-all whitespace-nowrap ${
              selectedCenter === 'Tiến Thành'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tiến Thành
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full lg:w-auto">
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-sm bg-white border border-slate-200 px-3.5 py-2 rounded-xl shadow-2xs min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600 shrink-0">
                <Activity className="w-4 h-4" />
              </div>
              <span className="text-slate-600 font-semibold whitespace-nowrap">Lưu lượng Ô tô:</span>
              <span className="font-bold text-slate-900 whitespace-nowrap">
                {currentCapacity} <span className="text-slate-400 font-normal">/ {maxCapacity}</span>
              </span>
            </div>
            <div className="h-2 w-full sm:w-20 bg-slate-100 rounded-full overflow-hidden shrink-0">
              <div 
                className={`h-full rounded-full transition-all ${capacityPercentage > 90 ? 'bg-red-500' : capacityPercentage > 75 ? 'bg-orange-500' : 'bg-emerald-500'}`} 
                style={{ width: `${Math.min(capacityPercentage, 100)}%` }}
              />
            </div>
          </div>
          
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-sm bg-white border border-slate-200 px-3.5 py-2 rounded-xl shadow-2xs min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-purple-50 text-purple-600 shrink-0">
                <Activity className="w-4 h-4" />
              </div>
              <span className="text-slate-600 font-semibold whitespace-nowrap">Lưu lượng Mô tô:</span>
              <span className="font-bold text-slate-900 whitespace-nowrap">
                {currentMotoCapacity} <span className="text-slate-400 font-normal">/ {maxMotoCapacity}</span>
              </span>
            </div>
            <div className="h-2 w-full sm:w-20 bg-slate-100 rounded-full overflow-hidden shrink-0">
              <div 
                className={`h-full rounded-full transition-all ${capacityMotoPercentage > 90 ? 'bg-red-500' : capacityMotoPercentage > 75 ? 'bg-orange-500' : 'bg-purple-500'}`} 
                style={{ width: `${Math.min(capacityMotoPercentage, 100)}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="grid w-full min-w-0 gap-3.5 sm:gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="/courses" className="block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <Card className="h-full bg-white border-slate-200 overflow-hidden transition-all hover:shadow-md hover:border-blue-300">
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3 bg-slate-50/70 border-b border-slate-100">
              <CardTitle className="text-xs font-bold text-slate-600 uppercase tracking-wider leading-snug">Khóa Đang Mở</CardTitle>
              <div className="p-2 bg-blue-100 rounded-lg shrink-0">
                <GraduationCap className="h-4 w-4 text-blue-700" />
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-800">{activeCourses.length}</div>
              <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
                Khóa học đang hoạt động
              </p>
            </CardContent>
          </Card>
        </Link>
        
        <Link href="/students" className="block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <Card className="h-full bg-white border-slate-200 overflow-hidden transition-all hover:shadow-md hover:border-emerald-300">
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3 bg-slate-50/70 border-b border-slate-100">
              <CardTitle className="text-xs font-bold text-slate-600 uppercase tracking-wider leading-snug">Tổng Học Viên</CardTitle>
              <div className="p-2 bg-emerald-100 rounded-lg shrink-0">
                <Users className="h-4 w-4 text-emerald-700" />
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-800">{totalStudents}</div>
              <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
                Học viên đã đào tạo
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href={`/cars?center=${encodeURIComponent(selectedCenter)}`} className="block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <Card className="h-full bg-white border-slate-200 overflow-hidden transition-all hover:shadow-md hover:border-orange-300">
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3 bg-slate-50/70 border-b border-slate-100">
              <CardTitle className="text-xs font-bold text-slate-600 uppercase tracking-wider leading-snug">Xe Phân Bổ</CardTitle>
              <div className="p-2 bg-orange-100 rounded-lg shrink-0">
                <Car className="h-4 w-4 text-orange-700" />
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-800">{allocatedCars}</div>
              <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
                Chưa phân bổ: <span className="font-bold text-orange-600">{unallocatedCars} xe</span>
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href={`/teachers?center=${encodeURIComponent(selectedCenter)}`} className="block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <Card className="h-full bg-white border-slate-200 overflow-hidden transition-all hover:shadow-md hover:border-purple-300">
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3 bg-slate-50/70 border-b border-slate-100">
              <CardTitle className="text-xs font-bold text-slate-600 uppercase tracking-wider leading-snug">GV Phân Bổ</CardTitle>
              <div className="p-2 bg-purple-100 rounded-lg shrink-0">
                <Briefcase className="h-4 w-4 text-purple-700" />
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-800">{allocatedTeachers}</div>
              <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
                Chưa phân bổ: <span className="font-bold text-purple-600">{unallocatedTeachers} GV</span>
              </p>
            </CardContent>
          </Card>
        </Link>
      </div>

      <div className="w-full min-w-0">
        <DashboardTable initialCourses={initialCourses} />
      </div>
    </div>
  );
}

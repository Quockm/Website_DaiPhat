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
    <div className="w-full min-w-0 space-y-6">
      <div className="mb-6 flex flex-col xl:flex-row xl:items-center justify-between gap-3 sm:gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap gap-2">
          <Link href="/?center=Đại Phát" className={`px-4 sm:px-5 py-2 font-bold rounded-lg transition-colors border ${selectedCenter === 'Đại Phát' ? 'bg-indigo-600 text-white border-indigo-600 shadow-md' : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'}`}>
            Đại Phát
          </Link>
          <Link href="/?center=Tiến Thành" className={`px-4 sm:px-5 py-2 font-bold rounded-lg transition-colors border ${selectedCenter === 'Tiến Thành' ? 'bg-indigo-600 text-white border-indigo-600 shadow-md' : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'}`}>
            Tiến Thành
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap gap-2 sm:gap-3">
          <div className="flex items-center gap-2 text-sm font-medium bg-white border border-slate-200 px-4 py-2.5 rounded-full shadow-sm">
            <Activity className="w-4 h-4 text-blue-600" />
            <span className="text-slate-600 font-bold">OTO:</span>
            <span className="font-bold text-slate-800">{currentCapacity} <span className="text-slate-400 font-normal">/ {maxCapacity}</span></span>
            <div className="h-2 w-20 sm:w-24 bg-slate-100 rounded-full overflow-hidden ml-1">
              <div 
                className={`h-full rounded-full ${capacityPercentage > 90 ? 'bg-red-500' : capacityPercentage > 75 ? 'bg-orange-500' : 'bg-green-500'}`} 
                style={{ width: `${Math.min(capacityPercentage, 100)}%` }}
              ></div>
            </div>
          </div>
          
          <div className="flex items-center gap-2 text-sm font-medium bg-white border border-slate-200 px-4 py-2.5 rounded-full shadow-sm">
            <Activity className="w-4 h-4 text-purple-600" />
            <span className="text-slate-600 font-bold">MOTO:</span>
            <span className="font-bold text-slate-800">{currentMotoCapacity} <span className="text-slate-400 font-normal">/ {maxMotoCapacity}</span></span>
            <div className="h-2 w-20 sm:w-24 bg-slate-100 rounded-full overflow-hidden ml-1">
              <div 
                className={`h-full rounded-full ${capacityMotoPercentage > 90 ? 'bg-red-500' : capacityMotoPercentage > 75 ? 'bg-orange-500' : 'bg-purple-500'}`} 
                style={{ width: `${Math.min(capacityMotoPercentage, 100)}%` }}
              ></div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid w-full min-w-0 gap-3 sm:gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/courses" className="block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <Card className="h-full bg-white shadow-md border-slate-200 overflow-hidden transition-shadow hover:shadow-lg hover:border-blue-300">
            <CardHeader className="flex flex-row items-center justify-between pb-4 bg-slate-50/80 border-b border-slate-100">
              <CardTitle className="text-sm font-bold text-slate-700 uppercase tracking-wider">Khóa Đang Mở</CardTitle>
              <div className="p-2 bg-blue-100 rounded-lg">
                <GraduationCap className="h-5 w-5 text-blue-700" />
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="text-3xl font-extrabold text-slate-800">{activeCourses.length}</div>
              <p className="text-sm font-medium text-slate-500 mt-1">
                Khóa học đang hoạt động
              </p>
            </CardContent>
          </Card>
        </Link>
        
        <Link href="/students" className="block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <Card className="h-full bg-white shadow-md border-slate-200 overflow-hidden transition-shadow hover:shadow-lg hover:border-green-300">
            <CardHeader className="flex flex-row items-center justify-between pb-4 bg-slate-50/80 border-b border-slate-100">
              <CardTitle className="text-sm font-bold text-slate-700 uppercase tracking-wider">Tổng Học Viên</CardTitle>
              <div className="p-2 bg-green-100 rounded-lg">
                <Users className="h-5 w-5 text-green-700" />
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="text-3xl font-extrabold text-slate-800">{totalStudents}</div>
              <p className="text-sm font-medium text-slate-500 mt-1">
                Học viên đã đào tạo
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href={`/cars?center=${encodeURIComponent(selectedCenter)}`} className="block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <Card className="h-full bg-white shadow-md border-slate-200 overflow-hidden transition-shadow hover:shadow-lg hover:border-orange-300">
            <CardHeader className="flex flex-row items-center justify-between pb-4 bg-slate-50/80 border-b border-slate-100">
              <CardTitle className="text-sm font-bold text-slate-700 uppercase tracking-wider">Xe Phân Bổ</CardTitle>
              <div className="p-2 bg-orange-100 rounded-lg">
                <Car className="h-5 w-5 text-orange-700" />
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="text-3xl font-extrabold text-slate-800">{allocatedCars}</div>
              <p className="text-sm font-medium text-slate-500 mt-1">
                Chưa phân bổ: <span className="font-bold text-orange-600">{unallocatedCars} xe</span>
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href={`/teachers?center=${encodeURIComponent(selectedCenter)}`} className="block min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <Card className="h-full bg-white shadow-md border-slate-200 overflow-hidden transition-shadow hover:shadow-lg hover:border-purple-300">
            <CardHeader className="flex flex-row items-center justify-between pb-4 bg-slate-50/80 border-b border-slate-100">
              <CardTitle className="text-sm font-bold text-slate-700 uppercase tracking-wider">GV Phân Bổ</CardTitle>
              <div className="p-2 bg-purple-100 rounded-lg">
                <Briefcase className="h-5 w-5 text-purple-700" />
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="text-3xl font-extrabold text-slate-800">{allocatedTeachers}</div>
              <p className="text-sm font-medium text-slate-500 mt-1">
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

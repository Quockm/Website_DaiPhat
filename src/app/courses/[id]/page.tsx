import { getCourseDetails } from "@/actions/courses";
import Link from "next/link";
import { ArrowLeft, Car, Users, Calendar, AlertCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import CourseDetailActions from "@/components/courses/CourseDetailActions";

export const dynamic = 'force-dynamic';

export default async function CourseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  const courseId = decodeURIComponent(resolvedParams.id);
  const details = await getCourseDetails(courseId);

  if (!details || !details.course) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-500">
        <AlertCircle className="w-12 h-12 mb-4 text-slate-300" />
        <h2 className="text-xl font-bold">Không tìm thấy khóa học</h2>
        <p className="mb-6">Khóa học {courseId} không tồn tại hoặc đã bị xóa.</p>
        <Link href="/courses" className="text-indigo-600 font-semibold hover:underline">
          &larr; Quay lại danh sách
        </Link>
      </div>
    );
  }

  const { course, teachers, cars, students } = details;
  const isMoto = ["A1", "A", "A2"].includes((course.HangXe || "").toUpperCase());

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="min-w-0">
          <Link href="/courses" className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-indigo-600 hover:text-indigo-800 font-semibold mb-1.5 transition-colors">
            <ArrowLeft className="w-4 h-4 shrink-0" /> Quay lại danh sách
          </Link>
          <div className="text-lg font-extrabold tracking-tight text-slate-900 flex flex-wrap items-center gap-2.5">
            <span>{course.TenKH}</span>
            <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md border border-slate-200 font-bold whitespace-nowrap">
              [{course.MaKH}]
            </span>
            <span className="text-xs px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md border border-indigo-200 font-bold whitespace-nowrap">
              {course.TrungTam}
            </span>
          </div>
          <p className="text-slate-600 mt-1 text-xs sm:text-sm font-medium">
            <span className="whitespace-nowrap">Hạng {course.HangXe}</span> • <span className="whitespace-nowrap">{students.length} Học viên</span> • <span className="whitespace-nowrap">Khai giảng: {course.KhaiGiang || 'Chưa rõ'}</span> • <span className="whitespace-nowrap">Bế giảng: {course.BeGiang || 'Chưa rõ'}</span>
          </p>
        </div>
        <CourseDetailActions course={course} />
      </div>

      {/* Bảng lịch trình & các mốc ngày đào tạo của Khóa */}
      <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base font-extrabold text-slate-900 flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <Calendar className="h-4 w-4" />
            </div>
            <span>Lịch Trình &amp; Các Mốc Ngày Đào Tạo</span>
          </CardTitle>
          <CourseDetailActions course={course} compact />
        </CardHeader>
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Khai giảng</div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">{course.KhaiGiang || "-"}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Bế giảng</div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">{course.BeGiang || "-"}</div>
            </div>
            <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200/70">
              <div className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider">Thi tốt nghiệp</div>
              <div className="text-sm sm:text-base font-extrabold text-indigo-900 mt-0.5 tabular-nums">{course.TotNghiep || "-"}</div>
            </div>
            <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200/70">
              <div className="text-[11px] font-bold text-rose-700 uppercase tracking-wider">Thi sát hạch</div>
              <div className="text-sm sm:text-base font-extrabold text-rose-700 mt-0.5 tabular-nums">{course.SatHach || "-"}</div>
            </div>
          </div>

          <div className={`grid grid-cols-1 ${isMoto ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-4"} gap-3`}>
            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
              <div className="text-[11px] font-bold text-emerald-800 uppercase">Lý thuyết</div>
              <div className="text-xs sm:text-sm font-bold text-emerald-950 mt-1 tabular-nums">
                {course.LtBD || "-"} &rarr; {course.LtKT || "-"}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80">
              <div className="text-[11px] font-bold text-amber-800 uppercase">Thực hành (Sa hình)</div>
              <div className="text-xs sm:text-sm font-bold text-amber-950 mt-1 tabular-nums">
                {course.ShBD || "-"} &rarr; {course.ShKT || "-"}
              </div>
            </div>
            {!isMoto && (
              <>
                <div className="p-3 rounded-xl bg-orange-50/60 border border-orange-200/80">
                  <div className="text-[11px] font-bold text-orange-800 uppercase">Cabin điện tử</div>
                  <div className="text-xs sm:text-sm font-bold text-orange-950 mt-1 tabular-nums">
                    {course.CbBD || "-"} &rarr; {course.CbKT || "-"}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-sky-50/60 border border-sky-200/80">
                  <div className="text-[11px] font-bold text-sky-800 uppercase">Chạy DAT (Đường trường)</div>
                  <div className="text-xs sm:text-sm font-bold text-sky-950 mt-1 tabular-nums">
                    {course.DatBD || "-"} &rarr; {course.DatKT || "-"}
                  </div>
                </div>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Phân công Xe */}
        <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <CardHeader className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-extrabold text-slate-900 flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <Car className="h-4 w-4" />
              </div>
              <span>Xe Được Phân Công ({cars.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-slate-100 max-h-[320px] overflow-y-auto custom-scrollbar">
              {cars.map(car => (
                <div key={car.id} className="flex items-center justify-between gap-3 p-4 hover:bg-indigo-50/25 transition-colors">
                  <div>
                    <span className="font-extrabold text-red-700 text-base whitespace-nowrap">{car.id}</span>
                    <div className="text-xs font-semibold text-slate-500 mt-0.5 whitespace-nowrap">Hạng: {car.type}</div>
                  </div>
                  <div className="text-right text-xs text-slate-500 flex flex-col items-end gap-0.5">
                    <span className="whitespace-nowrap">Hạn phí DAT: <strong className="text-slate-700 whitespace-nowrap">{car.hanPhiDAT}</strong></span>
                    <span className="whitespace-nowrap">Hạn GPXTL: <strong className="text-slate-700 whitespace-nowrap">{car.hanGpxtl}</strong></span>
                  </div>
                </div>
              ))}
              {cars.length === 0 && (
                <p className="text-slate-500 text-center py-8 font-medium text-sm">Chưa có xe nào được phân công vào khóa này.</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Phân công Giáo viên */}
        <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <CardHeader className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-extrabold text-slate-900 flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <Users className="h-4 w-4" />
              </div>
              <span>Giáo viên Được Phân Công ({teachers.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-slate-100 max-h-[320px] overflow-y-auto custom-scrollbar">
              {teachers.map((teacher, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3 p-4 hover:bg-indigo-50/25 transition-colors">
                  <div className="min-w-0">
                    <span className="font-bold text-slate-800 text-sm sm:text-base">{teacher.name}</span>
                    <div className="text-xs font-semibold text-slate-500 mt-0.5 whitespace-nowrap">Hạng: {teacher.type}</div>
                  </div>
                  <div className="text-right text-xs text-slate-500 whitespace-nowrap shrink-0">
                    Hạn GPLX: <strong className="text-slate-700 whitespace-nowrap">{teacher.hanGplx}</strong>
                  </div>
                </div>
              ))}
              {teachers.length === 0 && (
                <p className="text-slate-500 text-center py-8 font-medium text-sm">Chưa có giáo viên nào được phân công vào khóa này.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
      
      {/* Danh sách học viên */}
      <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200">
          <CardTitle className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <Users className="h-4 w-4" />
            </div>
            <span>Danh Sách Học Viên ({students.length})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[72dvh] overflow-auto bg-white">
            <table className="w-full text-left text-sm text-slate-600 min-w-max">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">STT</th>
                  <th className="px-4 py-3 whitespace-nowrap">Họ và Tên</th>
                  <th className="px-4 py-3 whitespace-nowrap">Ngày Sinh</th>
                  <th className="px-4 py-3 whitespace-nowrap">SĐT</th>
                  <th className="px-4 py-3 whitespace-nowrap">CCCD</th>
                  <th className="px-4 py-3 whitespace-nowrap">Hạng ĐT</th>
                  <th className="px-4 py-3 whitespace-nowrap">Mã ĐK</th>
                  <th className="px-4 py-3 whitespace-nowrap">Đầu Mối</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((hs, i) => (
                  <tr key={i} className="hover:bg-indigo-50/25 transition-colors bg-white">
                    <td className="px-4 py-3 font-semibold text-slate-400 whitespace-nowrap">{i + 1}</td>
                    <td className="px-4 py-3 font-bold text-slate-800 whitespace-nowrap">{hs.name}</td>
                    <td className="px-4 py-3 font-medium whitespace-nowrap">{hs.dob}</td>
                    <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">{hs.sdt}</td>
                    <td className="px-4 py-3 font-medium text-slate-600 whitespace-nowrap">{hs.cccd}</td>
                    <td className="px-4 py-3 font-bold text-indigo-600 whitespace-nowrap">{hs.type}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">{hs.maDk}</td>
                    <td className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap">{hs.dauMoi}</td>
                  </tr>
                ))}
                {students.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-center py-10 text-slate-500 font-medium">Chưa có dữ liệu học viên trong khóa học này.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

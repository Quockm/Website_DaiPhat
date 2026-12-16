import { ShieldAlert } from "lucide-react";
import { getSharedCourseByBaseAndSuffix } from "@/actions/course-share";
import ShareCourseProgressView from "@/components/courses/ShareCourseProgressView";
import ShareCourseLookupLanding from "@/components/courses/ShareCourseLookupLanding";

export const dynamic = "force-dynamic";

export default async function SharedCourseBySuffixPage({
  params,
}: {
  params: Promise<{ code: string; courseCode: string }>;
}) {
  const { code, courseCode } = await params;
  const cleanBase = (code || "").trim();
  const cleanSuffix = (courseCode || "").trim();

  const { baseValid, course } = await getSharedCourseByBaseAndSuffix(
    cleanBase,
    cleanSuffix
  );

  if (!baseValid) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-sm text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-800">
            Liên kết không hợp lệ
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            Đường dẫn gốc chia sẻ tiến độ đào tạo này không tồn tại hoặc đã được Phòng Đào tạo thay đổi. Vui lòng liên hệ trung tâm để nhận đường dẫn mới.
          </p>
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <ShareCourseLookupLanding
        baseCode={cleanBase}
        notFoundSuffix={decodeURIComponent(cleanSuffix)}
      />
    );
  }

  return (
    <ShareCourseProgressView
      initialData={course}
      baseCode={cleanBase}
      courseSuffix={cleanSuffix}
    />
  );
}

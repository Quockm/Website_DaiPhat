import { ShieldAlert } from "lucide-react";
import {
  getActiveCourseShareBaseCode,
  getSharedCourseByBaseAndSuffix,
  getSharedCourseProgressByCode,
} from "@/actions/course-share";
import ShareCourseProgressView from "@/components/courses/ShareCourseProgressView";

export const dynamic = "force-dynamic";

export default async function SharedCourseProgressPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const clean = (code || "").trim();
  const baseCode = await getActiveCourseShareBaseCode();
  const bySuffix = await getSharedCourseByBaseAndSuffix(baseCode, clean);
  const data = bySuffix.course || (await getSharedCourseProgressByCode(clean));

  if (!data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-sm text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-800">
            Liên kết không hợp lệ
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            Liên kết theo dõi tiến độ khóa đào tạo này không tồn tại hoặc đã được Phòng Đào tạo thu hồi. Vui lòng liên hệ trung tâm để nhận liên kết mới.
          </p>
        </div>
      </div>
    );
  }

  return <ShareCourseProgressView initialData={data} shareCode={clean} />;
}

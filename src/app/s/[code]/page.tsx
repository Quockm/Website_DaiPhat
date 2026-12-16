import { validateShareToken } from "@/actions/testing/practice-share.actions";
import { validateYardShareToken } from "@/actions/yard-practice/yard-share.actions";
import {
  getSharedCourseProgressByCode,
  isCourseShareBaseCode,
} from "@/actions/course-share";
import SharePracticeView from "@/components/exams/testing/SharePracticeView";
import ShareYardPracticeView from "@/components/yard-practice/ShareYardPracticeView";
import ShareCourseProgressView from "@/components/courses/ShareCourseProgressView";
import ShareCourseLookupLanding from "@/components/courses/ShareCourseLookupLanding";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ShortSharedPracticePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const clean = (code || "").trim();

  // Nếu người dùng nhập thẳng mã QR riêng của xe (yx...) vào /s/[code] -> tự chuyển sang trang quét xe
  if (clean.toLowerCase().startsWith("yx")) {
    redirect(`/s/car/${clean}`);
  }

  // Nếu khớp mã gốc chia sẻ tiến độ khóa học (VD: /s/tiendo) -> hiện cổng nhập hậu tố Mã khóa
  if (await isCourseShareBaseCode(clean)) {
    return <ShareCourseLookupLanding baseCode={clean} />;
  }

  // Tương thích ngược nếu mở link cũ /s/khXXXXXX
  if (clean.toLowerCase().startsWith("kh")) {
    const sharedCourse = await getSharedCourseProgressByCode(clean);
    if (sharedCourse) {
      return <ShareCourseProgressView initialData={sharedCourse} shareCode={clean} />;
    }
  }

  const [isExamShare, isYardShare, fallbackCourseShare] = await Promise.all([
    validateShareToken(clean),
    validateYardShareToken(clean),
    getSharedCourseProgressByCode(clean),
  ]);

  if (fallbackCourseShare) {
    return (
      <ShareCourseProgressView
        initialData={fallbackCourseShare}
        shareCode={clean}
      />
    );
  }

  if (isYardShare) {
    return <ShareYardPracticeView />;
  }

  if (isExamShare) {
    return <SharePracticeView />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 max-w-sm text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
        <h1 className="text-lg font-bold text-slate-800">Liên kết không hợp lệ</h1>
        <p className="text-sm text-slate-500">
          Liên kết chia sẻ rút gọn này không tồn tại hoặc đã bị thu hồi. Vui lòng liên hệ trung tâm để nhận liên kết mới.
        </p>
      </div>
    </div>
  );
}

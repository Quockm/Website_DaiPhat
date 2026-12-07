import { validateShareToken } from "@/actions/testing/practice-share.actions";
import { validateYardShareToken } from "@/actions/yard-practice/yard-share.actions";
import SharePracticeView from "@/components/exams/testing/SharePracticeView";
import ShareYardPracticeView from "@/components/yard-practice/ShareYardPracticeView";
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

  const [isExamShare, isYardShare] = await Promise.all([
    validateShareToken(clean),
    validateYardShareToken(clean),
  ]);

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

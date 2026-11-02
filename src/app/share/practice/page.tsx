import { validateShareToken } from "@/actions/testing/practice-share.actions";
import SharePracticeView from "@/components/exams/testing/SharePracticeView";
import { ShieldAlert } from "lucide-react";

export default async function SharedPracticePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const resolvedParams = await searchParams;
  const token = resolvedParams?.token || "";
  const valid = await validateShareToken(token);

  if (!valid) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 max-w-sm text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-800">Liên kết không hợp lệ</h1>
          <p className="text-sm text-slate-500">
            Liên kết chia sẻ này không tồn tại hoặc đã bị thu hồi. Vui lòng liên hệ trung tâm để lấy liên kết mới.
          </p>
        </div>
      </div>
    );
  }

  return <SharePracticeView />;
}

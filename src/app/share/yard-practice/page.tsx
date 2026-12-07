import { validateYardShareToken } from "@/actions/yard-practice/yard-share.actions";
import ShareYardPracticeView from "@/components/yard-practice/ShareYardPracticeView";
import { ShieldAlert } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function SharedYardPracticePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const valid = await validateYardShareToken(token || "");

  if (!valid) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 max-w-sm text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-800">Liên kết không hợp lệ</h1>
          <p className="text-sm text-slate-500">
            Liên kết chia sẻ lịch thuê xe tập sân không tồn tại hoặc đã được tạo mới. Vui lòng liên hệ trung tâm để nhận liên kết mới.
          </p>
        </div>
      </div>
    );
  }

  return <ShareYardPracticeView />;
}

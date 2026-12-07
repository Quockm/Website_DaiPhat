import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import TrainingCardsClient from "./TrainingCardsClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Tạo Thẻ Đào Tạo Học Viên | Đại Phát",
};

export default function TrainingCardsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24 gap-2.5 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span className="text-sm font-medium">
            Đang tải danh sách khóa học và kết nối kho ảnh NAS...
          </span>
        </div>
      }
    >
      <TrainingCardsClient />
    </Suspense>
  );
}

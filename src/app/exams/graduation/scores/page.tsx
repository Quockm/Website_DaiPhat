import { Suspense } from "react";
import { GraduationScoresTab } from "@/components/exams/graduation/GraduationScoresTab";

export default function GraduationScoresPage() {
  return (
    <div className="w-full min-w-0">
      <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Đang tải bảng điểm...</div>}>
        <GraduationScoresTab />
      </Suspense>
    </div>
  );
}

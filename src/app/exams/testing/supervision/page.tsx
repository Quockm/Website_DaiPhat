import { Suspense } from "react";
import { ExamSupervisionCenter } from "@/components/exams/testing/ExamSupervisionCenter";

export default function TestingSupervisionPage() {
  return (
    <div className="w-full min-w-0">
      <Suspense fallback={<div className="p-8 text-center text-slate-500">Đang khởi tạo Trung tâm Giám sát...</div>}>
        <ExamSupervisionCenter />
      </Suspense>
    </div>
  );
}


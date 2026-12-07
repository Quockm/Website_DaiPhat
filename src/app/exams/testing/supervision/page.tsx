import { Suspense } from "react";
import { ExamSupervisionCenter } from "@/components/exams/testing/ExamSupervisionCenter";
import { TestingWorkflowBar } from "@/components/exams/testing/TestingWorkflowBar";

export default function TestingSupervisionPage() {
  return (
    <div className="w-full min-w-0">
      <TestingWorkflowBar />
      <Suspense fallback={<div className="p-8 text-center text-slate-500">Đang tải Kho lưu trữ Check-in...</div>}>
        <ExamSupervisionCenter />
      </Suspense>
    </div>
  );
}

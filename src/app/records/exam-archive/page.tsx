import { Suspense } from "react";
import ExamArchiveClient from "./ExamArchiveClient";
import { getExamArchiveTargets } from "@/actions/exam-archive";
import type { ExamArchiveCategory } from "@/lib/exam-archive-types";

export const dynamic = "force-dynamic";

export default async function ExamArchivePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; course?: string; target?: string }>;
}) {
  const [targets, sp] = await Promise.all([
    getExamArchiveTargets(),
    searchParams,
  ]);

  const rawTab = String(sp?.tab || "").trim().toUpperCase();
  let initialCategory: ExamArchiveCategory = "BC1";
  if (
    rawTab === "BC1" ||
    rawTab === "TOT_NGHIEP" ||
    rawTab === "BC2" ||
    rawTab === "SAT_HACH"
  ) {
    initialCategory = rawTab;
  } else if (sp?.course) {
    initialCategory = "BC1";
  }

  const initialTarget = (sp?.target || sp?.course || "").trim();

  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-500">
          Đang tải dữ liệu Lưu Trữ Báo Cáo...
        </div>
      }
    >
      <ExamArchiveClient
        initialCategory={initialCategory}
        initialTarget={initialTarget}
        bc1Targets={targets.bc1Targets}
        graduationTargets={targets.graduationTargets}
        bc2Targets={targets.bc2Targets}
        testingTargets={targets.testingTargets}
      />
    </Suspense>
  );
}

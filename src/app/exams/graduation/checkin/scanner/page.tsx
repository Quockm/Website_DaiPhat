import { Suspense } from "react";
import { requireModulePermission } from "@/lib/auth";
import { getGraduationCheckinSnapshot } from "@/lib/graduation-checkin-live";
import { GraduationScannerPcClient } from "@/components/exams/graduation/checkin/GraduationScannerPcClient";

export const dynamic = "force-dynamic";

export default async function GraduationCheckinScannerPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireModulePermission(["checkin_tot_nghiep", "tot_nghiep"]);
  const sp = await searchParams;
  const examDateParam =
    typeof sp?.examDate === "string" ? sp.examDate : undefined;

  const initialSnapshot = await getGraduationCheckinSnapshot({
    examDate: examDateParam,
  });

  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm font-semibold text-slate-500">
          Đang khởi tạo Máy Quét CCCD &amp; In Biên Lai Tốt Nghiệp...
        </div>
      }
    >
      <GraduationScannerPcClient initialSnapshot={initialSnapshot} />
    </Suspense>
  );
}

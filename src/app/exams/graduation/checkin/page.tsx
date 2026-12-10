import { Suspense } from "react";
import { requireModulePermission } from "@/lib/auth";
import { getGraduationCheckinSnapshot } from "@/lib/graduation-checkin-live";
import { GraduationAdminPcClient } from "@/components/exams/graduation/checkin/GraduationAdminPcClient";

export const dynamic = "force-dynamic";

export default async function GraduationCheckinAdminPage({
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
          Đang khởi tạo Máy Duyệt Hồ Sơ Checkin Tốt Nghiệp...
        </div>
      }
    >
      <GraduationAdminPcClient initialSnapshot={initialSnapshot} />
    </Suspense>
  );
}

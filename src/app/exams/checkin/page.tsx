import { Suspense } from "react";
import { requireModulePermission } from "@/lib/auth";
import { getLiveCheckinSnapshot } from "@/lib/testing-checkin-live";
import { TestingCheckinClient } from "@/components/exams/checkin/TestingCheckinClient";

export const dynamic = "force-dynamic";

export default async function TestingCheckinPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireModulePermission(["checkin_sat_hach", "sat_hach"]);
  const sp = await searchParams;
  const examDateParam =
    typeof sp?.examDate === "string" ? sp.examDate : undefined;

  const initialSnapshot = await getLiveCheckinSnapshot({
    examDate: examDateParam,
  });

  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm font-semibold text-slate-500">
          Đang khởi tạo bàn điều phối Checkin Sát Hạch...
        </div>
      }
    >
      <TestingCheckinClient initialSnapshot={initialSnapshot} />
    </Suspense>
  );
}

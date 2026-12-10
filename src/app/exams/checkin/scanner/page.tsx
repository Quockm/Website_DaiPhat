import { Suspense } from "react";
import { requireModulePermission } from "@/lib/auth";
import { getLiveCheckinSnapshot } from "@/lib/testing-checkin-live";
import type { GateStationMode } from "@/lib/testing-checkin-types";
import { TestingGateScannerClient } from "@/components/exams/checkin/TestingGateScannerClient";

export const dynamic = "force-dynamic";

export default async function TestingGateScannerPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireModulePermission(["checkin_sat_hach", "sat_hach"]);
  const sp = await searchParams;
  const examDateParam =
    typeof sp?.examDate === "string" ? sp.examDate : undefined;
  const stationParam =
    typeof sp?.station === "string" && sp.station.toUpperCase() === "TH"
      ? ("TH" as GateStationMode)
      : ("LT" as GateStationMode);

  const initialSnapshot = await getLiveCheckinSnapshot({
    examDate: examDateParam,
  });

  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm font-semibold text-slate-500">
          Đang khởi tạo Trạm Quét Cổng Checkin Sát Hạch...
        </div>
      }
    >
      <TestingGateScannerClient
        initialSnapshot={initialSnapshot}
        initialStation={stationParam}
      />
    </Suspense>
  );
}

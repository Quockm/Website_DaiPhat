import { getCars, getCarStats } from "@/actions/cars";
import { getSession } from "@/lib/auth";
import { isTienThanhOtoScopedRole, TIEN_THANH_CENTER_NAME } from "@/lib/permissions";
import CarsClient from "./CarsClient";

export const dynamic = "force-dynamic";

export default async function CarsPage({ searchParams }: { searchParams: Promise<any> }) {
  const [resolvedParams, session] = await Promise.all([searchParams, getSession()]);
  const isTienThanhOtoOnly = isTienThanhOtoScopedRole(session?.role);
  const center = isTienThanhOtoOnly
    ? TIEN_THANH_CENTER_NAME
    : resolvedParams?.center || "Đại Phát";
  const rawStatus = String(resolvedParams?.status || "all");
  const initialStatus = ["expired", "warning", "valid"].includes(rawStatus) ? rawStatus : "all";
  const [initialData, initialStats] = await Promise.all([
    getCars(1, 50, "", "all", initialStatus, "", center),
    getCarStats(center),
  ]);

  return (
    <div className="w-full min-w-0">
      <CarsClient 
        key={`${center}:${initialStatus}:${isTienThanhOtoOnly ? "tt" : "all"}`}
        initialCars={initialData.data} 
        initialTotal={initialData.totalRecords}
        initialPages={initialData.totalPages}
        initialStats={initialStats}
        initialCenter={center}
        initialStatus={initialStatus}
        isTienThanhOtoOnly={isTienThanhOtoOnly}
      />
    </div>
  );
}

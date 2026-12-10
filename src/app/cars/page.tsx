import { getCars, getCarStats } from "@/actions/cars";
import CarsClient from "./CarsClient";

export default async function CarsPage({ searchParams }: { searchParams: Promise<any> }) {
  const resolvedParams = await searchParams;
  const center = resolvedParams?.center || "Đại Phát";
  const rawStatus = String(resolvedParams?.status || "all");
  const initialStatus = ["expired", "warning", "valid"].includes(rawStatus) ? rawStatus : "all";
  const initialData = await getCars(1, 50, "", "all", initialStatus, "", center);
  const initialStats = await getCarStats(center);

  return (
    <div className="w-full min-w-0">
      <CarsClient 
        key={`${center}:${initialStatus}`}
        initialCars={initialData.data} 
        initialTotal={initialData.totalRecords}
        initialPages={initialData.totalPages}
        initialStats={initialStats}
        initialCenter={center}
        initialStatus={initialStatus}
      />
    </div>
  );
}

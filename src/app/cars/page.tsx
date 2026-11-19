import { getCars, getCarStats } from "@/actions/cars";
import CarsClient from "./CarsClient";

export default async function CarsPage({ searchParams }: { searchParams: Promise<any> }) {
  const resolvedParams = await searchParams;
  const center = resolvedParams?.center || "Đại Phát";
  const initialData = await getCars(1, 50, "", "all", "all", "", center);
  const initialStats = await getCarStats(center);

  return (
    <div className="w-full min-w-0">
      <CarsClient 
        key={center}
        initialCars={initialData.data} 
        initialTotal={initialData.totalRecords}
        initialPages={initialData.totalPages}
        initialStats={initialStats}
        initialCenter={center}
      />
    </div>
  );
}

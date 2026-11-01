import { getCars } from "@/actions/cars";
import HandoverClient from "./HandoverClient";

export default async function HandoverPage({ searchParams }: { searchParams: Promise<any> }) {
  const resolvedParams = await searchParams;
  const center = resolvedParams?.center || "Đại Phát";
  const initialCars = await getCars(1, 50, resolvedParams?.q || "", "all", "all", "all", center, "docs");
  
  return (
    <div className="p-6 max-w-[1400px] mx-auto">
      <HandoverClient 
        initialCars={initialCars.data}
        initialTotal={initialCars.totalRecords}
        initialPages={initialCars.totalPages}
        initialCenter={center}
        initialStats={{
          empty: initialCars.emptyCount || 0,
          partial: initialCars.partialCount || 0,
          full: initialCars.fullCount || 0,
          handover: initialCars.handoverCount || 0,
          confirmed: initialCars.confirmedCount || 0
        }}
      />
    </div>
  );
}

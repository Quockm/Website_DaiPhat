import { getDats } from "@/actions/cars";
import DatClient from "./DatClient";

export default async function DatPage({ searchParams }: { searchParams: Promise<any> }) {
  const resolvedParams = await searchParams;
  const initialDats = await getDats(1, 50, resolvedParams?.q || "");
  
  return (
    <div className="w-full min-w-0">
      <DatClient 
        initialDats={initialDats.data}
        initialTotal={initialDats.totalRecords}
        initialPages={initialDats.totalPages}
      />
    </div>
  );
}

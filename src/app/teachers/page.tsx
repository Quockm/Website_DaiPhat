import { getTeachers, getTeacherStats } from "@/actions/teachers";
import TeachersClient from "./TeachersClient";
import Link from "next/link";

export default async function TeachersPage({ searchParams }: { searchParams: Promise<{ center?: string }> }) {
  const params = await searchParams;
  const selectedCenter = params.center || 'Đại Phát';

  const initialData = await getTeachers(1, 50, "", "", "", selectedCenter);
  const initialStats = await getTeacherStats(selectedCenter);

  return (
    <div className="space-y-6">


      <TeachersClient 
        key={selectedCenter}
        initialTeachers={initialData.data} 
        initialTotal={initialData.totalRecords}
        initialPages={initialData.totalPages}
        initialStats={initialStats}
        selectedCenter={selectedCenter}
      />
    </div>
  );
}

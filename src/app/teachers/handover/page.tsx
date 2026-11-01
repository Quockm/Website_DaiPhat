import { getTeachers } from "@/actions/teachers";
import TeacherHandoverClient from "./TeacherHandoverClient";

export default async function TeacherHandoverPage({ searchParams }: { searchParams: Promise<any> }) {
  const resolvedParams = await searchParams;
  const center = resolvedParams?.center || "Đại Phát";
  const initialTeachers = await getTeachers(1, 50, resolvedParams?.q || "", "all", "all", center, "Giáo viên");
  
  return (
    <div className="p-6 max-w-[1400px] mx-auto">
      <TeacherHandoverClient 
        initialTeachers={initialTeachers.data}
        initialTotal={initialTeachers.totalRecords}
        initialPages={initialTeachers.totalPages}
        initialCenter={center}
        initialStats={{
          empty: initialTeachers.emptyCount || 0,
          partial: initialTeachers.partialCount || 0,
          full: initialTeachers.fullCount || 0,
          handover: initialTeachers.handoverCount || 0,
          confirmed: initialTeachers.confirmedCount || 0
        }}
      />
    </div>
  );
}

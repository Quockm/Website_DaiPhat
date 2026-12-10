import { getTeachers, getTeacherStats } from "@/actions/teachers";
import TeachersClient from "./TeachersClient";
import Link from "next/link";

export default async function TeachersPage({ searchParams }: { searchParams: Promise<{ center?: string; expiry?: string }> }) {
  const params = await searchParams;
  const selectedCenter = params.center || 'Đại Phát';
  const rawExpiry = String(params?.expiry || "all");
  const initialExpiry = ["expired", "expiringSoon", "valid"].includes(rawExpiry) ? rawExpiry : "all";

  const initialData = await getTeachers(1, 50, "", "", "", selectedCenter, "Giáo viên", false, initialExpiry);
  const initialStats = await getTeacherStats(selectedCenter);

  return (
    <div className="space-y-6">


      <TeachersClient 
        key={`${selectedCenter}:${initialExpiry}`}
        initialTeachers={initialData.data} 
        initialTotal={initialData.totalRecords}
        initialPages={initialData.totalPages}
        initialStats={initialStats}
        selectedCenter={selectedCenter}
        initialExpiry={initialExpiry}
      />
    </div>
  );
}

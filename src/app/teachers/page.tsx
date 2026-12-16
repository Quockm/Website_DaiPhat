import { getTeachers, getTeacherStats } from "@/actions/teachers";
import { getSession } from "@/lib/auth";
import { isTienThanhOtoScopedRole, TIEN_THANH_CENTER_NAME } from "@/lib/permissions";
import TeachersClient from "./TeachersClient";

export const dynamic = "force-dynamic";

export default async function TeachersPage({ searchParams }: { searchParams: Promise<{ center?: string; expiry?: string }> }) {
  const [params, session] = await Promise.all([searchParams, getSession()]);
  const isTienThanhOtoOnly = isTienThanhOtoScopedRole(session?.role);
  const selectedCenter = isTienThanhOtoOnly
    ? TIEN_THANH_CENTER_NAME
    : params.center || 'Đại Phát';
  const rawExpiry = String(params?.expiry || "all");
  const initialExpiry = ["expired", "expiringSoon", "valid"].includes(rawExpiry) ? rawExpiry : "all";

  const [initialData, initialStats] = await Promise.all([
    getTeachers(1, 50, "", "", "", selectedCenter, "Giáo viên", false, initialExpiry),
    getTeacherStats(selectedCenter),
  ]);

  return (
    <div className="space-y-6">
      <TeachersClient 
        key={`${selectedCenter}:${initialExpiry}:${isTienThanhOtoOnly ? "tt" : "all"}`}
        initialTeachers={initialData.data} 
        initialTotal={initialData.totalRecords}
        initialPages={initialData.totalPages}
        initialStats={initialStats}
        selectedCenter={selectedCenter}
        initialExpiry={initialExpiry}
        isTienThanhOtoOnly={isTienThanhOtoOnly}
      />
    </div>
  );
}

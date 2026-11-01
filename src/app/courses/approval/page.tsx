import { getPendingApprovalCourses } from "@/actions/admissions";
import ApprovalListClient from "@/components/admissions/ApprovalListClient";

export const dynamic = "force-dynamic";

export default async function ApprovalListPage() {
  const courses = await getPendingApprovalCourses();
  return <ApprovalListClient initialCourses={courses} />;
}

import StudentsClient from "./StudentsClient";
import { getStudents, getCourseList } from "@/actions/students";
import { getSession } from "@/lib/auth";
import { getLiveRbacMatrix } from "@/lib/rbac-server";
import { isRoleAllowedForModule } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function StudentsPage() {
  const [initialData, courseList, session, matrix] = await Promise.all([
    getStudents(1, 50, "", "", "B"),
    getCourseList(),
    getSession(),
    getLiveRbacMatrix(),
  ]);

  const canEditTraining = session
    ? isRoleAllowedForModule(session.role, "dao_tao_khoa", matrix)
    : false;
  const canEditInvoice = session
    ? isRoleAllowedForModule(session.role, "hoa_don_dien_tu", matrix)
    : false;

  return (
    <div className="space-y-6">
      <StudentsClient 
        initialStudents={initialData.data} 
        initialTotal={initialData.totalRecords}
        initialCompleted={initialData.completedRecords}
        initialIncomplete={initialData.incompleteRecords}
        initialPages={initialData.totalPages}
        courseList={courseList}
        canEditTraining={canEditTraining}
        canEditInvoice={canEditInvoice}
      />
    </div>
  );
}

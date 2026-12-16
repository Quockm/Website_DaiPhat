import {
  getCoursesForAdmissions,
  getWaitingListStudents,
  getCurrentAdmissionRecorder,
} from "@/actions/admissions";
import { getSession } from "@/lib/auth";
import { isTienThanhOtoScopedRole } from "@/lib/permissions";
import OtoAdmissionsClient from "@/components/admissions/OtoAdmissionsClient";

export const dynamic = "force-dynamic";

export default async function OtoAdmissionsPage() {
  const [session, courses, waitingList, currentRecorder] = await Promise.all([
    getSession(),
    getCoursesForAdmissions("OTO"),
    getWaitingListStudents(),
    getCurrentAdmissionRecorder(),
  ]);
  const isTienThanhOtoOnly = isTienThanhOtoScopedRole(session?.role);

  return (
    <OtoAdmissionsClient
      initialCourses={courses}
      initialWaitingList={waitingList}
      currentRecorder={currentRecorder}
      isTienThanhOtoOnly={isTienThanhOtoOnly}
    />
  );
}

import {
  getCoursesForAdmissions,
  getWaitingListStudents,
  getCurrentAdmissionRecorder,
} from "@/actions/admissions";
import MotoAdmissionsClient from "@/components/admissions/MotoAdmissionsClient";

export const dynamic = "force-dynamic";

export default async function MotoAdmissionsPage() {
  const [courses, waitingList, currentRecorder] = await Promise.all([
    getCoursesForAdmissions("MOTO"),
    getWaitingListStudents(),
    getCurrentAdmissionRecorder(),
  ]);

  return (
    <MotoAdmissionsClient
      initialCourses={courses}
      initialWaitingList={waitingList}
      currentRecorder={currentRecorder}
    />
  );
}

import {
  getCoursesForAdmissions,
  getWaitingListStudents,
  getCurrentAdmissionRecorder,
} from "@/actions/admissions";
import OtoAdmissionsClient from "@/components/admissions/OtoAdmissionsClient";

export const dynamic = "force-dynamic";

export default async function OtoAdmissionsPage() {
  const [courses, waitingList, currentRecorder] = await Promise.all([
    getCoursesForAdmissions("OTO"),
    getWaitingListStudents(),
    getCurrentAdmissionRecorder(),
  ]);

  return (
    <OtoAdmissionsClient
      initialCourses={courses}
      initialWaitingList={waitingList}
      currentRecorder={currentRecorder}
    />
  );
}

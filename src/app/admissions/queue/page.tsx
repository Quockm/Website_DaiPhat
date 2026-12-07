import {
  getCoursesForAdmissions,
  getWaitingListStudents,
  getCurrentAdmissionRecorder,
} from "@/actions/admissions";
import AdmissionQueueClient from "@/components/admissions/AdmissionQueueClient";

export const dynamic = "force-dynamic";

export default async function AdmissionQueuePage() {
  const [motoCourses, otoCourses, waitingList, currentRecorder] = await Promise.all([
    getCoursesForAdmissions("MOTO"),
    getCoursesForAdmissions("OTO"),
    getWaitingListStudents(),
    getCurrentAdmissionRecorder(),
  ]);

  return (
    <AdmissionQueueClient
      initialWaitingList={waitingList}
      enrollingCourses={[...motoCourses, ...otoCourses]}
      currentRecorder={currentRecorder}
    />
  );
}

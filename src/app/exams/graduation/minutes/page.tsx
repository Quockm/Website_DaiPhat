import { GraduationMinutesClient } from "@/components/exams/graduation/GraduationMinutesClient";
import { getGraduationMinutesCandidates } from "@/actions/graduation/minutes.actions";

export const dynamic = "force-dynamic";

export default async function GraduationMinutesPage() {
  const initial = await getGraduationMinutesCandidates();

  return (
    <div className="w-full min-w-0">
      <GraduationMinutesClient
        initialStudents={initial.students}
        initialCourses={initial.courses}
        initialExamDates={initial.examDates}
        initialTheoryMaxScores={initial.theoryMaxScores}
      />
    </div>
  );
}

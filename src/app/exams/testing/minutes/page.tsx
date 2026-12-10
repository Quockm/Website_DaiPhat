import { requireModulePermission } from "@/lib/auth";
import { TestingWorkflowBar } from "@/components/exams/testing/TestingWorkflowBar";
import { TestingMinutesClient } from "@/components/exams/testing/TestingMinutesClient";
import {
  getTestingCatalogItems,
  getTestingMinutesExamDates,
  getTestingMinutesStudents,
  getTestingMinutesSystemStatus,
  listTestingArchiveRecords,
} from "@/lib/testing-minutes";

export const dynamic = "force-dynamic";

export default async function TestingMinutesPage() {
  await requireModulePermission(["sat_hach"]);

  const [initialStatus, examDatesRes, catalogRes, initialArchives] =
    await Promise.all([
      getTestingMinutesSystemStatus(),
      getTestingMinutesExamDates(),
      getTestingCatalogItems(),
      listTestingArchiveRecords({ limit: 100 }),
    ]);

  const dateOptions = examDatesRes.date_options || [];
  const defaultExamDate = dateOptions[0]?.value || "";
  const initialStudentsRes = defaultExamDate
    ? await getTestingMinutesStudents({
        examDateParam: defaultExamDate,
        subsystem: "ALL",
        limit: 1000,
      })
    : { students: [] };

  return (
    <div className="w-full min-w-0">
      <TestingWorkflowBar />
      <TestingMinutesClient
        initialStatus={initialStatus}
        initialDateOptions={dateOptions}
        initialDefaultExamDate={defaultExamDate}
        initialStudents={initialStudentsRes.students || []}
        initialDonViItems={catalogRes.donViItems}
        initialSanThiItems={catalogRes.sanThiItems}
        initialArchives={initialArchives}
      />
    </div>
  );
}

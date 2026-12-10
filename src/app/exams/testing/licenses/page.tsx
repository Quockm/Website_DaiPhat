import { LicensesClient } from "@/components/exams/testing/LicensesClient";
import { TestingWorkflowBar } from "@/components/exams/testing/TestingWorkflowBar";

export const dynamic = "force-dynamic";

export default function TestingLicensesPage() {
  return (
    <div className="w-full min-w-0 space-y-4">
      <TestingWorkflowBar />
      <LicensesClient />
    </div>
  );
}

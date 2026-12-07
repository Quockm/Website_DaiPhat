import { TestingEligibilityTab } from "@/components/exams/testing/TestingEligibilityTab";
import { TestingWorkflowBar } from "@/components/exams/testing/TestingWorkflowBar";

export default function TestingEligibilityPage() {
  return (
    <div className="w-full min-w-0">
      <TestingWorkflowBar />
      <TestingEligibilityTab />
    </div>
  );
}

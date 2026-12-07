import { ScoresTab } from "@/components/exams/testing/ScoresTab";
import { TestingResultsNav } from "@/components/exams/testing/TestingResultsNav";
import { TestingWorkflowBar } from "@/components/exams/testing/TestingWorkflowBar";

export default function TestingScoresPage() {
  return (
    <div className="w-full min-w-0 space-y-4">
      <TestingWorkflowBar />
      <TestingResultsNav />
      <ScoresTab />
    </div>
  );
}

import { ScoresTab } from "@/components/exams/testing/ScoresTab";
import { TestingResultsNav } from "@/components/exams/testing/TestingResultsNav";

export default function TestingScoresPage() {
  return (
    <div className="w-full min-w-0 space-y-4">
      <TestingResultsNav />
      <ScoresTab />
    </div>
  );
}

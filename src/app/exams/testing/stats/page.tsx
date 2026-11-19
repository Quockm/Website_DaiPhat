import { StatsTab } from "@/components/exams/testing/StatsTab";
import { TestingResultsNav } from "@/components/exams/testing/TestingResultsNav";

export default function TestingStatsPage() {
  return (
    <div className="w-full min-w-0 space-y-4">
      <TestingResultsNav />
      <StatsTab />
    </div>
  );
}

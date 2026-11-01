import { StatsTab } from "@/components/exams/testing/StatsTab";

export default function TestingStatsPage() {
  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <StatsTab />
      </div>
    </div>
  );
}

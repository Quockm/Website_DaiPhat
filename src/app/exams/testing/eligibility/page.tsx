import { TestingEligibilityTab } from "@/components/exams/testing/TestingEligibilityTab";

export default function TestingEligibilityPage() {
  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <TestingEligibilityTab />
      </div>
    </div>
  );
}

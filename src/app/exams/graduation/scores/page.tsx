import { GraduationScoresTab } from "@/components/exams/graduation/GraduationScoresTab";

export default function GraduationScoresPage() {
  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <GraduationScoresTab />
      </div>
    </div>
  );
}

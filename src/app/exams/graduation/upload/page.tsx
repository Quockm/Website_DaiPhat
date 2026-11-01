import { GraduationUploadTab } from "@/components/exams/graduation/GraduationUploadTab";

export default function GraduationUploadPage() {
  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <GraduationUploadTab />
      </div>
    </div>
  );
}

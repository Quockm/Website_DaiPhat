import { PrintExportTab } from "@/components/exams/testing/PrintExportTab";

export default function TestingPrintPage() {
  return (
    <div className="w-full min-w-0 max-w-[1600px] mx-auto space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <PrintExportTab />
      </div>
    </div>
  );
}

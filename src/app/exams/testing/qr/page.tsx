import { QRManagementTab } from "@/components/exams/testing/QRManagementTab";

export default function TestingQRPage() {
  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <QRManagementTab />
      </div>
    </div>
  );
}

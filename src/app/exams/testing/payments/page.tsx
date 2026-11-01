import { PaymentTickTab } from "@/components/exams/testing/PaymentTickTab";

export default function TestingPaymentsPage() {
  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <PaymentTickTab />
      </div>
    </div>
  );
}

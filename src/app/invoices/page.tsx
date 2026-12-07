import InvoicesClient from "./InvoicesClient";
import { getEInvoices } from "@/actions/invoices";

export const dynamic = "force-dynamic";

export default async function InvoicesPage() {
  const initialRes = await getEInvoices({
    phanLoai: "ALL",
    page: 1,
    pageSize: 100,
  });

  return (
    <div className="w-full min-w-0">
      <InvoicesClient
        initialRecords={initialRes.data}
        initialStats={initialRes.stats}
        initialMonths={initialRes.availableMonths}
        initialTotalPages={initialRes.totalPages}
      />
    </div>
  );
}

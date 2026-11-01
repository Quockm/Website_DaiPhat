import { getStaffs } from "@/actions/hr";
import StaffListClient from "./StaffListClient";

export default async function StaffListPage() {
  const initialData = await getStaffs(1, 50, "", "all");

  return (
      <StaffListClient 
        initialStaffs={initialData.data} 
        initialTotal={initialData.totalRecords}
        initialPages={initialData.totalPages}
      />
  );
}

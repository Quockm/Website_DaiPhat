import { getZaloGroupDashboardData } from "@/actions/zalo-groups";
import ZaloGroupsClient from "./ZaloGroupsClient";

export const dynamic = "force-dynamic";

export default async function ZaloGroupsPage() {
  const data = await getZaloGroupDashboardData();
  return <ZaloGroupsClient initialData={data} />;
}

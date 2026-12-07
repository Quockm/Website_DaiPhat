import { getZaloAiDashboardData } from "@/actions/zalo-ai";
import AiBotClient from "./AiBotClient";

export const dynamic = "force-dynamic";

export default async function ZaloAiBotPage() {
  const data = await getZaloAiDashboardData();
  return <AiBotClient initialData={data} />;
}

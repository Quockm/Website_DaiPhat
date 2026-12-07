import LogbookClient from "./LogbookClient";
import { getLogbookCourseOverview } from "@/actions/records";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LogbookPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [overview, session, sp] = await Promise.all([
    getLogbookCourseOverview(),
    getSession(),
    searchParams,
  ]);

  return (
    <LogbookClient
      initialOverview={overview}
      isAdmin={session?.role === "Admin"}
      initialTab={sp?.tab === "logs" ? "LOGS" : "OVERVIEW"}
    />
  );
}

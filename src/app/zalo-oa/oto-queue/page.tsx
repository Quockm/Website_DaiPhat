import { getZaloQueue } from "@/actions/zalo";
import QueueClient from "./QueueClient";

export const dynamic = "force-dynamic";

export default async function OtoQueuePage() {
  const queue = await getZaloQueue();

  return (
    <div className="w-full min-w-0">
      <QueueClient initialQueue={queue} />
    </div>
  );
}

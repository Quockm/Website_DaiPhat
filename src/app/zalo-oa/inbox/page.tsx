import InboxClient from "./InboxClient";
import {
  getZaloConversations,
  getZaloQuickReplies,
} from "@/actions/zalo-chat";

export const dynamic = "force-dynamic";

export default async function ZaloInboxPage() {
  const [conversations, quickReplies] = await Promise.all([
    getZaloConversations(),
    getZaloQuickReplies(),
  ]);

  return (
    <div className="w-full min-w-0">
      <InboxClient
        initialConversations={conversations}
        initialQuickReplies={quickReplies}
      />
    </div>
  );
}

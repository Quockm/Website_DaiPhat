import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { requireAuth } from "@/lib/auth";
import { getDbConnection } from "@/lib/db";
import { canReceiveZaloAlerts } from "@/lib/permissions";
import { getLiveRbacMatrix } from "@/lib/rbac-server";
import { getLiveUserNotificationFlags } from "@/lib/notification-prefs-server";
import { ensureZaloChatSchema, syncRecentZaloFollowers } from "@/actions/zalo-chat";

export const dynamic = "force-dynamic";

let lastBackgroundSyncAt = 0;
let isSyncingNow = false;

export async function GET() {
  let session;
  try {
    session = await requireAuth();
  } catch {
    return NextResponse.json(
      { ok: false, enabled: false, unreadConversations: 0, unreadMessages: 0, items: [] },
      { status: 401 }
    );
  }

  const [rbacMatrix, notifFlags] = await Promise.all([
    getLiveRbacMatrix(),
    getLiveUserNotificationFlags(session),
  ]);
  if (!notifFlags.zalo || !canReceiveZaloAlerts(session.role, rbacMatrix)) {
    return NextResponse.json({
      ok: true,
      enabled: false,
      unreadConversations: 0,
      unreadMessages: 0,
      latestSignature: "",
      items: [],
    });
  }

  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloChatSchema(pool);

    // Tự động kéo tin mới từ Zalo OpenAPI ở chế độ nền (tối đa mỗi 15 giây / toàn máy chủ)
    const now = Date.now();
    if (!isSyncingNow && now - lastBackgroundSyncAt > 15_000) {
      lastBackgroundSyncAt = now;
      isSyncingNow = true;
      syncRecentZaloFollowers({ silent: true, maxConversations: 10 })
        .catch(() => {})
        .finally(() => {
          isSyncingNow = false;
        });
    }

    const [summaryRes, listRes] = await Promise.all([
      pool.request().query(`
        SELECT
          COUNT(*) AS UnreadConversations,
          ISNULL(SUM(UnreadCount), 0) AS UnreadMessages
        FROM ZaloOA_Conversations
        WHERE UnreadCount > 0
      `),
      pool.request().query(`
        SELECT TOP 15
          ZaloUserId,
          DisplayName,
          AvatarUrl,
          LinkedPhone,
          CustomerTag,
          LastMessagePreview,
          UnreadCount,
          LastMessageAt
        FROM ZaloOA_Conversations
        WHERE UnreadCount > 0
        ORDER BY LastMessageAt DESC, ID DESC
      `),
    ]);

    const unreadConversations = Number(summaryRes.recordset[0]?.UnreadConversations || 0);
    const unreadMessages = Number(summaryRes.recordset[0]?.UnreadMessages || 0);

    const items = listRes.recordset.map((r: any) => ({
      zaloUserId: String(r.ZaloUserId || ""),
      displayName: String(r.DisplayName || "Khách hàng Zalo"),
      avatarUrl: r.AvatarUrl ? String(r.AvatarUrl) : null,
      linkedPhone: r.LinkedPhone ? String(r.LinkedPhone) : null,
      customerTag: String(r.CustomerTag || "Chưa phân loại"),
      preview: String(r.LastMessagePreview || ""),
      unreadCount: Number(r.UnreadCount || 1),
      lastMessageAt: r.LastMessageAt ? new Date(r.LastMessageAt).toISOString() : null,
    }));

    const top = items[0];
    const latestSignature = top
      ? `${top.zaloUserId}:${unreadMessages}:${top.lastMessageAt || ""}`
      : "";

    return NextResponse.json({
      ok: true,
      enabled: true,
      unreadConversations,
      unreadMessages,
      latestSignature,
      items,
    });
  } catch (err: any) {
    console.error("[API Zalo Unread] Error:", err);
    return NextResponse.json(
      { ok: false, enabled: true, unreadConversations: 0, unreadMessages: 0, items: [] },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  let session;
  try {
    session = await requireAuth();
  } catch {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const [rbacMatrix, notifFlags] = await Promise.all([
    getLiveRbacMatrix(),
    getLiveUserNotificationFlags(session),
  ]);
  if (!notifFlags.zalo || !canReceiveZaloAlerts(session.role, rbacMatrix)) {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "");
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloChatSchema(pool);

    if (action === "mark_all_read") {
      await pool
        .request()
        .query("UPDATE ZaloOA_Conversations SET UnreadCount = 0 WHERE UnreadCount > 0");
      return NextResponse.json({ ok: true });
    }

    if (action === "mark_read" && body?.zaloUserId) {
      await pool
        .request()
        .input("UserId", sql.NVarChar(100), String(body.zaloUserId))
        .query(
          "UPDATE ZaloOA_Conversations SET UnreadCount = 0 WHERE ZaloUserId = @UserId AND UnreadCount > 0"
        );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, message: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Server error" },
      { status: 500 }
    );
  }
}

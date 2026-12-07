import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getLiveRbacMatrix } from "@/lib/rbac-server";
import {
  getNotificationsForUser,
  markEventNotificationsRead,
} from "@/lib/system-notifications";
import { triggerOpportunisticDemo1Sync } from "@/lib/testing-checkin-sync";

export const dynamic = "force-dynamic";

export async function GET() {
  let session;
  try {
    session = await requireAuth();
  } catch {
    return NextResponse.json(
      { ok: false, pinnedItems: [], eventItems: [], totalBadgeCount: 0 },
      { status: 401 }
    );
  }

  triggerOpportunisticDemo1Sync();

  try {
    const rbacMatrix = await getLiveRbacMatrix();
    const data = await getNotificationsForUser(session, rbacMatrix);
    return NextResponse.json({
      ok: true,
      ...data,
    });
  } catch (err: any) {
    console.error("[API System Notifications] Error:", err);
    return NextResponse.json(
      { ok: false, pinnedItems: [], eventItems: [], totalBadgeCount: 0 },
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

  try {
    const body = await request.json().catch(() => ({}));
    const ids = Array.isArray(body?.ids)
      ? body.ids.map((n: any) => Number(n)).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];

    await markEventNotificationsRead(session.id, ids);
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Server error" },
      { status: 500 }
    );
  }
}

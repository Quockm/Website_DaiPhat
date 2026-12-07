import { NextRequest, NextResponse } from "next/server";
import { syncPendingFilesToNas, testNasConnection } from "@/lib/storage";
import { requireRoles } from "@/lib/auth";
import {
  attachNasDeviceCookie,
  buildNasAccessDeniedResponse,
  checkNasDeviceAccess,
} from "@/lib/nas-access-control";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = await requireRoles(["Admin", "Đào tạo", "Lưu trữ"]);
    const access = await checkNasDeviceAccess(request, session);
    if (!access.authorized) {
      return buildNasAccessDeniedResponse(access, session);
    }
    const status = await testNasConnection();
    return attachNasDeviceCookie(
      NextResponse.json(status, { status: status.ok ? 200 : 503 }),
      access.identity
    );
  } catch (err: any) {
    return NextResponse.json({ ok: false, message: err?.message || "Forbidden" }, { status: 403 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireRoles(["Admin", "Đào tạo", "Lưu trữ"]);
    const access = await checkNasDeviceAccess(request, session);
    if (!access.authorized) {
      return buildNasAccessDeniedResponse(access, session);
    }
    const syncResult = await syncPendingFilesToNas();
    const status = await testNasConnection();
    return attachNasDeviceCookie(
      NextResponse.json({
        ...status,
        syncResult,
      }),
      access.identity
    );
  } catch (err: any) {
    return NextResponse.json({ ok: false, message: err?.message || "Forbidden" }, { status: 403 });
  }
}

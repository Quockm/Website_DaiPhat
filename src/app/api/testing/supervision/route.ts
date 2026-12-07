import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import {
  getArchivedCheckinData,
  syncDemo1CheckinToDb,
  reassignArchivedCheckinExamDate,
} from "@/lib/testing-checkin-sync";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireModulePermission("sat_hach");
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Không có quyền truy cập phân hệ Sát hạch" },
      { status: 403 }
    );
  }

  try {
    const examDate = req.nextUrl.searchParams.get("examDate") || undefined;
    const forceSync = req.nextUrl.searchParams.get("sync") === "1";

    if (forceSync) {
      await syncDemo1CheckinToDb({ force: true });
    }

    const data = await getArchivedCheckinData({
      examDate,
      autoSyncIfFresh: !forceSync,
    });
    return NextResponse.json({ success: true, ...data });
  } catch (err: any) {
    console.error("GET /api/testing/supervision error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Lỗi tải lịch sử Check-in Sát hạch" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireModulePermission("sat_hach");
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Không có quyền truy cập phân hệ Sát hạch" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "");

    if (action === "sync_now") {
      const overrideExamDate = body?.overrideExamDate
        ? String(body.overrideExamDate).trim()
        : undefined;
      const res = await syncDemo1CheckinToDb({
        force: true,
        overrideExamDate,
      });
      return NextResponse.json(res);
    }

    if (action === "reassign_date") {
      const fromDate = String(body?.fromDate || "").trim();
      const toDate = String(body?.toDate || "").trim();
      const res = await reassignArchivedCheckinExamDate(fromDate, toDate);
      return NextResponse.json(res);
    }

    return NextResponse.json(
      {
        success: false,
        error:
          "Hệ thống này chỉ lưu trữ & đối soát lịch sử Check-in từ DEMO1 (việc Check-in được thực hiện trên website Check-in riêng).",
      },
      { status: 400 }
    );
  } catch (err: any) {
    console.error("POST /api/testing/supervision error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Lỗi xử lý đồng bộ Check-in" },
      { status: 500 }
    );
  }
}

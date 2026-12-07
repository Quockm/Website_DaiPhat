import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import { syncStudentsToGoogleSheet } from "@/lib/testing-supervision";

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
    const payload = await req.json();
    const result = await syncStudentsToGoogleSheet({
      scheduleId: payload?.scheduleId ? String(payload.scheduleId) : undefined,
      examDate: payload?.examDate ? String(payload.examDate) : undefined,
      sttByOrder: Boolean(payload?.stt_by_order),
      clearCheckin: Boolean(payload?.clear_checkin),
    });

    return NextResponse.json(result);
  } catch (err: any) {
    console.error("GS Sync Error:", err);
    return NextResponse.json(
      { error: err?.message || "Lỗi đồng bộ Google Sheets" },
      { status: 500 }
    );
  }
}

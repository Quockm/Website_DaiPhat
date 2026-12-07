import { NextRequest, NextResponse } from "next/server";
import {
  getKqshResults,
  saveKqshResults,
  reprocessScheduleKqsh,
  deleteKqshResults,
} from "@/actions/exam-schedules.actions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const scheduleId = Number(req.nextUrl.searchParams.get("scheduleId") || 0);
  if (!scheduleId) {
    return NextResponse.json({ success: false, error: "Thiếu scheduleId" }, { status: 400 });
  }
  const res = await getKqshResults(scheduleId);
  return NextResponse.json(res, { status: res.success ? 200 : 500 });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body?.action || "save");
    const scheduleId = Number(body?.scheduleId || 0);

    if (!scheduleId) {
      return NextResponse.json({ success: false, error: "Thiếu mã kỳ Sát hạch (scheduleId)" }, { status: 400 });
    }

    if (action === "save") {
      const results = Array.isArray(body?.results) ? body.results : [];
      const res = await saveKqshResults(scheduleId, results);
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    if (action === "reprocess") {
      const res = await reprocessScheduleKqsh(scheduleId);
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    if (action === "delete") {
      const res = await deleteKqshResults(scheduleId);
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    return NextResponse.json({ success: false, error: "Action không hợp lệ" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Lỗi xử lý KQSH" },
      { status: 500 }
    );
  }
}

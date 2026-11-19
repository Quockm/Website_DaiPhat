import { NextRequest, NextResponse } from "next/server";
import {
  getSupervisionSnapshot,
  updateCheckinRowStatus,
  manualAddCheckinRow,
  clearCheckinSheetRows,
} from "@/lib/testing-supervision";

export async function GET(req: NextRequest) {
  try {
    const force = req.nextUrl.searchParams.get("force") === "1";
    const examDate = req.nextUrl.searchParams.get("examDate") || undefined;
    const data = await getSupervisionSnapshot({ force, examDate });
    return NextResponse.json(data);
  } catch (err: any) {
    console.error("GET /api/testing/supervision error:", err);
    return NextResponse.json(
      { error: err?.message || "Lỗi tải dữ liệu giám sát Sát hạch" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body?.action;

    if (action === "update_status") {
      const idx = Number(body?.idx);
      const newStatus = String(body?.new_status ?? "");
      const res = await updateCheckinRowStatus(idx, newStatus);
      return NextResponse.json(res);
    }

    if (action === "manual_add") {
      const cccd = String(body?.cccd || "");
      const mode = String(body?.mode || "LT").toUpperCase() === "TH" ? "TH" : "LT";
      const res = await manualAddCheckinRow(cccd, mode);
      return NextResponse.json(res);
    }

    if (action === "clear_checkin") {
      const res = await clearCheckinSheetRows();
      return NextResponse.json(res);
    }

    return NextResponse.json(
      { error: "Action không hợp lệ" },
      { status: 400 }
    );
  } catch (err: any) {
    console.error("POST /api/testing/supervision error:", err);
    return NextResponse.json(
      { error: err?.message || "Lỗi xử lý yêu cầu giám sát" },
      { status: 500 }
    );
  }
}


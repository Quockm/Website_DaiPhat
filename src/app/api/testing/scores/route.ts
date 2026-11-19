import { NextRequest, NextResponse } from "next/server";
import {
  searchStudentForScoring,
  getRecentScoredStudents,
  saveStudentSectionScore,
} from "@/lib/testing-supervision";

export async function GET(req: NextRequest) {
  try {
    const examDate = req.nextUrl.searchParams.get("examDate") || undefined;
    const isHistory = req.nextUrl.searchParams.get("history") === "1";

    if (isHistory) {
      const data = await getRecentScoredStudents(examDate);
      return NextResponse.json({ success: true, history: data });
    }

    const q = req.nextUrl.searchParams.get("q") || "";
    const result = await searchStudentForScoring(q, examDate);
    if (!result.success) {
      return NextResponse.json(result, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (err: any) {
    console.error("GET /api/testing/scores error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Lỗi tra cứu học viên" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const cccd = String(body?.cccd || "");
    const section = String(body?.section || "").toUpperCase() as "LT" | "HINH" | "DUONG";
    const score = String(body?.score ?? "");
    const result = String(body?.result ?? "");

    const res = await saveStudentSectionScore({ cccd, section, score, result });
    return NextResponse.json(res);
  } catch (err: any) {
    console.error("POST /api/testing/scores error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Lỗi lưu điểm sát hạch" },
      { status: 500 }
    );
  }
}


import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import { getStudentPortraitBufferByCccd } from "@/lib/testing-minutes";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    await requireModulePermission(["checkin_sat_hach", "sat_hach", "cap_bang"]);
    const cccd = String(req.nextUrl.searchParams.get("cccd") || "").trim();
    if (!cccd) {
      return new NextResponse("Missing cccd", { status: 400 });
    }
    const buf = await getStudentPortraitBufferByCccd(cccd);
    if (!buf) {
      return new NextResponse("Portrait not found", { status: 404 });
    }
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch {
    return new NextResponse("Server error", { status: 500 });
  }
}

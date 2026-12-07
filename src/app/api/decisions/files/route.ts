import { NextRequest, NextResponse } from "next/server";
import { listStorageFiles } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const courseId = searchParams.get("courseId");

    if (!courseId) {
      return NextResponse.json({ error: "Missing courseId" }, { status: 400 });
    }

    const safeCourseId = courseId.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    const files = await listStorageFiles(`Quyet_dinh/${safeCourseId}`);

    return NextResponse.json({ files });
  } catch (error: any) {
    console.error("Error fetching decision files:", error);
    return NextResponse.json({ error: "Không thể tải danh sách file." }, { status: 500 });
  }
}

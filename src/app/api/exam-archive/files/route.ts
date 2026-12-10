import { NextRequest, NextResponse } from "next/server";
import { listStorageFiles } from "@/lib/storage";

export const dynamic = "force-dynamic";

const ALLOWED_CATS = new Set(["BC1", "TOT_NGHIEP", "BC2", "SAT_HACH"]);

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const category = (searchParams.get("category") || "").trim().toUpperCase();
    const targetId = (searchParams.get("targetId") || "").trim();

    if (!ALLOWED_CATS.has(category) || !targetId) {
      return NextResponse.json(
        { error: "Thiếu phân loại hoặc mã lưu trữ." },
        { status: 400 }
      );
    }

    const safeTarget = targetId.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    const folderPath =
      category === "BC1"
        ? `Quyet_dinh/${safeTarget}`
        : `Luu_Tru_Ho_So_Thi/${category}/${safeTarget}`;
    const files = await listStorageFiles(folderPath);

    return NextResponse.json({ files });
  } catch (error) {
    console.error("Error listing report archive files:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách tệp lưu trữ." },
      { status: 500 }
    );
  }
}

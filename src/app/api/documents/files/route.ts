import { NextResponse } from "next/server";
import { listStorageFiles } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [congVanFiles, quyetDinhFiles] = await Promise.all([
      listStorageFiles("Luu_Tru_Cong_van/Cong_van_chung", { stripTimestampPrefix: true }),
      listStorageFiles("Luu_Tru_Cong_van/Quyet_dinh_chung", { stripTimestampPrefix: true }),
    ]);

    return NextResponse.json({ congVanFiles, quyetDinhFiles });
  } catch (error: any) {
    console.error("Error fetching document files:", error);
    return NextResponse.json({ error: "Không thể tải danh sách file." }, { status: 500 });
  }
}

import path from "path";
import sql from "mssql";
import { NextRequest, NextResponse } from "next/server";
import { getDbConnection } from "@/lib/db";
import {
  deleteStorageFile,
  listStorageFiles,
  uploadFile,
} from "@/lib/storage";

const ALLOWED_CATS = new Set(["BC1", "TOT_NGHIEP", "BC2", "SAT_HACH"]);

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;
    const category = String(formData.get("category") || "")
      .trim()
      .toUpperCase();
    const targetId = String(formData.get("targetId") || "").trim();
    const docId = String(formData.get("docId") || "").trim();

    if (!file || !ALLOWED_CATS.has(category) || !targetId || !docId) {
      return NextResponse.json(
        { error: "Thiếu dữ liệu tải lên." },
        { status: 400 }
      );
    }

    const safeTarget = targetId.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    const safeDocId = docId.replace(/[^a-zA-Z0-9.\-_]/g, "");
    const ext = path.extname(file.name) || ".pdf";
    const folderPath =
      category === "BC1"
        ? `Quyet_dinh/${safeTarget}`
        : `Luu_Tru_Ho_So_Thi/${category}/${safeTarget}`;

    const existing = await listStorageFiles(folderPath);
    for (const oldFile of existing) {
      if (oldFile.name.startsWith(`${safeDocId}.`)) {
        await deleteStorageFile(oldFile.id).catch(() => {});
      }
    }

    const result = await uploadFile(file, folderPath, safeDocId, {
      exactFileName: `${safeDocId}${ext}`,
    });

    // Tự động đánh dấu HasBC1 = 1 khi tải lên BC1_Ho_So_Khoa cho khóa
    if (category === "BC1" && safeDocId === "BC1_Ho_So_Khoa") {
      try {
        const dpPool = await getDbConnection(
          process.env.SQL_DATABASE || "dp_system"
        );
        await dpPool
          .request()
          .input("MaKhoa", sql.NVarChar(100), targetId)
          .query(`
            IF OBJECT_ID('dbo.App_Course_Records_Checklist', 'U') IS NOT NULL
            BEGIN
              MERGE dbo.App_Course_Records_Checklist AS target
              USING (SELECT LTRIM(RTRIM(@MaKhoa)) AS MaKhoa) AS src
              ON LTRIM(RTRIM(target.MaKhoa)) = src.MaKhoa
              WHEN MATCHED THEN
                UPDATE SET HasBC1 = 1, UpdatedAt = GETDATE()
              WHEN NOT MATCHED THEN
                INSERT (MaKhoa, HasBC1, UpdatedAt)
                VALUES (src.MaKhoa, 1, GETDATE());
            END
          `);
      } catch {
        // Ignore checklist error
      }
    }

    return NextResponse.json({
      success: true,
      file: {
        id: result.url,
        name: result.fileName,
        webViewLink: result.url,
      },
    });
  } catch (error: any) {
    console.error("Report archive upload error:", error);
    return NextResponse.json(
      { error: error?.message || "Tải tệp lên thất bại." },
      { status: 500 }
    );
  }
}

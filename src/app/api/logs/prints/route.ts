import { NextResponse } from "next/server";
import { getDbConnection } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    const defaultDb = process.env.SQL_DATABASE || "dp_system";

    const result = await pool.request().query(`
      SELECT 
        l.id,
        l.entity_type,
        l.entity_id,
        l.document_type,
        l.document_name,
        l.printed_by,
        l.printed_at,
        ISNULL(hv.HoTen, l.entity_id) AS entity_name,
        CASE
          WHEN l.entity_type = 'COURSE' THEN l.entity_id
          ELSE ISNULL(hv.MaKhoa, N'')
        END AS course_code
      FROM DP_SH_System.dbo.print_logs l
      OUTER APPLY (
        SELECT TOP 1 s.HoTen, s.MaKhoa
        FROM ${defaultDb}.dbo.App_HocVien_V2 s
        WHERE l.entity_type = 'STUDENT' AND LTRIM(RTRIM(s.CCCD)) = LTRIM(RTRIM(l.entity_id))
        ORDER BY s.NgayNhap DESC
      ) hv
      ORDER BY l.printed_at DESC, l.id DESC
    `);

    return NextResponse.json({ success: true, data: result.recordset });
  } catch (error: any) {
    console.error("Fetch print logs error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}

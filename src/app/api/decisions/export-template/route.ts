import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { recordPrintLog } from "@/actions/records";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const courseId = (searchParams.get("courseId") || "").trim();
    const template = path.basename(searchParams.get("template") || "");

    if (!courseId || !template) {
      return NextResponse.json({ error: "Thiếu thông tin khóa hoặc mẫu" }, { status: 400 });
    }

    const templatesDir = path.join(process.cwd(), "public", "templates", "decisions");
    const templatePath = path.join(templatesDir, template);
    if (!fs.existsSync(templatePath)) {
      return NextResponse.json({ error: "Không tìm thấy file biểu mẫu" }, { status: 404 });
    }

    const rawBuffer = fs.readFileSync(templatePath);

    // Lấy thông tin khóa + danh sách học viên để tự điền nếu file mẫu có biến trộn
    let outputBuffer: Buffer = rawBuffer;
    try {
      const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
      const [khoaRes, hvRes] = await Promise.all([
        pool
          .request()
          .input("MaKhoa", sql.NVarChar, courseId)
          .query(`
            SELECT TOP 1
              ISNULL(k.TenKhoa, @MaKhoa) AS TenKhoa,
              ISNULL(k.Hang, N'') AS Hang,
              ISNULL(NULLIF(LTRIM(RTRIM(d.NgayHoc)), N''), ISNULL(k.NgayKhaiGiang, N'')) AS KhaiGiang,
              ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(k.NgayBeGiang, N'')) AS BeGiang,
              ISNULL(k.NgayTotNghiep, N'') AS NgayTotNghiep
            FROM App_Khoa k
            LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
            WHERE LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
          `),
        pool
          .request()
          .input("MaKhoa", sql.NVarChar, courseId)
          .query(`
            SELECT HoTen, NgaySinh, CCCD, SDT
            FROM App_HocVien_V2
            WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
            ORDER BY HoTen ASC
          `),
      ]);

      const k = khoaRes.recordset[0] || {};
      const students = hvRes.recordset || [];
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, "0");
      const mm = String(now.getMonth() + 1).padStart(2, "0");
      const yyyy = String(now.getFullYear());

      const context: Record<string, any> = {
        ma_khoa: courseId,
        makhoa: courseId,
        MaKhoa: courseId,
        ten_khoa: k.TenKhoa || courseId,
        TenKhoa: k.TenKhoa || courseId,
        hang: k.Hang || "",
        Hang: k.Hang || "",
        sl_hv: students.length,
        si_so: students.length,
        tong_hs: students.length,
        khai_giang: k.KhaiGiang || "",
        be_giang: k.BeGiang || "",
        tu_ngay: k.KhaiGiang || "",
        den_ngay: k.BeGiang || "",
        ngay_tot_nghiep: k.NgayTotNghiep || k.BeGiang || "",
        ngay: dd,
        thang: mm,
        nam: yyyy,
        ngay_ky_full: `ngày ${dd} tháng ${mm} năm ${yyyy}`,
        students: students.map((s, idx) => ({
          stt: idx + 1,
          ho_ten: s.HoTen || "",
          ngay_sinh: s.NgaySinh || "",
          cccd: s.CCCD || "",
          sdt: s.SDT || "",
        })),
      };

      const zip = new PizZip(rawBuffer);
      const docXml = zip.file("word/document.xml")?.asText() || "";
      const hasDouble = docXml.includes("{{");
      const hasSingle = /\{[a-zA-Z0-9_]+\}/.test(docXml);

      if (hasDouble || hasSingle) {
        const doc = new Docxtemplater(zip, {
          paragraphLoop: true,
          linebreaks: true,
          nullGetter: () => "",
          ...(hasDouble ? { delimiters: { start: "{{", end: "}}" } } : {}),
        });
        doc.render(context);
        outputBuffer = doc.getZip().generate({
          type: "nodebuffer",
          compression: "DEFLATE",
        });
      }
    } catch (renderErr) {
      console.warn("Decision template fallback to static file:", renderErr);
      outputBuffer = rawBuffer;
    }

    await recordPrintLog({
      entityType: "COURSE",
      entityId: courseId,
      docType: "QUYET_DINH",
      docName: template,
    });

    const outName = encodeURIComponent(`${courseId}_${template}`);
    return new NextResponse(new Uint8Array(outputBuffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename*=UTF-8''${outName}`,
      },
    });
  } catch (err: any) {
    console.error("Export decision template error:", err);
    return NextResponse.json({ error: "Lỗi xuất biểu mẫu" }, { status: 500 });
  }
}

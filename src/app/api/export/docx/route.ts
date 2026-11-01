import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

export async function POST(req: NextRequest) {
  try {
    const data = await req.json();
    const templateName = data.template;

    if (!templateName || typeof templateName !== "string") {
      return NextResponse.json({ error: "Missing template name" }, { status: 400 });
    }

    const templatesDir = path.join(process.cwd(), "public", "templates", "lesson-plans");
    const templatePath = path.join(templatesDir, path.basename(templateName));
    if (
      path.extname(templatePath).toLowerCase() !== ".docx" ||
      !templatePath.startsWith(templatesDir + path.sep)
    ) {
      return NextResponse.json({ error: "Invalid template name" }, { status: 400 });
    }
    if (!fs.existsSync(templatePath)) {
      return NextResponse.json({ error: "Template not found" }, { status: 404 });
    }

    const content = fs.readFileSync(templatePath, "binary");
    const zip = new PizZip(content);

    // Clean up word/document.xml to prevent Word run splits and duplicate tag issues
    let docXml = zip.files["word/document.xml"]?.asText();
    let isDouble = false;
    if (docXml) {
      docXml = docXml.replace(/<w:proofErr[^>]*\/>/g, '');
      docXml = docXml.replace(/<\/w:t><\/w:r><w:r[^>]*><w:t>/g, '');
      docXml = docXml.replace(/<\/w:t><\/w:r><w:r[^>]*><w:rPr>[\s\S]*?<\/w:rPr><w:t>/g, '');
      zip.file("word/document.xml", docXml);
      isDouble = docXml.includes("{{");
    }

    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      ...(isDouble ? { delimiters: { start: '{{', end: '}}' } } : {})
    });

    const now = new Date();
    const tuNgay = data.c1?.bd || "";
    const denNgay = data.c3?.kt || data.c2?.kt || data.c1?.kt || "";
    const slHv = data.sl_hv || 0;

    // Ensure all context variables from Python and templates are present
    const context = {
      ma_khoa: data.ma_khoa || "",
      hang: data.hang || "",
      sl_hv: slHv,
      sl_xe: data.sl_xe || Math.ceil(slHv / 5) || 1,
      c1_bd: data.c1?.bd || "",
      c1_kt: data.c1?.kt || "",
      c1_ngay: data.c1?.soNgay || "0",
      c2_bd: data.c2?.bd || "",
      c2_kt: data.c2?.kt || "",
      c2_ngay: data.c2?.soNgay || "0",
      c3_bd: data.c3?.bd || "",
      c3_kt: data.c3?.kt || "",
      c3_ngay: data.c3?.soNgay || "0",

      // Các biến trong mẫu giáo án (GA B, GA Am, GA C1,...)
      tu_ngay: tuNgay,
      den_ngay: denNgay,
      tong_hs: slHv,
      hs_co_mat_1: slHv,
      hs_co_mat_2: slHv,
      hs_co_mat_3: slHv,
      hs_vang_1: 0,
      hs_vang_2: 0,
      hs_vang_3: 0,
      ten_hs_vang_1: "Không",
      ten_hs_vang_2: "Không",
      ten_hs_vang_3: "Không",
      ten_giaovien: data.ten_giaovien || "Giáo viên phụ trách",
      ngay_ky_full: `ngày ${now.getDate().toString().padStart(2, '0')} tháng ${(now.getMonth() + 1).toString().padStart(2, '0')} năm ${now.getFullYear()}`,
      ngay_thi: data.ngay_thi || denNgay,
      thang_thi: (now.getMonth() + 1).toString().padStart(2, '0'),
      nam_thi: now.getFullYear().toString()
    };

    doc.render(context);

    const buf = doc.getZip().generate({ type: "nodebuffer", compression: "DEFLATE" });

    return new NextResponse(buf as any, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="GiaoAn_${data.ma_khoa}.docx"`
      }
    });

  } catch (err: any) {
    console.error("DOCX Export Error:", err);
    return NextResponse.json({ error: "Không thể xuất file DOCX." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { generateMotoDocxBuffer, generateMotoXlsxBuffer } from "@/lib/exportMoto";
import JSZip from "jszip";
import { uploadBuffer } from "@/lib/storage";
import { recordPrintLog } from "@/actions/records";

export async function POST(req: Request) {
  try {
    const data = await req.json();

    if (!data.template || !data.biaTemplate || !data.excelTemplate || !data.khoa?.ma_khoa) {
      return NextResponse.json({ error: "Thiếu dữ liệu template hoặc mã khóa" }, { status: 400 });
    }

    const ma_khoa = String(data.khoa.ma_khoa).trim();
    const safeMaKhoa = ma_khoa.replace(/[^a-zA-Z0-9.\-_]/g, "_");

    // 1. Sinh các file buffer (Giáo án Word, Bìa Word, Sổ lên lớp Excel)
    const gaBuffer = await generateMotoDocxBuffer({ ...data, template: data.template });
    const biaBuffer = await generateMotoDocxBuffer({ ...data, template: data.biaTemplate });
    const excelBuffer = await generateMotoXlsxBuffer(data);

    // 2. Gom vào file ZIP
    const zip = new JSZip();
    zip.file(`GiaoAn_Moto_${ma_khoa}.docx`, gaBuffer);
    zip.file(`Bia_Moto_${ma_khoa}.docx`, biaBuffer);
    zip.file(`SoLenLop_Moto_${ma_khoa}.xlsx`, excelBuffer);

    const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });

    // 3. Lưu trữ tự động lên Synology NAS (/Web_DaoTao_Files/Luu_Tru_Giao_an/Giao_an_Moto/{ma_khoa}/{ma_khoa}.zip)
    try {
      await uploadBuffer(
        zipBuffer,
        `Luu_Tru_Giao_an/Giao_an_Moto/${safeMaKhoa}`,
        `${safeMaKhoa}.zip`
      );
    } catch (nasError: any) {
      console.error("Lỗi khi lưu ZIP lên NAS (file ZIP vẫn trả về cho người dùng):", nasError?.message || nasError);
    }

    await recordPrintLog({
      entityType: "COURSE",
      entityId: ma_khoa,
      docType: "GIAO_AN",
      docName: `TronBo_Moto_${ma_khoa}.zip`,
    });

    // 4. Trả file ZIP về cho client download
    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${safeMaKhoa}.zip"`,
      },
    });
  } catch (error: any) {
    console.error("Export ZIP error:", error);
    return NextResponse.json(
      { error: "Lỗi tạo file ZIP." },
      { status: 500 }
    );
  }
}

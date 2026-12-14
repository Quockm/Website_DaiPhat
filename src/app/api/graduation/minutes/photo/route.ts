import path from "path";
import { NextRequest, NextResponse } from "next/server";
import {
  listEligibleStudentsForGraduationMinutes,
  resolveStudentPortraitBuffer,
  saveManualGraduationPortrait,
} from "@/lib/graduation-minutes";

export const dynamic = "force-dynamic";

function normalizeNameSlug(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9]+/g, "")
    .toUpperCase();
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const cccd = (searchParams.get("cccd") || "").trim();
    const maDk = (searchParams.get("maDk") || "").trim();
    const folder = (searchParams.get("folder") || "").trim();
    const maKhoa = (searchParams.get("maKhoa") || "").trim();

    if (!cccd && !maDk) {
      return new NextResponse("Missing student identifier", { status: 400 });
    }

    const buf = await resolveStudentPortraitBuffer({
      cccd,
      maDk,
      fptMaDk: maDk,
      maKhoa,
      nasFolderCode: folder,
    });

    if (!buf) {
      return new NextResponse("Portrait not found", { status: 404 });
    }

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (err) {
    console.error("[graduation-minutes/photo] GET error:", err);
    return new NextResponse("Server error", { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const singleCccd = String(formData.get("cccd") || "").trim();
    const files = formData.getAll("files") as File[];
    const singleFile = formData.get("file") as File | null;

    // 1. Tải ảnh cho 1 học viên cụ thể
    if (singleCccd && singleFile) {
      const ext = path.extname(singleFile.name).toLowerCase();
      if (![".jpg", ".jpeg", ".png", ".webp", ".jp2", ".j2k"].includes(ext)) {
        return NextResponse.json(
          { error: "Chỉ hỗ trợ tệp ảnh .jpg, .jpeg, .png, .webp hoặc .jp2." },
          { status: 400 }
        );
      }
      const buf = Buffer.from(await singleFile.arrayBuffer());
      const photoUrl = await saveManualGraduationPortrait(singleCccd, buf);
      return NextResponse.json({
        success: true,
        matchedCount: 1,
        photoUrl,
      });
    }

    // 2. Tải hàng loạt nhiều ảnh đặt tên theo CCCD, Mã ĐK hoặc Họ tên
    const batchFiles = files.length > 0 ? files : singleFile ? [singleFile] : [];
    if (batchFiles.length === 0) {
      return NextResponse.json(
        { error: "Chưa chọn tệp ảnh nào để tải lên." },
        { status: 400 }
      );
    }

    const { students } = await listEligibleStudentsForGraduationMinutes();
    const byCccd = new Map<string, string>();
    const byMaDk = new Map<string, string>();
    const byName = new Map<string, string>();

    for (const s of students) {
      if (s.cccd) byCccd.set(s.cccd.toUpperCase(), s.cccd);
      if (s.maDk) byMaDk.set(s.maDk.toUpperCase(), s.cccd);
      if (s.fptMaDk) byMaDk.set(s.fptMaDk.toUpperCase(), s.cccd);
      const ns = normalizeNameSlug(s.hoTen);
      if (ns && s.cccd) byName.set(ns, s.cccd);
    }

    let matchedCount = 0;
    const unmatchedFiles: string[] = [];

    for (const f of batchFiles) {
      const ext = path.extname(f.name).toLowerCase();
      if (![".jpg", ".jpeg", ".png", ".webp", ".jp2", ".j2k"].includes(ext)) {
        unmatchedFiles.push(f.name);
        continue;
      }
      const stem = f.name.slice(0, -ext.length).trim();
      const stemUp = stem.toUpperCase();

      // Khớp trực tiếp theo CCCD, Mã ĐK FPT (79106-...), chuỗi 12 số CCCD trong tên file, hoặc Họ tên không dấu
      const cccdDigits = stem.match(/\b\d{12}\b/)?.[0] || "";
      const fptMatch = stem.match(/\b\d{5}[-_]\d{6,8}[-_]\d{2,8}\b/i)?.[0] || "";
      const nameSlug = normalizeNameSlug(stem.replace(/^\d+[\s._-]*/, ""));

      const targetCccd =
        byCccd.get(stemUp) ||
        (cccdDigits ? byCccd.get(cccdDigits) : undefined) ||
        byMaDk.get(stemUp) ||
        (fptMatch ? byMaDk.get(fptMatch.toUpperCase()) : undefined) ||
        (nameSlug ? byName.get(nameSlug) : undefined);

      if (!targetCccd) {
        unmatchedFiles.push(f.name);
        continue;
      }

      try {
        const buf = Buffer.from(await f.arrayBuffer());
        await saveManualGraduationPortrait(targetCccd, buf);
        matchedCount++;
      } catch {
        unmatchedFiles.push(f.name);
      }
    }

    return NextResponse.json({
      success: true,
      matchedCount,
      totalUploaded: batchFiles.length,
      unmatchedFiles,
    });
  } catch (err: any) {
    console.error("[graduation-minutes/photo] POST error:", err);
    return NextResponse.json(
      { error: err?.message || "Lỗi tải ảnh 3x4 lên máy chủ." },
      { status: 500 }
    );
  }
}

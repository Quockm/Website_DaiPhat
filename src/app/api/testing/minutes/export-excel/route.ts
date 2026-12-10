import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import { exportTestingExamListBuffer } from "@/lib/testing-minutes";
import type { TestingSubsystemFilter } from "@/lib/testing-minutes-config";

export const runtime = "nodejs";

async function handleExport(params: {
  examDateParam?: string;
  donVi?: string;
  ttSh?: string;
  subsystem?: TestingSubsystemFilter;
  selectedCccds?: string[];
  createdBy?: string;
}) {
  const res = await exportTestingExamListBuffer(params);
  if (res.status !== "success" || !res.buffer) {
    return NextResponse.json(
      {
        status: "error",
        message: res.message || "Không thể xuất danh sách dự thi.",
      },
      { status: 400 }
    );
  }
  const fileName = res.fileName || "Danh_Sach_Thi_Sat_Hach.xlsx";
  return new NextResponse(new Uint8Array(res.buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(
        fileName
      )}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "X-Export-Filename": encodeURIComponent(fileName),
      "X-Export-Count": String(res.studentCount || 0),
    },
  });
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireModulePermission(["sat_hach"]);
    const sp = req.nextUrl.searchParams;
    const subRaw = String(sp.get("subsystem") || "ALL").toUpperCase();
    const subsystem: TestingSubsystemFilter =
      subRaw === "MOTO" || subRaw === "OTO" ? subRaw : "ALL";

    return await handleExport({
      examDateParam: sp.get("examDate") || "",
      donVi: sp.get("donVi") || "",
      ttSh: sp.get("ttSh") || "",
      subsystem,
      createdBy: user?.fullName || user?.username || "Quản trị viên",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        status: "error",
        message: error?.message || "Lỗi xuất danh sách dự thi.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireModulePermission(["sat_hach"]);
    const body = await req.json().catch(() => ({}));
    const subRaw = String(body.subsystem || "ALL").toUpperCase();
    const subsystem: TestingSubsystemFilter =
      subRaw === "MOTO" || subRaw === "OTO" ? subRaw : "ALL";
    const selectedCccds = Array.isArray(body.selectedCccds)
      ? body.selectedCccds.map((x: unknown) => String(x || "").trim()).filter(Boolean)
      : [];

    return await handleExport({
      examDateParam: String(body.examDate || ""),
      donVi: String(body.donVi || ""),
      ttSh: String(body.ttSh || ""),
      subsystem,
      selectedCccds,
      createdBy: user?.fullName || user?.username || "Quản trị viên",
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        status: "error",
        message: error?.message || "Lỗi xuất danh sách dự thi.",
      },
      { status: 500 }
    );
  }
}

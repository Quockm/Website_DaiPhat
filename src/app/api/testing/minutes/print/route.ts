import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import { executeTestingPrintDocs } from "@/lib/testing-minutes";
import type {
  TestingPrintConfig,
  TestingPrintType,
  TestingSubsystemFilter,
} from "@/lib/testing-minutes-config";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const user = await requireModulePermission(["sat_hach"]);
    const actor = user?.fullName || user?.username || "Quản trị viên";
    const body = await req.json();

    const printType = (body.printType || "docs") as TestingPrintType;
    const isTestPrint = Boolean(body.isTestPrint);
    const testIdFilter = String(body.testIdFilter || "").trim();
    const examDate = String(body.examDate || "").trim();
    const rawConfig = body.config || {};

    const subsystemRaw = String(rawConfig.subsystem || "ALL").toUpperCase();
    const subsystem: TestingSubsystemFilter =
      subsystemRaw === "MOTO" || subsystemRaw === "OTO" ? subsystemRaw : "ALL";

    const selectedCccds = Array.isArray(rawConfig.selected_cccds)
      ? rawConfig.selected_cccds
          .map((c: unknown) => String(c || "").trim())
          .filter(Boolean)
      : [];

    const config: TestingPrintConfig = {
      day: String(rawConfig.day || "").trim(),
      month: String(rawConfig.month || "").trim(),
      don_vi:
        String(rawConfig.don_vi || "").trim() || "TRUNG TÂM GDNN ĐẠI PHÁT",
      tt_sh: String(rawConfig.tt_sh || "").trim() || "TTSH Hóc Môn",
      stt_by_order:
        rawConfig.stt_by_order === true ||
        String(rawConfig.stt_by_order).toLowerCase() === "true"
          ? "true"
          : "false",
      card_color: rawConfig.card_color === "blue" ? "blue" : "white",
      print_sort: rawConfig.print_sort === "mau6" ? "mau6" : "gv",
      subsystem,
      selected_cccds: selectedCccds,
    };

    const res = await executeTestingPrintDocs({
      printType,
      config,
      isTestPrint,
      testIdFilter,
      examDate,
      createdBy: actor,
    });

    if (res.status !== "success" || !res.fileBuffer) {
      return NextResponse.json(
        {
          status: "error",
          message: res.message || "Không thể kết xuất hồ sơ.",
        },
        { status: 400 }
      );
    }

    const fileName = res.fileName || "HoSo_SatHach.zip";
    const encodedMsg = Buffer.from(res.message || "", "utf-8").toString(
      "base64"
    );
    const encodedSummary = Buffer.from(
      res.summary_report || "",
      "utf-8"
    ).toString("base64");

    return new NextResponse(new Uint8Array(res.fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": res.mimeType || "application/zip",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(
          fileName
        )}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "X-Print-Filename": encodeURIComponent(fileName),
        "X-Print-Message-B64": encodedMsg,
        "X-Print-Summary-B64": encodedSummary,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        status: "error",
        message: error?.message || "Lỗi hệ thống khi tạo biên bản sát hạch.",
      },
      { status: 500 }
    );
  }
}

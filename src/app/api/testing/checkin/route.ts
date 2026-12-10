import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import {
  bulkUpdateLiveCheckinStatus,
  deleteLiveCheckinEvent,
  getLiveCheckinSnapshot,
  importLegacyDemo1IntoSqlOnce,
  manualAddLiveCheckin,
  scanStudentAtGateSql,
  updateLiveCheckinStatus,
} from "@/lib/testing-checkin-live";
import type {
  GateStationDirection,
  GateStationMode,
} from "@/lib/testing-checkin-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireModulePermission(["checkin_sat_hach", "sat_hach"]);
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message:
          err?.message ||
          "Bạn không có quyền truy cập chức năng Checkin Sát Hạch.",
      },
      { status: 403 }
    );
  }

  try {
    const examDate = req.nextUrl.searchParams.get("examDate") || undefined;
    const forceReload = req.nextUrl.searchParams.get("reload") === "1";
    const snapshot = await getLiveCheckinSnapshot({ examDate, forceReload });
    return NextResponse.json(snapshot, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message: err?.message || "Lỗi tải dữ liệu Checkin Sát Hạch từ SQL Server.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  let actor = "Quản trị viên";
  try {
    const user = await requireModulePermission(["checkin_sat_hach", "sat_hach"]);
    actor = user?.fullName || user?.username || "Quản trị viên";
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message:
          err?.message ||
          "Bạn không có quyền thực hiện thao tác Checkin Sát Hạch.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "update_status").trim();

    if (action === "gate_scan") {
      const rawInput = String(body?.rawInput || body?.code || "").trim();
      const examDate = String(body?.examDate || "").trim() || undefined;
      const stationMode: GateStationMode =
        String(body?.stationMode || "LT").toUpperCase() === "TH" ? "TH" : "LT";
      const directionRaw = String(body?.direction || "").toUpperCase();
      const direction: GateStationDirection =
        directionRaw === "DOWN"
          ? "DOWN"
          : directionRaw === "UP"
          ? "UP"
          : stationMode === "TH"
          ? "DOWN"
          : "UP";

      const res = await scanStudentAtGateSql({
        examDate,
        rawInput,
        stationMode,
        direction,
        blockCrossStation: Boolean(body?.blockCrossStation),
        autoApprove: Boolean(body?.autoApprove),
        actor,
      });

      const httpCode = res.outcome === "NOT_FOUND" ? 404 : 200;
      return NextResponse.json(res, { status: httpCode });
    }

    if (action === "update_status") {
      const idx = Number(body?.idx);
      const rawStatus = String(body?.new_status || "DONE")
        .trim()
        .toUpperCase();
      const newStatus: "DONE" | "ERROR" | "PENDING" =
        rawStatus === "ERROR"
          ? "ERROR"
          : rawStatus === "PENDING"
          ? "PENDING"
          : "DONE";

      const res = await updateLiveCheckinStatus({ idx, newStatus, actor });
      return NextResponse.json({ status: "success", ...res });
    }

    if (action === "bulk_update_status") {
      const indices = Array.isArray(body?.indices)
        ? body.indices.map((x: unknown) => Number(x))
        : [];
      const rawStatus = String(body?.new_status || "DONE")
        .trim()
        .toUpperCase();
      const newStatus: "DONE" | "ERROR" | "PENDING" =
        rawStatus === "ERROR"
          ? "ERROR"
          : rawStatus === "PENDING"
          ? "PENDING"
          : "DONE";

      const res = await bulkUpdateLiveCheckinStatus({
        indices,
        newStatus,
        actor,
      });
      return NextResponse.json({ status: "success", ...res });
    }

    if (action === "manual_add") {
      const cccd = String(body?.cccd || "").trim();
      const examDate = String(body?.examDate || "").trim() || undefined;
      const modeRaw = String(body?.mode || "LT")
        .trim()
        .toUpperCase();
      const mode: "LT" | "TH" = modeRaw === "TH" ? "TH" : "LT";
      if (!cccd) {
        return NextResponse.json(
          { status: "error", message: "Thiếu số CCCD học viên." },
          { status: 400 }
        );
      }

      const res = await manualAddLiveCheckin({ examDate, cccd, mode, actor });
      return NextResponse.json({ status: "success", ...res });
    }

    if (action === "delete_event") {
      const idx = Number(body?.idx);
      const res = await deleteLiveCheckinEvent({ idx, actor });
      return NextResponse.json({ status: "success", ...res });
    }

    if (action === "import_legacy_demo1") {
      const overrideExamDate =
        String(body?.overrideExamDate || "").trim() || undefined;
      const res = await importLegacyDemo1IntoSqlOnce(overrideExamDate);
      return NextResponse.json({
        status: res.success ? "success" : "error",
        ...res,
      });
    }

    return NextResponse.json(
      { status: "error", message: `Hành động không hợp lệ: ${action}` },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message: err?.message || "Lỗi xử lý thao tác Checkin Sát Hạch.",
      },
      { status: 500 }
    );
  }
}

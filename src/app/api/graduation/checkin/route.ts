import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import {
  bulkApproveGraduationRecordsSql,
  getGraduationCheckinSnapshot,
  recordGraduationBillReprintSql,
  saveGraduationFeeConfigSql,
  scanAndIssueGraduationBillSql,
  toggleGraduationParallelPartSql,
  updateGraduationApproveStatusSql,
  updateGraduationBillDetailsSql,
} from "@/lib/graduation-checkin-live";
import { normalizeGraduationExamDateStt } from "@/actions/graduation/graduation.actions";
import { broadcastGraduationCheckinUpdate } from "@/lib/graduation-checkin-events-bus";
import type {
  GraduationParallelPart,
  GraduationPaymentMethod,
} from "@/lib/graduation-checkin-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireModulePermission(["checkin_tot_nghiep", "tot_nghiep"]);
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message:
          err?.message ||
          "Bạn không có quyền truy cập chức năng Checkin Tốt Nghiệp.",
      },
      { status: 403 }
    );
  }

  try {
    const examDate = req.nextUrl.searchParams.get("examDate") || undefined;
    const snapshot = await getGraduationCheckinSnapshot({ examDate });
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
        message:
          err?.message ||
          "Lỗi tải dữ liệu Checkin Tốt Nghiệp từ SQL Server.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  let actor = "Quản trị viên";
  try {
    const user = await requireModulePermission([
      "checkin_tot_nghiep",
      "tot_nghiep",
    ]);
    actor = user?.fullName || user?.username || "Quản trị viên";
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message:
          err?.message ||
          "Bạn không có quyền thực hiện thao tác Checkin Tốt Nghiệp.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "").trim();

    if (action === "scan_and_bill") {
      const rawInput = String(body?.rawInput || body?.code || "").trim();
      const examDate = String(body?.examDate || "").trim() || undefined;
      const pmRaw = String(body?.paymentMethod || "").toUpperCase();
      const paymentMethod: GraduationPaymentMethod | undefined =
        pmRaw === "TRANSFER"
          ? "TRANSFER"
          : pmRaw === "EXEMPT"
            ? "EXEMPT"
            : pmRaw === "CASH"
              ? "CASH"
              : undefined;
      const overrideFeeAmount =
        body?.overrideFeeAmount !== undefined && body?.overrideFeeAmount !== null && body?.overrideFeeAmount !== ""
          ? Number(body.overrideFeeAmount)
          : null;
      const partRaw = String(body?.autoMarkParallelPart || "").toUpperCase();
      const autoMarkParallelPart: GraduationParallelPart | null =
        partRaw === "LUAT" ? "LUAT" : partRaw === "HINH" ? "HINH" : null;

      const res = await scanAndIssueGraduationBillSql({
        examDate,
        rawInput,
        overrideFeeAmount,
        paymentMethod,
        billNote: body?.billNote ? String(body.billNote) : undefined,
        autoMarkParallelPart,
        autoApprove: Boolean(body?.autoApprove),
        actor,
      });

      const httpCode = res.outcome === "NOT_FOUND" ? 404 : 200;
      return NextResponse.json(res, { status: httpCode });
    }

    if (action === "update_approve") {
      const examDate = String(body?.examDate || "").trim();
      const cccd = String(body?.cccd || "").trim();
      const stRaw = String(body?.newStatus || "APPROVED").toUpperCase();
      const newStatus: "APPROVED" | "ERROR" | "PENDING" =
        stRaw === "ERROR"
          ? "ERROR"
          : stRaw === "PENDING"
            ? "PENDING"
            : "APPROVED";

      const res = await updateGraduationApproveStatusSql({
        examDate,
        cccd,
        newStatus,
        errorNote: body?.errorNote ? String(body.errorNote) : undefined,
        actor,
      });
      return NextResponse.json({ status: "success", ...res });
    }

    if (action === "bulk_approve") {
      const examDate = String(body?.examDate || "").trim();
      const cccds = Array.isArray(body?.cccds)
        ? body.cccds.map((x: unknown) => String(x || "").trim()).filter(Boolean)
        : [];
      const newStatus: "APPROVED" | "PENDING" =
        String(body?.newStatus || "APPROVED").toUpperCase() === "PENDING"
          ? "PENDING"
          : "APPROVED";

      const res = await bulkApproveGraduationRecordsSql({
        examDate,
        cccds,
        newStatus,
        actor,
      });
      return NextResponse.json({ status: "success", ...res });
    }

    if (action === "toggle_parallel") {
      const examDate = String(body?.examDate || "").trim();
      const cccd = String(body?.cccd || "").trim();
      const part: GraduationParallelPart =
        String(body?.part || "LUAT").toUpperCase() === "HINH" ? "HINH" : "LUAT";
      const checked = Boolean(body?.checked);

      const res = await toggleGraduationParallelPartSql({
        examDate,
        cccd,
        part,
        checked,
        actor,
      });
      return NextResponse.json({ status: "success", ...res });
    }

    if (action === "reprint_bill") {
      const examDate = String(body?.examDate || "").trim();
      const cccd = String(body?.cccd || "").trim();
      const res = await recordGraduationBillReprintSql({
        examDate,
        cccd,
        actor,
      });
      return NextResponse.json({ status: "success", ...res });
    }

    if (action === "update_bill") {
      const examDate = String(body?.examDate || "").trim();
      const cccd = String(body?.cccd || "").trim();
      const pmRaw = String(body?.paymentMethod || "CASH").toUpperCase();
      const paymentMethod: GraduationPaymentMethod =
        pmRaw === "TRANSFER"
          ? "TRANSFER"
          : pmRaw === "EXEMPT"
            ? "EXEMPT"
            : "CASH";

      const res = await updateGraduationBillDetailsSql({
        examDate,
        cccd,
        feeAmount: Number(body?.feeAmount) || 0,
        paymentMethod,
        billNote: body?.billNote ? String(body.billNote) : undefined,
        billCancelled: Boolean(body?.billCancelled),
        actor,
      });
      return NextResponse.json({ status: "success", ...res });
    }

    if (action === "save_fee_config") {
      const saved = await saveGraduationFeeConfigSql(body?.feeConfig || {}, actor);
      return NextResponse.json({ status: "success", feeConfig: saved });
    }

    if (action === "resequence_stt") {
      const examDate = String(body?.examDate || "").trim();
      const res = await normalizeGraduationExamDateStt(examDate, true);
      if (res.success) {
        broadcastGraduationCheckinUpdate({
          examDateIso: examDate,
          action: "resequence_stt",
        });
      }
      return NextResponse.json({
        status: res.success ? "success" : "error",
        ...res,
      });
    }

    return NextResponse.json(
      { status: "error", message: `Thao tác không hợp lệ: ${action}` },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message: err?.message || "Lỗi xử lý thao tác Checkin Tốt Nghiệp.",
      },
      { status: 500 }
    );
  }
}

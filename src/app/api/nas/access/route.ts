import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireRoles } from "@/lib/auth";
import {
  adminReviewNasDevice,
  attachNasDeviceCookie,
  checkNasDeviceAccess,
  getAdminNasAccessOverview,
  submitNasAccessRequest,
} from "@/lib/nas-access-control";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  let session;
  try {
    session = await requireAuth();
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Chưa đăng nhập." },
      { status: 401 }
    );
  }

  try {
    const access = await checkNasDeviceAccess(request, session);
    const wantAdminOverview =
      session.role === "Admin" && request.nextUrl.searchParams.get("admin") === "1";

    const overview = wantAdminOverview ? await getAdminNasAccessOverview() : undefined;

    const res = NextResponse.json({
      ok: true,
      access: {
        authorized: access.authorized,
        isAdmin: access.isAdmin,
        status: access.status,
        reasonCode: access.reasonCode,
        message: access.message,
        account: {
          id: session.id,
          username: session.username,
          fullName: session.fullName,
          role: session.role,
        },
        identity: {
          clientIp: access.identity.clientIp,
          deviceCode: access.identity.deviceCode,
          lanMac: access.identity.lanMac,
          userAgentSummary: access.identity.userAgentSummary,
        },
        record: access.record || null,
      },
      ...(overview ? { overview } : {}),
    });

    return attachNasDeviceCookie(res, access.identity);
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Lỗi kiểm tra quyền thiết bị NAS." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  let session;
  try {
    session = await requireAuth();
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Chưa đăng nhập." },
      { status: 401 }
    );
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Dữ liệu gửi lên không hợp lệ." }, { status: 400 });
  }

  const action = String(body?.action || "");

  try {
    // 1. Nhân sự gửi yêu cầu xin cấp quyền truy cập cho Máy tính + IP hiện tại
    if (action === "request") {
      if (session.role === "Admin") {
        return NextResponse.json({
          ok: true,
          message: "Tài khoản Admin mặc định có toàn quyền truy cập Ổ NAS.",
        });
      }

      const deviceLabel = String(body?.deviceLabel || "").trim();
      const requestReason = String(body?.requestReason || "").trim();
      const clientSpecs = String(body?.clientSpecs || "").trim();

      if (!deviceLabel) {
        return NextResponse.json(
          { ok: false, message: "Vui lòng nhập tên máy tính hoặc vị trí bàn làm việc." },
          { status: 400 }
        );
      }

      const submitted = await submitNasAccessRequest({
        request,
        session,
        deviceLabel,
        requestReason: requestReason || "Xin cấp quyền truy cập dữ liệu công việc trên Ổ NAS",
        clientSpecs,
      });

      const res = NextResponse.json({
        ok: true,
        requestId: submitted.requestId,
        message: "Đã gửi yêu cầu cấp quyền truy cập Ổ NAS! Vui lòng chờ Admin phê duyệt.",
        access: {
          authorized: false,
          isAdmin: false,
          status: "PENDING",
          reasonCode: "PENDING_APPROVAL",
          message: "Yêu cầu truy cập Ổ NAS từ máy tính này đang chờ Admin phê duyệt.",
          account: {
            id: session.id,
            username: session.username,
            fullName: session.fullName,
            role: session.role,
          },
          identity: {
            clientIp: submitted.identity.clientIp,
            deviceCode: submitted.identity.deviceCode,
            lanMac: submitted.identity.lanMac,
            userAgentSummary: submitted.identity.userAgentSummary,
          },
          record: {
            id: submitted.requestId,
            deviceLabel,
            requestReason: requestReason || "Xin cấp quyền truy cập dữ liệu công việc trên Ổ NAS",
            approvedIp: submitted.identity.clientIp,
            strictIpMatch: true,
            requestedAtDisplay: "Vừa xong",
            reviewedBy: null,
            reviewedAtDisplay: null,
            reviewNote: null,
          },
        },
      });

      return attachNasDeviceCookie(res, submitted.identity);
    }

    // 2. Admin phê duyệt (Allow) / Từ chối / Thu hồi quyền theo thiết bị IP-MAC
    if (action === "review") {
      const adminSession = await requireRoles(["Admin"]);
      const deviceRecordId = Number(body?.id);
      const decision = String(body?.decision || "").toUpperCase();

      if (!Number.isInteger(deviceRecordId) || deviceRecordId <= 0) {
        return NextResponse.json(
          { ok: false, message: "Mã yêu cầu thiết bị không hợp lệ." },
          { status: 400 }
        );
      }

      if (decision !== "APPROVED" && decision !== "REJECTED" && decision !== "REVOKED") {
        return NextResponse.json(
          { ok: false, message: "Trạng thái phê duyệt không hợp lệ." },
          { status: 400 }
        );
      }

      await adminReviewNasDevice({
        adminSession,
        deviceRecordId,
        decision: decision as "APPROVED" | "REJECTED" | "REVOKED",
        strictIpMatch:
          typeof body?.strictIpMatch === "boolean" ? body.strictIpMatch : undefined,
        reviewNote: body?.reviewNote ? String(body.reviewNote) : undefined,
      });

      const overview = await getAdminNasAccessOverview();
      const actionMsg =
        decision === "APPROVED"
          ? "Đã cấp quyền truy cập Ổ NAS cho máy tính & địa chỉ IP này."
          : decision === "REJECTED"
            ? "Đã từ chối yêu cầu truy cập."
            : "Đã thu hồi quyền truy cập Ổ NAS của thiết bị.";

      return NextResponse.json({
        ok: true,
        message: actionMsg,
        overview,
      });
    }

    return NextResponse.json(
      { ok: false, message: "Hành động không được hỗ trợ." },
      { status: 400 }
    );
  } catch (err: any) {
    const status = err?.message?.includes("phân quyền") ? 403 : 400;
    return NextResponse.json(
      { ok: false, message: err?.message || "Không thể xử lý yêu cầu phân quyền NAS." },
      { status }
    );
  }
}

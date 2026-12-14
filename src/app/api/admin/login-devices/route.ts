import { NextRequest, NextResponse } from "next/server";
import { invalidateUserSessionCache, login, requireRoles } from "@/lib/auth";
import {
  adminApproveAndIssueOtp,
  adminUpdateLoginDeviceDecision,
  bindCurrentMachineAsSoleAdminDevice,
  getAdminLoginDevicesOverview,
  saveAdminLoginSecuritySettings,
} from "@/lib/login-device-guard";
import {
  attachDeviceCookieToResponse,
  resolveRequestDeviceIdentity,
} from "@/lib/device-identity";
import {
  detectAdminChatIdFromBot,
  getAdminTelegramPollerHealth,
  sendAdminTelegramTestMessage,
  startAdminTelegramPoller,
  syncAdminDecisionToTelegramMessage,
} from "@/lib/admin-telegram";

export async function GET() {
  try {
    await requireRoles(["Admin"]);
    const overview = await getAdminLoginDevicesOverview();
    return NextResponse.json({
      success: true,
      ...overview,
      pollerHealth: getAdminTelegramPollerHealth(),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Không có quyền truy cập." },
      { status: 403 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireRoles(["Admin"]);
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "");
    const actorName = `${admin.fullName} (${admin.username})`;

    if (action === "save_settings") {
      await saveAdminLoginSecuritySettings({
        loginOtpEnabled: Boolean(body?.loginOtpEnabled),
        adminDeviceLockEnabled:
          typeof body?.adminDeviceLockEnabled === "boolean"
            ? body.adminDeviceLockEnabled
            : undefined,
        telegramEnabled: Boolean(body?.telegramEnabled),
        botToken:
          typeof body?.botToken === "string" ? body.botToken : undefined,
        adminChatId: String(body?.adminChatId || ""),
        actorName,
      });
      startAdminTelegramPoller();
      const overview = await getAdminLoginDevicesOverview();
      return NextResponse.json({
        success: true,
        message: "Đã lưu cấu hình Bảo mật Đăng nhập & Telegram Admin!",
        settings: overview.settings,
        pollerHealth: getAdminTelegramPollerHealth(),
      });
    }

    if (action === "bind_current_admin_device") {
      const identity = await resolveRequestDeviceIdentity(request);
      await bindCurrentMachineAsSoleAdminDevice({
        userId: admin.id,
        username: admin.username,
        fullName: admin.fullName,
        boPhan: admin.boPhan,
        identity,
        actorName,
      });
      await login({
        ...admin,
        deviceHash: identity.tokenHash,
      });
      const res = NextResponse.json({
        success: true,
        deviceCode: identity.deviceCode,
        message: `Đã khóa cứng máy ${identity.deviceCode} làm máy Admin duy nhất!`,
      });
      return attachDeviceCookieToResponse(res, identity, request.headers);
    }

    if (action === "detect_chat_id") {
      const res = await detectAdminChatIdFromBot(
        typeof body?.botToken === "string" ? body.botToken : undefined
      );
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    if (action === "test_telegram") {
      const res = await sendAdminTelegramTestMessage({
        botToken:
          typeof body?.botToken === "string" ? body.botToken : undefined,
        adminChatId:
          typeof body?.adminChatId === "string" ? body.adminChatId : undefined,
      });
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    if (action === "approve_issue_otp") {
      const requestId = Number(body?.deviceId || body?.requestId);
      if (!Number.isFinite(requestId) || requestId <= 0) {
        return NextResponse.json(
          { success: false, error: "Thiếu mã yêu cầu thiết bị." },
          { status: 400 }
        );
      }

      const res = await adminApproveAndIssueOtp({
        requestId,
        actorName,
        note: typeof body?.note === "string" ? body.note : undefined,
      });

      if (!res.success || !res.otpCode || !res.device) {
        return NextResponse.json(
          { success: false, error: res.error || "Không thể tạo OTP." },
          { status: 400 }
        );
      }

      await syncAdminDecisionToTelegramMessage({
        chatId: res.device.telegramChatId,
        messageId: res.device.telegramMessageId,
        decision: "APPROVED",
        fullName: res.device.fullName,
        username: res.device.username,
        userRole: res.device.userRole,
        deviceCode: res.device.deviceCode,
        actorName,
        otpCode: res.otpCode,
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        otpCode: res.otpCode,
        expiresInMinutes: res.expiresInMinutes,
        device: res.device,
      });
    }

    if (
      action === "reject" ||
      action === "revoke" ||
      action === "restore_trust" ||
      action === "delete"
    ) {
      const deviceId = Number(body?.deviceId);
      if (!Number.isFinite(deviceId) || deviceId <= 0) {
        return NextResponse.json(
          { success: false, error: "Thiếu ID thiết bị." },
          { status: 400 }
        );
      }

      const mappedAction =
        action === "reject"
          ? "REJECT"
          : action === "revoke"
          ? "REVOKE"
          : action === "restore_trust"
          ? "RESTORE_TRUST"
          : "DELETE";

      const res = await adminUpdateLoginDeviceDecision({
        deviceId,
        action: mappedAction,
        actorName,
        note: typeof body?.note === "string" ? body.note : undefined,
      });

      if (!res.success) {
        return NextResponse.json(
          { success: false, error: res.error || "Thao tác thất bại." },
          { status: 400 }
        );
      }

      if (res.userId) {
        invalidateUserSessionCache(res.userId);
      }

      if (res.device && (action === "reject" || action === "revoke")) {
        await syncAdminDecisionToTelegramMessage({
          chatId: res.device.telegramChatId,
          messageId: res.device.telegramMessageId,
          decision: action === "reject" ? "REJECTED" : "REVOKED",
          fullName: res.device.fullName,
          username: res.device.username,
          userRole: res.device.userRole,
          deviceCode: res.device.deviceCode,
          actorName,
        }).catch(() => {});
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { success: false, error: "Hành động không được hỗ trợ." },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Lỗi xử lý yêu cầu quản trị." },
      { status: 500 }
    );
  }
}

import {
  adminApproveAndIssueOtp,
  adminUpdateLoginDeviceDecision,
  getAdminLoginSecuritySettings,
  resetAdminTrustedDevices,
  saveRequestTelegramMessageRef,
  tryClaimAdminTelegramUpdateId,
  updateAdminTelegramLastUpdateId,
} from "@/lib/login-device-guard";
import { invalidateUserSessionCache } from "@/lib/auth";

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function parseAllowedChatIds(raw: string): string[] {
  return String(raw || "")
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

async function telegramApiCall(
  botToken: string,
  method: string,
  body: Record<string, any>,
  timeoutMs = 10_000
): Promise<{ ok: boolean; result?: any; description?: string; error_code?: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
    const json = await res.json().catch(() => ({}));
    return {
      ok: Boolean(json?.ok),
      result: json?.result,
      description: json?.description,
      error_code: json?.error_code,
    };
  } catch (err: any) {
    return {
      ok: false,
      description: err?.name === "AbortError" ? "Timeout" : String(err?.message || err),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Gửi thông báo yêu cầu cấp OTP đăng nhập tới Bot Telegram Admin riêng biệt
 * kèm 2 nút bấm trực tiếp: [✅ Xác nhận & Cấp OTP] và [❌ Từ chối]
 */
export async function sendAdminTelegramLoginOtpRequest(params: {
  requestId: number;
  username: string;
  fullName: string;
  userRole: string;
  boPhan?: string;
  deviceCode: string;
  lanMac?: string | null;
  clientIp: string;
  deviceInfo: string;
  isResend?: boolean;
}): Promise<{ sent: boolean; error?: string }> {
  const settings = await getAdminLoginSecuritySettings();
  if (!settings.telegramEnabled || !settings.botToken || !settings.adminChatId) {
    return { sent: false, error: "Telegram Admin chưa bật hoặc chưa cấu hình." };
  }

  const chatIds = parseAllowedChatIds(settings.adminChatId);
  if (chatIds.length === 0) {
    return { sent: false, error: "Chưa cấu hình Admin Chat ID." };
  }

  const primaryChatId = chatIds[0];
  const nowStr = new Date().toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
  });

  const header = params.isResend
    ? "🔔 <b>YÊU CẦU CẤP LẠI OTP ĐĂNG NHẬP WEB</b>"
    : "🔐 <b>YÊU CẦU CẤP OTP TRUY CẬP THIẾT BỊ MỚI</b>";

  const lines = [
    header,
    "━━━━━━━━━━━━━━━━━━━━",
    `👤 <b>Nhân sự:</b> ${escapeHtml(params.fullName)} (<code>${escapeHtml(params.username)}</code>)`,
    `🏷️ <b>Vai trò:</b> ${escapeHtml(params.userRole)}${
      params.boPhan ? ` • ${escapeHtml(params.boPhan)}` : ""
    }`,
    `💻 <b>MAC-ID Máy:</b> <code>${escapeHtml(params.deviceCode)}</code>`,
    ...(params.lanMac
      ? [`🔌 <b>MAC LAN vật lý:</b> <code>${escapeHtml(params.lanMac)}</code>`]
      : []),
    `🌐 <b>Thiết bị / Trình duyệt:</b> ${escapeHtml(params.deviceInfo)}`,
    `📍 <b>IP kết nối:</b> <code>${escapeHtml(params.clientIp)}</code>`,
    `🕒 <b>Thời gian:</b> ${escapeHtml(nowStr)}`,
    "━━━━━━━━━━━━━━━━━━━━",
    "👉 <i>Bấm <b>Xác nhận &amp; Cấp OTP</b> bên dưới để tạo mã 6 số gửi cho nhân viên.</i>",
  ];

  const replyMarkup = {
    inline_keyboard: [
      [
        {
          text: "✅ Xác nhận & Cấp OTP",
          callback_data: `login_otp_approve:${params.requestId}`,
        },
        {
          text: "⚡ Duyệt vào thẳng",
          callback_data: `login_otp_trust:${params.requestId}`,
        },
      ],
      [
        {
          text: "❌ Từ chối",
          callback_data: `login_otp_reject:${params.requestId}`,
        },
      ],
    ],
  };

  let firstMsgId: number | null = null;
  let anySent = false;
  let lastError = "";

  for (const cid of chatIds) {
    const resp = await telegramApiCall(settings.botToken, "sendMessage", {
      chat_id: cid,
      text: lines.join("\n"),
      parse_mode: "HTML",
      reply_markup: replyMarkup,
    });
    if (resp.ok) {
      anySent = true;
      if (!firstMsgId && resp.result?.message_id) {
        firstMsgId = Number(resp.result.message_id);
        await saveRequestTelegramMessageRef({
          requestId: params.requestId,
          chatId: cid,
          messageId: firstMsgId,
        }).catch(() => {});
      }
    } else {
      lastError = resp.description || "Không gửi được Telegram";
    }
  }

  return { sent: anySent, error: anySent ? undefined : lastError };
}

/**
 * Khi Admin duyệt hoặc từ chối trên giao diện Web (/settings), đồng bộ cập nhật lại tin nhắn trên Telegram (nếu có)
 */
export async function syncAdminDecisionToTelegramMessage(params: {
  chatId?: string | null;
  messageId?: number | null;
  decision: "APPROVED" | "REJECTED" | "REVOKED";
  fullName: string;
  username: string;
  userRole: string;
  deviceCode: string;
  actorName: string;
  otpCode?: string;
}): Promise<void> {
  if (!params.chatId || !params.messageId) return;
  const settings = await getAdminLoginSecuritySettings();
  if (!settings.telegramEnabled || !settings.botToken) return;

  const text =
    params.decision === "APPROVED" && params.otpCode
      ? [
          "✅ <b>ĐÃ DUYỆT &amp; CẤP MÃ OTP TRUY CẬP</b>",
          "━━━━━━━━━━━━━━━━━━━━",
          `👤 <b>Nhân sự:</b> ${escapeHtml(params.fullName)} (<code>${escapeHtml(params.username)}</code> • ${escapeHtml(params.userRole)})`,
          `💻 <b>MAC-ID Máy:</b> <code>${escapeHtml(params.deviceCode)}</code>`,
          `👮 <b>Người duyệt:</b> ${escapeHtml(params.actorName)}`,
          "",
          `🔑 <b>MÃ OTP (6 SỐ):</b>  <code>${escapeHtml(params.otpCode)}</code>`,
          "⏳ <i>Hiệu lực 10 phút — Hãy copy mã này gửi cho nhân viên nhập vào màn hình đăng nhập.</i>",
          "🔒 <i>Sau khi nhập đúng, máy này sẽ được tin cậy vĩnh viễn đến khi Admin thu hồi.</i>",
        ].join("\n")
      : [
          "❌ <b>ĐÃ TỪ CHỐI / THU HỒI THIẾT BỊ</b>",
          "━━━━━━━━━━━━━━━━━━━━",
          `👤 <b>Nhân sự:</b> ${escapeHtml(params.fullName)} (<code>${escapeHtml(params.username)}</code>)`,
          `💻 <b>MAC-ID Máy:</b> <code>${escapeHtml(params.deviceCode)}</code>`,
          `👮 <b>Xử lý bởi:</b> ${escapeHtml(params.actorName)}`,
        ].join("\n");

  await telegramApiCall(settings.botToken, "editMessageText", {
    chat_id: params.chatId,
    message_id: params.messageId,
    text,
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: [] },
  }).catch(() => {});
}

/**
 * Tiện ích cho trang /settings: Tự động dò Chat ID từ người vừa nhắn /start cho Bot Admin
 */
export async function detectAdminChatIdFromBot(botTokenInput?: string): Promise<{
  success: boolean;
  chatId?: string;
  senderDisplay?: string;
  botUsername?: string;
  error?: string;
}> {
  if (globalForAdminTele.__dpAdminTelePollerStatus) {
    globalForAdminTele.__dpAdminTelePollerStatus.conflictPausedUntil =
      Date.now() + 15_000;
  }
  const settings = await getAdminLoginSecuritySettings(true);
  const token =
    botTokenInput && !botTokenInput.includes("***")
      ? botTokenInput.trim()
      : settings.botToken;

  if (!token) {
    return {
      success: false,
      error: "Vui lòng nhập Bot Token của Bot Telegram Admin trước.",
    };
  }

  const meRes = await telegramApiCall(token, "getMe", {});
  if (!meRes.ok) {
    return {
      success: false,
      error: `Bot Token không hợp lệ: ${meRes.description || "Unauthorized"}`,
    };
  }

  const updRes = await telegramApiCall(token, "getUpdates", {
    limit: 25,
    timeout: 0,
  });
  if (!updRes.ok || !Array.isArray(updRes.result)) {
    return {
      success: false,
      botUsername: meRes.result?.username,
      error:
        updRes.error_code === 409
          ? "Bot đang mở kết nối chờ tin nhắn. Hãy gửi /start vào Bot trên Telegram rồi thử lại sau vài giây."
          : updRes.description || "Không đọc được danh sách tin nhắn từ Bot.",
    };
  }

  for (let i = updRes.result.length - 1; i >= 0; i--) {
    const u = updRes.result[i];
    const msg = u?.message || u?.channel_post || u?.callback_query?.message;
    const chat = msg?.chat;
    if (chat?.id != null) {
      const chatId = String(chat.id);
      const title =
        chat.title ||
        [chat.first_name, chat.last_name].filter(Boolean).join(" ") ||
        chat.username ||
        chatId;
      return {
        success: true,
        chatId,
        senderDisplay: `${title}${chat.username ? ` (@${chat.username})` : ""}`,
        botUsername: meRes.result?.username,
      };
    }
  }

  return {
    success: false,
    botUsername: meRes.result?.username,
    error: `Chưa thấy tin nhắn nào! Hãy mở Telegram tìm @${
      meRes.result?.username || "bot"
    } và bấm Start (/start), sau đó bấm lại nút Dò Chat ID.`,
  };
}

/**
 * Gửi tin nhắn kiểm tra kết nối tới Telegram Admin
 */
export async function sendAdminTelegramTestMessage(params?: {
  botToken?: string;
  adminChatId?: string;
}): Promise<{ success: boolean; error?: string }> {
  const settings = await getAdminLoginSecuritySettings(true);
  const token =
    params?.botToken && !params.botToken.includes("***")
      ? params.botToken.trim()
      : settings.botToken;
  const rawChat = (params?.adminChatId ?? settings.adminChatId).trim();
  const chatIds = parseAllowedChatIds(rawChat);

  if (!token) {
    return { success: false, error: "Chưa nhập Bot Token Telegram Admin." };
  }
  if (chatIds.length === 0) {
    return { success: false, error: "Chưa nhập Admin Chat ID." };
  }

  const nowStr = new Date().toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
  });

  const text = [
    "🛡️ <b>KẾT NỐI TELEGRAM ADMIN THÀNH CÔNG!</b>",
    "━━━━━━━━━━━━━━━━━━━━",
    "Bot này được dùng <b>độc lập</b> (tách riêng hoàn toàn với Telegram Thuê xe) để:",
    "1️⃣ Nhận cảnh báo khi nhân sự đăng nhập lần đầu hoặc đổi máy tính mới.",
    "2️⃣ Admin bấm <b>Xác nhận &amp; Cấp OTP</b> ngay trên Telegram để lấy mã 6 số gửi cho nhân sự.",
    `🕒 Thời gian test: <code>${escapeHtml(nowStr)}</code>`,
  ].join("\n");

  for (const cid of chatIds) {
    const resp = await telegramApiCall(token, "sendMessage", {
      chat_id: cid,
      text,
      parse_mode: "HTML",
    });
    if (!resp.ok) {
      return {
        success: false,
        error: `Lỗi gửi tới Chat ID ${cid}: ${resp.description || "Unknown error"}`,
      };
    }
  }

  return { success: true };
}

/**
 * Gửi cảnh báo khẩn cấp qua Telegram Admin khi có thiết bị lạ cố đăng nhập tài khoản Admin
 */
export async function sendAdminTelegramBlockedAlert(params: {
  username: string;
  fullName: string;
  deviceCode: string;
  lanMac?: string | null;
  clientIp: string;
  deviceInfo: string;
}): Promise<void> {
  const settings = await getAdminLoginSecuritySettings();
  if (!settings.telegramEnabled || !settings.botToken || !settings.adminChatId) {
    return;
  }
  const chatIds = parseAllowedChatIds(settings.adminChatId);
  if (chatIds.length === 0) return;

  const nowStr = new Date().toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
  });

  const text = [
    "🚨 <b>CẢNH BÁO BẢO MẬT: CHẶN ĐĂNG NHẬP ADMIN TỪ MÁY LẠ</b>",
    "━━━━━━━━━━━━━━━━━━━━",
    `👤 <b>Tài khoản:</b> ${escapeHtml(params.fullName)} (<code>${escapeHtml(params.username)}</code>)`,
    `💻 <b>MAC-ID Máy lạ:</b> <code>${escapeHtml(params.deviceCode)}</code>`,
    ...(params.lanMac
      ? [`🔌 <b>MAC LAN:</b> <code>${escapeHtml(params.lanMac)}</code>`]
      : []),
    `🌐 <b>Thiết bị / Trình duyệt:</b> ${escapeHtml(params.deviceInfo)}`,
    `📍 <b>IP kết nối:</b> <code>${escapeHtml(params.clientIp)}</code>`,
    `🕒 <b>Thời gian:</b> ${escapeHtml(nowStr)}`,
    "━━━━━━━━━━━━━━━━━━━━",
    "⛔ <i>Hệ thống đã chặn tuyệt đối truy cập Admin từ thiết bị này.</i>",
    "ℹ️ <i>Nếu chính bạn vừa đổi máy / cài lại trình duyệt và muốn đăng ký lại máy Admin mới, hãy nhắn lệnh</i> <code>/unlock_admin</code> <i>tại đây rồi đăng nhập lại từ máy mới.</i>",
  ].join("\n");

  for (const cid of chatIds) {
    await telegramApiCall(settings.botToken, "sendMessage", {
      chat_id: cid,
      text,
      parse_mode: "HTML",
    }).catch(() => {});
  }
}

/**
 * Thông báo xác nhận máy Admin duy nhất vừa được tự động khóa cứng
 */
export async function sendAdminTelegramBoundNotice(params: {
  username: string;
  fullName: string;
  deviceCode: string;
  lanMac?: string | null;
  clientIp: string;
  deviceInfo: string;
}): Promise<void> {
  const settings = await getAdminLoginSecuritySettings();
  if (!settings.telegramEnabled || !settings.botToken || !settings.adminChatId) {
    return;
  }
  const chatIds = parseAllowedChatIds(settings.adminChatId);
  if (chatIds.length === 0) return;

  const nowStr = new Date().toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
  });

  const text = [
    "🔒 <b>ĐÃ KHÓA CỨNG MÁY ADMIN DUY NHẤT</b>",
    "━━━━━━━━━━━━━━━━━━━━",
    `👤 <b>Admin:</b> ${escapeHtml(params.fullName)} (<code>${escapeHtml(params.username)}</code>)`,
    `💻 <b>MAC-ID Máy được cấp phép:</b> <code>${escapeHtml(params.deviceCode)}</code>`,
    ...(params.lanMac
      ? [`🔌 <b>MAC LAN:</b> <code>${escapeHtml(params.lanMac)}</code>`]
      : []),
    `🌐 <b>Thiết bị / Trình duyệt:</b> ${escapeHtml(params.deviceInfo)}`,
    `📍 <b>IP:</b> <code>${escapeHtml(params.clientIp)}</code>`,
    `🕒 <b>Thời gian:</b> ${escapeHtml(nowStr)}`,
    "━━━━━━━━━━━━━━━━━━━━",
    "🛡️ <i>Từ nay chỉ máy tính/trình duyệt này mới đăng nhập được tài khoản Admin. Nếu cần đổi máy, hãy nhắn</i> <code>/unlock_admin</code>.",
  ].join("\n");

  for (const cid of chatIds) {
    await telegramApiCall(settings.botToken, "sendMessage", {
      chat_id: cid,
      text,
      parse_mode: "HTML",
    }).catch(() => {});
  }
}

// ============================================================================
// Background Long-Polling Worker nhận sự kiện Admin bấm nút trên Telegram
// ============================================================================
const globalForAdminTele = globalThis as unknown as {
  __dpAdminTeleEpoch?: number;
  __dpAdminTeleWake?: (() => void) | null;
  __dpAdminTelePollerStatus?: {
    running: boolean;
    lastPollAt: string | null;
    conflictPausedUntil: number;
    lastError: string | null;
  };
};

export function wakeAdminTelegramPoller(): void {
  if (globalForAdminTele.__dpAdminTelePollerStatus) {
    globalForAdminTele.__dpAdminTelePollerStatus.conflictPausedUntil = 0;
  }
  globalForAdminTele.__dpAdminTeleWake?.();
}

export function getAdminTelegramPollerHealth() {
  return (
    globalForAdminTele.__dpAdminTelePollerStatus || {
      running: false,
      lastPollAt: null,
      conflictPausedUntil: 0,
      lastError: null,
    }
  );
}

async function handleTelegramUpdate(
  botToken: string,
  allowedChatIds: string[],
  update: any
): Promise<void> {
  // 1. Hỗ trợ lệnh /id, /start hoặc /unlock_admin để Admin quản lý thiết bị
  if (update?.message?.text) {
    const txt = String(update.message.text).trim();
    const chat = update.message.chat;
    if (
      chat?.id != null &&
      (txt === "/unlock_admin" || txt.startsWith("/unlock_admin@"))
    ) {
      const cid = String(chat.id);
      const fromId = String(update.message.from?.id ?? "");
      const isAuthorized =
        allowedChatIds.includes(cid) || allowedChatIds.includes(fromId);

      if (!isAuthorized) {
        await telegramApiCall(botToken, "sendMessage", {
          chat_id: cid,
          parse_mode: "HTML",
          text: "⛔ Tài khoản Telegram này không có quyền mở khóa thiết bị Admin!",
        });
        return;
      }

      const actorName = `Telegram Admin (${
        [update.message.from?.first_name, update.message.from?.last_name]
          .filter(Boolean)
          .join(" ") ||
        update.message.from?.username ||
        fromId ||
        cid
      })`;
      const revokedCount = await resetAdminTrustedDevices(actorName);
      invalidateUserSessionCache();

      await telegramApiCall(botToken, "sendMessage", {
        chat_id: cid,
        parse_mode: "HTML",
        text: [
          "🔓 <b>ĐÃ MỞ KHÓA THIẾT BỊ ADMIN</b>",
          "━━━━━━━━━━━━━━━━━━━━",
          `Đã thu hồi <b>${revokedCount}</b> máy Admin đã khóa trước đó.`,
          "👉 <i>Lần đăng nhập Admin tiếp theo từ trình duyệt của bạn sẽ tự động khóa cứng máy đó làm máy Admin duy nhất.</i>",
        ].join("\n"),
      });
      return;
    }

    if (
      chat?.id != null &&
      (txt === "/id" || txt.startsWith("/id@") || txt === "/start")
    ) {
      const cid = String(chat.id);
      const isAuthorized = allowedChatIds.includes(cid);
      await telegramApiCall(botToken, "sendMessage", {
        chat_id: cid,
        parse_mode: "HTML",
        text: isAuthorized
          ? `🛡️ <b>Bot Bảo mật Đăng nhập Đại Phát</b>\nChat ID của bạn (<code>${escapeHtml(
              cid
            )}</code>) đang được kích hoạt quyền Admin duyệt OTP.`
          : `ℹ️ Chat ID của hội thoại này là: <code>${escapeHtml(
              cid
            )}</code>\n<i>(Dán mã này vào mục Admin Chat ID trong trang Cài đặt Hệ thống để nhận thông báo duyệt OTP).</i>`,
      });
    }
  }

  // 2. Xử lý khi Admin bấm nút Inline Keyboard [✅ Xác nhận & Cấp OTP] hoặc [❌ Từ chối]
  const cb = update?.callback_query;
  if (!cb || !cb.data) return;

  const data = String(cb.data);
  if (
    !data.startsWith("login_otp_approve:") &&
    !data.startsWith("login_otp_trust:") &&
    !data.startsWith("login_otp_reject:")
  ) {
    return;
  }

  const clickChatId = String(cb.message?.chat?.id ?? cb.from?.id ?? "");
  const clickUserId = String(cb.from?.id ?? "");
  const isAuthorizedAdmin =
    allowedChatIds.includes(clickChatId) || allowedChatIds.includes(clickUserId);

  if (!isAuthorizedAdmin) {
    await telegramApiCall(botToken, "answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "⛔ Tài khoản Telegram này không có quyền Admin duyệt OTP!",
      show_alert: true,
    });
    return;
  }

  const requestId = Number(data.split(":")[1]);
  if (!Number.isFinite(requestId) || requestId <= 0) {
    await telegramApiCall(botToken, "answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "Yêu cầu không hợp lệ.",
    });
    return;
  }

  const adminActor = `Telegram Admin (${
    [cb.from?.first_name, cb.from?.last_name].filter(Boolean).join(" ") ||
    cb.from?.username ||
    clickUserId
  })`;

  if (data.startsWith("login_otp_approve:")) {
    const res = await adminApproveAndIssueOtp({
      requestId,
      actorName: adminActor,
    });

    if (!res.success || !res.otpCode || !res.device) {
      await telegramApiCall(botToken, "answerCallbackQuery", {
        callback_query_id: cb.id,
        text: res.error || "Không thể tạo OTP cho yêu cầu này.",
        show_alert: true,
      });
      return;
    }

    await telegramApiCall(botToken, "answerCallbackQuery", {
      callback_query_id: cb.id,
      text: `Đã tạo mã OTP: ${res.otpCode}`,
    });

    const approvedText = [
      "✅ <b>ĐÃ DUYỆT &amp; CẤP MÃ OTP TRUY CẬP</b>",
      "━━━━━━━━━━━━━━━━━━━━",
      `👤 <b>Nhân sự:</b> ${escapeHtml(res.device.fullName)} (<code>${escapeHtml(
        res.device.username
      )}</code> • ${escapeHtml(res.device.userRole)})`,
      `💻 <b>MAC-ID Máy:</b> <code>${escapeHtml(res.device.deviceCode)}</code>`,
      `🌐 <b>Thiết bị:</b> ${escapeHtml(res.device.deviceInfo || "")}`,
      `📍 <b>IP:</b> <code>${escapeHtml(res.device.clientIp)}</code>`,
      `👮 <b>Người duyệt:</b> ${escapeHtml(adminActor)}`,
      "",
      `🔑 <b>MÃ OTP CẤP PHÉP:</b>  <code>${escapeHtml(res.otpCode)}</code>`,
      "⏳ <i>Hiệu lực 10 phút — Hãy copy mã 6 số này gửi cho nhân viên nhập vào web.</i>",
      "🔒 <i>Sau khi nhập đúng, máy tính này được tin cậy vĩnh viễn đến khi Admin thu hồi.</i>",
    ].join("\n");

    if (cb.message?.message_id && cb.message?.chat?.id != null) {
      await telegramApiCall(botToken, "editMessageText", {
        chat_id: cb.message.chat.id,
        message_id: cb.message.message_id,
        text: approvedText,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "⚡ Duyệt vào thẳng",
                callback_data: `login_otp_trust:${requestId}`,
              },
              {
                text: "🔄 Cấp lại OTP mới",
                callback_data: `login_otp_approve:${requestId}`,
              },
            ],
            [
              {
                text: "🚫 Thu hồi / Hủy",
                callback_data: `login_otp_reject:${requestId}`,
              },
            ],
          ],
        },
      });
    }
    return;
  }

  if (data.startsWith("login_otp_trust:")) {
    const res = await adminUpdateLoginDeviceDecision({
      deviceId: requestId,
      action: "RESTORE_TRUST",
      actorName: adminActor,
      note: "Admin duyệt tin cậy thẳng qua Telegram (không cần nhập OTP)",
    });

    if (!res.success || !res.device) {
      await telegramApiCall(botToken, "answerCallbackQuery", {
        callback_query_id: cb.id,
        text: res.error || "Không thể duyệt thiết bị này.",
        show_alert: true,
      });
      return;
    }

    await telegramApiCall(botToken, "answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "Đã duyệt tin cậy thẳng! Trình duyệt nhân viên sẽ tự đăng nhập.",
    });

    if (cb.message?.message_id && cb.message?.chat?.id != null) {
      await telegramApiCall(botToken, "editMessageText", {
        chat_id: cb.message.chat.id,
        message_id: cb.message.message_id,
        parse_mode: "HTML",
        text: [
          "⚡ <b>ĐÃ DUYỆT VÀO THẲNG (TIN CẬY VĨNH VIỄN)</b>",
          "━━━━━━━━━━━━━━━━━━━━",
          `👤 <b>Nhân sự:</b> ${escapeHtml(res.device.fullName)} (<code>${escapeHtml(
            res.device.username
          )}</code> • ${escapeHtml(res.device.userRole)})`,
          `💻 <b>MAC-ID Máy:</b> <code>${escapeHtml(res.device.deviceCode)}</code>`,
          `👮 <b>Người duyệt:</b> ${escapeHtml(adminActor)}`,
          "🔓 <i>Màn hình đăng nhập của nhân sự sẽ tự động vào hệ thống trong vài giây.</i>",
        ].join("\n"),
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "🚫 Thu hồi quyền máy này",
                callback_data: `login_otp_reject:${requestId}`,
              },
            ],
          ],
        },
      });
    }
    return;
  }

  if (data.startsWith("login_otp_reject:")) {
    const res = await adminUpdateLoginDeviceDecision({
      deviceId: requestId,
      action: "REJECT",
      actorName: adminActor,
      note: "Admin từ chối trực tiếp trên Telegram",
    });

    if (res.userId) {
      invalidateUserSessionCache(res.userId);
    }

    await telegramApiCall(botToken, "answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "Đã từ chối / hủy quyền truy cập thiết bị này.",
    });

    if (res.device && cb.message?.message_id && cb.message?.chat?.id != null) {
      await telegramApiCall(botToken, "editMessageText", {
        chat_id: cb.message.chat.id,
        message_id: cb.message.message_id,
        parse_mode: "HTML",
        text: [
          "❌ <b>ĐÃ TỪ CHỐI TRUY CẬP THIẾT BỊ</b>",
          "━━━━━━━━━━━━━━━━━━━━",
          `👤 <b>Nhân sự:</b> ${escapeHtml(res.device.fullName)} (<code>${escapeHtml(
            res.device.username
          )}</code>)`,
          `💻 <b>MAC-ID Máy:</b> <code>${escapeHtml(res.device.deviceCode)}</code>`,
          `👮 <b>Người xử lý:</b> ${escapeHtml(adminActor)}`,
        ].join("\n"),
        reply_markup: { inline_keyboard: [] },
      });
    }
  }
}

export function startAdminTelegramPoller(): void {
  if (process.env.ADMIN_TELEGRAM_POLLING === "0") {
    return;
  }
  // Khi mở song song máy Local (next dev) và VPS (production), mặc định nhường quyền long-polling Telegram cho VPS
  // để tránh xung đột 409 hoặc 2 máy cùng bắt 1 sự kiện bấm nút sinh ra 2 mã OTP đè nhau!
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.ADMIN_TELEGRAM_POLLING !== "1"
  ) {
    if (globalForAdminTele.__dpAdminTelePollerStatus?.running) {
      globalForAdminTele.__dpAdminTeleEpoch =
        (globalForAdminTele.__dpAdminTeleEpoch || 0) + 1;
      globalForAdminTele.__dpAdminTelePollerStatus.running = false;
      globalForAdminTele.__dpAdminTeleWake?.();
    }
    return;
  }
  if (
    globalForAdminTele.__dpAdminTelePollerStatus?.running &&
    globalForAdminTele.__dpAdminTeleEpoch
  ) {
    wakeAdminTelegramPoller();
    return;
  }

  const myEpoch = (globalForAdminTele.__dpAdminTeleEpoch || 0) + 1;
  globalForAdminTele.__dpAdminTeleEpoch = myEpoch;
  globalForAdminTele.__dpAdminTelePollerStatus = {
    running: true,
    lastPollAt: null,
    conflictPausedUntil: 0,
    lastError: null,
  };

  const waitInterruptible = (ms: number) =>
    new Promise<void>((resolve) => {
      const t = setTimeout(() => {
        if (globalForAdminTele.__dpAdminTeleWake === wakeFn) {
          globalForAdminTele.__dpAdminTeleWake = null;
        }
        resolve();
      }, ms);
      const wakeFn = () => {
        clearTimeout(t);
        globalForAdminTele.__dpAdminTeleWake = null;
        resolve();
      };
      globalForAdminTele.__dpAdminTeleWake = wakeFn;
    });

  void (async () => {
    while (globalForAdminTele.__dpAdminTeleEpoch === myEpoch) {
      try {
        const st = globalForAdminTele.__dpAdminTelePollerStatus!;
        if (st.conflictPausedUntil > Date.now()) {
          await waitInterruptible(5_000);
          continue;
        }

        const settings = await getAdminLoginSecuritySettings();
        if (
          !settings.telegramEnabled ||
          !settings.botToken ||
          !settings.adminChatId
        ) {
          await waitInterruptible(8_000);
          continue;
        }

        const allowedChats = parseAllowedChatIds(settings.adminChatId);
        const offset = settings.lastUpdateId > 0 ? settings.lastUpdateId + 1 : 0;

        const resp = await telegramApiCall(
          settings.botToken,
          "getUpdates",
          {
            offset,
            timeout: 12,
            allowed_updates: ["callback_query", "message"],
          },
          18_000
        );

        st.lastPollAt = new Date().toISOString();

        if (!resp.ok) {
          if (resp.error_code === 409) {
            st.conflictPausedUntil = Date.now() + 60_000;
            st.lastError =
              "409 Conflict: Một máy chủ khác đang lắng nghe Bot Telegram này.";
            await waitInterruptible(5_000);
            continue;
          }
          st.lastError = resp.description || "Lỗi kết nối Telegram";
          await waitInterruptible(6_000);
          continue;
        }

        st.lastError = null;
        const updates = Array.isArray(resp.result) ? resp.result : [];
        let maxUpdateId = settings.lastUpdateId;

        for (const upd of updates) {
          const uid = Number(upd?.update_id || 0);
          if (uid > maxUpdateId) {
            maxUpdateId = uid;
          }
          if (uid > 0) {
            const claimed = await tryClaimAdminTelegramUpdateId(uid).catch(
              () => true
            );
            if (!claimed) {
              continue;
            }
          }
          await handleTelegramUpdate(settings.botToken, allowedChats, upd).catch(
            (e) => console.error("[AdminTelegram] Handle update error:", e)
          );
        }

        if (maxUpdateId > settings.lastUpdateId) {
          await updateAdminTelegramLastUpdateId(maxUpdateId).catch(() => {});
        }
      } catch (err: any) {
        if (globalForAdminTele.__dpAdminTelePollerStatus) {
          globalForAdminTele.__dpAdminTelePollerStatus.lastError = String(
            err?.message || err
          );
        }
        await waitInterruptible(6_000);
      }
    }
  })();
}

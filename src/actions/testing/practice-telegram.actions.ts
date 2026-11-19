"use server";

import { getDbConnection } from "@/lib/db";
import { getSession } from "@/lib/auth";
import sql from "mssql";
import {
  ensureTelegramSettingsTable,
  sendTelegramHtmlMessage,
  TelegramPracticeSettings,
} from "@/lib/telegram-notify";

export type DetectedTelegramChat = {
  chatId: string;
  title: string;
  type: string;
};

export async function getTelegramPracticeSettings(): Promise<{
  success: boolean;
  data?: TelegramPracticeSettings;
  error?: string;
}> {
  const session = await getSession();
  if (!session) return { success: false, error: "Unauthorized" };

  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTelegramSettingsTable(pool);
    const res = await pool
      .request()
      .query(`SELECT TOP 1 enabled, bot_token, chat_id, only_share_link FROM practice_telegram_settings WHERE id = 1`);

    if (res.recordset.length === 0) {
      return {
        success: true,
        data: { enabled: false, bot_token: "", chat_id: "", only_share_link: false },
      };
    }

    const row = res.recordset[0];
    return {
      success: true,
      data: {
        enabled: Boolean(row.enabled),
        bot_token: row.bot_token || "",
        chat_id: row.chat_id || "",
        only_share_link: Boolean(row.only_share_link),
      },
    };
  } catch (error: any) {
    console.error("Lỗi khi tải cấu hình Telegram:", error);
    return { success: false, error: error.message };
  }
}

export async function saveTelegramPracticeSettings(settings: TelegramPracticeSettings) {
  const session = await getSession();
  if (!session) return { success: false, error: "Unauthorized" };

  const cleanToken = (settings.bot_token || "").trim();
  const cleanChatId = (settings.chat_id || "").trim();

  if (settings.enabled && (!cleanToken || !cleanChatId)) {
    return { success: false, error: "Vui lòng nhập đầy đủ Bot Token và Chat ID khi bật thông báo!" };
  }

  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTelegramSettingsTable(pool);

    await pool
      .request()
      .input("enabled", sql.Bit, settings.enabled ? 1 : 0)
      .input("bot_token", sql.NVarChar, cleanToken)
      .input("chat_id", sql.NVarChar, cleanChatId)
      .input("only_share_link", sql.Bit, settings.only_share_link ? 1 : 0)
      .query(`
        IF EXISTS (SELECT 1 FROM practice_telegram_settings WHERE id = 1)
          UPDATE practice_telegram_settings
          SET enabled = @enabled,
              bot_token = @bot_token,
              chat_id = @chat_id,
              only_share_link = @only_share_link,
              updated_at = GETDATE()
          WHERE id = 1
        ELSE
          INSERT INTO practice_telegram_settings (id, enabled, bot_token, chat_id, only_share_link)
          VALUES (1, @enabled, @bot_token, @chat_id, @only_share_link)
      `);

    return { success: true };
  } catch (error: any) {
    console.error("Lỗi lưu cấu hình Telegram:", error);
    return { success: false, error: error.message };
  }
}

// Tự động quét getUpdates của Bot để lấy danh sách Chat ID cá nhân / nhóm vừa nhắn tin cho Bot
export async function detectTelegramChats(botToken: string): Promise<{
  success: boolean;
  chats?: DetectedTelegramChat[];
  botUsername?: string;
  error?: string;
}> {
  const session = await getSession();
  if (!session) return { success: false, error: "Unauthorized" };

  const cleanToken = (botToken || "").trim();
  if (!cleanToken) {
    return { success: false, error: "Vui lòng dán Bot Token trước khi tìm Chat ID!" };
  }

  try {
    const [meRes, updatesRes] = await Promise.all([
      fetch(`https://api.telegram.org/bot${cleanToken}/getMe`, { signal: AbortSignal.timeout(6000) }),
      fetch(`https://api.telegram.org/bot${cleanToken}/getUpdates?limit=30`, { signal: AbortSignal.timeout(6000) }),
    ]);

    const meJson = await meRes.json().catch(() => null);
    if (!meRes.ok || !meJson?.ok) {
      return { success: false, error: "Bot Token không hợp lệ! Vui lòng kiểm tra lại mã từ @BotFather." };
    }

    const updatesJson = await updatesRes.json().catch(() => null);
    const updates = Array.isArray(updatesJson?.result) ? updatesJson.result : [];

    const chatMap = new Map<string, DetectedTelegramChat>();
    for (let i = updates.length - 1; i >= 0; i--) {
      const u = updates[i];
      const chat =
        u?.message?.chat ||
        u?.edited_message?.chat ||
        u?.my_chat_member?.chat ||
        u?.channel_post?.chat;
      if (!chat || chat.id == null) continue;
      const idStr = String(chat.id);
      if (chatMap.has(idStr)) continue;

      const fullName = [chat.first_name, chat.last_name].filter(Boolean).join(" ");
      const title =
        chat.title ||
        fullName ||
        (chat.username ? `@${chat.username}` : `Chat ${idStr}`);
      const typeLabel =
        chat.type === "private"
          ? "Cá nhân"
          : chat.type === "group" || chat.type === "supergroup"
          ? "Nhóm (Group)"
          : chat.type === "channel"
          ? "Kênh (Channel)"
          : chat.type;

      chatMap.set(idStr, {
        chatId: idStr,
        title: chat.username && chat.type === "private" ? `${title} (@${chat.username})` : title,
        type: typeLabel,
      });
    }

    return {
      success: true,
      botUsername: meJson.result?.username || undefined,
      chats: Array.from(chatMap.values()),
    };
  } catch (error: any) {
    console.error("Lỗi khi dò tìm Chat ID Telegram:", error);
    return { success: false, error: "Không thể kết nối tới máy chủ Telegram: " + error.message };
  }
}

export async function sendTestTelegramPracticeMessage(botToken: string, chatId: string) {
  const session = await getSession();
  if (!session) return { success: false, error: "Unauthorized" };

  const testMsg = [
    `✅ <b>KẾT NỐI TELEGRAM THÀNH CÔNG!</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `Hệ thống <b>Quản lý Lịch tập xe Đại Phát</b> đã sẵn sàng gửi thông báo tự động cho Admin mỗi khi có giáo viên / đầu mối đăng ký ca tập xe mới.`,
    `🕒 <i>Thời gian kiểm tra: ${new Date().toLocaleString("vi-VN")}</i>`,
  ].join("\n");

  const res = await sendTelegramHtmlMessage(botToken, chatId, testMsg);
  if (!res.ok) {
    return { success: false, error: res.error };
  }
  return { success: true };
}

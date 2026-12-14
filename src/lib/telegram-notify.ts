import { getDbConnection } from "@/lib/db";
import sql from "mssql";

export type TelegramPracticeSettings = {
  enabled: boolean;
  bot_token: string;
  chat_id: string;
  only_share_link: boolean;
};

export async function ensureTelegramSettingsTable(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='practice_telegram_settings' AND xtype='U')
    CREATE TABLE practice_telegram_settings (
      id INT NOT NULL PRIMARY KEY,
      enabled BIT NOT NULL DEFAULT 1,
      bot_token NVARCHAR(255) NOT NULL DEFAULT '',
      chat_id NVARCHAR(100) NOT NULL DEFAULT '',
      only_share_link BIT NOT NULL DEFAULT 0,
      updated_at DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);
}

function escapeHtml(text: string): string {
  return (text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatDateVNFromISO(dateISO: string): string {
  const [y, m, d] = (dateISO || "").split("-").map(Number);
  if (!y || !m || !d) return dateISO;
  const weekdays = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
  const dt = new Date(y, m - 1, d);
  return `${weekdays[dt.getDay()]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

export async function sendTelegramHtmlMessage(botToken: string, chatId: string, htmlText: string) {
  const cleanToken = botToken.trim();
  const cleanChatId = chatId.trim();
  if (!cleanToken || !cleanChatId) {
    return { ok: false, error: "Thiếu Bot Token hoặc Chat ID" };
  }

  const res = await fetch(`https://api.telegram.org/bot${cleanToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: cleanChatId,
      text: htmlText,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(6000),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.description || `HTTP ${res.status}` };
  }
  return { ok: true };
}

// Gửi thông báo bất đồng bộ khi có người đăng ký tập xe mới (không làm chậm hay chặn thao tác lưu DB)
export async function notifyNewPracticeBookingTelegram(params: {
  registrant_type: "teacher" | "agent";
  registrant_id: number;
  registrant_name: string;
  practice_date: string;
  start_hour: number;
  duration_hours: number;
  so_xe?: string | null;
  bien_so?: string | null;
  hang_xe?: string | null;
  ten_san?: string | null;
}) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTelegramSettingsTable(pool);

    const cfgRes = await pool
      .request()
      .query(`SELECT TOP 1 enabled, bot_token, chat_id, only_share_link FROM practice_telegram_settings WHERE id = 1`);

    if (cfgRes.recordset.length === 0) return;
    const cfg = cfgRes.recordset[0];
    if (!cfg.enabled || !cfg.bot_token || !cfg.chat_id) return;

    const isFromShareLink = params.registrant_id === -1;
    if (cfg.only_share_link && !isFromShareLink) return;

    const sourceLabel =
      params.registrant_type === "agent"
        ? "Đầu mối (Admin đặt)"
        : isFromShareLink
        ? "Giáo viên tự đăng ký (Link chia sẻ)"
        : "Giáo viên (Admin đặt)";

    const endHour = params.start_hour + params.duration_hours;
    const pad2 = (n: number) => String(n).padStart(2, "0");
    const carInfo = [
      params.so_xe ? `Số ${escapeHtml(params.so_xe)}` : "",
      params.bien_so ? escapeHtml(params.bien_so) : "",
      params.hang_xe ? `Hạng ${escapeHtml(params.hang_xe)}` : "",
    ]
      .filter(Boolean)
      .join(" • ");

    const message = [
      `🚗 <b>ĐĂNG KÝ LỊCH TẬP XE MỚI</b>`,
      `━━━━━━━━━━━━━━━━━━`,
      `👤 <b>Người đăng ký:</b> ${escapeHtml(params.registrant_name)}`,
      `🏷️ <b>Nguồn đặt:</b> <i>${escapeHtml(sourceLabel)}</i>`,
      `📅 <b>Ngày tập:</b> ${escapeHtml(formatDateVNFromISO(params.practice_date))}`,
      `⏰ <b>Khung giờ:</b> ${pad2(params.start_hour)}:00 - ${pad2(endHour)}:00 <b>(${params.duration_hours} giờ)</b>`,
      `🚘 <b>Xe sát hạch:</b> ${carInfo || "—"}`,
      `📍 <b>Sân thi:</b> ${escapeHtml(params.ten_san || "—")}`,
    ].join("\n");

    await sendTelegramHtmlMessage(cfg.bot_token, cfg.chat_id, message);
  } catch (err) {
    console.error("Không thể gửi thông báo Telegram (đã bỏ qua để không ảnh hưởng đăng ký):", err);
  }
}

export async function notifyYardPracticeTelegram(params: {
  event_type: "booking" | "checkin" | "checkout" | "auto_close";
  registrant_type: "teacher" | "agent";
  registrant_id: number;
  registrant_name: string;
  booking_source?: string;
  practice_date: string;
  start_hour: number;
  duration_hours: number;
  check_in_hm?: string | null;
  check_out_hm?: string | null;
  actual_minutes?: number | null;
  billed_hours?: number | null;
  so_xe?: string | null;
  bien_so?: string | null;
  hang_xe?: string | null;
  ten_san?: string | null;
  unit_price?: number | null;
  total_amount?: number | null;
}) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTelegramSettingsTable(pool);

    const cfgRes = await pool
      .request()
      .query(`SELECT TOP 1 enabled, bot_token, chat_id, only_share_link FROM practice_telegram_settings WHERE id = 1`);

    if (cfgRes.recordset.length === 0) return;
    const cfg = cfgRes.recordset[0];
    if (!cfg.enabled || !cfg.bot_token || !cfg.chat_id) return;

    const isExternalAction =
      params.event_type === "checkin" ||
      params.event_type === "checkout" ||
      params.event_type === "auto_close" ||
      params.registrant_id === -1 ||
      params.booking_source === "share_link" ||
      params.booking_source === "qr_walkin";
    if (cfg.only_share_link && !isExternalAction) return;

    const endHour = params.start_hour + params.duration_hours;
    const pad2 = (n: number) => String(n).padStart(2, "0");
    const carInfo = [
      params.so_xe ? `Số ${escapeHtml(params.so_xe)}` : "",
      params.bien_so ? escapeHtml(params.bien_so) : "",
      params.hang_xe ? `Hạng ${escapeHtml(params.hang_xe)}` : "",
    ]
      .filter(Boolean)
      .join(" • ");

    let header = `🚙 <b>ĐĂNG KÝ THUÊ XE TẬP TRONG SÂN</b>`;
    if (params.event_type === "checkin") {
      header = `🟢 <b>BẮT ĐẦU TẬP XE SÂN (CHECK-IN QR)</b>`;
    } else if (params.event_type === "checkout") {
      header = `🏁 <b>KẾT THÚC TẬP XE SÂN (CHECK-OUT QR)</b>`;
    } else if (params.event_type === "auto_close") {
      header = `⚠️ <b>TỰ ĐỘNG CHỐT CA CŨ KHI NHẬN XE MỚI</b>`;
    }

    const lines = [
      header,
      `━━━━━━━━━━━━━━━━━━`,
      `👤 <b>Giáo viên / Đầu mối:</b> ${escapeHtml(params.registrant_name)}`,
      `📅 <b>Ngày tập:</b> ${escapeHtml(formatDateVNFromISO(params.practice_date))}`,
      `⏰ <b>Khung lịch:</b> ${pad2(params.start_hour)}:00 - ${pad2(endHour)}:00 <b>(${params.duration_hours} giờ)</b>`,
    ];

    if (params.check_in_hm || params.check_out_hm) {
      lines.push(
        `⏱️ <b>Giờ quét QR:</b> ${escapeHtml(params.check_in_hm || "—")} → ${escapeHtml(params.check_out_hm || "Đang tập...")}`
      );
    }
    if (params.actual_minutes != null) {
      const h = Math.floor(params.actual_minutes / 60);
      const m = params.actual_minutes % 60;
      const durStr = h > 0 ? `${h} giờ ${m} phút` : `${m} phút`;
      const billStr = params.billed_hours != null ? ` (Tính tiền: <b>${params.billed_hours}h</b>)` : "";
      lines.push(`📊 <b>Thực tập:</b> ${durStr}${billStr}`);
    }
    if (params.total_amount != null) {
      const unitStr =
        params.unit_price && params.unit_price > 0
          ? ` (${Math.round(params.unit_price).toLocaleString("vi-VN")} đ/h)`
          : "";
      lines.push(
        `💰 <b>Thành tiền tập:</b> ${Math.round(params.total_amount).toLocaleString("vi-VN")} đ${unitStr}`
      );
    }

    lines.push(`🚘 <b>Xe tập sân:</b> ${carInfo || "—"}`);
    lines.push(`📍 <b>Sân tập:</b> ${escapeHtml(params.ten_san || "—")}`);

    await sendTelegramHtmlMessage(cfg.bot_token, cfg.chat_id, lines.join("\n"));
  } catch (err) {
    console.error("Không thể gửi thông báo Telegram sân tập:", err);
  }
}

"use server";

import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import {
  ensureZaloAiSchema,
  loadZaloAiConfig,
  isWithinVietnamWorkingHours,
  generateZaloAiResponse,
  sendZaloAlertToAdmin,
  type ReasoningLevel,
} from "@/lib/zalo-ai-engine";
import { getValidZaloAccessToken, refreshZaloToken } from "@/actions/zalo";
import { getSession, requireModulePermission, requireRoles } from "@/lib/auth";
import { revalidatePath } from "next/cache";

const MASKED_SECRET = "••••••••••••";

// Bộ hẹn giờ gom tin nhắn dồn dập (Debounce) theo từng ZaloUserId trong bộ nhớ tiến trình
const pendingDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

export async function getZaloAiDashboardData() {
  await requireModulePermission("zalo_ai_bot");
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureZaloAiSchema(pool);

  const [cfg, kbRes, statsRes, followersRes, techTicketsRes] =
    await Promise.all([
      loadZaloAiConfig(),
      pool
        .request()
        .query(
          "SELECT * FROM ZaloOA_KnowledgeBase ORDER BY Category ASC, ID DESC"
        ),
      pool.request().query(`
        SELECT
          (SELECT COUNT(*) FROM ZaloOA_Messages WHERE StaffName LIKE N'%AI%') AS TotalAiReplies,
          (SELECT COUNT(*) FROM ZaloOA_Conversations WHERE CustomerTag IN (N'Cần nhân viên hỗ trợ', N'Liên quan tiền bạc', N'Hỗ trợ kỹ thuật Online')) AS PendingHandoffs,
          (SELECT COUNT(*) FROM ZaloOA_Conversations WHERE CustomerTag = N'Liên quan tiền bạc') AS MoneyAlerts,
          (SELECT COUNT(*) FROM ZaloOA_Conversations WHERE CustomerTag = N'Tư vấn khóa mới') AS CapturedLeads,
          (SELECT COUNT(*) FROM ZaloOA_TechSupportTickets WHERE Status = N'PENDING') AS PendingTechTickets
      `),
      pool.request().query(`
        SELECT TOP 50 ZaloUserId, DisplayName, LinkedPhone
        FROM ZaloOA_Conversations
        WHERE ZaloUserId NOT LIKE N'demo_%'
        ORDER BY LastMessageAt DESC
      `),
      pool.request().query(`
        SELECT TOP 100 *
        FROM ZaloOA_TechSupportTickets
        ORDER BY CASE WHEN Status = N'PENDING' THEN 0 ELSE 1 END ASC, CreatedAt DESC, ID DESC
      `),
    ]);

  const safeConfig = cfg
    ? {
        ...cfg,
        ApiKey: cfg.ApiKey ? MASKED_SECRET : "",
      }
    : cfg;

  return {
    config: safeConfig,
    knowledgeBase: kbRes.recordset,
    followers: followersRes.recordset,
    techTickets: techTicketsRes.recordset,
    stats: statsRes.recordset[0] || {
      TotalAiReplies: 0,
      PendingHandoffs: 0,
      MoneyAlerts: 0,
      CapturedLeads: 0,
      PendingTechTickets: 0,
    },
  };
}

export async function saveZaloAiConfig(data: {
  OperatingMode: "OFF" | "SUGGEST_ONLY" | "AFTER_HOURS" | "AUTO";
  Provider: "gemini" | "openai";
  ModelName: string;
  ReasoningLevel?: ReasoningLevel;
  ApiKey: string;
  ApiBaseUrl?: string;
  AdminZaloUserId?: string;
  WorkStartHour: string;
  WorkEndHour: string;
  WorkSunday: boolean;
  HumanTakeoverMinutes: number;
  DebounceSeconds: number;
  ShareStudentFee?: boolean;
  SystemPrompt: string;
}) {
  try {
    await requireModulePermission("zalo_ai_bot");
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloAiSchema(pool);

    const trimmedKey = (data.ApiKey || "").trim();
    const keepExistingKey = trimmedKey === MASKED_SECRET;
    const validReasoning: ReasoningLevel =
      data.ReasoningLevel === "FAST" || data.ReasoningLevel === "DEEP"
        ? data.ReasoningLevel
        : "BALANCED";

    await pool
      .request()
      .input("Mode", sql.NVarChar(30), data.OperatingMode)
      .input("Provider", sql.NVarChar(30), data.Provider)
      .input("Model", sql.NVarChar(100), (data.ModelName || "").trim())
      .input("Reasoning", sql.NVarChar(20), validReasoning)
      .input("KeepKey", sql.Bit, keepExistingKey ? 1 : 0)
      .input(
        "ApiKey",
        sql.NVarChar(500),
        keepExistingKey ? null : trimmedKey || null
      )
      .input(
        "ApiBaseUrl",
        sql.NVarChar(500),
        (data.ApiBaseUrl || "").trim() || null
      )
      .input(
        "AdminZalo",
        sql.NVarChar(200),
        (data.AdminZaloUserId || "").trim() || null
      )
      .input("StartH", sql.NVarChar(10), data.WorkStartHour || "07:30")
      .input("EndH", sql.NVarChar(10), data.WorkEndHour || "17:30")
      .input("Sun", sql.Bit, data.WorkSunday ? 1 : 0)
      .input(
        "Takeover",
        sql.Int,
        Math.max(0, Number(data.HumanTakeoverMinutes) || 60)
      )
      .input(
        "Debounce",
        sql.Int,
        Math.min(15, Math.max(1, Number(data.DebounceSeconds) || 4))
      )
      .input("ShareFee", sql.Bit, data.ShareStudentFee ? 1 : 0)
      .input("Prompt", sql.NVarChar(sql.MAX), data.SystemPrompt || "")
      .query(`
        UPDATE ZaloOA_AIConfig
        SET OperatingMode = @Mode,
            Provider = @Provider,
            ModelName = @Model,
            ReasoningLevel = @Reasoning,
            ApiKey = CASE WHEN @KeepKey = 1 THEN ApiKey ELSE @ApiKey END,
            ApiBaseUrl = @ApiBaseUrl,
            AdminZaloUserId = @AdminZalo,
            WorkStartHour = @StartH,
            WorkEndHour = @EndH,
            WorkSunday = @Sun,
            HumanTakeoverMinutes = @Takeover,
            DebounceSeconds = @Debounce,
            ShareStudentFee = @ShareFee,
            SystemPrompt = @Prompt,
            UpdatedAt = GETDATE()
      `);

    revalidatePath("/zalo-oa/ai-bot");
    revalidatePath("/zalo-oa/inbox");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function upsertZaloKnowledgeItem(item: {
  id?: number;
  category: string;
  question: string;
  answer: string;
  isActive?: boolean;
}) {
  try {
    await requireModulePermission(["zalo_ai_bot", "zalo_inbox"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloAiSchema(pool);

    if (item.id) {
      await pool
        .request()
        .input("ID", sql.Int, item.id)
        .input("Cat", sql.NVarChar(100), item.category.trim() || "Chung")
        .input("Q", sql.NVarChar(300), item.question.trim())
        .input("A", sql.NVarChar(2000), item.answer.trim())
        .input("Active", sql.Bit, item.isActive === false ? 0 : 1)
        .query(`
          UPDATE ZaloOA_KnowledgeBase
          SET Category = @Cat, Question = @Q, Answer = @A, IsActive = @Active
          WHERE ID = @ID
        `);
    } else {
      await pool
        .request()
        .input("Cat", sql.NVarChar(100), item.category.trim() || "Chung")
        .input("Q", sql.NVarChar(300), item.question.trim())
        .input("A", sql.NVarChar(2000), item.answer.trim())
        .query(`
          INSERT INTO ZaloOA_KnowledgeBase (Category, Question, Answer, IsActive)
          VALUES (@Cat, @Q, @A, 1)
        `);
    }

    revalidatePath("/zalo-oa/ai-bot");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteZaloKnowledgeItem(id: number) {
  try {
    await requireModulePermission("zalo_ai_bot");
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("ID", sql.Int, id)
      .query("DELETE FROM ZaloOA_KnowledgeBase WHERE ID = @ID");
    revalidatePath("/zalo-oa/ai-bot");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Đánh dấu xử lý hoặc mở lại Phiếu Hỗ trợ Kỹ thuật Học Online
 */
export async function updateZaloTechTicketStatus(params: {
  id: number;
  status: "PENDING" | "RESOLVED";
  resolvedNote?: string;
  sendZaloReply?: boolean;
}) {
  try {
    await requireModulePermission(["zalo_ai_bot", "zalo_inbox", "dao_tao"]);
    const session = await getSession();
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloAiSchema(pool);

    const staffName = session?.fullName || session?.username || "Kỹ thuật";
    const cleanNote = (params.resolvedNote || "").trim();

    const ticketRes = await pool
      .request()
      .input("ID", sql.Int, params.id)
      .input("Status", sql.NVarChar(30), params.status)
      .input("Note", sql.NVarChar(500), cleanNote || null)
      .input(
        "By",
        sql.NVarChar(150),
        params.status === "RESOLVED" ? staffName : null
      )
      .query(`
        UPDATE ZaloOA_TechSupportTickets
        SET Status = @Status,
            ResolvedNote = COALESCE(@Note, ResolvedNote),
            ResolvedBy = @By,
            ResolvedAt = CASE WHEN @Status = N'RESOLVED' THEN GETDATE() ELSE NULL END
        OUTPUT INSERTED.ZaloUserId, INSERTED.CCCD, INSERTED.CourseCode, INSERTED.ResolvedNote
        WHERE ID = @ID
      `);

    const ticketRow = ticketRes.recordset[0];
    const zaloUserId = ticketRow?.ZaloUserId;
    let zaloNotified = false;
    let zaloNotifyError: string | undefined;

    if (zaloUserId && params.status === "RESOLVED") {
      await pool
        .request()
        .input("UserId", sql.NVarChar(100), zaloUserId)
        .query(`
          UPDATE ZaloOA_Conversations
          SET CustomerTag = CASE WHEN CustomerTag = N'Hỗ trợ kỹ thuật Online' THEN N'Đã xử lý' ELSE CustomerTag END,
              UpdatedAt = GETUTCDATE()
          WHERE ZaloUserId = @UserId
        `);

      if (params.sendZaloReply !== false) {
        const finalNote =
          cleanNote ||
          ticketRow?.ResolvedNote ||
          "Đã kiểm tra và kích hoạt lại tài khoản học Online";
        const cccdText = ticketRow?.CCCD ? ` (CCCD: ${ticketRow.CCCD})` : "";
        const replyText =
          `Dạ bộ phận Kỹ thuật Trung tâm Đại Phát đã xử lý xong phiếu hỗ trợ Học Lý thuyết Online của anh/chị${cccdText}.\n` +
          `• Kết quả xử lý: ${finalNote}.\n` +
          `Anh/chị vui lòng truy cập lại https://portal.gdnndaiphat.edu.vn để đăng nhập và tiếp tục học nhé ạ!`;

        try {
          const { sendZaloChatReply } = await import("@/actions/zalo-chat");
          const sendRes = await sendZaloChatReply({
            zaloUserId,
            text: replyText,
          });
          zaloNotified = Boolean(sendRes?.success);
          if (!sendRes?.success && sendRes?.error) {
            zaloNotifyError = sendRes.error;
          }
        } catch (notifyErr: any) {
          zaloNotifyError = notifyErr?.message || String(notifyErr);
        }
      }
    }

    revalidatePath("/zalo-oa/ai-bot");
    revalidatePath("/zalo-oa/inbox");
    return { success: true, zaloNotified, zaloNotifyError };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteZaloTechTicket(id: number) {
  try {
    await requireModulePermission("zalo_ai_bot");
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("ID", sql.Int, id)
      .query("DELETE FROM ZaloOA_TechSupportTickets WHERE ID = @ID");
    revalidatePath("/zalo-oa/ai-bot");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Bật / Tắt AI riêng trên từng cuộc hội thoại cụ thể (và xóa thời gian khóa tạm thời nếu bật lại)
 */
export async function toggleConversationAi(
  zaloUserId: string,
  enabled: boolean
) {
  try {
    await requireModulePermission(["zalo_inbox", "zalo_ai_bot", "zalo_oa"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloAiSchema(pool);
    await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .input("Enabled", sql.Bit, enabled ? 1 : 0)
      .query(`
        UPDATE ZaloOA_Conversations
        SET AiEnabled = @Enabled,
            HumanTakeoverUntil = CASE WHEN @Enabled = 1 THEN NULL ELSE HumanTakeoverUntil END,
            UpdatedAt = GETDATE()
        WHERE ZaloUserId = @UserId
      `);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Gửi thử tin nhắn cảnh báo tiền bạc tới Zalo của Admin để kiểm tra kết nối
 */
export async function sendTestAdminZaloAlert(adminZaloUserId: string) {
  const clean = (adminZaloUserId || "").trim();
  if (!clean) {
    return {
      success: false,
      error: "Vui lòng chọn hoặc nhập Zalo User ID của Admin trước khi gửi thử.",
    };
  }

  const res = await sendZaloAlertToAdmin(
    [
      "🔔 [KIỂM TRA KẾT NỐI BÁO QUẢN TRỊ VIÊN ZALO OA]",
      "Hệ thống Trợ lý AI Đại Phát đã kết nối thành công với Zalo của Quản trị viên.",
      "Từ nay mọi tin nhắn liên quan đến Tiền bạc/Học phí, Lỗi kỹ thuật Học Online hoặc khi Học viên yêu cầu gặp người hỗ trợ sẽ được báo trực tiếp về đây.",
    ].join("\n"),
    clean
  );

  if (res.sentCount > 0) {
    return { success: true, sentCount: res.sentCount };
  }
  return {
    success: false,
    error: res.errors.join("; ") || "Không gửi được tin nhắn tới Admin.",
  };
}

/**
 * Thử nghiệm chat trực tiếp tại Phòng Thử nghiệm AI (Playground)
 */
export async function testZaloAiPlayground(
  history: Array<{ role: "user" | "assistant"; content: string }>
) {
  return await generateZaloAiResponse({
    history,
    zaloUserId: "playground_test",
    customerName: "Học viên thử nghiệm",
  });
}

/**
 * Nút "✨ Gợi ý AI" 1 chạm ngay trong Hộp thư Tư vấn để nhân viên xem và chỉnh sửa trước khi gửi
 */
export async function suggestZaloAiReplyForConversation(zaloUserId: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloAiSchema(pool);

    const [convRes, msgRes] = await Promise.all([
      pool
        .request()
        .input("UserId", sql.NVarChar(100), zaloUserId)
        .query(
          "SELECT TOP 1 DisplayName, LinkedPhone, LinkedCCCD, AiMemorySummary FROM ZaloOA_Conversations WHERE ZaloUserId = @UserId"
        ),
      pool
        .request()
        .input("UserId", sql.NVarChar(100), zaloUserId)
        .query(`
          SELECT TOP 20 Direction, MsgType, Content, AttachmentUrl
          FROM ZaloOA_Messages
          WHERE ZaloUserId = @UserId
            AND MsgType != N'system'
            AND ISNULL(StaffName, N'') != N'Lời chào Zalo OA'
          ORDER BY CreatedAt DESC, ID DESC
        `),
    ]);

    const conv = convRes.recordset[0];
    const recent = [...msgRes.recordset].reverse();
    if (recent.length === 0) {
      return {
        success: false,
        error: "Chưa có nội dung tin nhắn khách gửi để gợi ý.",
      };
    }

    const history = recent.map((m) => ({
      role: (m.Direction === "OUT" ? "assistant" : "user") as
        | "user"
        | "assistant",
      content: String(m.Content || "").trim(),
      imageUrl: m.MsgType === "image" ? m.AttachmentUrl : null,
    }));

    return await generateZaloAiResponse({
      history,
      zaloUserId: "playground_suggest", // Không tự tắt cờ AiEnabled khi nhân viên chỉ bấm Gợi ý
      customerName: conv?.DisplayName,
      linkedPhone: conv?.LinkedPhone,
      linkedCccd: conv?.LinkedCCCD,
      memorySummary: conv?.AiMemorySummary,
    });
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Bắn tin trả lời tự động từ AI Bot ra Zalo OA (hoặc hội thoại demo_*)
 */
async function dispatchBotMessage(zaloUserId: string, replyText: string) {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  const botLabel = "🤖 Trợ lý AI Đại Phát";

  if (zaloUserId.startsWith("demo_")) {
    await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .input("Content", sql.NVarChar(sql.MAX), replyText)
      .input("Staff", sql.NVarChar(150), botLabel)
      .query(`
        INSERT INTO ZaloOA_Messages (ZaloUserId, Direction, MsgType, Content, StaffName, Status, CreatedAt)
        VALUES (@UserId, N'OUT', N'text', @Content, @Staff, N'sent', GETUTCDATE());

        UPDATE ZaloOA_Conversations
        SET LastMessagePreview = LEFT(N'🤖 AI: ' + @Content, 240),
            LastMessageAt = GETUTCDATE(),
            UpdatedAt = GETUTCDATE()
        WHERE ZaloUserId = @UserId;
      `);
    return;
  }

  const valid = await getValidZaloAccessToken();
  if (!valid.token) return;

  let token = valid.token;
  const body = JSON.stringify({
    recipient: { user_id: zaloUserId },
    message: { text: replyText },
  });

  const postMsg = async (tk: string) => {
    const r = await fetch("https://openapi.zalo.me/v3.0/oa/message/cs", {
      method: "POST",
      headers: { "Content-Type": "application/json", access_token: tk },
      body,
      cache: "no-store",
    });
    return r.json();
  };

  let result = await postMsg(token);
  if (result?.error === -216 || result?.error === -124) {
    const ref = await refreshZaloToken();
    if (ref.success && ref.accessToken) {
      token = ref.accessToken;
      result = await postMsg(token);
    }
  }

  const isOk = result?.error === 0;
  const msgId = result?.data?.message_id
    ? String(result.data.message_id)
    : null;
  const errMsg = isOk
    ? null
    : `Mã ${result?.error}: ${result?.message || "Zalo từ chối gửi"}`;

  await pool
    .request()
    .input("UserId", sql.NVarChar(100), zaloUserId)
    .input("MsgId", sql.NVarChar(150), msgId)
    .input("Content", sql.NVarChar(sql.MAX), replyText)
    .input("Staff", sql.NVarChar(150), botLabel)
    .input("Status", sql.NVarChar(30), isOk ? "sent" : "failed")
    .input("Err", sql.NVarChar(500), errMsg)
    .query(`
      INSERT INTO ZaloOA_Messages
      (ZaloUserId, MsgId, Direction, MsgType, Content, StaffName, Status, ErrorDetail, CreatedAt)
      VALUES (@UserId, @MsgId, N'OUT', N'text', @Content, @Staff, @Status, @Err, GETUTCDATE())
    `);

  if (isOk) {
    await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .input("Preview", sql.NVarChar(500), `🤖 AI: ${replyText}`.slice(0, 240))
      .query(`
        UPDATE ZaloOA_Conversations
        SET LastMessagePreview = @Preview,
            LastMessageAt = GETUTCDATE(),
            UpdatedAt = GETUTCDATE()
        WHERE ZaloUserId = @UserId
      `);
  }
}

/**
 * Thực thi kiểm tra điều kiện & tự động trả lời sau khoảng chờ gom tin (Debounce)
 */
async function executeAutoReplyNow(zaloUserId: string) {
  try {
    const cfg = await loadZaloAiConfig();
    if (cfg.OperatingMode === "OFF" || cfg.OperatingMode === "SUGGEST_ONLY") {
      return;
    }

    if (
      cfg.OperatingMode === "AFTER_HOURS" &&
      isWithinVietnamWorkingHours(cfg)
    ) {
      return; // Đang trong giờ hành chính -> để nhân viên tư vấn trực tiếp
    }

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const convRes = await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .query(
        "SELECT TOP 1 * FROM ZaloOA_Conversations WHERE ZaloUserId = @UserId"
      );

    const conv = convRes.recordset[0];
    if (!conv) return;

    // 1. Kiểm tra công tắc AI của hội thoại này
    if (conv.AiEnabled === false || conv.AiEnabled === 0) return;

    // 2. Kiểm tra thời gian nhường quyền cho nhân viên thật
    if (
      conv.HumanTakeoverUntil &&
      new Date(conv.HumanTakeoverUntil).getTime() > Date.now()
    ) {
      return;
    }

    // 3. Lấy 20 tin nhắn gần nhất (kèm ảnh nếu có); chỉ trả lời nếu tin cuối cùng là của KHÁCH ('IN')
    const msgRes = await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .query(`
        SELECT TOP 20 Direction, MsgType, Content, AttachmentUrl
        FROM ZaloOA_Messages
        WHERE ZaloUserId = @UserId
          AND MsgType != N'system'
          AND ISNULL(StaffName, N'') != N'Lời chào Zalo OA'
        ORDER BY CreatedAt DESC, ID DESC
      `);

    const recent = [...msgRes.recordset].reverse();
    if (recent.length === 0) return;
    const lastMsg = recent[recent.length - 1];
    if (lastMsg.Direction !== "IN") return;

    const history = recent.map((m) => ({
      role: (m.Direction === "OUT" ? "assistant" : "user") as
        | "user"
        | "assistant",
      content: String(m.Content || "").trim(),
      imageUrl: m.MsgType === "image" ? m.AttachmentUrl : null,
    }));

    const aiOut = await generateZaloAiResponse({
      history,
      zaloUserId,
      customerName: conv.DisplayName,
      linkedPhone: conv.LinkedPhone,
      linkedCccd: conv.LinkedCCCD,
      memorySummary: conv.AiMemorySummary,
    });

    if (aiOut.success && aiOut.reply) {
      await dispatchBotMessage(zaloUserId, aiOut.reply);
    }
  } catch (err) {
    console.error("executeAutoReplyNow error:", err);
  }
}

/**
 * Đặt lịch gom tin trễ (Debounce) khi Webhook nhận tin nhắn mới từ khách hàng
 */
export async function scheduleZaloAiAutoReply(zaloUserId: string) {
  try {
    const cfg = await loadZaloAiConfig();
    if (cfg.OperatingMode === "OFF" || cfg.OperatingMode === "SUGGEST_ONLY") {
      return;
    }

    const existing = pendingDebounceTimers.get(zaloUserId);
    if (existing) clearTimeout(existing);

    const delayMs =
      Math.min(15, Math.max(1, Number(cfg.DebounceSeconds) || 4)) * 1000;

    const timer = setTimeout(() => {
      pendingDebounceTimers.delete(zaloUserId);
      executeAutoReplyNow(zaloUserId).catch((e) =>
        console.error("Delayed AI reply error:", e)
      );
    }, delayMs);

    pendingDebounceTimers.set(zaloUserId, timer);
  } catch (err) {
    console.error("scheduleZaloAiAutoReply error:", err);
  }
}

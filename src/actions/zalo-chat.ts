"use server";

import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { getSession } from "@/lib/auth";
import {
  getValidZaloAccessToken,
  refreshZaloToken,
} from "@/actions/zalo";
import { uploadFile } from "@/lib/storage";
import { revalidatePath } from "next/cache";
import { ensureZaloAiSchema, loadZaloAiConfig } from "@/lib/zalo-ai-engine";
import { scheduleZaloAiAutoReply } from "@/actions/zalo-ai";

const DEFAULT_QUICK_REPLIES = [
  {
    title: "Chào hỏi & Hỏi hạng bằng",
    content:
      "Dạ Trung tâm GDNN Đào tạo lái xe Đại Phát xin chào anh/chị ạ! Anh/chị đang quan tâm học bằng lái Mô tô (A1, A) hay Ô tô (B tự động, B số sàn, C1) để trung tâm tư vấn chi tiết lịch khai giảng gần nhất ạ?",
  },
  {
    title: "Thủ tục hồ sơ đăng ký",
    content:
      "Dạ hồ sơ đăng ký chỉ cần: Căn cước công dân (bản photo kèm bản gốc đối chiếu), Giấy khám sức khỏe lái xe theo hạng đăng ký và ảnh thẻ (trung tâm có hỗ trợ chụp ảnh trực tiếp khi nộp hồ sơ ạ).",
  },
  {
    title: "Xin SĐT tra cứu khóa học",
    content:
      "Dạ anh/chị vui lòng cho trung tâm xin Số điện thoại hoặc số CCCD đã đăng ký để bộ phận đào tạo kiểm tra chính xác thông tin khóa học và lịch thi của mình nhé ạ!",
  },
  {
    title: "Địa chỉ Trung tâm & Sân thi",
    content:
      "Dạ địa điểm học: 209 Nguyễn Thị Đành, Xã Tân Thới Hiệp, TP.HCM. Sân sát hạch: Trung tâm SHLX Hóc Môn (1968/10 Lê Quang Đạo, Ấp 10, Hóc Môn, TP.HCM) ạ.",
  },
];

export async function ensureZaloChatSchema(pool?: sql.ConnectionPool) {
  const db =
    pool || (await getDbConnection(process.env.SQL_DATABASE || "dp_system"));

  await db.request().query(`
    IF OBJECT_ID('ZaloOA_Conversations', 'U') IS NULL
    BEGIN
      CREATE TABLE ZaloOA_Conversations (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        ZaloUserId NVARCHAR(100) NOT NULL UNIQUE,
        DisplayName NVARCHAR(255) NOT NULL DEFAULT N'Khách hàng Zalo',
        AvatarUrl NVARCHAR(1000) NULL,
        LinkedPhone NVARCHAR(50) NULL,
        LinkedCCCD NVARCHAR(50) NULL,
        CustomerTag NVARCHAR(100) NOT NULL DEFAULT N'Chưa phân loại',
        AssignedStaff NVARCHAR(150) NULL,
        Notes NVARCHAR(1000) NULL,
        LastMessagePreview NVARCHAR(500) NULL,
        LastMessageAt DATETIME NOT NULL DEFAULT GETDATE(),
        LastUserMessageAt DATETIME NULL,
        UnreadCount INT NOT NULL DEFAULT 0,
        IsFollowed BIT NOT NULL DEFAULT 1,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
        UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END

    IF OBJECT_ID('ZaloOA_Messages', 'U') IS NULL
    BEGIN
      CREATE TABLE ZaloOA_Messages (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        ZaloUserId NVARCHAR(100) NOT NULL,
        MsgId NVARCHAR(150) NULL,
        Direction NVARCHAR(10) NOT NULL, -- 'IN' | 'OUT'
        MsgType NVARCHAR(30) NOT NULL DEFAULT N'text',
        Content NVARCHAR(MAX) NULL,
        AttachmentUrl NVARCHAR(1000) NULL,
        AttachmentName NVARCHAR(255) NULL,
        StaffName NVARCHAR(150) NULL,
        Status NVARCHAR(30) NOT NULL DEFAULT N'sent',
        ErrorDetail NVARCHAR(500) NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
      CREATE INDEX IX_ZaloOAMsg_User_Time ON ZaloOA_Messages (ZaloUserId, CreatedAt ASC);
    END

    IF OBJECT_ID('ZaloOA_QuickReplies', 'U') IS NULL
    BEGIN
      CREATE TABLE ZaloOA_QuickReplies (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        Title NVARCHAR(150) NOT NULL,
        Content NVARCHAR(1500) NOT NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END
  `);

  const qrCount = await db
    .request()
    .query("SELECT COUNT(*) AS Cnt FROM ZaloOA_QuickReplies");
  if ((qrCount.recordset[0]?.Cnt || 0) === 0) {
    for (const item of DEFAULT_QUICK_REPLIES) {
      await db
        .request()
        .input("Title", sql.NVarChar(150), item.title)
        .input("Content", sql.NVarChar(1500), item.content)
        .query(
          "INSERT INTO ZaloOA_QuickReplies (Title, Content) VALUES (@Title, @Content)"
        );
    }
  }
}

function extractPhoneFromText(text: string): string | null {
  if (!text) return null;
  const cleaned = text.replace(/[\s.\-]/g, "");
  const match = cleaned.match(/(?:\+?84|0)(3|5|7|8|9)\d{8}\b/);
  if (!match) return null;
  let phone = match[0];
  if (phone.startsWith("+84")) phone = "0" + phone.slice(3);
  else if (phone.startsWith("84") && phone.length === 11)
    phone = "0" + phone.slice(2);
  return phone;
}

/**
 * Lấy Tên hiển thị & Avatar của người dùng từ Zalo OA OpenAPI (thử v3.0 rồi fallback v2.0)
 */
export async function fetchZaloUserProfile(zaloUserId: string): Promise<{
  displayName?: string;
  avatarUrl?: string;
  phone?: string;
}> {
  if (!zaloUserId || zaloUserId.startsWith("demo_")) return {};

  const valid = await getValidZaloAccessToken();
  if (!valid.token) return {};

  let token = valid.token;

  const callDetailV3 = async (tk: string) => {
    const param = encodeURIComponent(JSON.stringify({ user_id: zaloUserId }));
    const r = await fetch(
      `https://openapi.zalo.me/v3.0/oa/user/detail?data=${param}`,
      { headers: { access_token: tk }, cache: "no-store" }
    );
    return r.json();
  };

  try {
    let data = await callDetailV3(token);
    if (data?.error === -216 || data?.error === -124) {
      const ref = await refreshZaloToken();
      if (ref.success && ref.accessToken) {
        token = ref.accessToken;
        data = await callDetailV3(token);
      }
    }

    if (data?.error === 0 && data?.data) {
      const d = data.data;
      const sharedPhone = d.shared_info?.phone
        ? String(d.shared_info.phone).replace(/^84/, "0")
        : undefined;
      return {
        displayName: d.display_name || d.user_alias || undefined,
        avatarUrl: d.avatars?.["240"] || d.avatars?.["120"] || d.avatar || undefined,
        phone: sharedPhone,
      };
    }

    // Fallback v2.0 getprofile
    const paramV2 = encodeURIComponent(JSON.stringify({ user_id: zaloUserId }));
    const resV2 = await fetch(
      `https://openapi.zalo.me/v2.0/oa/getprofile?data=${paramV2}`,
      { headers: { access_token: token }, cache: "no-store" }
    );
    const dataV2 = await resV2.json();
    if (dataV2?.error === 0 && dataV2?.data) {
      const d = dataV2.data;
      const sharedPhone = d.shared_info?.phone
        ? String(d.shared_info.phone).replace(/^84/, "0")
        : undefined;
      return {
        displayName: d.display_name || undefined,
        avatarUrl: d.avatars?.["240"] || d.avatar || undefined,
        phone: sharedPhone,
      };
    }
  } catch (err) {
    console.warn("fetchZaloUserProfile warning:", err);
  }
  return {};
}

/**
 * Ghi nhận sự kiện tin nhắn (từ Webhook Zalo đẩy về) vào CSDL
 */
export async function ingestZaloWebhookEvent(payload: any) {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureZaloChatSchema(pool);
  await ensureZaloAiSchema(pool);

  const eventName = String(payload?.event_name || "").toLowerCase();
  if (!eventName) return { ignored: true };

  const isInbound =
    eventName.startsWith("user_") ||
    eventName === "follow" ||
    eventName === "unfollow";
  const isOutboundEcho = eventName.startsWith("oa_send_");

  if (!isInbound && !isOutboundEcho) {
    return { ignored: true, eventName };
  }

  const zaloUserId = isInbound
    ? String(payload?.sender?.id || payload?.follower?.id || "").trim()
    : String(payload?.recipient?.id || "").trim();

  if (!zaloUserId) return { ignored: true, reason: "no_user_id" };

  const msgObj = payload?.message || {};
  const msgId = msgObj.msg_id ? String(msgObj.msg_id).trim() : null;

  // Chống lưu trùng nếu Zalo retry cùng 1 msg_id (hoặc tin vừa gửi từ Web đã tự lưu)
  if (msgId) {
    const dup = await pool
      .request()
      .input("MsgId", sql.NVarChar(150), msgId)
      .query("SELECT TOP 1 ID FROM ZaloOA_Messages WHERE MsgId = @MsgId");
    if (dup.recordset.length > 0) {
      return { deduplicated: true };
    }
  }

  let msgType = "text";
  let content = "";
  let attachmentUrl: string | null = null;
  let attachmentName: string | null = null;

  if (eventName === "follow") {
    msgType = "system";
    content = "Đã bấm Quan tâm Zalo OA của Trung tâm.";
  } else if (eventName === "unfollow") {
    msgType = "system";
    content = "Đã bỏ Quan tâm Zalo OA.";
  } else if (eventName === "user_submit_info") {
    msgType = "text";
    const info = payload?.info || {};
    content = `Chia sẻ thông tin liên hệ: ${[
      info.name,
      info.phone,
      info.address,
    ]
      .filter(Boolean)
      .join(" — ")}`;
  } else {
    content = String(msgObj.text || "").trim();
    const firstAtt = Array.isArray(msgObj.attachments)
      ? msgObj.attachments[0]
      : null;

    if (firstAtt) {
      const attType = String(firstAtt.type || "").toLowerCase();
      if (attType === "image" || attType === "gif" || eventName.includes("image")) {
        msgType = "image";
        attachmentUrl =
          firstAtt.payload?.url || firstAtt.payload?.thumbnail || null;
        if (!content) content = "[Hình ảnh]";
      } else if (attType === "sticker" || eventName.includes("sticker")) {
        msgType = "sticker";
        attachmentUrl = firstAtt.payload?.url || null;
        if (!content) content = "[Nhãn dán]";
      } else if (attType === "file" || eventName.includes("file")) {
        msgType = "file";
        attachmentUrl = firstAtt.payload?.url || null;
        attachmentName = firstAtt.payload?.name || "Tệp đính kèm";
        if (!content) content = `[Tệp: ${attachmentName}]`;
      } else {
        msgType = attType || "text";
        if (!content) content = `[Đính kèm: ${msgType}]`;
      }
    } else if (!content) {
      content = `[Sự kiện: ${eventName}]`;
    }
  }

  const detectedPhone =
    (payload?.info?.phone
      ? String(payload.info.phone).replace(/^84/, "0")
      : null) || (isInbound ? extractPhoneFromText(content) : null);

  // Kiểm tra đã có hội thoại chưa, nếu chưa hoặc tên còn mặc định thì gọi API lấy Profile Zalo
  const existingConv = await pool
    .request()
    .input("UserId", sql.NVarChar(100), zaloUserId)
    .query(
      "SELECT TOP 1 ID, DisplayName, AvatarUrl, LinkedPhone FROM ZaloOA_Conversations WHERE ZaloUserId = @UserId"
    );

  let displayName = existingConv.recordset[0]?.DisplayName || "";
  let avatarUrl = existingConv.recordset[0]?.AvatarUrl || null;
  let profilePhone: string | undefined;

  if (!displayName || displayName === "Khách hàng Zalo" || !avatarUrl) {
    const prof = await fetchZaloUserProfile(zaloUserId);
    if (prof.displayName) displayName = prof.displayName;
    if (prof.avatarUrl) avatarUrl = prof.avatarUrl;
    if (prof.phone) profilePhone = prof.phone;
  }

  if (!displayName) {
    displayName = `Khách Zalo #${zaloUserId.slice(-5)}`;
  }

  const phoneToSave = detectedPhone || profilePhone || null;
  const preview = content.slice(0, 240);

  if (existingConv.recordset.length === 0) {
    await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .input("DisplayName", sql.NVarChar(255), displayName)
      .input("AvatarUrl", sql.NVarChar(1000), avatarUrl)
      .input("LinkedPhone", sql.NVarChar(50), phoneToSave)
      .input("Preview", sql.NVarChar(500), preview)
      .input("Unread", sql.Int, isInbound ? 1 : 0)
      .input("IsFollowed", sql.Bit, eventName === "unfollow" ? 0 : 1)
      .input("IsInbound", sql.Bit, isInbound ? 1 : 0)
      .query(`
        INSERT INTO ZaloOA_Conversations
        (ZaloUserId, DisplayName, AvatarUrl, LinkedPhone, LastMessagePreview, LastMessageAt, LastUserMessageAt, UnreadCount, IsFollowed, CreatedAt, UpdatedAt)
        VALUES (
          @UserId,
          @DisplayName,
          @AvatarUrl,
          @LinkedPhone,
          @Preview,
          GETUTCDATE(),
          CASE WHEN @IsInbound = 1 THEN GETUTCDATE() ELSE NULL END,
          @Unread,
          @IsFollowed,
          GETUTCDATE(),
          GETUTCDATE()
        )
      `);
  } else {
    await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .input("DisplayName", sql.NVarChar(255), displayName)
      .input("AvatarUrl", sql.NVarChar(1000), avatarUrl)
      .input("LinkedPhone", sql.NVarChar(50), phoneToSave)
      .input("Preview", sql.NVarChar(500), preview)
      .input("IsInbound", sql.Bit, isInbound ? 1 : 0)
      .input(
        "FollowFlag",
        sql.Int,
        eventName === "unfollow" ? 0 : eventName === "follow" ? 1 : -1
      )
      .query(`
        UPDATE ZaloOA_Conversations
        SET DisplayName = COALESCE(NULLIF(@DisplayName, N''), DisplayName),
            AvatarUrl = COALESCE(@AvatarUrl, AvatarUrl),
            LinkedPhone = COALESCE(NULLIF(LinkedPhone, N''), @LinkedPhone),
            LastMessagePreview = @Preview,
            LastMessageAt = GETUTCDATE(),
            LastUserMessageAt = CASE WHEN @IsInbound = 1 THEN GETUTCDATE() ELSE LastUserMessageAt END,
            UnreadCount = CASE WHEN @IsInbound = 1 THEN UnreadCount + 1 ELSE UnreadCount END,
            IsFollowed = CASE WHEN @FollowFlag = -1 THEN IsFollowed ELSE @FollowFlag END,
            UpdatedAt = GETUTCDATE()
        WHERE ZaloUserId = @UserId
      `);
  }

  await pool
    .request()
    .input("UserId", sql.NVarChar(100), zaloUserId)
    .input("MsgId", sql.NVarChar(150), msgId)
    .input("Direction", sql.NVarChar(10), isInbound ? "IN" : "OUT")
    .input("MsgType", sql.NVarChar(30), msgType)
    .input("Content", sql.NVarChar(sql.MAX), content)
    .input("AttUrl", sql.NVarChar(1000), attachmentUrl)
    .input("AttName", sql.NVarChar(255), attachmentName)
    .input("StaffName", sql.NVarChar(150), isInbound ? null : "Zalo OA App")
    .query(`
      INSERT INTO ZaloOA_Messages
      (ZaloUserId, MsgId, Direction, MsgType, Content, AttachmentUrl, AttachmentName, StaffName, Status, CreatedAt)
      VALUES (@UserId, @MsgId, @Direction, @MsgType, @Content, @AttUrl, @AttName, @StaffName, N'sent', GETUTCDATE())
    `);

  // Nếu nhân viên trả lời từ App Zalo trên điện thoại -> Tự động tạm ngưng AI trong X phút để không cướp lời
  // (Bỏ qua thẻ Lời chào tự động của Zalo OA bắn ra trong vòng 3 giây ngay sau khi khách vừa nhắn)
  if (isOutboundEcho) {
    const lastInCheck = await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .query(
        "SELECT TOP 1 LastUserMessageAt FROM ZaloOA_Conversations WHERE ZaloUserId = @UserId"
      );
    const lastInDt = lastInCheck.recordset[0]?.LastUserMessageAt;
    const isAutoWelcome =
      lastInDt && Math.abs(Date.now() - new Date(lastInDt).getTime()) < 3000;

    if (!isAutoWelcome) {
      const aiCfg = await loadZaloAiConfig();
      const takeoverMin = Math.max(0, Number(aiCfg?.HumanTakeoverMinutes) || 60);
      if (takeoverMin > 0) {
        await pool
          .request()
          .input("UserId", sql.NVarChar(100), zaloUserId)
          .input("Min", sql.Int, takeoverMin)
          .query(`
            UPDATE ZaloOA_Conversations
            SET HumanTakeoverUntil = DATEADD(minute, @Min, GETUTCDATE())
            WHERE ZaloUserId = @UserId
          `);
      }
    }
  } else if (isInbound && msgType !== "system") {
    // Nếu là tin nhắn khách gửi đến -> Kích hoạt bộ hẹn giờ AI Bot trả lời tự động (nếu đang bật)
    await scheduleZaloAiAutoReply(zaloUserId);
  }

  return { success: true };
}

// Bộ điều tiết đồng bộ nền từ Zalo OpenAPI (3.5 giây để phản hồi nhanh gần như tức thời)
let lastRecentChatSyncMs = 0;
const lastUserThreadSyncMap = new Map<string, number>();

/**
 * Lấy danh sách các cuộc hội thoại Zalo OA kèm số tin chưa đọc (tự động đồng bộ tin mới từ Zalo OA mỗi 3.5 giây)
 */
export async function getZaloConversations() {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloChatSchema(pool);
    await ensureZaloAiSchema(pool);

    if (Date.now() - lastRecentChatSyncMs > 3500) {
      lastRecentChatSyncMs = Date.now();
      await syncRecentZaloFollowers({ silent: true, maxConversations: 10 });
    }

    const res = await pool.request().query(`
      SELECT
        ID,
        ZaloUserId,
        DisplayName,
        AvatarUrl,
        LinkedPhone,
        LinkedCCCD,
        CustomerTag,
        AssignedStaff,
        Notes,
        LastMessagePreview,
        LastMessageAt,
        LastUserMessageAt,
        UnreadCount,
        IsFollowed,
        AiEnabled,
        HumanTakeoverUntil
      FROM ZaloOA_Conversations
      ORDER BY LastMessageAt DESC, ID DESC
    `);

    return res.recordset;
  } catch (err) {
    console.error("Error getZaloConversations:", err);
    return [];
  }
}

/**
 * Lấy lịch sử tin nhắn của 1 khách hàng & đánh dấu đã đọc + đối chiếu hồ sơ học viên nếu có SĐT / CCCD
 */
export async function getZaloConversationThread(zaloUserId: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloChatSchema(pool);

    if (
      zaloUserId &&
      !zaloUserId.startsWith("demo_") &&
      Date.now() - (lastUserThreadSyncMap.get(zaloUserId) || 0) > 3500
    ) {
      lastUserThreadSyncMap.set(zaloUserId, Date.now());
      const valid = await getValidZaloAccessToken();
      if (valid.token) {
        await syncSingleConversationFromZaloApi(pool, valid.token, zaloUserId);
      }
    }

    await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .query(
        "UPDATE ZaloOA_Conversations SET UnreadCount = 0 WHERE ZaloUserId = @UserId AND UnreadCount > 0"
      );

    const [convRes, msgRes] = await Promise.all([
      pool
        .request()
        .input("UserId", sql.NVarChar(100), zaloUserId)
        .query(
          "SELECT TOP 1 * FROM ZaloOA_Conversations WHERE ZaloUserId = @UserId"
        ),
      pool
        .request()
        .input("UserId", sql.NVarChar(100), zaloUserId)
        .query(`
          SELECT TOP 200
            ID, ZaloUserId, MsgId, Direction, MsgType, Content,
            AttachmentUrl, AttachmentName, StaffName, Status, ErrorDetail, CreatedAt
          FROM ZaloOA_Messages
          WHERE ZaloUserId = @UserId
          ORDER BY CreatedAt ASC, ID ASC
        `),
    ]);

    const conv = convRes.recordset[0] || null;
    let matchedStudents: any[] = [];

    if (conv && (conv.LinkedPhone || conv.LinkedCCCD)) {
      const phoneDigits = String(conv.LinkedPhone || "").replace(/\D/g, "");
      const phoneTail = phoneDigits.length >= 9 ? phoneDigits.slice(-9) : "";
      const cccdClean = String(conv.LinkedCCCD || "").trim();

      if (phoneTail || cccdClean) {
        const hvReq = pool.request();
        const conds: string[] = [];
        if (phoneTail) {
          hvReq.input("PhoneTail", sql.NVarChar(20), `%${phoneTail}`);
          conds.push(
            "REPLACE(REPLACE(REPLACE(ISNULL(h.SDT, N''), ' ', ''), '.', ''), '-', '') LIKE @PhoneTail"
          );
        }
        if (cccdClean) {
          hvReq.input("CCCD", sql.NVarChar(50), cccdClean);
          conds.push("LTRIM(RTRIM(h.CCCD)) = @CCCD");
        }

        const hvRes = await hvReq.query(`
          SELECT TOP 5
            h.MaDK,
            h.HoTen,
            h.NgaySinh,
            h.CCCD,
            h.SDT,
            h.GiaoVien,
            h.TienThu,
            h.DaNop,
            h.ConNo,
            h.MaKhoa,
            ISNULL(k.TenKhoa, h.MaKhoa) AS TenKhoa,
            ISNULL(k.Hang, h.HangDangKy) AS Hang,
            ISNULL(NULLIF(LTRIM(RTRIM(d.NgayHoc)), N''), ISNULL(k.NgayKhaiGiang, N'')) AS KhaiGiang,
            ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(k.NgayBeGiang, N'')) AS BeGiang,
            ISNULL(k.NgaySatHach, N'') AS NgaySatHach
          FROM App_HocVien_V2 h
          LEFT JOIN App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
          LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
          WHERE ${conds.join(" OR ")}
          ORDER BY h.NgayNhap DESC
        `);
        matchedStudents = hvRes.recordset;
      }
    }

    return {
      conversation: conv,
      messages: msgRes.recordset,
      matchedStudents,
    };
  } catch (err) {
    console.error("Error getZaloConversationThread:", err);
    return { conversation: null, messages: [], matchedStudents: [] };
  }
}

/**
 * Gửi tin nhắn văn bản trả lời từ Web lên Zalo OA (API v3.0 message/cs)
 */
export async function sendZaloChatReply(params: {
  zaloUserId: string;
  text: string;
}) {
  const cleanUserId = (params.zaloUserId || "").trim();
  const cleanText = (params.text || "").trim();
  if (!cleanUserId || !cleanText) {
    return { success: false, error: "Nội dung tin nhắn không được để trống." };
  }

  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureZaloChatSchema(pool);

  const session = await getSession();
  const staffName =
    session?.fullName || session?.username || "Tư vấn viên";
  const aiCfg = await loadZaloAiConfig();
  const takeoverMin = Math.max(0, Number(aiCfg?.HumanTakeoverMinutes) || 60);

  // Hỗ trợ hội thoại giả lập kiểm tra giao diện (demo_*)
  if (cleanUserId.startsWith("demo_")) {
    await pool
      .request()
      .input("UserId", sql.NVarChar(100), cleanUserId)
      .input("Content", sql.NVarChar(sql.MAX), cleanText)
      .input("StaffName", sql.NVarChar(150), staffName)
      .input("TakeoverMin", sql.Int, takeoverMin)
      .query(`
        INSERT INTO ZaloOA_Messages (ZaloUserId, Direction, MsgType, Content, StaffName, Status, CreatedAt)
        VALUES (@UserId, N'OUT', N'text', @Content, @StaffName, N'sent', GETUTCDATE());

        UPDATE ZaloOA_Conversations
        SET LastMessagePreview = LEFT(@Content, 240),
            LastMessageAt = GETUTCDATE(),
            HumanTakeoverUntil = CASE WHEN @TakeoverMin > 0 THEN DATEADD(minute, @TakeoverMin, GETUTCDATE()) ELSE HumanTakeoverUntil END,
            UnreadCount = 0,
            UpdatedAt = GETUTCDATE()
        WHERE ZaloUserId = @UserId;
      `);
    return { success: true, demo: true };
  }

  const valid = await getValidZaloAccessToken();
  if (!valid.token) {
    return {
      success: false,
      error: valid.error || "Chưa có Access Token Zalo OA hợp lệ.",
    };
  }

  let token = valid.token;
  const bodyPayload = JSON.stringify({
    recipient: { user_id: cleanUserId },
    message: { text: cleanText },
  });

  const postToZaloCs = async (tk: string) => {
    const res = await fetch("https://openapi.zalo.me/v3.0/oa/message/cs", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        access_token: tk,
      },
      body: bodyPayload,
      cache: "no-store",
    });
    return res.json();
  };

  try {
    let result = await postToZaloCs(token);
    if (result?.error === -216 || result?.error === -124) {
      const ref = await refreshZaloToken();
      if (ref.success && ref.accessToken) {
        token = ref.accessToken;
        result = await postToZaloCs(token);
      }
    }

    const isOk = result?.error === 0;
    const msgId = result?.data?.message_id
      ? String(result.data.message_id)
      : null;
    const errMsg = isOk
      ? null
      : `Mã ${result?.error}: ${
          result?.message || "Zalo từ chối gửi (kiểm tra quyền oa.message hoặc hạn 48h)"
        }`;

    await pool
      .request()
      .input("UserId", sql.NVarChar(100), cleanUserId)
      .input("MsgId", sql.NVarChar(150), msgId)
      .input("Content", sql.NVarChar(sql.MAX), cleanText)
      .input("StaffName", sql.NVarChar(150), staffName)
      .input("Status", sql.NVarChar(30), isOk ? "sent" : "failed")
      .input("Err", sql.NVarChar(500), errMsg)
      .query(`
        INSERT INTO ZaloOA_Messages
        (ZaloUserId, MsgId, Direction, MsgType, Content, StaffName, Status, ErrorDetail, CreatedAt)
        VALUES (@UserId, @MsgId, N'OUT', N'text', @Content, @StaffName, @Status, @Err, GETUTCDATE())
      `);

    if (isOk) {
      await pool
        .request()
        .input("UserId", sql.NVarChar(100), cleanUserId)
        .input("Preview", sql.NVarChar(500), `Bạn: ${cleanText}`.slice(0, 240))
        .input("StaffName", sql.NVarChar(150), staffName)
        .input("TakeoverMin", sql.Int, takeoverMin)
        .query(`
          UPDATE ZaloOA_Conversations
          SET LastMessagePreview = @Preview,
              LastMessageAt = GETUTCDATE(),
              AssignedStaff = COALESCE(AssignedStaff, @StaffName),
              HumanTakeoverUntil = CASE WHEN @TakeoverMin > 0 THEN DATEADD(minute, @TakeoverMin, GETUTCDATE()) ELSE HumanTakeoverUntil END,
              UnreadCount = 0,
              UpdatedAt = GETUTCDATE()
          WHERE ZaloUserId = @UserId
        `);
    }

    return {
      success: isOk,
      error: errMsg || undefined,
    };
  } catch (err: any) {
    return { success: false, error: "Lỗi kết nối Zalo API: " + err.message };
  }
}

/**
 * Gửi Hình ảnh trả lời từ Web lên Zalo OA
 */
export async function sendZaloChatImage(formData: FormData) {
  const zaloUserId = String(formData.get("zaloUserId") || "").trim();
  const file = formData.get("file") as File | null;
  if (!zaloUserId || !file) {
    return { success: false, error: "Thiếu thông tin người nhận hoặc file ảnh." };
  }

  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureZaloChatSchema(pool);

  const session = await getSession();
  const staffName =
    session?.fullName || session?.username || "Tư vấn viên";

  // Lưu bản sao vào storage cục bộ / NAS để hiển thị vĩnh viễn trên Web
  const stored = await uploadFile(file, "Zalo_Chat_Media", "zalo_img", {
    preserveOriginalName: true,
  });

  if (zaloUserId.startsWith("demo_")) {
    await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .input("AttUrl", sql.NVarChar(1000), stored.url)
      .input("AttName", sql.NVarChar(255), file.name)
      .input("StaffName", sql.NVarChar(150), staffName)
      .query(`
        INSERT INTO ZaloOA_Messages
        (ZaloUserId, Direction, MsgType, Content, AttachmentUrl, AttachmentName, StaffName, Status, CreatedAt)
        VALUES (@UserId, N'OUT', N'image', N'[Hình ảnh]', @AttUrl, @AttName, @StaffName, N'sent', GETUTCDATE());

        UPDATE ZaloOA_Conversations
        SET LastMessagePreview = N'Bạn: [Hình ảnh]',
            LastMessageAt = GETUTCDATE(),
            UnreadCount = 0
        WHERE ZaloUserId = @UserId;
      `);
    return { success: true };
  }

  const valid = await getValidZaloAccessToken();
  if (!valid.token) {
    return { success: false, error: valid.error || "Chưa có Access Token Zalo OA." };
  }

  try {
    let token = valid.token;
    const uploadFd = new FormData();
    uploadFd.append("file", file);

    let upRes = await fetch("https://openapi.zalo.me/v2.0/oa/upload/image", {
      method: "POST",
      headers: { access_token: token },
      body: uploadFd,
    });
    let upData = await upRes.json();

    if (upData?.error === -216 || upData?.error === -124) {
      const ref = await refreshZaloToken();
      if (ref.success && ref.accessToken) {
        token = ref.accessToken;
        const retryFd = new FormData();
        retryFd.append("file", file);
        upRes = await fetch("https://openapi.zalo.me/v2.0/oa/upload/image", {
          method: "POST",
          headers: { access_token: token },
          body: retryFd,
        });
        upData = await upRes.json();
      }
    }

    const attachmentId = upData?.data?.attachment_id;
    if (!attachmentId) {
      return {
        success: false,
        error: `Không thể tải ảnh lên Zalo (Mã ${upData?.error}: ${
          upData?.message || ""
        })`,
      };
    }

    const msgRes = await fetch("https://openapi.zalo.me/v3.0/oa/message/cs", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        access_token: token,
      },
      body: JSON.stringify({
        recipient: { user_id: zaloUserId },
        message: {
          attachment: {
            type: "template",
            payload: {
              template_type: "media",
              elements: [
                {
                  media_type: "image",
                  attachment_id: attachmentId,
                },
              ],
            },
          },
        },
      }),
    });
    const msgData = await msgRes.json();
    const isOk = msgData?.error === 0;
    const msgId = msgData?.data?.message_id
      ? String(msgData.data.message_id)
      : null;
    const errMsg = isOk
      ? null
      : `Mã ${msgData?.error}: ${msgData?.message || "Lỗi gửi ảnh"}`;

    await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .input("MsgId", sql.NVarChar(150), msgId)
      .input("AttUrl", sql.NVarChar(1000), stored.url)
      .input("AttName", sql.NVarChar(255), file.name)
      .input("StaffName", sql.NVarChar(150), staffName)
      .input("Status", sql.NVarChar(30), isOk ? "sent" : "failed")
      .input("Err", sql.NVarChar(500), errMsg)
      .query(`
        INSERT INTO ZaloOA_Messages
        (ZaloUserId, MsgId, Direction, MsgType, Content, AttachmentUrl, AttachmentName, StaffName, Status, ErrorDetail, CreatedAt)
        VALUES (@UserId, @MsgId, N'OUT', N'image', N'[Hình ảnh]', @AttUrl, @AttName, @StaffName, @Status, @Err, GETUTCDATE())
      `);

    if (isOk) {
      await pool
        .request()
        .input("UserId", sql.NVarChar(100), zaloUserId)
        .query(`
          UPDATE ZaloOA_Conversations
          SET LastMessagePreview = N'Bạn: [Hình ảnh]',
              LastMessageAt = GETUTCDATE(),
              UnreadCount = 0,
              UpdatedAt = GETUTCDATE()
          WHERE ZaloUserId = @UserId
        `);
    }

    return { success: isOk, error: errMsg || undefined };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Cập nhật thông tin liên kết hồ sơ học viên, nhãn khách hàng & ghi chú nội bộ
 */
export async function updateZaloConversationMeta(params: {
  zaloUserId: string;
  linkedPhone: string;
  linkedCCCD: string;
  customerTag: string;
  notes: string;
}) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloChatSchema(pool);

    await pool
      .request()
      .input("UserId", sql.NVarChar(100), params.zaloUserId)
      .input("Phone", sql.NVarChar(50), (params.linkedPhone || "").trim() || null)
      .input("CCCD", sql.NVarChar(50), (params.linkedCCCD || "").trim() || null)
      .input(
        "Tag",
        sql.NVarChar(100),
        (params.customerTag || "Chưa phân loại").trim()
      )
      .input("Notes", sql.NVarChar(1000), (params.notes || "").trim() || null)
      .query(`
        UPDATE ZaloOA_Conversations
        SET LinkedPhone = @Phone,
            LinkedCCCD = @CCCD,
            CustomerTag = @Tag,
            Notes = @Notes,
            UpdatedAt = GETDATE()
        WHERE ZaloUserId = @UserId
      `);

    revalidatePath("/zalo-oa/inbox");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Đồng bộ chi tiết 10 tin nhắn gần nhất của 1 khách hàng từ Zalo OA API (/v2.0/oa/conversation)
 */
async function syncSingleConversationFromZaloApi(
  pool: sql.ConnectionPool,
  token: string,
  zaloUserId: string
): Promise<{ newInboundTriggered: boolean }> {
  let newInboundTriggered = false;
  try {
    const q = encodeURIComponent(
      JSON.stringify({ user_id: zaloUserId, offset: 0, count: 10 })
    );
    const res = await fetch(
      `https://openapi.zalo.me/v2.0/oa/conversation?data=${q}`,
      { headers: { access_token: token }, cache: "no-store" }
    );
    const json = await res.json();
    if (json?.error !== 0 || !Array.isArray(json?.data)) {
      return { newInboundTriggered: false };
    }

    // Sắp xếp từ cũ -> mới để chèn đúng thứ tự thời gian
    const items = [...json.data].reverse();
    let latestInboundSecAgo: number | null = null;
    let latestAnySecAgo: number | null = null;
    let latestPreview = "";
    let unreadDelta = 0;
    let resetUnreadByStaffReply = false;

    // Tìm thời điểm tin khách gửi để nhận diện thẻ chào tự động của OA (bắn trong <3s)
    const inboundTimestamps = items
      .filter((it) => it.src === 1 && it.time)
      .map((it) => Number(it.time));

    for (const item of items) {
      if (!item || item.type === "nosupport") continue;

      const msgId = item.message_id ? String(item.message_id) : "";
      if (!msgId) continue;

      const isInbound = item.src === 1;
      const epochMs = item.time ? Number(item.time) : Date.now();
      const secAgo = Math.max(0, Math.round((Date.now() - epochMs) / 1000));
      if (isInbound) latestInboundSecAgo = secAgo;
      latestAnySecAgo = secAgo;

      let msgType = "text";
      let content = "";
      let attUrl: string | null = null;

      if (item.type === "text") {
        msgType = "text";
        content = String(item.message || "").trim();
      } else if (item.type === "photo" || item.type === "image") {
        msgType = "image";
        attUrl = item.url || item.thumb || null;
        content = String(item.description || "").trim() || "[Hình ảnh]";
      } else if (item.type === "sticker") {
        msgType = "sticker";
        attUrl = item.url || item.thumb || null;
        content = "[Nhãn dán]";
      } else if (item.type === "link" && Array.isArray(item.links)) {
        msgType = "text";
        const lk = item.links[0] || {};
        content = [lk.title, lk.description].filter(Boolean).join(" — ");
      } else {
        content = String(item.message || `[${item.type || "Tin nhắn"}]`).trim();
      }

      if (!content && !attUrl) continue;
      latestPreview = isInbound ? content : `OA: ${content}`;

      const dup = await pool
        .request()
        .input("MsgId", sql.NVarChar(150), msgId)
        .query("SELECT TOP 1 ID FROM ZaloOA_Messages WHERE MsgId = @MsgId");
      if (dup.recordset.length > 0) continue;

      const isWelcomeCard =
        !isInbound &&
        (item.type === "link" ||
          inboundTimestamps.some(
            (t) => Math.abs(Number(item.time || 0) - t) < 3000
          ));

      await pool
        .request()
        .input("UserId", sql.NVarChar(100), zaloUserId)
        .input("MsgId", sql.NVarChar(150), msgId)
        .input("Dir", sql.NVarChar(10), isInbound ? "IN" : "OUT")
        .input("Type", sql.NVarChar(30), msgType)
        .input("Content", sql.NVarChar(sql.MAX), content)
        .input("AttUrl", sql.NVarChar(1000), attUrl)
        .input(
          "Staff",
          sql.NVarChar(150),
          isInbound
            ? null
            : isWelcomeCard
              ? "Lời chào Zalo OA"
              : "Zalo OA"
        )
        .input("SecAgo", sql.Int, secAgo)
        .query(`
          INSERT INTO ZaloOA_Messages
          (ZaloUserId, MsgId, Direction, MsgType, Content, AttachmentUrl, StaffName, Status, CreatedAt)
          VALUES (@UserId, @MsgId, @Dir, @Type, @Content, @AttUrl, @Staff, N'sent', DATEADD(second, -@SecAgo, GETUTCDATE()))
        `);

      if (isInbound && secAgo < 86400) {
        unreadDelta += 1;
      } else if (!isInbound && !isWelcomeCard) {
        unreadDelta = 0;
        resetUnreadByStaffReply = true;
      }

      // Nếu phát hiện tin nhắn MỚI của khách vừa gửi trong vòng 3 phút gần đây -> kích hoạt AI Bot tự động!
      if (isInbound && secAgo < 180) {
        newInboundTriggered = true;
      }
    }

    if (
      latestInboundSecAgo !== null ||
      latestPreview ||
      unreadDelta > 0 ||
      resetUnreadByStaffReply
    ) {
      await pool
        .request()
        .input("UserId", sql.NVarChar(100), zaloUserId)
        .input("HasIn", sql.Bit, latestInboundSecAgo !== null ? 1 : 0)
        .input("InSecAgo", sql.Int, latestInboundSecAgo ?? 0)
        .input("HasAny", sql.Bit, latestAnySecAgo !== null ? 1 : 0)
        .input("AnySecAgo", sql.Int, latestAnySecAgo ?? 0)
        .input("UnreadDelta", sql.Int, unreadDelta)
        .input("ResetUnread", sql.Bit, resetUnreadByStaffReply ? 1 : 0)
        .input(
          "Preview",
          sql.NVarChar(500),
          latestPreview ? latestPreview.slice(0, 240) : null
        )
        .query(`
          UPDATE ZaloOA_Conversations
          SET LastUserMessageAt = CASE
                WHEN @HasIn = 1 AND (LastUserMessageAt IS NULL OR DATEADD(second, -@InSecAgo, GETUTCDATE()) > LastUserMessageAt)
                THEN DATEADD(second, -@InSecAgo, GETUTCDATE())
                ELSE LastUserMessageAt
              END,
              LastMessageAt = CASE
                WHEN @HasAny = 1 AND (LastMessageAt IS NULL OR DATEADD(second, -@AnySecAgo, GETUTCDATE()) > LastMessageAt)
                THEN DATEADD(second, -@AnySecAgo, GETUTCDATE())
                ELSE LastMessageAt
              END,
              UnreadCount = CASE
                WHEN @ResetUnread = 1 THEN @UnreadDelta
                ELSE UnreadCount + @UnreadDelta
              END,
              LastMessagePreview = COALESCE(@Preview, LastMessagePreview),
              UpdatedAt = GETUTCDATE()
          WHERE ZaloUserId = @UserId
        `);
    }

    // Luôn kích hoạt AI Bot ngay tại đây khi phát hiện tin mới của khách (dù đồng bộ từ danh sách hay từ cửa sổ chat đang mở)
    if (newInboundTriggered) {
      await scheduleZaloAiAutoReply(zaloUserId);
    }
  } catch (e) {
    console.error("syncSingleConversationFromZaloApi error:", e);
  }
  return { newInboundTriggered };
}

/**
 * Đồng bộ danh sách khách hàng đã nhắn tin gần đây trực tiếp từ Zalo OA (/v2.0/oa/listrecentchat)
 */
export async function syncRecentZaloFollowers(options?: {
  silent?: boolean;
  maxConversations?: number;
}) {
  const valid = await getValidZaloAccessToken();
  if (!valid.token) {
    return { success: false, error: valid.error || "Chưa có Access Token." };
  }

  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloChatSchema(pool);
    await ensureZaloAiSchema(pool);

    let token = valid.token;
    const maxTotal = options?.maxConversations || 20;
    const offsets = maxTotal > 10 ? [0, 10] : [0];
    const allItems: any[] = [];

    for (const offset of offsets) {
      const dataParam = encodeURIComponent(
        JSON.stringify({ offset, count: 10 })
      );
      let res = await fetch(
        `https://openapi.zalo.me/v2.0/oa/listrecentchat?data=${dataParam}`,
        { headers: { access_token: token }, cache: "no-store" }
      );
      let data = await res.json();

      if (data?.error === -216 || data?.error === -124) {
        const ref = await refreshZaloToken();
        if (ref.success && ref.accessToken) {
          token = ref.accessToken;
          res = await fetch(
            `https://openapi.zalo.me/v2.0/oa/listrecentchat?data=${dataParam}`,
            { headers: { access_token: token }, cache: "no-store" }
          );
          data = await res.json();
        }
      }

      if (offset === 0 && data?.error !== 0) {
        return {
          success: false,
          error: `Zalo trả mã ${data?.error}: ${
            data?.message || "Không thể tải danh sách hội thoại từ Zalo OA."
          }`,
        };
      }

      if (Array.isArray(data?.data)) {
        allItems.push(...data.data);
      }
      if (!data?.data || data.data.length < 10) break;
    }

    // Gom theo từng khách hàng duy nhất (ưu tiên bản ghi mới nhất)
    const seenUsers = new Set<string>();
    let synced = 0;

    for (const chat of allItems) {
      const isCustomerSender = chat.src === 1;
      const uid = String(
        isCustomerSender ? chat.from_id : chat.to_id || ""
      ).trim();
      if (!uid || seenUsers.has(uid)) continue;
      seenUsers.add(uid);

      const displayName =
        String(
          isCustomerSender
            ? chat.from_display_name
            : chat.to_display_name || ""
        ).trim() || `Khách hàng #${uid.slice(-5)}`;
      const avatarUrl =
        String(
          isCustomerSender ? chat.from_avatar : chat.to_avatar || ""
        ).trim() || null;
      const chatEpoch = chat.time ? Number(chat.time) : Date.now();
      const chatSecAgo = Math.max(
        0,
        Math.round((Date.now() - chatEpoch) / 1000)
      );
      const latestMsgId = chat.message_id ? String(chat.message_id) : "";
      const rawPreview =
        chat.type === "text"
          ? String(chat.message || "").trim()
          : chat.type === "photo" || chat.type === "image"
            ? "[Hình ảnh]"
            : "[Tin nhắn Zalo]";
      const preview = isCustomerSender ? rawPreview : `OA: ${rawPreview}`;

      const exists = await pool
        .request()
        .input("UserId", sql.NVarChar(100), uid)
        .query(
          "SELECT TOP 1 ID FROM ZaloOA_Conversations WHERE ZaloUserId = @UserId"
        );

      let needThreadSync = false;

      if (exists.recordset.length === 0) {
        await pool
          .request()
          .input("UserId", sql.NVarChar(100), uid)
          .input("Name", sql.NVarChar(255), displayName)
          .input("Avatar", sql.NVarChar(1000), avatarUrl)
          .input("Preview", sql.NVarChar(500), preview.slice(0, 240))
          .input("SecAgo", sql.Int, chatSecAgo)
          .input("IsCust", sql.Bit, isCustomerSender ? 1 : 0)
          .input("Unread", sql.Int, isCustomerSender ? 1 : 0)
          .query(`
            INSERT INTO ZaloOA_Conversations
            (ZaloUserId, DisplayName, AvatarUrl, LastMessagePreview, LastMessageAt, LastUserMessageAt, UnreadCount, IsFollowed, CreatedAt, UpdatedAt)
            VALUES (
              @UserId,
              @Name,
              @Avatar,
              @Preview,
              DATEADD(second, -@SecAgo, GETUTCDATE()),
              CASE WHEN @IsCust = 1 THEN DATEADD(second, -@SecAgo, GETUTCDATE()) ELSE NULL END,
              @Unread,
              1,
              GETUTCDATE(),
              GETUTCDATE()
            )
          `);
        synced += 1;
        needThreadSync = true;
      } else {
        // Kiểm tra theo message_id thực tế để không bao giờ bị lệch múi giờ UTC+7 vs UTC
        if (latestMsgId && chat.type !== "nosupport") {
          const msgCheck = await pool
            .request()
            .input("Mid", sql.NVarChar(150), latestMsgId)
            .query("SELECT TOP 1 ID FROM ZaloOA_Messages WHERE MsgId = @Mid");
          if (msgCheck.recordset.length === 0) {
            needThreadSync = true;
          }
        } else if (chatSecAgo < 300) {
          needThreadSync = true;
        }

        await pool
          .request()
          .input("UserId", sql.NVarChar(100), uid)
          .input("Name", sql.NVarChar(255), displayName)
          .input("Avatar", sql.NVarChar(1000), avatarUrl)
          .query(`
            UPDATE ZaloOA_Conversations
            SET DisplayName = COALESCE(NULLIF(@Name, N''), DisplayName),
                AvatarUrl = COALESCE(@Avatar, AvatarUrl)
            WHERE ZaloUserId = @UserId
          `);
      }

      if (needThreadSync) {
        await syncSingleConversationFromZaloApi(pool, token, uid);
      }
    }

    if (!options?.silent) {
      revalidatePath("/zalo-oa/inbox");
      revalidatePath("/zalo-oa/ai-bot");
    }
    return { success: true, synced, totalReturned: seenUsers.size };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Tạo 1 tin nhắn giả lập để nhân viên thử nghiệm giao diện Hộp thư & AI Bot ngay lập tức
 */
export async function createDemoZaloMessage(customText?: string) {
  await ingestZaloWebhookEvent({
    event_name: "user_send_text",
    sender: { id: "demo_hoc_vien_01" },
    message: {
      msg_id: `demo_${Date.now()}`,
      text:
        (customText || "").trim() ||
        "Chào Trung tâm Đại Phát! Cho mình hỏi lịch khai giảng bằng B số tự động tháng này ạ? SĐT mình là 0909123456.",
    },
  });
  revalidatePath("/zalo-oa/inbox");
  return { success: true };
}

/**
 * Quản lý Mẫu câu trả lời nhanh (Quick Replies)
 */
export async function getZaloQuickReplies() {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloChatSchema(pool);
    const res = await pool
      .request()
      .query("SELECT ID, Title, Content FROM ZaloOA_QuickReplies ORDER BY ID ASC");
    return res.recordset;
  } catch {
    return [];
  }
}

export async function addZaloQuickReply(title: string, content: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureZaloChatSchema(pool);
    await pool
      .request()
      .input("Title", sql.NVarChar(150), title.trim())
      .input("Content", sql.NVarChar(1500), content.trim())
      .query(
        "INSERT INTO ZaloOA_QuickReplies (Title, Content) VALUES (@Title, @Content)"
      );
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteZaloQuickReply(id: number) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("ID", sql.Int, id)
      .query("DELETE FROM ZaloOA_QuickReplies WHERE ID = @ID");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteZaloConversation(zaloUserId: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("UserId", sql.NVarChar(100), zaloUserId)
      .query(`
        DELETE FROM ZaloOA_Messages WHERE ZaloUserId = @UserId;
        DELETE FROM ZaloOA_Conversations WHERE ZaloUserId = @UserId;
      `);
    revalidatePath("/zalo-oa/inbox");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

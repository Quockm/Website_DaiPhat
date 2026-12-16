import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import type { SessionPayload } from "@/lib/auth";
import { isRoleAllowedForModule, type RbacMatrixMap } from "@/lib/permissions";
import type { UserNotificationFlags } from "@/lib/notification-prefs";
import { getLiveUserNotificationFlags } from "@/lib/notification-prefs-server";

export type NotificationCategory =
  | "car_expiry"
  | "teacher_expiry"
  | "pending_review"
  | "nas_access"
  | "login_otp"
  | "new_course"
  | "new_exam_date"
  | "new_car_check";

export interface SystemNotificationItem {
  id: string; // "car:12" | "teacher:5" | "event:101"
  eventDbId?: number;
  category: NotificationCategory;
  pinned: boolean; // true = lưu cố định đến khi cập nhật hạn mới / xử lý xong
  severity: "expired" | "warning" | "info" | "success";
  title: string;
  message: string;
  linkUrl: string;
  createdAtDisplay: string;
  isRead: boolean;
}

let notifSchemaReady = false;

export async function ensureSystemNotificationSchema(
  pool: sql.ConnectionPool
): Promise<void> {
  if (notifSchemaReady) return;
  await pool.request().query(`
    IF OBJECT_ID('dbo.App_System_Notifications', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_System_Notifications (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        Category VARCHAR(40) NOT NULL,
        Title NVARCHAR(255) NOT NULL,
        Message NVARCHAR(600) NOT NULL,
        LinkUrl NVARCHAR(255) NOT NULL,
        ModuleIds VARCHAR(160) NOT NULL,
        ActorName NVARCHAR(150) NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
      CREATE INDEX IX_App_SysNotif_Created ON dbo.App_System_Notifications(CreatedAt DESC);
    END;

    IF OBJECT_ID('dbo.App_System_NotificationReadItems', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_System_NotificationReadItems (
        UserId INT NOT NULL,
        NotificationId INT NOT NULL,
        ReadAt DATETIME NOT NULL DEFAULT GETDATE(),
        PRIMARY KEY (UserId, NotificationId)
      );
    END;
  `);
  notifSchemaReady = true;
}

function formatDmyTime(dt: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(dt.getDate())}-${pad(dt.getMonth() + 1)}-${dt.getFullYear()} ${pad(
    dt.getHours()
  )}:${pad(dt.getMinutes())}`;
}

function parseFlexibleDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const clean = String(raw).trim();
  if (!clean || clean === "-" || clean.toLowerCase().includes("không")) {
    return null;
  }
  const parts = clean.split(" ")[0].split(/[-/]/);
  if (parts.length !== 3) return null;

  let day: number;
  let month: number;
  let year: number;
  if (parts[0].length === 4) {
    year = Number(parts[0]);
    month = Number(parts[1]);
    day = Number(parts[2]);
  } else {
    day = Number(parts[0]);
    month = Number(parts[1]);
    year = Number(parts[2]);
  }
  if (!year || !month || !day || year < 1950 || year > 2100) return null;
  const d = new Date(year, month - 1, day);
  if (isNaN(d.getTime())) return null;
  return d;
}

function formatDmyOnly(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
}

// Bộ nhớ đệm 8 giây cho danh sách Xe & Giáo viên sắp hết hạn (xóa ngay lập tức khi cập nhật hạn mới)
let expiryCache: {
  at: number;
  carItems: SystemNotificationItem[];
  teacherItems: SystemNotificationItem[];
} | null = null;

export function invalidateExpiryNotificationsCache() {
  expiryCache = null;
}

async function computePersistentExpiryAlerts(pool: sql.ConnectionPool): Promise<{
  carItems: SystemNotificationItem[];
  teacherItems: SystemNotificationItem[];
}> {
  const nowMs = Date.now();
  if (expiryCache && nowMs - expiryCache.at < 8_000) {
    return {
      carItems: expiryCache.carItems,
      teacherItems: expiryCache.teacherItems,
    };
  }

  const [carsRes, teachersRes] = await Promise.all([
    pool.request().query(`
      SELECT Id, BienSo, HangXe, HangDaoTao, HanGPTL, HanPhiDAT, ISNULL(TrungTam, N'Đại Phát') AS TrungTam
      FROM dbo.App_PhuongTien
      WHERE BienSo IS NOT NULL AND LTRIM(RTRIM(BienSo)) <> N''
        AND LTRIM(RTRIM(ISNULL(TrungTam, N'Đại Phát'))) <> N'Đã thanh lý'
      ORDER BY Id ASC
    `),
    pool.request().query(`
      SELECT Id, HoTen, HangGPLX, HangGVTH, HanGPLX, ISNULL(TrungTam, N'Đại Phát') AS TrungTam
      FROM dbo.App_GiaoVien
      WHERE HoTen IS NOT NULL AND LTRIM(RTRIM(HoTen)) <> N''
        AND LTRIM(RTRIM(ISNULL(TrungTam, N'Đại Phát'))) <> N'Đã thanh lý'
      ORDER BY Id ASC
    `),
  ]);

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const threeMonthsLater = new Date(todayStart);
  threeMonthsLater.setMonth(todayStart.getMonth() + 3);

  const carItems: Array<SystemNotificationItem & { sortScore: number }> = [];

  for (const c of carsRes.recordset) {
    const reasons: string[] = [];
    let hasExpired = false;
    let minDays = 9999;

    // 1. Hạn Giấy phép xe tập lái (<= 30 ngày cảnh báo, < 0 quá hạn — khớp 100% trang Phương tiện)
    const dGptl = parseFlexibleDate(c.HanGPTL);
    if (dGptl) {
      const diffDays = Math.ceil((dGptl.getTime() - now.getTime()) / 86_400_000);
      if (diffDays < 0) {
        hasExpired = true;
        minDays = Math.min(minDays, diffDays);
        reasons.push(`GPXTL quá hạn (${formatDmyOnly(dGptl)})`);
      } else if (diffDays <= 30) {
        minDays = Math.min(minDays, diffDays);
        reasons.push(`GPXTL còn ${diffDays} ngày (${formatDmyOnly(dGptl)})`);
      }
    }

    // 2. Hạn Phí DAT (<= 30 ngày cảnh báo, < 0 quá hạn)
    const dDat = parseFlexibleDate(c.HanPhiDAT);
    if (dDat) {
      const diffDays = Math.ceil((dDat.getTime() - now.getTime()) / 86_400_000);
      if (diffDays < 0) {
        hasExpired = true;
        minDays = Math.min(minDays, diffDays);
        reasons.push(`Phí DAT quá hạn (${formatDmyOnly(dDat)})`);
      } else if (diffDays <= 30) {
        minDays = Math.min(minDays, diffDays);
        reasons.push(`Phí DAT còn ${diffDays} ngày (${formatDmyOnly(dDat)})`);
      }
    }

    if (reasons.length > 0) {
      const center = String(c.TrungTam || "Đại Phát").trim();
      const hangLabel = String(c.HangDaoTao || c.HangXe || "").trim();
      carItems.push({
        id: `car:${c.Id}:${c.HanGPTL || ""}:${c.HanPhiDAT || ""}`,
        category: "car_expiry",
        pinned: true,
        severity: hasExpired ? "expired" : "warning",
        title: `Xe ${c.BienSo}${hangLabel ? ` (${hangLabel})` : ""} — ${
          hasExpired ? "Đã quá hạn" : "Sắp hết hạn"
        }`,
        message: `${reasons.join(" • ")} • Cơ sở ${center}. Lưu cố định tới khi cập nhật hạn mới.`,
        linkUrl: `/cars?center=${encodeURIComponent(center)}&status=${
          hasExpired ? "expired" : "warning"
        }`,
        createdAtDisplay: hasExpired ? "Quá hạn" : "Sắp hết hạn",
        isRead: false,
        sortScore: minDays,
      });
    }
  }

  carItems.sort((a, b) => a.sortScore - b.sortScore);

  const teacherItems: Array<SystemNotificationItem & { sortScore: number }> = [];

  for (const t of teachersRes.recordset) {
    const dGplx = parseFlexibleDate(t.HanGPLX);
    if (!dGplx) continue;

    if (dGplx < todayStart || dGplx <= threeMonthsLater) {
      const isExp = dGplx < todayStart;
      const diffDays = Math.ceil(
        (dGplx.getTime() - todayStart.getTime()) / 86_400_000
      );
      const center = String(t.TrungTam || "Đại Phát").trim();
      const hangGv = String(t.HangGVTH || t.HangGPLX || "").trim();

      teacherItems.push({
        id: `teacher:${t.Id}:${t.HanGPLX || ""}`,
        category: "teacher_expiry",
        pinned: true,
        severity: isExp ? "expired" : "warning",
        title: `GV ${t.HoTen}${hangGv ? ` (Hạng ${hangGv})` : ""} — ${
          isExp ? "Đã quá hạn GPLX" : "Sắp hết hạn GPLX"
        }`,
        message: `${
          isExp
            ? `Đã quá hạn từ ${formatDmyOnly(dGplx)}`
            : `Hạn GPLX: ${formatDmyOnly(dGplx)} (còn ${diffDays} ngày)`
        } • Cơ sở ${center}. Lưu cố định tới khi cập nhật hạn mới.`,
        linkUrl: `/teachers?center=${encodeURIComponent(center)}&expiry=${
          isExp ? "expired" : "expiringSoon"
        }`,
        createdAtDisplay: isExp ? "Quá hạn" : "Sắp hết hạn",
        isRead: false,
        sortScore: diffDays,
      });
    }
  }

  teacherItems.sort((a, b) => a.sortScore - b.sortScore);

  const cleanedCars = carItems.map(({ sortScore: _s, ...rest }) => rest);
  const cleanedTeachers = teacherItems.map(({ sortScore: _s, ...rest }) => rest);

  expiryCache = {
    at: nowMs,
    carItems: cleanedCars,
    teacherItems: cleanedTeachers,
  };

  return {
    carItems: cleanedCars,
    teacherItems: cleanedTeachers,
  };
}

/**
 * Ghi nhận sự kiện thông báo tự động vào CSDL (Tạo khóa, Duyệt khóa, Lịch thi Sát hạch, Kiểm tra xe...)
 */
export async function emitSystemNotification(params: {
  category: "new_course" | "pending_review" | "new_exam_date" | "new_car_check";
  title: string;
  message: string;
  linkUrl: string;
  moduleIds: string[];
  actorName?: string | null;
}) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureSystemNotificationSchema(pool);
    await pool
      .request()
      .input("Category", sql.VarChar(40), params.category)
      .input("Title", sql.NVarChar(255), params.title.slice(0, 250))
      .input("Message", sql.NVarChar(600), params.message.slice(0, 590))
      .input("LinkUrl", sql.NVarChar(255), params.linkUrl.slice(0, 250))
      .input("ModuleIds", sql.VarChar(160), params.moduleIds.join(","))
      .input("ActorName", sql.NVarChar(150), params.actorName || null)
      .query(`
        INSERT INTO dbo.App_System_Notifications
          (Category, Title, Message, LinkUrl, ModuleIds, ActorName)
        VALUES
          (@Category, @Title, @Message, @LinkUrl, @ModuleIds, @ActorName)
      `);
  } catch (err) {
    console.warn("[SystemNotification] Không thể ghi thông báo:", err);
  }
}

export async function getNotificationsForUser(
  session: SessionPayload,
  rbacMatrix: RbacMatrixMap
): Promise<{
  pinnedItems: SystemNotificationItem[];
  eventItems: SystemNotificationItem[];
  unreadEventCount: number;
  pinnedCount: number;
  expiredCount: number;
  expiringSoonCount: number;
  pendingActionCount: number;
  totalBadgeCount: number;
  latestEventId: number;
  allowedFlags: UserNotificationFlags & { isAdmin: boolean };
}> {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureSystemNotificationSchema(pool);

  const userFlags = await getLiveUserNotificationFlags(session);

  const canSeeCars =
    userFlags.car &&
    (session.role === "Admin" ||
      isRoleAllowedForModule(session.role, "phuong_tien", rbacMatrix));
  const canSeeTeachers =
    userFlags.teacher &&
    (session.role === "Admin" ||
      isRoleAllowedForModule(session.role, "giao_vien", rbacMatrix));
  const canApproveCourses =
    userFlags.courseExam &&
    (session.role === "Admin" ||
      isRoleAllowedForModule(session.role, "dao_tao_khoa", rbacMatrix));

  const [
    expiryData,
    pendingCoursesRes,
    pendingNasRes,
    pendingLoginOtpRes,
    eventsRes,
    readItemsRes,
  ] = await Promise.all([
    canSeeCars || canSeeTeachers
      ? computePersistentExpiryAlerts(pool)
      : Promise.resolve({ carItems: [], teacherItems: [] }),
    canApproveCourses
      ? pool.request().query(`
          SELECT MaKhoa, TenKhoa, Hang, ISNULL(TrungTam, N'Đại Phát') AS TrungTam
          FROM dbo.App_Khoa
          WHERE LTRIM(RTRIM(ISNULL(TinhTrang, N''))) = N'Chờ duyệt'
          ORDER BY CreatedAt DESC
        `)
      : Promise.resolve({ recordset: [] as any[] }),
    session.role === "Admin"
      ? pool
          .request()
          .query(`
            IF OBJECT_ID('dbo.App_NAS_AccessDevices', 'U') IS NOT NULL
              SELECT COUNT(*) AS cnt FROM dbo.App_NAS_AccessDevices WHERE Status = 'PENDING'
            ELSE
              SELECT 0 AS cnt
          `)
          .catch(() => ({ recordset: [{ cnt: 0 }] }))
      : Promise.resolve({ recordset: [{ cnt: 0 }] }),
    session.role === "Admin"
      ? pool
          .request()
          .query(`
            IF OBJECT_ID('dbo.App_Login_Devices', 'U') IS NOT NULL
              SELECT COUNT(*) AS cnt FROM dbo.App_Login_Devices WHERE Status = 'PENDING'
            ELSE
              SELECT 0 AS cnt
          `)
          .catch(() => ({ recordset: [{ cnt: 0 }] }))
      : Promise.resolve({ recordset: [{ cnt: 0 }] }),
    pool.request().query(`
      SELECT TOP 35 Id, Category, Title, Message, LinkUrl, ModuleIds, ActorName, CreatedAt
      FROM dbo.App_System_Notifications
      WHERE CreatedAt >= DATEADD(day, -30, GETDATE())
      ORDER BY Id DESC
    `),
    pool
      .request()
      .input("UserId", sql.Int, session.id)
      .query(`
        SELECT NotificationId
        FROM dbo.App_System_NotificationReadItems
        WHERE UserId = @UserId
      `),
  ]);

  const pinnedItems: SystemNotificationItem[] = [];

  // 1a. Yêu cầu cấp OTP đăng nhập thiết bị mới (chỉ Admin)
  const pendingLoginOtpCount = Number(pendingLoginOtpRes.recordset[0]?.cnt || 0);
  if (session.role === "Admin" && pendingLoginOtpCount > 0) {
    pinnedItems.push({
      id: `login_otp_pending:${pendingLoginOtpCount}`,
      category: "login_otp",
      pinned: true,
      severity: "warning",
      title: `${pendingLoginOtpCount} thiết bị mới đang chờ Admin cấp OTP đăng nhập`,
      message:
        "Có nhân sự đăng nhập lần đầu hoặc đổi máy tính mới đang chờ Admin xác nhận và gửi mã OTP 6 số.",
      linkUrl: "/settings?tab=bao_mat_otp",
      createdAtDisplay: "Chờ cấp OTP",
      isRead: false,
    });
  }

  // 1b. Yêu cầu cấp quyền Ổ NAS (chỉ Admin)
  const pendingNasCount = Number(pendingNasRes.recordset[0]?.cnt || 0);
  if (session.role === "Admin" && pendingNasCount > 0) {
    pinnedItems.push({
      id: `nas_pending:${pendingNasCount}`,
      category: "nas_access",
      pinned: true,
      severity: "warning",
      title: `${pendingNasCount} yêu cầu cấp quyền Ổ NAS đang chờ duyệt`,
      message:
        "Có nhân sự đăng nhập từ máy tính / địa chỉ IP mới đang chờ Admin bấm Cho phép (Allow) hoặc Từ chối.",
      linkUrl: "/nas",
      createdAtDisplay: "Chờ duyệt",
      isRead: false,
    });
  }

  // 2. Các khóa đang chờ duyệt mở tuyển sinh
  if (canApproveCourses && pendingCoursesRes.recordset.length > 0) {
    const pList = pendingCoursesRes.recordset;
    const sampleNames = pList
      .slice(0, 3)
      .map((k: any) => k.TenKhoa || k.MaKhoa)
      .join(", ");
    pinnedItems.push({
      id: `pending_courses:${pList.map((k: any) => k.MaKhoa).join(",")}`,
      category: "pending_review",
      pinned: true,
      severity: "info",
      title: `${pList.length} khóa đào tạo đang chờ xét duyệt`,
      message: `Khóa chờ duyệt: ${sampleNames}${
        pList.length > 3 ? "..." : ""
      }. Bấm để kiểm tra Xe, Giáo viên và mở tuyển sinh.`,
      linkUrl: "/courses/approval",
      createdAtDisplay: "Chờ duyệt",
      isRead: false,
    });
  }

  // 3 & 4. Xe và Giáo viên: luôn đẩy Đã quá hạn lên trước, Sắp hết hạn theo sau
  const activeExpiryItems: SystemNotificationItem[] = [];
  if (canSeeCars) {
    activeExpiryItems.push(...expiryData.carItems);
  }
  if (canSeeTeachers) {
    activeExpiryItems.push(...expiryData.teacherItems);
  }

  const expiredExpiryItems = activeExpiryItems.filter((i) => i.severity === "expired");
  const expiringSoonExpiryItems = activeExpiryItems.filter((i) => i.severity !== "expired");
  const pendingActionCount = pinnedItems.length;

  pinnedItems.push(...expiredExpiryItems, ...expiringSoonExpiryItems);

  // 5. Thông báo sự kiện phát sinh (lọc theo quyền RBAC của tài khoản)
  const readSet = new Set<number>(
    readItemsRes.recordset.map((r: any) => Number(r.NotificationId))
  );

  const eventItems: SystemNotificationItem[] = [];
  let latestEventId = 0;

  for (const ev of eventsRes.recordset) {
    const modules = String(ev.ModuleIds || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const linkUrl = String(ev.LinkUrl || "/");
    const cat = String(ev.Category || "new_course") as NotificationCategory;
    const isZaloEvent =
      linkUrl.startsWith("/zalo-oa") ||
      modules.some((m) => m.startsWith("zalo_"));

    if (isZaloEvent) {
      if (!userFlags.zalo) continue;
    } else if (cat === "new_car_check") {
      if (!userFlags.car) continue;
    } else {
      if (!userFlags.courseExam) continue;
    }

    const titleStr = String(ev.Title || "");
    const isUrgeApprovalEvent = titleStr.includes("Hối duyệt");
    const isZaloTaskEvent =
      titleStr.includes("Tạo nhóm Zalo") ||
      titleStr.includes("Cần tạo nhóm Zalo");
    const isTrainingOrDirectorRole =
      session.role === "Ban Giám đốc" ||
      session.role === "Đào tạo" ||
      session.role === "Đào tạo - Tuyển sinh";

    const allowed =
      session.role === "Admin" ||
      (isUrgeApprovalEvent && isTrainingOrDirectorRole) ||
      modules.length === 0 ||
      modules.some((m) => isRoleAllowedForModule(session.role, m, rbacMatrix));

    if (!allowed) continue;

    const dbId = Number(ev.Id);
    if (dbId > latestEventId) latestEventId = dbId;
    const isRead = readSet.has(dbId);

    eventItems.push({
      id: `event:${dbId}`,
      eventDbId: dbId,
      category: cat,
      pinned: false,
      severity: isUrgeApprovalEvent || isZaloTaskEvent ? "warning" : "info",
      title: titleStr,
      message: String(ev.Message || ""),
      linkUrl,
      createdAtDisplay: ev.CreatedAt ? formatDmyTime(new Date(ev.CreatedAt)) : "",
      isRead,
    });
  }

  const unreadEventCount = eventItems.filter((e) => !e.isRead).length;
  const pinnedCount = pinnedItems.length;
  const expiredCount = expiredExpiryItems.length;
  const expiringSoonCount = expiringSoonExpiryItems.length;

  return {
    pinnedItems,
    eventItems,
    unreadEventCount,
    pinnedCount,
    expiredCount,
    expiringSoonCount,
    pendingActionCount,
    totalBadgeCount: pinnedCount + unreadEventCount,
    latestEventId,
    allowedFlags: {
      car: canSeeCars,
      teacher: canSeeTeachers,
      courseExam: userFlags.courseExam,
      zalo: userFlags.zalo,
      isAdmin: session.role === "Admin",
    },
  };
}

export async function markEventNotificationsRead(
  userId: number,
  notificationIds: number[]
) {
  if (!notificationIds.length) return;
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureSystemNotificationSchema(pool);

  const uniqueIds = Array.from(
    new Set(notificationIds.filter((n) => Number.isInteger(n) && n > 0))
  );
  if (!uniqueIds.length) return;

  await pool
    .request()
    .input("UserId", sql.Int, userId)
    .input("IdsJson", sql.NVarChar(sql.MAX), JSON.stringify(uniqueIds))
    .query(`
      INSERT INTO dbo.App_System_NotificationReadItems (UserId, NotificationId)
      SELECT @UserId, CAST([value] AS INT)
      FROM OPENJSON(@IdsJson)
      WHERE NOT EXISTS (
        SELECT 1
        FROM dbo.App_System_NotificationReadItems r
        WHERE r.UserId = @UserId AND r.NotificationId = CAST([value] AS INT)
      );
    `);
}

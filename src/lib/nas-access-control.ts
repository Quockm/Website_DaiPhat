import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import type { SessionPayload } from "@/lib/auth";
import { formatDmyDateTime } from "@/lib/nas-explorer";
import {
  DEVICE_COOKIE_NAME,
  type BrowserDeviceIdentity,
  extractIpFromHeaders,
  summarizeUserAgent as summarizeUaShared,
  resolveRequestDeviceIdentity,
  attachDeviceCookieToResponse,
} from "@/lib/device-identity";

export const NAS_DEVICE_COOKIE_NAME = DEVICE_COOKIE_NAME;

export type NasDeviceStatus = "NONE" | "PENDING" | "APPROVED" | "REJECTED" | "REVOKED";

export type NasDeviceIdentity = BrowserDeviceIdentity;

export interface NasAccessCheckResult {
  authorized: boolean;
  isAdmin: boolean;
  status: NasDeviceStatus;
  reasonCode?: "NO_REQUEST" | "PENDING_APPROVAL" | "IP_CHANGED" | "REJECTED" | "REVOKED";
  message?: string;
  identity: NasDeviceIdentity;
  record?: {
    id: number;
    deviceLabel: string;
    requestReason: string;
    approvedIp: string;
    strictIpMatch: boolean;
    requestedAtDisplay: string;
    reviewedBy: string | null;
    reviewedAtDisplay: string | null;
    reviewNote: string | null;
  };
}

let schemaInitialized = false;

export async function ensureNasAccessSchema(pool: sql.ConnectionPool): Promise<void> {
  if (schemaInitialized) return;

  await pool.request().query(`
    IF OBJECT_ID('dbo.App_NAS_AccessDevices', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_NAS_AccessDevices (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        UserId INT NOT NULL,
        Username NVARCHAR(100) NOT NULL,
        FullName NVARCHAR(200) NOT NULL,
        UserRole NVARCHAR(100) NOT NULL,
        DeviceTokenHash VARCHAR(128) NOT NULL,
        DeviceCode VARCHAR(64) NOT NULL,
        ClientIP VARCHAR(64) NOT NULL,
        LanMac VARCHAR(32) NULL,
        DeviceLabel NVARCHAR(255) NULL,
        DeviceInfo NVARCHAR(500) NULL,
        RequestReason NVARCHAR(500) NULL,
        StrictIpMatch BIT NOT NULL DEFAULT 1,
        Status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
        RequestedAt DATETIME NOT NULL DEFAULT GETDATE(),
        ReviewedBy NVARCHAR(150) NULL,
        ReviewedAt DATETIME NULL,
        ReviewNote NVARCHAR(500) NULL,
        LastAccessAt DATETIME NULL,
        LastAccessIP VARCHAR(64) NULL
      );
      CREATE INDEX IX_App_NAS_AccessDevices_User_Hash
        ON dbo.App_NAS_AccessDevices(UserId, DeviceTokenHash);
      CREATE INDEX IX_App_NAS_AccessDevices_Status
        ON dbo.App_NAS_AccessDevices(Status);
    END;

    IF OBJECT_ID('dbo.App_NAS_AccessLogs', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_NAS_AccessLogs (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        ActionType VARCHAR(40) NOT NULL,
        UserId INT NOT NULL,
        Username NVARCHAR(100) NOT NULL,
        FullName NVARCHAR(200) NOT NULL,
        UserRole NVARCHAR(100) NOT NULL,
        DeviceCode VARCHAR(64) NOT NULL,
        LanMac VARCHAR(32) NULL,
        ClientIP VARCHAR(64) NOT NULL,
        DeviceInfo NVARCHAR(500) NULL,
        ActorAdmin NVARCHAR(150) NULL,
        Details NVARCHAR(500) NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
      CREATE INDEX IX_App_NAS_AccessLogs_CreatedAt
        ON dbo.App_NAS_AccessLogs(CreatedAt DESC);
    END;
  `);

  schemaInitialized = true;
}

export function extractClientIp(request: NextRequest): string {
  return extractIpFromHeaders(request.headers);
}

export function summarizeUserAgent(uaRaw?: string | null): string {
  return summarizeUaShared(uaRaw);
}

export async function resolveDeviceIdentity(
  request: NextRequest
): Promise<NasDeviceIdentity> {
  return resolveRequestDeviceIdentity(request);
}

export function attachNasDeviceCookie(
  response: NextResponse,
  identity: NasDeviceIdentity
): NextResponse {
  return attachDeviceCookieToResponse(response, identity);
}

// Tránh ghi trùng lặp log ACCESS_SESSION liên tục mỗi giây khi duyệt nhiều thư mục (ghi tối đa 1 lần / 30 phút / máy)
const recentSessionLogCache = new Map<string, number>();

export async function writeNasAuditLog(
  pool: sql.ConnectionPool,
  params: {
    actionType:
      | "REQUEST_ACCESS"
      | "ADMIN_ALLOW"
      | "ADMIN_REJECT"
      | "ADMIN_REVOKE"
      | "ACCESS_SESSION"
      | "BLOCKED_IP_CHANGE";
    userId: number;
    username: string;
    fullName: string;
    userRole: string;
    deviceCode: string;
    lanMac?: string | null;
    clientIp: string;
    deviceInfo?: string | null;
    actorAdmin?: string | null;
    details?: string | null;
  }
) {
  try {
    await pool
      .request()
      .input("ActionType", sql.VarChar(40), params.actionType)
      .input("UserId", sql.Int, params.userId)
      .input("Username", sql.NVarChar(100), params.username)
      .input("FullName", sql.NVarChar(200), params.fullName)
      .input("UserRole", sql.NVarChar(100), params.userRole)
      .input("DeviceCode", sql.VarChar(64), params.deviceCode)
      .input("LanMac", sql.VarChar(32), params.lanMac || null)
      .input("ClientIP", sql.VarChar(64), params.clientIp)
      .input("DeviceInfo", sql.NVarChar(500), params.deviceInfo || null)
      .input("ActorAdmin", sql.NVarChar(150), params.actorAdmin || null)
      .input("Details", sql.NVarChar(500), params.details || null)
      .query(`
        INSERT INTO dbo.App_NAS_AccessLogs
          (ActionType, UserId, Username, FullName, UserRole, DeviceCode, LanMac, ClientIP, DeviceInfo, ActorAdmin, Details)
        VALUES
          (@ActionType, @UserId, @Username, @FullName, @UserRole, @DeviceCode, @LanMac, @ClientIP, @DeviceInfo, @ActorAdmin, @Details)
      `);
  } catch (err) {
    console.warn("[NAS Access Audit] Không thể ghi log:", err);
  }
}

export async function checkNasDeviceAccess(
  request: NextRequest,
  session: SessionPayload,
  options?: { recordActivity?: boolean; activityDetail?: string }
): Promise<NasAccessCheckResult> {
  const identity = await resolveDeviceIdentity(request);

  // Tài khoản Admin luôn có toàn quyền truy cập trực tiếp
  if (session.role === "Admin") {
    return {
      authorized: true,
      isAdmin: true,
      status: "APPROVED",
      identity,
    };
  }

  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureNasAccessSchema(pool);

  const res = await pool
    .request()
    .input("UserId", sql.Int, session.id)
    .input("TokenHash", sql.VarChar(128), identity.tokenHash)
    .query(`
      SELECT TOP 1 *
      FROM dbo.App_NAS_AccessDevices
      WHERE UserId = @UserId AND DeviceTokenHash = @TokenHash
      ORDER BY Id DESC
    `);

  const row = res.recordset[0];
  if (!row) {
    return {
      authorized: false,
      isAdmin: false,
      status: "NONE",
      reasonCode: "NO_REQUEST",
      message:
        "Máy tính này chưa được cấp quyền truy cập Ổ NAS cho tài khoản của bạn. Vui lòng gửi yêu cầu để Admin phê duyệt.",
      identity,
    };
  }

  const status = String(row.Status || "PENDING").toUpperCase() as NasDeviceStatus;
  const strictIpMatch = Boolean(row.StrictIpMatch);
  const approvedIp = String(row.ClientIP || "");

  const recordSummary = {
    id: row.Id as number,
    deviceLabel: String(row.DeviceLabel || ""),
    requestReason: String(row.RequestReason || ""),
    approvedIp,
    strictIpMatch,
    requestedAtDisplay: row.RequestedAt ? formatDmyDateTime(row.RequestedAt) : "",
    reviewedBy: row.ReviewedBy ? String(row.ReviewedBy) : null,
    reviewedAtDisplay: row.ReviewedAt ? formatDmyDateTime(row.ReviewedAt) : null,
    reviewNote: row.ReviewNote ? String(row.ReviewNote) : null,
  };

  if (status === "PENDING") {
    return {
      authorized: false,
      isAdmin: false,
      status: "PENDING",
      reasonCode: "PENDING_APPROVAL",
      message: "Yêu cầu truy cập Ổ NAS từ máy tính này đang chờ Admin phê duyệt.",
      identity,
      record: recordSummary,
    };
  }

  if (status === "REJECTED") {
    return {
      authorized: false,
      isAdmin: false,
      status: "REJECTED",
      reasonCode: "REJECTED",
      message: `Yêu cầu truy cập trên máy tính này đã bị từ chối${
        row.ReviewNote ? `: ${row.ReviewNote}` : "."
      }`,
      identity,
      record: recordSummary,
    };
  }

  if (status === "REVOKED") {
    return {
      authorized: false,
      isAdmin: false,
      status: "REVOKED",
      reasonCode: "REVOKED",
      message:
        "Quyền truy cập Ổ NAS trên máy tính này đã bị Admin thu hồi. Bạn có thể gửi yêu cầu cấp lại nếu cần.",
      identity,
      record: recordSummary,
    };
  }

  // Status === APPROVED -> Kiểm tra ràng buộc IP nếu StrictIpMatch = 1
  if (strictIpMatch && approvedIp && approvedIp !== identity.clientIp) {
    const logKey = `ip_mismatch:${session.id}:${identity.deviceCode}:${identity.clientIp}`;
    const lastLogged = recentSessionLogCache.get(logKey) || 0;
    if (Date.now() - lastLogged > 10 * 60_000) {
      recentSessionLogCache.set(logKey, Date.now());
      await writeNasAuditLog(pool, {
        actionType: "BLOCKED_IP_CHANGE",
        userId: session.id,
        username: session.username,
        fullName: session.fullName,
        userRole: session.role,
        deviceCode: identity.deviceCode,
        lanMac: identity.lanMac,
        clientIp: identity.clientIp,
        deviceInfo: identity.userAgentSummary,
        details: `Khác địa chỉ IP đã cấp phép (IP gốc: ${approvedIp} -> IP hiện tại: ${identity.clientIp})`,
      });
    }

    return {
      authorized: false,
      isAdmin: false,
      status: "REVOKED",
      reasonCode: "IP_CHANGED",
      message: `Tài khoản đang truy cập từ địa chỉ IP mới (${identity.clientIp}, khác với IP đã được duyệt ${approvedIp}). Vui lòng gửi lại yêu cầu cấp quyền cho IP & máy tính hiện tại.`,
      identity,
      record: recordSummary,
    };
  }

  // Ghi nhận thời điểm truy cập gần nhất
  if (options?.recordActivity) {
    const sessionKey = `ok:${row.Id}:${identity.clientIp}`;
    const lastOk = recentSessionLogCache.get(sessionKey) || 0;
    if (Date.now() - lastOk > 30 * 60_000) {
      recentSessionLogCache.set(sessionKey, Date.now());
      pool
        .request()
        .input("Id", sql.Int, row.Id)
        .input("Ip", sql.VarChar(64), identity.clientIp)
        .query(`
          UPDATE dbo.App_NAS_AccessDevices
          SET LastAccessAt = GETDATE(), LastAccessIP = @Ip
          WHERE Id = @Id
        `)
        .catch(() => {});

      writeNasAuditLog(pool, {
        actionType: "ACCESS_SESSION",
        userId: session.id,
        username: session.username,
        fullName: session.fullName,
        userRole: session.role,
        deviceCode: identity.deviceCode,
        lanMac: identity.lanMac,
        clientIp: identity.clientIp,
        deviceInfo: String(row.DeviceInfo || identity.userAgentSummary),
        details: options.activityDetail || "Truy cập phiên làm việc Ổ NAS",
      }).catch(() => {});
    }
  }

  return {
    authorized: true,
    isAdmin: false,
    status: "APPROVED",
    identity,
    record: recordSummary,
  };
}

export async function submitNasAccessRequest(params: {
  request: NextRequest;
  session: SessionPayload;
  deviceLabel: string;
  requestReason: string;
  clientSpecs?: string;
}): Promise<{ identity: NasDeviceIdentity; requestId: number }> {
  const identity = await resolveDeviceIdentity(params.request);
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureNasAccessSchema(pool);

  const label = String(params.deviceLabel || "").trim().slice(0, 200);
  const reason = String(params.requestReason || "").trim().slice(0, 450);
  const extraSpecs = String(params.clientSpecs || "").trim().slice(0, 250);
  const fullDeviceInfo = extraSpecs
    ? `${identity.userAgentSummary} • ${extraSpecs}`
    : identity.userAgentSummary;

  const existingRes = await pool
    .request()
    .input("UserId", sql.Int, params.session.id)
    .input("TokenHash", sql.VarChar(128), identity.tokenHash)
    .query(`
      SELECT TOP 1 Id
      FROM dbo.App_NAS_AccessDevices
      WHERE UserId = @UserId AND DeviceTokenHash = @TokenHash
      ORDER BY Id DESC
    `);

  let requestId: number;
  if (existingRes.recordset[0]) {
    requestId = existingRes.recordset[0].Id;
    await pool
      .request()
      .input("Id", sql.Int, requestId)
      .input("Username", sql.NVarChar(100), params.session.username)
      .input("FullName", sql.NVarChar(200), params.session.fullName)
      .input("UserRole", sql.NVarChar(100), params.session.role)
      .input("DeviceCode", sql.VarChar(64), identity.deviceCode)
      .input("ClientIP", sql.VarChar(64), identity.clientIp)
      .input("LanMac", sql.VarChar(32), identity.lanMac)
      .input("DeviceLabel", sql.NVarChar(255), label || null)
      .input("DeviceInfo", sql.NVarChar(500), fullDeviceInfo)
      .input("RequestReason", sql.NVarChar(500), reason || null)
      .query(`
        UPDATE dbo.App_NAS_AccessDevices
        SET Username = @Username,
            FullName = @FullName,
            UserRole = @UserRole,
            DeviceCode = @DeviceCode,
            ClientIP = @ClientIP,
            LanMac = @LanMac,
            DeviceLabel = @DeviceLabel,
            DeviceInfo = @DeviceInfo,
            RequestReason = @RequestReason,
            Status = 'PENDING',
            RequestedAt = GETDATE(),
            ReviewedBy = NULL,
            ReviewedAt = NULL,
            ReviewNote = NULL
        WHERE Id = @Id
      `);
  } else {
    const ins = await pool
      .request()
      .input("UserId", sql.Int, params.session.id)
      .input("Username", sql.NVarChar(100), params.session.username)
      .input("FullName", sql.NVarChar(200), params.session.fullName)
      .input("UserRole", sql.NVarChar(100), params.session.role)
      .input("DeviceTokenHash", sql.VarChar(128), identity.tokenHash)
      .input("DeviceCode", sql.VarChar(64), identity.deviceCode)
      .input("ClientIP", sql.VarChar(64), identity.clientIp)
      .input("LanMac", sql.VarChar(32), identity.lanMac)
      .input("DeviceLabel", sql.NVarChar(255), label || null)
      .input("DeviceInfo", sql.NVarChar(500), fullDeviceInfo)
      .input("RequestReason", sql.NVarChar(500), reason || null)
      .query(`
        INSERT INTO dbo.App_NAS_AccessDevices
          (UserId, Username, FullName, UserRole, DeviceTokenHash, DeviceCode, ClientIP, LanMac, DeviceLabel, DeviceInfo, RequestReason, StrictIpMatch, Status)
        OUTPUT INSERTED.Id
        VALUES
          (@UserId, @Username, @FullName, @UserRole, @DeviceTokenHash, @DeviceCode, @ClientIP, @LanMac, @DeviceLabel, @DeviceInfo, @RequestReason, 1, 'PENDING')
      `);
    requestId = ins.recordset[0].Id;
  }

  await writeNasAuditLog(pool, {
    actionType: "REQUEST_ACCESS",
    userId: params.session.id,
    username: params.session.username,
    fullName: params.session.fullName,
    userRole: params.session.role,
    deviceCode: identity.deviceCode,
    lanMac: identity.lanMac,
    clientIp: identity.clientIp,
    deviceInfo: fullDeviceInfo,
    details: `${label ? `[Máy: ${label}] ` : ""}${reason || "Gửi yêu cầu cấp quyền truy cập Ổ NAS"}`,
  });

  return { identity, requestId };
}

export async function adminReviewNasDevice(params: {
  adminSession: SessionPayload;
  deviceRecordId: number;
  decision: "APPROVED" | "REJECTED" | "REVOKED";
  strictIpMatch?: boolean;
  reviewNote?: string;
}): Promise<void> {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureNasAccessSchema(pool);

  const rowRes = await pool
    .request()
    .input("Id", sql.Int, params.deviceRecordId)
    .query("SELECT TOP 1 * FROM dbo.App_NAS_AccessDevices WHERE Id = @Id");

  const target = rowRes.recordset[0];
  if (!target) {
    throw new Error("Không tìm thấy yêu cầu thiết bị cần xử lý.");
  }

  const actorLabel = `${params.adminSession.fullName} (${params.adminSession.username})`;
  const note = String(params.reviewNote || "").trim().slice(0, 450);
  const strictIp =
    typeof params.strictIpMatch === "boolean"
      ? params.strictIpMatch
      : Boolean(target.StrictIpMatch);

  await pool
    .request()
    .input("Id", sql.Int, params.deviceRecordId)
    .input("Status", sql.VarChar(20), params.decision)
    .input("StrictIpMatch", sql.Bit, strictIp ? 1 : 0)
    .input("ReviewedBy", sql.NVarChar(150), actorLabel)
    .input("ReviewNote", sql.NVarChar(500), note || null)
    .query(`
      UPDATE dbo.App_NAS_AccessDevices
      SET Status = @Status,
          StrictIpMatch = @StrictIpMatch,
          ReviewedBy = @ReviewedBy,
          ReviewedAt = GETDATE(),
          ReviewNote = @ReviewNote
      WHERE Id = @Id
    `);

  const logAction =
    params.decision === "APPROVED"
      ? "ADMIN_ALLOW"
      : params.decision === "REJECTED"
        ? "ADMIN_REJECT"
        : "ADMIN_REVOKE";

  const modeDesc = strictIp ? "Khóa chặt IP + Máy (IP-MAC)" : "Khóa cứng theo Máy (cho phép IP động)";
  const detailText =
    params.decision === "APPROVED"
      ? `Admin cho phép truy cập (${modeDesc})${note ? ` — Ghi chú: ${note}` : ""}`
      : params.decision === "REJECTED"
        ? `Admin từ chối yêu cầu${note ? ` — Lý do: ${note}` : ""}`
        : `Admin thu hồi quyền truy cập${note ? ` — Lý do: ${note}` : ""}`;

  await writeNasAuditLog(pool, {
    actionType: logAction,
    userId: target.UserId,
    username: target.Username,
    fullName: target.FullName,
    userRole: target.UserRole,
    deviceCode: target.DeviceCode,
    lanMac: target.LanMac,
    clientIp: target.ClientIP,
    deviceInfo: target.DeviceInfo,
    actorAdmin: actorLabel,
    details: detailText,
  });
}

export async function getPendingNasRequestCount(): Promise<number> {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureNasAccessSchema(pool);
    const res = await pool
      .request()
      .query("SELECT COUNT(*) AS cnt FROM dbo.App_NAS_AccessDevices WHERE Status = 'PENDING'");
    return Number(res.recordset[0]?.cnt || 0);
  } catch {
    return 0;
  }
}

export function buildNasAccessDeniedResponse(
  access: NasAccessCheckResult,
  session: SessionPayload
): NextResponse {
  const res = NextResponse.json(
    {
      ok: false,
      accessDenied: true,
      accessStatus: access.status,
      reasonCode: access.reasonCode,
      message:
        access.message ||
        "Máy tính này chưa được cấp quyền truy cập Ổ NAS cho tài khoản của bạn.",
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
    { status: 403 }
  );
  return attachNasDeviceCookie(res, access.identity);
}

export async function getAdminNasAccessOverview() {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureNasAccessSchema(pool);

  const [devRes, logRes] = await Promise.all([
    pool.request().query(`
      SELECT TOP 300 *
      FROM dbo.App_NAS_AccessDevices
      ORDER BY
        CASE WHEN Status = 'PENDING' THEN 0 WHEN Status = 'APPROVED' THEN 1 ELSE 2 END ASC,
        RequestedAt DESC
    `),
    pool.request().query(`
      SELECT TOP 300 *
      FROM dbo.App_NAS_AccessLogs
      ORDER BY CreatedAt DESC
    `),
  ]);

  const devices = devRes.recordset.map((r: any) => ({
    id: r.Id as number,
    userId: r.UserId as number,
    username: String(r.Username || ""),
    fullName: String(r.FullName || ""),
    userRole: String(r.UserRole || ""),
    deviceCode: String(r.DeviceCode || ""),
    clientIp: String(r.ClientIP || ""),
    lanMac: r.LanMac ? String(r.LanMac) : null,
    deviceLabel: String(r.DeviceLabel || ""),
    deviceInfo: String(r.DeviceInfo || ""),
    requestReason: String(r.RequestReason || ""),
    strictIpMatch: Boolean(r.StrictIpMatch),
    status: String(r.Status || "PENDING") as NasDeviceStatus,
    requestedAt: r.RequestedAt ? formatDmyDateTime(r.RequestedAt) : "",
    reviewedBy: r.ReviewedBy ? String(r.ReviewedBy) : null,
    reviewedAt: r.ReviewedAt ? formatDmyDateTime(r.ReviewedAt) : null,
    reviewNote: r.ReviewNote ? String(r.ReviewNote) : null,
    lastAccessAt: r.LastAccessAt ? formatDmyDateTime(r.LastAccessAt) : null,
    lastAccessIp: r.LastAccessIP ? String(r.LastAccessIP) : null,
  }));

  const logs = logRes.recordset.map((l: any) => ({
    id: l.Id as number,
    actionType: String(l.ActionType || ""),
    userId: l.UserId as number,
    username: String(l.Username || ""),
    fullName: String(l.FullName || ""),
    userRole: String(l.UserRole || ""),
    deviceCode: String(l.DeviceCode || ""),
    lanMac: l.LanMac ? String(l.LanMac) : null,
    clientIp: String(l.ClientIP || ""),
    deviceInfo: String(l.DeviceInfo || ""),
    actorAdmin: l.ActorAdmin ? String(l.ActorAdmin) : null,
    details: String(l.Details || ""),
    createdAt: l.CreatedAt ? formatDmyDateTime(l.CreatedAt) : "",
  }));

  const pendingCount = devices.filter((d) => d.status === "PENDING").length;

  return {
    pendingCount,
    devices,
    logs,
  };
}

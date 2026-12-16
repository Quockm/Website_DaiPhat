import crypto from "crypto";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import {
  type BrowserDeviceIdentity,
  getDeviceHmacSecret,
} from "@/lib/device-identity";

export const PENDING_LOGIN_OTP_COOKIE = "pending_login_otp";
export const OTP_VALID_MINUTES = 10;
export const MAX_OTP_ATTEMPTS = 5;
export const RESEND_COOLDOWN_SECONDS = 60;

export type LoginDeviceStatus =
  | "NONE"
  | "PENDING"
  | "OTP_ISSUED"
  | "TRUSTED"
  | "REJECTED"
  | "REVOKED";

export interface AdminLoginSecuritySettings {
  loginOtpEnabled: boolean;
  adminDeviceLockEnabled: boolean;
  telegramEnabled: boolean;
  botToken: string;
  adminChatId: string;
  lastUpdateId: number;
  updatedBy: string | null;
  updatedAtDisplay: string | null;
}

export interface PendingLoginChallengePayload {
  requestId: number;
  userId: number;
  username: string;
  fullName: string;
  role: string;
  boPhan?: string;
  tokenHash: string;
  deviceCode: string;
  expMs: number;
}

export interface LoginDeviceRecordView {
  id: number;
  userId: number;
  username: string;
  fullName: string;
  userRole: string;
  boPhan: string | null;
  deviceCode: string;
  lanMac: string | null;
  clientIp: string;
  deviceInfo: string | null;
  status: Exclude<LoginDeviceStatus, "NONE">;
  otpExpiresAtDisplay: string | null;
  otpIsExpired: boolean;
  otpAttempts: number;
  requestedAtDisplay: string;
  reviewedBy: string | null;
  reviewedAtDisplay: string | null;
  reviewNote: string | null;
  trustedAtDisplay: string | null;
  lastLoginAtDisplay: string | null;
  lastLoginIp: string | null;
}

export interface LoginDeviceLogView {
  id: number;
  actionType: string;
  userId: number;
  username: string;
  fullName: string;
  userRole: string;
  deviceCode: string;
  lanMac: string | null;
  clientIp: string;
  deviceInfo: string | null;
  actorName: string | null;
  details: string | null;
  createdAtDisplay: string;
}

let loginSecuritySchemaReady = false;
let settingsCache: {
  checkedAt: number;
  data: AdminLoginSecuritySettings;
} | null = null;

// Cache nhanh 15s cho Proxy & requireAuth để không truy vấn SQL trên từng asset/request, xóa tức thì khi Admin Thu hồi
const trustedDeviceFastCache = new Map<
  string,
  { checkedAt: number; allowed: boolean }
>();

export function invalidateTrustedDeviceCache(userId?: number) {
  if (typeof userId === "number") {
    const prefix = `${userId}:`;
    for (const k of trustedDeviceFastCache.keys()) {
      if (k.startsWith(prefix)) {
        trustedDeviceFastCache.delete(k);
      }
    }
  } else {
    trustedDeviceFastCache.clear();
  }
}

export async function isSessionDeviceStillTrusted(
  userId: number,
  browserDeviceHash: string | null | undefined,
  sessionDeviceHash: string | null | undefined
): Promise<boolean> {
  const settings = await getAdminLoginSecuritySettings();
  if (!settings.loginOtpEnabled) {
    return true;
  }

  // Bắt buộc trình duyệt phải có cookie định danh máy hợp lệ và khớp với deviceHash lúc đăng nhập
  if (
    !browserDeviceHash ||
    !sessionDeviceHash ||
    browserDeviceHash !== sessionDeviceHash
  ) {
    return false;
  }

  const cacheKey = `${userId}:${browserDeviceHash}`;
  const now = Date.now();
  const hit = trustedDeviceFastCache.get(cacheKey);
  if (hit && now - hit.checkedAt < 15_000) {
    return hit.allowed;
  }

  try {
    const res = await checkTrustedLoginDevice({
      userId,
      deviceTokenHash: browserDeviceHash,
    });
    trustedDeviceFastCache.set(cacheKey, {
      checkedAt: now,
      allowed: res.trusted,
    });
    return res.trusted;
  } catch {
    // Nếu mạng SQL chập chờn 1 nhịp ngắn và máy đã từng xác thực trong cache trước đó thì giữ phiên
    return hit ? hit.allowed : true;
  }
}

function formatDmyTime(val?: Date | string | null): string | null {
  if (!val) return null;
  const dt = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(dt.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad(
    dt.getHours()
  )}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
}

export function invalidateLoginSecuritySettingsCache() {
  settingsCache = null;
}

export async function ensureLoginSecuritySchema(
  pool?: sql.ConnectionPool
): Promise<sql.ConnectionPool> {
  const db =
    pool || (await getDbConnection(process.env.SQL_DATABASE || "dp_system"));
  if (loginSecuritySchemaReady) return db;

  await db.request().query(`
    IF OBJECT_ID('dbo.App_Admin_Telegram_Settings', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_Admin_Telegram_Settings (
        Id INT PRIMARY KEY CHECK (Id = 1),
        LoginOtpEnabled BIT NOT NULL DEFAULT 1,
        AdminDeviceLockEnabled BIT NOT NULL DEFAULT 1,
        TelegramEnabled BIT NOT NULL DEFAULT 0,
        BotToken NVARCHAR(255) NOT NULL DEFAULT '',
        AdminChatId NVARCHAR(120) NOT NULL DEFAULT '',
        LastUpdateId BIGINT NOT NULL DEFAULT 0,
        UpdatedBy NVARCHAR(150) NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
      INSERT INTO dbo.App_Admin_Telegram_Settings (Id, LoginOtpEnabled, AdminDeviceLockEnabled, TelegramEnabled, BotToken, AdminChatId, LastUpdateId)
      VALUES (1, 1, 1, 0, '', '', 0);
    END;

    IF COL_LENGTH('dbo.App_Admin_Telegram_Settings', 'AdminDeviceLockEnabled') IS NULL
    BEGIN
      ALTER TABLE dbo.App_Admin_Telegram_Settings ADD AdminDeviceLockEnabled BIT NOT NULL DEFAULT 1;
    END;

    IF OBJECT_ID('dbo.App_Login_Devices', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_Login_Devices (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        UserId INT NOT NULL,
        Username NVARCHAR(100) NOT NULL,
        FullName NVARCHAR(200) NOT NULL,
        UserRole NVARCHAR(100) NOT NULL,
        BoPhan NVARCHAR(100) NULL,
        DeviceTokenHash VARCHAR(128) NOT NULL,
        DeviceCode VARCHAR(64) NOT NULL,
        LanMac VARCHAR(32) NULL,
        ClientIP VARCHAR(64) NOT NULL,
        DeviceInfo NVARCHAR(500) NULL,
        Status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
        OtpHash VARCHAR(128) NULL,
        OtpExpiresAt DATETIME NULL,
        OtpAttempts INT NOT NULL DEFAULT 0,
        LastTelegramNotifiedAt DATETIME NULL,
        TelegramMessageId BIGINT NULL,
        TelegramChatId NVARCHAR(120) NULL,
        RequestedAt DATETIME NOT NULL DEFAULT GETDATE(),
        ReviewedBy NVARCHAR(150) NULL,
        ReviewedAt DATETIME NULL,
        ReviewNote NVARCHAR(500) NULL,
        TrustedAt DATETIME NULL,
        LastLoginAt DATETIME NULL,
        LastLoginIP VARCHAR(64) NULL
      );
      CREATE UNIQUE INDEX UX_App_Login_Devices_User_Hash
        ON dbo.App_Login_Devices(UserId, DeviceTokenHash);
      CREATE INDEX IX_App_Login_Devices_Status
        ON dbo.App_Login_Devices(Status, RequestedAt DESC);
    END;

    IF OBJECT_ID('dbo.App_Login_DeviceLogs', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_Login_DeviceLogs (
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
        ActorName NVARCHAR(150) NULL,
        Details NVARCHAR(500) NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
      CREATE INDEX IX_App_Login_DeviceLogs_Created
        ON dbo.App_Login_DeviceLogs(CreatedAt DESC);
    END;
  `);

  loginSecuritySchemaReady = true;
  return db;
}

export async function getAdminLoginSecuritySettings(
  forceFresh = false
): Promise<AdminLoginSecuritySettings> {
  const now = Date.now();
  if (!forceFresh && settingsCache && now - settingsCache.checkedAt < 15_000) {
    return settingsCache.data;
  }

  const pool = await ensureLoginSecuritySchema();
  const res = await pool.request().query(`
    SELECT TOP 1
      LoginOtpEnabled,
      AdminDeviceLockEnabled,
      TelegramEnabled,
      BotToken,
      AdminChatId,
      LastUpdateId,
      UpdatedBy,
      UpdatedAt
    FROM dbo.App_Admin_Telegram_Settings
    WHERE Id = 1
  `);

  const row = res.recordset[0];
  const envForceOff = process.env.LOGIN_DEVICE_OTP_ENABLED?.trim() === "0";
  const envAdminLockOff = process.env.ADMIN_DEVICE_LOCK_ENABLED?.trim() === "0";

  const data: AdminLoginSecuritySettings = {
    loginOtpEnabled: envForceOff ? false : Boolean(row?.LoginOtpEnabled ?? true),
    adminDeviceLockEnabled: envAdminLockOff
      ? false
      : Boolean(row?.AdminDeviceLockEnabled ?? true),
    telegramEnabled: Boolean(row?.TelegramEnabled ?? false),
    botToken: String(row?.BotToken || "").trim(),
    adminChatId: String(row?.AdminChatId || "").trim(),
    lastUpdateId: Number(row?.LastUpdateId || 0),
    updatedBy: row?.UpdatedBy || null,
    updatedAtDisplay: formatDmyTime(row?.UpdatedAt),
  };

  settingsCache = { checkedAt: now, data };
  return data;
}

export async function saveAdminLoginSecuritySettings(params: {
  loginOtpEnabled: boolean;
  adminDeviceLockEnabled?: boolean;
  telegramEnabled: boolean;
  botToken?: string; // Nếu giữ nguyên "***" thì không ghi đè BotToken cũ
  adminChatId: string;
  actorName: string;
}): Promise<AdminLoginSecuritySettings> {
  const pool = await ensureLoginSecuritySchema();
  const current = await getAdminLoginSecuritySettings(true);

  let nextBotToken = current.botToken;
  if (typeof params.botToken === "string" && !params.botToken.includes("***")) {
    nextBotToken = params.botToken.trim();
  }

  const botChanged = nextBotToken !== current.botToken;
  const nextAdminLock =
    typeof params.adminDeviceLockEnabled === "boolean"
      ? params.adminDeviceLockEnabled
      : current.adminDeviceLockEnabled;

  await pool
    .request()
    .input("LoginOtpEnabled", sql.Bit, params.loginOtpEnabled ? 1 : 0)
    .input("AdminDeviceLockEnabled", sql.Bit, nextAdminLock ? 1 : 0)
    .input("TelegramEnabled", sql.Bit, params.telegramEnabled ? 1 : 0)
    .input("BotToken", sql.NVarChar(255), nextBotToken)
    .input("AdminChatId", sql.NVarChar(120), params.adminChatId.trim())
    .input(
      "LastUpdateId",
      sql.BigInt,
      botChanged ? 0 : current.lastUpdateId
    )
    .input("UpdatedBy", sql.NVarChar(150), params.actorName)
    .query(`
      UPDATE dbo.App_Admin_Telegram_Settings
      SET LoginOtpEnabled = @LoginOtpEnabled,
          AdminDeviceLockEnabled = @AdminDeviceLockEnabled,
          TelegramEnabled = @TelegramEnabled,
          BotToken = @BotToken,
          AdminChatId = @AdminChatId,
          LastUpdateId = @LastUpdateId,
          UpdatedBy = @UpdatedBy,
          UpdatedAt = GETDATE()
      WHERE Id = 1
    `);

  invalidateLoginSecuritySettingsCache();
  invalidateTrustedDeviceCache();
  return await getAdminLoginSecuritySettings(true);
}

export async function tryClaimAdminTelegramUpdateId(
  updateId: number
): Promise<boolean> {
  if (!Number.isFinite(updateId) || updateId <= 0) return true;
  const pool = await ensureLoginSecuritySchema();
  const res = await pool
    .request()
    .input("UpdateId", sql.BigInt, updateId)
    .query(`
      UPDATE dbo.App_Admin_Telegram_Settings
      SET LastUpdateId = @UpdateId
      WHERE Id = 1 AND ISNULL(LastUpdateId, 0) < @UpdateId;
      SELECT @@ROWCOUNT AS Claimed;
    `);
  if (settingsCache) {
    settingsCache.data.lastUpdateId = Math.max(
      settingsCache.data.lastUpdateId,
      updateId
    );
  }
  return Number(res.recordset?.[0]?.Claimed || 0) > 0;
}

export async function updateAdminTelegramLastUpdateId(
  lastUpdateId: number
): Promise<void> {
  const pool = await ensureLoginSecuritySchema();
  await pool
    .request()
    .input("LastUpdateId", sql.BigInt, lastUpdateId)
    .query(`
      UPDATE dbo.App_Admin_Telegram_Settings
      SET LastUpdateId = CASE WHEN @LastUpdateId > LastUpdateId THEN @LastUpdateId ELSE LastUpdateId END
      WHERE Id = 1
    `);
  if (settingsCache) {
    settingsCache.data.lastUpdateId = Math.max(
      settingsCache.data.lastUpdateId,
      lastUpdateId
    );
  }
}

/**
 * Băm mã OTP bằng Salt ngẫu nhiên 128-bit lưu kèm trong OtpHash (dạng "<saltHex>$<sha256Hex>").
 * Không phụ thuộc biến môi trường JWT_SECRET riêng của từng máy -> dù Admin duyệt OTP trên Local,
 * trên VPS hay qua Bot Telegram thì máy trạm nào nhập OTP đối chiếu với SQL Server cũng khớp 100%.
 */
function createSaltedOtpHash(requestId: number, otpCode: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const digest = crypto
    .createHash("sha256")
    .update(`v2:${salt}:login-otp:${requestId}:${otpCode.trim()}`)
    .digest("hex");
  return `${salt}$${digest}`;
}

function verifyOtpCodeAgainstStoredHash(
  requestId: number,
  otpCode: string,
  storedHash: string
): boolean {
  const cleanCode = otpCode.trim();
  const rawStored = String(storedHash || "").trim();
  if (!cleanCode || !rawStored) return false;

  if (rawStored.includes("$")) {
    const [salt, expectedHex] = rawStored.split("$");
    if (!salt || !expectedHex) return false;
    const candidateHex = crypto
      .createHash("sha256")
      .update(`v2:${salt}:login-otp:${requestId}:${cleanCode}`)
      .digest("hex");
    try {
      return (
        expectedHex.length === candidateHex.length &&
        crypto.timingSafeEqual(
          Buffer.from(expectedHex, "utf8"),
          Buffer.from(candidateHex, "utf8")
        )
      );
    } catch {
      return false;
    }
  }

  // Tương thích ngược với bản ghi HMAC cũ (nếu vừa tạo trước khi nâng cấp)
  const candidateSecrets = [
    getDeviceHmacSecret(),
    "daiphat-nas-device-binding-secret-2026",
  ];
  for (const sec of candidateSecrets) {
    const legacyHex = crypto
      .createHmac("sha256", sec)
      .update(`login-otp:${requestId}:${cleanCode}`)
      .digest("hex");
    try {
      if (
        rawStored.length === legacyHex.length &&
        crypto.timingSafeEqual(
          Buffer.from(rawStored, "utf8"),
          Buffer.from(legacyHex, "utf8")
        )
      ) {
        return true;
      }
    } catch {
      // ignore
    }
  }
  return false;
}

export function signPendingChallengeCookie(
  payload: PendingLoginChallengePayload
): string {
  const jsonB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getDeviceHmacSecret())
    .update(`pending-login:${jsonB64}`)
    .digest("hex")
    .slice(0, 32);
  return `${jsonB64}.${sig}`;
}

export function verifyPendingChallengeCookie(
  rawCookie?: string | null
): PendingLoginChallengePayload | null {
  if (!rawCookie || !rawCookie.includes(".")) return null;
  const [jsonB64, sig] = rawCookie.split(".");
  if (!jsonB64 || !sig || sig.length !== 32) return null;

  const expected = crypto
    .createHmac("sha256", getDeviceHmacSecret())
    .update(`pending-login:${jsonB64}`)
    .digest("hex")
    .slice(0, 32);

  try {
    const ok = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    if (!ok) return null;
    const parsed = JSON.parse(
      Buffer.from(jsonB64, "base64url").toString("utf8")
    ) as PendingLoginChallengePayload;
    if (
      !parsed ||
      !parsed.requestId ||
      !parsed.userId ||
      !parsed.tokenHash ||
      !parsed.expMs ||
      Date.now() > parsed.expMs
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function writeLoginDeviceLog(
  pool: sql.ConnectionPool,
  params: {
    actionType:
      | "REQUEST_OTP"
      | "RESEND_REQUEST"
      | "ADMIN_ISSUE_OTP"
      | "OTP_WRONG"
      | "OTP_VERIFIED_TRUSTED"
      | "ADMIN_REJECT"
      | "ADMIN_REVOKE"
      | "ADMIN_RESTORE_TRUST"
      | "ADMIN_AUTO_BIND"
      | "ADMIN_BLOCKED_FOREIGN"
      | "ADMIN_RESET_LOCK";
    userId: number;
    username: string;
    fullName: string;
    userRole: string;
    deviceCode: string;
    lanMac?: string | null;
    clientIp: string;
    deviceInfo?: string | null;
    actorName?: string | null;
    details?: string | null;
  }
): Promise<void> {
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
    .input("ActorName", sql.NVarChar(150), params.actorName || null)
    .input("Details", sql.NVarChar(500), params.details || null)
    .query(`
      INSERT INTO dbo.App_Login_DeviceLogs (
        ActionType, UserId, Username, FullName, UserRole,
        DeviceCode, LanMac, ClientIP, DeviceInfo, ActorName, Details
      )
      VALUES (
        @ActionType, @UserId, @Username, @FullName, @UserRole,
        @DeviceCode, @LanMac, @ClientIP, @DeviceInfo, @ActorName, @Details
      )
    `);
}

/**
 * Kiểm tra máy tính hiện tại đã được TRUSTED vĩnh viễn cho tài khoản này chưa
 * (Chỉ khóa theo DeviceTokenHash của máy, KHÔNG khóa theo IP)
 */
export async function checkTrustedLoginDevice(params: {
  userId: number;
  deviceTokenHash: string;
  clientIp?: string;
  markLogin?: boolean;
}): Promise<{
  guardEnabled: boolean;
  trusted: boolean;
  status: LoginDeviceStatus;
  recordId?: number;
}> {
  const settings = await getAdminLoginSecuritySettings();
  if (!settings.loginOtpEnabled) {
    return { guardEnabled: false, trusted: true, status: "TRUSTED" };
  }
  if (!params.deviceTokenHash) {
    return { guardEnabled: true, trusted: false, status: "NONE" };
  }

  const pool = await ensureLoginSecuritySchema();
  const res = await pool
    .request()
    .input("UserId", sql.Int, params.userId)
    .input("DeviceTokenHash", sql.VarChar(128), params.deviceTokenHash)
    .query(`
      SELECT TOP 1 Id, Status
      FROM dbo.App_Login_Devices
      WHERE UserId = @UserId AND DeviceTokenHash = @DeviceTokenHash
    `);

  const row = res.recordset[0];
  if (!row) {
    return { guardEnabled: true, trusted: false, status: "NONE" };
  }

  const status = String(row.Status || "PENDING") as LoginDeviceStatus;
  if (status === "TRUSTED") {
    if (params.markLogin) {
      await pool
        .request()
        .input("Id", sql.Int, row.Id)
        .input("LastLoginIP", sql.VarChar(64), params.clientIp || "127.0.0.1")
        .query(`
          UPDATE dbo.App_Login_Devices
          SET LastLoginAt = GETDATE(), LastLoginIP = @LastLoginIP
          WHERE Id = @Id
        `);
    }
    return {
      guardEnabled: true,
      trusted: true,
      status: "TRUSTED",
      recordId: Number(row.Id),
    };
  }

  return {
    guardEnabled: true,
    trusted: false,
    status,
    recordId: Number(row.Id),
  };
}

/**
 * Tạo hoặc làm mới yêu cầu xin cấp OTP khi nhân viên đăng nhập trên máy tính lạ / lần đầu
 */
export async function createOrRefreshLoginOtpRequest(params: {
  userId: number;
  username: string;
  fullName: string;
  userRole: string;
  boPhan?: string;
  identity: BrowserDeviceIdentity;
  forceResend?: boolean;
}): Promise<{
  requestId: number;
  status: "PENDING" | "OTP_ISSUED";
  shouldNotifyTelegram: boolean;
  cooldownRemainingSec: number;
}> {
  const pool = await ensureLoginSecuritySchema();
  const existingRes = await pool
    .request()
    .input("UserId", sql.Int, params.userId)
    .input("DeviceTokenHash", sql.VarChar(128), params.identity.tokenHash)
    .query(`
      SELECT TOP 1
        Id,
        Status,
        OtpExpiresAt,
        LastTelegramNotifiedAt,
        DATEDIFF(SECOND, LastTelegramNotifiedAt, GETDATE()) AS SecSinceLastNotify,
        CASE WHEN OtpExpiresAt IS NOT NULL AND OtpExpiresAt > GETDATE() THEN 1 ELSE 0 END AS OtpStillValid
      FROM dbo.App_Login_Devices
      WHERE UserId = @UserId AND DeviceTokenHash = @DeviceTokenHash
    `);

  const existing = existingRes.recordset[0];

  if (!existing) {
    const ins = await pool
      .request()
      .input("UserId", sql.Int, params.userId)
      .input("Username", sql.NVarChar(100), params.username)
      .input("FullName", sql.NVarChar(200), params.fullName)
      .input("UserRole", sql.NVarChar(100), params.userRole)
      .input("BoPhan", sql.NVarChar(100), params.boPhan || null)
      .input("DeviceTokenHash", sql.VarChar(128), params.identity.tokenHash)
      .input("DeviceCode", sql.VarChar(64), params.identity.deviceCode)
      .input("LanMac", sql.VarChar(32), params.identity.lanMac || null)
      .input("ClientIP", sql.VarChar(64), params.identity.clientIp)
      .input(
        "DeviceInfo",
        sql.NVarChar(500),
        params.identity.userAgentSummary
      )
      .query(`
        INSERT INTO dbo.App_Login_Devices (
          UserId, Username, FullName, UserRole, BoPhan,
          DeviceTokenHash, DeviceCode, LanMac, ClientIP, DeviceInfo,
          Status, RequestedAt, LastTelegramNotifiedAt
        )
        OUTPUT INSERTED.Id
        VALUES (
          @UserId, @Username, @FullName, @UserRole, @BoPhan,
          @DeviceTokenHash, @DeviceCode, @LanMac, @ClientIP, @DeviceInfo,
          'PENDING', GETDATE(), NULL
        )
      `);

    const requestId = Number(ins.recordset[0].Id);
    await writeLoginDeviceLog(pool, {
      actionType: "REQUEST_OTP",
      userId: params.userId,
      username: params.username,
      fullName: params.fullName,
      userRole: params.userRole,
      deviceCode: params.identity.deviceCode,
      lanMac: params.identity.lanMac,
      clientIp: params.identity.clientIp,
      deviceInfo: params.identity.userAgentSummary,
      details: "Đăng nhập lần đầu trên thiết bị mới — chờ Admin cấp OTP",
    });

    return {
      requestId,
      status: "PENDING",
      shouldNotifyTelegram: true,
      cooldownRemainingSec: 0,
    };
  }

  const requestId = Number(existing.Id);
  const secSinceLast =
    existing.LastTelegramNotifiedAt == null
      ? 999999
      : Number(existing.SecSinceLastNotify ?? 999999);

  // Nếu Admin vừa cấp OTP và mã vẫn còn hạn (và người dùng không bấm gửi lại yêu cầu mới), giữ nguyên OTP_ISSUED để nhân viên nhập mã luôn!
  if (
    !params.forceResend &&
    existing.Status === "OTP_ISSUED" &&
    Number(existing.OtpStillValid) === 1
  ) {
    return {
      requestId,
      status: "OTP_ISSUED",
      shouldNotifyTelegram: false,
      cooldownRemainingSec: Math.max(0, RESEND_COOLDOWN_SECONDS - secSinceLast),
    };
  }

  const canSendNotify = secSinceLast >= RESEND_COOLDOWN_SECONDS;
  if (params.forceResend && !canSendNotify) {
    return {
      requestId,
      status: existing.Status === "OTP_ISSUED" ? "OTP_ISSUED" : "PENDING",
      shouldNotifyTelegram: false,
      cooldownRemainingSec: Math.max(1, RESEND_COOLDOWN_SECONDS - secSinceLast),
    };
  }

  // Đặt lại về PENDING (chỉ tính thời gian LastTelegramNotifiedAt sau khi gửi Telegram thành công thật sự)
  await pool
    .request()
    .input("Id", sql.Int, requestId)
    .input("Username", sql.NVarChar(100), params.username)
    .input("FullName", sql.NVarChar(200), params.fullName)
    .input("UserRole", sql.NVarChar(100), params.userRole)
    .input("BoPhan", sql.NVarChar(100), params.boPhan || null)
    .input("DeviceCode", sql.VarChar(64), params.identity.deviceCode)
    .input("LanMac", sql.VarChar(32), params.identity.lanMac || null)
    .input("ClientIP", sql.VarChar(64), params.identity.clientIp)
    .input("DeviceInfo", sql.NVarChar(500), params.identity.userAgentSummary)
    .query(`
      UPDATE dbo.App_Login_Devices
      SET Username = @Username,
          FullName = @FullName,
          UserRole = @UserRole,
          BoPhan = @BoPhan,
          DeviceCode = @DeviceCode,
          LanMac = COALESCE(@LanMac, LanMac),
          ClientIP = @ClientIP,
          DeviceInfo = @DeviceInfo,
          Status = 'PENDING',
          OtpHash = NULL,
          OtpExpiresAt = NULL,
          OtpAttempts = 0,
          RequestedAt = GETDATE()
      WHERE Id = @Id
    `);

  if (canSendNotify) {
    await writeLoginDeviceLog(pool, {
      actionType: params.forceResend ? "RESEND_REQUEST" : "REQUEST_OTP",
      userId: params.userId,
      username: params.username,
      fullName: params.fullName,
      userRole: params.userRole,
      deviceCode: params.identity.deviceCode,
      lanMac: params.identity.lanMac,
      clientIp: params.identity.clientIp,
      deviceInfo: params.identity.userAgentSummary,
      details: params.forceResend
        ? "Nhân viên gửi lại yêu cầu xin cấp OTP"
        : "Yêu cầu cấp OTP cho thiết bị chưa tin cậy",
    });
  }

  return {
    requestId,
    status: "PENDING",
    shouldNotifyTelegram: canSendNotify,
    cooldownRemainingSec: canSendNotify
      ? 0
      : Math.max(1, RESEND_COOLDOWN_SECONDS - secSinceLast),
  };
}

export async function saveRequestTelegramMessageRef(params: {
  requestId: number;
  chatId: string;
  messageId: number;
}): Promise<void> {
  const pool = await ensureLoginSecuritySchema();
  await pool
    .request()
    .input("Id", sql.Int, params.requestId)
    .input("TelegramChatId", sql.NVarChar(120), params.chatId)
    .input("TelegramMessageId", sql.BigInt, params.messageId)
    .query(`
      UPDATE dbo.App_Login_Devices
      SET TelegramChatId = @TelegramChatId,
          TelegramMessageId = @TelegramMessageId,
          LastTelegramNotifiedAt = GETDATE()
      WHERE Id = @Id
    `);
}

/**
 * Admin xác nhận yêu cầu -> Sinh mã OTP 6 chữ số có hiệu lực 10 phút để Admin gửi cho nhân viên
 */
export async function adminApproveAndIssueOtp(params: {
  requestId: number;
  actorName: string;
  note?: string;
}): Promise<{
  success: boolean;
  error?: string;
  otpCode?: string;
  expiresInMinutes?: number;
  device?: {
    id: number;
    userId: number;
    username: string;
    fullName: string;
    userRole: string;
    deviceCode: string;
    lanMac: string | null;
    clientIp: string;
    deviceInfo: string | null;
    telegramChatId: string | null;
    telegramMessageId: number | null;
  };
}> {
  const pool = await ensureLoginSecuritySchema();
  const res = await pool
    .request()
    .input("Id", sql.Int, params.requestId)
    .query(`
      SELECT TOP 1 *
      FROM dbo.App_Login_Devices
      WHERE Id = @Id
    `);

  const row = res.recordset[0];
  if (!row) {
    return { success: false, error: "Không tìm thấy yêu cầu thiết bị này." };
  }

  const otpCode = String(crypto.randomInt(100000, 1000000));
  const otpHash = createSaltedOtpHash(params.requestId, otpCode);

  await pool
    .request()
    .input("Id", sql.Int, params.requestId)
    .input("OtpHash", sql.VarChar(128), otpHash)
    .input("ValidMin", sql.Int, OTP_VALID_MINUTES)
    .input("ReviewedBy", sql.NVarChar(150), params.actorName)
    .input(
      "ReviewNote",
      sql.NVarChar(500),
      params.note || `Đã duyệt và tạo mã OTP (${OTP_VALID_MINUTES} phút)`
    )
    .query(`
      UPDATE dbo.App_Login_Devices
      SET Status = 'OTP_ISSUED',
          OtpHash = @OtpHash,
          OtpExpiresAt = DATEADD(MINUTE, @ValidMin, GETDATE()),
          OtpAttempts = 0,
          ReviewedBy = @ReviewedBy,
          ReviewedAt = GETDATE(),
          ReviewNote = @ReviewNote
      WHERE Id = @Id
    `);

  await writeLoginDeviceLog(pool, {
    actionType: "ADMIN_ISSUE_OTP",
    userId: Number(row.UserId),
    username: row.Username,
    fullName: row.FullName,
    userRole: row.UserRole,
    deviceCode: row.DeviceCode,
    lanMac: row.LanMac,
    clientIp: row.ClientIP,
    deviceInfo: row.DeviceInfo,
    actorName: params.actorName,
    details: `Admin đã duyệt và cấp mã OTP 6 số (hiệu lực ${OTP_VALID_MINUTES} phút)`,
  });

  return {
    success: true,
    otpCode,
    expiresInMinutes: OTP_VALID_MINUTES,
    device: {
      id: Number(row.Id),
      userId: Number(row.UserId),
      username: row.Username,
      fullName: row.FullName,
      userRole: row.UserRole,
      deviceCode: row.DeviceCode,
      lanMac: row.LanMac || null,
      clientIp: row.ClientIP,
      deviceInfo: row.DeviceInfo || null,
      telegramChatId: row.TelegramChatId || null,
      telegramMessageId: row.TelegramMessageId
        ? Number(row.TelegramMessageId)
        : null,
    },
  };
}

/**
 * Nhân viên nhập mã OTP 6 số Admin gửi -> Nếu khớp thì khóa vĩnh viễn máy đó ở trạng thái TRUSTED
 */
export async function verifyStaffDeviceOtp(params: {
  requestId: number;
  userId: number;
  deviceTokenHash: string;
  otpCodeInput: string;
  clientIp: string;
}): Promise<{
  success: boolean;
  error?: string;
  remainingAttempts?: number;
}> {
  const cleanOtp = String(params.otpCodeInput || "").replace(/\D/g, "");
  if (cleanOtp.length !== 6) {
    return {
      success: false,
      error: "Mã OTP phải gồm đúng 6 chữ số.",
    };
  }

  const pool = await ensureLoginSecuritySchema();
  const res = await pool
    .request()
    .input("Id", sql.Int, params.requestId)
    .input("UserId", sql.Int, params.userId)
    .input("DeviceTokenHash", sql.VarChar(128), params.deviceTokenHash)
    .query(`
      SELECT TOP 1 *,
        CASE WHEN OtpExpiresAt IS NOT NULL AND OtpExpiresAt > GETDATE() THEN 1 ELSE 0 END AS IsNotExpired
      FROM dbo.App_Login_Devices
      WHERE Id = @Id AND UserId = @UserId AND DeviceTokenHash = @DeviceTokenHash
    `);

  const row = res.recordset[0];
  if (!row) {
    return {
      success: false,
      error: "Yêu cầu xác thực thiết bị không hợp lệ. Vui lòng đăng nhập lại.",
    };
  }

  if (row.Status === "REJECTED" || row.Status === "REVOKED") {
    return {
      success: false,
      error: "Thiết bị này đã bị Admin từ chối hoặc thu hồi quyền truy cập.",
    };
  }

  if (row.Status !== "OTP_ISSUED" || !row.OtpHash) {
    return {
      success: false,
      error:
        "Admin chưa cấp mã OTP cho yêu cầu này. Vui lòng chờ Admin bấm Xác nhận trước.",
    };
  }

  if (Number(row.IsNotExpired) !== 1) {
    return {
      success: false,
      error:
        "Mã OTP đã hết hạn (quá 10 phút). Vui lòng bấm 'Gửi lại yêu cầu' để xin mã mới từ Admin.",
    };
  }

  const attempts = Number(row.OtpAttempts || 0);
  if (attempts >= MAX_OTP_ATTEMPTS) {
    return {
      success: false,
      error: `Bạn đã nhập sai OTP quá ${MAX_OTP_ATTEMPTS} lần. Vui lòng bấm 'Gửi lại yêu cầu' để Admin cấp mã mới.`,
    };
  }

  const expectedHash = String(row.OtpHash);
  const matched = verifyOtpCodeAgainstStoredHash(
    params.requestId,
    cleanOtp,
    expectedHash
  );

  if (!matched) {
    const nextAttempts = attempts + 1;
    await pool
      .request()
      .input("Id", sql.Int, params.requestId)
      .input("OtpAttempts", sql.Int, nextAttempts)
      .query(`
        UPDATE dbo.App_Login_Devices
        SET OtpAttempts = @OtpAttempts
        WHERE Id = @Id
      `);

    await writeLoginDeviceLog(pool, {
      actionType: "OTP_WRONG",
      userId: Number(row.UserId),
      username: row.Username,
      fullName: row.FullName,
      userRole: row.UserRole,
      deviceCode: row.DeviceCode,
      lanMac: row.LanMac,
      clientIp: params.clientIp,
      deviceInfo: row.DeviceInfo,
      details: `Nhập sai OTP (${nextAttempts}/${MAX_OTP_ATTEMPTS})`,
    });

    const left = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
    return {
      success: false,
      remainingAttempts: left,
      error:
        left > 0
          ? `Mã OTP không chính xác! Bạn còn ${left} lần thử.`
          : `Bạn đã nhập sai quá ${MAX_OTP_ATTEMPTS} lần. Vui lòng xin cấp mã OTP mới.`,
    };
  }

  // Khớp OTP -> Lưu TRUSTED vĩnh viễn cho máy tính này đến khi Admin thu hồi!
  await pool
    .request()
    .input("Id", sql.Int, params.requestId)
    .input("ClientIP", sql.VarChar(64), params.clientIp)
    .query(`
      UPDATE dbo.App_Login_Devices
      SET Status = 'TRUSTED',
          OtpHash = NULL,
          OtpExpiresAt = NULL,
          OtpAttempts = 0,
          TrustedAt = COALESCE(TrustedAt, GETDATE()),
          LastLoginAt = GETDATE(),
          LastLoginIP = @ClientIP
      WHERE Id = @Id
    `);

  await writeLoginDeviceLog(pool, {
    actionType: "OTP_VERIFIED_TRUSTED",
    userId: Number(row.UserId),
    username: row.Username,
    fullName: row.FullName,
    userRole: row.UserRole,
    deviceCode: row.DeviceCode,
    lanMac: row.LanMac,
    clientIp: params.clientIp,
    deviceInfo: row.DeviceInfo,
    details:
      "Xác thực OTP thành công — Thiết bị được cấp quyền tin cậy vĩnh viễn",
  });

  invalidateTrustedDeviceCache(Number(row.UserId));
  return { success: true };
}

/**
 * Admin Từ chối / Thu hồi / Khôi phục quyền truy cập thiết bị
 */
export async function adminUpdateLoginDeviceDecision(params: {
  deviceId: number;
  action: "REJECT" | "REVOKE" | "RESTORE_TRUST" | "DELETE";
  actorName: string;
  note?: string;
}): Promise<{
  success: boolean;
  error?: string;
  userId?: number;
  device?: {
    id: number;
    userId: number;
    username: string;
    fullName: string;
    userRole: string;
    deviceCode: string;
    telegramChatId: string | null;
    telegramMessageId: number | null;
  };
}> {
  const pool = await ensureLoginSecuritySchema();
  const res = await pool
    .request()
    .input("Id", sql.Int, params.deviceId)
    .query(`SELECT TOP 1 * FROM dbo.App_Login_Devices WHERE Id = @Id`);

  const row = res.recordset[0];
  if (!row) {
    return { success: false, error: "Không tìm thấy bản ghi thiết bị." };
  }

  const userId = Number(row.UserId);

  if (params.action === "DELETE") {
    await pool
      .request()
      .input("Id", sql.Int, params.deviceId)
      .query(`DELETE FROM dbo.App_Login_Devices WHERE Id = @Id`);

    await writeLoginDeviceLog(pool, {
      actionType: "ADMIN_REVOKE",
      userId,
      username: row.Username,
      fullName: row.FullName,
      userRole: row.UserRole,
      deviceCode: row.DeviceCode,
      lanMac: row.LanMac,
      clientIp: row.ClientIP,
      deviceInfo: row.DeviceInfo,
      actorName: params.actorName,
      details: "Admin đã xóa thiết bị khỏi danh sách (yêu cầu OTP lại từ đầu)",
    });

    invalidateTrustedDeviceCache(userId);
    return { success: true, userId };
  }

  const nextStatus =
    params.action === "REJECT"
      ? "REJECTED"
      : params.action === "REVOKE"
      ? "REVOKED"
      : "TRUSTED";

  const defaultNote =
    params.action === "REJECT"
      ? "Admin từ chối cấp OTP cho thiết bị này"
      : params.action === "REVOKE"
      ? "Admin đã thu hồi quyền truy cập của thiết bị"
      : "Admin khôi phục tin cậy vĩnh viễn cho thiết bị";

  await pool
    .request()
    .input("Id", sql.Int, params.deviceId)
    .input("Status", sql.VarChar(20), nextStatus)
    .input("ReviewedBy", sql.NVarChar(150), params.actorName)
    .input("ReviewNote", sql.NVarChar(500), params.note?.trim() || defaultNote)
    .query(`
      UPDATE dbo.App_Login_Devices
      SET Status = @Status,
          OtpHash = NULL,
          OtpExpiresAt = NULL,
          OtpAttempts = 0,
          ReviewedBy = @ReviewedBy,
          ReviewedAt = GETDATE(),
          ReviewNote = @ReviewNote,
          TrustedAt = CASE WHEN @Status = 'TRUSTED' THEN COALESCE(TrustedAt, GETDATE()) ELSE TrustedAt END
      WHERE Id = @Id
    `);

  await writeLoginDeviceLog(pool, {
    actionType:
      params.action === "REJECT"
        ? "ADMIN_REJECT"
        : params.action === "REVOKE"
        ? "ADMIN_REVOKE"
        : "ADMIN_RESTORE_TRUST",
    userId,
    username: row.Username,
    fullName: row.FullName,
    userRole: row.UserRole,
    deviceCode: row.DeviceCode,
    lanMac: row.LanMac,
    clientIp: row.ClientIP,
    deviceInfo: row.DeviceInfo,
    actorName: params.actorName,
    details: params.note?.trim() || defaultNote,
  });

  invalidateTrustedDeviceCache(userId);
  return {
    success: true,
    userId,
    device: {
      id: Number(row.Id),
      userId,
      username: row.Username,
      fullName: row.FullName,
      userRole: row.UserRole,
      deviceCode: row.DeviceCode,
      telegramChatId: row.TelegramChatId || null,
      telegramMessageId: row.TelegramMessageId
        ? Number(row.TelegramMessageId)
        : null,
    },
  };
}

export async function getChallengeLiveStatus(params: {
  requestId: number;
  userId: number;
  deviceTokenHash: string;
}): Promise<{
  found: boolean;
  status: LoginDeviceStatus;
  otpValid: boolean;
  otpExpiresAtDisplay: string | null;
  reviewedBy: string | null;
  reviewNote: string | null;
  cooldownRemainingSec: number;
}> {
  const pool = await ensureLoginSecuritySchema();
  const res = await pool
    .request()
    .input("Id", sql.Int, params.requestId)
    .input("UserId", sql.Int, params.userId)
    .input("DeviceTokenHash", sql.VarChar(128), params.deviceTokenHash)
    .query(`
      SELECT TOP 1
        Status,
        OtpExpiresAt,
        ReviewedBy,
        ReviewNote,
        LastTelegramNotifiedAt,
        DATEDIFF(SECOND, LastTelegramNotifiedAt, GETDATE()) AS SecSinceNotify,
        CASE WHEN OtpExpiresAt IS NOT NULL AND OtpExpiresAt > GETDATE() THEN 1 ELSE 0 END AS OtpValid
      FROM dbo.App_Login_Devices
      WHERE Id = @Id AND UserId = @UserId AND DeviceTokenHash = @DeviceTokenHash
    `);

  const row = res.recordset[0];
  if (!row) {
    return {
      found: false,
      status: "NONE",
      otpValid: false,
      otpExpiresAtDisplay: null,
      reviewedBy: null,
      reviewNote: null,
      cooldownRemainingSec: 0,
    };
  }

  const secSince =
    row.LastTelegramNotifiedAt == null ? 999999 : Number(row.SecSinceNotify ?? 999999);

  return {
    found: true,
    status: String(row.Status) as LoginDeviceStatus,
    otpValid: Number(row.OtpValid) === 1,
    otpExpiresAtDisplay: formatDmyTime(row.OtpExpiresAt),
    reviewedBy: row.ReviewedBy || null,
    reviewNote: row.ReviewNote || null,
    cooldownRemainingSec: Math.max(0, RESEND_COOLDOWN_SECONDS - secSince),
  };
}

export async function getAdminLoginDevicesOverview(): Promise<{
  settings: AdminLoginSecuritySettings & { botTokenMasked: string; hasBotToken: boolean };
  devices: LoginDeviceRecordView[];
  logs: LoginDeviceLogView[];
}> {
  const pool = await ensureLoginSecuritySchema();
  const settings = await getAdminLoginSecuritySettings(true);

  const [devRes, logRes] = await Promise.all([
    pool.request().query(`
      SELECT
        Id, UserId, Username, FullName, UserRole, BoPhan,
        DeviceCode, LanMac, ClientIP, DeviceInfo, Status,
        OtpExpiresAt, OtpAttempts,
        RequestedAt, ReviewedBy, ReviewedAt, ReviewNote,
        TrustedAt, LastLoginAt, LastLoginIP,
        CASE WHEN OtpExpiresAt IS NOT NULL AND OtpExpiresAt <= GETDATE() THEN 1 ELSE 0 END AS OtpIsExpired
      FROM dbo.App_Login_Devices
      ORDER BY
        CASE Status
          WHEN 'PENDING' THEN 0
          WHEN 'OTP_ISSUED' THEN 1
          WHEN 'TRUSTED' THEN 2
          ELSE 3
        END ASC,
        RequestedAt DESC
    `),
    pool.request().query(`
      SELECT TOP 120
        Id, ActionType, UserId, Username, FullName, UserRole,
        DeviceCode, LanMac, ClientIP, DeviceInfo, ActorName, Details, CreatedAt
      FROM dbo.App_Login_DeviceLogs
      ORDER BY Id DESC
    `),
  ]);

  const rawToken = settings.botToken;
  const botTokenMasked =
    rawToken.length > 12
      ? `${rawToken.slice(0, 8)}***${rawToken.slice(-4)}`
      : rawToken
      ? "***"
      : "";

  const devices: LoginDeviceRecordView[] = devRes.recordset.map((r: any) => ({
    id: Number(r.Id),
    userId: Number(r.UserId),
    username: r.Username,
    fullName: r.FullName,
    userRole: r.UserRole,
    boPhan: r.BoPhan || null,
    deviceCode: r.DeviceCode,
    lanMac: r.LanMac || null,
    clientIp: r.ClientIP,
    deviceInfo: r.DeviceInfo || null,
    status: r.Status,
    otpExpiresAtDisplay: formatDmyTime(r.OtpExpiresAt),
    otpIsExpired: Number(r.OtpIsExpired) === 1,
    otpAttempts: Number(r.OtpAttempts || 0),
    requestedAtDisplay: formatDmyTime(r.RequestedAt) || "",
    reviewedBy: r.ReviewedBy || null,
    reviewedAtDisplay: formatDmyTime(r.ReviewedAt),
    reviewNote: r.ReviewNote || null,
    trustedAtDisplay: formatDmyTime(r.TrustedAt),
    lastLoginAtDisplay: formatDmyTime(r.LastLoginAt),
    lastLoginIp: r.LastLoginIP || null,
  }));

  const logs: LoginDeviceLogView[] = logRes.recordset.map((l: any) => ({
    id: Number(l.Id),
    actionType: l.ActionType,
    userId: Number(l.UserId),
    username: l.Username,
    fullName: l.FullName,
    userRole: l.UserRole,
    deviceCode: l.DeviceCode,
    lanMac: l.LanMac || null,
    clientIp: l.ClientIP,
    deviceInfo: l.DeviceInfo || null,
    actorName: l.ActorName || null,
    details: l.Details || null,
    createdAtDisplay: formatDmyTime(l.CreatedAt) || "",
  }));

  return {
    settings: {
      ...settings,
      botToken: "",
      botTokenMasked,
      hasBotToken: Boolean(rawToken),
    },
    devices,
    logs,
  };
}

// ============================================================================
// Khóa cứng thiết bị Admin duy nhất (Admin Device Lock)
// ============================================================================

async function upsertTrustedAdminDeviceRow(
  pool: sql.ConnectionPool,
  params: {
    userId: number;
    username: string;
    fullName: string;
    boPhan?: string;
    identity: BrowserDeviceIdentity;
    reviewedBy: string;
    reviewNote: string;
  }
): Promise<void> {
  await pool
    .request()
    .input("UserId", sql.Int, params.userId)
    .input("Username", sql.NVarChar(100), params.username)
    .input("FullName", sql.NVarChar(200), params.fullName)
    .input("UserRole", sql.NVarChar(100), "Admin")
    .input("BoPhan", sql.NVarChar(100), params.boPhan || "Ban Giám đốc")
    .input("DeviceTokenHash", sql.VarChar(128), params.identity.tokenHash)
    .input("DeviceCode", sql.VarChar(64), params.identity.deviceCode)
    .input("LanMac", sql.VarChar(32), params.identity.lanMac || null)
    .input("ClientIP", sql.VarChar(64), params.identity.clientIp)
    .input("DeviceInfo", sql.NVarChar(500), params.identity.userAgentSummary)
    .input("ReviewedBy", sql.NVarChar(150), params.reviewedBy)
    .input("ReviewNote", sql.NVarChar(500), params.reviewNote)
    .query(`
      IF EXISTS (
        SELECT 1 FROM dbo.App_Login_Devices
        WHERE UserId = @UserId AND DeviceTokenHash = @DeviceTokenHash
      )
      BEGIN
        UPDATE dbo.App_Login_Devices
        SET Username = @Username,
            FullName = @FullName,
            UserRole = @UserRole,
            BoPhan = @BoPhan,
            DeviceCode = @DeviceCode,
            LanMac = COALESCE(@LanMac, LanMac),
            ClientIP = @ClientIP,
            DeviceInfo = @DeviceInfo,
            Status = 'TRUSTED',
            OtpHash = NULL,
            OtpExpiresAt = NULL,
            OtpAttempts = 0,
            ReviewedBy = @ReviewedBy,
            ReviewedAt = GETDATE(),
            ReviewNote = @ReviewNote,
            TrustedAt = COALESCE(TrustedAt, GETDATE()),
            LastLoginAt = GETDATE(),
            LastLoginIP = @ClientIP
        WHERE UserId = @UserId AND DeviceTokenHash = @DeviceTokenHash;
      END
      ELSE
      BEGIN
        INSERT INTO dbo.App_Login_Devices (
          UserId, Username, FullName, UserRole, BoPhan,
          DeviceTokenHash, DeviceCode, LanMac, ClientIP, DeviceInfo,
          Status, ReviewedBy, ReviewedAt, ReviewNote, TrustedAt, LastLoginAt, LastLoginIP
        )
        VALUES (
          @UserId, @Username, @FullName, @UserRole, @BoPhan,
          @DeviceTokenHash, @DeviceCode, @LanMac, @ClientIP, @DeviceInfo,
          'TRUSTED', @ReviewedBy, GETDATE(), @ReviewNote, GETDATE(), GETDATE(), @ClientIP
        );
      END
    `);
}

export async function isAdminSessionDeviceTrusted(
  userId: number,
  browserDeviceHash: string | null | undefined,
  sessionDeviceHash: string | null | undefined
): Promise<boolean> {
  const settings = await getAdminLoginSecuritySettings();
  if (!settings.adminDeviceLockEnabled) {
    return true;
  }

  if (
    !browserDeviceHash ||
    !sessionDeviceHash ||
    browserDeviceHash !== sessionDeviceHash
  ) {
    return false;
  }

  const cacheKey = `admin:${userId}:${browserDeviceHash}`;
  const now = Date.now();
  const hit = trustedDeviceFastCache.get(cacheKey);
  if (hit && now - hit.checkedAt < 15_000) {
    return hit.allowed;
  }

  try {
    const pool = await ensureLoginSecuritySchema();
    const res = await pool
      .request()
      .input("UserId", sql.Int, userId)
      .input("DeviceTokenHash", sql.VarChar(128), browserDeviceHash)
      .query(`
        SELECT TOP 1 Id
        FROM dbo.App_Login_Devices
        WHERE UserId = @UserId
          AND DeviceTokenHash = @DeviceTokenHash
          AND Status = 'TRUSTED'
      `);

    const allowed = res.recordset.length > 0;
    trustedDeviceFastCache.set(cacheKey, { checkedAt: now, allowed });
    return allowed;
  } catch {
    return hit ? hit.allowed : true;
  }
}

export async function checkOrAutoBindAdminDevice(params: {
  userId: number;
  username: string;
  fullName: string;
  boPhan?: string;
  identity: BrowserDeviceIdentity;
}): Promise<{ allowed: boolean; autoBound: boolean; lockEnabled: boolean }> {
  const settings = await getAdminLoginSecuritySettings();
  if (!settings.adminDeviceLockEnabled) {
    return { allowed: true, autoBound: false, lockEnabled: false };
  }

  const pool = await ensureLoginSecuritySchema();
  const res = await pool
    .request()
    .input("UserId", sql.Int, params.userId)
    .query(`
      SELECT Id, DeviceTokenHash
      FROM dbo.App_Login_Devices
      WHERE UserId = @UserId AND Status = 'TRUSTED'
    `);

  const trustedRows = res.recordset as Array<{
    Id: number;
    DeviceTokenHash: string;
  }>;

  if (trustedRows.length === 0) {
    await upsertTrustedAdminDeviceRow(pool, {
      userId: params.userId,
      username: params.username,
      fullName: params.fullName,
      boPhan: params.boPhan,
      identity: params.identity,
      reviewedBy: "Auto-bind Máy Admin",
      reviewNote: "Tự động khóa cứng máy Admin duy nhất",
    });

    await writeLoginDeviceLog(pool, {
      actionType: "ADMIN_AUTO_BIND",
      userId: params.userId,
      username: params.username,
      fullName: params.fullName,
      userRole: "Admin",
      deviceCode: params.identity.deviceCode,
      lanMac: params.identity.lanMac,
      clientIp: params.identity.clientIp,
      deviceInfo: params.identity.userAgentSummary,
      actorName: "Auto-bind Máy Admin",
      details: "Tự động đăng ký và khóa cứng máy tính Admin duy nhất",
    });

    invalidateTrustedDeviceCache();
    return { allowed: true, autoBound: true, lockEnabled: true };
  }

  const matched = trustedRows.find(
    (r) => r.DeviceTokenHash === params.identity.tokenHash
  );
  if (matched) {
    await pool
      .request()
      .input("Id", sql.Int, matched.Id)
      .input("LastLoginIP", sql.VarChar(64), params.identity.clientIp)
      .input("DeviceInfo", sql.NVarChar(500), params.identity.userAgentSummary)
      .query(`
        UPDATE dbo.App_Login_Devices
        SET LastLoginAt = GETDATE(),
            LastLoginIP = @LastLoginIP,
            DeviceInfo = COALESCE(@DeviceInfo, DeviceInfo)
        WHERE Id = @Id
      `);
    return { allowed: true, autoBound: false, lockEnabled: true };
  }

  await writeLoginDeviceLog(pool, {
    actionType: "ADMIN_BLOCKED_FOREIGN",
    userId: params.userId,
    username: params.username,
    fullName: params.fullName,
    userRole: "Admin",
    deviceCode: params.identity.deviceCode,
    lanMac: params.identity.lanMac,
    clientIp: params.identity.clientIp,
    deviceInfo: params.identity.userAgentSummary,
    details: "Chặn đăng nhập Admin từ thiết bị lạ",
  });

  return { allowed: false, autoBound: false, lockEnabled: true };
}

export async function bindCurrentMachineAsSoleAdminDevice(params: {
  userId: number;
  username: string;
  fullName: string;
  boPhan?: string;
  identity: BrowserDeviceIdentity;
  actorName: string;
}): Promise<void> {
  const pool = await ensureLoginSecuritySchema();

  await pool
    .request()
    .input("UserId", sql.Int, params.userId)
    .input("DeviceTokenHash", sql.VarChar(128), params.identity.tokenHash)
    .input("ActorName", sql.NVarChar(150), params.actorName)
    .query(`
      UPDATE dbo.App_Login_Devices
      SET Status = 'REVOKED',
          ReviewedBy = @ActorName,
          ReviewedAt = GETDATE(),
          ReviewNote = N'Thu hồi để chuyển khóa cứng sang máy Admin hiện tại'
      WHERE UserId = @UserId
        AND Status = 'TRUSTED'
        AND DeviceTokenHash <> @DeviceTokenHash
    `);

  await upsertTrustedAdminDeviceRow(pool, {
    userId: params.userId,
    username: params.username,
    fullName: params.fullName,
    boPhan: params.boPhan,
    identity: params.identity,
    reviewedBy: params.actorName,
    reviewNote: "Khóa máy hiện tại làm máy Admin duy nhất",
  });

  await writeLoginDeviceLog(pool, {
    actionType: "ADMIN_AUTO_BIND",
    userId: params.userId,
    username: params.username,
    fullName: params.fullName,
    userRole: "Admin",
    deviceCode: params.identity.deviceCode,
    lanMac: params.identity.lanMac,
    clientIp: params.identity.clientIp,
    deviceInfo: params.identity.userAgentSummary,
    actorName: params.actorName,
    details: "Khóa thủ công máy hiện tại làm máy Admin duy nhất",
  });

  invalidateTrustedDeviceCache();
}

export async function resetAdminTrustedDevices(
  actorName: string
): Promise<number> {
  const pool = await ensureLoginSecuritySchema();
  const toRevoke = await pool.request().query(`
    SELECT Id, UserId, Username, FullName, UserRole, DeviceCode, LanMac, ClientIP, DeviceInfo
    FROM dbo.App_Login_Devices
    WHERE UserId IN (SELECT ID FROM App_Users WHERE Role = N'Admin')
      AND Status = 'TRUSTED'
  `);

  const rows = toRevoke.recordset;
  if (rows.length > 0) {
    await pool
      .request()
      .input("ActorName", sql.NVarChar(150), actorName)
      .query(`
        UPDATE dbo.App_Login_Devices
        SET Status = 'REVOKED',
            ReviewedBy = @ActorName,
            ReviewedAt = GETDATE(),
            ReviewNote = N'Mở khóa thiết bị Admin qua Telegram để đăng ký máy mới'
        WHERE UserId IN (SELECT ID FROM App_Users WHERE Role = N'Admin')
          AND Status = 'TRUSTED'
      `);

    for (const row of rows) {
      await writeLoginDeviceLog(pool, {
        actionType: "ADMIN_RESET_LOCK",
        userId: Number(row.UserId),
        username: row.Username,
        fullName: row.FullName,
        userRole: row.UserRole,
        deviceCode: row.DeviceCode,
        lanMac: row.LanMac,
        clientIp: row.ClientIP,
        deviceInfo: row.DeviceInfo,
        actorName,
        details: "Mở khóa thiết bị Admin qua Telegram để đăng ký máy mới",
      });
    }
  }

  trustedDeviceFastCache.clear();
  return rows.length;
}

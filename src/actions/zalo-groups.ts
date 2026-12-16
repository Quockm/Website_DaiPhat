"use server";

import sql from "mssql";
import { revalidatePath } from "next/cache";
import { getDbConnection } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { parseDateParts, toDmyDash } from "@/lib/date-utils";
import { getValidZaloAccessToken, refreshZaloToken } from "@/actions/zalo";
import { getActiveCourseShareBaseCode } from "@/actions/course-share";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ZaloGmfQuotaItem {
  product_type: string;
  quota_type?: string;
  asset_id: string;
  valid_through?: string;
  auto_renew?: boolean;
  status: string;
  used_id?: string;
}

export interface ZaloOaLiveGroup {
  group_id: string;
  name: string;
  avatar?: string;
  group_link?: string;
  group_description?: string;
  total_member?: number;
  status?: string;
  asset_id?: string;
}

export interface ZaloGroupConfigData {
  id?: number;
  autoCreateEnabled: boolean;
  autoCreateDaysBefore: number;
  autoCloseEnabled: boolean;
  autoCloseAfterDays: number;
  closeAction: "DELETE" | "LOCK";
  defaultAdminUserIds: string[];
  nameTemplate: string;
  descriptionTemplate: string;
  welcomeMessage: string;
  farewellMessage: string;
  lockSendMsgDefault: boolean;
  joinApprovalDefault: boolean;
  centerScope: string;
  courseTypeScope: "OTO" | "MOTO" | "ALL";
  updatedAt?: string;
}

export interface CourseGroupRow {
  maKhoa: string;
  tenKhoa: string;
  trungTam: string;
  hangXe: string;
  courseType: "OTO" | "MOTO";
  luuLuong: number;
  soHocVienDaNhap: number;
  ngayKhaiGiang: string;
  ngayBeGiang: string;
  ngayTotNghiep: string;
  ngaySatHach: string;
  ltBd: string;
  ltKt: string;
  shBd: string;
  shKt: string;
  cbBd: string;
  cbKt: string;
  datBd: string;
  datKt: string;
  courseStatus: string;
  recommendedTier: "gmf50" | "gmf100" | "gmf1000";
  groupRecordId: number | null;
  groupSource: "MANUAL" | "GMF";
  groupId: string | null;
  groupName: string | null;
  groupLink: string | null;
  assetId: string | null;
  productType: string | null;
  totalMember: number;
  lockSendMsg: boolean;
  enableLinkJoin: boolean;
  groupStatus: "ACTIVE" | "LOCKED" | "CLOSED" | "FAILED" | null;
  autoCreated: boolean;
  lastError: string | null;
  createdBy: string | null;
  createdAt: string | null;
  closedAt: string | null;
  closeReason: string | null;
  isDueToCreate: boolean;
  isDueToClose: boolean;
  daysAfterEnd: number | null;
}

export interface ZaloGroupLogItem {
  id: number;
  maKhoa: string;
  groupId: string;
  actionType: string;
  status: string;
  detail: string;
  createdAt: string;
}

export interface OaUserPickerItem {
  zaloUserId: string;
  displayName: string;
  linkedPhone: string | null;
  customerTag: string;
  lastMessageAt: string | null;
}

export interface ZaloGroupDashboardData {
  config: ZaloGroupConfigData;
  courses: CourseGroupRow[];
  logs: ZaloGroupLogItem[];
  oaUsers: OaUserPickerItem[];
  todayIso: string;
  shareBaseCode: string;
}

const DEFAULT_GROUP_CONFIG: ZaloGroupConfigData = {
  autoCreateEnabled: false,
  autoCreateDaysBefore: 0,
  autoCloseEnabled: false,
  autoCloseAfterDays: 15,
  closeAction: "DELETE",
  defaultAdminUserIds: [],
  nameTemplate: "{TT} {MA_KHOA}",
  descriptionTemplate:
    "Nhóm lớp khóa {MA_KHOA} ({HANG}) - {TRUNG_TAM}. Khai giảng: {NGAY_KG}, Sát hạch dự kiến: {NGAY_SH}.",
  welcomeMessage:
    "Chào mừng anh/chị học viên khóa {MA_KHOA} ({HANG}) - {TRUNG_TAM}. Lịch học, lịch chạy DAT và lịch thi sẽ được cập nhật trực tiếp tại nhóm này.",
  farewellMessage:
    "Khóa {MA_KHOA} đã hoàn thành kỳ thi. Cảm ơn anh/chị đã đồng hành cùng Trung tâm!",
  lockSendMsgDefault: false,
  joinApprovalDefault: false,
  centerScope: "Tất cả",
  courseTypeScope: "OTO",
};

function getTodayYmdInVietnam(): { todayIso: string; todayMs: number } {
  const todayIso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date());
  const [y, m, d] = todayIso.split("-").map(Number);
  return { todayIso, todayMs: Date.UTC(y, m - 1, d) };
}

function dateStrToUtcMs(dateStr?: string | null): number | null {
  const p = parseDateParts(dateStr);
  if (!p) return null;
  return Date.UTC(p.year, p.month - 1, p.day);
}

function getCenterShort(trungTam?: string): "TT" | "ĐP" {
  return (trungTam || "").toLowerCase().includes("tiến thành") ? "TT" : "ĐP";
}

function formatZaloGroupName(
  template: string,
  course: {
    maKhoa: string;
    trungTam: string;
    hangXe: string;
    ngayKhaiGiang: string;
  }
): string {
  const baseTpl = (template || "{TT} {MA_KHOA}").trim();
  const shortCenter = getCenterShort(course.trungTam);
  const replaced = baseTpl
    .replace(/\{TT\}/g, shortCenter)
    .replace(/\{MA_KHOA\}/g, (course.maKhoa || "").trim())
    .replace(/\{HANG\}/g, (course.hangXe || "").trim())
    .replace(/\{NGAY_KG\}/g, (course.ngayKhaiGiang || "").trim())
    .replace(/\s+/g, " ")
    .trim();

  const fallback = replaced || `${shortCenter} ${course.maKhoa}`.trim();
  return fallback.slice(0, 30).trim();
}

function renderGroupText(
  template: string,
  course: {
    maKhoa: string;
    tenKhoa?: string;
    hangXe?: string;
    trungTam?: string;
    ngayKhaiGiang?: string;
    ngayBeGiang?: string;
    ngaySatHach?: string;
    groupLink?: string | null;
  }
): string {
  return (template || "")
    .replace(/\{MA_KHOA\}/g, course.maKhoa || "")
    .replace(/\{TEN_KHOA\}/g, course.tenKhoa || course.maKhoa || "")
    .replace(/\{HANG\}/g, course.hangXe || "")
    .replace(/\{TRUNG_TAM\}/g, course.trungTam || "Đại Phát")
    .replace(/\{NGAY_KG\}/g, course.ngayKhaiGiang || "-")
    .replace(/\{NGAY_BG\}/g, course.ngayBeGiang || "-")
    .replace(/\{NGAY_SH\}/g, course.ngaySatHach || "-")
    .replace(/\{GROUP_LINK\}/g, course.groupLink || "")
    .trim();
}

function getRecommendedTier(studentCount: number): "gmf50" | "gmf100" | "gmf1000" {
  if (studentCount <= 40) return "gmf50";
  if (studentCount <= 90) return "gmf100";
  return "gmf1000";
}

function parseUserIdsJson(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(raw.map((x) => String(x || "").trim()).filter(Boolean))
    );
  }
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return Array.from(
        new Set(parsed.map((x) => String(x || "").trim()).filter(Boolean))
      );
    }
  } catch {
    // Fallback phân tách theo dấu phẩy hoặc xuống dòng
  }
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

function explainZaloGmfError(errorCode: number, rawMessage?: string): string {
  const base = `Mã lỗi ${errorCode}: ${rawMessage || "Không xác định"}`;
  if (errorCode === -216 || errorCode === -124) {
    return `${base}. Access Token hết hạn hoặc không hợp lệ — hãy kiểm tra cấu hình OAuth v4.`;
  }
  if (
    errorCode === -210 ||
    errorCode === -212 ||
    errorCode === -213 ||
    errorCode === -214 ||
    errorCode === -230
  ) {
    return `${base}. Kiểm tra trên developers.zalo.me xem App đã được cấp quyền "Quản lý thông tin nhóm (GMF)" và OA đã xác thực / cấp lại OAuth Token chưa.`;
  }
  if (errorCode === -201 || errorCode === -202) {
    return `${base}. Kiểm tra tên nhóm (<= 30 ký tự), asset_id hoặc Danh sách User ID Admin OA khởi tạo.`;
  }
  if (errorCode === -32 || errorCode === -33) {
    return `${base}. Hệ thống đang chạm giới hạn tần suất gọi API Zalo, vui lòng thử lại sau ít phút.`;
  }
  return base;
}

async function callZaloGmfApi<T = any>(
  url: string,
  method: "GET" | "POST",
  body?: Record<string, any>
): Promise<{ ok: boolean; data?: T; errorCode?: number; error?: string }> {
  const tokenState = await getValidZaloAccessToken();
  if (!tokenState.token) {
    return {
      ok: false,
      error:
        tokenState.error ||
        "Chưa có Access Token Zalo OA hợp lệ. Vui lòng kiểm tra tại Cấu hình & Webhook OA.",
    };
  }

  let activeToken = tokenState.token;

  const execFetch = async (token: string) => {
    const res = await fetch(url, {
      method,
      headers: {
        access_token: token,
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      ...(method === "POST" && body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
    });
    return res.json();
  };

  try {
    let json = await execFetch(activeToken);

    if (json?.error === -216 || json?.error === -124) {
      const refreshed = await refreshZaloToken();
      if (refreshed.success && refreshed.accessToken) {
        activeToken = refreshed.accessToken;
        json = await execFetch(activeToken);
      }
    }

    if (json?.error === 0) {
      return { ok: true, data: json.data as T };
    }

    const code = typeof json?.error === "number" ? json.error : -1;
    return {
      ok: false,
      errorCode: code,
      error: explainZaloGmfError(code, json?.message),
    };
  } catch (err: any) {
    return {
      ok: false,
      error: `Lỗi kết nối OpenAPI Zalo GMF: ${err?.message || "Unknown"}`,
    };
  }
}

export async function ensureZaloGroupTables(
  existingPool?: sql.ConnectionPool
): Promise<sql.ConnectionPool> {
  const pool =
    existingPool ||
    (await getDbConnection(process.env.SQL_DATABASE || "dp_system"));

  await pool.request().query(`
    IF OBJECT_ID('ZaloOA_GroupConfig', 'U') IS NULL
    BEGIN
      CREATE TABLE ZaloOA_GroupConfig (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        AutoCreateEnabled BIT NOT NULL DEFAULT 0,
        AutoCreateDaysBefore INT NOT NULL DEFAULT 0,
        AutoCloseEnabled BIT NOT NULL DEFAULT 0,
        AutoCloseAfterDays INT NOT NULL DEFAULT 15,
        CloseAction NVARCHAR(20) NOT NULL DEFAULT N'DELETE',
        DefaultAdminUserIds NVARCHAR(MAX) NULL,
        NameTemplate NVARCHAR(100) NOT NULL DEFAULT N'{TT} {MA_KHOA}',
        DescriptionTemplate NVARCHAR(500) NULL,
        WelcomeMessage NVARCHAR(1000) NULL,
        FarewellMessage NVARCHAR(1000) NULL,
        LockSendMsgDefault BIT NOT NULL DEFAULT 0,
        JoinApprovalDefault BIT NOT NULL DEFAULT 0,
        CenterScope NVARCHAR(50) NOT NULL DEFAULT N'Tất cả',
        CourseTypeScope NVARCHAR(20) NOT NULL DEFAULT N'OTO',
        UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END

    IF NOT EXISTS (SELECT 1 FROM ZaloOA_GroupConfig)
    BEGIN
      INSERT INTO ZaloOA_GroupConfig (
        AutoCreateEnabled, AutoCreateDaysBefore, AutoCloseEnabled, AutoCloseAfterDays,
        CloseAction, DefaultAdminUserIds, NameTemplate, DescriptionTemplate,
        WelcomeMessage, FarewellMessage, LockSendMsgDefault, JoinApprovalDefault,
        CenterScope, CourseTypeScope
      )
      VALUES (
        0, 0, 0, 15,
        N'DELETE', N'[]', N'{TT} {MA_KHOA}',
        N'${DEFAULT_GROUP_CONFIG.descriptionTemplate.replace(/'/g, "''")}',
        N'${DEFAULT_GROUP_CONFIG.welcomeMessage.replace(/'/g, "''")}',
        N'${DEFAULT_GROUP_CONFIG.farewellMessage.replace(/'/g, "''")}',
        0, 0,
        N'Tất cả', N'OTO'
      );
    END

    IF OBJECT_ID('ZaloOA_CourseGroups', 'U') IS NULL
    BEGIN
      CREATE TABLE ZaloOA_CourseGroups (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        MaKhoa NVARCHAR(100) NOT NULL UNIQUE,
        CourseName NVARCHAR(255) NULL,
        TrungTam NVARCHAR(100) NULL,
        HangXe NVARCHAR(50) NULL,
        NgayKhaiGiang NVARCHAR(30) NULL,
        NgayBeGiang NVARCHAR(30) NULL,
        NgaySatHach NVARCHAR(30) NULL,
        GroupId NVARCHAR(100) NULL,
        GroupName NVARCHAR(100) NULL,
        GroupLink NVARCHAR(500) NULL,
        AssetId NVARCHAR(100) NULL,
        ProductType NVARCHAR(30) NULL,
        TotalMember INT NOT NULL DEFAULT 0,
        LockSendMsg BIT NOT NULL DEFAULT 0,
        EnableLinkJoin BIT NOT NULL DEFAULT 1,
        GroupSource NVARCHAR(20) NOT NULL DEFAULT N'MANUAL',
        Status NVARCHAR(30) NOT NULL DEFAULT N'ACTIVE',
        AutoCreated BIT NOT NULL DEFAULT 0,
        LastError NVARCHAR(MAX) NULL,
        CreatedBy NVARCHAR(100) NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
        ClosedAt DATETIME NULL,
        CloseReason NVARCHAR(255) NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END

    IF COL_LENGTH('ZaloOA_CourseGroups', 'GroupSource') IS NULL
    BEGIN
      ALTER TABLE ZaloOA_CourseGroups
      ADD GroupSource NVARCHAR(20) NOT NULL DEFAULT N'MANUAL';
    END

    IF OBJECT_ID('ZaloOA_GroupLogs', 'U') IS NULL
    BEGIN
      CREATE TABLE ZaloOA_GroupLogs (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        MaKhoa NVARCHAR(100) NULL,
        GroupId NVARCHAR(100) NULL,
        ActionType NVARCHAR(50) NOT NULL,
        Status NVARCHAR(30) NOT NULL,
        Detail NVARCHAR(MAX) NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END
  `);

  return pool;
}

async function writeGroupLog(
  pool: sql.ConnectionPool,
  params: {
    maKhoa?: string | null;
    groupId?: string | null;
    actionType: string;
    status: "SUCCESS" | "FAILED" | "INFO";
    detail: string;
  }
) {
  try {
    await pool
      .request()
      .input("MaKhoa", sql.NVarChar(100), params.maKhoa || "")
      .input("GroupId", sql.NVarChar(100), params.groupId || "")
      .input("ActionType", sql.NVarChar(50), params.actionType)
      .input("Status", sql.NVarChar(30), params.status)
      .input("Detail", sql.NVarChar(sql.MAX), params.detail)
      .query(`
        INSERT INTO ZaloOA_GroupLogs (MaKhoa, GroupId, ActionType, Status, Detail)
        VALUES (@MaKhoa, @GroupId, @ActionType, @Status, @Detail)
      `);
  } catch (err) {
    console.error("[ZaloGroups] writeGroupLog error:", err);
  }
}

async function loadConfigInternal(
  pool: sql.ConnectionPool
): Promise<ZaloGroupConfigData> {
  const res = await pool.request().query(`
    SELECT TOP 1 * FROM ZaloOA_GroupConfig ORDER BY ID ASC
  `);
  const row = res.recordset[0];
  if (!row) return { ...DEFAULT_GROUP_CONFIG };
  return {
    id: row.ID,
    autoCreateEnabled: Boolean(row.AutoCreateEnabled),
    autoCreateDaysBefore: Number(row.AutoCreateDaysBefore) || 0,
    autoCloseEnabled: Boolean(row.AutoCloseEnabled),
    autoCloseAfterDays:
      row.AutoCloseAfterDays !== null && row.AutoCloseAfterDays !== undefined
        ? Number(row.AutoCloseAfterDays)
        : 15,
    closeAction: row.CloseAction === "LOCK" ? "LOCK" : "DELETE",
    defaultAdminUserIds: parseUserIdsJson(row.DefaultAdminUserIds),
    nameTemplate: row.NameTemplate || "{TT} {MA_KHOA}",
    descriptionTemplate:
      row.DescriptionTemplate ?? DEFAULT_GROUP_CONFIG.descriptionTemplate,
    welcomeMessage: row.WelcomeMessage ?? DEFAULT_GROUP_CONFIG.welcomeMessage,
    farewellMessage: row.FarewellMessage ?? DEFAULT_GROUP_CONFIG.farewellMessage,
    lockSendMsgDefault: Boolean(row.LockSendMsgDefault),
    joinApprovalDefault: Boolean(row.JoinApprovalDefault),
    centerScope: row.CenterScope || "Tất cả",
    courseTypeScope:
      row.CourseTypeScope === "MOTO" || row.CourseTypeScope === "ALL"
        ? row.CourseTypeScope
        : "OTO",
    updatedAt: row.UpdatedAt ? new Date(row.UpdatedAt).toISOString() : undefined,
  };
}

function pickBestAvailableAsset(
  quotas: ZaloGmfQuotaItem[],
  studentCount: number,
  preferredAssetId?: string
): ZaloGmfQuotaItem | null {
  const available = quotas.filter(
    (q) => String(q.status || "").toLowerCase() === "available" && q.asset_id
  );
  if (available.length === 0) return null;

  if (preferredAssetId) {
    const exact = available.find((q) => q.asset_id === preferredAssetId);
    if (exact) return exact;
  }

  const orderByCount: string[] =
    studentCount <= 40
      ? ["gmf50", "gmf100", "gmf1000", "gmf10"]
      : studentCount <= 90
        ? ["gmf100", "gmf1000", "gmf50", "gmf10"]
        : ["gmf1000", "gmf100", "gmf50", "gmf10"];

  for (const tier of orderByCount) {
    const match = available.find(
      (q) => String(q.product_type || "").toLowerCase() === tier
    );
    if (match) return match;
  }

  return available[0];
}

export async function checkZaloGroupQuota(): Promise<{
  success: boolean;
  quotas: ZaloGmfQuotaItem[];
  summary: {
    total: number;
    available: number;
    byTier: Record<string, { total: number; available: number }>;
  };
  error?: string;
}> {
  const res = await callZaloGmfApi<ZaloGmfQuotaItem[] | { quotas?: ZaloGmfQuotaItem[] }>(
    "https://openapi.zalo.me/v3.0/oa/quota/group",
    "POST",
    { quota_owner: "OA" }
  );

  if (!res.ok) {
    return {
      success: false,
      quotas: [],
      summary: { total: 0, available: 0, byTier: {} },
      error: res.error,
    };
  }

  const quotas = Array.isArray(res.data)
    ? res.data
    : Array.isArray((res.data as any)?.quotas)
      ? ((res.data as any).quotas as ZaloGmfQuotaItem[])
      : [];
  const byTier: Record<string, { total: number; available: number }> = {};
  let available = 0;

  for (const item of quotas) {
    const tier = String(item.product_type || "other").toLowerCase();
    if (!byTier[tier]) byTier[tier] = { total: 0, available: 0 };
    byTier[tier].total += 1;
    if (String(item.status || "").toLowerCase() === "available") {
      byTier[tier].available += 1;
      available += 1;
    }
  }

  return {
    success: true,
    quotas,
    summary: {
      total: quotas.length,
      available,
      byTier,
    },
  };
}

export async function syncExistingOaGroups(): Promise<{
  success: boolean;
  groups: ZaloOaLiveGroup[];
  error?: string;
}> {
  const res = await callZaloGmfApi<any>(
    "https://openapi.zalo.me/v3.0/oa/group/getgroupsofoa?offset=0&count=50",
    "GET"
  );

  if (!res.ok) {
    return { success: false, groups: [], error: res.error };
  }

  const rawList = Array.isArray(res.data)
    ? res.data
    : Array.isArray(res.data?.groups)
      ? res.data.groups
      : [];

  return {
    success: true,
    groups: rawList,
  };
}

function matchesScope(
  course: { trungTam: string; courseType: "OTO" | "MOTO" },
  config: ZaloGroupConfigData
): boolean {
  if (config.centerScope && config.centerScope !== "Tất cả") {
    const isTT = getCenterShort(course.trungTam) === "TT";
    if (config.centerScope === "Tiến Thành" && !isTT) return false;
    if (config.centerScope === "Đại Phát" && isTT) return false;
  }
  if (config.courseTypeScope && config.courseTypeScope !== "ALL") {
    if (course.courseType !== config.courseTypeScope) return false;
  }
  return true;
}

async function loadCoursesWithGroupsInternal(
  pool: sql.ConnectionPool,
  config: ZaloGroupConfigData
): Promise<{ courses: CourseGroupRow[]; todayIso: string }> {
  const { todayIso, todayMs } = getTodayYmdInVietnam();

  const coursesRes = await pool.request().query(`
    SELECT
      LTRIM(RTRIM(a.MaKhoa)) AS MaKhoa,
      LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(a.TenKhoa)), N''), a.MaKhoa))) AS TenKhoa,
      LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(a.TrungTam)), N''), N'Đại Phát'))) AS TrungTam,
      LTRIM(RTRIM(ISNULL(
        NULLIF(LTRIM(RTRIM(a.Hang)), N''),
        CASE
          WHEN a.MaKhoa LIKE '%A1%' THEN N'A1'
          WHEN a.MaKhoa LIKE '%A%' AND a.MaKhoa NOT LIKE '%B%' AND a.MaKhoa NOT LIKE '%C%' THEN N'A'
          WHEN a.MaKhoa LIKE '%B01%' OR a.MaKhoa LIKE '%B1%' THEN N'B-TD'
          WHEN a.MaKhoa LIKE '%C1%' THEN N'C1'
          ELSE N'B-SS'
        END
      ))) AS HangXe,
      CASE
        WHEN LTRIM(RTRIM(ISNULL(a.Hang, N''))) IN ('A1', 'A', 'A2')
          OR (NULLIF(LTRIM(RTRIM(a.Hang)), N'') IS NULL AND a.MaKhoa LIKE '%A%' AND a.MaKhoa NOT LIKE '%B%' AND a.MaKhoa NOT LIKE '%C%')
        THEN 'MOTO'
        ELSE 'OTO'
      END AS CourseType,
      ISNULL(a.LuuLuong, 0) AS LuuLuong,
      ISNULL(hv.cnt, 0) AS SoHocVienDaNhap,
      ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), N''), ISNULL(LTRIM(RTRIM(a.NgayKhaiGiang)), N'')) AS NgayKhaiGiang,
      ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), N''), ISNULL(LTRIM(RTRIM(a.NgayBeGiang)), N'')) AS NgayBeGiang,
      ISNULL(LTRIM(RTRIM(a.NgayTotNghiep)), N'') AS NgayTotNghiep,
      ISNULL(LTRIM(RTRIM(a.NgaySatHach)), N'') AS NgaySatHach,
      ISNULL(LTRIM(RTRIM(k.LtBD)), N'') AS LtBD,
      ISNULL(LTRIM(RTRIM(k.LtKT)), N'') AS LtKT,
      ISNULL(LTRIM(RTRIM(k.ShBD)), N'') AS ShBD,
      ISNULL(LTRIM(RTRIM(k.ShKT)), N'') AS ShKT,
      ISNULL(LTRIM(RTRIM(k.CbBD)), N'') AS CbBD,
      ISNULL(LTRIM(RTRIM(k.CbKT)), N'') AS CbKT,
      ISNULL(LTRIM(RTRIM(k.DatBD)), N'') AS DatBD,
      ISNULL(LTRIM(RTRIM(k.DatKT)), N'') AS DatKT,
      ISNULL(NULLIF(LTRIM(RTRIM(a.TinhTrang)), N''), N'Đang hoạt động') AS CourseStatus,
      g.ID AS GroupRecordId,
      ISNULL(g.GroupSource, N'MANUAL') AS GroupSource,
      g.GroupId,
      g.GroupName,
      g.GroupLink,
      g.AssetId,
      g.ProductType,
      ISNULL(g.TotalMember, 0) AS TotalMember,
      ISNULL(g.LockSendMsg, 0) AS LockSendMsg,
      ISNULL(g.EnableLinkJoin, 1) AS EnableLinkJoin,
      g.Status AS GroupStatus,
      ISNULL(g.AutoCreated, 0) AS AutoCreated,
      g.LastError,
      g.CreatedBy,
      g.CreatedAt AS GroupCreatedAt,
      g.ClosedAt AS GroupClosedAt,
      g.CloseReason
    FROM App_Khoa a
    LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
    LEFT JOIN (
      SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa, COUNT(*) AS cnt
      FROM App_HocVien_V2
      WHERE MaKhoa IS NOT NULL AND LTRIM(RTRIM(MaKhoa)) <> 'HANG_CHO'
      GROUP BY LTRIM(RTRIM(MaKhoa))
    ) hv ON hv.MaKhoa = LTRIM(RTRIM(a.MaKhoa))
    LEFT JOIN ZaloOA_CourseGroups g ON LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(g.MaKhoa))
    WHERE LTRIM(RTRIM(ISNULL(a.MaKhoa, N''))) <> N''
      AND LTRIM(RTRIM(ISNULL(a.MaKhoa, N''))) <> N'79106K26B00XX'
    ORDER BY a.CreatedAt DESC, a.MaKhoa DESC
  `);

  const courses: CourseGroupRow[] = coursesRes.recordset.map((r) => {
    const ngayKhaiGiang = toDmyDash(r.NgayKhaiGiang || "", true);
    const ngayBeGiang = toDmyDash(r.NgayBeGiang || "", true);
    const ngayTotNghiep = toDmyDash(r.NgayTotNghiep || "", true);
    const ngaySatHach = toDmyDash(r.NgaySatHach || "", true);
    const courseType: "OTO" | "MOTO" =
      r.CourseType === "MOTO" ? "MOTO" : "OTO";
    const luuLuong = Number(r.LuuLuong) || 0;
    const soHocVienDaNhap = Number(r.SoHocVienDaNhap) || 0;
    const studentCount = Math.max(soHocVienDaNhap, luuLuong);

    const groupStatus: CourseGroupRow["groupStatus"] = r.GroupStatus
      ? (String(r.GroupStatus).toUpperCase() as CourseGroupRow["groupStatus"])
      : null;

    const kgMs = dateStrToUtcMs(ngayKhaiGiang);
    const endMs =
      dateStrToUtcMs(ngaySatHach) ?? dateStrToUtcMs(ngayBeGiang);

    const daysAfterEnd =
      endMs !== null ? Math.floor((todayMs - endMs) / DAY_MS) : null;

    const inScope = matchesScope(
      { trungTam: r.TrungTam || "Đại Phát", courseType },
      config
    );

    const isDueToCreate =
      !groupStatus &&
      inScope &&
      kgMs !== null &&
      todayMs >= kgMs - config.autoCreateDaysBefore * DAY_MS &&
      todayMs <= kgMs + 7 * DAY_MS;

    const isDueToClose =
      groupStatus === "ACTIVE" &&
      daysAfterEnd !== null &&
      daysAfterEnd >= config.autoCloseAfterDays;

    return {
      maKhoa: r.MaKhoa,
      tenKhoa: r.TenKhoa,
      trungTam: r.TrungTam || "Đại Phát",
      hangXe: r.HangXe || "",
      courseType,
      luuLuong,
      soHocVienDaNhap,
      ngayKhaiGiang,
      ngayBeGiang,
      ngayTotNghiep,
      ngaySatHach,
      ltBd: toDmyDash(r.LtBD || "", true),
      ltKt: toDmyDash(r.LtKT || "", true),
      shBd: toDmyDash(r.ShBD || "", true),
      shKt: toDmyDash(r.ShKT || "", true),
      cbBd: toDmyDash(r.CbBD || "", true),
      cbKt: toDmyDash(r.CbKT || "", true),
      datBd: toDmyDash(r.DatBD || "", true),
      datKt: toDmyDash(r.DatKT || "", true),
      courseStatus: r.CourseStatus || "",
      recommendedTier: getRecommendedTier(studentCount),
      groupRecordId: r.GroupRecordId ?? null,
      groupSource: r.GroupSource === "GMF" ? "GMF" : "MANUAL",
      groupId: r.GroupId ?? null,
      groupName: r.GroupName ?? null,
      groupLink: r.GroupLink ?? null,
      assetId: r.AssetId ?? null,
      productType: r.ProductType ?? null,
      totalMember: Number(r.TotalMember) || 0,
      lockSendMsg: Boolean(r.LockSendMsg),
      enableLinkJoin: r.EnableLinkJoin !== false && r.EnableLinkJoin !== 0,
      groupStatus,
      autoCreated: Boolean(r.AutoCreated),
      lastError: r.LastError ?? null,
      createdBy: r.CreatedBy ?? null,
      createdAt: r.GroupCreatedAt
        ? new Date(r.GroupCreatedAt).toISOString()
        : null,
      closedAt: r.GroupClosedAt ? new Date(r.GroupClosedAt).toISOString() : null,
      closeReason: r.CloseReason ?? null,
      isDueToCreate,
      isDueToClose,
      daysAfterEnd,
    };
  });

  return { courses, todayIso };
}

export async function getZaloGroupDashboardData(): Promise<ZaloGroupDashboardData> {
  const pool = await ensureZaloGroupTables();
  const config = await loadConfigInternal(pool);
  const { courses, todayIso } = await loadCoursesWithGroupsInternal(pool, config);

  const logsRes = await pool.request().query(`
    SELECT TOP 40 ID, MaKhoa, GroupId, ActionType, Status, Detail, CreatedAt
    FROM ZaloOA_GroupLogs
    ORDER BY ID DESC
  `);

  const logs: ZaloGroupLogItem[] = logsRes.recordset.map((l) => ({
    id: l.ID,
    maKhoa: l.MaKhoa || "",
    groupId: l.GroupId || "",
    actionType: l.ActionType || "",
    status: l.Status || "",
    detail: l.Detail || "",
    createdAt: l.CreatedAt ? new Date(l.CreatedAt).toISOString() : "",
  }));

  let oaUsers: OaUserPickerItem[] = [];
  const convRes = await pool.request().query(`
    IF OBJECT_ID('ZaloOA_Conversations', 'U') IS NOT NULL
    BEGIN
      SELECT TOP 60 ZaloUserId, DisplayName, LinkedPhone, CustomerTag, LastMessageAt
      FROM ZaloOA_Conversations
      ORDER BY LastMessageAt DESC
    END
  `);
  if (Array.isArray(convRes.recordset)) {
    oaUsers = convRes.recordset.map((u) => ({
      zaloUserId: String(u.ZaloUserId || "").trim(),
      displayName: u.DisplayName || "Người dùng Zalo",
      linkedPhone: u.LinkedPhone || null,
      customerTag: u.CustomerTag || "",
      lastMessageAt: u.LastMessageAt
        ? new Date(u.LastMessageAt).toISOString()
        : null,
    }));
  }

  const shareBaseCode = await getActiveCourseShareBaseCode();

  return {
    config,
    courses,
    logs,
    oaUsers,
    todayIso,
    shareBaseCode,
  };
}

export async function saveZaloGroupConfig(
  payload: Partial<ZaloGroupConfigData>
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Phiên đăng nhập đã hết hạn." };
    }

    const pool = await ensureZaloGroupTables();
    const userIds = parseUserIdsJson(payload.defaultAdminUserIds);
    const daysBefore = Math.max(0, Math.min(30, Number(payload.autoCreateDaysBefore) || 0));
    const closeDays = Math.max(0, Math.min(180, Number(payload.autoCloseAfterDays) ?? 15));
    const closeAction = payload.closeAction === "LOCK" ? "LOCK" : "DELETE";
    const courseTypeScope =
      payload.courseTypeScope === "MOTO" || payload.courseTypeScope === "ALL"
        ? payload.courseTypeScope
        : "OTO";

    await pool
      .request()
      .input("AutoCreateEnabled", sql.Bit, payload.autoCreateEnabled ? 1 : 0)
      .input("AutoCreateDaysBefore", sql.Int, daysBefore)
      .input("AutoCloseEnabled", sql.Bit, payload.autoCloseEnabled ? 1 : 0)
      .input("AutoCloseAfterDays", sql.Int, closeDays)
      .input("CloseAction", sql.NVarChar(20), closeAction)
      .input("DefaultAdminUserIds", sql.NVarChar(sql.MAX), JSON.stringify(userIds))
      .input(
        "NameTemplate",
        sql.NVarChar(100),
        (payload.nameTemplate || "{TT} {MA_KHOA}").trim().slice(0, 100)
      )
      .input("DescriptionTemplate", sql.NVarChar(500), (payload.descriptionTemplate || "").trim())
      .input("WelcomeMessage", sql.NVarChar(1000), (payload.welcomeMessage || "").trim())
      .input("FarewellMessage", sql.NVarChar(1000), (payload.farewellMessage || "").trim())
      .input("LockSendMsgDefault", sql.Bit, payload.lockSendMsgDefault ? 1 : 0)
      .input("JoinApprovalDefault", sql.Bit, payload.joinApprovalDefault ? 1 : 0)
      .input("CenterScope", sql.NVarChar(50), payload.centerScope || "Tất cả")
      .input("CourseTypeScope", sql.NVarChar(20), courseTypeScope)
      .query(`
        UPDATE TOP (1) ZaloOA_GroupConfig
        SET AutoCreateEnabled = @AutoCreateEnabled,
            AutoCreateDaysBefore = @AutoCreateDaysBefore,
            AutoCloseEnabled = @AutoCloseEnabled,
            AutoCloseAfterDays = @AutoCloseAfterDays,
            CloseAction = @CloseAction,
            DefaultAdminUserIds = @DefaultAdminUserIds,
            NameTemplate = @NameTemplate,
            DescriptionTemplate = @DescriptionTemplate,
            WelcomeMessage = @WelcomeMessage,
            FarewellMessage = @FarewellMessage,
            LockSendMsgDefault = @LockSendMsgDefault,
            JoinApprovalDefault = @JoinApprovalDefault,
            CenterScope = @CenterScope,
            CourseTypeScope = @CourseTypeScope,
            UpdatedAt = GETDATE()
      `);

    await writeGroupLog(pool, {
      actionType: "UPDATE_CONFIG",
      status: "INFO",
      detail: `${session.fullName} đã cập nhật cấu hình nhóm khóa (Tự tạo: ${payload.autoCreateEnabled ? "BẬT" : "TẮT"}, Tự đóng: ${payload.autoCloseEnabled ? "BẬT" : "TẮT"} sau ${closeDays} ngày - ${closeAction}).`,
    });

    revalidatePath("/zalo-oa/groups");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Lỗi lưu cấu hình." };
  }
}

export async function createCourseZaloGroup(input: {
  maKhoa: string;
  customGroupName?: string;
  preferredAssetId?: string;
  sendWelcome?: boolean;
  autoCreated?: boolean;
}): Promise<{
  success: boolean;
  groupId?: string;
  groupLink?: string;
  groupName?: string;
  error?: string;
}> {
  const maKhoa = (input.maKhoa || "").trim();
  if (!maKhoa) {
    return { success: false, error: "Thiếu mã khóa học." };
  }

  const session = input.autoCreated ? null : await getSession();
  if (!input.autoCreated && !session) {
    return { success: false, error: "Phiên đăng nhập đã hết hạn." };
  }

  const pool = await ensureZaloGroupTables();
  const config = await loadConfigInternal(pool);

  if (config.defaultAdminUserIds.length === 0) {
    return {
      success: false,
      error:
        "Chưa cấu hình User ID Admin OA khởi tạo nhóm. Vui lòng vào tab 'Cấu hình Tự động' thêm ít nhất 1 Zalo User ID là Quản trị viên OA.",
    };
  }

  const { courses } = await loadCoursesWithGroupsInternal(pool, config);
  const course = courses.find((c) => c.maKhoa === maKhoa);
  if (!course) {
    return { success: false, error: `Không tìm thấy khóa học ${maKhoa}.` };
  }

  if (course.groupStatus === "ACTIVE" && course.groupId) {
    return {
      success: false,
      error: `Khóa ${maKhoa} đã có nhóm Zalo đang hoạt động (${course.groupId}).`,
    };
  }

  // 1. Lấy hạn mức GMF hiện tại
  const quotaRes = await checkZaloGroupQuota();
  if (!quotaRes.success) {
    const errMsg = quotaRes.error || "Không kiểm tra được hạn mức nhóm GMF.";
    await writeGroupLog(pool, {
      maKhoa,
      actionType: "CREATE_GROUP",
      status: "FAILED",
      detail: errMsg,
    });
    return { success: false, error: errMsg };
  }

  const studentCount = Math.max(course.soHocVienDaNhap, course.luuLuong);
  const chosenAsset = pickBestAvailableAsset(
    quotaRes.quotas,
    studentCount,
    input.preferredAssetId
  );

  if (!chosenAsset) {
    const errMsg =
      "Không còn suất GMF khả dụng (status = available) trên OA. Vui lòng mua thêm gói GMF trên OA Manager hoặc đóng bớt nhóm cũ.";
    await writeGroupLog(pool, {
      maKhoa,
      actionType: "CREATE_GROUP",
      status: "FAILED",
      detail: errMsg,
    });
    return { success: false, error: errMsg };
  }

  const finalGroupName = (
    input.customGroupName?.trim()
      ? input.customGroupName.trim().slice(0, 30)
      : formatZaloGroupName(config.nameTemplate, {
          maKhoa: course.maKhoa,
          trungTam: course.trungTam,
          hangXe: course.hangXe,
          ngayKhaiGiang: course.ngayKhaiGiang,
        })
  ).trim();

  const groupDescription = renderGroupText(config.descriptionTemplate, {
    maKhoa: course.maKhoa,
    tenKhoa: course.tenKhoa,
    hangXe: course.hangXe,
    trungTam: course.trungTam,
    ngayKhaiGiang: course.ngayKhaiGiang,
    ngayBeGiang: course.ngayBeGiang,
    ngaySatHach: course.ngaySatHach,
  }).slice(0, 200);

  // 2. Gọi API tạo nhóm
  const createRes = await callZaloGmfApi<any>(
    "https://openapi.zalo.me/v3.0/oa/group/creategroupwithoa",
    "POST",
    {
      group_name: finalGroupName,
      group_description: groupDescription,
      asset_id: chosenAsset.asset_id,
      member_user_ids: config.defaultAdminUserIds.slice(0, 99),
    }
  );

  if (!createRes.ok || !createRes.data?.group_id) {
    const errMsg = createRes.error || "Zalo không trả về group_id.";
    await writeGroupLog(pool, {
      maKhoa,
      actionType: "CREATE_GROUP",
      status: "FAILED",
      detail: `Tạo nhóm "${finalGroupName}" (${chosenAsset.product_type}) thất bại: ${errMsg}`,
    });
    return { success: false, error: errMsg };
  }

  const groupId = String(createRes.data.group_id);
  const groupLink = String(createRes.data.group_link || "");
  const totalMember = Number(createRes.data.total_member) || config.defaultAdminUserIds.length;

  // 3. Áp dụng cấu hình mặc định (khóa nhắn tin HV / duyệt vào nhóm / mở link mời)
  let lockSendMsg = false;
  if (config.lockSendMsgDefault || config.joinApprovalDefault) {
    const updRes = await callZaloGmfApi(
      "https://openapi.zalo.me/v3.0/oa/group/updateinfo",
      "POST",
      {
        group_id: groupId,
        lock_send_msg: config.lockSendMsgDefault,
        join_appr: config.joinApprovalDefault,
        enable_link_join: true,
      }
    );
    if (updRes.ok) {
      lockSendMsg = config.lockSendMsgDefault;
    }
  }

  // 4. Lưu vào DB
  const createdBy = input.autoCreated
    ? "Hệ thống tự động"
    : session?.fullName || "Quản trị viên";

  await pool
    .request()
    .input("MaKhoa", sql.NVarChar(100), maKhoa)
    .input("CourseName", sql.NVarChar(255), course.tenKhoa)
    .input("TrungTam", sql.NVarChar(100), course.trungTam)
    .input("HangXe", sql.NVarChar(50), course.hangXe)
    .input("NgayKhaiGiang", sql.NVarChar(30), course.ngayKhaiGiang)
    .input("NgayBeGiang", sql.NVarChar(30), course.ngayBeGiang)
    .input("NgaySatHach", sql.NVarChar(30), course.ngaySatHach)
    .input("GroupId", sql.NVarChar(100), groupId)
    .input("GroupName", sql.NVarChar(100), finalGroupName)
    .input("GroupLink", sql.NVarChar(500), groupLink)
    .input("AssetId", sql.NVarChar(100), chosenAsset.asset_id)
    .input("ProductType", sql.NVarChar(30), chosenAsset.product_type || "")
    .input("TotalMember", sql.Int, totalMember)
    .input("LockSendMsg", sql.Bit, lockSendMsg ? 1 : 0)
    .input("EnableLinkJoin", sql.Bit, 1)
    .input("AutoCreated", sql.Bit, input.autoCreated ? 1 : 0)
    .input("CreatedBy", sql.NVarChar(100), createdBy)
    .query(`
      IF EXISTS (SELECT 1 FROM ZaloOA_CourseGroups WHERE MaKhoa = @MaKhoa)
      BEGIN
        UPDATE ZaloOA_CourseGroups
        SET CourseName = @CourseName,
            TrungTam = @TrungTam,
            HangXe = @HangXe,
            NgayKhaiGiang = @NgayKhaiGiang,
            NgayBeGiang = @NgayBeGiang,
            NgaySatHach = @NgaySatHach,
            GroupId = @GroupId,
            GroupName = @GroupName,
            GroupLink = @GroupLink,
            AssetId = @AssetId,
            ProductType = @ProductType,
            TotalMember = @TotalMember,
            LockSendMsg = @LockSendMsg,
            EnableLinkJoin = @EnableLinkJoin,
            GroupSource = N'GMF',
            Status = N'ACTIVE',
            AutoCreated = @AutoCreated,
            LastError = NULL,
            CreatedBy = @CreatedBy,
            CreatedAt = GETDATE(),
            ClosedAt = NULL,
            CloseReason = NULL,
            UpdatedAt = GETDATE()
        WHERE MaKhoa = @MaKhoa
      END
      ELSE
      BEGIN
        INSERT INTO ZaloOA_CourseGroups (
          MaKhoa, CourseName, TrungTam, HangXe, NgayKhaiGiang, NgayBeGiang, NgaySatHach,
          GroupId, GroupName, GroupLink, AssetId, ProductType, TotalMember,
          LockSendMsg, EnableLinkJoin, GroupSource, Status, AutoCreated, CreatedBy
        )
        VALUES (
          @MaKhoa, @CourseName, @TrungTam, @HangXe, @NgayKhaiGiang, @NgayBeGiang, @NgaySatHach,
          @GroupId, @GroupName, @GroupLink, @AssetId, @ProductType, @TotalMember,
          @LockSendMsg, @EnableLinkJoin, N'GMF', N'ACTIVE', @AutoCreated, @CreatedBy
        )
      END
    `);

  await writeGroupLog(pool, {
    maKhoa,
    groupId,
    actionType: input.autoCreated ? "AUTO_CREATE" : "CREATE_GROUP",
    status: "SUCCESS",
    detail: `Đã tạo nhóm "${finalGroupName}" (${chosenAsset.product_type}) bởi ${createdBy}. Link: ${groupLink || "(chưa có)"}`,
  });

  // 5. Gửi tin chào mừng nếu có cấu hình
  const shouldWelcome = input.sendWelcome !== false && config.welcomeMessage.trim().length > 0;
  if (shouldWelcome) {
    const welcomeText = renderGroupText(config.welcomeMessage, {
      maKhoa: course.maKhoa,
      tenKhoa: course.tenKhoa,
      hangXe: course.hangXe,
      trungTam: course.trungTam,
      ngayKhaiGiang: course.ngayKhaiGiang,
      ngayBeGiang: course.ngayBeGiang,
      ngaySatHach: course.ngaySatHach,
      groupLink,
    });
    const msgRes = await callZaloGmfApi(
      "https://openapi.zalo.me/v3.0/oa/group/message",
      "POST",
      {
        recipient: { group_id: groupId },
        message: { text: welcomeText },
      }
    );
    await writeGroupLog(pool, {
      maKhoa,
      groupId,
      actionType: "WELCOME_MESSAGE",
      status: msgRes.ok ? "SUCCESS" : "FAILED",
      detail: msgRes.ok
        ? "Đã gửi tin nhắn chào mừng vào nhóm."
        : `Không gửi được tin chào mừng: ${msgRes.error}`,
    });
  }

  revalidatePath("/zalo-oa/groups");
  return {
    success: true,
    groupId,
    groupLink,
    groupName: finalGroupName,
  };
}

export async function sendMessageToCourseGroup(input: {
  maKhoa: string;
  groupId: string;
  text: string;
}): Promise<{ success: boolean; error?: string }> {
  const session = await getSession();
  if (!session) {
    return { success: false, error: "Phiên đăng nhập đã hết hạn." };
  }
  const text = (input.text || "").trim();
  if (!text) return { success: false, error: "Vui lòng nhập nội dung tin nhắn." };

  const pool = await ensureZaloGroupTables();
  const res = await callZaloGmfApi(
    "https://openapi.zalo.me/v3.0/oa/group/message",
    "POST",
    {
      recipient: { group_id: input.groupId },
      message: { text },
    }
  );

  await writeGroupLog(pool, {
    maKhoa: input.maKhoa,
    groupId: input.groupId,
    actionType: "SEND_MESSAGE",
    status: res.ok ? "SUCCESS" : "FAILED",
    detail: res.ok
      ? `${session.fullName} gửi vào nhóm: "${text.slice(0, 120)}${text.length > 120 ? "..." : ""}"`
      : `Gửi tin nhóm thất bại: ${res.error}`,
  });

  if (!res.ok) return { success: false, error: res.error };
  revalidatePath("/zalo-oa/groups");
  return { success: true };
}

export async function toggleCourseGroupLock(input: {
  maKhoa: string;
  groupId: string;
  lockSendMsg: boolean;
  enableLinkJoin?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const session = await getSession();
  if (!session) {
    return { success: false, error: "Phiên đăng nhập đã hết hạn." };
  }

  const pool = await ensureZaloGroupTables();
  const body: Record<string, any> = {
    group_id: input.groupId,
    lock_send_msg: input.lockSendMsg,
  };
  if (typeof input.enableLinkJoin === "boolean") {
    body.enable_link_join = input.enableLinkJoin;
  }

  const res = await callZaloGmfApi(
    "https://openapi.zalo.me/v3.0/oa/group/updateinfo",
    "POST",
    body
  );

  if (!res.ok) {
    await writeGroupLog(pool, {
      maKhoa: input.maKhoa,
      groupId: input.groupId,
      actionType: "UPDATE_INFO",
      status: "FAILED",
      detail: res.error || "Không cập nhật được cấu hình nhóm.",
    });
    return { success: false, error: res.error };
  }

  await pool
    .request()
    .input("MaKhoa", sql.NVarChar(100), input.maKhoa)
    .input("LockSendMsg", sql.Bit, input.lockSendMsg ? 1 : 0)
    .input(
      "EnableLinkJoin",
      sql.Bit,
      input.enableLinkJoin === false ? 0 : 1
    )
    .query(`
      UPDATE ZaloOA_CourseGroups
      SET LockSendMsg = @LockSendMsg,
          EnableLinkJoin = @EnableLinkJoin,
          UpdatedAt = GETDATE()
      WHERE MaKhoa = @MaKhoa
    `);

  await writeGroupLog(pool, {
    maKhoa: input.maKhoa,
    groupId: input.groupId,
    actionType: "UPDATE_INFO",
    status: "SUCCESS",
    detail: `${session.fullName} đã ${input.lockSendMsg ? "KHÓA" : "MỞ"} quyền nhắn tin học viên.`,
  });

  revalidatePath("/zalo-oa/groups");
  return { success: true };
}

export async function closeCourseZaloGroup(input: {
  maKhoa: string;
  groupId: string;
  action: "DELETE" | "LOCK";
  reason?: string;
  sendFarewell?: boolean;
  autoClosed?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const session = input.autoClosed ? null : await getSession();
  if (!input.autoClosed && !session) {
    return { success: false, error: "Phiên đăng nhập đã hết hạn." };
  }

  const pool = await ensureZaloGroupTables();
  const config = await loadConfigInternal(pool);

  const rowRes = await pool
    .request()
    .input("MaKhoa", sql.NVarChar(100), input.maKhoa)
    .query(`SELECT TOP 1 * FROM ZaloOA_CourseGroups WHERE MaKhoa = @MaKhoa`);
  const grp = rowRes.recordset[0];

  if (input.sendFarewell !== false && config.farewellMessage.trim()) {
    const farewellText = renderGroupText(config.farewellMessage, {
      maKhoa: input.maKhoa,
      tenKhoa: grp?.CourseName || input.maKhoa,
      hangXe: grp?.HangXe || "",
      trungTam: grp?.TrungTam || "Đại Phát",
      ngayKhaiGiang: grp?.NgayKhaiGiang || "",
      ngayBeGiang: grp?.NgayBeGiang || "",
      ngaySatHach: grp?.NgaySatHach || "",
      groupLink: grp?.GroupLink || "",
    });
    await callZaloGmfApi("https://openapi.zalo.me/v3.0/oa/group/message", "POST", {
      recipient: { group_id: input.groupId },
      message: { text: farewellText },
    });
  }

  const apiRes =
    input.action === "LOCK"
      ? await callZaloGmfApi("https://openapi.zalo.me/v3.0/oa/group/updateinfo", "POST", {
          group_id: input.groupId,
          lock_send_msg: true,
          enable_link_join: false,
        })
      : await callZaloGmfApi("https://openapi.zalo.me/v3.0/oa/group/delete", "POST", {
          group_id: input.groupId,
        });

  if (!apiRes.ok) {
    const errMsg = apiRes.error || "Không thể đóng nhóm trên Zalo.";
    await pool
      .request()
      .input("MaKhoa", sql.NVarChar(100), input.maKhoa)
      .input("LastError", sql.NVarChar(sql.MAX), errMsg)
      .query(`
        UPDATE ZaloOA_CourseGroups
        SET LastError = @LastError, UpdatedAt = GETDATE()
        WHERE MaKhoa = @MaKhoa
      `);
    await writeGroupLog(pool, {
      maKhoa: input.maKhoa,
      groupId: input.groupId,
      actionType: input.autoClosed ? "AUTO_CLOSE" : "CLOSE_GROUP",
      status: "FAILED",
      detail: errMsg,
    });
    return { success: false, error: errMsg };
  }

  const nextStatus = input.action === "LOCK" ? "LOCKED" : "CLOSED";
  const reasonText =
    input.reason ||
    (input.autoClosed
      ? `Tự động ${input.action === "LOCK" ? "khóa" : "giải tán"} sau khi hoàn thành khóa`
      : `${session?.fullName || "Admin"} ${input.action === "LOCK" ? "khóa nhóm" : "giải tán nhóm"}`);

  await pool
    .request()
    .input("MaKhoa", sql.NVarChar(100), input.maKhoa)
    .input("Status", sql.NVarChar(30), nextStatus)
    .input("CloseReason", sql.NVarChar(255), reasonText)
    .input("LockSendMsg", sql.Bit, 1)
    .input("EnableLinkJoin", sql.Bit, 0)
    .query(`
      UPDATE ZaloOA_CourseGroups
      SET Status = @Status,
          LockSendMsg = @LockSendMsg,
          EnableLinkJoin = @EnableLinkJoin,
          ClosedAt = GETDATE(),
          CloseReason = @CloseReason,
          LastError = NULL,
          UpdatedAt = GETDATE()
      WHERE MaKhoa = @MaKhoa
    `);

  await writeGroupLog(pool, {
    maKhoa: input.maKhoa,
    groupId: input.groupId,
    actionType: input.autoClosed ? "AUTO_CLOSE" : "CLOSE_GROUP",
    status: "SUCCESS",
    detail: reasonText,
  });

  revalidatePath("/zalo-oa/groups");
  return { success: true };
}

export async function runCourseGroupAutoLifecycle(options?: {
  dryRun?: boolean;
  ignoreEnabledFlags?: boolean;
}): Promise<{
  success: boolean;
  dryRun: boolean;
  toCreate: Array<{ maKhoa: string; tenKhoa: string; trungTam: string; ngayKhaiGiang: string; recommendedTier: string }>;
  toClose: Array<{ maKhoa: string; groupId: string; groupName: string; daysAfterEnd: number | null }>;
  createdCount: number;
  closedCount: number;
  errors: string[];
}> {
  const dryRun = Boolean(options?.dryRun);
  const ignoreEnabledFlags = Boolean(options?.ignoreEnabledFlags);

  if (ignoreEnabledFlags && !dryRun) {
    const session = await getSession();
    if (!session) {
      return {
        success: false,
        dryRun: false,
        toCreate: [],
        toClose: [],
        createdCount: 0,
        closedCount: 0,
        errors: ["Phiên đăng nhập đã hết hạn."],
      };
    }
  }

  const pool = await ensureZaloGroupTables();
  const config = await loadConfigInternal(pool);
  const { courses } = await loadCoursesWithGroupsInternal(pool, config);

  const createCandidates = courses.filter((c) => c.isDueToCreate);
  const closeCandidates = courses.filter((c) => c.isDueToClose && c.groupId);

  const toCreate = createCandidates.map((c) => ({
    maKhoa: c.maKhoa,
    tenKhoa: c.tenKhoa,
    trungTam: c.trungTam,
    ngayKhaiGiang: c.ngayKhaiGiang,
    recommendedTier: c.recommendedTier,
  }));

  const toClose = closeCandidates.map((c) => ({
    maKhoa: c.maKhoa,
    groupId: c.groupId as string,
    groupName: c.groupName || c.maKhoa,
    daysAfterEnd: c.daysAfterEnd,
  }));

  if (dryRun) {
    return {
      success: true,
      dryRun: true,
      toCreate,
      toClose,
      createdCount: 0,
      closedCount: 0,
      errors: [],
    };
  }

  const shouldCreate = config.autoCreateEnabled || ignoreEnabledFlags;
  const shouldClose = config.autoCloseEnabled || ignoreEnabledFlags;

  if (!shouldCreate && !shouldClose) {
    return {
      success: true,
      dryRun: false,
      toCreate,
      toClose,
      createdCount: 0,
      closedCount: 0,
      errors: [],
    };
  }

  let createdCount = 0;
  let closedCount = 0;
  const errors: string[] = [];

  if (shouldCreate) {
    for (const c of createCandidates) {
      const res = await createCourseZaloGroup({
        maKhoa: c.maKhoa,
        autoCreated: true,
      });
      if (res.success) {
        createdCount += 1;
      } else if (res.error) {
        errors.push(`Tạo ${c.maKhoa}: ${res.error}`);
      }
    }
  }

  if (shouldClose) {
    for (const c of closeCandidates) {
      const res = await closeCourseZaloGroup({
        maKhoa: c.maKhoa,
        groupId: c.groupId as string,
        action: config.closeAction,
        autoClosed: true,
      });
      if (res.success) {
        closedCount += 1;
      } else if (res.error) {
        errors.push(`Đóng ${c.maKhoa}: ${res.error}`);
      }
    }
  }

  return {
    success: errors.length === 0,
    dryRun: false,
    toCreate,
    toClose,
    createdCount,
    closedCount,
    errors,
  };
}


function normalizeAndValidateGroupLink(raw: string): {
  valid: boolean;
  url: string;
  extractedId: string;
  error?: string;
} {
  let clean = (raw || "").trim();
  if (!clean) {
    return { valid: false, url: "", extractedId: "", error: "Vui lòng dán đường link nhóm Zalo." };
  }
  if (/^zalo\.me\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return {
      valid: false,
      url: "",
      extractedId: "",
      error: "Đường link không hợp lệ (VD đúng: https://zalo.me/g/xxxxxx).",
    };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      url: "",
      extractedId: "",
      error: "Chỉ chấp nhận đường link http:// hoặc https://.",
    };
  }
  const slug = parsed.pathname.replace(/^\/+|\/+$/g, "").split("/").pop() || "";
  return {
    valid: true,
    url: parsed.toString(),
    extractedId: slug ? `zalo-${slug}` : "",
  };
}

export async function saveManualCourseZaloGroup(input: {
  maKhoa: string;
  groupLink: string;
  groupName?: string;
  note?: string;
}): Promise<{ success: boolean; groupLink?: string; groupName?: string; error?: string }> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Phiên đăng nhập đã hết hạn." };
    }

    const maKhoa = (input.maKhoa || "").trim();
    if (!maKhoa) {
      return { success: false, error: "Thiếu mã khóa học." };
    }

    const linkCheck = normalizeAndValidateGroupLink(input.groupLink);
    if (!linkCheck.valid) {
      return { success: false, error: linkCheck.error };
    }

    const pool = await ensureZaloGroupTables();
    const config = await loadConfigInternal(pool);
    const { courses } = await loadCoursesWithGroupsInternal(pool, config);
    const course = courses.find((c) => c.maKhoa === maKhoa);
    if (!course) {
      return { success: false, error: `Không tìm thấy khóa học ${maKhoa}.` };
    }

    const finalGroupName = (
      input.groupName?.trim() ||
      `${getCenterShort(course.trungTam)} ${course.maKhoa}`
    ).slice(0, 100);
    const groupId = linkCheck.extractedId || `manual-${maKhoa}`;
    const actor = session.fullName || session.username || "Quản trị viên";
    const note = (input.note || "").trim();

    await pool
      .request()
      .input("MaKhoa", sql.NVarChar(100), maKhoa)
      .input("CourseName", sql.NVarChar(255), course.tenKhoa)
      .input("TrungTam", sql.NVarChar(100), course.trungTam)
      .input("HangXe", sql.NVarChar(50), course.hangXe)
      .input("NgayKhaiGiang", sql.NVarChar(30), course.ngayKhaiGiang)
      .input("NgayBeGiang", sql.NVarChar(30), course.ngayBeGiang)
      .input("NgaySatHach", sql.NVarChar(30), course.ngaySatHach)
      .input("GroupId", sql.NVarChar(100), groupId)
      .input("GroupName", sql.NVarChar(100), finalGroupName)
      .input("GroupLink", sql.NVarChar(500), linkCheck.url)
      .input("CreatedBy", sql.NVarChar(100), actor)
      .input("CloseReason", sql.NVarChar(255), note || null)
      .query(`
        IF EXISTS (SELECT 1 FROM ZaloOA_CourseGroups WHERE MaKhoa = @MaKhoa)
        BEGIN
          UPDATE ZaloOA_CourseGroups
          SET CourseName = @CourseName,
              TrungTam = @TrungTam,
              HangXe = @HangXe,
              NgayKhaiGiang = @NgayKhaiGiang,
              NgayBeGiang = @NgayBeGiang,
              NgaySatHach = @NgaySatHach,
              GroupId = @GroupId,
              GroupName = @GroupName,
              GroupLink = @GroupLink,
              GroupSource = N'MANUAL',
              Status = N'ACTIVE',
              EnableLinkJoin = 1,
              AutoCreated = 0,
              LastError = NULL,
              CreatedBy = @CreatedBy,
              ClosedAt = NULL,
              CloseReason = @CloseReason,
              UpdatedAt = GETDATE()
          WHERE MaKhoa = @MaKhoa
        END
        ELSE
        BEGIN
          INSERT INTO ZaloOA_CourseGroups (
            MaKhoa, CourseName, TrungTam, HangXe, NgayKhaiGiang, NgayBeGiang, NgaySatHach,
            GroupId, GroupName, GroupLink, ProductType, TotalMember,
            LockSendMsg, EnableLinkJoin, GroupSource, Status, AutoCreated, CreatedBy, CloseReason
          )
          VALUES (
            @MaKhoa, @CourseName, @TrungTam, @HangXe, @NgayKhaiGiang, @NgayBeGiang, @NgaySatHach,
            @GroupId, @GroupName, @GroupLink, N'MANUAL', 0,
            0, 1, N'MANUAL', N'ACTIVE', 0, @CreatedBy, @CloseReason
          )
        END
      `);

    await writeGroupLog(pool, {
      maKhoa,
      groupId,
      actionType: "SAVE_MANUAL_GROUP",
      status: "SUCCESS",
      detail: `${actor} gắn link nhóm Zalo thường "${finalGroupName}": ${linkCheck.url}`,
    });

    revalidatePath("/zalo-oa/groups");
    revalidatePath("/admissions/oto");
    revalidatePath("/admissions/moto");
    return { success: true, groupLink: linkCheck.url, groupName: finalGroupName };
  } catch (err: any) {
    return { success: false, error: err?.message || "Lỗi lưu link nhóm Zalo." };
  }
}

export async function setManualCourseZaloGroupStatus(input: {
  maKhoa: string;
  status: "ACTIVE" | "CLOSED";
  reason?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Phiên đăng nhập đã hết hạn." };
    }
    const maKhoa = (input.maKhoa || "").trim();
    if (!maKhoa) return { success: false, error: "Thiếu mã khóa học." };

    const pool = await ensureZaloGroupTables();
    const actor = session.fullName || session.username || "Quản trị viên";
    const status = input.status === "CLOSED" ? "CLOSED" : "ACTIVE";
    const reason =
      (input.reason || "").trim() ||
      (status === "CLOSED"
        ? `${actor} đã lưu trữ / đóng theo dõi nhóm`
        : `${actor} mở lại theo dõi nhóm`);

    await pool
      .request()
      .input("MaKhoa", sql.NVarChar(100), maKhoa)
      .input("Status", sql.NVarChar(30), status)
      .input("Reason", sql.NVarChar(255), reason)
      .query(`
        UPDATE ZaloOA_CourseGroups
        SET Status = @Status,
            ClosedAt = CASE WHEN @Status = N'CLOSED' THEN GETDATE() ELSE NULL END,
            CloseReason = @Reason,
            UpdatedAt = GETDATE()
        WHERE MaKhoa = @MaKhoa
      `);

    await writeGroupLog(pool, {
      maKhoa,
      actionType: status === "CLOSED" ? "ARCHIVE_MANUAL_GROUP" : "REOPEN_MANUAL_GROUP",
      status: "SUCCESS",
      detail: reason,
    });

    revalidatePath("/zalo-oa/groups");
    revalidatePath("/admissions/oto");
    revalidatePath("/admissions/moto");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Lỗi cập nhật trạng thái nhóm." };
  }
}
